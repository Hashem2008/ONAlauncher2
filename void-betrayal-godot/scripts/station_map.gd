## The station layout (rooms, corridors, tasks, vents...) from assets/station.json - the same data as
## the web version's map.js - plus A* navigation for the bots.
## Map pixels -> metres: 60 px = 1 m. Pixel (px, py) is the 3D point (px/60, 0, py/60).
class_name StationMap
extends RefCounted

const S := 1.0 / 60.0
const CELL := 20

var data: Dictionary
var areas: Array = []
var rooms: Array = []
var tasks: Array = []
var task_by_id := {}
var vents: Array = []
var vent_by_id := {}
var button: Vector3
var obstacles: Array = []   # {c: Vector2 px, r: float} or {rect: Rect2 px}
var astar := AStarGrid2D.new()
var cols := 0
var rows := 0

func _init() -> void:
	data = JSON.parse_string(FileAccess.get_file_as_string("res://assets/station.json"))
	rooms = data.rooms
	areas = data.rooms + data.corridors
	tasks = data.tasks
	for t in tasks: task_by_id[t.id] = t
	vents = data.vents
	for v in vents: vent_by_id[v.id] = v
	button = to3(data.button.x, data.button.y)
	for d in data.decor:
		if d.t == "circle":
			obstacles.append({"c": Vector2(d.x, d.y), "r": d.r})
		elif d.get("crate", false) or min(d.w, d.h) >= 45:
			obstacles.append({"rect": Rect2(d.x, d.y, d.w, d.h)})
	for r in StationProps.solid_rects():
		obstacles.append({"rect": r})
	_build_nav()

static func to3(px: float, py: float) -> Vector3:
	return Vector3(px * S, 0, py * S)

static func to_px(p: Vector3) -> Vector2:
	return Vector2(p.x / S, p.z / S)

func is_open(px: float, py: float) -> bool:
	for a in areas:
		if px >= a.x and px <= a.x + a.w and py >= a.y and py <= a.y + a.h:
			return true
	return false

func can_stand(px: float, py: float, r: float) -> bool:
	if not is_open(px, py):
		return false
	for i in 8:
		var a := i * PI / 4.0
		if not is_open(px + cos(a) * r, py + sin(a) * r):
			return false
	return true

func blocked(px: float, py: float, pad: float) -> bool:
	for o in obstacles:
		if o.has("c"):
			if Vector2(px, py).distance_to(o.c) < o.r + pad:
				return true
		elif o.rect.grow(pad).has_point(Vector2(px, py)):
			return true
	return false

func _build_nav() -> void:
	cols = int(data.w / CELL) + 1
	rows = int(data.h / CELL) + 1
	astar.region = Rect2i(0, 0, cols, rows)
	astar.cell_size = Vector2(1, 1)
	astar.diagonal_mode = AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
	astar.update()
	for j in rows:
		for i in cols:
			var px := i * CELL + CELL / 2.0
			var py := j * CELL + CELL / 2.0
			astar.set_point_solid(Vector2i(i, j), not can_stand(px, py, 23) or blocked(px, py, 22))

func nearest_cell(px: float, py: float) -> Vector2i:
	var c := Vector2i(int(px / CELL), int(py / CELL))
	for rad in 10:
		for dj in range(-rad, rad + 1):
			for di in range(-rad, rad + 1):
				var q := c + Vector2i(di, dj)
				if astar.is_in_boundsv(q) and not astar.is_point_solid(q):
					return q
	return Vector2i(-1, -1)

## Path in 3D points (y = 0) from a to b, or [] if there is none.
func find_path(a: Vector3, b: Vector3) -> PackedVector3Array:
	var pa := to_px(a)
	var pb := to_px(b)
	var s := nearest_cell(pa.x, pa.y)
	var g := nearest_cell(pb.x, pb.y)
	var out := PackedVector3Array()
	if s.x < 0 or g.x < 0:
		return out
	for c in astar.get_id_path(s, g):
		out.append(to3(c.x * CELL + CELL / 2.0, c.y * CELL + CELL / 2.0))
	if out.size() > 0:
		out.append(b)
	return out

func room_at(p: Vector3) -> Dictionary:
	var q := to_px(p)
	for r in rooms:
		if q.x >= r.x and q.x <= r.x + r.w and q.y >= r.y and q.y <= r.y + r.h:
			return r
	return {}

func room_center(r: Dictionary) -> Vector3:
	return to3(r.x + r.w / 2.0, r.y + r.h / 2.0)

func step_pos(task_id: String, step: int) -> Vector3:
	var t: Dictionary = task_by_id[task_id]
	var s: Dictionary = t.steps[min(step, t.steps.size() - 1)]
	return to3(s.x, s.y)

func step_type(task_id: String, step: int) -> String:
	var t: Dictionary = task_by_id[task_id]
	return t.steps[min(step, t.steps.size() - 1)].type

func random_room_point() -> Vector3:
	for k in 30:
		var r: Dictionary = rooms[randi() % rooms.size()]
		var px := randf_range(r.x + 40, r.x + r.w - 40)
		var py := randf_range(r.y + 40, r.y + r.h - 40)
		if can_stand(px, py, 26) and not blocked(px, py, 30):
			return to3(px, py)
	return button + Vector3(0, 0, 3)
