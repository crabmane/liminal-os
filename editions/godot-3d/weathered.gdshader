shader_type spatial;
uniform vec3 finish : source_color;
uniform float age = 0.85;
varying vec3 place;
varying vec3 facing;

float hash(vec2 p) {
	vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
	vec2 cell = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(cell), hash(cell + vec2(1,0)), f.x),
		mix(hash(cell + vec2(0,1)), hash(cell + vec2(1,1)), f.x), f.y);
}
void vertex() {
	place = (MODEL_MATRIX * vec4(VERTEX,1.)).xyz;
	facing = abs(normalize(MODEL_NORMAL_MATRIX * NORMAL));
}
void fragment() {
	vec2 p = facing.x > .5 ? place.zy : (facing.y > .5 ? place.xz : place.xy);
	float grit = noise(p*130.);
	float runoff = noise(p * vec2(24.,1.2)) * .37 + noise(p*vec2(5.,.7)) * .63;
	float chip = noise(p*13.) * .44 + noise(p*2.6) * .34 + grit * .22;
	float edge = min(min(UV.x,1.0-UV.x),min(UV.y,1.0-UV.y));
	float grime = smoothstep(.42,.84,runoff) * .42 + (1.0-smoothstep(.0,.09,edge)) * .22;
	vec3 base = finish * (.78 + .20*grit + .16*chip - grime * age);
	float rust = smoothstep(.71,.82,chip + grime * .18);
	ALBEDO = mix(base,vec3(.23,.126,.07) * (.44+grit),rust * age);
	ROUGHNESS = .62 + .26 * grit;
	NORMAL_MAP = vec3(.5 + (vec2(grit,chip)-.5)*.095,1.);
}
