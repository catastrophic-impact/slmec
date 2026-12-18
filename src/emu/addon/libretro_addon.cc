// N-API addon that hosts a libretro core (.so). Port of the old Godot GDExtension.
#include <napi.h>

#include <dlfcn.h>

#include <algorithm>
#include <cstdint>
#include <cstdarg>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <map>
#include <fstream>
#include <iterator>
#include <string>
#include <vector>

#include "libretro.h"

class Core : public Napi::ObjectWrap<Core> {
public:
	static Napi::Object Init(Napi::Env env, Napi::Object exports) {
		Napi::Function f = DefineClass(env, "Core", {
			InstanceMethod("loadCore", &Core::LoadCore),
			InstanceMethod("loadGame", &Core::LoadGame),
			InstanceMethod("unload", &Core::UnloadJs),
			InstanceMethod("runFrame", &Core::RunFrame),
			InstanceMethod("reset", &Core::Reset),
			InstanceMethod("getFrame", &Core::GetFrame),
			InstanceMethod("takeAudio", &Core::TakeAudio),
			InstanceMethod("frameRichness", &Core::FrameRichness),
			InstanceMethod("setButton", &Core::SetButton),
			InstanceMethod("setAxis", &Core::SetAxis),
			InstanceMethod("getFps", &Core::GetFps),
			InstanceMethod("getSampleRate", &Core::GetSampleRate),
			InstanceMethod("getAspectRatio", &Core::GetAspect),
			InstanceMethod("setSystemDir", &Core::SetSystemDir),
			InstanceMethod("setSaveDir", &Core::SetSaveDir),
			InstanceMethod("saveSram", &Core::SaveSram),
			InstanceMethod("loadSram", &Core::LoadSram),
			InstanceMethod("getError", &Core::GetError),
			InstanceMethod("setOption", &Core::SetOption),
			InstanceMethod("getOptions", &Core::GetOptions),
			InstanceMethod("saveState", &Core::SaveState),
			InstanceMethod("loadState", &Core::LoadState),
		});
		exports.Set("Core", f);
		return exports;
	}

	Core(const Napi::CallbackInfo &info) : Napi::ObjectWrap<Core>(info) {}
	~Core() { Unload(); }

private:
	static Core *current;

	void *lib = nullptr;
	bool game_loaded = false;

	void (*fn_init)() = nullptr;
	void (*fn_deinit)() = nullptr;
	void (*fn_run)() = nullptr;
	void (*fn_reset)() = nullptr;
	bool (*fn_load_game)(const retro_game_info *) = nullptr;
	void (*fn_unload_game)() = nullptr;
	void (*fn_get_system_info)(retro_system_info *) = nullptr;
	void (*fn_get_av_info)(retro_system_av_info *) = nullptr;
	void (*fn_set_controller_port_device)(unsigned, unsigned) = nullptr;
	size_t (*fn_get_memory_size)(unsigned) = nullptr;
	void *(*fn_get_memory_data)(unsigned) = nullptr;
	size_t (*fn_serialize_size)() = nullptr;
	bool (*fn_serialize)(void *, size_t) = nullptr;
	bool (*fn_unserialize)(const void *, size_t) = nullptr;

	unsigned pixel_format = RETRO_PIXEL_FORMAT_0RGB1555;
	double fps = 60.0, sample_rate = 32040.0, aspect = 4.0 / 3.0;
	bool buttons[16] = {};
	int16_t axes[2][2] = {}; // [stick: 0 left, 1 right][0 = x, 1 = y], -32768..32767

	std::string system_dir, save_dir, rom_path, error;
	std::vector<uint8_t> rom_data;

	std::vector<uint8_t> frame; // RGBA
	unsigned fw = 0, fh = 0;
	std::vector<float> audio; // interleaved L,R

	// core options: key -> current value (defaults parsed from SET_VARIABLES, overridable from JS)
	std::map<std::string, std::string> options;
	std::string option_ret; // storage for the pointer handed back by GET_VARIABLE

	static void LogCb(enum retro_log_level level, const char *fmt, ...) {
		static const bool on = getenv("SLMEC_CORE_LOG") != nullptr;
		if (!on) return;
		va_list ap;
		va_start(ap, fmt);
		fprintf(stderr, "[core %d] ", int(level));
		vfprintf(stderr, fmt, ap);
		va_end(ap);
	}

	// ---- libretro callbacks ----
	static bool EnvCb(unsigned cmd, void *data) {
		Core *c = current;
		if (!c) return false;
		switch (cmd) {
			case RETRO_ENVIRONMENT_GET_CAN_DUPE:
				*static_cast<bool *>(data) = true;
				return true;
			case RETRO_ENVIRONMENT_SET_PIXEL_FORMAT: {
				unsigned fmt = *static_cast<unsigned *>(data);
				if (fmt > RETRO_PIXEL_FORMAT_RGB565) return false;
				c->pixel_format = fmt;
				return true;
			}
			case RETRO_ENVIRONMENT_GET_SYSTEM_DIRECTORY:
				*static_cast<const char **>(data) = c->system_dir.c_str();
				return true;
			case RETRO_ENVIRONMENT_GET_SAVE_DIRECTORY:
				*static_cast<const char **>(data) = c->save_dir.c_str();
				return true;
			case RETRO_ENVIRONMENT_GET_VARIABLE_UPDATE:
				*static_cast<bool *>(data) = false;
				return true;
			case RETRO_ENVIRONMENT_GET_CORE_OPTIONS_VERSION:
				*static_cast<unsigned *>(data) = 0;
				return true;
			case RETRO_ENVIRONMENT_SET_INPUT_DESCRIPTORS:
			case RETRO_ENVIRONMENT_SET_SUPPORT_NO_GAME:
			case RETRO_ENVIRONMENT_SET_PERFORMANCE_LEVEL:
			case RETRO_ENVIRONMENT_SET_GEOMETRY:
			case RETRO_ENVIRONMENT_SET_CONTROLLER_INFO:
				return true;
			case RETRO_ENVIRONMENT_GET_LOG_INTERFACE:
				static_cast<retro_log_callback *>(data)->log = LogCb;
				return true;
			case RETRO_ENVIRONMENT_SET_VARIABLES: {
				// "Description; default|other|other": the first value is the default
				for (auto v = static_cast<const retro_variable *>(data); v && v->key; v++) {
					const char *semi = v->value ? strstr(v->value, "; ") : nullptr;
					if (!semi) continue;
					std::string vals = semi + 2;
					std::string def = vals.substr(0, vals.find('|'));
					if (!c->options.count(v->key)) c->options[v->key] = def;
				}
				return true;
			}
			case RETRO_ENVIRONMENT_GET_VARIABLE: {
				auto v = static_cast<retro_variable *>(data);
				auto it = v->key ? c->options.find(v->key) : c->options.end();
				if (it == c->options.end()) return false;
				c->option_ret = it->second;
				v->value = c->option_ret.c_str();
				return true;
			}
			default:
				return false;
		}
	}

	static void VideoCb(const void *data, unsigned width, unsigned height, size_t pitch) {
		Core *c = current;
		if (!c || !data) return; // NULL = duplicate previous frame
		c->frame.resize(size_t(width) * height * 4);
		c->fw = width;
		c->fh = height;
		uint8_t *dst = c->frame.data();
		for (unsigned y = 0; y < height; y++) {
			const uint8_t *row = static_cast<const uint8_t *>(data) + y * pitch;
			for (unsigned x = 0; x < width; x++) {
				uint8_t r, g, b;
				if (c->pixel_format == RETRO_PIXEL_FORMAT_XRGB8888) {
					b = row[x * 4];
					g = row[x * 4 + 1];
					r = row[x * 4 + 2];
				} else {
					uint16_t v = reinterpret_cast<const uint16_t *>(row)[x];
					if (c->pixel_format == RETRO_PIXEL_FORMAT_RGB565) {
						r = ((v >> 11) & 31) * 255 / 31;
						g = ((v >> 5) & 63) * 255 / 63;
						b = (v & 31) * 255 / 31;
					} else {
						r = ((v >> 10) & 31) * 255 / 31;
						g = ((v >> 5) & 31) * 255 / 31;
						b = (v & 31) * 255 / 31;
					}
				}
				*dst++ = r;
				*dst++ = g;
				*dst++ = b;
				*dst++ = 255;
			}
		}
	}

	static void AudioCb(int16_t l, int16_t r) {
		if (current) {
			current->audio.push_back(l / 32768.0f);
			current->audio.push_back(r / 32768.0f);
		}
	}

	static size_t AudioBatchCb(const int16_t *data, size_t frames) {
		if (current) {
			for (size_t i = 0; i < frames * 2; i++) current->audio.push_back(data[i] / 32768.0f);
		}
		return frames;
	}

	static void PollCb() {}

	static int16_t InputCb(unsigned port, unsigned device, unsigned index, unsigned id) {
		if (!current || port != 0) return 0;
		if (device == RETRO_DEVICE_ANALOG) return (index < 2 && id < 2) ? current->axes[index][id] : 0;
		if (device != RETRO_DEVICE_JOYPAD || id >= 16) return 0;
		return current->buttons[id] ? 1 : 0;
	}

	// ---- core lifecycle ----
	void Unload() {
		if (lib) {
			current = this;
			if (game_loaded) fn_unload_game();
			fn_deinit();
			dlclose(lib);
			lib = nullptr;
		}
		game_loaded = false;
		if (current == this) current = nullptr;
	}

	static bool ReadFile(const std::string &path, std::vector<uint8_t> &out) {
		std::ifstream f(path, std::ios::binary);
		if (!f) return false;
		out.assign(std::istreambuf_iterator<char>(f), std::istreambuf_iterator<char>());
		return true;
	}

	// ---- JS methods ----
	Napi::Value LoadCore(const Napi::CallbackInfo &info) {
		Unload();
		std::string path = info[0].As<Napi::String>().Utf8Value();
		lib = dlopen(path.c_str(), RTLD_NOW | RTLD_LOCAL);
		if (!lib) {
			error = std::string("dlopen failed: ") + dlerror();
			return Napi::Boolean::New(info.Env(), false);
		}
#define SYM(var, name)                                                       \
	*reinterpret_cast<void **>(&var) = dlsym(lib, name);                     \
	if (!var) {                                                              \
		error = std::string("missing symbol ") + name;                       \
		Unload();                                                            \
		return Napi::Boolean::New(info.Env(), false);                        \
	}
		SYM(fn_init, "retro_init")
		SYM(fn_deinit, "retro_deinit")
		SYM(fn_run, "retro_run")
		SYM(fn_reset, "retro_reset")
		SYM(fn_load_game, "retro_load_game")
		SYM(fn_unload_game, "retro_unload_game")
		SYM(fn_get_system_info, "retro_get_system_info")
		SYM(fn_get_av_info, "retro_get_system_av_info")
		SYM(fn_set_controller_port_device, "retro_set_controller_port_device")
		SYM(fn_get_memory_size, "retro_get_memory_size")
		SYM(fn_get_memory_data, "retro_get_memory_data")
		SYM(fn_serialize_size, "retro_serialize_size")
		SYM(fn_serialize, "retro_serialize")
		SYM(fn_unserialize, "retro_unserialize")
#undef SYM
		void (*set_env)(retro_environment_t);
		void (*set_video)(retro_video_refresh_t);
		void (*set_audio)(retro_audio_sample_t);
		void (*set_audio_batch)(retro_audio_sample_batch_t);
		void (*set_poll)(retro_input_poll_t);
		void (*set_state)(retro_input_state_t);
		*reinterpret_cast<void **>(&set_env) = dlsym(lib, "retro_set_environment");
		*reinterpret_cast<void **>(&set_video) = dlsym(lib, "retro_set_video_refresh");
		*reinterpret_cast<void **>(&set_audio) = dlsym(lib, "retro_set_audio_sample");
		*reinterpret_cast<void **>(&set_audio_batch) = dlsym(lib, "retro_set_audio_sample_batch");
		*reinterpret_cast<void **>(&set_poll) = dlsym(lib, "retro_set_input_poll");
		*reinterpret_cast<void **>(&set_state) = dlsym(lib, "retro_set_input_state");
		if (!set_env || !set_video || !set_audio || !set_audio_batch || !set_poll || !set_state) {
			error = "missing retro_set_* symbol";
			Unload();
			return Napi::Boolean::New(info.Env(), false);
		}
		current = this;
		set_env(EnvCb);
		set_video(VideoCb);
		set_audio(AudioCb);
		set_audio_batch(AudioBatchCb);
		set_poll(PollCb);
		set_state(InputCb);
		fn_init();
		return Napi::Boolean::New(info.Env(), true);
	}

	Napi::Value LoadGame(const Napi::CallbackInfo &info) {
		Napi::Env env = info.Env();
		if (!lib) return Napi::Boolean::New(env, false);
		current = this;
		rom_path = info[0].As<Napi::String>().Utf8Value();
		retro_system_info si = {};
		fn_get_system_info(&si);
		retro_game_info game = {};
		game.path = rom_path.c_str();
		if (!si.need_fullpath) {
			if (!ReadFile(rom_path, rom_data) || rom_data.empty()) {
				error = "could not read ROM " + rom_path;
				return Napi::Boolean::New(env, false);
			}
			game.data = rom_data.data();
			game.size = rom_data.size();
		}
		if (!fn_load_game(&game)) {
			error = "core rejected ROM " + rom_path;
			return Napi::Boolean::New(env, false);
		}
		game_loaded = true;
		retro_system_av_info av = {};
		fn_get_av_info(&av);
		fps = av.timing.fps;
		sample_rate = av.timing.sample_rate;
		aspect = av.geometry.aspect_ratio > 0 ? av.geometry.aspect_ratio
											   : double(av.geometry.base_width) / av.geometry.base_height;
		fn_set_controller_port_device(0, RETRO_DEVICE_JOYPAD);
		return Napi::Boolean::New(env, true);
	}

	// setOption(key, value): call before loadGame (options set by the core's defaults are overwritten)
	Napi::Value SetOption(const Napi::CallbackInfo &info) {
		options[info[0].As<Napi::String>().Utf8Value()] = info[1].As<Napi::String>().Utf8Value();
		return info.Env().Undefined();
	}
	Napi::Value GetOptions(const Napi::CallbackInfo &info) {
		Napi::Object o = Napi::Object::New(info.Env());
		for (auto &kv : options) o.Set(kv.first, kv.second);
		return o;
	}

	Napi::Value UnloadJs(const Napi::CallbackInfo &info) {
		Unload();
		return info.Env().Undefined();
	}

	Napi::Value RunFrame(const Napi::CallbackInfo &info) {
		if (game_loaded) {
			current = this;
			fn_run();
		}
		return info.Env().Undefined();
	}

	Napi::Value Reset(const Napi::CallbackInfo &info) {
		if (game_loaded) fn_reset();
		return info.Env().Undefined();
	}

	// { width, height, data: ArrayBuffer(RGBA) } or null before the first frame
	Napi::Value GetFrame(const Napi::CallbackInfo &info) {
		Napi::Env env = info.Env();
		if (frame.empty()) return env.Null();
		Napi::ArrayBuffer ab = Napi::ArrayBuffer::New(env, frame.size());
		memcpy(ab.Data(), frame.data(), frame.size());
		Napi::Object o = Napi::Object::New(env);
		o.Set("width", fw);
		o.Set("height", fh);
		o.Set("data", ab);
		return o;
	}

	// Distinct 12-bit colors in the last frame; used to pick a good preview.
	Napi::Value FrameRichness(const Napi::CallbackInfo &info) {
		std::vector<bool> seen(4096, false);
		int count = 0;
		for (size_t i = 0; i + 3 < frame.size(); i += 4) {
			int key = ((frame[i] >> 4) << 8) | ((frame[i + 1] >> 4) << 4) | (frame[i + 2] >> 4);
			if (!seen[key]) {
				seen[key] = true;
				count++;
			}
		}
		return Napi::Number::New(info.Env(), count);
	}

	Napi::Value TakeAudio(const Napi::CallbackInfo &info) {
		Napi::Float32Array out = Napi::Float32Array::New(info.Env(), audio.size());
		if (!audio.empty()) memcpy(out.Data(), audio.data(), audio.size() * sizeof(float));
		audio.clear();
		return out;
	}

	Napi::Value SetButton(const Napi::CallbackInfo &info) {
		int id = info[0].As<Napi::Number>().Int32Value();
		if (id >= 0 && id < 16) buttons[id] = info[1].As<Napi::Boolean>().Value();
		return info.Env().Undefined();
	}

	// setAxis(stick 0|1, axis 0 = x | 1 = y, value -32768..32767)
	Napi::Value SetAxis(const Napi::CallbackInfo &info) {
		int s = info[0].As<Napi::Number>().Int32Value(), a = info[1].As<Napi::Number>().Int32Value();
		if (s >= 0 && s < 2 && a >= 0 && a < 2) axes[s][a] = int16_t(std::max(-32768, std::min(32767, info[2].As<Napi::Number>().Int32Value())));
		return info.Env().Undefined();
	}

	Napi::Value GetFps(const Napi::CallbackInfo &info) { return Napi::Number::New(info.Env(), fps); }
	Napi::Value GetSampleRate(const Napi::CallbackInfo &info) { return Napi::Number::New(info.Env(), sample_rate); }
	Napi::Value GetAspect(const Napi::CallbackInfo &info) { return Napi::Number::New(info.Env(), aspect); }
	Napi::Value GetError(const Napi::CallbackInfo &info) { return Napi::String::New(info.Env(), error); }

	Napi::Value SetSystemDir(const Napi::CallbackInfo &info) {
		system_dir = info[0].As<Napi::String>().Utf8Value();
		return info.Env().Undefined();
	}
	Napi::Value SetSaveDir(const Napi::CallbackInfo &info) {
		save_dir = info[0].As<Napi::String>().Utf8Value();
		return info.Env().Undefined();
	}

	// Save states: ArrayBuffer snapshot of the whole emulated machine, or null if the core cannot serialize.
	Napi::Value SaveState(const Napi::CallbackInfo &info) {
		Napi::Env env = info.Env();
		if (!game_loaded) return env.Null();
		current = this;
		size_t size = fn_serialize_size();
		if (!size) return env.Null();
		Napi::ArrayBuffer ab = Napi::ArrayBuffer::New(env, size);
		if (!fn_serialize(ab.Data(), size)) return env.Null();
		return ab;
	}

	Napi::Value LoadState(const Napi::CallbackInfo &info) {
		Napi::Env env = info.Env();
		if (!game_loaded || !info[0].IsArrayBuffer()) return Napi::Boolean::New(env, false);
		current = this;
		Napi::ArrayBuffer ab = info[0].As<Napi::ArrayBuffer>();
		return Napi::Boolean::New(env, fn_unserialize(ab.Data(), ab.ByteLength()));
	}

	Napi::Value SaveSram(const Napi::CallbackInfo &info) {
		Napi::Env env = info.Env();
		if (!game_loaded) return Napi::Boolean::New(env, false);
		size_t size = fn_get_memory_size(RETRO_MEMORY_SAVE_RAM);
		void *data = fn_get_memory_data(RETRO_MEMORY_SAVE_RAM);
		if (!size || !data) return Napi::Boolean::New(env, false);
		std::ofstream f(info[0].As<Napi::String>().Utf8Value(), std::ios::binary | std::ios::trunc);
		if (!f) return Napi::Boolean::New(env, false);
		f.write(static_cast<const char *>(data), size);
		return Napi::Boolean::New(env, bool(f));
	}

	Napi::Value LoadSram(const Napi::CallbackInfo &info) {
		Napi::Env env = info.Env();
		if (!game_loaded) return Napi::Boolean::New(env, false);
		size_t size = fn_get_memory_size(RETRO_MEMORY_SAVE_RAM);
		void *data = fn_get_memory_data(RETRO_MEMORY_SAVE_RAM);
		std::vector<uint8_t> bytes;
		if (!size || !data || !ReadFile(info[0].As<Napi::String>().Utf8Value(), bytes) || bytes.empty())
			return Napi::Boolean::New(env, false);
		memcpy(data, bytes.data(), std::min(bytes.size(), size));
		return Napi::Boolean::New(env, true);
	}
};

Core *Core::current = nullptr;

static Napi::Object InitAll(Napi::Env env, Napi::Object exports) { return Core::Init(env, exports); }

NODE_API_MODULE(libretro, InitAll)
