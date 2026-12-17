// Role-reveal backdrop: radial gradient + slowly turning light rays.
shader_type spatial;
render_mode unshaded, cull_disabled, shadows_disabled;

uniform vec3 c_center : source_color = vec3(0.5, 0.96, 1.0);
uniform vec3 c_mid : source_color = vec3(0.12, 0.48, 0.84);
uniform vec3 c_edge : source_color = vec3(0.02, 0.04, 0.15);
uniform float reveal = 0.0;

void fragment() {
	vec2 d = UV - vec2(0.5, 0.55);
	d.x *= 1.7;
	float r = length(d);
	vec3 col = mix(c_center, c_mid, smoothstep(0.0, 0.22, r));
	col = mix(col, c_edge, smoothstep(0.22, 0.72, r));
	float ang = atan(d.y, d.x) + TIME * 0.08;
	col += step(0.5, fract(ang * 12.0 / 6.2832)) * 0.06 * (1.0 - smoothstep(0.1, 0.8, r));
	ALBEDO = col * reveal;
}
