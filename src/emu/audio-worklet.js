// Plays interleaved stereo float chunks posted from the page, and reports how much is queued.
class CoreAudio extends AudioWorkletProcessor {
  constructor() {
    super();
    this.chunks = [];
    this.pos = 0; // sample-frame offset into chunks[0]
    this.buffered = 0; // sample frames queued
    this.tick = 0;
    this.port.onmessage = (e) => { this.chunks.push(e.data); this.buffered += e.data.length / 2; };
  }
  process(_in, outputs) {
    const out = outputs[0];
    const l = out[0], r = out[1] || out[0];
    for (let i = 0; i < l.length; i++) {
      if (this.chunks.length === 0) { l[i] = 0; r[i] = 0; continue; }
      const c = this.chunks[0];
      l[i] = c[this.pos * 2];
      r[i] = c[this.pos * 2 + 1];
      this.buffered--;
      if (++this.pos * 2 >= c.length) { this.chunks.shift(); this.pos = 0; }
    }
    if (++this.tick % 16 === 0) this.port.postMessage(this.buffered);
    return true;
  }
}
registerProcessor('core-audio', CoreAudio);
