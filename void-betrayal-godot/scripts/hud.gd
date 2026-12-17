## Every 2D screen of the game, built in code so it scales on PC and phones:
## dropship panel (ROOM SETTINGS, START, countdown), action buttons, task list, fog,
## meeting + voting, ejection, end screen, wardrobe, settings, minigames.
class_name Hud
extends CanvasLayer

var main: Node
var root: Control
var fog: ColorRect
var title: Label
var room_label: Label
var toast_label: Label
var joy: VJoystick
# dropship
var lobby_box: Control
var rows_box: VBoxContainer
var start_btn: Button
var host_label: Label
var wait_label: Label
var count_label: Label
# station
var game_box: Control
var task_panel: PanelContainer
var task_bar: ProgressBar
var task_list: VBoxContainer
var btn := {}            # use / report / kill / vent
var cd_label: Label
# overlays
var overlay: Control
var popup: Control
var meeting: Control
var mini: Control

const CYAN := Color("4ff0ff")
const GOLD := Color("ffd23f")
const RED := Color("ff3b4f")

func _init(m: Node) -> void:
	main = m
	layer = 5

func _ready() -> void:
	root = Control.new()
	root.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)
	# fog of war (darkness outside your vision circle)
	fog = ColorRect.new()
	fog.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	fog.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var sm := ShaderMaterial.new()
	sm.shader = load("res://shaders/fog.gdshader")
	fog.material = sm
	fog.visible = false
	root.add_child(fog)
	title = _label(L.t("title") + "  •  " + L.t("dropship"), 24, CYAN)
	title.position = Vector2(20, 12)
	root.add_child(title)
	room_label = _label("", 30, Color.WHITE)
	pin(room_label, 0.5, 0, -300, 14, 600, 40)
	room_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	root.add_child(room_label)
	_build_lobby()
	_build_game()
	joy = VJoystick.new()
	root.add_child(joy)
	toast_label = _label("", 24, Color.WHITE)
	pin(toast_label, 0.5, 0.5, -400, 110, 800, 40)
	toast_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	root.add_child(toast_label)
	overlay = Control.new()
	overlay.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	overlay.visible = false
	root.add_child(overlay)

# ------------------------------------------------------------------ helpers
## Pin a control to an anchor point (ax, ay in 0..1) with an offset box (x, y, w, h) in pixels.
static func pin(c: Control, ax: float, ay: float, x: float, y: float, w: float, h: float) -> void:
	c.anchor_left = ax; c.anchor_right = ax; c.anchor_top = ay; c.anchor_bottom = ay
	c.offset_left = x; c.offset_top = y; c.offset_right = x + w; c.offset_bottom = y + h

func _label(text: String, size: int, col: Color) -> Label:
	var l := Label.new()
	l.text = text
	var ls := LabelSettings.new()
	ls.font_size = size
	ls.font_color = col
	ls.outline_size = maxi(4, size / 4)
	ls.outline_color = Color.BLACK
	l.label_settings = ls
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return l

func _panel_style(bg := Color(0.09, 0.1, 0.22, 0.9), border := Color(0.47, 0.78, 1, 0.45)) -> StyleBoxFlat:
	var s := StyleBoxFlat.new()
	s.bg_color = bg
	s.border_color = border
	s.set_border_width_all(2)
	s.set_corner_radius_all(16)
	s.set_content_margin_all(12)
	return s

func _button(text: String, size := 22, bg := Color(0.16, 0.16, 0.36), cb := Callable()) -> Button:
	var b := Button.new()
	b.text = text
	b.add_theme_font_size_override("font_size", size)
	for st in ["normal", "hover", "pressed", "disabled"]:
		var s := _panel_style(bg.lightened(0.12) if st == "hover" else bg.darkened(0.2) if st == "pressed" else bg, Color(1, 1, 1, 0.35))
		s.set_content_margin_all(10)
		b.add_theme_stylebox_override(st, s)
	b.focus_mode = Control.FOCUS_NONE
	if cb.is_valid():
		b.pressed.connect(func(): SfxBank.play("click"); cb.call())
	return b

func toast(text: String, secs := 2.0) -> void:
	toast_label.text = text
	toast_label.modulate.a = 1.0
	var tw := create_tween()
	tw.tween_interval(secs)
	tw.tween_property(toast_label, "modulate:a", 0.0, 0.5)

# ------------------------------------------------------------------ dropship
func _build_lobby() -> void:
	lobby_box = Control.new()
	lobby_box.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	lobby_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	root.add_child(lobby_box)
	var panel := PanelContainer.new()
	panel.add_theme_stylebox_override("panel", _panel_style())
	pin(panel, 1, 0, -300, 64, 280, 0)
	lobby_box.add_child(panel)
	var v := VBoxContainer.new()
	panel.add_child(v)
	var h := _label(L.t("room_settings"), 22, CYAN)
	h.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(h)
	rows_box = VBoxContainer.new()
	v.add_child(rows_box)
	var hb := HBoxContainer.new()
	v.add_child(hb)
	var e := _button("✎ " + L.t("edit"), 18, Color(0.16, 0.16, 0.36), func(): main.open_settings())
	e.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hb.add_child(e)
	var lg := _button(L.t("lang"), 18, Color(0.16, 0.16, 0.36), func(): main.toggle_lang())
	lg.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hb.add_child(lg)
	start_btn = _button("▶ " + L.t("start"), 30, Color(0.1, 0.62, 0.32), func(): main.press_start())
	pin(start_btn, 1, 1, -300, -96, 280, 76)
	lobby_box.add_child(start_btn)
	host_label = _label("", 20, GOLD)
	pin(host_label, 0.5, 1, -300, -40, 600, 30)
	host_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	lobby_box.add_child(host_label)
	wait_label = _label("", 28, Color.WHITE)
	pin(wait_label, 0.5, 1, -400, -84, 800, 40)
	wait_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	lobby_box.add_child(wait_label)
	count_label = _label("", 150, GOLD)
	pin(count_label, 0.5, 0.42, -200, -120, 400, 240)
	count_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	count_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	count_label.pivot_offset = Vector2(200, 120)
	lobby_box.add_child(count_label)

func update_lobby(n: int, max_n: int, traitors: int, need: int, host_name: String, countdown: float) -> void:
	var rows := [[L.t("map"), L.t("map_name")], [L.t("players"), "%d/%d" % [n, max_n]], [L.t("mode"), L.t("classic")],
		[L.t("traitors"), str(traitors)], [L.t("privacy"), L.t("local")], [L.t("ping"), "— ms"]]
	var key := str(rows)
	if rows_box.get_meta("k", "") != key:
		rows_box.set_meta("k", key)
		for c in rows_box.get_children(): c.queue_free()
		for r in rows:
			var hb := HBoxContainer.new()
			var a := _label(r[0], 17, Color(0.66, 0.68, 0.85))
			a.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			hb.add_child(a)
			hb.add_child(_label(r[1], 17, Color.WHITE))
			rows_box.add_child(hb)
	host_label.text = L.t("host") + ": " + host_name
	start_btn.visible = countdown < 0.0
	start_btn.modulate = Color.WHITE if n >= need else Color(0.6, 0.6, 0.6)
	if countdown >= 0.0:
		wait_label.text = L.t("starting") + " %d..." % ceili(countdown)
		var k := ceili(countdown)
		count_label.text = str(maxi(1, k))
		var f := countdown - floorf(countdown)
		count_label.scale = Vector2.ONE * (1.0 + f * 0.5)
		count_label.modulate.a = 0.4 + 0.6 * f
	else:
		count_label.text = ""
		wait_label.text = L.t("waiting") if n < need else ""

func set_mode(m: String) -> void:
	lobby_box.visible = m == "lobby"
	game_box.visible = m == "game"
	title.text = L.t("title") + "  •  " + L.t("dropship") if m == "lobby" else ""
	fog.visible = m == "game"
	if m != "game": room_label.text = ""

# ------------------------------------------------------------------ station HUD
func _build_game() -> void:
	game_box = Control.new()
	game_box.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	game_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	game_box.visible = false
	root.add_child(game_box)
	task_panel = PanelContainer.new()
	task_panel.add_theme_stylebox_override("panel", _panel_style(Color(0.05, 0.06, 0.14, 0.82)))
	task_panel.position = Vector2(14, 14)
	task_panel.custom_minimum_size = Vector2(300, 0)
	game_box.add_child(task_panel)
	var v := VBoxContainer.new()
	task_panel.add_child(v)
	task_bar = ProgressBar.new()
	task_bar.custom_minimum_size = Vector2(280, 26)
	task_bar.show_percentage = false
	var fill := StyleBoxFlat.new()
	fill.bg_color = Color("3ddc6e")
	fill.set_corner_radius_all(6)
	task_bar.add_theme_stylebox_override("fill", fill)
	var bgs := StyleBoxFlat.new()
	bgs.bg_color = Color(0.2, 0.22, 0.35)
	bgs.set_corner_radius_all(6)
	task_bar.add_theme_stylebox_override("background", bgs)
	v.add_child(task_bar)
	var tl := _label(L.t("total_tasks"), 15, Color.WHITE)
	v.add_child(tl)
	task_list = VBoxContainer.new()
	v.add_child(task_list)
	var grid := HBoxContainer.new()
	pin(grid, 1, 1, -500, -130, 480, 110)
	grid.alignment = BoxContainer.ALIGNMENT_END
	grid.add_theme_constant_override("separation", 12)
	grid.layout_direction = Control.LAYOUT_DIRECTION_LTR
	game_box.add_child(grid)
	for k in ["vent", "kill", "report", "use"]:
		var col: Color = {"use": Color(0.12, 0.3, 0.42), "report": Color(0.45, 0.33, 0.05), "kill": Color(0.5, 0.06, 0.12), "vent": Color(0.25, 0.27, 0.36)}[k]
		var icon: String = {"use": "✋", "report": "📢", "kill": "🔪", "vent": "🕳"}[k]
		var b := _button(icon + "\n" + L.t(k), 20, col, func(): main.press_action(k))
		b.custom_minimum_size = Vector2(110, 110)
		grid.add_child(b)
		btn[k] = b
	cd_label = _label("", 40, Color.WHITE)
	btn["kill"].add_child(cd_label)
	cd_label.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	cd_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	cd_label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER

func update_game(info: Dictionary) -> void:
	task_bar.value = info.progress * 100.0
	var key := str(info.lines)
	if task_list.get_meta("k", "") != key:
		task_list.set_meta("k", key)
		for c in task_list.get_children(): c.queue_free()
		for ln in info.lines:
			task_list.add_child(_label(ln[0], 16, ln[1]))
	for k in btn:
		btn[k].visible = info.show[k]
		btn[k].disabled = not info.on[k]
		btn[k].modulate.a = 1.0 if info.on[k] else 0.45
	btn["use"].text = "✋\n" + info.use_label
	cd_label.text = str(ceili(info.kill_cd)) if info.kill_cd > 0.0 else ""
	room_label.text = info.room

func set_fog(center_uv: Vector2, radius_uv: float, aspect: float, on: bool) -> void:
	fog.visible = on
	if on:
		var m := fog.material as ShaderMaterial
		m.set_shader_parameter("center", center_uv)
		m.set_shader_parameter("radius", radius_uv)
		m.set_shader_parameter("aspect", aspect)

# ------------------------------------------------------------------ overlays
func clear_overlay() -> void:
	for c in overlay.get_children(): c.queue_free()
	overlay.visible = false

func _dim(alpha := 0.88, col := Color.BLACK) -> ColorRect:
	var r := ColorRect.new()
	r.color = Color(col.r, col.g, col.b, alpha)
	r.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	overlay.add_child(r)
	overlay.visible = true
	return r

func _center_box() -> VBoxContainer:
	var c := CenterContainer.new()
	c.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	overlay.add_child(c)
	var v := VBoxContainer.new()
	v.alignment = BoxContainer.ALIGNMENT_CENTER
	v.add_theme_constant_override("separation", 14)
	c.add_child(v)
	return v

func flash(text: String, col: Color, secs := 1.8) -> void:
	clear_overlay()
	_dim(0.7, col.darkened(0.7))
	var v := _center_box()
	var l := _label(text, 64, col)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(l)
	get_tree().create_timer(secs).timeout.connect(func(): if overlay.get_child_count() and l.is_inside_tree(): clear_overlay())

func show_eject(text: String, sub: String) -> void:
	clear_overlay()
	_dim(1.0)
	var v := _center_box()
	var l := _label("", 44, Color.WHITE)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(l)
	var s := _label("", 26, Color(0.75, 0.78, 0.95))
	s.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(s)
	# typewriter
	var tw := create_tween()
	tw.tween_method(func(n: int): l.text = text.substr(0, n), 0, text.length(), 1.6).set_delay(0.5)
	tw.tween_callback(func(): s.text = sub)

func show_end(won: bool, headline: String, winners: Array, on_back: Callable) -> void:
	clear_overlay()
	_dim(0.85, Color(0.0, 0.1, 0.2) if won else Color(0.25, 0.0, 0.04))
	var v := _center_box()
	var t := _label(L.t("victory") if won else L.t("defeat"), 84, CYAN if won else RED)
	t.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(t)
	var h := _label(headline, 28, Color.WHITE)
	h.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(h)
	var names := HBoxContainer.new()
	names.alignment = BoxContainer.ALIGNMENT_CENTER
	names.add_theme_constant_override("separation", 18)
	for w in winners:
		names.add_child(_label("● " + w[0], 24, w[1]))
	v.add_child(names)
	var b := _button(L.t("back"), 26, Color(0.16, 0.2, 0.5), on_back)
	b.custom_minimum_size = Vector2(320, 64)
	v.add_child(b)

# ------------------------------------------------------------------ popups (wardrobe / settings)
func close_popup() -> void:
	if popup:
		popup.queue_free()
		popup = null

func _popup(title_text: String) -> VBoxContainer:
	close_popup()
	popup = CenterContainer.new()
	popup.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.add_child(popup)
	var p := PanelContainer.new()
	p.add_theme_stylebox_override("panel", _panel_style(Color(0.07, 0.07, 0.17, 0.96)))
	popup.add_child(p)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 12)
	p.add_child(v)
	var h := _label(title_text, 28, CYAN)
	h.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(h)
	return v

func open_wardrobe(colors: Array, current: Color, taken: Array, on_pick: Callable) -> void:
	var v := _popup("👕 " + L.t("wardrobe"))
	var g := GridContainer.new()
	g.columns = 6
	g.add_theme_constant_override("h_separation", 10)
	g.add_theme_constant_override("v_separation", 10)
	v.add_child(g)
	for c in colors:
		var b := Button.new()
		b.custom_minimum_size = Vector2(64, 64)
		b.focus_mode = Control.FOCUS_NONE
		var s := StyleBoxFlat.new()
		s.bg_color = c if not taken.has(c) else c.darkened(0.7)
		s.set_corner_radius_all(32)
		s.set_border_width_all(5 if c == current else 2)
		s.border_color = Color.WHITE if c == current else Color.BLACK
		for st in ["normal", "hover", "pressed"]: b.add_theme_stylebox_override(st, s)
		b.disabled = taken.has(c)
		b.pressed.connect(func(): SfxBank.play("click"); on_pick.call(c); open_wardrobe(colors, c, taken, on_pick))
		g.add_child(b)
	v.add_child(_button(L.t("close"), 20, Color(0.2, 0.2, 0.4), close_popup))

func open_settings(s: Dictionary, on_change: Callable) -> void:
	var v := _popup("⚙ " + L.t("settings"))
	for row in [["traitors", 1, 3, 1, ""], ["bots", 3, 14, 1, ""], ["kill_cd", 10, 60, 5, "s"], ["tasks_n", 2, 8, 1, ""]]:
		var key: String = row[0]
		var hb := HBoxContainer.new()
		hb.add_theme_constant_override("separation", 10)
		var name_l := _label(L.t(key), 22, Color.WHITE)
		name_l.custom_minimum_size = Vector2(190, 0)
		hb.add_child(name_l)
		var val := _label(str(s[key]) + row[4], 24, GOLD)
		val.custom_minimum_size = Vector2(70, 0)
		val.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		var minus := _button("−", 24, Color(0.2, 0.2, 0.4), func():
			s[key] = clampi(int(s[key]) - row[3], row[1], row[2]); val.text = str(s[key]) + row[4]; on_change.call())
		var plus := _button("+", 24, Color(0.2, 0.2, 0.4), func():
			s[key] = clampi(int(s[key]) + row[3], row[1], row[2]); val.text = str(s[key]) + row[4]; on_change.call())
		hb.add_child(minus)
		hb.add_child(val)
		hb.add_child(plus)
		v.add_child(hb)
	v.add_child(_button(L.t("close"), 20, Color(0.2, 0.2, 0.4), close_popup))

# ------------------------------------------------------------------ meeting
var meet_cards := {}
var meet_timer: Label
var meet_chat: VBoxContainer
var meet_skip: Button

func show_meeting(header: String, people: Array, can_vote: bool, on_vote: Callable) -> void:
	close_meeting()
	meeting = Control.new()
	meeting.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.add_child(meeting)
	var dim := ColorRect.new()
	dim.color = Color(0, 0, 0, 0.55)
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	meeting.add_child(dim)
	var c := CenterContainer.new()
	c.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	meeting.add_child(c)
	var p := PanelContainer.new()
	p.add_theme_stylebox_override("panel", _panel_style(Color(0.62, 0.68, 0.82, 0.97), Color(0.1, 0.1, 0.2)))
	c.add_child(p)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 10)
	p.add_child(v)
	var h := _label(L.t("who"), 34, Color.WHITE)
	h.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(h)
	var sub := _label(header, 20, Color(1, 0.95, 0.7))
	sub.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	v.add_child(sub)
	var hb := HBoxContainer.new()
	hb.add_theme_constant_override("separation", 12)
	v.add_child(hb)
	var g := GridContainer.new()
	g.columns = 2
	g.add_theme_constant_override("h_separation", 8)
	g.add_theme_constant_override("v_separation", 8)
	hb.add_child(g)
	meet_cards.clear()
	for person in people:   # {pid, name, color, alive}
		var b := Button.new()
		b.custom_minimum_size = Vector2(250, 54)
		b.focus_mode = Control.FOCUS_NONE
		b.alignment = HORIZONTAL_ALIGNMENT_LEFT
		b.add_theme_font_size_override("font_size", 20)
		b.text = "  ●  " + person.name + ("  ✖" if not person.alive else "")
		b.add_theme_color_override("font_color", person.color.lightened(0.2) if person.alive else Color(0.5, 0.5, 0.5))
		var st := _panel_style(Color(0.12, 0.13, 0.25) if person.alive else Color(0.2, 0.2, 0.22), person.color)
		st.set_content_margin_all(6)
		for sname in ["normal", "hover", "pressed", "disabled"]: b.add_theme_stylebox_override(sname, st)
		b.disabled = not person.alive or not can_vote
		var pid: int = person.pid
		b.pressed.connect(func(): SfxBank.play("vote"); on_vote.call(pid))
		g.add_child(b)
		meet_cards[pid] = b
	var side := VBoxContainer.new()
	side.custom_minimum_size = Vector2(300, 0)
	hb.add_child(side)
	var chat_bg := PanelContainer.new()
	chat_bg.add_theme_stylebox_override("panel", _panel_style(Color(1, 1, 1, 0.92), Color(0, 0, 0, 0.3)))
	chat_bg.custom_minimum_size = Vector2(300, 260)
	side.add_child(chat_bg)
	meet_chat = VBoxContainer.new()
	chat_bg.add_child(meet_chat)
	var foot := HBoxContainer.new()
	v.add_child(foot)
	meet_skip = _button(L.t("skip"), 22, Color(0.3, 0.32, 0.45), func(): on_vote.call(-1))
	meet_skip.disabled = not can_vote
	foot.add_child(meet_skip)
	meet_timer = _label("", 22, Color.WHITE)
	meet_timer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	meet_timer.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	foot.add_child(meet_timer)

func meeting_chat(who: String, col: Color, text: String) -> void:
	if not meet_chat: return
	var l := Label.new()
	l.text = "● " + who + ": " + text
	l.add_theme_color_override("font_color", col.darkened(0.45))
	l.add_theme_font_size_override("font_size", 16)
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.custom_minimum_size = Vector2(280, 0)
	meet_chat.add_child(l)
	while meet_chat.get_child_count() > 9: meet_chat.get_child(0).free()

func update_meeting(stage_text: String, voted: Array, can_vote: bool, results: Dictionary) -> void:
	if not meeting: return
	meet_timer.text = stage_text
	for pid in meet_cards:
		var b: Button = meet_cards[pid]
		var base: String = b.text.split("   [")[0]
		var tag := ""
		if results.size() > 0:
			tag = "   [" + str(results.get(pid, 0)) + "]"
		elif voted.has(pid):
			tag = "   [✔ " + L.t("voted") + "]"
		b.text = base + tag
		if not can_vote: b.disabled = true
	if not can_vote: meet_skip.disabled = true
	if results.size() > 0: meet_skip.text = L.t("skip") + " [" + str(results.get(-1, 0)) + "]"

func close_meeting() -> void:
	if meeting:
		meeting.queue_free()
		meeting = null
		meet_chat = null

# ------------------------------------------------------------------ minigames
func open_minigame(kind: String, on_done: Callable) -> void:
	close_minigame()
	mini = Minigame.new(kind, on_done, self)
	root.add_child(mini)

func close_minigame() -> void:
	if mini:
		mini.queue_free()
		mini = null

func minigame_open() -> bool:
	return mini != null
