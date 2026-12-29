shader_type spatial;
// Walls of the Infinite City: one box per building, with a grid of windows drawn on its sides.
// Instance colour is the wall tint. Instance custom data is (share of windows lit, a number that
// is stable for the building, 1 when the style has windows, unused). Mirrors src/ui/city/gl.mjs.
uniform float night = 0.0;
varying vec3 local_pos;
varying vec3 box_scale;
varying vec3 face;
varying vec4 info;

void vertex() {
	box_scale = vec3(length(MODEL_MATRIX[0].xyz), length(MODEL_MATRIX[1].xyz), length(MODEL_MATRIX[2].xyz));
	local_pos = VERTEX * box_scale + vec3(0.0, box_scale.y * 0.5, 0.0);
	face = NORMAL;
	info = INSTANCE_CUSTOM;
}

float hash(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

void fragment() {
	vec3 base = COLOR.rgb;
	vec3 emit = vec3(0.0);
	if (abs(face.y) < 0.5 && info.b > 0.5) {
		bool side = abs(face.x) > abs(face.z);
		float u = (side ? local_pos.z : local_pos.x) + (side ? box_scale.z : box_scale.x) * 0.5;
		vec2 cell = vec2(floor(u / 3.0), floor(local_pos.y / 4.0));
		vec2 f = vec2(fract(u / 3.0), fract(local_pos.y / 4.0));
		float win = step(0.2, f.x) * step(f.x, 0.8) * step(0.3, f.y) * step(f.y, 0.78);
		float lit = step(hash(cell + vec2(info.g * 17.0, side ? 3.0 : 7.0)), info.r);
		vec3 lamp = mix(vec3(1.0, 0.80, 0.50), vec3(0.72, 0.90, 1.0), step(0.72, hash(cell * 1.7 + info.g)));
		base = mix(base, vec3(0.07, 0.09, 0.13), win);
		emit = win * lit * lamp * (0.18 + 0.82 * night);
	}
	ALBEDO = base;
	EMISSION = emit;
	ROUGHNESS = 0.92;
}
