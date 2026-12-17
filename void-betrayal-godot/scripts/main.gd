## Phase 1: the pre-game dropship in 3D. You walk around (keyboard / joystick),
## bots wander, the camera follows like Among Us.
## Dev flags (after "--"):  --shot=user://shot.png  --demo  (save a screenshot and quit)
extends Node3D

const NAMES := ["Nova", "Orion", "Zed", "Luna", "Kai", "Mira", "Rex", "Taro", "Vega", "Juno"]
const COLORS := [Color("e23a4e"), Color("3d6dff"), Color("2fc36b"), Color("ff7ac8"), Color("ff9a2e"),
	Color("ffd23f"), Color("eef0ff"), Color("8b5cff"), Color("4ff0ff"), Color("6b4a2e"), Color("333844")]
## floor areas of the dropship (x, z, width, depth) - matches blender/export_godot.py
const WALK := [Rect2(-3.1, -2.6, 6.2, 5.9), Rect2(-5.7, 1.0, 2.3, 2.3), Rect2(3.4, 1.0, 2.3, 2.3)]

@onready var players: Node3D = $Players
@onready var cam: Camera3D = $Camera
@onready var joy: VJoystick = $HUD/Joystick

var me: Voidling
var args := {}

func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		var kv: PackedStringArray = a.trim_prefix("--").split("=", true, 1)
		args[kv[0]] = kv[1] if kv.size() > 1 else true
	Toon.apply($Dropship, 0.02)
	_setup_input()
	var rects: Array[Rect2] = []
	for r in WALK: rects.append(r)
	me = _spawn("You" if not args.has("name") else args["name"], COLORS[0], Vector3(0, 0, 0.6), true)
	for i in 7:
		var b := _spawn(NAMES[i], COLORS[i + 1], Vector3.ZERO, false)
		b.walk_rects = rects
		b.global_position = b.random_point()
	cam.target = me
	$HUD/Hint.text = "WASD / Arrows" if not DisplayServer.is_touchscreen_available() else ""
	if args.has("shot"):
		_take_shot(String(args["shot"]))

func _spawn(n: String, c: Color, pos: Vector3, local: bool) -> Voidling:
	var v := Voidling.new()
	v.display_name = n
	v.color = c
	v.is_local = local
	v.is_bot = not local
	players.add_child(v)
	v.global_position = pos
	return v

func _setup_input() -> void:
	var keys := {"left": [KEY_A, KEY_LEFT], "right": [KEY_D, KEY_RIGHT], "up": [KEY_W, KEY_UP], "down": [KEY_S, KEY_DOWN]}
	for action in keys:
		if InputMap.has_action(action):
			continue
		InputMap.add_action(action)
		for k in keys[action]:
			var ev := InputEventKey.new()
			ev.physical_keycode = k
			InputMap.action_add_event(action, ev)

func _process(_delta: float) -> void:
	var v := Input.get_vector("left", "right", "up", "down") + joy.value
	if args.has("demo"):
		var t := Time.get_ticks_msec() / 1000.0
		v = Vector2(cos(t * 0.8), sin(t * 0.8) * 0.6)
	me.input_vec = v.limit_length(1.0)

func _take_shot(path: String) -> void:
	await get_tree().create_timer(float(args.get("wait", "2.5"))).timeout
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(path)
	print("shot saved: ", path)
	get_tree().quit()
