## Task minigames, playable with mouse or touch:
## wires (tap a wire then its colour), swipe card (drag), asteroids (tap targets), hold-to-progress (the rest).
class_name Minigame
extends Control

var kind := ""
var on_done: Callable
var hud: Hud
var box: Control
var done := false
var progress := 0.0
var holding := false
# wires
var left_cols: Array = []
var right_cols: Array = []
var links := {}
var pick := -1
# card
var card_x := 30.0
var dragging := false
# asteroids
var rocks: Array = []
var hits := 0

const W := 520.0
const H := 380.0
const WIRE_COLS := [Color("ff3b4f"), Color("3d6dff"), Color("ffd23f"), Color("e04fff")]

func _init(k: String, cb: Callable, h: Hud) -> void:
	kind = k
	on_done = cb
	hud = h

func _ready() -> void:
	set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	var dim := ColorRect.new()
	dim.color = Color(0, 0, 0, 0.55)
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	add_child(dim)
	box = Control.new()
	box.custom_minimum_size = Vector2(W, H)
	box.size = Vector2(W, H)
	Hud.pin(box, 0.5, 0.5, -W / 2, -H / 2, W, H)
	box.draw.connect(_draw_box)
	box.gui_input.connect(_input_box)
	add_child(box)
	var title := hud._label(L.t(kind if kind in L.T["en"] else "hold"), 24, Color.WHITE)
	title.position = Vector2(16, 10)
	box.add_child(title)
	var hint := hud._label(_hint(), 16, Color(0.75, 0.8, 1))
	hint.position = Vector2(16, H - 34)
	box.add_child(hint)
	var x := hud._button("✕", 20, Color(0.45, 0.1, 0.15), func(): if not done: hud.close_minigame())
	x.position = Vector2(W - 54, 8)
	box.add_child(x)
	match _type():
		"wires":
			left_cols = WIRE_COLS.duplicate()
			right_cols = WIRE_COLS.duplicate()
			left_cols.shuffle()
			right_cols.shuffle()
		"asteroids":
			for i in 6: rocks.append(_rock())

func _type() -> String:
	if kind == "wires": return "wires"
	if kind == "swipe": return "card"
	if kind == "asteroids": return "asteroids"
	return "hold"

func _hint() -> String:
	return {"wires": L.t("connect"), "card": L.t("drag_card"), "asteroids": L.t("shoot"), "hold": L.t("hold")}[_type()]

func _rock() -> Dictionary:
	return {"p": Vector2(W + 20, randf_range(70, H - 70)), "v": Vector2(-randf_range(60, 140), randf_range(-30, 30)), "r": randf_range(18, 30)}

func _process(delta: float) -> void:
	if done: return
	match _type():
		"hold":
			if holding:
				progress = minf(1.0, progress + delta / 2.5)
				if progress >= 1.0: _finish()
		"asteroids":
			for r in rocks:
				r.p += r.v * delta
				if r.p.x < -30: r.merge(_rock(), true)
	box.queue_redraw()

## Release anywhere (even outside the box) must stop hold / drag.
func _input(e: InputEvent) -> void:
	if (e is InputEventMouseButton and e.button_index == MOUSE_BUTTON_LEFT and not e.pressed) or (e is InputEventScreenTouch and not e.pressed):
		holding = false
		if dragging:
			dragging = false
			if not done and card_x < W - 152: card_x = 30.0

func _input_box(e: InputEvent) -> void:
	if done: return
	var pressed := false
	var released := false
	var pos := Vector2.ZERO
	if e is InputEventMouseButton and e.button_index == MOUSE_BUTTON_LEFT:
		pressed = e.pressed
		released = not e.pressed
		pos = e.position
	elif e is InputEventScreenTouch:
		pressed = e.pressed
		released = not e.pressed
		pos = e.position
	elif e is InputEventMouseMotion or e is InputEventScreenDrag:
		pos = e.position
		if _type() == "card" and dragging:
			card_x = clampf(pos.x - 60, 30, W - 150)
			if card_x >= W - 152: _finish()
		return
	else:
		return
	match _type():
		"hold":
			var in_btn := Rect2(W / 2 - 90, H / 2 - 40, 180, 80).has_point(pos)
			holding = pressed and in_btn
		"card":
			if pressed and Rect2(card_x, 150, 120, 80).has_point(pos): dragging = true
			if released:
				dragging = false
				if card_x < W - 152: card_x = 30.0
		"wires":
			if not pressed: return
			for i in 4:
				if Rect2(30, 80 + i * 66, 60, 40).has_point(pos): pick = i
				if pick >= 0 and Rect2(W - 90, 80 + i * 66, 60, 40).has_point(pos):
					if right_cols[i] == left_cols[pick]:
						links[pick] = i
						SfxBank.play("beep")
						if links.size() == 4: _finish()
					else:
						SfxBank.play("error")
					pick = -1
		"asteroids":
			if not pressed: return
			for r in rocks:
				if pos.distance_to(r.p) < r.r + 12:
					SfxBank.play("beep")
					r.merge(_rock(), true)
					hits += 1
					if hits >= 10: _finish()

func _finish() -> void:
	if done: return
	done = true
	holding = false
	dragging = false
	SfxBank.play("task")
	var cb := on_done
	var h := hud
	var me := self
	# credit the task now; close shortly after (guarded: the minigame may be closed or replaced meanwhile)
	if cb.is_valid(): cb.call()
	get_tree().create_timer(0.5).timeout.connect(func():
		if is_instance_valid(me) and h.mini == me: h.close_minigame())

func _draw_box() -> void:
	box.draw_rect(Rect2(Vector2.ZERO, Vector2(W, H)), Color(0.13, 0.14, 0.22))
	box.draw_rect(Rect2(Vector2.ZERO, Vector2(W, H)), Color(0.47, 0.78, 1, 0.6), false, 3)
	match _type():
		"hold":
			var bc := Color("3ddc6e") if holding else Color("2a8f4c")
			box.draw_rect(Rect2(W / 2 - 90, H / 2 - 40, 180, 80), bc)
			box.draw_rect(Rect2(60, H / 2 + 70, W - 120, 22), Color(0.05, 0.05, 0.1))
			box.draw_rect(Rect2(60, H / 2 + 70, (W - 120) * progress, 22), Color("4ff0ff"))
			box.draw_string(ThemeDB.fallback_font, Vector2(W / 2 - 40, H / 2 + 10), "%d%%" % int(progress * 100), HORIZONTAL_ALIGNMENT_LEFT, -1, 28)
		"card":
			box.draw_rect(Rect2(20, 140, W - 40, 100), Color(0.05, 0.05, 0.1))
			box.draw_rect(Rect2(card_x, 150, 120, 80), Color("ffd23f"))
			box.draw_rect(Rect2(card_x + 10, 160, 40, 30), Color(0.3, 0.3, 0.35))
		"wires":
			for i in 4:
				box.draw_rect(Rect2(30, 80 + i * 66, 60, 40), left_cols[i])
				box.draw_rect(Rect2(W - 90, 80 + i * 66, 60, 40), right_cols[i])
				if i == pick: box.draw_rect(Rect2(26, 76 + i * 66, 68, 48), Color.WHITE, false, 3)
			for a in links:
				var b: int = links[a]
				box.draw_line(Vector2(90, 100 + a * 66), Vector2(W - 90, 100 + b * 66), left_cols[a], 12)
		"asteroids":
			box.draw_circle(Vector2(W / 2, H / 2), 6, Color("4ff0ff"))
			for r in rocks:
				box.draw_circle(r.p, r.r, Color(0.55, 0.45, 0.35))
				box.draw_arc(r.p, r.r, 0, TAU, 20, Color.BLACK, 3)
			box.draw_string(ThemeDB.fallback_font, Vector2(W - 120, 40), "%d/10" % hits, HORIZONTAL_ALIGNMENT_LEFT, -1, 24)
