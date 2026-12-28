shader_type spatial;
uniform float wet = 0.8;
uniform float snow = 0.0;
varying vec2 ground;

float hash(vec2 p) {
	vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
	vec2 a = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(a), hash(a + vec2(1,0)), f.x),
		mix(hash(a + vec2(0,1)), hash(a + vec2(1,1)), f.x), f.y);
}
void vertex() {
	ground = VERTEX.xz;
}
void fragment() {
	vec2 p = ground;
	float grit = noise(p * 95.);
	float stain = noise(p * 2.) * .28 + noise(p * .47) * .6 + noise(p * 9.) * .12;
	float paint = (1.0 - smoothstep(.04,.055,abs(abs(p.x)-.12))) * smoothstep(.12,.35,grit);
	float pool = smoothstep(.55,.67,stain + wet * .23) * wet;
	float shadow = smoothstep(0.0,.9,length(max(abs(p - vec2(-4.08,1.15))-vec2(.77,2.14),vec2(.0))));
	float tracks = smoothstep(.09,.32,abs(abs(p.x)-1.6));
	vec3 tar = vec3(.125,.127,.129) * (.55 + grit * .5 + stain * .5);
	tar = mix(tar, vec3(.65,.5,.25),paint * .68);
	ALBEDO = mix(tar * (1.0 - .5 * wet),vec3(.72,.76,.8),snow * tracks * smoothstep(.2,.55,stain));
	ALBEDO *= mix(.09,1.0,shadow);
	ROUGHNESS = mix(.91 - .38 * wet,.12,pool);
	SPECULAR = (.27 + .6 * wet) * shadow;
	vec2 grain = vec2(grit,noise(p * 80.)) - .5;
	NORMAL_MAP = vec3(.5 + grain * mix(.26,.023,pool),1.);
}
