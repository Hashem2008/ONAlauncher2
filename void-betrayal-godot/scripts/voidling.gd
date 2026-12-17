## A Voidling (player or bot): flat movement, walk animation, name tag, colour, role/tasks state.
## The local player reads input from main.gd; bots are driven by BotBrain (station) or wander (dropship).
class_name Voidling
extends CharacterBody3D

const SPEED := 3.4
const MODEL := preload("res://assets/models/voidling.glb")

@export var display_name := "Voidling"
@export var color := Color(0.85, 0.2, 0.25)
@export var is_local := false
@export var is_bot := false
## dropship floor rectangles (x, z) bots stroll in while waiting
var walk_rects: Array[Rect2] = []

# match state
var pid := 0
var role := "crew"           # "crew" | "traitor"
var alive := true
var tasks: Array = []        # [{id, step, done}]
var kill_cd := 0.0
var emergencies := 1
var frozen := false          # countdown / reveal / meeting
var in_station := false
var brain: BotBrain
var game: Node

var model: Node3D
var tag: Label3D
var legs: Array[Node3D] = []
var walk_t := 0.0
var face := 0.0
var input_vec := Vector2.ZERO

# dropship wander
var goal := Vector3.ZERO
var has_goal := false
var wait := 0.0
var stuck_t := 0.0
var last_pos := Vector3.ZERO

func _ready() -> void:
	motion_mode = CharacterBody3D.MOTION_MODE_FLOATING
	collision_layer = 4          # players never block each other
	collision_mask = 1
	var shape := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.34
	cap.height = 1.4
	shape.shape = cap
	shape.position.y = 0.7
	add_child(shape)
	model = MODEL.instantiate()
	add_child(model)
	Toon.apply(model, 0.028)
	set_color(color)
	for n in ["LegL", "LegR"]:
		var l := model.find_child(n, true, false) as Node3D
		if l: legs.append(l)
	tag = Label3D.new()
	tag.text = display_name
	tag.position.y = 2.0
	tag.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	tag.font_size = 56
	tag.outline_size = 16
	tag.pixel_size = 0.006
	tag.modulate = Color(1, 0.89, 0.48) if is_local else Color.WHITE
	tag.no_depth_test = true
	add_child(tag)
	last_pos = global_position

func set_color(c: Color) -> void:
	color = c
	if model:
		Toon.tint(model, "Body", c)
		Toon.tint(model, "BodyShade", c.darkened(0.35))

## See-through while overlapping another player (players never block each other).
var fade := 1.0
var _fade_target := 1.0

func set_overlap(on: bool) -> void:
	_fade_target = 0.4 if on else 1.0

func _apply_fade(a: float) -> void:
	fade = a
	_fade_walk(model, a)
	tag.modulate.a = 0.6 if not alive else maxf(a, 0.7)

func _fade_walk(n: Node, a: float) -> void:
	if n is MeshInstance3D:
		var mi := n as MeshInstance3D
		for i in mi.get_surface_override_material_count():
			var m := mi.get_surface_override_material(i) as BaseMaterial3D
			if not m: continue
			if not m.has_meta("outline"): m.set_meta("outline", m.next_pass)
			var base_a: float = 0.45 if not alive else 1.0
			var aa := base_a * a
			m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA if aa < 0.99 else BaseMaterial3D.TRANSPARENCY_DISABLED
			m.albedo_color.a = aa
			m.next_pass = null if aa < 0.99 else m.get_meta("outline")
	for c in n.get_children():
		_fade_walk(c, a)

func set_name_color(c: Color) -> void:
	tag.modulate = c

func become_ghost() -> void:
	alive = false
	collision_mask = 0
	Toon.ghost(model, 0.45)
	tag.modulate.a = 0.6

func revive() -> void:
	alive = true
	fade = 1.0
	_fade_target = 1.0
	collision_mask = 1
	model.queue_free()
	model = MODEL.instantiate()
	add_child(model)
	Toon.apply(model, 0.028)
	set_color(color)
	legs.clear()
	for n in ["LegL", "LegR"]:
		var l := model.find_child(n, true, false) as Node3D
		if l: legs.append(l)
	tag.modulate = Color(1, 0.89, 0.48) if is_local else Color.WHITE

func teleport(p: Vector3) -> void:
	global_position = p
	reset_physics_interpolation()
	velocity = Vector3.ZERO
	if brain: brain.reset()
	has_goal = false

func _physics_process(delta: float) -> void:
	if not frozen and in_station:
		kill_cd = maxf(0.0, kill_cd - delta)
	var dir := Vector3.ZERO
	if not frozen:
		if is_local:
			dir = Vector3(input_vec.x, 0, input_vec.y)
		elif is_bot:
			dir = brain.update(delta) if (in_station and brain) else _wander(delta)
	if dir.length() > 1.0:
		dir = dir.normalized()
	var sp := SPEED * (1.25 if not alive else 1.0) * (0.85 if is_bot and not in_station else 1.0)
	velocity = dir * sp
	move_and_slide()
	global_position.y = 0.0
	_animate(delta, dir)
	if alive and absf(fade - _fade_target) > 0.01:
		_apply_fade(move_toward(fade, _fade_target, delta * 4.0))

func _animate(delta: float, dir: Vector3) -> void:
	var moving := dir.length() > 0.05
	if moving:
		face = lerp_angle(face, atan2(dir.x, dir.z), 1.0 - exp(-delta * 14.0))
		walk_t += delta * 9.0
	else:
		walk_t = lerpf(walk_t, roundf(walk_t / PI) * PI, 1.0 - exp(-delta * 10.0))
	model.rotation.y = face
	var swing := sin(walk_t) * 0.6 if moving else sin(walk_t) * 0.18
	if legs.size() == 2:
		legs[0].rotation.x = swing
		legs[1].rotation.x = -swing
	var t := Time.get_ticks_msec() / 1000.0
	if not alive:
		model.position.y = 0.25 + sin(t * 2.0) * 0.08   # ghosts float
	else:
		model.position.y = absf(sin(walk_t)) * 0.06 if moving else sin(t * 2.2) * 0.012
	model.scale = Vector3.ONE * (1.0 + (0.0 if moving else sin(t * 2.2) * 0.012))

func _wander(delta: float) -> Vector3:
	if wait > 0.0:
		wait -= delta
		return Vector3.ZERO
	if not has_goal:
		goal = random_point()
		has_goal = true
		stuck_t = 0.0
	var to := goal - global_position
	to.y = 0
	if to.length() < 0.25:
		has_goal = false
		wait = randf_range(1.0, 4.0)
		return Vector3.ZERO
	stuck_t += delta
	if stuck_t > 0.8:
		if global_position.distance_to(last_pos) < 0.3:
			has_goal = false
			wait = randf_range(0.3, 1.2)
		last_pos = global_position
		stuck_t = 0.0
	return to.normalized()

func random_point() -> Vector3:
	if walk_rects.is_empty():
		return global_position
	var r: Rect2 = walk_rects[randi() % walk_rects.size()]
	return Vector3(randf_range(r.position.x, r.end.x), 0, randf_range(r.position.y, r.end.y))

func pending_tasks() -> Array:
	return tasks.filter(func(t): return not t.done)
