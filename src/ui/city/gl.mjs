// The city's own WebGL2 renderer: instanced low-poly solids, flat shading, fog, procedural windows
// and a small off-screen target that is blown up to the window (the PS1/PS2 look). It exists
// because the app ships no third-party runtime code; see docs/city/CITY_DESIGN.md.
// One instance is 14 floats: position (base centre), scale, colour + yaw, and four parameters:
// kind, lit fraction, a per-building number, and what it is made of (read by the Cinematic look only).
// The Cinematic look (cine/pipeline.mjs) is a second way of drawing the same instances, kept here
// behind the same calls: fine(true) asks for it, and a frame whose preset is `fine` is drawn by it.
import { runsInView } from './cull.mjs';
import { UNIT_MESHES } from '../../core/city/meshes.mjs';
import { createCine } from './cine/pipeline.mjs';
import { drawsInSoftware } from './cine/detail.mjs';

export const STRIDE = 14;
export const MESH = Object.freeze({ box: 0, wedge: 1, cyl: 2, cone: 3 });
export const KIND = Object.freeze({ plain: 0, building: 1, road: 2, glow: 3, water: 4 });

const VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 iPos;
layout(location=2) in vec3 iScale;
layout(location=3) in vec4 iColor;
layout(location=4) in vec4 iParam;
layout(location=5) in vec3 aColor;
uniform mat4 uViewProj;
uniform vec2 uSnap;
out vec3 vWorld; out vec3 vLocal; out vec3 vColor; out vec4 vParam; out vec3 vScale;
void main(){
  float c=cos(iColor.a), s=sin(iColor.a);
  vec3 p=aPos*iScale;
  vec3 w=vec3(c*p.x+s*p.z, p.y, -s*p.x+c*p.z)+iPos;
  vWorld=w; vLocal=p; vColor=iColor.rgb*aColor; vParam=iParam; vScale=iScale;
  vec4 clip=uViewProj*vec4(w,1.0);
  if(uSnap.x>0.0 && clip.w>0.0){ vec2 g=clip.xy/clip.w; g=floor(g*uSnap+0.5)/uSnap; clip.xy=g*clip.w; }
  gl_Position=clip;
}`;

const FS = `#version 300 es
precision highp float;
in vec3 vWorld; in vec3 vLocal; in vec3 vColor; in vec4 vParam; in vec3 vScale;
uniform vec3 uCam; uniform vec3 uSun; uniform vec3 uSunColor; uniform vec3 uAmbient;
uniform vec3 uFog; uniform float uFogDensity; uniform float uNight; uniform float uTime;
uniform float uDither; uniform float uWindows; uniform float uWet;
out vec4 o;
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
void main(){
  vec3 n=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
  float kind=vParam.x;
  vec3 base=vColor, emit=vec3(0.0);
  if(kind>0.5 && kind<1.5){
    if(abs(n.y)<0.5 && uWindows>0.5){
      bool side=abs(n.x)>abs(n.z);
      float u=(side?vLocal.z:vLocal.x)+(side?vScale.z:vScale.x)*0.5;
      vec2 cell=vec2(floor(u/3.0), floor(vLocal.y/4.0));
      vec2 f=vec2(fract(u/3.0), fract(vLocal.y/4.0));
      float win=step(0.2,f.x)*step(f.x,0.8)*step(0.3,f.y)*step(f.y,0.78);
      float r=hash(cell+vec2(vParam.z*17.0, side?3.0:7.0));
      float lit=step(r, vParam.y);
      vec3 glass=mix(vec3(0.07,0.09,0.13), uFog, 0.25);
      vec3 lamp=mix(vec3(1.0,0.80,0.50), vec3(0.72,0.90,1.0), step(0.72,hash(cell*1.7+vParam.z)));
      base=mix(base, glass, win);
      emit=win*lit*lamp*(0.18+0.82*uNight);
    }
  } else if(kind>1.5 && kind<2.5){
    bool wide=vScale.x>vScale.z;
    float along=wide?vLocal.x:vLocal.z, across=wide?vLocal.z:vLocal.x;
    float dash=step(abs(across),0.14)*step(0.5,fract(along/6.0))*step(0.5,n.y);
    base=mix(base, vec3(0.74,0.70,0.56), dash);
    base=mix(base, base*0.55+uFog*0.35, uWet*step(0.5,n.y));
  } else if(kind>2.5 && kind<3.5){
    emit=base*(0.35+1.1*uNight);
  } else if(kind>3.5){
    base+=0.05*sin(vWorld.x*2.0+uTime*1.5)*sin(vWorld.z*2.3-uTime);
  }
  float diff=max(dot(n,uSun),0.0);
  vec3 col=base*(uAmbient+uSunColor*diff)+emit;
  float d=length(vWorld-uCam);
  float fog=1.0-exp(-pow(d*uFogDensity,2.0));
  col=mix(col,uFog,clamp(fog,0.0,1.0));
  if(uDither>0.5){
    ivec2 q=ivec2(gl_FragCoord.xy)&3;
    float b=float((q.x*5+q.y*11+((q.x^q.y)&1)*7)&15)/16.0;
    col=floor(col*31.0+b)/31.0;
  }
  o=vec4(col,1.0);
}`;

const SKY_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2), float(gl_VertexID&2)); vUv=p; gl_Position=vec4(p*2.0-1.0, 0.9999, 1.0); }`;
const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUv; uniform vec3 uHorizon; uniform vec3 uZenith; uniform float uPitch; out vec4 o;
void main(){ float t=clamp(vUv.y*1.4-0.2+uPitch,0.0,1.0); o=vec4(mix(uHorizon,uZenith,t),1.0); }`;

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error('City shader: ' + gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error('City shader link: ' + gl.getProgramInfoLog(p));
  return p;
}

// Returns null when the device has no WebGL2: the caller then shows the 2D city instead.
export function createRenderer(canvas) {
  const gl = canvas.getContext?.('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power', preserveDrawingBuffer: false });
  if (!gl) return null;
  const main = program(gl, VS, FS), sky = program(gl, SKY_VS, SKY_FS);
  const U = (p, names) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(p, n)]));
  const u = U(main, ['uViewProj', 'uSnap', 'uCam', 'uSun', 'uSunColor', 'uAmbient', 'uFog', 'uFogDensity', 'uNight', 'uTime', 'uDither', 'uWindows', 'uWet']);
  const us = U(sky, ['uHorizon', 'uZenith', 'uPitch']);
  // Four layers of instances per mesh: 0 is the loaded city (replaced when the camera crosses into
  // another block), 1 is the people (the walker, the agents, passers-by), 2 is traffic, 3 is rain
  // and snow. The last three are rebuilt every frame.
  const shapes = Object.keys(MESH).map((name) => new Float32Array(UNIT_MESHES[name])).map((data) => {
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return { vbo, verts: data.length / 3 };
  });
  const layers = [0, 1, 2, 3].map(() => shapes.map((shape) => {
    const vao = gl.createVertexArray(), ibo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, shape.vbo);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, ibo);
    const bytes = STRIDE * 4;
    [[1, 3, 0], [2, 3, 12], [3, 4, 24], [4, 4, 40]].forEach(([loc, size, off]) => {
      gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, bytes, off); gl.vertexAttribDivisor(loc, 1);
    });
    return { vao, ibo, verts: shape.verts, count: 0, capacity: 0 };
  }));
  gl.bindVertexArray(null);
  const skyVao = gl.createVertexArray();
  const models = new Map(); // imported models by id: { vao, vbo, cbo, ibo, verts, count }
  let lost = false, spans = null; // spans: where each loaded block lies in layer 0's buffers, or null when layer 0 is not the city
  const stats = { instances: 0, draws: 0, width: 0, height: 0, blocks: 0, blocksInView: 0 };
  let cine = null, noCine = null, fineOn = false, shown = null; // the Cinematic look's own renderer, made when it is first asked for
  const kept = new Map(); // imported models' corners, for a look that is made after they were read in
  const POINTERS = [[1, 3, 0], [2, 3, 12], [3, 4, 24], [4, 4, 40]], BYTES = STRIDE * 4;
  canvas.addEventListener?.('webglcontextlost', (e) => { e.preventDefault(); lost = true; });

  return {
    gl, stats,
    get lost() { return lost; },
    // Asks for the Cinematic look (on) or gives it up. True when it is on: from then on what is
    // uploaded is for that look. 'wait' while it is being made (ask again next frame), false on a
    // device that cannot draw it or fails to: both keep the look there was.
    fine(on) {
      if (!on) { if (fineOn) cine.rest(); fineOn = false; return false; }
      if (noCine !== null) return false;
      try {
        if (!cine) { cine = createCine(gl, { tile: drawsInSoftware(this.name) === false ? 1024 : 256 }); if (!cine) { noCine = 'This device cannot keep light in floating-point pictures.'; return false; } }
        if (!cine.ready()) return 'wait';
      } catch (e) { cine = null; noCine = e.message; fineOn = false; return false; }
      if (!fineOn) { for (const [id, m] of kept) cine.model(id, m.positions, m.colors); kept.clear(); cine.forget(); }
      fineOn = true; return true;
    },
    // The name of what draws: a graphics card, or a program that stands in for one.
    get name() { return shown ??= (() => { try { const e = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? ''); } catch { return ''; } })(); },
    get whyNotFine() { return noCine; },
    get took() { return cine?.took ?? null; }, // how long making the look took, part by part
    // The lamps of the loaded city or of the room, as light (cine/build.mjs). Only the Cinematic look has any.
    lamps(list) { cine?.lamps(list); },
    // An imported model: its own triangles and a colour for every corner, drawn where its instances
    // say. Instances have the same 14 floats as the four solids'. A model may be open or wound
    // either way, so both sides of its faces are drawn.
    model(id, positions, colors) {
      if (fineOn) cine.model(id, positions, colors); else kept.set(id, { positions, colors });
      const old = models.get(id);
      if (old) { gl.deleteVertexArray(old.vao); gl.deleteBuffer(old.vbo); gl.deleteBuffer(old.cbo); gl.deleteBuffer(old.ibo); }
      const vao = gl.createVertexArray(), vbo = gl.createBuffer(), cbo = gl.createBuffer(), ibo = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, cbo); gl.bufferData(gl.ARRAY_BUFFER, colors, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, ibo);
      [[1, 3, 0], [2, 3, 12], [3, 4, 24], [4, 4, 40]].forEach(([loc, size, off]) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, STRIDE * 4, off); gl.vertexAttribDivisor(loc, 1); });
      gl.bindVertexArray(null);
      models.set(id, { vao, vbo, cbo, ibo, verts: positions.length / 3, count: 0 });
    },
    hasModel: (id) => models.has(id),
    // Where a model stands: count * STRIDE floats, as for upload().
    stand(id, data, count) {
      const m = models.get(id);
      if (!m) return;
      if (fineOn) cine.stand(id, data, count);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.ibo); gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * STRIDE), gl.STATIC_DRAW);
      m.count = count;
    },
    // Replace the instances of one mesh in one layer. data holds count * STRIDE floats.
    upload(mesh, data, count, layer = 0) {
      if (fineOn) { cine.upload(mesh, data, count, layer); return; }
      const m = layers[layer][mesh];
      gl.bindBuffer(gl.ARRAY_BUFFER, m.ibo);
      if (layer === 0 || count > m.capacity) { gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * STRIDE), layer ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); m.capacity = count; }
      else if (count) gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, count * STRIDE));
      m.count = count;
    },
    // Layer 0 is the loaded city, block after block: `list` says where each block's instances lie
    // (world.around's spans), so a frame can leave out the blocks the camera cannot see. null when
    // layer 0 holds something else (a room, a platform), which is always drawn whole.
    spans(list) { spans = Array.isArray(list) && list.length ? list : null; if (fineOn) cine.spans(spans); },
    // frame: { viewProj, cam:[x,y,z], pitch, env, preset, time, cssWidth, cssHeight, dpr, cull }
    draw(frame) {
      if (lost) return false;
      const { env, preset } = frame;
      if (fineOn && preset.fine) {
        const k = Math.min(frame.dpr, preset.dpr ?? 1), most = preset.lines ?? 1440, s = Math.min(k, most / Math.max(1, frame.cssHeight)), w = Math.max(16, Math.round(frame.cssWidth * s)), h = Math.max(16, Math.round(frame.cssHeight * s));
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        // A fault in the look (a driver that gives up half way) ends the look, never the city.
        try { cine.draw(frame, w, h); } catch (e) { try { cine.rest(); } catch { /* its pictures go with the window */ } cine = null; noCine = e.message; fineOn = false; return false; }
        Object.assign(stats, cine.stats); return true;
      }
      const scale = preset.height ? preset.height / Math.max(1, frame.cssHeight) : Math.min(frame.dpr, preset.dpr ?? 1);
      const w = Math.max(16, Math.round(frame.cssWidth * scale)), h = Math.max(16, Math.round(frame.cssHeight * scale));
      // The picture is drawn at its own size straight into the canvas, and the page scales the
      // canvas up to the window (.city-canvas in style.css). A second pass at the window's size was
      // most of a frame where the processor does the drawing: scripts/bench-city.js measured it.
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      gl.clearColor(env.fog[0], env.fog[1], env.fog[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(sky); gl.bindVertexArray(skyVao);
      gl.uniform3fv(us.uHorizon, env.fog); gl.uniform3fv(us.uZenith, env.zenith); gl.uniform1f(us.uPitch, frame.pitch * 0.6);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      // Every solid is closed and wound outwards (meshes.mjs), so faces turned away are never drawn.
      gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
      gl.useProgram(main);
      gl.uniformMatrix4fv(u.uViewProj, false, frame.viewProj);
      gl.uniform2f(u.uSnap, preset.snap ? w / 2 : 0, preset.snap ? h / 2 : 0);
      gl.uniform3fv(u.uCam, frame.cam); gl.uniform3fv(u.uSun, env.sun); gl.uniform3fv(u.uSunColor, env.sunColor);
      gl.uniform3fv(u.uAmbient, env.ambient); gl.uniform3fv(u.uFog, env.fog);
      gl.uniform1f(u.uFogDensity, env.fogDensity * (preset.fog ?? 1) * (frame.fogScale ?? 1)); gl.uniform1f(u.uNight, env.night); gl.uniform1f(u.uTime, frame.time);
      gl.uniform1f(u.uDither, preset.dither ? 1 : 0); gl.uniform1f(u.uWindows, preset.windows === false ? 0 : 1); gl.uniform1f(u.uWet, env.wet ?? 0);
      stats.instances = 0; stats.draws = 0;
      // The four solids carry no colour of their own: their corners multiply the instance colour by one.
      gl.vertexAttrib3f(5, 1, 1, 1);
      // The city's blocks that are out of the camera's view are not drawn (cull.mjs): each mesh of
      // layer 0 is drawn as the runs of instances that belong to blocks in view. frame.cull === false
      // draws everything, for measuring what this buys (scripts/bench-city.js).
      const view = spans && frame.cull !== false ? runsInView(frame.viewProj, spans, layers[0].length) : null;
      stats.blocks = spans ? spans.length : 0; stats.blocksInView = view ? view.seen : stats.blocks;
      layers.forEach((layer, index) => layer.forEach((m, mesh) => {
        if (!m.count) return;
        gl.bindVertexArray(m.vao);
        if (index === 0) {
          // Layer 0's instance pointers are set for every draw, so a run can start anywhere in the buffer.
          gl.bindBuffer(gl.ARRAY_BUFFER, m.ibo);
          for (const [first, count] of view ? view.runs[mesh] : [[0, m.count]]) {
            for (const [loc, size, off] of POINTERS) gl.vertexAttribPointer(loc, size, gl.FLOAT, false, BYTES, first * BYTES + off);
            gl.drawArraysInstanced(gl.TRIANGLES, 0, m.verts, count);
            stats.instances += count; stats.draws++;
          }
          return;
        }
        gl.drawArraysInstanced(gl.TRIANGLES, 0, m.verts, m.count);
        stats.instances += m.count; stats.draws++;
      }));
      gl.disable(gl.CULL_FACE);
      for (const m of models.values()) {
        if (!m.count) continue;
        gl.bindVertexArray(m.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, m.verts, m.count);
        stats.instances += m.count; stats.draws++;
      }
      gl.bindVertexArray(null);
      stats.width = w; stats.height = h;
      return true;
    },
    dispose() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
