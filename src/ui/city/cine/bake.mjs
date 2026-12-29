// The surfaces of the Cinematic look, made on this device when the look is first drawn: brick,
// concrete, stone, asphalt, wood and the rest are worked out by a shader into texture arrays with
// mip levels, once. No image file is shipped or read, and nothing is downloaded.
// Array A holds colour (a factor about 0.5 on the surface's own colour) and height; array B holds
// the slope of that height (x, y), roughness and the light a hollow gets.
import { HEAD } from './glsl.mjs';

// The layers, with the metres of wall or ground one tile of each covers.
export const LAYERS = Object.freeze([
  ['concrete', 4], ['brick', 2.4], ['ashlar', 3.2], ['stucco', 3], ['panel', 3], ['wood', 1.2], ['paving', 2.4], ['asphalt', 4],
  ['lawn', 3], ['bark', 1], ['gravel', 2], ['shingle', 2.4], ['fabric', 0.6], ['tile', 2.4], ['ceiling', 1.2], ['corrugated', 1.2], ['leaves', 1],
].map(([id, metres]) => Object.freeze({ id, metres })));
export const LAYER = Object.freeze(Object.fromEntries(LAYERS.map((l, i) => [l.id, i])));

const NOISE = `
// Value noise and cell noise that repeat after \`per\` cells, so a tile meets itself without a seam.
float n2(vec2 p, int per){ ivec2 i=ivec2(floor(p)); vec2 f=fract(p); f=f*f*f*(f*(f*6.0-15.0)+10.0);
  ivec2 a=((i%per)+per)%per, b=(a+1)%per;
  return mix(mix(h21(a),h21(ivec2(b.x,a.y)),f.x), mix(h21(ivec2(a.x,b.y)),h21(b),f.x), f.y); }
float fbm(vec2 uv, int per, int oct){ float s=0.0,a=0.5,w=0.0; for(int i=0;i<oct;i++){ s+=a*n2(uv*float(per)+float(i)*0.0,per); w+=a; a*=0.5; per*=2; } return s/w; }
vec3 cells(vec2 p, int per){ ivec2 i=ivec2(floor(p)); vec2 f=fract(p); float d1=9.0,d2=9.0,id=0.0;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 c=(((i+ivec2(x,y))%per)+per)%per; vec2 o=vec2(h21(c),h21(c+ivec2(71,13)));
    float d=length(vec2(x,y)+o*0.86+0.07-f); if(d<d1){d2=d1;d1=d;id=h21(c+ivec2(5,97));} else if(d<d2)d2=d; }
  return vec3(d1,d2,id); }
// One course of rectangles: x is the distance to the nearest joint in tiles, yzw say which one it is.
vec4 courses(vec2 uv, vec2 n, float stagger){ vec2 p=uv*n; float row=floor(p.y); p.x+=stagger*mod(row,2.0); vec2 c=vec2(mod(floor(p.x),n.x),row), f=fract(p);
  vec2 e=min(f,1.0-f)/n; return vec4(min(e.x,e.y), h21(ivec2(c)+ivec2(3,7)), h21(ivec2(c)+ivec2(41,19)), h21(ivec2(c)+ivec2(11,83))); }`;
// What each layer is made of, in the order of LAYERS: from uv, and three sizes of mottling (big, mid,
// fine), its colour, its height and how rough it is. Every layer is a program of its own. One program
// for all of them took Direct3D's compiler a minute and a half, and all the rest of the look two seconds.
const MADE_OF = [
  // concrete: cast panels, stains, pinholes
  `vec4 c=courses(uv,vec2(2.0,2.0),0.0); float joint=smoothstep(0.0015,0.004,c.x);
    vec3 pin=cells(uv*42.0,42); float hole=smoothstep(0.16,0.09,pin.x)*step(0.72,pin.z);
    float streak=fbm(vec2(uv.x*6.0,uv.y*0.5),4,4);
    s.col=vec3(0.5+0.17*(big-0.5)+0.16*(mid-0.5)+0.08*(fine-0.5)+0.05*(c.y-0.5)-0.10*max(streak-0.55,0.0)); s.col*=mix(0.62,1.0,joint)*(1.0-0.45*hole);
    s.h=0.5+0.10*(mid-0.5)+0.12*(fine-0.5)-0.45*hole-0.5*(1.0-joint); s.rough=0.78+0.14*(mid-0.5);`,
  // brick in running bond
  `vec4 c=courses(uv,vec2(10.0,30.0),0.5); float w=c.x*2.4+(fine-0.5)*0.004; float brick=smoothstep(0.0045,0.0085,w);
    vec3 tone=mix(vec3(0.40,0.36,0.34),vec3(0.62,0.55,0.50),c.y); tone*=0.86+0.3*c.z*step(0.86,c.w)+0.26*(fine-0.5)+0.2*(mid-0.5);
    s.col=mix(vec3(0.50,0.49,0.47)*(0.9+0.3*(fine-0.5)),tone,brick); s.h=brick*(0.62+0.1*c.z)+0.16*(fine-0.5); s.rough=mix(0.95,0.80+0.1*c.w,brick);`,
  // cut stone
  `vec4 c=courses(uv,vec2(4.0,8.0),0.5); float w=c.x*3.2; float block=smoothstep(0.004,0.022,w);
    s.col=vec3(0.5+0.13*(c.y-0.5)+0.14*(mid-0.5)+0.09*(fine-0.5)+0.08*(big-0.5))*vec3(1.02,1.0,0.96); s.col*=mix(0.60,1.0,smoothstep(0.003,0.008,w));
    s.h=block*0.55+0.12*(mid-0.5)+0.10*(fine-0.5); s.rough=0.70+0.12*(mid-0.5);`,
  // render, trowelled
  `float t=fbm(uv+vec2(mid*0.03,0.0),24,5); s.col=vec3(0.5+0.12*(big-0.5)+0.09*(t-0.5)); s.h=0.5+0.35*(t-0.5)+0.12*(fine-0.5); s.rough=0.88;`,
  // sheet metal in panels
  `vec4 c=courses(uv,vec2(2.0,4.0),0.0); float w=c.x*3.0, seam=smoothstep(0.003,0.009,w);
    float brush=n2(vec2(uv.x*6.0,uv.y*512.0),512);
    s.col=vec3(0.5+0.05*(c.y-0.5)+0.05*(brush-0.5)+0.06*(big-0.5))*mix(0.45,1.0,seam); s.h=seam*0.6+0.03*(brush-0.5)+0.05*(big-0.5); s.rough=0.36+0.10*(brush-0.5)+0.16*(mid-0.5);`,
  // boards
  `float n=6.0, x=uv.x*n, id=floor(x), f=fract(x), e=min(f,1.0-f)/n*1.2; float r=h21(ivec2(int(id),9)), gap=smoothstep(0.001,0.004,e);
    float warp=n2(vec2(uv.x*18.0,uv.y*3.0+r*7.0),18)*0.6; float g=n2(vec2(uv.x*96.0+warp*4.0,uv.y*4.0+r*31.0),96), ring=0.5+0.5*sin((uv.x*n+warp)*26.0+r*40.0+n2(uv*vec2(12.0,5.0),12)*7.0);
    s.col=vec3(0.52,0.49,0.45)*(0.78+0.30*r+0.26*(g-0.5)+0.14*(ring-0.5))*mix(0.35,1.0,gap); s.h=gap*0.5+0.10*(g-0.5)+0.05*ring; s.rough=0.52+0.18*(g-0.5)+0.05*r;`,
  // paving slabs
  `vec4 c=courses(uv,vec2(4.0,4.0),0.5); float w=c.x*2.4, slab=smoothstep(0.003,0.010,w); vec3 sp=cells(uv*120.0,120);
    s.col=vec3(0.5+0.14*(c.y-0.5)+0.13*(mid-0.5)+0.12*(sp.z-0.5)*0.6+0.10*(big-0.5))*mix(0.48,1.0,slab); s.h=slab*(0.55+0.05*c.z)+0.07*(fine-0.5)+0.04*sp.z; s.rough=0.74+0.12*(mid-0.5)-0.05*c.w;`,
  // asphalt: stones in tar, a few hairline cracks
  `vec3 a=cells(uv*150.0,150), b=cells(uv*83.0,83); vec3 cr=cells(uv*3.0+(mid-0.5)*0.5,3); float crack=(1.0-smoothstep(0.004,0.02,cr.y-cr.x))*smoothstep(0.52,0.62,big);
    float stone=smoothstep(0.55,0.25,a.x); s.col=vec3(0.44+0.26*stone*(a.z-0.35)+0.14*(b.z-0.5)*smoothstep(0.5,0.2,b.x)+0.2*(big-0.5)+0.12*(mid-0.5))*(1.0-0.5*crack);
    s.h=0.4+0.34*stone+0.12*smoothstep(0.5,0.2,b.x)-0.5*crack; s.rough=0.86-0.10*stone+0.1*(big-0.5);`,
  // a lawn seen between its blades
  `float g=n2(vec2(uv.x*180.0,uv.y*60.0),60), g2=n2(vec2(uv.x*70.0+40.0,uv.y*190.0),10), t=fbm(uv,40,3);
    s.col=vec3(0.50,0.52,0.42)*(0.62+0.42*g+0.28*g2+0.4*(mid-0.5)+0.35*(big-0.5)); s.h=0.4*g+0.3*g2+0.3*t; s.rough=0.92;`,
  // bark
  `float r=fbm(vec2(uv.x+0.05*(mid-0.5),uv.y*0.18),14,4), k=abs(r*2.0-1.0); s.col=vec3(0.52,0.49,0.46)*(0.55+0.9*k+0.2*(fine-0.5)); s.h=k*1.1; s.rough=0.94;`,
  // gravel on a roof
  `vec3 a=cells(uv*46.0,46), b=cells(uv*90.0,90); s.col=vec3(0.40+0.34*(a.z-0.3)*smoothstep(0.6,0.2,a.x)+0.1*(b.z-0.5)+0.22*(big-0.5)); s.h=0.8*(1.0-a.x)+0.2*(1.0-b.x); s.rough=0.93;`,
  // shingles, each course over the next
  `vec4 c=courses(uv,vec2(8.0,14.0),0.5); float f=fract(uv.y*14.0); s.col=vec3(0.5+0.24*(c.y-0.5)+0.14*(fine-0.5)+0.12*(big-0.5))*mix(0.5,1.0,smoothstep(0.0012,0.004,c.x))*(0.72+0.3*(1.0-f)); s.h=(1.0-f)*0.9+0.08*c.z+0.08*(fine-0.5); s.rough=0.86;`,
  // cloth and carpet
  `vec2 p=uv*64.0; float a=sin(p.x*PI*2.0)*0.5+0.5, b=sin(p.y*PI*2.0)*0.5+0.5; float ov=step(0.5,fract((floor(p.x)+floor(p.y))*0.5)); float t=mix(a,b,ov);
    s.col=vec3(0.44+0.14*t+0.16*(fine-0.5)+0.06*(mid-0.5)); s.h=t*0.6+0.3*(fine-0.5); s.rough=0.95;`,
  // polished floor tile with chips of stone
  `vec4 c=courses(uv,vec2(4.0,4.0),0.0); float w=c.x*2.4, t=smoothstep(0.0012,0.0035,w); vec3 a=cells(uv*70.0,70), b=cells(uv*31.0,31);
    float chip=smoothstep(0.36,0.30,a.x), chip2=smoothstep(0.30,0.25,b.x)*step(0.6,b.z); s.col=vec3(0.5+0.05*(c.y-0.5)+0.05*(big-0.5)); s.col=mix(s.col,vec3(0.30+0.5*a.z),chip*0.35); s.col=mix(s.col,vec3(0.36,0.32,0.30)+0.35*b.z,chip2*0.35); s.col*=mix(0.62,1.0,t);
    s.h=0.5*t+0.01*(mid-0.5); s.rough=mix(0.7,0.16+0.10*(mid-0.5)+0.10*(big-0.5),t);`,
  // ceiling tile in its grid
  `vec4 c=courses(uv,vec2(2.0,2.0),0.0); float w=c.x*1.2, bar=smoothstep(0.012,0.014,w); vec3 a=cells(uv*64.0,64); float pit=smoothstep(0.24,0.14,a.x)*step(0.4,a.z)*bar;
    s.col=vec3(0.5+0.03*(c.y-0.5)-0.16*pit)*mix(1.04,1.0,bar)*mix(0.55,1.0,smoothstep(0.0,0.006,abs(w-0.013))); s.h=0.55-0.14*bar-0.25*pit; s.rough=mix(0.5,0.92,bar);`,
  // corrugated sheet
  `float a=sin(uv.x*PI*2.0*8.0)*0.5+0.5; float rust=smoothstep(0.60,0.80,big+0.25*(mid-0.5)); s.col=mix(vec3(0.5+0.10*(mid-0.5)+0.06*(fine-0.5)),vec3(0.44,0.30,0.20)*(0.8+0.5*fine),rust*0.65); s.h=a; s.rough=mix(0.42,0.85,rust);`,
  // a spray of leaves: height is what is leaf and what is air
  `float cover=0.0, tone=0.0, vein=0.0; vec2 p=uv;
    for(int i=0;i<26;i++){ float a=h21(ivec2(i,3))*PI*2.0, r=0.07+0.34*sqrt(h21(ivec2(i,17))); vec2 o=vec2(0.5)+r*vec2(cos(a),sin(a)); float t=a+(h21(ivec2(i,29))-0.5)*1.6, L=0.085+0.045*h21(ivec2(i,31));
      vec2 q=p-o; q=vec2(q.x*cos(t)+q.y*sin(t),-q.x*sin(t)+q.y*cos(t)); float x=clamp(q.x/L*0.5+0.5,0.0,1.0), w=L*0.46*sin(PI*pow(x,0.75)); float inside=step(abs(q.x),L)*smoothstep(0.003,-0.002,abs(q.y)-w);
      if(inside>0.5){ cover=1.0; tone=h21(ivec2(i,53)); vein=smoothstep(0.004,0.0,abs(q.y))*0.5+0.18*(0.5+0.5*sin((q.x-abs(q.y)*1.2)*220.0)); } }
    s.col=vec3(0.40,0.46,0.34)*(0.75+0.55*tone)+0.10*vein; s.h=cover; s.rough=0.62;`,
];
// How far the height of each layer stands out, in metres: what turns a height into a slope.
const DEPTHS = [0.006, 0.012, 0.016, 0.004, 0.006, 0.004, 0.008, 0.010, 0.05, 0.03, 0.024, 0.016, 0.0016, 0.003, 0.006, 0.022, 0];

// Colour and height into the first map, height and roughness kept apart for the second.
const layerFs = (i) => `${HEAD}
in vec2 vUv; layout(location=0) out vec4 oColor; layout(location=1) out vec4 oRelief;
${NOISE}
struct Surf { vec3 col; float h; float rough; };
void main(){
  Surf s; s.col=vec3(0.5); s.h=0.5; s.rough=0.8; vec2 uv=vUv;
  float big=fbm(uv,3,4), mid=fbm(uv+0.31,12,4), fine=fbm(uv+0.77,64,3);
  ${MADE_OF[i]}
  s.h=clamp(s.h,0.0,1.0); oColor=vec4(clamp(s.col,0.0,1.0),s.h); oRelief=vec4(s.h,clamp(s.rough,0.04,1.0),0.0,1.0);
}`;
// The second map from the heights of the first: the slope, the roughness, and how deep a spot lies
// between its neighbours.
const RELIEF_FS = `${HEAD}
uniform sampler2D uRelief; uniform float uSlope; out vec4 o;
void main(){
  ivec2 p=ivec2(gl_FragCoord.xy), n=textureSize(uRelief,0); vec2 s=texelFetch(uRelief,p,0).xy;
  float l=texelFetch(uRelief,ivec2((p.x+n.x-1)%n.x,p.y),0).x, r=texelFetch(uRelief,ivec2((p.x+1)%n.x,p.y),0).x, d=texelFetch(uRelief,ivec2(p.x,(p.y+n.y-1)%n.y),0).x, u=texelFetch(uRelief,ivec2(p.x,(p.y+1)%n.y),0).x;
  vec3 slope=normalize(vec3(vec2(l-r,d-u)*uSlope,1.0));
  float hollow=clamp(1.0-max(0.0,(l+r+d+u)*0.25-s.x)*2.2,0.0,1.0)*mix(0.72,1.0,smoothstep(0.0,0.5,s.x));
  o=vec4(slope.xy*0.5+0.5,s.y,hollow);
}`;

// The programs that make the surfaces, by name: one for each layer, and one for the relief of any.
export const BAKE = Object.freeze({ ...Object.fromEntries(LAYERS.map((l, i) => ['bake ' + l.id, layerFs(i)])), 'bake relief': RELIEF_FS });
// Makes the two maps, one layer at a time: call step() until it says it is done, a call a frame, so
// that no frame waits for all of them. size is the side of a tile in pixels, programs the compiled BAKE.
export function surfaceMaker(gl, programs, size) {
  const T2 = gl.TEXTURE_2D, TA = gl.TEXTURE_2D_ARRAY, levels = Math.floor(Math.log2(size)) + 1, fbo = gl.createFramebuffer(), vao = gl.createVertexArray(), relief = programs['bake relief'];
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const [color, detail] = [0, 1].map(() => {
    const t = gl.createTexture();
    gl.bindTexture(TA, t); gl.texStorage3D(TA, levels, gl.RGBA8, size, size, LAYERS.length);
    gl.texParameteri(TA, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(TA, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (aniso) gl.texParameterf(TA, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return t;
  });
  const heights = gl.createTexture(); gl.bindTexture(T2, heights); gl.texStorage2D(T2, 1, gl.RGBA16F, size, size); gl.texParameteri(T2, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(T2, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  let next = 0;
  return {
    color, detail, total: LAYERS.length * 2, get done() { return next; },
    step() {
      if (next >= LAYERS.length * 2) return true;
      const second = next % 2 === 1, layer = next >> 1; next++;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(T2, second ? heights : null); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, second ? detail : color, 0, layer); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, T2, second ? null : heights, 0); gl.drawBuffers(second ? [gl.COLOR_ATTACHMENT0] : [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      gl.viewport(0, 0, size, size); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.bindVertexArray(vao);
      if (second) { gl.useProgram(relief); gl.uniform1i(gl.getUniformLocation(relief, 'uRelief'), 0); gl.uniform1f(gl.getUniformLocation(relief, 'uSlope'), DEPTHS[layer] * size / (2 * LAYERS[layer].metres)); } else gl.useProgram(programs['bake ' + LAYERS[layer].id]);
      gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindTexture(T2, null); gl.bindVertexArray(null); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (next < LAYERS.length * 2) return false;
      for (const map of [color, detail]) { gl.bindTexture(TA, map); gl.generateMipmap(TA); }
      gl.deleteFramebuffer(fbo); gl.deleteVertexArray(vao); gl.deleteTexture(heights); return true;
    },
  };
}
