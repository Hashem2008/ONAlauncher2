## Cinematic role reveal (7.5 s) on a small 3D stage far below the station:
##  0.0-1.7 s  black, spotlight, the hero lifts a finger to its visor: "Shhh"
##  1.7-2.3 s  a curtain of light sweeps across and reveals the role backdrop
##  2.3-6.7 s  title + team, breathing hero, drifting team (traitor: red, lightning, sparks)
##  6.7-7.5 s  fade to black, then `finished`
class_name Reveal
extends Node3D

signal finished

const DUR := 7.5
const MODEL := preload("res://assets/models/voidling.glb")

var traitor := false
var title_text := ""
var sub_text := ""
var t := 0.0
var cam: Camera3D
var bg_mat: ShaderMaterial
var hero: Node3D
var hand: Node3D
var team: Array[Node3D] = []
var names: Array[Label3D] = []
var spot: OmniLight3D
var layer: CanvasLayer
var ov: Control
var title_l: Label
var sub_l: Label
var bolts: Array = []
var sparks: Array = []
var played := false
var next_bolt := 0.0

func setup(me: Voidling, mates: Array, is_traitor: bool, sub: String) -> void:
	traitor = is_traitor
	title_text = L.t("traitor") if is_traitor else L.t("crew")
	sub_text = sub
	position = Vector3(0, -200, 0)
	# backdrop
	var q := MeshInstance3D.new()
	var qm := QuadMesh.new()
	qm.size = Vector2(26, 15)
	q.mesh = qm
	q.position = Vector3(0, 2.5, -6)
	bg_mat = ShaderMaterial.new()
	bg_mat.shader = load("res://shaders/reveal_bg.gdshader")
	if traitor:
		bg_mat.set_shader_parameter("c_center", Color(1.0, 0.3, 0.36))
		bg_mat.set_shader_parameter("c_mid", Color(0.6, 0.04, 0.12))
		bg_mat.set_shader_parameter("c_edge", Color(0.1, 0.0, 0.03))
	q.material_override = bg_mat
	add_child(q)
	# floor glow
	var fl := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(26, 12)
	fl.mesh = pm
	var fm := StandardMaterial3D.new()
	fm.albedo_color = Color(0.05, 0.08, 0.2) if not traitor else Color(0.2, 0.02, 0.05)
	fl.material_override = fm
	add_child(fl)
	# characters
	hero = _voidling(me.color)
	add_child(hero)
	hand = _hand(me.color)
	hero.add_child(hand)
	var i := 0
	for v in mates:
		if v == me: continue
		var side := -1.0 if i % 2 == 0 else 1.0
		var rank := float(i / 2 + 1)
		var n := _voidling(v.color)
		n.position = Vector3(side * rank * 1.15, 0, -rank * 0.9)
		n.rotation.y = -side * 0.25
		n.scale = Vector3.ONE * 0.92
		n.visible = false
		add_child(n)
		team.append(n)
		var lb := Label3D.new()
		lb.text = v.display_name
		lb.font_size = 40
		lb.outline_size = 10
		lb.pixel_size = 0.006
		lb.position = Vector3(0, -0.25, 0.4)
		lb.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		n.add_child(lb)
		i += 1
		if i >= 12: break
	# lights + camera
	spot = OmniLight3D.new()
	spot.position = Vector3(0, 2.6, 2.2)
	spot.omni_range = 7
	spot.light_energy = 1.4
	spot.light_color = Color(0.85, 0.9, 1)
	add_child(spot)
	cam = Camera3D.new()
	cam.position = Vector3(0, 1.35, 6.2)
	cam.fov = 38
	add_child(cam)
	# 2D overlay
	layer = CanvasLayer.new()
	layer.layer = 20
	add_child(layer)
	ov = Control.new()
	ov.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	ov.draw.connect(_draw_ov)
	layer.add_child(ov)
	title_l = _label(84)
	Hud.pin(title_l, 0.5, 0.0, -500, 24, 1000, 110)
	ov.add_child(title_l)
	sub_l = _label(30)
	Hud.pin(sub_l, 0.5, 0.0, -500, 130, 1000, 50)
	ov.add_child(sub_l)

func _label(size: int) -> Label:
	var l := Label.new()
	var ls := LabelSettings.new()
	ls.font_size = size
	ls.outline_size = size / 6
	ls.outline_color = Color(0, 0, 0, 0.7)
	l.label_settings = ls
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.modulate.a = 0.0
	return l

func _voidling(c: Color) -> Node3D:
	var m := MODEL.instantiate() as Node3D
	Toon.apply(m, 0.03)
	Toon.tint(m, "Body", c)
	Toon.tint(m, "BodyShade", c.darkened(0.35))
	return m

## mitten + one raised finger, same colour as the body
func _hand(c: Color) -> Node3D:
	var h := Node3D.new()
	var mat := StandardMaterial3D.new()
	mat.albedo_color = c
	mat.diffuse_mode = BaseMaterial3D.DIFFUSE_TOON
	var mitt := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.12
	sm.height = 0.22
	mitt.mesh = sm
	mitt.material_override = mat
	h.add_child(mitt)
	var finger := MeshInstance3D.new()
	var cm := CapsuleMesh.new()
	cm.radius = 0.04
	cm.height = 0.24
	finger.mesh = cm
	finger.position = Vector3(0, 0.15, 0)
	finger.material_override = mat
	h.add_child(finger)
	h.position = Vector3(0.05, 0.35, 0.42)
	return h

func start() -> void:
	cam.look_at(global_position + Vector3(0, 0.95, 0))
	cam.make_current()
	SfxBank.play("shhh")

func _process(delta: float) -> void:
	t += delta
	# hand rises to the visor during the "shhh", then drops away
	var k := clampf(t / 0.7, 0.0, 1.0)
	hand.position.y = lerpf(0.35, 0.86, k) if t < 1.7 else lerpf(hand.position.y, 0.2, delta * 6.0)
	hand.visible = t < 2.2
	if t < 1.7:
		bg_mat.set_shader_parameter("reveal", 0.0)
		spot.light_energy = 1.2 * minf(1.0, t / 0.5)
	else:
		if not played:
			played = true
			SfxBank.play("reveal_traitor" if traitor else "reveal_crew")
			for n in team: n.visible = true
		bg_mat.set_shader_parameter("reveal", 1.0)
		spot.light_energy = 1.6
		var a := clampf((t - 2.0) / 0.5, 0.0, 1.0) * _fade()
		title_l.text = title_text
		title_l.modulate = Color(1, 0.3, 0.38, a) if traitor else Color(0.75, 0.98, 1, a)
		sub_l.text = sub_text
		sub_l.modulate.a = a
	# breathing hero, drifting team
	hero.scale = Vector3(1.0 - sin(t * 2.4) * 0.02, 1.0 + sin(t * 2.4) * 0.035, 1.0 - sin(t * 2.4) * 0.02)
	for i in team.size():
		team[i].position.x += sin(t * 0.5 + i) * 0.0025
	cam.position.z = 6.2 - minf(t, DUR) * 0.06
	# traitor lightning + sparks
	if traitor and t > 1.7 and t > next_bolt:
		next_bolt = t + randf_range(0.3, 0.8)
		bolts.append({"t": t, "pts": _bolt()})
		if randf() < 0.6: SfxBank.play("crackle", -6.0)
	if t > 1.7 and randf() < (0.8 if traitor else 0.4):
		var vs := ov.get_viewport_rect().size
		sparks.append({"p": Vector2(randf() * vs.x, vs.y + 10), "v": Vector2(randf_range(-30, 30), -randf_range(60, 200)), "l": 3.0})
	for s in sparks:
		s.p += s.v * delta
		s.l -= delta
	sparks = sparks.filter(func(s): return s.l > 0)
	bolts = bolts.filter(func(b): return t - b.t < 0.3)
	ov.queue_redraw()
	if t >= DUR:
		finished.emit()
		queue_free()

func _fade() -> float:
	return clampf((DUR - t) / 0.8, 0.0, 1.0)

func _bolt() -> PackedVector2Array:
	var vs := ov.get_viewport_rect().size
	var a := Vector2(randf() * vs.x, 0)
	var b := Vector2(vs.x * 0.5 + randf_range(-0.35, 0.35) * vs.x, vs.y * randf_range(0.4, 0.9))
	var pts := PackedVector2Array([a])
	for i in range(1, 10):
		var f := i / 10.0
		pts.append(a.lerp(b, f) + Vector2(randf_range(-40, 40), randf_range(-15, 15)))
	pts.append(b)
	return pts

func _draw_ov() -> void:
	var vs := ov.get_viewport_rect().size
	if t < 1.7:
		# black around the spotlight + "Shhh"
		var f := ThemeDB.fallback_font
		var s := L.t("shhh")
		var w := f.get_string_size(s, HORIZONTAL_ALIGNMENT_LEFT, -1, 48).x
		ov.draw_string(f, Vector2(vs.x / 2 - w / 2, vs.y * 0.2), s, HORIZONTAL_ALIGNMENT_LEFT, -1, 48, Color(0.8, 0.85, 1, minf(1.0, t / 0.5)))
	else:
		var sweep := clampf((t - 1.7) / 0.6, 0.0, 1.0)
		var e := (1.0 - pow(1.0 - sweep, 3.0)) * (vs.x + 200) - 100
		if sweep < 1.0:
			ov.draw_rect(Rect2(e, 0, vs.x - e, vs.y), Color.BLACK)
			for i in 12:
				ov.draw_rect(Rect2(e - 60 + i * 5, 0, 5, vs.y), Color(1, 1, 1, i / 12.0))
		for b in bolts:
			var age: float = t - b.t
			if age < 0.25:
				ov.draw_polyline(b.pts, Color(1, 0.75, 0.8, 1.0 - age * 4.0), 4.0)
				ov.draw_polyline(b.pts, Color(1, 1, 1, 1.0 - age * 4.0), 1.5)
	for s in sparks:
		ov.draw_rect(Rect2(s.p, Vector2(3, 3)), Color(1, 0.6, 0.3, s.l / 3.0) if traitor else Color(0.8, 1, 1, s.l / 3.0))
	var fo := 1.0 - _fade()
	if fo > 0.0:
		ov.draw_rect(Rect2(Vector2.ZERO, vs), Color(0, 0, 0, fo))
