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
const MEET_W := 1100.0
const MEET_H := 600.0
var meet_cards := {}          # pid (-1 = skip) -> {panel, style, color, alive, badge, dots, ok, no}
var meet_people := {}         # pid -> Color
var meet_timer: Label
var meet_chat: VBoxContainer
var meet_scroll: ScrollContainer
var meet_input: LineEdit
var meet_panel: Control
var meet_sel := -2            # selected card pid (-2 = none)
var meet_voted := false
var meet_pick := -2
var meet_can := false
var meet_sig := ""
var meet_on_vote := Callable()
var meet_on_chat := Callable()

func _process(_d: float) -> void:
	if meet_panel and is_instance_valid(meet_panel):
		var vp := root.get_viewport_rect().size
		var s := minf(1.0, minf(vp.x / (MEET_W + 30.0), vp.y / (MEET_H + 30.0)))
		meet_panel.scale = Vector2(s, s)
		meet_panel.pivot_offset = meet_panel.size / 2.0

func _meet_font(bold: bool) -> Font:
	var base: Font = root.get_theme_default_font()
	if base == null: base = ThemeDB.fallback_font
	if not bold: return base
	var fv := FontVariation.new()
	fv.base_font = base
	fv.variation_embolden = 0.7
	return fv

func _meet_round(col: Color, d: float) -> Panel:
	var p := Panel.new()
	p.custom_minimum_size = Vector2(d, d)
	var s := StyleBoxFlat.new()
	s.bg_color = col
	s.set_corner_radius_all(int(d))
	p.add_theme_stylebox_override("panel", s)
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return p

func _meet_mini_btn(text: String, bg: Color) -> Button:
	var b := _button(text, 22, bg)
	b.custom_minimum_size = Vector2(40, 40)
	b.visible = false
	return b

## Builds one selectable card (player or skip) and registers it in meet_cards.
func _meet_card(pid: int, name_text: String, col: Color, alive: bool, avatar: bool) -> PanelContainer:
	var card := PanelContainer.new()
	card.custom_minimum_size = Vector2(0, 58)
	card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var st := StyleBoxFlat.new()
	st.bg_color = Color(0.08, 0.12, 0.22) if alive else Color(0.11, 0.11, 0.13)
	st.set_corner_radius_all(14)
	st.set_border_width_all(2)
	st.border_color = Color(col.r, col.g, col.b, 0.55) if alive else Color(0.3, 0.3, 0.33)
	st.content_margin_left = 10; st.content_margin_right = 8
	st.content_margin_top = 6; st.content_margin_bottom = 6
	card.add_theme_stylebox_override("panel", st)
	var hb := HBoxContainer.new()
	hb.add_theme_constant_override("separation", 8)
	hb.mouse_filter = Control.MOUSE_FILTER_IGNORE
	card.add_child(hb)
	if avatar:
		var av := _meet_round(col if alive else col.darkened(0.6).lerp(Color(0.3, 0.3, 0.3), 0.6), 42)
		av.custom_minimum_size = Vector2(42, 42)
		var visor := Panel.new()
		var vs := StyleBoxFlat.new()
		vs.bg_color = Color(0.72, 0.95, 1.0) if alive else Color(0.45, 0.5, 0.52)
		vs.set_corner_radius_all(6)
		visor.add_theme_stylebox_override("panel", vs)
		visor.position = Vector2(15, 10); visor.size = Vector2(22, 12)
		visor.mouse_filter = Control.MOUSE_FILTER_IGNORE
		av.add_child(visor)
		var avc := CenterContainer.new()
		avc.mouse_filter = Control.MOUSE_FILTER_IGNORE
		avc.add_child(av)
		hb.add_child(avc)
	var nm := _label(name_text, 21, Color.WHITE if alive else Color(0.5, 0.5, 0.52))
	nm.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	nm.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	nm.clip_text = true
	nm.custom_minimum_size = Vector2(40, 0)
	hb.add_child(nm)
	var badge: Label = null
	var dots: HFlowContainer = null
	var ok: Button = null
	var no: Button = null
	if alive:
		dots = HFlowContainer.new()
		dots.add_theme_constant_override("h_separation", 3)
		dots.add_theme_constant_override("v_separation", 3)
		dots.custom_minimum_size = Vector2(70, 0)
		dots.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		dots.mouse_filter = Control.MOUSE_FILTER_IGNORE
		hb.add_child(dots)
		if pid >= 0:
			badge = _label("✔ " + L.t("i_voted"), 14, Color(0.4, 1, 0.6))
			badge.visible = false
			badge.size_flags_vertical = Control.SIZE_SHRINK_CENTER
			hb.add_child(badge)
		ok = _meet_mini_btn("✔", Color(0.1, 0.5, 0.25))
		no = _meet_mini_btn("✖", Color(0.6, 0.15, 0.2))
		ok.pressed.connect(func(): _meet_confirm(pid))
		no.pressed.connect(func(): meet_sel = -2; _meet_refresh())
		hb.add_child(ok)
		hb.add_child(no)
		card.gui_input.connect(func(ev: InputEvent):
			if ev is InputEventMouseButton and ev.pressed and ev.button_index == MOUSE_BUTTON_LEFT:
				_meet_select(pid))
	else:
		var x := _label("✖", 30, RED)
		x.size_flags_vertical = Control.SIZE_SHRINK_CENTER
		hb.add_child(x)
	meet_cards[pid] = {"panel": card, "style": st, "color": col, "alive": alive, "badge": badge, "dots": dots, "ok": ok, "no": no}
	return card

func _meet_select(pid: int) -> void:
	if meet_voted or not meet_can: return
	meet_sel = pid
	_meet_refresh()

func _meet_confirm(pid: int) -> void:
	if meet_voted or not meet_can: return
	meet_voted = true
	meet_pick = pid
	meet_sel = -2
	SfxBank.play("vote")
	_meet_refresh()
	if meet_on_vote.is_valid(): meet_on_vote.call(pid)

func _meet_refresh() -> void:
	var act := meet_can and not meet_voted
	for pid in meet_cards:
		var c: Dictionary = meet_cards[pid]
		var st: StyleBoxFlat = c["style"]
		var col: Color = c["color"]
		var sel: bool = (pid == meet_sel) and act
		if not c["alive"]:
			pass
		elif sel:
			st.border_color = GOLD
			st.set_border_width_all(4)
			st.bg_color = Color(0.14, 0.2, 0.34)
		elif pid == meet_pick:
			st.border_color = Color(0.4, 1, 0.6)
			st.set_border_width_all(3)
			st.bg_color = Color(0.08, 0.2, 0.18)
		else:
			st.border_color = Color(col.r, col.g, col.b, 0.55)
			st.set_border_width_all(2)
			st.bg_color = Color(0.08, 0.12, 0.22)
		var p: PanelContainer = c["panel"]
		p.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND if (act and c["alive"]) else Control.CURSOR_ARROW
		p.modulate = Color(1, 1, 1, 1) if (act or pid == meet_pick or not c["alive"]) else Color(1, 1, 1, 0.8)
		if c["ok"]:
			(c["ok"] as Button).visible = sel
			(c["no"] as Button).visible = sel

func show_meeting(header: String, people: Array, can_vote: bool, on_vote: Callable, on_chat: Callable) -> void:
	close_meeting()
	meet_on_vote = on_vote
	meet_on_chat = on_chat
	meet_can = can_vote
	meet_voted = false
	meet_sel = -2
	meet_pick = -2
	meet_sig = ""
	meet_people.clear()
	meet_cards.clear()
	meeting = Control.new()
	meeting.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	root.add_child(meeting)
	var dim := ColorRect.new()
	dim.color = Color(0, 0.02, 0.06, 0.78)
	dim.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	meeting.add_child(dim)
	var c := CenterContainer.new()
	c.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	c.mouse_filter = Control.MOUSE_FILTER_IGNORE
	meeting.add_child(c)
	var p := PanelContainer.new()
	var ps := _panel_style(Color(0.035, 0.06, 0.12, 1.0), Color(0.3, 0.85, 1.0, 0.95))
	ps.set_border_width_all(3)
	ps.set_corner_radius_all(24)
	ps.set_content_margin_all(16)
	ps.shadow_color = Color(0.2, 0.7, 1.0, 0.25)
	ps.shadow_size = 18
	p.add_theme_stylebox_override("panel", ps)
	p.custom_minimum_size = Vector2(MEET_W, MEET_H)
	p.pivot_offset = Vector2(MEET_W, MEET_H) / 2.0
	c.add_child(p)
	meet_panel = p
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 10)
	p.add_child(v)
	# header
	var top := HBoxContainer.new()
	top.add_theme_constant_override("separation", 12)
	v.add_child(top)
	var tv := VBoxContainer.new()
	tv.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	tv.add_theme_constant_override("separation", 0)
	tv.mouse_filter = Control.MOUSE_FILTER_IGNORE
	top.add_child(tv)
	tv.add_child(_label(L.t("who"), 36, Color(0.6, 0.95, 1.0)))
	tv.add_child(_label(header, 20, GOLD))
	meet_timer = _label("", 32, Color.WHITE)
	meet_timer.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	top.add_child(meet_timer)
	var sep := ColorRect.new()
	sep.color = Color(0.3, 0.85, 1.0, 0.35)
	sep.custom_minimum_size = Vector2(0, 2)
	sep.mouse_filter = Control.MOUSE_FILTER_IGNORE
	v.add_child(sep)
	# body
	var body := HBoxContainer.new()
	body.add_theme_constant_override("separation", 14)
	body.size_flags_vertical = Control.SIZE_EXPAND_FILL
	v.add_child(body)
	var left := VBoxContainer.new()
	left.add_theme_constant_override("separation", 8)
	left.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	body.add_child(left)
	var gs := ScrollContainer.new()
	gs.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	gs.size_flags_vertical = Control.SIZE_EXPAND_FILL
	left.add_child(gs)
	var g := GridContainer.new()
	g.columns = 2
	g.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	g.add_theme_constant_override("h_separation", 8)
	g.add_theme_constant_override("v_separation", 8)
	gs.add_child(g)
	for person in people:   # {pid, name, color, alive}
		var pid: int = person.pid
		var col: Color = person.color
		meet_people[pid] = col
		g.add_child(_meet_card(pid, str(person.name), col, bool(person.alive), true))
	var skip_card := _meet_card(-1, L.t("skip"), Color(0.6, 0.7, 0.85), true, false)
	left.add_child(skip_card)
	# chat column
	var side := VBoxContainer.new()
	side.custom_minimum_size = Vector2(380, 0)
	side.add_theme_constant_override("separation", 8)
	body.add_child(side)
	var chat_bg := PanelContainer.new()
	var cs := _panel_style(Color(0.02, 0.04, 0.09), Color(0.3, 0.85, 1.0, 0.4))
	cs.set_corner_radius_all(14)
	cs.set_content_margin_all(8)
	chat_bg.add_theme_stylebox_override("panel", cs)
	chat_bg.size_flags_vertical = Control.SIZE_EXPAND_FILL
	side.add_child(chat_bg)
	meet_scroll = ScrollContainer.new()
	meet_scroll.horizontal_scroll_mode = ScrollContainer.SCROLL_MODE_DISABLED
	chat_bg.add_child(meet_scroll)
	meet_chat = VBoxContainer.new()
	meet_chat.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	meet_chat.add_theme_constant_override("separation", 6)
	meet_scroll.add_child(meet_chat)
	var qc := GridContainer.new()
	qc.columns = 2
	qc.add_theme_constant_override("h_separation", 6)
	qc.add_theme_constant_override("v_separation", 6)
	side.add_child(qc)
	for key in ["qc_where", "qc_sus", "qc_skip", "qc_safe"]:
		var msg: String = L.t(key)
		var qb := _button(msg, 16, Color(0.1, 0.2, 0.36))
		qb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		qb.clip_text = true
		qb.pressed.connect(func(): SfxBank.play("click"); _meet_send_text(msg))
		qc.add_child(qb)
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 6)
	side.add_child(row)
	meet_input = LineEdit.new()
	meet_input.placeholder_text = L.t("type_msg")
	meet_input.max_length = 80
	meet_input.add_theme_font_size_override("font_size", 18)
	meet_input.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	meet_input.custom_minimum_size = Vector2(0, 44)
	meet_input.text_submitted.connect(func(_t: String): _meet_send())
	row.add_child(meet_input)
	var sb := _button("➤", 22, Color(0.1, 0.45, 0.6), func(): _meet_send())
	sb.custom_minimum_size = Vector2(52, 44)
	row.add_child(sb)
	_meet_refresh()

func _meet_send() -> void:
	if meet_input == null: return
	var t := meet_input.text.strip_edges()
	meet_input.text = ""
	_meet_send_text(t)

func _meet_send_text(t: String) -> void:
	t = t.strip_edges().left(80)
	if t == "": return
	if meet_on_chat.is_valid(): meet_on_chat.call(t)

func meeting_chat(who: String, col: Color, text: String) -> void:
	if not meet_chat or not is_instance_valid(meet_chat): return
	var bub := PanelContainer.new()
	bub.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var bs := StyleBoxFlat.new()
	bs.bg_color = Color(0.1, 0.14, 0.24)
	bs.set_corner_radius_all(12)
	bs.set_content_margin_all(8)
	bub.add_theme_stylebox_override("panel", bs)
	var vb := VBoxContainer.new()
	vb.add_theme_constant_override("separation", 2)
	bub.add_child(vb)
	var hb := HBoxContainer.new()
	hb.add_theme_constant_override("separation", 6)
	vb.add_child(hb)
	var dotc := CenterContainer.new()
	dotc.add_child(_meet_round(col, 14))
	hb.add_child(dotc)
	var nl := Label.new()
	nl.text = who
	nl.add_theme_font_override("font", _meet_font(true))
	nl.add_theme_font_size_override("font_size", 17)
	nl.add_theme_color_override("font_color", col.lightened(0.45))
	hb.add_child(nl)
	var tl := Label.new()
	tl.text = text
	tl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	tl.custom_minimum_size = Vector2(10, 0)
	tl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	tl.add_theme_font_size_override("font_size", 18)
	tl.add_theme_color_override("font_color", Color.WHITE)
	vb.add_child(tl)
	meet_chat.add_child(bub)
	while meet_chat.get_child_count() > 40:
		meet_chat.get_child(0).free()
	await get_tree().process_frame
	await get_tree().process_frame
	if meet_scroll and is_instance_valid(meet_scroll):
		meet_scroll.scroll_vertical = int(meet_scroll.get_v_scroll_bar().max_value)

func update_meeting(stage_text: String, votes: Dictionary, can_vote: bool, reveal: bool) -> void:
	if not meeting or not is_instance_valid(meeting): return
	meet_timer.text = stage_text
	if meet_can != can_vote:
		meet_can = can_vote
		if not can_vote: meet_sel = -2
		_meet_refresh()
	var sig := str(votes) + str(reveal)
	if sig == meet_sig: return
	meet_sig = sig
	for pid in meet_cards:
		var c: Dictionary = meet_cards[pid]
		if c["badge"]: (c["badge"] as Label).visible = (not reveal) and votes.has(pid)
		if c["dots"]:
			var d: HFlowContainer = c["dots"]
			for ch in d.get_children(): ch.free()
	if reveal:
		for voter in votes:
			var target: int = int(votes[voter])
			if not meet_cards.has(target): continue
			var d2: HFlowContainer = meet_cards[target]["dots"]
			if d2 == null: continue
			var vcol: Color = meet_people.get(int(voter), Color.WHITE)
			d2.add_child(_meet_round(vcol, 14))

func close_meeting() -> void:
	if meeting:
		meeting.queue_free()
		meeting = null
	meet_chat = null
	meet_scroll = null
	meet_input = null
	meet_timer = null
	meet_panel = null
	meet_cards.clear()
	meet_people.clear()
	meet_on_vote = Callable()
	meet_on_chat = Callable()
	meet_sel = -2
	meet_voted = false
	meet_pick = -2
	meet_can = false
	meet_sig = ""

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
