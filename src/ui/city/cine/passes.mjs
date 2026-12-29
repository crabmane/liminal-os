// The Cinematic look's light: the sky, what the sky lights, shadows, hollows, haze, reflections, and
// what the lens and the film do with it. Each is a full-screen triangle; pipeline.mjs runs them.
import { HEAD } from './glsl.mjs';

// Directions to a panorama and back: x is the compass, y the height above the horizon.
const PANO = `
vec2 toPano(vec3 d){ return vec2(atan(d.z,d.x)/(2.0*PI)+0.5, 0.5+0.5*sign(d.y)*sqrt(abs(asin(clamp(d.y,-1.0,1.0)))/(PI*0.5))); }
vec3 fromPano(vec2 uv){ float a=(uv.x-0.5)*2.0*PI, v=uv.y*2.0-1.0, e=sign(v)*v*v*PI*0.5; return vec3(cos(e)*cos(a),sin(e),cos(e)*sin(a)); }`;
// Sunlight scattered once in a round atmosphere, and a share for the light scattered more often.
export const AIR_FS = `${HEAD}${PANO}
in vec2 vUv; out vec4 o; uniform vec3 uSun; uniform vec3 uSunPower; uniform float uMist;
const float RG=6.360e6, RA=6.460e6; const vec3 BR=vec3(5.8e-6,13.5e-6,33.1e-6), BO=vec3(0.65e-6,1.88e-6,0.085e-6);
float shell(vec3 p, vec3 d, float r){ float b=dot(p,d), c=dot(p,p)-r*r, h=b*b-c; return h<0.0?-1.0:-b+sqrt(h); }
void main(){
  vec3 d=fromPano(vUv); d.y=max(d.y,0.0005); d=normalize(d); vec3 p=vec3(0.0,RG+300.0,0.0); float far=shell(p,d,RA), mu=dot(d,uSun); float BM=4.5e-6*(1.0+uMist*5.0);
  float pr=3.0/(16.0*PI)*(1.0+mu*mu), g=0.78, pm=3.0/(8.0*PI)*((1.0-g*g)*(1.0+mu*mu))/((2.0+g*g)*pow(1.0+g*g-2.0*g*mu,1.5));
  vec3 sr=vec3(0.0), sm=vec3(0.0), many=vec3(0.0); float tr=0.0, tm=0.0, last=0.0;
  for(int i=0;i<24;i++){ float t=far*pow((float(i)+0.5)/24.0,2.0), dt=far*pow(float(i+1)/24.0,2.0)-last; last+=dt; vec3 q=p+d*t; float h=length(q)-RG; float a=exp(-h/8000.0)*dt, b=exp(-h/1300.0)*dt; tr+=a; tm+=b;
    float l=shell(q,uSun,RA), lr=0.0, lm=0.0; float bq=dot(q,uSun), cq=dot(q,q)-RG*RG, dq=bq*bq-cq; float ground=(bq<0.0&&dq>0.0)?0.0:1.0;
    for(int j=0;j<6;j++){ float u=l*(float(j)+0.5)/6.0; float hl=length(q+uSun*u)-RG; lr+=exp(-hl/8000.0)*l/6.0; lm+=exp(-hl/1300.0)*l/6.0; }
    vec3 view=exp(-(BR*(tr)+vec3(BM*1.1)*(tm)+BO*tr)); vec3 at=exp(-(BR*(tr+lr)+vec3(BM*1.1)*(tm+lm)+BO*(tr+lr)))*ground; sr+=a*at; sm+=b*at; many+=(a*BR+b*BM)*view*exp(-(BR*lr)*0.35); }
  float up=smoothstep(-0.12,0.35,uSun.y); vec3 c=uSunPower*(sr*BR*pr+sm*BM*pm+many*0.026*up); o=vec4(max(c,vec3(0.0)),1.0);
}`;
// Clouds over that air, worked out for a direction: one deck of heaped cloud and a thin high veil.
const CLOUDS = `
uniform sampler3D uNoise; uniform float uCloud; uniform vec2 uDrift; uniform vec3 uSunLight; uniform vec3 uSkyTop; uniform vec3 uGlowBelow;
float billow(vec3 p, float cover){ float a=textureLod(uNoise,p*0.26,0.0).r, b=textureLod(uNoise,p*0.83+0.3,0.0).g, c=textureLod(uNoise,p*2.6+0.7,0.0).g; float d=a*0.62+b*0.27+c*0.11; return smoothstep(1.0-cover,1.0-cover+0.22,d); }
vec4 clouds(vec3 d, vec3 sun, float jitter, int steps){
  if(d.y<0.02) return vec4(0.0,0.0,0.0,1.0); float base=1.5/(d.y+0.10), thick=0.65; vec3 sum=vec3(0.0); float T=1.0; float cover=mix(0.36,0.93,uCloud); float mu=dot(d,sun);
  float ph=mix(0.35,1.0,pow(sat(mu*0.5+0.5),3.0))+2.2*pow(sat(mu),24.0);
  for(int i=0;i<steps;i++){ float h=(float(i)+jitter)/float(steps); vec3 p=vec3(d.xz*(base+h*thick/(d.y+0.12))+uDrift,h*0.9).xzy; float prof=smoothstep(0.0,0.18,h)*smoothstep(1.0,0.45,h);
    float k=billow(p,cover)*prof; if(k<0.01) continue; float s=billow(p+vec3(sun.x*0.16,0.10+0.12*sun.y,sun.z*0.16),cover)+0.6*billow(p+vec3(sun.x*0.42,0.22+0.2*sun.y,sun.z*0.42),cover);
    vec3 L=uSunLight*0.34*ph*(exp(-s*3.0)*0.86+0.14*exp(-s*0.7))+uSkyTop*(0.55+0.65*h)+uGlowBelow*(1.0-h)*0.8; float a=1.0-exp(-k*7.0/float(steps)*1.9); sum+=T*a*L; T*=1.0-a; if(T<0.02) break; }
  float veil=smoothstep(0.45,0.95,textureLod(uNoise,vec3(d.x,0.0,d.z)/(d.y+0.25)*vec3(0.09,1.0,0.32)+vec3(uDrift.x*0.05,0.4,0.0),0.0).r)*0.30*(1.0-uCloud); sum+=T*veil*(uSunLight*0.10*ph+uSkyTop*0.4); T*=1.0-veil;
  float far=smoothstep(0.02,0.16,d.y); return vec4(sum*far,mix(1.0,T,far)); }`;
const SKY = `${PANO}${CLOUDS}
uniform sampler2D uAir; uniform vec3 uSun; uniform vec3 uMoon; uniform float uNight; uniform float uMistSky; uniform vec3 uHaze;
vec3 bareSky(vec3 d){ vec3 c=textureLod(uAir,toPano(vec3(d.x,max(d.y,0.001),d.z)),0.0).rgb; c+=uNight*(vec3(0.010,0.016,0.034)*(0.35+0.65*exp(-max(d.y,0.0)*1.5))+uGlowBelow*0.8*exp(-max(d.y,0.0)*5.5)); return c; }
float star(vec3 d){ vec3 p=d*170.0; ivec3 i=ivec3(floor(p)); vec3 f=fract(p)-0.5; float r=h21(ivec2(i.x+i.z*131,i.y)); return r>0.984?smoothstep(0.30,0.0,length(f))*(r-0.984)*62.0:0.0; }
vec3 skyAt(vec3 d, float jitter, int steps, float bright){
  vec3 c=bareSky(d); if(bright>0.0){ float s=dot(d,uSun); c+=uSunLight*bright*(smoothstep(0.99990,0.99996,s)*55.0+pow(sat(s),1800.0)*0.6);
    float m=dot(d,uMoon); if(uNight>0.01){ vec3 q=d-uMoon*m; float disc=smoothstep(0.99986,0.99990,m); c+=uNight*bright*vec3(0.75,0.82,1.0)*(disc*(0.55+0.45*sin(q.x*900.0)*sin(q.y*700.0+1.0))*1.2+pow(sat(m),700.0)*0.05); c+=uNight*bright*star(d)*vec3(0.55,0.62,0.8)*0.16*smoothstep(0.02,0.35,d.y)*(1.0-disc); } }
  vec4 k=clouds(d,uNight>0.5?uMoon:uSun,jitter,steps); c=c*k.a+k.rgb; return mix(c,uHaze,uMistSky*exp(-max(d.y,0.0)*3.2)); }`;
// The panorama everything glossy reflects and everything matt is lit by: sky above, city ground below.
export const PANORAMA_FS = `${HEAD}${SKY}
in vec2 vUv; out vec4 o; uniform vec3 uGround;
void main(){ vec3 d=fromPano(vUv); vec3 c=skyAt(normalize(vec3(d.x,abs(d.y),d.z)),0.5,9,0.0); if(d.y<0.0) c=mix(c*0.55,uGround,smoothstep(0.0,0.14,-d.y)); o=vec4(min(c,vec3(60.0)),1.0); }`;
export const IRRADIANCE_FS = `${HEAD}${PANO}
in vec2 vUv; out vec4 o; uniform sampler2D uPano;
void main(){ vec3 n=fromPano(vUv), t=normalize(abs(n.y)<0.9?cross(n,vec3(0.0,1.0,0.0)):cross(n,vec3(1.0,0.0,0.0))), b=cross(n,t); vec3 s=vec3(0.0);
  for(int i=0;i<96;i++){ float u=(float(i)+0.5)/96.0, a=float(i)*2.399963, r=sqrt(u); vec3 d=t*(r*cos(a))+b*(r*sin(a))+n*sqrt(1.0-u); s+=textureLod(uPano,toPano(d),4.0).rgb; } o=vec4(s/96.0,1.0); }`;

// What the passes after the solids share: where a pixel is in the world, and how far.
const SCENE = `
uniform sampler2D uDepth; uniform sampler2D uNormal; uniform mat4 uInvViewProj; uniform mat4 uViewProj; uniform vec3 uEye; uniform vec3 uForward; uniform vec2 uPixel; uniform float uFrame; uniform float uOrtho;
vec3 worldAt(vec2 uv, float z){ vec4 w=uInvViewProj*vec4(vec3(uv,z)*2.0-1.0,1.0); return w.xyz/w.w; }
vec3 toScreen(vec3 w){ vec4 c=uViewProj*vec4(w,1.0); return c.xyz/c.w*0.5+0.5; }`;
const SHADOW = `
uniform sampler2DArrayShadow uShadow; uniform sampler2DArray uShadowRaw; uniform mat4 uShadowAt[3]; uniform vec4 uShadowSize[3]; uniform int uCascades; uniform float uSoft;
const vec2 DISC[12]=vec2[12](vec2(-0.326,-0.406),vec2(-0.840,-0.074),vec2(-0.696,0.457),vec2(-0.203,0.621),vec2(0.962,-0.195),vec2(0.473,-0.480),vec2(0.519,0.767),vec2(0.185,-0.893),vec2(0.507,0.064),vec2(0.896,0.412),vec2(-0.322,-0.933),vec2(-0.792,-0.598));
float shadowAt(vec3 w, vec3 n, float noise, int taps){
  int i=-1; vec3 q=vec3(0.0); for(int k=0;k<3;k++){ if(i>=0||k>=uCascades) continue; vec3 t=(uShadowAt[k]*vec4(w+n*uShadowSize[k].x*1.6,1.0)).xyz*0.5+0.5; if(all(greaterThan(t.xy,vec2(0.015)))&&all(lessThan(t.xy,vec2(0.985)))&&t.z<=1.0){ i=k; q=t; } }
  if(i<0) return 1.0; vec4 S=uShadowSize[i]; float a=noise*2.0*PI; mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a)); float bias=S.x*0.6/S.y, edge=S.z*2.2, reach=max(min(uSoft*14.0/S.x,18.0)*S.z,edge);
  if(taps<2) return texture(uShadow,vec4(q.xy,float(i),q.z-bias));
  float sum=0.0,cnt=0.0; for(int k=0;k<6;k++){ float z=textureLod(uShadowRaw,vec3(q.xy+R*DISC[k*2]*reach,float(i)),0.0).r; if(z<q.z-bias*2.0){ sum+=z; cnt+=1.0; } } if(cnt<0.5) return 1.0;
  float gap=(q.z-sum/cnt)*S.y, r=clamp(gap*uSoft/S.x,1.1,22.0)*S.z, lit=0.0; for(int k=0;k<12;k++) if(k<taps) lit+=texture(uShadow,vec4(q.xy+R*DISC[k]*r,float(i),q.z-bias)); return lit/float(taps); }`;
// Hollows: near ones from the depth picture (horizon search in two slices), large ones from a map of
// the roofs' heights, which says how much sky a street sees.
export const HOLLOW_FS = `${HEAD}${SCENE}
in vec2 vUv; out vec4 o; uniform sampler2D uHeights; uniform vec4 uHeightAt; uniform float uHeightTop; uniform float uIndoor; uniform float uScale; uniform int uSteps;
// The middle of the depth picture's own dot: this pass is half as large, and a depth read off its
// middle but placed elsewhere would tilt flat ground.
vec2 mid(vec2 a){ return (floor(a/uPixel)+0.5)*uPixel; }
float arc(float h, float g, float sg){ return 0.25*(-cos(2.0*h-g)+cos(g)+2.0*h*sg); }
void main(){
  vec2 here=mid(vUv); float z=textureLod(uDepth,here,0.0).r; if(z>=1.0){ o=vec4(1.0); return; } vec3 p=worldAt(here,z), N=normalize(textureLod(uNormal,here,0.0).xyz), V=uOrtho>0.5?-uForward:normalize(uEye-p); float dist=max(0.3,dot(p-uEye,uForward)); if(uOrtho>0.5) dist=uOrtho;
  float n1=ign(gl_FragCoord.xy,uFrame), n2=fract(n1*7.13+uFrame*0.618); float R=uIndoor>0.5?1.1:1.8; float px=clamp(R*uScale/dist,0.004,0.24); float vis=0.0;
  for(int s=0;s<2;s++){ float a=(float(s)+n1)*PI*0.5; vec2 dir=vec2(cos(a),sin(a)); vec2 st=dir*px*vec2(uPixel.x/uPixel.y,1.0);
    vec3 q=worldAt(here+dir*uPixel*3.0,z)-p; vec3 D=normalize(q-V*dot(q,V)); vec3 ax=normalize(cross(D,V)); vec3 pn=N-ax*dot(N,ax); float pl=length(pn); if(pl<1e-4) continue; pn/=pl; float g=sign(dot(D,pn))*acos(clamp(dot(pn,V),-1.0,1.0)); float h1=-1.0,h2=-1.0;
    for(int i=0;i<uSteps;i++){ float t=(float(i)+n2)/float(uSteps); t=t*t+0.012; vec2 away=st*t; away*=max(1.0,(float(i)+1.5)/max(length(away/uPixel),1e-3)); vec2 a1=mid(here+away), a2=mid(here-away); float z1=textureLod(uDepth,a1,0.0).r, z2=textureLod(uDepth,a2,0.0).r; vec3 d1=worldAt(a1,z1)-p, d2=worldAt(a2,z2)-p; float l1=length(d1), l2=length(d2);
      h1=max(h1,mix(-1.0,dot(d1,V)/l1,sat(1.0-(l1/R)*(l1/R)))); h2=max(h2,mix(-1.0,dot(d2,V)/l2,sat(1.0-(l2/R)*(l2/R)))); }
    float a1=acos(clamp(h1,-1.0,1.0)), a2=-acos(clamp(h2,-1.0,1.0)); a1=g+min(a1-g,PI*0.5); a2=g+max(a2-g,-PI*0.5); vis+=pl*(arc(a1,g,sin(g))+arc(a2,g,sin(g)))*0.5; }
  float near=sat(vis);
  float sky=1.0; if(uIndoor<0.5){ float s=0.0,w=0.0; for(int i=0;i<6;i++){ float a=(float(i)+n1)*PI/3.0; vec2 d=vec2(cos(a),sin(a)); float slope=0.0; for(int k=0;k<4;k++){ float t=(2.0+float(k*k)*5.5)*(0.7+0.6*n2); vec2 uv=(p.xz+N.xz*0.6+d*t-uHeightAt.xy)*uHeightAt.zw; float h=(1.0-textureLod(uHeights,uv,0.0).r)*uHeightTop; if(any(lessThan(uv,vec2(0.0)))||any(greaterThan(uv,vec2(1.0)))) h=0.0; slope=max(slope,(h-p.y-0.4)/t); }
      float k=slope/sqrt(1.0+slope*slope); float face=max(0.12,dot(N,normalize(vec3(d.x,0.9,d.y)))); s+=(1.0-k)*face; w+=face; } sky=sat(s/w); }
  o=vec4(near,sky,sat(dist/400.0),1.0); }`;
export const SMOOTH_FS = `${HEAD}
in vec2 vUv; out vec4 o; uniform sampler2D uFrom; uniform vec2 uStep; uniform float uKeep;
void main(){ vec4 c=texture(uFrom,vUv); vec4 s=c; float w=1.0; for(int i=-3;i<=3;i++){ if(i==0) continue; vec4 v=texture(uFrom,vUv+uStep*float(i)); float k=exp(-float(i*i)*0.16-abs(v.z-c.z)*uKeep); s+=v*k; w+=k; } o=vec4(s.xy/w,c.z,1.0); }`;
// Haze between the eye and what it sees, lit by the sun where the sun gets to it (so a gap between
// two towers is a shaft of light), by the sky, and at night by the lamps near the eye.
export const HAZE_FS = `${HEAD}${SCENE}${SHADOW}
in vec2 vUv; out vec4 o; uniform vec3 uLightDir; uniform vec3 uLight; uniform vec3 uSkyLight; uniform vec2 uHazeAmount; uniform sampler3D uNoise; uniform float uTime; uniform int uSteps; uniform float uIndoor;
uniform sampler2D uLamps; uniform int uNearLamps;
void main(){
  float z=texture(uDepth,vUv).r; vec3 far=worldAt(vUv,z), start=uOrtho>0.5?worldAt(vUv,0.0):uEye; vec3 d=far-start; float L=length(d); d/=L; float reach=uOrtho>0.5?0.0:min(L,uIndoor>0.5?40.0:230.0); if(reach<=0.0){ o=vec4(0.0,0.0,0.0,1.0); return; }
  float mu=dot(d,uLightDir), g=0.72, ph=(1.0-g*g)/(4.0*PI*pow(1.0+g*g-2.0*g*mu,1.5))*0.75+0.25/(4.0*PI); float n=ign(gl_FragCoord.xy,uFrame); vec3 sum=vec3(0.0); float T=1.0, last=0.0;
  for(int i=0;i<uSteps;i++){ float t1=reach*pow(float(i+1)/float(uSteps),1.7), t=mix(last,t1,n), dt=t1-last; last=t1; vec3 p=start+d*t; float k=uHazeAmount.x*exp(-max(p.y,0.0)*uHazeAmount.y)*(0.65+0.7*textureLod(uNoise,p*0.021+vec3(uTime*0.012,0.0,uTime*0.007),0.0).r);
    float s=shadowAt(p,vec3(0.0),0.0,1); vec3 L1=uLight*ph*s+uSkyLight; for(int j=0;j<uNearLamps;j++){ vec4 a=texelFetch(uLamps,ivec2(j*3,0),0), b=texelFetch(uLamps,ivec2(j*3+1,0),0), c=texelFetch(uLamps,ivec2(j*3+2,0),0); vec3 q=a.xyz-p; float r2=dot(q,q); float fall=sat(1.0-r2/(a.w*a.w)); float cone=c.w>0.5?smoothstep(-0.1,0.7,dot(-q,c.xyz)*-1.0/max(sqrt(r2),0.01)*-1.0):1.0; L1+=b.rgb*fall*fall*cone/(1.0+r2)*0.10; }
    float a=1.0-exp(-k*dt); sum+=T*a*L1; T*=1.0-a; }
  o=vec4(sum,T); }`;

// The light on every pixel.
export const LIGHT_FS = `${HEAD}${SCENE}${SHADOW}${SKY}
in vec2 vUv; out vec4 o; uniform sampler2D uColor; uniform sampler2D uGlow; uniform sampler2D uHollow; uniform sampler2D uHazeMap; uniform sampler2D uPano; uniform sampler2D uIrr; uniform sampler2D uLast; uniform mat4 uLastViewProj; uniform float uHasLast;
uniform vec3 uLightDir; uniform vec3 uLight; uniform float uIndoor; uniform vec3 uRoom; uniform vec3 uRoomLight; uniform vec3 uRoomWall; uniform float uTime; uniform float uPanoMax; uniform int uTaps; uniform int uMirror; uniform float uFogFar; uniform vec3 uGroundGlow; uniform float uContact;
uniform sampler2D uLamps; uniform usampler2D uTiles; uniform ivec2 uTileGrid;
float D(float nh, float a){ float a2=a*a, d=nh*nh*(a2-1.0)+1.0; return a2/(PI*d*d+1e-7); }
float G(float nv, float nl, float a){ float k=a*0.5; return 0.25/((nv*(1.0-k)+k)*(nl*(1.0-k)+k)+1e-5); }
vec3 F(vec3 f0, float vh){ float k=pow(1.0-vh,5.0); return f0+(1.0-f0)*k; }
// A cheap fit of how much of a glossy surface's surroundings it sends to the eye.
vec2 split(float nv, float r){ vec4 c0=vec4(-1.0,-0.0275,-0.572,0.022), c1=vec4(1.0,0.0425,1.04,-0.04), q=r*c0+c1; float a=min(q.x*q.x,exp2(-9.28*nv))*q.x+q.y; return vec2(-1.04,1.04)*a+q.zw; }
vec3 roomProbe(vec3 p, vec3 r, float rough){ vec3 inv=1.0/(r+vec3(1e-5)); vec3 a=(vec3(0.0)-p)*inv, b=(uRoom-p)*inv, m=max(a,b); float t=min(m.x,min(m.y,m.z)); vec3 h=p+r*t; vec3 c=uRoomWall*0.5; if(h.y>uRoom.y-0.05){ vec2 q=abs(fract((h.xz-2.5)/4.0+0.5)-0.5)*4.0; float s=0.06+rough*1.4; c=uRoomWall*0.6+uRoomLight*5.0*(1.0-smoothstep(0.8-s*0.5,0.8+s,q.x))*(1.0-smoothstep(0.25-s*0.2,0.25+s,q.y))/(1.0+rough*5.0); } else if(h.y<0.05) c=uRoomWall*0.28; return c; }
void main(){
  float z=texture(uDepth,vUv).r; vec3 dir=normalize(worldAt(vUv,0.999999)-(uOrtho>0.5?worldAt(vUv,0.0):uEye)); float n=ign(gl_FragCoord.xy,uFrame); vec4 haze=texture(uHazeMap,vUv);
  if(z>=1.0){ vec3 c=uIndoor>0.5?vec3(0.0):(uOrtho>0.5?uHaze:skyAt(dir,n,16,1.0)); o=vec4(c*mix(haze.a,1.0,0.45)+haze.rgb,1.0); return; }
  vec3 p=worldAt(vUv,z); vec4 A=texture(uColor,vUv), B=texture(uNormal,vUv), E=texture(uGlow,vUv); vec3 col=A.rgb*A.rgb, N=normalize(B.xyz), V=uOrtho>0.5?-uForward:normalize(uEye-p); float rough=B.w, cls=mod(E.w,8.0); float nv=max(dot(N,V),0.02);
  bool metal=cls>0.5&&cls<1.5, leaf=cls>1.5&&cls<2.5, skin=cls>2.5&&cls<3.5, paint=cls>3.5&&cls<4.5, glass=cls>4.5&&cls<5.5, pool=cls>5.5; vec4 H=texture(uHollow,vUv); float hollow=min(A.a,H.x); hollow=min(hollow,1.0);
  vec3 f0=metal?max(col,vec3(0.03)):vec3(glass?0.06:pool?0.025:0.04), diff=metal?vec3(0.0):col; float a=max(rough*rough,0.002);
  // the sun or the moon, out of doors; the ceiling's light, indoors
  float nl=dot(N,uLightDir); float s=0.0; if(nl>0.0||leaf||skin) s=shadowAt(p,N,n,uTaps);
  if(s>0.02 && nl>0.0 && uContact>0.0){ float len=uContact, t=len*(0.15+0.3*n)*0.3; for(int i=0;i<7;i++){ vec3 q=toScreen(p+N*0.012+uLightDir*t); float zq=textureLod(uDepth,q.xy,0.0).r; if(zq<q.z-1e-6){ float gap=dot(worldAt(q.xy,zq)-p,uForward)-dot(uLightDir*t,uForward); if(gap>-0.35&&gap<-0.006*(1.0+dot(p-uEye,uForward)*0.05)){ s*=0.25; break; } } t+=len*0.14; } }
  vec3 hv=normalize(V+uLightDir); float nh=sat(dot(N,hv)), vh=sat(dot(V,hv)), ld=sat(nl); vec3 c=vec3(0.0);
  vec3 fr=F(f0,vh); float sa=max(a,0.0025); c+=uLight*s*ld*(diff/PI*(1.0-fr)+fr*min(D(nh,sa)*G(nv,max(ld,0.02),sa),uIndoor>0.5?6.0:240.0));
  if(leaf) c+=uLight*s*diff/PI*(0.34*sat(-nl*0.7+0.3)+0.42*pow(sat(dot(-V,uLightDir)),4.0))*vec3(1.15,1.12,0.50); if(skin) c+=uLight*s*diff/PI*sat((nl+0.35)/1.35-ld)*vec3(1.0,0.38,0.24);
  if(paint){ float k=0.04+0.96*pow(1.0-vh,5.0); c+=uLight*s*ld*k*min(D(nh,0.004)*G(nv,max(ld,0.02),0.004),260.0); }
  // light from all round: the sky a street can see, and what the ground and the walls send back
  float open=H.y; vec3 bounce=vec3(1.0)+diff*1.4; vec3 occl=mix(vec3(hollow),pow(vec3(hollow),1.0/bounce),0.8); vec3 amb;
  if(uIndoor>0.5){ float up=N.y*0.5+0.5; amb=uRoomLight*mix(uRoomWall*0.42,uRoomWall*0.62+0.12,up); }
  else { vec3 sky=textureLod(uIrr,toPano(N),0.0).rgb; vec3 back=uGroundGlow*(0.55-0.45*N.y); amb=sky*open+back*(1.0-open*0.55); }
  c+=diff*amb*occl*(leaf?1.25:1.0);
  // lamps, signs and headlights that reach this part of the picture
  ivec2 tile=ivec2(vUv*vec2(uTileGrid)); int count=int(texelFetch(uTiles,ivec2(tile.x*32,tile.y),0).r); vec3 lamps=vec3(0.0);
  for(int i=0;i<count;i++){ int j=int(texelFetch(uTiles,ivec2(tile.x*32+1+i,tile.y),0).r); vec4 a0=texelFetch(uLamps,ivec2(j*3,0),0), a1=texelFetch(uLamps,ivec2(j*3+1,0),0), a2=texelFetch(uLamps,ivec2(j*3+2,0),0); vec3 q=a0.xyz-p; float r2=dot(q,q), fall=sat(1.0-(r2/(a0.w*a0.w))*(r2/(a0.w*a0.w))); if(fall<=0.0) continue; vec3 l=q/sqrt(r2);
    float nl1=dot(N,l); float wrap=leaf?sat(nl1*0.6+0.4):sat(nl1); if(wrap<=0.0) continue; float cone=1.0; if(a2.w>0.5) cone=smoothstep(a2.w-1.0,a2.w-0.55,dot(-l,a2.xyz)); vec3 h1=normalize(V+l); float nh1=sat(dot(N,h1)), vh1=sat(dot(V,h1)); float ra=clamp(a+a1.w/(2.0*sqrt(r2)),0.0,1.0), norm=(a/ra)*(a/ra); vec3 f1=F(f0,vh1);
    lamps+=a1.rgb*fall*fall*cone/(r2+0.25)*(wrap*diff/PI*(1.0-f1)+sat(nl1)*f1*min(D(nh1,max(a,0.004))*norm*G(nv,max(sat(nl1),0.02),a),40.0)); }
  c+=lamps*mix(1.0,hollow,0.6);
  // what glossy surfaces mirror: the picture itself where the ray meets it, else the sky or the room
  vec3 R=reflect(-V,N); vec2 sp=split(nv,rough); vec3 see=f0*sp.x+sp.y; float so=sat(pow(nv+hollow,exp2(-16.0*rough-1.0))-1.0+hollow); vec3 env;
  if(uIndoor>0.5) env=roomProbe(p,R,rough); else { env=textureLod(uPano,toPano(R),min(rough*1.15,1.0)*uPanoMax).rgb; float hor=mix(open,1.0,sat(R.y*1.6+0.15)); env=mix(uGroundGlow*0.8,env,hor); }
  float gloss=1.0-smoothstep(0.22,0.52,rough);
  if(uMirror>0 && gloss>0.01 && uHasLast>0.5 && uOrtho<0.5){ vec3 rj=normalize(R+(vec3(n,fract(n*13.7),fract(n*31.3))-0.5)*rough*rough*1.2); float t=0.12+0.03*dot(p-uEye,uForward), hitT=-1.0, prev=0.0; vec3 q; for(int i=0;i<uMirror;i++){ vec3 w=p+N*0.02+rj*t; q=toScreen(w); if(q.x<0.0||q.x>1.0||q.y<0.0||q.y>1.0||q.z>1.0) break; float zq=textureLod(uDepth,q.xy,0.0).r; if(zq<q.z){ float gap=dot(w-worldAt(q.xy,zq),uForward); if(gap<0.6+t*0.35){ hitT=t; break; } } prev=t; t*=1.0+0.22*(0.75+0.5*n)*36.0/float(uMirror); }
    if(hitT>0.0){ float lo=prev, hi=hitT; for(int i=0;i<5;i++){ float m=(lo+hi)*0.5; q=toScreen(p+N*0.02+rj*m); if(textureLod(uDepth,q.xy,0.0).r<q.z) hi=m; else lo=m; } vec3 w=worldAt(q.xy,textureLod(uDepth,q.xy,0.0).r); vec4 lc=uLastViewProj*vec4(w,1.0); vec2 lu=lc.xy/lc.w*0.5+0.5; vec2 ed=smoothstep(vec2(0.0),vec2(0.08),lu)*smoothstep(vec2(0.0),vec2(0.08),1.0-lu); float k=ed.x*ed.y*gloss*sat(1.0-hitT/90.0); if(textureLod(uDepth,q.xy,0.0).r<1.0) env=mix(env,min(textureLod(uLast,lu,0.0).rgb,vec3(40.0)),k); } }
  c+=env*see*so; if(paint) c+=(uIndoor>0.5?env:textureLod(uPano,toPano(R),0.6).rgb*mix(open,1.0,sat(R.y*1.6+0.15)))*(0.04+0.96*pow(1.0-nv,5.0))*so*0.85;
  c+=E.rgb*(glass?1.0-(0.04+0.96*pow(1.0-nv,5.0)):1.0);
  // distance: the air's own colour, then the haze with its shafts
  float dist=uOrtho>0.5?0.0:length(p-uEye); if(uIndoor<0.5&&uOrtho<0.5){ float f=1.0-exp(-pow(dist/uFogFar,2.2)); vec3 air=mix(bareSky(normalize(vec3(dir.x,max(dir.y,0.02),dir.z))),uHaze,max(uMistSky,0.25)); c=mix(c,air,f); }
  o=vec4(c*haze.a+haze.rgb,1.0); if(any(isnan(o))||any(isinf(o))) o=vec4(0.0,0.0,0.0,1.0);
}`;
// Rain and snow: thin lit streaks laid over the lit picture.
export const DROPS_VS = `#version 300 es
precision highp float; layout(location=0) in vec3 aPos; layout(location=1) in vec3 iPos; layout(location=2) in vec3 iScale; layout(location=3) in vec4 iColor; uniform mat4 uViewProj; uniform vec3 uEye; out float vFade; out vec3 vC; out float vH;
void main(){ vec3 w=aPos*iScale+iPos; vC=iColor.rgb; vH=aPos.y; vFade=smoothstep(0.8,3.2,length(w-uEye))*(1.0-smoothstep(14.0,26.0,length(w-uEye))); gl_Position=uViewProj*vec4(w,1.0); }`;
export const DROPS_FS = `#version 300 es
precision highp float; in float vFade; in vec3 vC; in float vH; uniform vec3 uTint; uniform float uSolid; out vec4 o; void main(){ float a=vFade*mix(0.16*smoothstep(0.0,0.3,vH)*smoothstep(1.0,0.5,vH),0.85,uSolid); o=vec4(vC*uTint*a,a); }`;
// Every frame is drawn a fraction of a pixel aside from the last; this keeps their average, thrown
// away wherever the picture changed.
// What goes about by itself (people, cars) keeps little of its past, so it leaves no trail.
export const SETTLE_FS = `${HEAD}
in vec2 vUv; out vec4 o; uniform sampler2D uNow; uniform sampler2D uPast; uniform sampler2D uDepth; uniform sampler2D uGlow; uniform mat4 uInvViewProj; uniform mat4 uLastViewProj; uniform vec2 uPixel; uniform float uHasLast; uniform vec2 uJitterUv; uniform float uBlend;
vec3 soft(vec3 c){ return c/(1.0+lum(c)); } vec3 hard(vec3 c){ return c/max(1.0-lum(c),1e-3); }
vec3 ycc(vec3 c){ return vec3(0.25*c.r+0.5*c.g+0.25*c.b,0.5*c.r-0.5*c.b,-0.25*c.r+0.5*c.g-0.25*c.b); } vec3 rgb(vec3 c){ return vec3(c.x+c.y-c.z,c.x+c.z,c.x-c.y-c.z); }
vec3 past(vec2 uv){ vec2 s=1.0/uPixel, p=uv*s, c=floor(p-0.5)+0.5, f=p-c; vec2 w0=f*(-0.5+f*(1.0-0.5*f)), w1=1.0+f*f*(-2.5+1.5*f), w2=f*(0.5+f*(2.0-1.5*f)), w3=f*f*(-0.5+0.5*f), w12=w1+w2; vec2 a=(c-1.0)*uPixel, b=(c+2.0)*uPixel, m=(c+w2/w12)*uPixel;
  vec3 r=texture(uPast,vec2(m.x,a.y)).rgb*w12.x*w0.y+texture(uPast,vec2(a.x,m.y)).rgb*w0.x*w12.y+texture(uPast,m).rgb*w12.x*w12.y+texture(uPast,vec2(b.x,m.y)).rgb*w3.x*w12.y+texture(uPast,vec2(m.x,b.y)).rgb*w12.x*w3.y; float w=w12.x*w0.y+w0.x*w12.y+w12.x*w12.y+w3.x*w12.y+w12.x*w3.y; return max(r/w,vec3(0.0)); }
void main(){
  vec3 m1=vec3(0.0),m2=vec3(0.0), now=vec3(0.0); float goes=0.0; float zn=1.0; vec2 zo=vec2(0.0), ww=vec2(0.0);
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 off=vec2(x,y); vec3 c=ycc(soft(texture(uNow,vUv+off*uPixel).rgb)); m1+=c; m2+=c*c; float k=exp(-2.3*dot(off-uJitterUv,off-uJitterUv)); now+=c*k; ww.x+=k; float z=texture(uDepth,vUv+off*uPixel).r; if(z<zn){ zn=z; zo=off; } goes=max(goes,step(7.5,texture(uGlow,vUv+off*uPixel).a)); }
  now/=ww.x; m1/=9.0; vec3 sd=sqrt(max(m2/9.0-m1*m1,vec3(0.0))); vec4 w=uInvViewProj*vec4(vec3(vUv+zo*uPixel,zn)*2.0-1.0,1.0); vec4 l=uLastViewProj*vec4(w.xyz/w.w,1.0); vec2 uv=l.xy/l.w*0.5+0.5-(zo-uJitterUv)*uPixel;
  if(uHasLast<0.5||any(lessThan(uv,vec2(0.0)))||any(greaterThan(uv,vec2(1.0)))){ o=vec4(hard(rgb(now)),1.0); return; }
  vec3 old=ycc(soft(past(uv))), lo=m1-sd*1.35, hi=m1+sd*1.35, c=0.5*(lo+hi), e=0.5*(hi-lo)+1e-4, v=old-c, u=abs(v/e); float k=max(u.x,max(u.y,u.z)); if(k>1.0) old=c+v/k;
  float move=length((uv-vUv)/uPixel); float blend=mix(uBlend,max(uBlend,0.14),sat(move*0.5)); blend=max(blend,goes*0.4); o=vec4(max(hard(rgb(mix(old,now,blend))),vec3(0.0)),1.0); if(any(isnan(o))) o=vec4(hard(rgb(now)),1.0); }`;
export const DOWN_FS = `${HEAD}
in vec2 vUv; out vec4 o; uniform sampler2D uFrom; uniform vec2 uPixel; uniform float uFirst;
vec3 t(vec2 k){ return min(texture(uFrom,vUv+k*uPixel).rgb,vec3(120.0)); }
void main(){ vec3 e=t(vec2(0.0)), a=t(vec2(-2,2)),b=t(vec2(0,2)),c=t(vec2(2,2)),d=t(vec2(-2,0)),f=t(vec2(2,0)),g=t(vec2(-2,-2)),h=t(vec2(0,-2)),i=t(vec2(2,-2)),j=t(vec2(-1,1)),k=t(vec2(1,1)),l=t(vec2(-1,-1)),m=t(vec2(1,-1));
  if(uFirst>0.5){ vec3 q[5]=vec3[5]((a+b+d+e)*0.25,(b+c+e+f)*0.25,(d+e+g+h)*0.25,(e+f+h+i)*0.25,(j+k+l+m)*0.25); vec3 s=vec3(0.0); float w=0.0; for(int n=0;n<5;n++){ float y=(n==4?0.5:0.125)/(1.0+lum(q[n])); s+=q[n]*y; w+=y; } o=vec4(s/w,1.0); }
  else o=vec4(e*0.125+(a+c+g+i)*0.03125+(b+d+f+h)*0.0625+(j+k+l+m)*0.125,1.0); }`;
export const UP_FS = `${HEAD}
in vec2 vUv; out vec4 o; uniform sampler2D uFrom; uniform vec2 uPixel; uniform float uGain;
void main(){ vec3 s=texture(uFrom,vUv).rgb*4.0; s+=(texture(uFrom,vUv+vec2(-1,0)*uPixel).rgb+texture(uFrom,vUv+vec2(1,0)*uPixel).rgb+texture(uFrom,vUv+vec2(0,-1)*uPixel).rgb+texture(uFrom,vUv+vec2(0,1)*uPixel).rgb)*2.0; s+=texture(uFrom,vUv+vec2(-1,-1)*uPixel).rgb+texture(uFrom,vUv+vec2(1,-1)*uPixel).rgb+texture(uFrom,vUv+vec2(-1,1)*uPixel).rgb+texture(uFrom,vUv+vec2(1,1)*uPixel).rgb; o=vec4(s/16.0*uGain,1.0); }`;
// How bright the picture is as a whole, followed the way an eye follows it: over about a second.
export const METER_FS = `${HEAD}
in vec2 vUv; out vec4 o; uniform sampler2D uFrom; uniform sampler2D uPast; uniform float uRate; uniform vec2 uRange;
void main(){ float s=0.0,w=0.0; for(int y=0;y<6;y++)for(int x=0;x<10;x++){ vec2 q=(vec2(x,y)+0.5)/vec2(10.0,6.0); float k=1.0-0.6*length(q-vec2(0.5,0.45)); s+=k*log(max(lum(texture(uFrom,q).rgb),1e-4)); w+=k; } float l=exp(s/w); float want=clamp(0.165/pow(l,0.86),uRange.x,uRange.y); float past=texelFetch(uPast,ivec2(0),0).r; o=vec4(past>0.0?mix(past,want,uRate):want,l,0.0,1.0); }`;
// Film: exposure, glow, a filmic curve, the look's grade, a little grain, and the picture scaled up
// to the window with its edges kept.
export const FILM_FS = `${HEAD}
in vec2 vUv; out vec4 o; uniform sampler2D uFrom; uniform sampler2D uBloom; uniform sampler2D uMeter; uniform vec2 uPixel; uniform float uFrame; uniform vec3 uGrade; uniform float uSharp; uniform float uNight; uniform float uAspect; uniform float uStill;
vec3 curve(vec3 x){ return sat3((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14)); }
void main(){ vec2 q=vUv-0.5; vec3 c=texture(uFrom,vUv).rgb; vec3 a=texture(uFrom,vUv+vec2(uPixel.x,0.0)).rgb,b=texture(uFrom,vUv-vec2(uPixel.x,0.0)).rgb,d=texture(uFrom,vUv+vec2(0.0,uPixel.y)).rgb,e=texture(uFrom,vUv-vec2(0.0,uPixel.y)).rgb;
  float lc=lum(c)/(1.0+lum(c)), lo=min(lc,min(min(lum(a)/(1.0+lum(a)),lum(b)/(1.0+lum(b))),min(lum(d)/(1.0+lum(d)),lum(e)/(1.0+lum(e))))), hi=max(lc,max(max(lum(a)/(1.0+lum(a)),lum(b)/(1.0+lum(b))),max(lum(d)/(1.0+lum(d)),lum(e)/(1.0+lum(e))))); float w=-uSharp*sqrt(sat(min(lo,1.0-hi)/max(hi,1e-3)))*0.2; c=max((c+(a+b+d+e)*w)/(1.0+4.0*w),vec3(0.0));
  float ex=texelFetch(uMeter,ivec2(0),0).r; c=mix(c,texture(uBloom,vUv).rgb,mix(0.045,0.085,uNight)); c*=ex; float v=dot(q*vec2(1.0,0.82),q*vec2(1.0,0.82)); c*=1.0-0.62*v; c*=uGrade;
  float l=lum(c); c=mix(vec3(l),c,1.10); c=mix(c,vec3(l),sat((l-3.0)*0.08)); c=curve(c*0.72); vec3 tone=mix(vec3(0.965,0.99,1.06),vec3(1.03,1.0,0.955),smoothstep(0.08,0.75,lum(c))); c*=mix(vec3(1.0),tone,0.6);
  c=pow(sat3(c),vec3(1.0/2.2)); float g=h21(ivec2(gl_FragCoord.xy)+ivec2(int(uFrame*uStill)*37,int(uFrame*uStill)*17))-0.5; c+=g*mix(0.020,0.010,lum(c)); o=vec4(c,1.0); }`;
