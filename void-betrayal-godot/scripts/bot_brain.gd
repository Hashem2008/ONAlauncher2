## Bot behaviour on the station.
## Crew: walk to tasks, work, report bodies they see (and remember who they saw kill).
## Traitor: fake tasks, hunt someone who is alone, kill, walk away, vent sometimes.
class_name BotBrain
extends RefCounted

var me: Voidling
var game: Node
var path := PackedVector3Array()
var wp := 0
var goal := Vector3.ZERO
var mode := "idle"
var wait := 0.0
var work_task := -1
var stuck_t := 0.0
var last_pos := Vector3.ZERO
var stuck_n := 0
var witness := -1            # pid of a traitor this bot saw killing
var sus := {}                # pid -> suspicion
var hunt_target: Voidling
var think_t := 0.0

func _init(v: Voidling, g: Node) -> void:
	me = v
	game = g

func reset() -> void:
	path = PackedVector3Array()
	wp = 0
	mode = "idle"
	wait = randf_range(0.3, 1.5)
	work_task = -1
	hunt_target = null

func go_to(p: Vector3) -> void:
	goal = p
	path = game.map.find_path(me.global_position, p)
	wp = 0
	stuck_t = 0.0

func arrived(r := 0.6) -> bool:
	return me.global_position.distance_to(goal) < r or (path.size() > 0 and wp >= path.size())

func update(delta: float) -> Vector3:
	if game.phase != "playing":
		return Vector3.ZERO
	if wait > 0.0:
		wait -= delta
		if wait <= 0.0:
			_wait_done()
		return Vector3.ZERO
	think_t -= delta
	if think_t <= 0.0:
		think_t = 0.2
		if me.role == "traitor" and me.alive:
			_think_traitor()
		else:
			_think_crew()
		if wait > 0.0:
			return Vector3.ZERO
	return _follow(delta)

func _follow(delta: float) -> Vector3:
	if wp >= path.size():
		return Vector3.ZERO
	var p := me.global_position
	# skip waypoints we already passed / can cut to
	while wp < path.size() - 1 and p.distance_to(path[wp]) < 0.45:
		wp += 1
	var to := path[wp] - p
	to.y = 0
	if to.length() < 0.2:
		wp += 1
		return Vector3.ZERO
	stuck_t += delta
	if stuck_t > 1.0:
		if p.distance_to(last_pos) < 0.25:
			stuck_n += 1
			if stuck_n > 2:
				reset()
				stuck_n = 0
			else:
				go_to(goal)
		else:
			stuck_n = 0
		last_pos = p
		stuck_t = 0.0
	return to.normalized()

# ------------------------------------------------------------------ crew
func _think_crew() -> void:
	if me.alive:
		# 1) a body in sight -> report it
		for b in game.bodies:
			if game.can_see(me.global_position, b.pos, game.vision(me)):
				if me.global_position.distance_to(b.pos) < game.REPORT_DIST - 0.3:
					game.do_report(me, b)
					return
				if mode != "body":
					mode = "body"
					go_to(b.pos)
				return
		# 2) saw a kill -> run to the emergency button
		if witness >= 0 and me.emergencies > 0 and game.btn_cd <= 0.0:
			# the button sits on a wide table (r 1.83 m): same reach rule as the player (main.gd uses d - 0.8)
			if me.global_position.distance_to(game.map.button) - 0.8 < game.USE_DIST - 0.1:
				game.call_emergency(me)
				return
			if mode != "button":
				mode = "button"
				go_to(game.map.button + Vector3(0, 0, 2.3))   # table edge, south side
			return
	# 3) tasks (ghost crew keep doing them)
	if mode == "task" and work_task >= 0:
		if arrived(0.7) or me.global_position.distance_to(_task_pos(work_task)) < 1.4:
			wait = randf_range(2.5, 5.0)
			mode = "work"
			return
		if wp >= path.size():
			go_to(_task_pos(work_task))
		return
	if mode == "work":
		return
	var todo: Array = []
	for i in me.tasks.size():
		if not me.tasks[i].done:
			todo.append(i)
	if todo.is_empty():
		if mode != "wander" or arrived():
			mode = "wander"
			go_to(game.map.random_room_point())
		return
	todo.sort_custom(func(a, b): return me.global_position.distance_to(_task_pos(a)) < me.global_position.distance_to(_task_pos(b)))
	work_task = todo[0] if randf() < 0.7 else todo[randi() % todo.size()]
	mode = "task"
	go_to(_task_pos(work_task))

func _task_pos(i: int) -> Vector3:
	var t: Dictionary = me.tasks[i]
	return game.map.step_pos(t.id, t.step)

func _wait_done() -> void:
	if mode == "work" and work_task >= 0:
		if me.role == "crew":
			game.complete_step(me, work_task)
		work_task = -1
		mode = "idle"
	elif mode == "fake":
		mode = "idle"

# ------------------------------------------------------------------ traitor
func _think_traitor() -> void:
	var pos := me.global_position
	if me.kill_cd <= 0.0 and game.phase == "playing":
		# victims: crew in sight; nobody else (except fellow traitors) may see us
		var best: Voidling = null
		for q in game.players:
			if q == me or not q.alive or q.role == "traitor":
				continue
			if not game.can_see(pos, q.global_position, game.vision(me)):
				continue
			var witnesses := 0
			for w in game.players:
				if w == me or w == q or not w.alive or w.role == "traitor":
					continue
				if game.can_see(w.global_position, pos, game.vision(w) + 1.0):
					witnesses += 1
			if witnesses == 0 and (best == null or pos.distance_to(q.global_position) < pos.distance_to(best.global_position)):
				best = q
		if best:
			if pos.distance_to(best.global_position) < game.KILL_DIST - 0.2:
				game.do_kill(me, best)
				mode = "flee"
				go_to(game.map.random_room_point())
				return
			mode = "hunt"
			hunt_target = best
			goal = best.global_position
			if wp >= path.size() or path.size() == 0 or path[path.size() - 1].distance_to(best.global_position) > 1.0:
				go_to(best.global_position)
			return
	if mode == "hunt":
		mode = "idle"
	# vent away now and then when nobody is around
	if mode == "flee" and randf() < 0.05:
		var v = game.nearest_vent(pos, 1.6)
		if v:
			game.do_vent(me, v)
	if mode in ["flee", "fakego"] and not arrived(0.8):
		if wp >= path.size():
			go_to(goal)
		return
	if mode == "fakego":
		mode = "fake"
		wait = randf_range(2.0, 4.0)
		return
	# fake a task somewhere
	var t: Dictionary = game.map.tasks[randi() % game.map.tasks.size()]
	mode = "fakego"
	go_to(game.map.step_pos(t.id, 0))
