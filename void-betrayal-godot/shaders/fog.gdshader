// Fog of war: everything outside the player's vision circle fades into dark blue.
shader_type canvas_item;

uniform vec2 center = vec2(0.5);   // player on screen (0..1)
uniform float radius = 0.3;        // vision radius in screen-height units
uniform float aspect = 1.777;
uniform float strength = 0.86;

void fragment() {
	vec2 d = (SCREEN_UV - center) * vec2(aspect, 1.0);
	float a = smoothstep(radius * 0.72, radius * 1.05, length(d)) * strength;
	COLOR = vec4(0.02, 0.03, 0.09, a);
}
