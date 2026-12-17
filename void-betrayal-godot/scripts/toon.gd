## Turns imported glTF materials into the VOID BETRAYAL cartoon look:
## toon (stepped) lighting + a black outline pass. Call Toon.apply(node) once per instance.
class_name Toon
extends RefCounted

const OUTLINE := preload("res://shaders/outline.gdshader")

static func apply(root: Node, outline_width := 0.022) -> void:
	var outline := ShaderMaterial.new()
	outline.shader = OUTLINE
	outline.set_shader_parameter("width", outline_width)
	_walk(root, outline)

static func _walk(n: Node, outline: ShaderMaterial) -> void:
	if n is MeshInstance3D and n.mesh:
		var mi := n as MeshInstance3D
		for i in mi.mesh.get_surface_count():
			var src := mi.get_active_material(i)
			if not (src is BaseMaterial3D):
				continue
			var m := (src as BaseMaterial3D).duplicate() as BaseMaterial3D
			m.resource_name = src.resource_name
			m.diffuse_mode = BaseMaterial3D.DIFFUSE_TOON
			m.specular_mode = BaseMaterial3D.SPECULAR_TOON
			m.roughness = clampf(m.roughness, 0.35, 1.0)
			# glTF colours come from Blender's linear palette: bring them back to the
			# richer tones of the 2D renders (toon lighting shows albedo at full strength)
			m.albedo_color = m.albedo_color.srgb_to_linear().lerp(m.albedo_color, 0.35)
			if not m.emission_enabled:
				m.next_pass = outline
			mi.set_surface_override_material(i, m)
	for c in n.get_children():
		_walk(c, outline)

## Recolour every surface whose glTF material is called `mat_name` (e.g. "Body").
static func tint(root: Node, mat_name: String, color: Color) -> void:
	if root is MeshInstance3D:
		var mi := root as MeshInstance3D
		for i in mi.get_surface_override_material_count():
			var m := mi.get_surface_override_material(i) as BaseMaterial3D
			if m and m.resource_name == mat_name:
				m.albedo_color = color
	for c in root.get_children():
		tint(c, mat_name, color)

## Make a model see-through (ghosts): alpha blending, no outline.
static func ghost(root: Node, alpha: float) -> void:
	if root is MeshInstance3D:
		var mi := root as MeshInstance3D
		for i in mi.get_surface_override_material_count():
			var m := mi.get_surface_override_material(i) as BaseMaterial3D
			if m:
				m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
				m.albedo_color.a = alpha
				m.next_pass = null
	for c in root.get_children():
		ghost(c, alpha)
