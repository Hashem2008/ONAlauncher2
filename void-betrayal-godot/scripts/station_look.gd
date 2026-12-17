## Detailed surfaces for the station, made in code (no image files):
## floor panels with bevels, bolts and anti-slip plates, wall panels with vents, corridor gratings.
## Each texture also gets a normal map so the toon lights pick up the relief.
class_name StationLook

const N := 512

static var _cache := {}

static func apply(root: Node) -> void:
	var sets := {
		"floor": _tex("floor"), "grate": _tex("grate"), "wall": _tex("wall"), "side": _tex("side"),
	}
	_walk(root, sets)

static func _walk(n: Node, sets: Dictionary) -> void:
	if n is MeshInstance3D:
		var mi := n as MeshInstance3D
		for i in mi.get_surface_override_material_count():
			var m := mi.get_surface_override_material(i) as BaseMaterial3D
			if not m: continue
			var nm := m.resource_name
			var kind := ""
			var scale := 0.5
			if nm.begins_with("f_") or nm.begins_with("p_"): kind = "floor"
			elif nm == "corridor": kind = "grate"
			elif nm == "wallTall": kind = "wall"; scale = 0.45
			elif nm == "wallSide" or nm == "wallLow": kind = "side"
			if kind == "": continue
			var t: Array = sets[kind]
			m.albedo_texture = t[0]
			m.normal_enabled = true
			m.normal_texture = t[1]
			m.normal_scale = 1.0
			m.uv1_triplanar = true
			m.uv1_world_triplanar = true
			m.uv1_scale = Vector3.ONE * scale
			m.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	for c in n.get_children():
		_walk(c, sets)

## [albedo, normal] for a surface kind (cached).
static func _tex(kind: String) -> Array:
	if _cache.has(kind): return _cache[kind]
	var col := Image.create(N, N, false, Image.FORMAT_RGB8)
	var h := Image.create(N, N, false, Image.FORMAT_RGB8)
	match kind:
		"floor": _floor(col, h)
		"grate": _grate(col, h)
		"wall": _wall(col, h, true)
		"side": _wall(col, h, false)
	col.generate_mipmaps()
	h.bump_map_to_normal_map(6.0)
	h.generate_mipmaps()
	var out := [ImageTexture.create_from_image(col), ImageTexture.create_from_image(h)]
	_cache[kind] = out
	return out

# ------------------------------------------------------------------ drawing helpers
static func _fill(col: Image, h: Image, r: Rect2i, c: float, hv: float) -> void:
	col.fill_rect(r, Color(c, c, c))
	h.fill_rect(r, Color(hv, hv, hv))

static func _noise(col: Image, amount: float, seed_: int) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = seed_
	for y in N:
		for x in N:
			var c := col.get_pixel(x, y)
			col.set_pixel(x, y, c * (1.0 + rng.randf_range(-amount, amount)))

static func _bolt(col: Image, h: Image, cx: int, cy: int, r: int) -> void:
	for y in range(-r, r + 1):
		for x in range(-r, r + 1):
			var d := sqrt(x * x + y * y)
			if d > r: continue
			var px := cx + x
			var py := cy + y
			if px < 0 or py < 0 or px >= N or py >= N: continue
			var lit := 0.95 if (x + y) < 0 else 0.6
			var c := 0.45 if d > r - 1.5 else lit
			col.set_pixel(px, py, Color(c, c, c))
			h.set_pixel(px, py, Color.WHITE * (0.6 if d > r - 1.5 else 0.9))

## raised panel with a bevel: light top/left edge, dark bottom/right edge, dark seam around
static func _panel(col: Image, h: Image, r: Rect2i, base: float, seam := 4, bev := 4) -> void:
	_fill(col, h, r, 0.32, 0.2)
	var inner := r.grow(-seam)
	_fill(col, h, inner, base, 0.7)
	for i in bev:
		var t := float(i) / bev
		var hv := 0.35 + 0.35 * t
		# top + left (light)
		col.fill_rect(Rect2i(inner.position.x + i, inner.position.y + i, inner.size.x - 2 * i, 1), Color.WHITE * (base + 0.14 * (1.0 - t)))
		col.fill_rect(Rect2i(inner.position.x + i, inner.position.y + i, 1, inner.size.y - 2 * i), Color.WHITE * (base + 0.1 * (1.0 - t)))
		# bottom + right (shadow)
		col.fill_rect(Rect2i(inner.position.x + i, inner.end.y - 1 - i, inner.size.x - 2 * i, 1), Color.WHITE * (base - 0.14 * (1.0 - t)))
		col.fill_rect(Rect2i(inner.end.x - 1 - i, inner.position.y + i, 1, inner.size.y - 2 * i), Color.WHITE * (base - 0.1 * (1.0 - t)))
		for rr in [Rect2i(inner.position.x + i, inner.position.y + i, inner.size.x - 2 * i, 1),
				Rect2i(inner.position.x + i, inner.position.y + i, 1, inner.size.y - 2 * i),
				Rect2i(inner.position.x + i, inner.end.y - 1 - i, inner.size.x - 2 * i, 1),
				Rect2i(inner.end.x - 1 - i, inner.position.y + i, 1, inner.size.y - 2 * i)]:
			h.fill_rect(rr, Color.WHITE * hv)

# ------------------------------------------------------------------ surfaces
## 512 px = 2 m: four 1 m plates; two are anti-slip, bolts in the corners
static func _floor(col: Image, h: Image) -> void:
	var s := N / 2
	for j in 2:
		for i in 2:
			var r := Rect2i(i * s, j * s, s, s)
			_panel(col, h, r, 0.8 if (i + j) % 2 == 0 else 0.74)
			var inner := r.grow(-14)
			if (i + j) % 2 == 1:
				# diamond-plate dashes
				for y in range(inner.position.y + 10, inner.end.y - 10, 18):
					for x in range(inner.position.x + 10 + (9 if (y / 18) % 2 else 0), inner.end.x - 14, 18):
						var a := Rect2i(x, y, 9, 3) if ((x / 18 + y / 18) % 2 == 0) else Rect2i(x + 3, y - 3, 3, 9)
						col.fill_rect(a, Color.WHITE * 0.86)
						h.fill_rect(a, Color.WHITE * 0.85)
			else:
				# inset service hatch with a handle slot
				var hatch := Rect2i(r.position.x + s / 2 - 46, r.position.y + s / 2 - 30, 92, 60)
				col.fill_rect(hatch.grow(2), Color.WHITE * 0.45)
				h.fill_rect(hatch.grow(2), Color.WHITE * 0.45)
				col.fill_rect(hatch, Color.WHITE * 0.76)
				h.fill_rect(hatch, Color.WHITE * 0.62)
				col.fill_rect(Rect2i(hatch.position.x + 30, hatch.position.y + 24, 32, 10), Color.WHITE * 0.38)
				h.fill_rect(Rect2i(hatch.position.x + 30, hatch.position.y + 24, 32, 10), Color.WHITE * 0.4)
			for c in [Vector2i(16, 16), Vector2i(s - 17, 16), Vector2i(16, s - 17), Vector2i(s - 17, s - 17)]:
				_bolt(col, h, r.position.x + c.x, r.position.y + c.y, 5)
	_noise(col, 0.035, 1)

## corridor grating: frame + grid of slots
static func _grate(col: Image, h: Image) -> void:
	var s := N / 2
	for j in 2:
		for i in 2:
			var r := Rect2i(i * s, j * s, s, s)
			_panel(col, h, r, 0.62, 5, 3)
			for y in range(r.position.y + 22, r.end.y - 22, 16):
				for x in range(r.position.x + 22, r.end.x - 30, 34):
					col.fill_rect(Rect2i(x, y, 26, 7), Color.WHITE * 0.2)
					h.fill_rect(Rect2i(x, y, 26, 7), Color.WHITE * 0.1)
			for c in [Vector2i(12, 12), Vector2i(s - 13, 12), Vector2i(12, s - 13), Vector2i(s - 13, s - 13)]:
				_bolt(col, h, r.position.x + c.x, r.position.y + c.y, 4)
	_noise(col, 0.04, 2)

## wall: vertical panels, a horizontal rail, vents; side walls are plainer
static func _wall(col: Image, h: Image, tall: bool) -> void:
	var w := N / 4
	for i in 4:
		var top := Rect2i(i * w, 0, w, N * 5 / 8)
		var bot := Rect2i(i * w, N * 5 / 8, w, N * 3 / 8)
		_panel(col, h, top, 0.82 if i % 2 == 0 else 0.78, 4, 5)
		_panel(col, h, bot, 0.66, 4, 4)
		if tall and i % 2 == 1:
			# vent slots
			for k in 6:
				var sl := Rect2i(top.position.x + 26, top.position.y + 60 + k * 18, w - 52, 8)
				col.fill_rect(sl, Color.WHITE * 0.28)
				h.fill_rect(sl, Color.WHITE * 0.15)
		elif tall:
			# small indicator box
			var bx := Rect2i(top.position.x + w / 2 - 18, top.position.y + 70, 36, 24)
			col.fill_rect(bx, Color.WHITE * 0.55)
			h.fill_rect(bx, Color.WHITE * 0.9)
		for c in [Vector2i(12, 12), Vector2i(w - 13, 12)]:
			_bolt(col, h, top.position.x + c.x, top.position.y + c.y, 4)
	# rail between the two rows
	col.fill_rect(Rect2i(0, N * 5 / 8 - 6, N, 12), Color.WHITE * 0.5)
	h.fill_rect(Rect2i(0, N * 5 / 8 - 6, N, 12), Color.WHITE)
	_noise(col, 0.03, 3)
