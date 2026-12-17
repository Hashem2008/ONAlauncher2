## VOID BETRAYAL - the whole local match flow (you + bots):
## dropship lobby -> START (host) -> 5 s countdown -> cinematic reveal -> Aurora Station
## (tasks, kills, vents, bodies, reports, emergency meetings, voting, ejection) -> win / lose -> dropship.
## Dev flags (after "--"): --shot=path [--wait=s] [--demo] [--auto=start|meeting|reveal|kill|end]  --sim (bots only, fast)
extends Node3D

const LOBBY_OFS := Vector3(-100, 0, 0)          # the dropship floats away from the station
const NAMES := ["Nova", "Orion", "Zed", "Luna", "Kai", "Mira", "Rex", "Taro", "Vega", "Juno", "Pixel", "Astra", "Bolt", "Echo"]
const COLORS := [Color("e23a4e"), Color("3d6dff"), Color("2fc36b"), Color("ff7ac8"), Color("ff9a2e"), Color("ffd23f"),
	Color("eef0ff"), Color("8b5cff"), Color("4ff0ff"), Color("8a5a35"), Color("3a3f50"), Color("b6ff3a"), Color("ff5fb7"), Color("1fb5a8"), Color("c0392b")]
const WALK := [Rect2(-3.1, -2.6, 6.2, 5.9), Rect2(-5.7, 1.0, 2.3, 2.3), Rect2(3.4, 1.0, 2.3, 2.3)]
const LAPTOP := Vector3(-1.8, 0, -0.6)
const CONSOLE := Vector3(1.9, 0, -0.7)
const USE_DIST := 2.1
const KILL_DIST := 1.9
const REPORT_DIST := 2.3
const VISION := 5.6
const MAX_PLAYERS := 15

@onready var players_node: Node3D = $Players
@onready var cam: Camera3D = $Camera
@onready var station: Node3D = $Station

var map: StationMap
var hud: Hud
var players: Array[Voidling] = []
var me: Voidling
var bodies: Array = []            # {pid, pos, color, node}
var phase := "lobby"              # lobby, intro, playing, meeting, eject, ended
var countdown := -1.0
var btn_cd := 0.0
var meet := {}
var settings := {"traitors": 1, "bots": 7, "kill_cd": 25, "tasks_n": 5, "discuss": 8, "vote": 25}
var markers := {}                 # "task:step" -> Label3D above my pending task terminals
var args := {}
var next_pid := 0
var end_timer := 0.0

func _ready() -> void:
	for a in OS.get_cmdline_user_args():
		var kv: PackedStringArray = a.trim_prefix("--").split("=", true, 1)
		args[kv[0]] = kv[1] if kv.size() > 1 else true
	_setup_fonts()
	_setup_input()
	add_child(SfxBank.new())
	map = StationMap.new()
	$Lobby.position = LOBBY_OFS
	Toon.apply($Lobby/Dropship, 0.02)
	_build_station()
	hud = Hud.new(self)
	add_child(hud)
	me = _spawn("You" if L.lang == "en" else "أنت", COLORS[0], true)
	for i in settings.bots: _spawn(NAMES[i], COLORS[i + 1], false)
	for v in players: v.teleport(_lobby_spot() if not v.is_local else LOBBY_OFS + Vector3(0, 0, 0.6))
	cam.target = me
	_lobby_camera()
	hud.set_mode("lobby")
	if args.has("sim"):
		_run_sim()
	if args.has("auto"):
		_auto(String(args["auto"]))
	if args.has("shot"):
		_take_shot(String(args["shot"]))

# ------------------------------------------------------------------ setup
func _setup_fonts() -> void:
	var latin := load("res://assets/fonts/NotoSans-Bold.ttf") as FontFile
	var arabic := load("res://assets/fonts/NotoSansArabic-Bold.ttf") as FontFile
	latin.fallbacks = [arabic]
	ThemeDB.fallback_font = latin
	var th := Theme.new()
	th.default_font = latin
	get_tree().root.theme = th

func _setup_input() -> void:
	var keys := {"left": [KEY_A, KEY_LEFT], "right": [KEY_D, KEY_RIGHT], "up": [KEY_W, KEY_UP], "down": [KEY_S, KEY_DOWN],
		"use": [KEY_E, KEY_SPACE], "kill": [KEY_Q], "report": [KEY_R], "vent": [KEY_V]}
	for action in keys:
		if InputMap.has_action(action): continue
		InputMap.add_action(action)
		for k in keys[action]:
			var ev := InputEventKey.new()
			ev.physical_keycode = k
			InputMap.action_add_event(action, ev)

func _build_station() -> void:
	Toon.apply(station, 0.02)
	StationLook.apply(station)
	# walls also block sight (layer 2); tables/crates only block walking
	for sb in station.find_children("*", "StaticBody3D", true, false):
		var owner_name: String = sb.get_parent().name
		sb.collision_layer = 3 if owner_name.begins_with("w") else 1
	for o in map.obstacles:
		if not o.has("c"): continue
		var sb := StaticBody3D.new()
		sb.collision_layer = 1
		var cs := CollisionShape3D.new()
		var cy := CylinderShape3D.new()
		cy.radius = o.r / 60.0
		cy.height = 1.2
		cs.shape = cy
		sb.add_child(cs)
		sb.position = StationMap.to3(o.c.x, o.c.y) + Vector3(0, 0.6, 0)
		station.add_child(sb)
	_place_props()
	var term := load("res://assets/models/terminal.glb") as PackedScene
	for t in map.tasks:
		for i in t.steps.size():
			var s: Dictionary = t.steps[i]
			var n := term.instantiate() as Node3D
			station.add_child(n)
			n.position = StationMap.to3(s.x, s.y) + Vector3(0, 0, -0.35)
			Toon.apply(n, 0.02)
			var mk := Label3D.new()
			mk.text = "▼"
			mk.font_size = 90
			mk.outline_size = 18
			mk.modulate = Color("ffd23f")
			mk.billboard = BaseMaterial3D.BILLBOARD_ENABLED
			mk.no_depth_test = true
			mk.position = StationMap.to3(s.x, s.y) + Vector3(0, 1.9, -0.35)
			mk.visible = false
			station.add_child(mk)
			markers["%s:%d" % [t.id, i]] = mk
	var vent := load("res://assets/models/vent.glb") as PackedScene
	for v in map.vents:
		var n := vent.instantiate() as Node3D
		station.add_child(n)
		n.position = StationMap.to3(v.x, v.y)
		Toon.apply(n, 0.015)
	var btn := (load("res://assets/models/emergency.glb") as PackedScene).instantiate() as Node3D
	station.add_child(btn)
	btn.position = map.button + Vector3(0, 0.55, 0)
	Toon.apply(btn, 0.02)
	# one warm light per room + room names painted on the floor
	for r in map.rooms:
		var l := OmniLight3D.new()
		l.position = map.room_center(r) + Vector3(0, 3.2, 0)
		l.omni_range = maxf(r.w, r.h) / 60.0 * 0.85
		l.light_energy = 0.9
		l.light_color = Color(1, 0.88, 0.7)
		station.add_child(l)
		var lb := Label3D.new()
		lb.text = r.ar if L.lang == "ar" else r.en
		lb.font_size = 80
		lb.pixel_size = 0.01
		lb.modulate = Color(1, 1, 1, 0.12)
		lb.outline_size = 0
		lb.rotation_degrees = Vector3(-90, 0, 0)
		lb.position = StationMap.to3(r.x + r.w / 2.0, r.y + r.h - 45) + Vector3(0, 0.04, 0)
		station.add_child(lb)

## Detailed props: replace the plain boxes / tables of the map and fill the rooms.
func _place_props() -> void:
	for k in StationProps.HIDE_BOX:
		for nm in ["dc%d" % k, "dc%d-col" % k]:
			var n := station.find_child(nm, true, false) as Node3D
			if n: n.visible = false
	for k in StationProps.HIDE_TABLE:
		for nm in ["ttop%d" % k, "ttop%d-col" % k, "tleg%d" % k]:
			var n := station.find_child(nm, true, false) as Node3D
			if n: n.visible = false
	var cache := {}
	for e in StationProps.LIST:
		var ps: PackedScene = cache.get(e[0])
		if ps == null:
			ps = load("res://assets/models/props/%s.glb" % e[0])
			cache[e[0]] = ps
		var n := ps.instantiate() as Node3D
		station.add_child(n)
		n.position = StationMap.to3(e[1], e[2])
		n.rotation_degrees.y = e[3]
		n.scale = Vector3.ONE * e[4]
		Toon.apply(n, 0.016)
		if e[5] > 0:
			var sb := StaticBody3D.new()
			sb.collision_layer = 1
			var cs := CollisionShape3D.new()
			var bx := BoxShape3D.new()
			bx.size = Vector3(e[5] / 60.0, 1.2, e[6] / 60.0)
			cs.shape = bx
			sb.add_child(cs)
			sb.position = n.position + Vector3(0, 0.6, 0)
			station.add_child(sb)

func _spawn(n: String, c: Color, local: bool) -> Voidling:
	var v := Voidling.new()
	v.display_name = n
	v.color = c
	v.is_local = local
	v.is_bot = not local
	v.pid = next_pid
	next_pid += 1
	v.game = self
	players_node.add_child(v)
	var rects: Array[Rect2] = []
	for r in WALK: rects.append(Rect2(r.position + Vector2(LOBBY_OFS.x, LOBBY_OFS.z), r.size))
	v.walk_rects = rects
	if not local: v.brain = BotBrain.new(v, self)
	players.append(v)
	return v

func _lobby_spot() -> Vector3:
	var r: Rect2 = WALK[randi() % WALK.size()]
	return LOBBY_OFS + Vector3(randf_range(r.position.x, r.end.x), 0, randf_range(r.position.y, r.end.y))

func _lobby_camera() -> void:
	cam.bounds = Rect2(LOBBY_OFS.x - 2.5, LOBBY_OFS.z - 1.0, 5.0, 3.0)
	cam.height = 9.6
	cam.back = 8.4
	cam.snap()

func _station_camera() -> void:
	cam.bounds = Rect2(-100, -100, 400, 400)
	# close top-down view like the genre: about one room across the screen, not the whole wing
	cam.height = 11.0
	cam.back = 6.2
	cam.fov = 38.0
	cam.snap()
	cam.make_current()

# ------------------------------------------------------------------ helpers used by bots
func vision(v: Voidling) -> float:
	if not v.alive: return 99.0
	return VISION * (1.35 if v.role == "traitor" else 1.0)

## Same circle + wall check as the web version's fog of war.
func can_see(a: Vector3, b: Vector3, rng: float) -> bool:
	if a.distance_to(b) > rng: return false
	var q := PhysicsRayQueryParameters3D.create(a + Vector3(0, 0.3, 0), b + Vector3(0, 0.3, 0), 2)
	return get_world_3d().direct_space_state.intersect_ray(q).is_empty()

func alive_players() -> Array:
	return players.filter(func(p): return p.alive)

func nearest_vent(p: Vector3, d: float):
	for v in map.vents:
		if StationMap.to3(v.x, v.y).distance_to(p) < d: return v
	return null

# ------------------------------------------------------------------ dropship
func press_start() -> void:
	if phase != "lobby" or countdown >= 0.0: return
	if players.size() < min_players():
		hud.toast(L.t("need", [min_players()]))
		SfxBank.play("error")
		return
	countdown = 5.0
	SfxBank.play("count")

func min_players() -> int:
	return settings.traitors * 2 + 1

func open_settings() -> void:
	if phase != "lobby": return
	hud.open_settings(settings, func(): _sync_bots())

func _sync_bots() -> void:
	var want: int = settings.bots
	while players.size() - 1 < want and players.size() < MAX_PLAYERS:
		var i := players.size() - 1
		var v := _spawn(NAMES[i % NAMES.size()], COLORS[(i + 1) % COLORS.size()], false)
		v.teleport(_lobby_spot())
	while players.size() - 1 > want:
		var v: Voidling = players.pop_back()
		v.queue_free()

func toggle_lang() -> void:
	L.lang = "en" if L.lang == "ar" else "ar"
	get_tree().reload_current_scene()

func open_wardrobe() -> void:
	var taken: Array = []
	for p in players:
		if p != me: taken.append(p.color)
	hud.open_wardrobe(COLORS, me.color, taken, func(c): me.set_color(c))

# ------------------------------------------------------------------ match start
func _start_match() -> void:
	phase = "intro"
	hud.close_popup()
	bodies.clear()
	# roles
	var pool := players.duplicate()
	pool.shuffle()
	var k: int = clampi(settings.traitors, 1, maxi(1, (players.size() - 1) / 2))
	for i in pool.size():
		var v: Voidling = pool[i]
		v.role = "traitor" if i < k else "crew"
		v.alive = true
		v.kill_cd = 12.0
		v.emergencies = 1
		v.frozen = true
		v.in_station = true
		var ids: Array = map.tasks.map(func(t): return t.id)
		ids.shuffle()
		v.tasks = []
		for id in ids.slice(0, settings.tasks_n):
			v.tasks.append({"id": id, "step": 0, "done": false})
		if v.brain:
			v.brain.reset()
			v.brain.witness = -1
	_gather_at_button()
	cam.snap()
	btn_cd = 15.0
	# traitors see each other's names in red
	for v in players:
		v.set_name_color(Color(1, 0.3, 0.35) if me.role == "traitor" and v.role == "traitor" else (Color(1, 0.89, 0.48) if v.is_local else Color.WHITE))
	var mates: Array = players.filter(func(p): return p.role == "traitor") if me.role == "traitor" else players
	var sub := ""
	if me.role == "traitor":
		sub = L.t("mates") if mates.size() > 1 else ""
	else:
		sub = L.t("crew_intro" if k == 1 else "crew_intro_n", [k])
	var rv := Reveal.new()
	add_child(rv)
	rv.setup(me, mates, me.role == "traitor", sub)
	rv.start()
	hud.visible = false
	rv.finished.connect(func():
		hud.visible = true
		hud.set_mode("game")
		_station_camera()
		phase = "playing"
		for v in players: v.frozen = false)

func _gather_at_button() -> void:
	var alive := players.filter(func(p): return p.alive)
	for i in alive.size():
		var a := TAU * i / alive.size()
		alive[i].teleport(map.button + Vector3(cos(a) * 2.6, 0, sin(a) * 2.6))
		alive[i].face = a + PI / 2

# ------------------------------------------------------------------ actions
var near := {}

func press_action(k: String) -> void:
	if phase != "playing" and not (phase == "lobby" and k == "use"): return
	match k:
		"use": _do_use()
		"kill": if near.get("kill"): do_kill(me, near.kill)
		"report": if near.get("body"): do_report(me, near.body)
		"vent": if near.get("vent"): do_vent(me, near.vent)

func _do_use() -> void:
	if phase == "lobby":
		var p := me.global_position
		if p.distance_to(LOBBY_OFS + LAPTOP) < 1.8: open_wardrobe()
		elif p.distance_to(LOBBY_OFS + CONSOLE) < 1.8: open_settings()
		return
	var u = near.get("use")
	if u == null: return
	if u.kind == "button":
		btn_cd = 0.0
		call_emergency(me)
	elif u.kind == "task":
		var idx: int = u.i
		hud.open_minigame(map.step_type(me.tasks[idx].id, me.tasks[idx].step), func(): complete_step(me, idx))

func complete_step(v: Voidling, idx: int) -> void:
	if v.role != "crew" or phase != "playing": return
	var t: Dictionary = v.tasks[idx]
	if t.done: return
	t.step += 1
	if t.step >= map.task_by_id[t.id].steps.size():
		t.done = true
	check_win()

func do_kill(k: Voidling, v: Voidling) -> void:
	if phase != "playing" or not k.alive or not v.alive or k.role != "traitor" or v.role == "traitor" or k.kill_cd > 0.0: return
	if k.global_position.distance_to(v.global_position) > KILL_DIST + 0.3: return
	var at := v.global_position
	v.become_ghost()
	k.teleport(at)
	k.kill_cd = settings.kill_cd
	_add_body(v, at)
	# bots who saw it remember the killer
	for w in players:
		if w.brain and w.alive and w.role == "crew" and can_see(w.global_position, at, vision(w)):
			w.brain.witness = k.pid
	if v == me:
		SfxBank.play("kill")
		hud.close_minigame()
		hud.flash(L.t("killed"), Color(1, 0.3, 0.35), 2.0)
	elif k == me or can_see(me.global_position, at, vision(me)):
		SfxBank.play("kill", -4.0)
	check_win()

func _add_body(v: Voidling, at: Vector3) -> void:
	var n := (Voidling.MODEL.instantiate()) as Node3D
	Toon.apply(n, 0.028)
	Toon.tint(n, "Body", v.color)
	Toon.tint(n, "BodyShade", v.color.darkened(0.35))
	n.position = at + Vector3(0, 0.38, 0)
	n.rotation = Vector3(-PI / 2, randf() * TAU, 0)   # lying on the floor
	station.add_child(n)
	var bone := MeshInstance3D.new()
	var cm := CylinderMesh.new()
	cm.top_radius = 0.5
	cm.bottom_radius = 0.5
	cm.height = 0.02
	bone.mesh = cm
	var bm := StandardMaterial3D.new()
	bm.albedo_color = Color(0.55, 0.05, 0.1)
	bone.material_override = bm
	bone.position = at + Vector3(0, 0.02, 0)
	station.add_child(bone)
	bodies.append({"pid": v.pid, "pos": at, "color": v.color, "node": n, "pool": bone, "name": v.display_name})

func do_report(v: Voidling, b: Dictionary) -> void:
	if phase != "playing" or not v.alive: return
	_start_meeting(v, b)

func call_emergency(v: Voidling) -> void:
	if phase != "playing" or not v.alive or v.emergencies <= 0: return
	if btn_cd > 0.0:
		if v == me: hud.toast(L.t("cool") + " %ds" % ceili(btn_cd))
		return
	v.emergencies -= 1
	_start_meeting(v, {})

func do_vent(v: Voidling, vent: Dictionary) -> void:
	if v.role != "traitor" or not v.alive: return
	var to: String = vent.links[randi() % vent.links.size()]
	var t: Dictionary = map.vent_by_id[to]
	var dst := StationMap.to3(t.x, t.y)
	# arrive on the open side of the vent (some vents sit next to a wall)
	var best := dst + Vector3(0, 0, 0.6)
	for o in [Vector3(0, 0, 0.6), Vector3(-0.6, 0, 0.3), Vector3(0.6, 0, 0.3), Vector3(0, 0, -0.6)]:
		var q := StationMap.to_px(dst + o)
		if map.can_stand(q.x, q.y, 22) and not map.blocked(q.x, q.y, 22):
			best = dst + o
			break
	v.teleport(best)
	if v == me or can_see(me.global_position, v.global_position, vision(me)): SfxBank.play("vent")

# ------------------------------------------------------------------ meetings
func _start_meeting(caller: Voidling, body: Dictionary) -> void:
	phase = "meeting"
	hud.close_minigame()
	SfxBank.play("report" if body.size() else "emergency")
	for b in bodies:
		b.node.queue_free()
		b.pool.queue_free()
	bodies.clear()
	for v in players:
		v.frozen = true
	_gather_at_button()
	cam.snap()
	var people: Array = []
	for v in players:
		people.append({"pid": v.pid, "name": v.display_name, "color": v.color, "alive": v.alive})
	var header: String = ("☠ " + L.t("body_reported") + " — " + body.name) if body.size() else ("🚨 " + L.t("emergency"))
	header += "  •  " + caller.display_name
	meet = {"stage": "discuss", "timer": float(settings.discuss), "votes": {}, "results": {}, "bot_at": {}, "accuse": {}}
	hud.show_meeting(header, people, me.alive, func(pid): _cast_vote(me, pid), _player_chat)
	# bots decide when they vote and what they say
	for v in players:
		if v.brain and v.alive:
			meet.bot_at[v.pid] = randf_range(2.0, settings.vote - 3.0)
			get_tree().create_timer(randf_range(1.0, settings.discuss + 6.0)).timeout.connect(_bot_talk.bind(v))

func _bot_talk(v: Voidling) -> void:
	if phase != "meeting" or not v.alive: return
	var line := ""
	var w := v.brain.witness
	if w >= 0:
		var k = players.filter(func(p): return p.pid == w)
		if k.size(): line = ("رأيت %s يقتل!" if L.lang == "ar" else "I saw %s kill!") % k[0].display_name
	if line == "":
		var lines_ar := ["كنت أعمل مهامي", "مين كان قريب؟", "أنا بريء", "نتخطى؟", "لا أحد معه دليل", "شفت أحد يركض"]
		var lines_en := ["I was doing tasks", "Who was near?", "I'm innocent", "Skip?", "No proof", "Saw someone running"]
		line = (lines_ar if L.lang == "ar" else lines_en)[randi() % 6]
	hud.meeting_chat(v.display_name, v.color, line)

## Your chat line: naming a player makes the bots suspicious of them; someone answers.
func _player_chat(text: String) -> void:
	if phase != "meeting": return
	hud.meeting_chat(me.display_name, me.color, text)
	var named: Voidling = null
	for p in players:
		if p != me and p.alive and text.to_lower().contains(p.display_name.to_lower()): named = p
	if named:
		meet.accuse[named.pid] = meet.accuse.get(named.pid, 0) + 1
	var talkers := players.filter(func(p): return p.brain and p.alive)
	if talkers.is_empty(): return
	var b: Voidling = talkers.pick_random()
	await get_tree().create_timer(randf_range(1.0, 2.5)).timeout
	if phase != "meeting": return
	var line := ""
	if named == b:
		line = "مش أنا! كنت أعمل مهامي" if L.lang == "ar" else "Not me! I was doing tasks"
	elif named:
		line = ("ممكن، %s كان غريب" if L.lang == "ar" else "Maybe, %s was acting weird") % named.display_name
	else:
		line = (["ما شفت شي", "تمام", "مين نصوت؟"] if L.lang == "ar" else ["Didn't see anything", "OK", "Who do we vote?"]).pick_random()
	hud.meeting_chat(b.display_name, b.color, line)

func _cast_vote(v: Voidling, target: int) -> void:
	if phase != "meeting" or meet.stage != "vote" or not v.alive or meet.votes.has(v.pid): return
	meet.votes[v.pid] = target
	if v != me: SfxBank.play("vote", -8.0)

func _bot_vote(v: Voidling) -> int:
	var alive := players.filter(func(p): return p.alive and p != v)
	if v.role == "traitor":
		var crew := alive.filter(func(p): return p.role == "crew")
		return crew[randi() % crew.size()].pid if crew.size() and randf() < 0.45 else -1
	if v.brain.witness >= 0 and players.any(func(p): return p.pid == v.brain.witness and p.alive):
		return v.brain.witness
	# what the players said in chat
	for pid in meet.accuse:
		if pid != v.pid and players.any(func(p): return p.pid == pid and p.alive) and randf() < 0.45:
			return pid
	# follow a witness's accusation sometimes
	for o in players:
		if o.brain and o.alive and o.brain.witness >= 0 and randf() < 0.6:
			return o.brain.witness
	return -1 if randf() < 0.7 else alive[randi() % alive.size()].pid

func _tick_meeting(delta: float) -> void:
	meet.timer -= delta
	var alive := players.filter(func(p): return p.alive)
	if meet.stage == "discuss":
		if meet.timer <= 0.0:
			meet.stage = "vote"
			meet.timer = float(settings.vote)
			SfxBank.play("whoosh")
	elif meet.stage == "vote":
		var elapsed: float = settings.vote - meet.timer
		for v in alive:
			if v.brain and not meet.votes.has(v.pid) and elapsed >= meet.bot_at.get(v.pid, 5.0):
				_cast_vote(v, _bot_vote(v))
		if meet.timer <= 0.0 or meet.votes.size() >= alive.size():
			meet.stage = "result"
			meet.timer = 3.5
			var tally := {}
			for pid in meet.votes: tally[meet.votes[pid]] = tally.get(meet.votes[pid], 0) + 1
			meet.results = tally
	elif meet.stage == "result" and meet.timer <= 0.0:
		var best := -1
		var top := 0
		var tie := false
		for k in meet.results:
			if meet.results[k] > top:
				top = meet.results[k]; best = k; tie = false
			elif meet.results[k] == top:
				tie = true
		_eject(-1 if tie or best == -1 else best)
		return
	var st := ""
	if meet.stage == "discuss": st = L.t("discuss") + ": %ds" % ceili(meet.timer)
	elif meet.stage == "vote": st = L.t("voting") + ": %ds" % ceili(meet.timer)
	hud.update_meeting(st, meet.votes, me.alive and meet.stage == "vote" and not meet.votes.has(me.pid), meet.stage == "result")

func _eject(pid: int) -> void:
	phase = "eject"
	hud.close_meeting()
	SfxBank.play("eject")
	var text := L.t("no_eject")
	var v: Voidling = null
	for p in players:
		if p.pid == pid: v = p
	if v:
		text = L.t("was_traitor" if v.role == "traitor" else "not_traitor", [v.display_name])
		v.become_ghost()
	var left := players.filter(func(p): return p.alive and p.role == "traitor").size()
	hud.show_eject(text, L.t("remain", [left]))
	for p in players:
		if p.brain and v and p.brain.witness == v.pid: p.brain.witness = -1
	get_tree().create_timer(4.5).timeout.connect(func():
		hud.clear_overlay()
		if phase != "eject": return
		phase = "playing"
		btn_cd = 15.0
		for p in players:
			p.frozen = false
			if p.role == "traitor": p.kill_cd = settings.kill_cd
		check_win())

# ------------------------------------------------------------------ win / end
func progress() -> float:
	var total := 0
	var done := 0
	for v in players:
		if v.role != "crew": continue
		for t in v.tasks:
			var n: int = map.task_by_id[t.id].steps.size()
			total += n
			done += n if t.done else t.step
	return float(done) / maxf(1.0, total)

func check_win() -> void:
	if phase in ["lobby", "intro", "ended"]: return
	var tr := players.filter(func(p): return p.alive and p.role == "traitor").size()
	var cr := players.filter(func(p): return p.alive and p.role == "crew").size()
	if tr == 0: _end("crew", "by_votes")
	elif tr >= cr: _end("traitor", "by_kills")
	elif progress() >= 0.999: _end("crew", "by_tasks")

func _end(winner: String, reason: String) -> void:
	if phase == "ended": return
	phase = "ended"
	hud.close_meeting()
	hud.close_minigame()
	for v in players: v.frozen = true
	var won := (me.role == "traitor") == (winner == "traitor")
	SfxBank.play("win" if won else "lose")
	var list: Array = []
	for v in players:
		if (v.role == "traitor") == (winner == "traitor"): list.append([v.display_name, v.color])
	hud.show_end(won, L.t("crew_win" if winner == "crew" else "traitor_win") + " — " + L.t(reason), list, back_to_lobby)
	end_timer = 0.0
	if args.has("sim"):
		print("SIM END winner=", winner, " reason=", reason, " t=", snappedf(sim_t, 1))
		get_tree().quit()

func back_to_lobby() -> void:
	hud.clear_overlay()
	for b in bodies:
		b.node.queue_free()
		b.pool.queue_free()
	bodies.clear()
	for v in players:
		if not v.alive: v.revive()
		v.role = "crew"
		v.tasks = []
		v.in_station = false
		v.frozen = false
		v.set_name_color(Color(1, 0.89, 0.48) if v.is_local else Color.WHITE)
		v.teleport(_lobby_spot() if not v.is_local else LOBBY_OFS + Vector3(0, 0, 0.6))
		v.visible = true
	for k in markers: markers[k].visible = false
	phase = "lobby"
	countdown = -1.0
	hud.set_mode("lobby")
	_lobby_camera()

# ------------------------------------------------------------------ frame
var sim_t := 0.0

func _process(delta: float) -> void:
	sim_t += delta
	var v := Input.get_vector("left", "right", "up", "down") + hud.joy.value
	if args.has("demo"):
		var t := Time.get_ticks_msec() / 1000.0
		v = Vector2(cos(t * 0.8), sin(t * 0.8) * 0.6)
	var busy := hud.minigame_open() or hud.popup != null
	me.input_vec = Vector2.ZERO if busy else v.limit_length(1.0)
	for a in ["use", "kill", "report", "vent"]:
		if Input.is_action_just_pressed(a) and not busy: press_action(a)
	_update_overlap()
	_footsteps(delta)
	match phase:
		"lobby": _tick_lobby(delta)
		"playing": _tick_playing(delta)
		"meeting": _tick_meeting(delta)

var _step_t := 0.0

## soft footsteps for my own walking (metal floor)
func _footsteps(delta: float) -> void:
	if phase != "lobby" and phase != "playing":
		return
	if me.input_vec.length() < 0.1 or not me.alive:
		_step_t = 0.0
		return
	_step_t -= delta
	if _step_t <= 0.0:
		_step_t = 0.34
		SfxBank.play("step", -9.0)

func _tick_lobby(delta: float) -> void:
	if countdown >= 0.0:
		var before := ceili(countdown)
		countdown -= delta
		if ceili(countdown) != before and countdown > 0.0: SfxBank.play("count")
		if countdown <= 0.0:
			countdown = -1.0
			SfxBank.play("go")
			_start_match()
			return
	hud.update_lobby(players.size(), MAX_PLAYERS, settings.traitors, min_players(), me.display_name, countdown)
	# laptop / console prompt
	var p := me.global_position
	var near_laptop := p.distance_to(LOBBY_OFS + LAPTOP) < 1.8
	var near_console := p.distance_to(LOBBY_OFS + CONSOLE) < 1.8
	hud.game_box.visible = near_laptop or near_console
	hud.task_panel.visible = false
	for k in hud.btn: hud.btn[k].visible = k == "use"
	hud.btn["use"].disabled = false
	hud.btn["use"].modulate.a = 1.0
	hud.btn["use"].text = "👕\n" + L.t("customize") if near_laptop else "⚙\n" + L.t("edit")
	hud.cd_label.text = ""

var _at_done := false

func _tick_playing(delta: float) -> void:
	if args.has("at") and not _at_done:   # dev: --at=roomid jumps to that room
		_at_done = true
		for r in map.rooms:
			if r.id == args["at"]:
				var c := StationMap.to_px(map.room_center(r))
				var best := map.room_center(r)
				for k in 400:   # nearest free spot to the room centre (not inside crates/tables)
					var q := c + Vector2(randf_range(-1, 1), randf_range(-1, 1)) * (20.0 + k)
					if map.can_stand(q.x, q.y, 26) and not map.blocked(q.x, q.y, 30):
						best = StationMap.to3(q.x, q.y)
						break
				me.teleport(best)
				cam.snap()
	btn_cd = maxf(0.0, btn_cd - delta)
	var p := me.global_position
	near = {}
	# visibility: what you can see (ghosts see everything; the living never see ghosts)
	for q in players:
		if q == me: continue
		q.visible = (not me.alive) or (q.alive and can_see(p, q.global_position, vision(me)))
	for b in bodies:
		var vis := (not me.alive) or can_see(p, b.pos, vision(me))
		b.node.visible = vis
		b.pool.visible = vis
	# what is in reach
	var uses: Array = []
	if me.role == "crew":
		for i in me.tasks.size():
			var t: Dictionary = me.tasks[i]
			if not t.done:
				uses.append({"kind": "task", "i": i, "d": p.distance_to(map.step_pos(t.id, t.step))})
	if me.alive:
		uses.append({"kind": "button", "d": p.distance_to(map.button) - 0.8})   # the button sits on a big table
		for b in bodies:
			if p.distance_to(b.pos) < REPORT_DIST and can_see(p, b.pos, vision(me)): near.body = b
		if me.role == "traitor":
			var best: Voidling = null
			for q in players:
				if q == me or not q.alive or q.role == "traitor": continue
				var d := p.distance_to(q.global_position)
				if d < KILL_DIST and can_see(p, q.global_position, KILL_DIST + 0.5) and (best == null or d < p.distance_to(best.global_position)): best = q
			near.kill = best
			near.vent = nearest_vent(p, 1.4)
	uses = uses.filter(func(u): return u.d < USE_DIST)
	uses.sort_custom(func(a, b): return a.d < b.d)
	near.use = uses[0] if uses.size() else null
	# markers over my next task steps
	for k in markers: markers[k].visible = false
	if me.role == "crew":
		for t in me.tasks:
			if not t.done:
				var mk: Label3D = markers.get("%s:%d" % [t.id, t.step])
				if mk:
					mk.visible = true
					mk.position.y = 1.9 + sin(sim_t * 4.0) * 0.12
	# HUD
	hud.task_panel.visible = true
	var lines: Array = []
	if me.role == "traitor":
		lines.append([L.t("fake_tasks"), Color(1, 0.4, 0.45)])
	elif not me.alive:
		lines.append([L.t("ghost"), Color(0.7, 0.8, 1)])
	if me.role == "crew":
		for t in me.tasks:
			var room := map.room_at(map.step_pos(t.id, t.step))
			var nsteps: int = map.task_by_id[t.id].steps.size()
			var txt: String = (room.get(L.lang, "") if room.size() else "") + ": " + L.t(map.step_type(t.id, t.step))
			if nsteps > 1: txt += " (%d/%d)" % [t.step, nsteps]
			lines.append([txt, Color("3ddc6e") if t.done else (Color("ffd23f") if t.step > 0 else Color.WHITE)])
	var here := map.room_at(p)
	var u = near.use
	var use_label := L.t("use")
	if u and u.kind == "button": use_label = L.t("emergency").trim_suffix("!")
	hud.update_game({
		"progress": progress(), "lines": lines, "kill_cd": me.kill_cd if me.role == "traitor" else 0.0,
		"room": here.get(L.lang, "") if here.size() else "", "use_label": use_label,
		"show": {"use": true, "report": me.alive, "kill": me.role == "traitor" and me.alive, "vent": me.role == "traitor" and me.alive},
		"on": {"use": near.use != null, "report": near.get("body") != null, "kill": near.get("kill") != null and me.kill_cd <= 0.0, "vent": near.get("vent") != null},
	})
	# fog of war circle around you on screen
	var vp := get_viewport().get_visible_rect().size
	var c := cam.unproject_position(p + Vector3(0, 0.6, 0))
	var edge := cam.unproject_position(p + Vector3(vision(me), 0.6, 0))
	hud.set_fog(c / vp, absf(edge.x - c.x) / vp.y, vp.x / vp.y, me.alive)

## Players walk through each other; whoever overlaps someone turns see-through.
func _update_overlap() -> void:
	for a in players:
		var hit := false
		if a.alive and a.visible:
			for b in players:
				if b != a and b.alive and b.visible and a.global_position.distance_to(b.global_position) < 0.75:
					hit = true
					break
		a.set_overlap(hit)

# ------------------------------------------------------------------ dev helpers
func _take_shot(path: String) -> void:
	await get_tree().create_timer(float(args.get("wait", "2.5"))).timeout
	await RenderingServer.frame_post_draw
	get_viewport().get_texture().get_image().save_png(path)
	print("shot saved: ", path, " phase=", phase)
	get_tree().quit()

func _auto(what: String) -> void:
	await get_tree().create_timer(0.5).timeout
	if what in ["start", "reveal", "meeting", "kill", "end", "traitor"]:
		countdown = 0.05
	if what == "traitor":
		await get_tree().process_frame
		await get_tree().process_frame
		for v in players: v.role = "crew"
		me.role = "traitor"
	if what in ["meeting", "kill", "end"]:
		await get_tree().create_timer(8.0).timeout
	if what == "meeting":
		btn_cd = 0.0
		call_emergency(me)
	elif what == "kill":
		var t: Voidling = players.filter(func(p): return p.role == "crew" and p != me)[0]
		var k: Voidling = players.filter(func(p): return p.role == "traitor")[0]
		if k == me: k = players.filter(func(p): return p.role == "traitor" and p != me)[0] if players.filter(func(p): return p.role == "traitor").size() > 1 else me
		t.teleport(me.global_position + Vector3(1.2, 0, 0.6))
		k.teleport(me.global_position + Vector3(1.5, 0, 0.9))
		k.kill_cd = 0.0
		do_kill(k, t)
	elif what == "end":
		_end("crew", "by_tasks")

## Bots only, 6x speed: checks that a whole match finishes (prints the winner and quits).
func _run_sim() -> void:
	Engine.time_scale = 6.0
	Engine.physics_ticks_per_second = 60
	me.is_local = false
	me.is_bot = true
	me.brain = BotBrain.new(me, self)
	await get_tree().create_timer(0.3).timeout
	countdown = 0.05
	await get_tree().create_timer(9.0).timeout
	for v in players: v.frozen = false
	for i in 60:
		await get_tree().create_timer(20.0).timeout
		var pos := []
		for v in players: pos.append("%s:%s%s %.0f,%.0f %s" % [v.display_name, v.role[0], "" if v.alive else "x", v.global_position.x, v.global_position.z, v.brain.mode if v.brain else ""])
		print("t=%d phase=%s prog=%.2f %s" % [sim_t, phase, progress(), " | ".join(pos)])
	print("SIM END winner=none (timeout)")
	get_tree().quit()
