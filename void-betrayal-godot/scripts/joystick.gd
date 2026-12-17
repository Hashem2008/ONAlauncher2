## On-screen joystick for phones (left half of the screen). Read `value` (-1..1).
extends Control
class_name VJoystick

var value := Vector2.ZERO
var _touch := -1
var _base := Vector2.ZERO
var _knob := Vector2.ZERO
const RADIUS := 80.0

func _ready() -> void:
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	set_anchors_preset(Control.PRESET_FULL_RECT)

func _input(e: InputEvent) -> void:
	if e is InputEventScreenTouch:
		if e.pressed and _touch == -1 and e.position.x < get_viewport_rect().size.x * 0.5:
			_touch = e.index
			_base = e.position
			_knob = e.position
		elif not e.pressed and e.index == _touch:
			_touch = -1
			value = Vector2.ZERO
		queue_redraw()
	elif e is InputEventScreenDrag and e.index == _touch:
		var d: Vector2 = e.position - _base
		if d.length() > RADIUS:
			d = d.normalized() * RADIUS
		_knob = _base + d
		value = d / RADIUS
		if value.length() < 0.15:
			value = Vector2.ZERO
		queue_redraw()

func _draw() -> void:
	if _touch == -1:
		return
	draw_circle(_base, RADIUS, Color(1, 1, 1, 0.12))
	draw_arc(_base, RADIUS, 0, TAU, 48, Color(1, 1, 1, 0.5), 3.0)
	draw_circle(_knob, 34, Color(1, 1, 1, 0.55))
