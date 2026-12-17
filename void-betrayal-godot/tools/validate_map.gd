## Map check: godot --headless --path . -s tools/validate_map.gd
## Every task step, vent, the meeting button, admin/cams and sabotage panels must be
## inside the walkable map, not under a collider, reachable from the button, and not under a prop.
extends SceneTree

const USE_PX := 2.1 * 60.0

func _init() -> void:
	var m := StationMap.new()
	var bad := 0
	var start := m.nearest_cell(m.data.button.x, m.data.button.y + 150)
	# flood fill from the spawn ring around the button
	var seen := {start: true}
	var q := [start]
	while q.size() > 0:
		var c: Vector2i = q.pop_back()
		for d in [Vector2i(1, 0), Vector2i(-1, 0), Vector2i(0, 1), Vector2i(0, -1)]:
			var n: Vector2i = c + d
			if m.astar.is_in_boundsv(n) and not m.astar.is_point_solid(n) and not seen.has(n):
				seen[n] = true
				q.append(n)
	var open_cells := 0
	for j in m.rows:
		for i in m.cols:
			if not m.astar.is_point_solid(Vector2i(i, j)): open_cells += 1
	print("nav cells open=%d reachable=%d" % [open_cells, seen.size()])
	if open_cells - seen.size() > 12:   # tiny sealed corner pockets are fine
		bad += 1
		var lost := {}
		for j in m.rows:
			for i in m.cols:
				var c := Vector2i(i, j)
				if not m.astar.is_point_solid(c) and not seen.has(c):
					var r := m.room_at(StationMap.to3(i * 20 + 10, j * 20 + 10))
					var k: String = r.get("id", "corridor")
					lost[k] = lost.get(k, 0) + 1
		print("  UNREACHABLE cells by area: ", lost)
		for j in m.rows:
			for i in m.cols:
				if not m.astar.is_point_solid(Vector2i(i, j)) and not seen.has(Vector2i(i, j)): print("   cell px ", i * 20 + 10, ",", j * 20 + 10)
	var pts: Array = []
	for t in m.tasks:
		for s in t.steps:
			pts.append(["task " + t.id + "/" + s.type, s.x, s.y])
	for v in m.vents:
		pts.append(["vent " + v.id, v.x, v.y])
	pts.append(["button", m.data.button.x, m.data.button.y])
	pts.append(["admin", m.data.admin.x, m.data.admin.y])
	pts.append(["cams", m.data.camsConsole.x, m.data.camsConsole.y])
	for k in m.data.sabotage:
		for side in m.data.sabotage[k]:
			var p: Dictionary = m.data.sabotage[k][side]
			pts.append(["sabotage %s/%s" % [k, side], p.x, p.y])
	for p in pts:
		var x: float = p[1]
		var y: float = p[2]
		var issues: Array = []
		if not m.is_open(x, y): issues.append("outside map")
		# nearest reachable cell within use range
		var best := 1e9
		for j in range(int((y - USE_PX) / 20), int((y + USE_PX) / 20) + 1):
			for i in range(int((x - USE_PX) / 20), int((x + USE_PX) / 20) + 1):
				var c := Vector2i(i, j)
				if seen.has(c):
					best = minf(best, Vector2(x, y).distance_to(Vector2(i * 20 + 10, j * 20 + 10)))
		var reach := USE_PX * 0.8 + (110.0 if p[0] == "button" else 0.0)
		if best > reach: issues.append("no reachable floor in use range (%.0fpx)" % best)
		var room := m.room_at(StationMap.to3(x, y))
		for e in StationProps.LIST:
			var rad: float = 38.0 * e[4]
			if e[0] in ["wall_screen", "pipe_run", "floor_light"]: continue
			if Vector2(x, y).distance_to(Vector2(e[1], e[2])) < rad + 20:
				issues.append("under prop %s@%d,%d" % [e[0], e[1], e[2]])
		if issues.size() > 0:
			bad += 1
			print("BAD %-28s (%4d,%4d) room=%s : %s" % [p[0], x, y, room.get("id", "-"), ", ".join(issues)])
	# rooms: every room has walkable reachable floor near its centre
	for r in m.rooms:
		var c := m.nearest_cell(r.x + r.w / 2.0, r.y + r.h / 2.0)
		if not seen.has(c):
			bad += 1
			print("BAD room %s centre not reachable" % r.id)
	print("MAP CHECK: %s (%d issues)" % ["OK" if bad == 0 else "FAIL", bad])
	quit(0 if bad == 0 else 1)
