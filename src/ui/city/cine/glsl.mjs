// The shaders of the Cinematic look (pipeline.mjs runs them in order). GLSL ES 3.00.
export const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DArray; precision highp sampler3D; precision highp sampler2DArrayShadow; precision highp usampler2D;
#define PI 3.14159265
float sat(float x){ return clamp(x,0.0,1.0); }
vec3 sat3(vec3 x){ return clamp(x,vec3(0.0),vec3(1.0)); }
uint ih(uint x){ x^=x>>16; x*=0x7feb352du; x^=x>>15; x*=0x846ca68bu; x^=x>>16; return x; }
float h21(ivec2 p){ return float(ih(uint(p.x)*0x9E3779B9u ^ ih(uint(p.y)+0x51ed270bu))>>8)/16777216.0; }
float lum(vec3 c){ return dot(c,vec3(0.2126,0.7152,0.0722)); }
// Noise that is spread evenly over neighbouring pixels and frames: what TAA averages away.
float ign(vec2 p, float f){ p+=5.588238*mod(f,64.0); return fract(52.9829189*fract(dot(p,vec2(0.06711056,0.00583715)))); }
`;
export const quad = { vs: `#version 300 es
precision highp float; out vec2 vUv;
void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2), float(gl_VertexID&2)); vUv=p; gl_Position=vec4(p*2.0-1.0,0.0,1.0); }` };

// A program is asked for with begin() and looked at with finish(): between the two the browser may
// compile it on another thread, so the city goes on being drawn meanwhile.
export function begin(gl, vs, fs) {
  const p = gl.createProgram(), made = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); return s; });
  gl.linkProgram(p);
  return { p, made };
}
export function finish(gl, { p, made }, name) {
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(`City shader (${name}): ` + (made.map((s) => (gl.getShaderParameter(s, gl.COMPILE_STATUS) ? '' : gl.getShaderInfoLog(s))).join('') || gl.getProgramInfoLog(p)));
  for (const s of made) gl.deleteShader(s);
  return p;
}

// ---- the solids ------------------------------------------------------------------------------------
// The instance is the renderer's own 14 floats (gl.mjs). The mesh has a position, a tint and a normal.
// tint.w: -1 the instance's colour and material; -2 the same, and tint.rgb says which axes are drawn
// in for a bevelled edge; 0 and up a fixed material with the colour tint.rgb; 100 a leaf card, whose
// place on the card is tint.rg.
const INSTANCE = `
layout(location=0) in vec3 aPos; layout(location=1) in vec3 iPos; layout(location=2) in vec3 iScale; layout(location=3) in vec4 iColor; layout(location=4) in vec4 iParam;
layout(location=5) in vec4 aTint; layout(location=6) in vec3 aNrm;
uniform mat4 uViewProj; uniform float uTime;
void solid(out vec3 world, out vec3 local, out vec3 wn, out vec3 ln, out vec2 turn){
  vec3 p=aPos*iScale, n=aNrm;
  if(aTint.w<-1.5){ float b=min(0.05,0.16*min(iScale.x,min(iScale.y,iScale.z))); p-=sign(aPos-vec3(0.0,0.5,0.0))*aTint.rgb*b; }
  else n=normalize(n/max(abs(iScale),vec3(1e-4)));
  int kind=int(iParam.x+0.5);
  // A limb turns about its top: iParam.y is the angle at the hip or shoulder, iParam.z at the knee or elbow.
  if(kind==5){ vec3 q=p-vec3(0.0,iScale.y,0.0); float mid=-iScale.y*0.5;
    if(iParam.z!=0.0 && q.y<mid){ float c=cos(iParam.z), s=sin(iParam.z); vec3 r=q-vec3(0.0,mid,0.0); r.yz=vec2(c*r.y-s*r.z,s*r.y+c*r.z); q=r+vec3(0.0,mid,0.0); n.yz=vec2(c*n.y-s*n.z,s*n.y+c*n.z); }
    float c=cos(iParam.y), s=sin(iParam.y); q.yz=vec2(c*q.y-s*q.z,s*q.y+c*q.z); n.yz=vec2(c*n.y-s*n.z,s*n.y+c*n.z); p=q+vec3(0.0,iScale.y,0.0); }
  float c=cos(iColor.a), s=sin(iColor.a); turn=vec2(c,s);
  world=vec3(c*p.x+s*p.z,p.y,-s*p.x+c*p.z)+iPos; local=p; ln=n; wn=vec3(c*n.x+s*n.z,n.y,-s*n.x+c*n.z);
  // Leaves and grass move with the air, more the higher they stand on the plant.
  if(aTint.w>99.0){ float k=aPos.y*aPos.y*min(iScale.y*0.02,0.16); world.xz+=k*vec2(sin(uTime*1.3+iPos.x*0.7+world.y*0.6),cos(uTime*1.1+iPos.z*0.6+world.y*0.5))+k*0.35*sin(uTime*4.1+aPos.xz*23.0); }
}`;
export const DEPTH_VS = `#version 300 es
precision highp float; precision highp int;
${INSTANCE}
out vec3 vLeaf;
void main(){ vec3 w,l,wn,ln; vec2 t; solid(w,l,wn,ln,t); vLeaf=vec3(aTint.rg,aTint.w); gl_Position=uViewProj*vec4(w,1.0); }`;
export const DEPTH_FS = `${HEAD}
in vec3 vLeaf; uniform sampler2DArray uColorMap; uniform float uLeafLayer;
void main(){ if(vLeaf.z>99.0 && texture(uColorMap,vec3(vLeaf.xy,uLeafLayer)).a<0.45) discard; }`;

export const SOLID_VS = `#version 300 es
precision highp float; precision highp int;
${INSTANCE}
uniform vec2 uJitter;
out vec3 vWorld; out vec3 vLocal; out vec3 vN; out vec3 vLN; out vec3 vColor; out vec4 vTint; flat out vec4 vParam; flat out vec3 vScale; flat out vec2 vTurn;
void main(){ solid(vWorld,vLocal,vN,vLN,vTurn); vColor=iColor.rgb; vTint=aTint; vParam=iParam; vScale=iScale;
  vec4 c=uViewProj*vec4(vWorld,1.0); c.xy+=uJitter*c.w; gl_Position=c; }`;

// What each surface is made of, into three buffers: colour and hollow light; normal and roughness;
// light of its own and what class of surface it is.
export const SOLID_FS = `${HEAD}
in vec3 vWorld; in vec3 vLocal; in vec3 vN; in vec3 vLN; in vec3 vColor; in vec4 vTint; flat in vec4 vParam; flat in vec3 vScale; flat in vec2 vTurn;
uniform vec3 uCam; uniform float uTime; uniform float uNight; uniform float uWet; uniform float uSnow; uniform float uIndoor; uniform float uDetail; uniform float uMoving;
uniform sampler2DArray uColorMap; uniform sampler2DArray uDetailMap; uniform vec4 uMat[40]; uniform vec4 uStyle[40];
layout(location=0) out vec4 oColor; layout(location=1) out vec4 oNormal; layout(location=2) out vec4 oGlow;
vec3 lin(vec3 c){ return pow(max(c,vec3(0.0)),vec3(2.2)); }
vec3 toWorld(vec3 n){ return vec3(vTurn.x*n.x+vTurn.y*n.z,n.y,-vTurn.y*n.x+vTurn.x*n.z); }
float smoothNoise(vec2 p){ ivec2 i=ivec2(floor(p)); vec2 f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h21(i),h21(i+ivec2(1,0)),f.x),mix(h21(i+ivec2(0,1)),h21(i+ivec2(1,1)),f.x),f.y); }
float band(float x, float a, float b, float w){ return smoothstep(a-w,a+w,x)*(1.0-smoothstep(b-w,b+w,x)); }
struct Out { vec3 col; vec3 n; float rough; float hollow; vec3 glow; float cls; };

// One layer of the baked surfaces on a wall or a floor whose own axes are t and b.
void surface(inout Out o, int mat, vec2 m, vec3 t, vec3 b, vec3 n, float strength){
  vec4 M=uMat[mat]; if(M.x<0.0){ o.rough=M.z; o.cls=M.w; o.n=n; return; } vec3 at=vec3(m/M.y,M.x); vec4 a=texture(uColorMap,at), d=texture(uDetailMap,at);
  o.col*=mix(vec3(1.0),a.rgb*2.0,strength); vec2 g=(d.xy*2.0-1.0); vec3 k=vec3(g,sqrt(max(0.0,1.0-dot(g,g))));
  o.n=normalize(t*k.x*strength+b*k.y*strength+n*max(k.z,0.05)); o.rough=clamp(d.z*M.z,0.03,1.0); o.hollow*=mix(1.0,d.w,strength); o.cls=M.w;
}
float bx(vec2 q, float x0, float x1, float y0, float y1){ return step(x0,q.x)*step(q.x,x1)*step(y0,q.y)*step(q.y,y1); }
// Something standing in a room, seen flat from the street: a desk and its screen, a plant, shelves with
// goods, a cabinet, a table with boxes, a hanging lamp. rgb and cover; a lamp's cover is above one.
vec4 thing(vec2 q, float w, float r, float top, int set){
  float m=w*(0.35+0.3*fract(r*9.7)); q.x-=m; int t=int(floor(r*4.0)); vec3 dark=vec3(0.045,0.043,0.042), wood=vec3(0.23,0.14,0.085);
  if(set==1){ if(t<2){ float in1=bx(q,-1.3,1.3,0.0,1.95); float y=mod(q.y,0.48); vec2 c=vec2(floor(q.x/0.17),floor(q.y/0.48)); float hh=h21(ivec2(c)+ivec2(int(r*991.0),7)); vec3 g=mix(mix(vec3(0.34,0.15,0.11),vec3(0.13,0.21,0.25),step(0.35,hh)),vec3(0.46,0.41,0.31),step(0.7,hh))*(0.6+0.7*h21(ivec2(c)+ivec2(19,3))); float item=step(0.05,y)*step(y,0.16+0.24*h21(ivec2(c)+ivec2(3,int(r*77.0))))*step(0.015,mod(q.x,0.17)); return vec4(mix(mix(vec3(0.34,0.31,0.27),dark,step(y,0.035)*0.4),g,item),in1); }
    float a=bx(q,-0.9,0.9,0.72,0.80)+bx(q,-0.8,-0.72,0.0,0.72)+bx(q,0.72,0.8,0.0,0.72); float b=bx(q,-0.6,-0.2,0.8,1.12)+bx(q,-0.1,0.18,0.8,1.38)+bx(q,0.3,0.62,0.8,1.02); return b>0.5?vec4(mix(vec3(0.6,0.55,0.42),vec3(0.42,0.16,0.14),step(0.0,q.x)),1.0):vec4(wood,sat(a)); }
  if(t==0){ float a=bx(q,-0.8,0.8,0.70,0.76)+bx(q,-0.76,-0.70,0.0,0.7)+bx(q,0.70,0.76,0.0,0.7)+bx(q,-0.3,0.3,0.0,0.6)*0.0; float scr=bx(q,-0.42,0.14,0.86,1.20)+bx(q,-0.17,-0.11,0.76,0.86); return scr>0.5?vec4(dark,1.0):vec4(wood,sat(a)); }
  if(t==1){ float pot=bx(q,-0.17,0.17,0.0,0.38); vec2 k=q-vec2(0.0,0.98); float leaf=step(length(k*vec2(1.0,0.78))+0.14*sin(atan(k.y,k.x)*9.0+r*20.0)*step(0.1,length(k)),0.46); return pot>0.5?vec4(0.36,0.34,0.32,1.0):vec4(vec3(0.06,0.13,0.05)*(0.7+0.6*h21(ivec2(q*24.0))),leaf); }
  if(t==2){ float body=bx(q,-0.55,0.55,0.0,1.25); float y=mod(q.y,0.42); return vec4(vec3(0.40,0.39,0.37)*(1.0-0.45*step(y,0.02)-0.35*bx(vec2(q.x,y),-0.09,0.09,0.27,0.30)),body); }
  vec2 k=q-vec2(0.0,top-0.95); float shade=step(abs(k.x),0.24-0.10*sat(k.y/0.2))*step(0.0,k.y)*step(k.y,0.22); float cord=step(abs(q.x),0.012)*step(0.0,k.y); return shade>0.5?vec4(1.0,0.86,0.62,2.0):vec4(dark,cord); }
// The front of a building: windows set back into the wall, frames, panes that are each a little out
// of true, and a room behind every pane whose lamp is on or off. p is metres from the left edge and
// from the ground, v the way to the eye along (right, up, out). The share of lit windows is the
// building's own (real activity, or the look's quiet share): nothing here decides it.
void facade(inout Out o, vec2 p, float width, vec3 v, vec3 T, vec3 B, vec3 N, vec3 wall, float side){
  int style=int(vParam.w+0.5); vec4 A=uStyle[style*2], C=uStyle[style*2+1]; // A: cell width, open share, sill, head (parts of a floor); C: recess, wall material, bars, shop front
  float FLOOR_M=4.0, floors=max(1.0,floor(vScale.y/FLOOR_M+0.5)), fh=vScale.y/floors; float fl=floor(p.y/fh);
  bool shop=C.w>0.5 && fl<0.5 && vWorld.y-p.y<1.0; float cellW=shop?max(A.x,4.0):A.x; float cells=max(1.0,floor(width/cellW+0.5)), cw=width/cells, ci=floor(p.x/cw); vec2 f=vec2(p.x/cw-ci,p.y/fh-fl);
  float open=shop?0.86:A.y, sill=shop?0.10:A.z, head=shop?0.80:A.w, recess=C.x; vec2 lo=vec2(0.5-open*0.5,sill), hi=vec2(0.5+open*0.5,head), sz=vec2(cw,fh);
  ivec2 id=ivec2(int(ci)+int(side)*137,int(fl)); float n=vParam.z*997.0; ivec2 key=id+ivec2(int(n)*31,int(n)*17);
  float px=max(fwidth(p.x)/cw,fwidth(p.y)/fh), far=smoothstep(0.16,0.55,px);
  int mat=int(C.y+0.5); o.col=wall; surface(o,mat,p+vec2(side*3.7,0.0),T,B,N,1.0);
  // Weather on the wall: soot under the sills, damp at the foot, and a slow change of tone over the whole front.
  float drip=smoothNoise(vec2(p.x*2.3+n,p.y*0.16)), slow=smoothNoise(vec2(p.x*0.11+n,p.y*0.09)); o.col*=0.86+0.24*slow; o.col*=1.0-0.20*smoothstep(0.45,0.95,drip)*smoothstep(0.0,0.35,f.y<sill?1.0-f.y/max(sill,0.01):0.3);
  o.col*=mix(0.72,1.0,smoothstep(0.0,1.6,p.y)); 
  vec2 q=(f-lo)/(hi-lo); vec2 e=min(f-lo,hi-f)*sz; float inside=min(e.x,e.y);
  // A reveal of paler trim round the opening, then the opening itself.
  if(!shop && C.z<1.5){ float trim=smoothstep(-0.16,-0.15,inside)*(1.0-smoothstep(-0.004,0.004,inside)); o.col=mix(o.col,wall*1.18,trim*0.55); if(f.y<lo.y && f.y>lo.y-0.09/fh*1.6 && f.x>lo.x-0.03 && f.x<hi.x+0.03){ o.col=mix(o.col,wall*1.22,0.7); o.n=normalize(N+B*0.55); } }
  float seen=smoothstep(-px*0.5,px*0.5,min(f.x-lo.x,min(hi.x-f.x,min(f.y-lo.y,hi.y-f.y))));
  if(seen<=0.001) return;
  Out w; w.hollow=1.0; w.glow=vec3(0.0); w.cls=5.0;
  bool lit=h21(key+ivec2(3,5))<vParam.y; bool boards=style==16 && h21(key+ivec2(9,1))<0.42;
  // Through the depth of the wall: does the eye's line meet a side of the opening before the glass?
  vec2 in0=(f-lo)*sz, in1=(hi-lo)*sz; float vz=max(v.z,0.02); vec2 go=-v.xy/vz; float tx=go.x>0.0?(in1.x-in0.x)/go.x:(go.x<0.0?-in0.x/go.x:1e3), ty=go.y>0.0?(in1.y-in0.y)/go.y:(go.y<0.0?-in0.y/go.y:1e3); float tr=min(tx,ty);
  vec2 g=in0+go*recess; vec3 dark=wall*0.8;
  if(tr<recess && far<0.6){ w.col=dark; w.n=tx<ty?(go.x>0.0?-T:T):(go.y>0.0?-B:B); w.rough=0.85; w.hollow=mix(0.42,0.92,1.0-tr/recess); w.cls=0.0; if(tx>=ty && go.y<0.0) w.col=wall*1.05; }
  else {
    vec2 gu=g/in1; float bars=C.z; vec2 fr=min(g,in1-g); float frame=min(fr.x,fr.y);
    if(bars>0.5){ float nx=bars>1.5?4.0:2.0, ny=bars>1.5?4.0:(style==10||style==11?2.0:1.0); vec2 m=abs(fract(gu*vec2(nx,ny)+0.5)-0.5)/vec2(nx,ny)*in1; if(gu.x>0.02&&gu.x<0.98) frame=min(frame,m.x+0.024); if(ny>1.5&&gu.y>0.02&&gu.y<0.98) frame=min(frame,m.y+0.024); }
    float isFrame=(1.0-smoothstep(0.045,0.052,frame))*(1.0-far);
    vec2 pane=floor(gu*vec2(bars>1.5?4.0:max(1.0,bars+1.0),bars>1.5?4.0:1.0)); ivec2 pk=key*7+ivec2(pane);
    vec2 tilt=(vec2(h21(pk),h21(pk+ivec2(19,3)))-0.5)*0.016+(vec2(smoothNoise(g*1.6+n),smoothNoise(g*1.6+n+40.0))-0.5)*0.010;
    // The room behind the glass: a box a cell wide, met by the eye's line.
    float depth=shop?6.0:3.6+2.4*h21(key+ivec2(1,77)); vec3 d=normalize(vec3(-v.xy,-vz)), r0=vec3((f.x*cw)+go.x*recess,(f.y*fh)+go.y*recess,0.0); vec3 rs=vec3(cw,fh,depth);
    vec3 tt=vec3(d.x>0.0?(rs.x-r0.x)/d.x:-r0.x/min(d.x,-1e-4),d.y>0.0?(rs.y-0.35-r0.y)/d.y:-(r0.y-0.1)/min(d.y,-1e-4),-depth/d.z); float th=min(tt.x,min(tt.y,tt.z)); vec3 hit=r0+d*th; hit.z=-hit.z;
    float hue=h21(key+ivec2(23,11)); vec3 room=mix(vec3(0.62,0.56,0.47),vec3(0.48,0.53,0.57),step(0.55,hue)); float shade=1.0;
    if(th==tt.z){ float pic=band(fract(hit.x*0.7+hue),0.2,0.75,0.01)*band(hit.y,1.5,2.4,0.01); room=mix(room,mix(vec3(0.16,0.20,0.26),vec3(0.5,0.3,0.2),h21(key+ivec2(5,5))),pic*0.8); float desk=step(hit.y,0.9+0.7*step(0.6,fract(hit.x*0.37+hue)))*step(0.25,fract(hit.x*0.31+hue*3.0)); room=mix(room,vec3(0.10,0.09,0.08),desk*0.85); shade=0.75; }
    else if(th==tt.y){ if(d.y>0.0){ room=vec3(0.72); float lamp=band(fract(hit.x/cw*2.0),0.25,0.75,0.02)*band(fract(hit.z*0.55),0.36,0.62,0.02); if(lit) w.glow+=vec3(6.0)*lamp; } else room=mix(vec3(0.20,0.15,0.11),vec3(0.20,0.22,0.25),step(0.5,hue)); }
    else shade=0.86;
    vec3 lampC=mix(vec3(1.0,0.72,0.42),vec3(0.78,0.90,1.0),step(shop?0.35:0.66,h21(key*3+ivec2(7,2))));
    float fall=1.0/(1.0+0.10*dot(hit-vec3(cw*0.5,fh*0.8,depth*0.45),hit-vec3(cw*0.5,fh*0.8,depth*0.45)));
    vec3 seenRoom=lin(room)*shade*((lit?(shop?1.7:1.5)*lampC*fall:vec3(0.0))+vec3(0.20,0.22,0.25)*(1.0-uNight)*exp(-hit.z*0.55)*2.2+vec3(0.004)); if(lit) seenRoom+=w.glow*lampC;
    // Two rows of things stand in the room, one behind the other.
    if(far<0.7) for(int k=1;k>=0;k--){ float zq=depth*(k==0?0.24:0.60), tq=zq/max(-d.z,1e-3); if(tq<th){ vec3 hp=r0+d*tq; float rr=h21(key*(3+k)+ivec2(41,17+k)); if(rr<0.93){ vec4 g=thing(vec2(hp.x,hp.y-0.12),cw,rr/0.93,fh-0.35,shop?1:0); if(g.a>1.5) seenRoom=lit?lampC*vec3(4.2,3.4,2.4):g.rgb*0.16*(1.0-uNight)+0.004; else if(g.a>0.5) seenRoom=g.rgb*((lit?(shop?2.2:1.4)*lampC/(1.0+0.10*dot(hp-vec3(cw*0.5,fh*0.8,-depth*0.45),hp-vec3(cw*0.5,fh*0.8,-depth*0.45))):vec3(0.0))+vec3(0.24,0.26,0.29)*(1.0-uNight)*exp(-zq*0.35)*2.4+vec3(0.003)); } } }
    // Blinds and curtains, by the pane's own number.
    float blind=h21(key+ivec2(61,8)); if(!shop && style!=16){ if(blind<0.26){ float down=0.15+0.6*h21(key+ivec2(8,61)); if(gu.y>1.0-down){ float slat=0.6+0.4*smoothstep(0.1,0.5,fract(g.y*9.0)); seenRoom=lin(vec3(0.78,0.75,0.68))*slat*((lit?0.55*lampC:vec3(0.0))+0.34*(1.0-uNight)); } } else if(blind<0.50){ float c=min(gu.x,1.0-gu.x); if(c<0.22){ float fold=0.6+0.4*sin(g.x*46.0); seenRoom=lin(mix(vec3(0.62,0.55,0.46),vec3(0.36,0.42,0.50),step(0.5,hue)))*fold*((lit?0.7*lampC:vec3(0.0))+0.30*(1.0-uNight)); } } }
    float tint=C.z<0.5?0.55:0.8; w.glow=seenRoom*tint*mix(1.0,0.75,far); w.col=vec3(0.02); w.n=normalize(N+T*tilt.x+B*tilt.y); w.rough=0.035+0.05*smoothNoise(g*3.0+n); w.cls=5.0;
    if(boards){ w.glow=vec3(0.0); w.col=lin(vec3(0.42,0.34,0.25))*(0.7+0.5*h21(ivec2(int(g.y*5.0),id.x+id.y*7))); w.n=N; w.rough=0.9; w.cls=0.0; w.hollow=0.6; }
    else if(isFrame>0.01){ vec3 fc=style==10||style==11||style==3?vec3(0.55,0.54,0.50):vec3(0.035,0.038,0.042); w.col=mix(w.col,fc,isFrame); w.glow*=1.0-isFrame; w.rough=mix(w.rough,0.42,isFrame); w.cls=isFrame>0.5?0.0:5.0; w.n=normalize(mix(w.n,N,isFrame)); }
    w.hollow=mix(0.55,1.0,smoothstep(0.0,0.35,min(fr.x,min(fr.y,in1.y-g.y))));
  }
  o.col=mix(o.col,w.col,seen); o.glow=w.glow*seen; o.n=normalize(mix(o.n,w.n,seen)); o.rough=mix(o.rough,w.rough,seen); o.hollow=mix(o.hollow,w.hollow,seen); if(seen>0.5) o.cls=w.cls;
}
// Two streets run along the west and north edge of every block: marks, wheel tracks, patches, manholes.
void street(inout Out o){
  vec2 m=mod(vWorld.xz,64.0); bool ns=m.x<8.0, ew=m.y<8.0; float across=ns?m.x-4.0:m.y-4.0, along=ns?m.y:m.x; float worn=0.55+0.45*texture(uDetailMap,vec3(vWorld.xz/7.3,uMat[1].x)).z;
  float patchy=smoothNoise(vWorld.xz*0.21); o.col*=0.78+0.5*patchy; float track=exp(-pow((abs(abs(across)-2.0)-0.78)*2.4,2.0)); o.col*=1.0-0.20*track; o.rough-=0.10*track;
  vec2 tile=floor(vWorld.xz/vec2(9.0,13.0)); if(h21(ivec2(tile)+ivec2(11,5))<0.16){ vec2 q=abs(fract(vWorld.xz/vec2(9.0,13.0))-0.5); if(q.x<0.22&&q.y<0.30){ o.col*=0.62; o.rough+=0.04; } }
  if(ns&&ew) return;
  float w=max(fwidth(across),0.006); float paint=0.0; float run=along-8.0;
  paint=max(paint,band(abs(across),-1.0,0.065,w)*step(0.42,fract(run/6.0))*step(6.4,run)*step(run,53.0));
  paint=max(paint,band(abs(across),3.52,3.62,w)*step(3.4,run)*step(run,52.6));
  float near=ns?across:-across; paint=max(paint,step(0.0,near)*step(abs(across),3.5)*band(run,5.3,5.75,w)); paint=max(paint,step(near,0.0)*step(abs(across),3.5)*band(run,53.6,54.05,w));
  float chip=smoothstep(0.30,0.62,worn+0.25*(texture(uColorMap,vec3(vWorld.xz/1.9,uMat[11].x)).r-0.5)); paint*=mix(0.25,1.0,chip)*(1.0-0.45*track);
  o.col=mix(o.col,vec3(0.62,0.60,0.54),paint*0.9); o.rough=mix(o.rough,0.55,paint);
  float cover=length(vec2(across-1.9,mod(run,26.0)-13.0)); if(cover<0.34){ float ring=smoothstep(0.34,0.32,cover)*(1.0-smoothstep(0.30,0.28,cover)); vec2 q=vec2(across,run); o.col=vec3(0.055)*(1.0-0.5*ring)*(0.7+0.5*step(0.5,fract(q.x*12.0))*step(0.5,fract(q.y*12.0))); o.rough=0.45; o.cls=1.0; }
}
void main(){
  vec3 N=normalize(vN), LN=normalize(vLN), V=normalize(uCam-vWorld); if(!gl_FrontFacing && vTint.w<99.0) { N=-N; LN=-LN; }
  int kind=int(vParam.x+0.5), mat=vTint.w>=0.0&&vTint.w<99.0?int(vTint.w+0.5):int(vParam.w+0.5);
  Out o; o.col=vTint.w>=0.0&&vTint.w<99.0?lin(vTint.rgb):lin(vColor); o.n=N; o.rough=0.7; o.hollow=1.0; o.glow=vec3(0.0); o.cls=0.0;
  if(vTint.w>99.0){ // a leaf card, or a blade of grass
    vec3 at=vec3(vTint.xy,uMat[8].x); vec4 a=texture(uColorMap,at); if(vTint.w<100.5 && a.a<0.45) discard; vec3 c=lin(vColor);
    if(vTint.w<100.5) c*=a.rgb*2.0*vTint.z; else c*=vec3(1.05,1.0,0.8)*(0.35+1.3*vTint.y)*vTint.z;
    o.col=c*1.15; o.n=N; o.rough=0.55; o.hollow=mix(0.45,1.0,sat(vTint.z)); o.cls=2.0;
  } else if(kind==1 && abs(LN.y)<0.5){
    bool s=abs(LN.x)>abs(LN.z); vec3 lt=s?vec3(0.0,0.0,-sign(LN.x)):vec3(sign(LN.z),0.0,0.0); float width=s?vScale.z:vScale.x; vec3 T=toWorld(lt), B=vec3(0.0,1.0,0.0);
    float along=dot(vLocal,lt)+width*0.5; float side=s?(LN.x>0.0?1.0:2.0):(LN.z>0.0?3.0:4.0);
    facade(o,vec2(along,vLocal.y),width,vec3(dot(V,T),dot(V,B),dot(V,N)),T,B,N,o.col,side);
  } else if(kind==3 || mat==19){ // lit: lamps, signs and screens
    vec3 c=o.col; float sign=min(vScale.x,vScale.z)<0.3 && max(vScale.x,vScale.z)>0.35 && vScale.y<1.8 ? 1.0:0.0; vec2 m=abs(LN.x)>abs(LN.z)?vLocal.zy:vLocal.xy;
    float day=mix(1.0,0.75,uNight); o.glow=c*(sign>0.5?2.4:3.4)*day; o.col=c*0.3; o.rough=0.25;
    if(vTint.w>=0.0 || kind!=3) o.glow*=mix(0.10,1.0,uNight); if(mat==27){ float row=floor(m.y*34.0), on=step(0.38,h21(ivec2(int(floor(m.x*26.0+floor(uTime*0.7)*step(0.93,h21(ivec2(int(row),3))))),int(row)))); float text=on*step(0.30,fract(m.y*34.0))*step(fract(row/9.0),0.62); vec2 e=vec2(0.5*max(vScale.x,vScale.z)-abs(m.x),min(m.y,vScale.y-m.y)); float edge=smoothstep(0.015,0.03,min(e.x,e.y)); o.glow=c*edge*(0.16+1.9*text)*day; o.col=vec3(0.01); o.rough=0.08; o.cls=5.0; }
    else if(sign>0.5){ vec2 e=vec2(0.5*max(vScale.x,vScale.z)-abs(m.x),min(m.y,vScale.y-m.y)); float d=min(e.x,e.y); o.glow*=mix(0.35,1.0,smoothstep(0.02,0.10,d))*(0.82+0.18*step(0.12,fract(m.x*1.0))); }
  } else if(kind==4 || mat==18){ // water
    vec2 p=vWorld.xz; float t=uTime; vec2 g=vec2(0.0); for(int i=0;i<4;i++){ float a=float(i)*2.4+0.6, k=2.2*pow(1.8,float(i)); vec2 d=vec2(cos(a),sin(a)); g+=d*cos(dot(d,p)*k+t*(1.2+0.5*float(i)))*0.035; }
    o.n=normalize(N+vec3(g.x,0.0,g.y)*step(0.5,LN.y)); o.col*=0.35; o.rough=0.04; o.cls=5.0;
  } else {
    vec3 an=abs(LN), T,B; vec2 m; bool ground=an.y>an.x&&an.y>an.z;
    if(ground){ T=vec3(1.0,0.0,0.0); B=vec3(0.0,0.0,1.0); m=vScale.x>6.0||vScale.z>6.0?vWorld.xz:vLocal.xz; if(vScale.x<=6.0&&vScale.z<=6.0){ T=toWorld(T); B=toWorld(B); if(vScale.x>vScale.z) { m=m.yx; vec3 s=T; T=B; B=s; } } }
    else if(an.x>an.z){ T=toWorld(vec3(0.0,0.0,1.0)); B=vec3(0.0,1.0,0.0); m=vLocal.zy; if(mat==7&&vScale.z>vScale.y){ m=m.yx; vec3 s=T; T=B; B=s; } }
    else { T=toWorld(vec3(1.0,0.0,0.0)); B=vec3(0.0,1.0,0.0); m=vLocal.xy; if(mat==7&&vScale.x>vScale.y){ m=m.yx; vec3 s=T; T=B; B=s; } }
    float small=smoothstep(0.10,0.6,max(vScale.x,max(vScale.y,vScale.z)));
    if(mat==0) { o.rough=0.58; o.cls=0.0; vec3 a=texture(uColorMap,vec3(m/1.7,uMat[4].x)).rgb; o.col*=mix(1.0,a.r*2.0,0.35*small); }
    else surface(o,mat,m,T,B,N,small);
    if(kind==2 && ground) street(o);
    if(mat==31){ float worn=0.6*smoothNoise(vWorld.xz*1.7)+0.4*texture(uColorMap,vec3(vWorld.xz/1.9,uMat[11].x)).r; vec4 tar=texture(uDetailMap,vec3(vWorld.xz/uMat[11].y,uMat[11].x)); o.col=mix(vec3(0.045),vec3(0.60,0.585,0.54)*(0.8+0.4*smoothNoise(vWorld.xz*7.0)),smoothstep(0.24,0.44,worn)); o.n=normalize(N+vec3(tar.x-0.5,0.0,tar.y-0.5)*0.7); o.rough=0.66; }
    if(mat==10 && ground && uIndoor<0.5){ // the sidewalk's kerb: a strip of paler stone along the block's edge
      vec2 e=mod(vWorld.xz,64.0); float d=min(min(e.x-8.0,e.y-8.0),min(64.0-e.x,64.0-e.y)); if(d<0.32 && vWorld.y<0.3 && vWorld.y>0.1){ float j=smoothstep(0.006,0.014,abs(fract((e.x+e.y)*0.8)-0.5)*1.25); o.col=lin(vec3(0.52,0.51,0.49))*(0.65+0.35*j)*(0.85+0.3*smoothNoise(vWorld.xz*3.0)); o.rough=0.72; o.n=N; } }
  }
  // Rain darkens what is rough and lies in the hollows of the ground; snow settles on what faces up.
  if(uIndoor<0.5){
    if(uWet>0.001 && o.cls!=5.0){ float up=smoothstep(0.3,0.9,o.n.y); float pud=smoothstep(0.47,0.60,0.55*smoothNoise(vWorld.xz*0.23)+0.30*smoothNoise(vWorld.xz*0.71+9.0)+0.15*smoothNoise(vWorld.xz*2.3))*step(0.8,N.y)*step(vWorld.y,0.7)*step(o.cls,1.5);
      float w=uWet*mix(0.45,1.0,up); o.col*=mix(1.0,0.55,w*sat(o.rough*1.4-0.3)); o.rough=mix(o.rough,o.rough*0.42,w); if(pud>0.0){ float k=pud*uWet; vec2 rp=vWorld.xz*3.0; ivec2 rc=ivec2(floor(rp)); float ph=fract(uTime*1.3+h21(rc)); vec2 ro=fract(rp)-0.5-(vec2(h21(rc+3),h21(rc+7))-0.5)*0.4; float rl=length(ro), rw=sin((rl-ph*0.5)*50.0)*exp(-abs(rl-ph*0.5)*22.0)*(1.0-ph)*0.22; o.n=normalize(mix(o.n,normalize(N+vec3(ro.x,0.0,ro.y)/max(rl,0.02)*rw),k)); o.rough=mix(o.rough,0.03,k); o.col*=mix(1.0,0.7,k); o.hollow=mix(o.hollow,1.0,k); if(k>0.5) o.cls=6.0; } }
    if(uSnow>0.001 && o.cls!=6.0){ float s=smoothstep(0.55,0.85,o.n.y+0.25*(smoothNoise(vWorld.xz*1.7)-0.5))*uSnow; if(kind==2) s*=0.55*smoothNoise(vWorld.xz*0.5+3.0)+0.15; o.col=mix(o.col,vec3(0.82,0.85,0.90),s); o.rough=mix(o.rough,0.75,s); o.glow*=1.0-s; if(s>0.5) o.cls=0.0; o.n=normalize(mix(o.n,N,s*0.7)); }
  }
  oColor=vec4(sqrt(sat3(o.col)),o.hollow); oNormal=vec4(o.n,o.rough); oGlow=vec4(o.glow,o.cls+8.0*uMoving);
}`;
