// How much detail the Cinematic look asks of a machine, decided from how long its frames take. It
// starts at a guess, goes down a step when frames are late for a second or so, and up a step only
// after a good while of frames that were early. A step that turned out too much is tried once more,
// and after that not again until the city is opened anew, so the picture does not swing between two
// steps. screen is the time between two frames of the screen itself, measured while the lighter look
// was drawn: on a screen that shows 30 a second, 30 a second is on time. When even the
// lowest step stays under 22 frames a second for four seconds, tooMuch says so: "Automatic" then goes
// back to a lighter look. Pure: times in, a
// step out (LEVELS in pipeline.mjs says what each step is).
export const LATE = 1 / 40, EARLY = 1 / 57, TOO_LATE = 1 / 22, TOO_LONG = 4;
export function createDetail({ steps = 4, start = 2, screen = 1 / 60 } = {}) {
  const beat = Math.min(1 / 23, screen > 0 ? screen : 1 / 60), tooLong = Math.max(LATE, beat * 1.3), soon = Math.max(EARLY, beat) * 1.12, crawl = Math.max(TOO_LATE, beat * 1.3);
  let level = start, top = steps - 1, late = 0, early = 0, warm = 0, last = start, stuck = 0;
  return {
    get level() { return level; },
    get top() { return top; },
    get tooMuch() { return stuck > TOO_LONG; },
    // dt is the seconds since the frame before. Returns the step to draw the next frame at.
    frame(dt) {
      if (!(dt > 0)) return level;
      if (warm < 0.6) { warm += Math.min(dt, 0.1); return level; } // the first frames of a step make its pictures and shaders
      if (dt > tooLong) { late += Math.min(dt, 0.5); early = 0; } else { late = Math.max(0, late - dt * 1.5); early = dt < soon ? early + dt : Math.max(0, early - dt * 2); }
      if (level === 0) stuck = dt > crawl ? stuck + Math.min(dt, 0.5) : Math.max(0, stuck - dt * 2);
      if (late > 1.1 && level > 0) { if (level > last) top = level - 1; last = level; level--; late = early = warm = 0; }
      else if (early > 5 && level < top) { last = level; level++; late = early = warm = 0; }
      return level;
    },
  };
}
// Whether a WebGL renderer's own name says it draws with the processor, or with the stand-in for a
// graphics card that a virtual machine has. Null when it says nothing.
export const drawsInSoftware = (name) => (typeof name !== 'string' || !name ? null : /swiftshader|llvmpipe|softpipe|software|basic render|warp|paravirtual|svga ?3d|virtualbox|parallels|virgl|virtio/i.test(name));
// Whether "Automatic" should try the Cinematic look here: on a graphics card that says its name and is
// not one of the small ones in boards and phones (a Raspberry Pi's V3D, say), which would only spend
// ten seconds finding out that it is too much. By name the look can be asked for on those too.
export const worthTrying = (name) => drawsInSoftware(name) === false && !/v3d|videocore|mali|powervr|vivante|tegra/i.test(name);
// The time between two frames of the screen, from the last few dozen frame times: the lower quarter
// of them, so that a few late ones do not count. Null without enough to go by.
export const beatOf = (times) => (times.length < 12 ? null : [...times].sort((a, b) => a - b)[Math.floor(times.length / 4)]);
