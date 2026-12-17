## All sounds are synthesised at start-up (no audio files): tones, noise, sweeps.
## Usage: Sfx.play("beep") from anywhere once the node is in the tree.
class_name SfxBank
extends Node

const RATE := 22050
var streams := {}
var pool: Array[AudioStreamPlayer] = []
static var inst: SfxBank

func _ready() -> void:
	inst = self
	for i in 8:
		var p := AudioStreamPlayer.new()
		add_child(p)
		pool.append(p)
	streams["click"] = _make(0.06, func(t): return _sq(t, 880) * 0.25)
	streams["beep"] = _make(0.12, func(t): return sin(TAU * 1000 * t) * 0.4)
	streams["count"] = _make(0.35, func(t): return (_sq(t, 880) * 0.25 + sin(TAU * 440 * t) * 0.4))
	streams["go"] = _make(0.8, func(t): return (_sq(t, 1320) * 0.2 + sin(TAU * 660 * t) * 0.4))
	streams["step"] = _make(0.05, func(_t): return randf_range(-1, 1) * 0.12)
	streams["task"] = _make(0.6, func(t): return sin(TAU * [523.0, 659.0, 784.0, 1046.0][min(3, int(t / 0.12))] * t) * 0.35)
	streams["error"] = _make(0.25, func(t): return _saw(t, 180) * 0.3)
	streams["kill"] = _make(0.6, func(t): return randf_range(-1, 1) * 0.6 * exp(-t * 6) + _saw(t, 90 - t * 60) * 0.4)
	streams["report"] = _make(1.0, func(t): return _sq(t, 740 if fmod(t, 0.25) < 0.14 else 370) * 0.25)
	streams["emergency"] = _make(1.2, func(t): return _saw(t, 600 + fmod(t, 0.3) * 1000) * 0.25)
	streams["vote"] = _make(0.15, func(t): return _sq(t, 500 if t < 0.07 else 750) * 0.2)
	streams["vent"] = _make(0.4, func(t): return randf_range(-1, 1) * 0.4 * exp(-t * 5))
	streams["eject"] = _make(1.6, func(t): return randf_range(-1, 1) * 0.25 * (1.0 - t / 1.6) + sin(TAU * (200 - t * 90) * t) * 0.3)
	streams["win"] = _make(1.0, func(t): return sin(TAU * [523.0, 659.0, 784.0, 1046.0, 1318.0][min(4, int(t / 0.15))] * t) * 0.35)
	streams["lose"] = _make(1.0, func(t): return _saw(t, [392.0, 330.0, 262.0, 196.0][min(3, int(t / 0.22))]) * 0.2)
	# the cinematic "shhh": high hiss swelling in, plus a deep sub drone
	streams["shhh"] = _make(1.6, func(t): return _hiss() * 0.45 * min(1.0, t / 0.4) * (1.0 - t / 1.6) + sin(TAU * 46 * t) * 0.35 * (1.0 - t / 1.6))
	streams["reveal_crew"] = _make(2.6, func(t): return (sin(TAU * 196 * t) + sin(TAU * 247 * t) + sin(TAU * 294 * t) + sin(TAU * 392 * t)) * 0.12 * min(1.0, t * 4) * (1.0 - t / 2.6) + sin(TAU * 65 * t) * 0.3 * (1.0 - t / 2.6))
	streams["reveal_traitor"] = _make(2.8, func(t): return _saw(t, 55 - t * 8) * 0.3 * (1.0 - t / 2.8) + randf_range(-1, 1) * 0.6 * exp(-t * 4) + (randf_range(-1, 1) * 0.5 if randf() < 0.004 else 0.0))
	streams["crackle"] = _make(0.25, func(_t): return randf_range(-1, 1) * (0.7 if randf() < 0.15 else 0.05))

var _hp := 0.0
var _last := 0.0
func _hiss() -> float:
	# white noise through a crude high-pass
	var n := randf_range(-1, 1)
	_hp = n - _last
	_last = n
	return _hp * 0.7

func _sq(t: float, f: float) -> float:
	return 1.0 if fmod(t * f, 1.0) < 0.5 else -1.0

func _saw(t: float, f: float) -> float:
	return fmod(t * f, 1.0) * 2.0 - 1.0

func _make(dur: float, f: Callable) -> AudioStreamWAV:
	var n := int(dur * RATE)
	var buf := PackedByteArray()
	buf.resize(n * 2)
	for i in n:
		var t := float(i) / RATE
		var env := minf(1.0, t / 0.005) * minf(1.0, (dur - t) / 0.03)
		var v := clampf(float(f.call(t)) * env, -1.0, 1.0)
		buf.encode_s16(i * 2, int(v * 32000))
	var s := AudioStreamWAV.new()
	s.format = AudioStreamWAV.FORMAT_16_BITS
	s.mix_rate = RATE
	s.data = buf
	return s

static func play(name: String, vol_db := 0.0) -> void:
	if not inst or not inst.streams.has(name):
		return
	for p in inst.pool:
		if not p.playing:
			p.stream = inst.streams[name]
			p.volume_db = vol_db
			p.play()
			return
