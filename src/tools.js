// Wrappers for the bundled ffprobe / ffmpeg / mpv. Pure Node (no Electron) so they can be tested headless.
const { execFile, spawn } = require('node:child_process');
const path = require('node:path');

function makeTools(vendorDir, mpvConfigDir) {
  const ffprobe = path.join(vendorDir, 'ffmpeg', 'ffprobe');
  const ffmpeg = path.join(vendorDir, 'ffmpeg', 'ffmpeg');
  const mpv = path.join(vendorDir, 'mpv', 'app', 'AppRun');
  const run = (bin, args, opts = {}) => new Promise((resolve, reject) =>
    execFile(bin, args, { timeout: 30000, maxBuffer: 32 * 1024 * 1024, ...opts }, (err, out) => (err ? reject(err) : resolve(out))));

  // Summary of a file: duration, video size/codec, audio and subtitle tracks.
  async function probe(file) {
    const j = JSON.parse(await run(ffprobe, ['-v', 'error', '-show_format', '-show_streams', '-of', 'json', file]));
    const v = (j.streams || []).find((s) => s.codec_type === 'video' && !(s.disposition && s.disposition.attached_pic));
    const tr = (t) => (j.streams || []).filter((s) => s.codec_type === t).map((s) => ({
      codec: s.codec_name, lang: (s.tags && s.tags.language) || '', channels: s.channels || 0, title: (s.tags && s.tags.title) || '' }));
    return {
      duration: Number(j.format && j.format.duration) || 0, container: j.format && j.format.format_long_name || '',
      bitrate: Number(j.format && j.format.bit_rate) || 0,
      video: v ? { codec: v.codec_name, width: v.width, height: v.height, fps: v.avg_frame_rate } : null,
      audio: tr('audio'), subs: tr('subtitle'),
    };
  }

  // One JPEG frame (960 px wide) at second t, as a Buffer. Nothing is written to disk here.
  const frameAt = (file, t) => run(ffmpeg, ['-v', 'error', '-ss', Number(t).toFixed(2), '-i', file, '-frames:v', '1', '-vf', 'scale=960:-2',
    '-c:v', 'mjpeg', '-q:v', '4', '-f', 'image2pipe', 'pipe:1'], { encoding: 'buffer' });
  // Average brightness 0-255 of a JPEG (to skip black fade frames).
  const lumaOf = async (jpeg) => new Promise((resolve, reject) => {
    const c = execFile(ffmpeg, ['-v', 'error', '-i', 'pipe:0', '-vf', 'scale=1:1', '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1'],
      { timeout: 15000, encoding: 'buffer' }, (err, out) => (err || !out.length ? reject(err || new Error('no luma')) : resolve(out[0])));
    c.stdin.on('error', () => {}); c.stdin.end(jpeg);
  });

  // mpv in its own window (user can maximize/fullscreen). Config lives next to the app, never in ~/.config.
  function play(file, extraArgs = []) {
    const env = { ...process.env };
    for (const k of ['APPIMAGE', 'APPDIR', 'ARGV0', 'OWD']) delete env[k];
    return spawn(mpv, [`--config-dir=${mpvConfigDir}`, '--ytdl=no', '--osc=yes', '--force-window=yes', '--title=SLMEC', ...extraArgs, '--', file],
      { env, stdio: 'ignore' });
  }
  return { probe, frameAt, lumaOf, play, paths: { ffprobe, ffmpeg, mpv } };
}

module.exports = { makeTools };
