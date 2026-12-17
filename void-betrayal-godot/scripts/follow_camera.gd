## Among Us-style camera: high, tilted down, smoothly following the target.
extends Camera3D

@export var target: Node3D
@export var height := 9.6
@export var back := 8.4
@export var smooth := 6.0
## keeps the camera inside the dropship (x/z)
@export var bounds := Rect2(-2.5, -1.0, 5.0, 3.0)

func _ready() -> void:
	fov = 40.0
	if target:
		global_position = _wanted()
		look_at(global_position + Vector3(0, -height, -back))

func _wanted() -> Vector3:
	var p := target.get_global_transform_interpolated().origin
	p.x = clampf(p.x, bounds.position.x, bounds.end.x)
	p.z = clampf(p.z, bounds.position.y, bounds.end.y)
	return p + Vector3(0, height, back)

func _process(delta: float) -> void:
	if not target:
		return
	global_position = global_position.lerp(_wanted(), 1.0 - exp(-delta * smooth))
	look_at(global_position + Vector3(0, -height, -back))

## jump straight to the wanted spot (after teleports / map changes)
func snap() -> void:
	if not target:
		return
	global_position = _wanted()
	reset_physics_interpolation()
	look_at(global_position + Vector3(0, -height, -back))
