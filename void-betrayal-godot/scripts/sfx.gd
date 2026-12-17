## All sounds are synthesised at start-up (no audio files), cached as AudioStreamWAV.
## Usage: SfxBank.play("beep", vol_db) from anywhere once the node is in the tree.
## Names: click beep count go step task error kill report emergency vote vent eject
##        win lose shhh reveal_crew reveal_traitor crackle  + new: sabotage whoosh boom
## Loop helpers: SfxBank.alarm_start() / SfxBank.alarm_stop()  (sabotage alarm loop)
class_name SfxBank
extends Node

const RATE := 22050
const POOL_SIZE := 14
var streams = {}
var pool: Array[AudioStreamPlayer] = []
var _alarm: AudioStreamPlayer
var _next = 0
static var inst: SfxBank

# filter state (reset per sound)
var _hp = 0.0
var _last = 0.0
var _lp1 = 0.0
var _lp2 = 0.0

func _ready() -> void:
	inst = self
	var bus = "SFX" if AudioServer.get_bus_index("SFX") >= 0 else "Master"
	for i in POOL_SIZE:
		var p = AudioStreamPlayer.new()
		p.bus = bus
		add_child(p)
		pool.append(p)
	_alarm = AudioStreamPlayer.new()
	_alarm.bus = bus
	add_child(_alarm)

	streams["click"] = _make(0.07, func(t): return sin(_ph(t, 1500.0, 900.0, 0.07)) * exp(-t * 55.0), 0.5)
	streams["beep"] = _make(0.12, func(t): return sin(TAU * 1000.0 * t) * exp(-t * 12.0), 0.55)
	streams["count"] = _make(0.35, func(t): return (sin(TAU * 440.0 * t) + 0.4 * sin(TAU * 880.0 * t)) * exp(-t * 7.0), 0.7)
	streams["go"] = _make(0.8, func(t): return (sin(TAU * 660.0 * t) + 0.5 * sin(TAU * 1320.0 * t) + 0.25 * sin(TAU * 1980.0 * t)) * exp(-t * 3.5), 0.8)
	# soft metallic thud: low-passed noise + 85 Hz body + tiny metal ring; quiet
	streams["step"] = _make(0.16, func(t): return (_nlp(0.12) * 1.6 * exp(-t * 45.0) + sin(TAU * 85.0 * t) * exp(-t * 28.0) * 0.8 + sin(TAU * 410.0 * t) * exp(-t * 60.0) * 0.12), 0.32)
	# bright 3-note chime (G5 B5 E6), overlapping decays
	streams["task"] = _make(0.8, func(t): return _chime(t, 0.0, 784.0) + _chime(t, 0.09, 988.0) + _chime(t, 0.18, 1319.0) * 1.2, 0.8)
	streams["error"] = _make(0.28, func(t): return (_saw(t, 150.0) * 0.6 + sin(TAU * 110.0 * t)) * exp(-t * 7.0), 0.6)
	# kill: noise burst + pitch-drop thump + metallic slash
	streams["kill"] = _make(0.7, func(t):
		var burst = _nlp(0.6) * exp(-t * 28.0)
		var thump = sin(_ph(t, 190.0, 38.0, 0.35)) * exp(-t * 7.0) * 1.2
		var slash = (_hiss() * exp(-pow((t - 0.05) * 22.0, 2.0)) * 0.9 + (sin(TAU * 2300.0 * t) + 0.7 * sin(TAU * 3470.0 * t)) * exp(-t * 16.0) * 0.28) if t > 0.0 else 0.0
		return burst * 0.8 + thump + slash, 0.85)
	# body report: low brass hit + rising sweep
	streams["report"] = _make(1.3, func(t):
		var brass = _brass(t, 116.0) * _adsr(t, 0.04, 0.55) + _brass(t, 174.0) * _adsr(t, 0.04, 0.55) * 0.7
		var sweep = sin(_ph(t, 220.0, 1400.0, 1.3)) * pow(t / 1.3, 2.0) * 0.45 + _bp(0.25, 0.04) * pow(t / 1.3, 2.0) * 3.0
		return brass * 0.75 + sweep, 0.85)
	# emergency meeting: urgent two-tone klaxon, 1.5 s
	streams["emergency"] = _make(1.5, func(t):
		var seg = fmod(t, 0.25)
		var f = 740.0 if int(t / 0.25) % 2 == 0 else 990.0
		var e = minf(1.0, seg / 0.012) * minf(1.0, (0.25 - seg) / 0.012)
		var ph = TAU * f * seg
		return (sin(ph) + 0.5 * sin(2.0 * ph) + 0.33 * sin(3.0 * ph) + 0.2 * sin(5.0 * ph)) * e * (0.85 + 0.15 * sin(TAU * 12.0 * t)), 0.85)
	streams["vote"] = _make(0.1, func(t): return sin(_ph(t, 900.0, 1400.0, 0.1)) * exp(-t * 38.0) + sin(TAU * 2800.0 * t) * exp(-t * 90.0) * 0.3, 0.55)
	# vent: metal clank + air hiss
	streams["vent"] = _make(0.6, func(t):
		var clank = (sin(TAU * 310.0 * t) + 0.8 * sin(TAU * 523.0 * t) + 0.6 * sin(TAU * 1170.0 * t) + 0.4 * sin(TAU * 1830.0 * t)) * exp(-t * 20.0)
		var air = _hiss() * sin(PI * clampf(t / 0.6, 0.0, 1.0)) * 0.55
		return clank * 0.7 + air + _nlp(0.3) * exp(-t * 60.0) * 0.8, 0.8)
	# eject: long whoosh (noise sweep) + falling tone
	streams["eject"] = _make(1.8, func(t):
		var k = sin(PI * clampf(t / 1.8, 0.0, 1.0))
		return _bp(0.02 + 0.5 * k * k, 0.01 + 0.2 * k * k) * (3.0 + 3.0 * k) * k + sin(_ph(t, 260.0, 55.0, 1.8)) * 0.35 * k, 0.8)
	streams["whoosh"] = _make(0.55, func(t):
		var k = sin(PI * clampf(t / 0.55, 0.0, 1.0))
		return _bp(0.04 + 0.45 * k, 0.02 + 0.2 * k) * 5.0 * k, 0.7)
	streams["boom"] = _make(1.6, func(t): return (sin(_ph(t, 90.0, 30.0, 1.0)) * exp(-t * 2.8) + _nlp(0.08) * exp(-t * 14.0) * 1.0 + sin(TAU * 48.0 * t) * exp(-t * 2.0) * 0.5), 0.9)
	# win: major arpeggio C-E-G-C-E then held chord
	streams["win"] = _make(1.6, func(t):
		var s = 0.0
		var notes = [523.25, 659.25, 783.99, 1046.5, 1318.5]
		for i in 5:
			s += _chime(t, i * 0.13, notes[i]) * 0.8
		var c = _adsr(t - 0.65, 0.02, 0.9)
		if t > 0.65:
			s += (sin(TAU * 523.25 * t) + sin(TAU * 659.25 * t) + sin(TAU * 783.99 * t) + sin(TAU * 1046.5 * t) * 0.6) * c * 0.35
		return s, 0.8)
	# lose: descending minor drone (E4 C4 A3 then A2 pad with detune)
	streams["lose"] = _make(2.0, func(t):
		var notes = [329.63, 261.63, 220.0]
		var i = mini(2, int(t / 0.28))
		var s = _brass(t, notes[i] * 0.5) * 0.5 * _adsr(fmod(t, 0.28), 0.01, 0.35) if t < 0.84 else 0.0
		if t > 0.7:
			var d = (t - 0.7) / 1.3
			s += (sin(TAU * 110.0 * t) + sin(TAU * 111.3 * t) + 0.5 * sin(TAU * 130.8 * t) + 0.4 * sin(TAU * 164.8 * t * (1.0 - 0.08 * d))) * exp(-d * 1.6) * 0.55
		return s, 0.8)
	# role reveal: breathy "shhh" swell in/out, ~1.6 s (boom is in reveal_crew / reveal_traitor)
	streams["shhh"] = _make(1.6, func(t):
		var k = pow(sin(PI * clampf(t / 1.6, 0.0, 1.0)), 1.6)
		return _bp(0.34, 0.12) * 5.5 * k + _hiss() * 0.12 * k + sin(TAU * 52.0 * t) * 0.1 * k, 0.7)
	streams["reveal_crew"] = _make(2.6, func(t):
		var e = (1.0 - t / 2.6)
		var chord = (sin(TAU * 196.0 * t) + sin(TAU * 247.0 * t) + sin(TAU * 294.0 * t) + sin(TAU * 392.0 * t)) * 0.2 * minf(1.0, t * 4.0) * e
		var boom = sin(_ph(t, 100.0, 34.0, 1.0)) * exp(-t * 2.8) * 0.9 + _nlp(0.08) * exp(-t * 14.0)
		return chord + boom, 0.85)
	streams["reveal_traitor"] = _make(2.8, func(t):
		var boom = sin(_ph(t, 95.0, 28.0, 1.0)) * exp(-t * 2.4) * 1.0 + _nlp(0.1) * exp(-t * 12.0) * 1.1
		var drone = (_saw(t, 55.0 - t * 4.0) * 0.35 + sin(TAU * 58.0 * t) * 0.3) * (1.0 - t / 2.8) * minf(1.0, t * 3.0)
		var tear = (randf_range(-1, 1) * 0.5 if randf() < 0.004 else 0.0)
		return boom + drone + tear, 0.85)
	streams["crackle"] = _make(0.25, func(_t): return _nlp(0.9) * (1.0 if randf() < 0.15 else 0.12), 0.6)
	# sabotage: one-shot pulsing alarm, and a seamless 1.0 s loop for alarm_start()
	streams["sabotage"] = _make(1.2, func(t): return _alarm_wave(t), 0.8)
	var loop: AudioStreamWAV = _make(1.0, func(t): return _alarm_wave(t), 0.7, false)
	loop.loop_mode = AudioStreamWAV.LOOP_FORWARD
	loop.loop_begin = 0
	loop.loop_end = RATE
	streams["alarm_loop"] = loop

func _alarm_wave(t: float) -> float:
	# integer-Hz tones + 4 Hz pulse -> seamless at 1.0 s
	var f = 520.0 if t < 0.5 else 700.0
	var pulse = pow(sin(PI * 4.0 * t), 2.0)
	return (sin(TAU * f * t) + 0.35 * sin(TAU * f * 2.0 * t)) * (0.25 + 0.75 * pulse)

# --- synthesis helpers -------------------------------------------------------
func _ph(t: float, f0: float, f1: float, dur: float) -> float:
	# phase (rad) of a linear chirp f0 -> f1 over dur
	return TAU * (f0 * t + (f1 - f0) * t * t / (2.0 * dur))

func _chime(t: float, start: float, f: float) -> float:
	var x = t - start
	if x < 0.0:
		return 0.0
	return (sin(TAU * f * x) + 0.3 * sin(TAU * f * 2.0 * x) + 0.12 * sin(TAU * f * 3.0 * x)) * minf(1.0, x / 0.004) * exp(-x * 7.0) * 0.5

func _adsr(t: float, atk: float, rel_tau: float) -> float:
	if t < 0.0:
		return 0.0
	return minf(1.0, t / atk) * exp(-t / rel_tau)

func _brass(t: float, f: float) -> float:
	# additive brassy tone, upper partials fade fast (brightness drops)
	var s = 0.0
	for k in range(1, 9):
		s += sin(TAU * f * k * t) / k * (0.4 + 0.6 * exp(-t * k * 1.5))
	return s * 0.6

func _hiss() -> float:
	var n = randf_range(-1, 1)
	_hp = n - _last
	_last = n
	return _hp * 0.7

func _nlp(a: float) -> float:
	_lp1 += a * (randf_range(-1, 1) - _lp1)
	return _lp1

func _bp(a_hi: float, a_lo: float) -> float:
	# band-pass noise = difference of two one-pole low-passes
	var n = randf_range(-1, 1)
	_lp1 += clampf(a_hi, 0.001, 0.95) * (n - _lp1)
	_lp2 += clampf(a_lo, 0.001, 0.95) * (n - _lp2)
	return _lp1 - _lp2

func _saw(t: float, f: float) -> float:
	return fmod(t * f, 1.0) * 2.0 - 1.0

func _make(dur: float, f: Callable, level := 0.8, fade := true) -> AudioStreamWAV:
	var n = int(dur * RATE)
	_hp = 0.0; _last = 0.0; _lp1 = 0.0; _lp2 = 0.0
	var data = PackedFloat32Array()
	data.resize(n)
	var peak = 0.0001
	for i in n:
		var t = float(i) / RATE
		var v = float(f.call(t))
		if fade:
			v *= minf(1.0, t / 0.004) * minf(1.0, (dur - t) / 0.025)
		data[i] = v
		peak = maxf(peak, absf(v))
	var buf = PackedByteArray()
	buf.resize(n * 2)
	var g = level / peak
	for i in n:
		buf.encode_s16(i * 2, int(clampf(data[i] * g, -1.0, 1.0) * 32767.0))
	var s = AudioStreamWAV.new()
	s.format = AudioStreamWAV.FORMAT_16_BITS
	s.mix_rate = RATE
	s.data = buf
	return s

# --- public API --------------------------------------------------------------
static func play(name: String, vol_db := 0.0) -> void:
	if not inst or not inst.streams.has(name):
		return
	inst._play(name, vol_db)

func _play(name: String, vol_db: float) -> void:
	var p: AudioStreamPlayer = null
	for q in pool:
		if not q.playing:
			p = q
			break
	if p == null:  # all busy: steal round-robin
		p = pool[_next]
		_next = (_next + 1) % pool.size()
	p.stream = streams[name]
	p.volume_db = vol_db
	p.pitch_scale = randf_range(0.9, 1.12) if name == "step" else (randf_range(0.97, 1.03) if name == "click" or name == "vote" else 1.0)
	p.play()

static func alarm_start(vol_db := -4.0) -> void:
	if not inst: return
	inst._alarm.stream = inst.streams["alarm_loop"]
	inst._alarm.volume_db = vol_db
	if not inst._alarm.playing:
		inst._alarm.play()

static func alarm_stop() -> void:
	if inst and inst._alarm.playing:
		inst._alarm.stop()
