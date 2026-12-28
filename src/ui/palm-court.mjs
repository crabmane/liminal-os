import { currentSky } from './comfort.mjs';

// Palm Court, after closing. Metres, with Y up. Each bay passes behind the
// camera before it is recycled. All artwork is drawn locally at scene entry.
const BAY = 7, DEPTH = 10;
const shops = ['S O L A R I S', 'HOTEL   LUNA', 'G A L E R I E', 'C I N E M A', 'O R C H I D', 'A R C A D E'];

function gradient(g, ...colors) {
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}

function texture(doc, w, h, paint) {
  const image = doc.createElement('canvas');
  image.width = w;
  image.height = h;
  paint(image.getContext('2d'));
  return image;
}

// A palm has a curved, ringed trunk and individually split leaves. Bake
// the silhouettes once so even a software canvas only blits them per frame.
function palm(c) {
  c.fillStyle = '#101c26';
  c.beginPath();
  c.moveTo(225, 503);
  c.quadraticCurveTo(202, 322, 240, 180);
  c.lineTo(248, 180);
  c.quadraticCurveTo(220, 322, 254, 503);
  c.fill();
  for (let i = 0; i < 30; i++) {
    c.fillStyle = '#705147';
    c.fillRect(221 + 0.06 * (i - 18) ** 2, 200 + i * 10, 7, 2);
  }
  for (let i = 0; i < 19; i++) {
    const angle = i * 2.4, x = 215 * Math.cos(angle), y = 86 * Math.sin(angle) + 24;
    const lift = 80 + 72 * Math.cos(i * 7);
    c.fillStyle = ['#0d2228','#15393a','#255052','#102731','#152f34'][i % 5];
    for (let j = 0; j < 36; j++) {
      const t = j / 36, u = 242 + x * t, v = 176 + y * t - lift * 4 * t * (1 - t);
      const len = 5 + 46 * Math.sin(t * Math.PI) ** 0.6;
      c.beginPath();
      c.moveTo(u, v - 3);
      c.lineTo(u + x * .023, v + len * (.7 + .3 * Math.sin(j * 7)));
      c.lineTo(u + x / 34, v + (y - 4 * lift * (1 - 2 * t)) / 36 - 3);
      c.fill();
    }
  }
  c.fillStyle = gradient(c.createLinearGradient(164,0,316,0),'#7d5646','#ecad77','#664549','#201f2a','#825749');
  c.beginPath();
  c.moveTo(163,465); c.lineTo(317,465); c.lineTo(293,555); c.lineTo(187,555); c.fill();
  c.fillStyle = '#e5b47f';
  c.fillRect(160,460,160,7);
  c.fillStyle = '#201a27';
  c.fillRect(183,550,114,10);
}

function column(c) {
  const stone = gradient(c.createLinearGradient(17,0,103,0),'#59414b','#cf8c75','#edb68a','#93625c','#513746','#292436');
  const brass = gradient(c.createLinearGradient(0,0,120,0),'#553538','#ffc374','#876241','#271d2b');
  c.fillStyle = stone;
  c.fillRect(17,0,86,800);
  for (let x = 23; x < 103; x += 8) {
    c.fillStyle = '#35182540'; c.fillRect(x,0,3,800);
  }
  for (const y of [0,714]) {
    c.fillStyle = '#352532'; c.fillRect(9,y,102,86);
    c.fillStyle = brass;
    for (const dy of [0,12,67,78]) c.fillRect(4,y+dy,112,7);
  }
  c.fillStyle = brass; c.fillRect(34,374,52,150);
  c.shadowBlur = 26; c.shadowColor = '#ffae55';
  c.fillStyle = '#fff3bf'; c.fillRect(42,384,36,130);
}

function lantern(c) {
  c.fillStyle = '#1e2430'; c.fillRect(158,0,4,268);
  c.fillStyle = '#9c6546'; c.fillRect(124,265,72,113);
  c.fillStyle = '#ffbd74'; c.fillRect(105,276,110,88);
  c.shadowColor = '#ffad59'; c.shadowBlur = 35;
  c.fillStyle = '#fff9d8';
  for (let x = 101; x < 220; x += 20) c.fillRect(x,280,17,79);
  c.fillRect(132,365,56,7);
}

export function createCourt(canvas) {
  const doc = canvas.ownerDocument, c = canvas.getContext('2d', { alpha: false });
  const tree = texture(doc,480,560,palm), pier = texture(doc,120,800,column);
  const lamp = texture(doc,320,480,lantern);
  const halo = texture(doc,128,128,g => {
    g.fillStyle = gradient(g.createRadialGradient(64,64,0,64,64,64),'#fff5c5bd','#ffaa585e','#ff965217','#ff986000');
    g.fillRect(0,0,128,128);
  });
  let w, h, f, horizon, sky, stone, shade;
  function resize() {
    const scale = Math.min(1, 1440 / canvas.clientWidth, 900 / canvas.clientHeight);
    w = canvas.width = Math.max(1, Math.round(canvas.clientWidth * scale));
    h = canvas.height = Math.max(1, Math.round(canvas.clientHeight * scale));
    horizon = h * .501;
    f = Math.max(h * .92, w * .54);
    sky = gradient(c.createLinearGradient(0,0,0,horizon),'#0b1e32','#225369','#738894','#efad85');
    stone = gradient(c.createLinearGradient(0,horizon,0,h),'#d59a7d','#533e50','#15182a');
    shade = gradient(c.createRadialGradient(w/2,h/2,h*.17,w/2,h/2,Math.hypot(w,h)*.52),
      '#10132200','#0c112000','#080e1b18','#060916af');
  }
  function poly(color, ...xy) {
    c.fillStyle = color;
    c.beginPath(); c.moveTo(xy[0], xy[1]);
    for (let i = 2; i < xy.length; i+=2) c.lineTo(xy[i],xy[i+1]);
    c.closePath(); c.fill();
  }

  // One continuous tracking shot and its mirrored view beneath the terrazzo.
  function frame(seconds) {
    const travel = seconds * 1.12 + 2;
    const step = Math.floor(travel / BAY), offset = travel % BAY;
    const eye = 1.65 + .13 * Math.sin(seconds * .14);
    const sway = .84 * Math.sin(seconds * .19);
    const center = w * .5 + f * .052 * Math.sin(seconds * .16 + .8);
    c.fillStyle = sky; c.fillRect(0,0,w,h);
    const air = currentSky();
    if (air) {
      const phase = doc.documentElement.dataset.lighting;
      c.fillStyle = ({night:'#051325da', day:'#b4ddedbb', dawn:'#edb9a583', dusk:'#ad658287'})[phase];
      c.fillRect(0,0,w,horizon);
      c.fillStyle = 'rgba(139,156,169,' + air.mist*2.5 + ')';
      c.fillRect(0,0,w,horizon);
      // Fall stays beyond the glass roof. The shops and pillars occlude it.
      if (air.fall !== 'dry') {
        const snow = air.fall === 'snow';
        c.fillStyle = 'rgba(238,246,255,'+air.strength+')';
        for (let i=0;i<140;i++) {
          const t = (i*.618 + seconds*(snow ? .16 : .87))%1;
          const x = ((i*.347*w + air.drift*t)%w+w)%w;
          c.fillRect(x,horizon*t,snow?2:1,snow?2:7);
        }
      }
    }
    c.fillStyle = stone; c.fillRect(0,horizon,w,h);
    c.save();
    c.translate(center,horizon);
    for (const mirror of [true,false]) {
      const floor = mirror ? -eye : eye;
      c.save();
      if (mirror) { c.scale(1,-1); c.globalAlpha = .32; }
      for (let i = DEPTH; i >= 0; i--) {
        const z = i * BAY - offset;
        const a = f / Math.max(.35,z), b = f / (z + BAY);
        const id = step + i;
        const x = (n, s=a) => (n - sway) * s;
        const y = (n, s=a) => (floor - n) * s;
        const band = (l,r,height,color) => poly(color,x(l),y(height),x(r),y(height),
          x(r,b),y(height,b),x(l,b),y(height,b));
        if (!mirror) {
          // Tile joints and brass borders in perspective. Leave the reflections visible.
          for (let j=0;j<5;j++) {
            const t = f / Math.max(.35,z + j*BAY/5);
            if (t * eye > h/2) continue;
            const u = f / Math.max(.35,z + (j+1)*BAY/5);
            for (let k=-3;k<=3;k++) {
              const l = (k-.5)*1.4, r = l+1.4;
              poly((k+j+id)%2 ? '#1b25354d' : '#ffdebd20',x(l,t),y(0,t),x(r,t),y(0,t),x(r,u),y(0,u),x(l,u),y(0,u));
            }
            c.fillStyle = '#1b152b85'; c.fillRect(x(-5,t),y(0,t),10*t,Math.max(.5,t*.009));
          }
          for (let k=-3;k<=4;k++) band((k-.5)*1.4,(k-.5)*1.4+.01,0,'#171320a1');
        }
        for (const side of [-1,1]) {
          const wall = (at,lo,hi,color) => poly(color,x(side*at),y(lo),x(side*at),y(hi),
            x(side*at,b),y(hi,b),x(side*at,b),y(lo,b));
          // Glazed barrel roof and dark steel ribs.
          for (const ratio of [.33,.67,1]) {
            const at = 3.9*ratio;
            band(side*at,side*(at+.044),7.6 - ratio*ratio*1.5,'#1a2935');
          }
          band(side*3.86,side*5.6,6.1,'#382738');
          wall(3.87,5.25,6.15,'#704751');
          wall(3.84,5.92,6.02,'#ffc888');
          wall(3.84,5.28,5.44,'#2d2130');
          band(side*3.87,side*5.5,5.3,'#452c37');
          wall(5.5,0,5.4,'#171a2b');
          wall(5.48,.21,3.7,id%3 ? '#23404c' : '#5f4651');
          wall(5.46,3.1,3.66,'#101c29');
          wall(5.46,.15,.24,'#976249');
          wall(5.46,3.7,3.83,'#fec685');
          wall(5.46,4.96,5,'#bc7960');
          wall(5.46,.52,.55,'#bd9b8255');
          wall(5.46,2.72,2.76,'#9db5bb45');
          for (let j=1;j<=6;j++) {
            const t=f/Math.max(.35,z+j);
            const u=f/Math.max(.35,z+j+.08);
            if (j===3 || j===4) {
              const handle = f / Math.max(.35,z + j + (j===3 ? .85 : .15));
              c.fillStyle='#bd906e';
              c.fillRect(x(side*5.46,handle),y(1.46,handle),.027*handle,.63*handle);
            }
            poly('#131622',x(side*5.46,t),y(.2,t),x(side*5.46,t),y(3.7,t),x(side*5.46,u),y(3.7,u),x(side*5.46,u),y(.2,u));
          }
          if (!mirror) {
            band(side*3.14,side*3.5,0,'#1c202f99');
            band(side*3.14,side*3.17,0,'#e6b37f');
            band(side*3.46,side*3.49,0,'#d3935c');
          }
        }
        if (z < .35) continue;
        c.strokeStyle='#202334'; c.lineWidth=.12*a;
        c.beginPath(); c.moveTo(x(-3.96),y(6.08));
        c.quadraticCurveTo(x(0),y(9.13),x(3.96),y(6.08)); c.stroke();
        for (const side of [-1,1]) {
          const axis=x(side*4.12);
          c.drawImage(pier,axis-.46*a,y(6.14),.92*a,6.14*a);
          c.drawImage(halo,axis-1.65*a,y(4.35),3.3*a,3.3*a);
          if (!mirror) c.drawImage(halo,axis-1.3*a,y(0),2.6*a,4.6*a);
          if ((id + (side===1 ? 1 : 0))%2===0) {
            c.drawImage(tree,x(side*3.52)-1.95*a,y(4.55),3.9*a,4.55*a);
          } else {
            const mid=x(side*3.04);
            c.fillStyle='#2e1e2a';
            c.fillRect(Math.min(mid,axis),y(4.35),1.08*a,.09*a);
            c.fillRect(Math.min(mid,axis),y(4.11),1.08*a,.09*a);
            c.fillStyle='#241d2b'; c.fillRect(mid-.75*a,y(4.46),1.5*a,.52*a);
            c.fillStyle='#cc946d'; c.fillRect(mid-.75*a,y(4.42),1.5*a,.023*a);
            c.fillRect(mid-.75*a,y(4),1.5*a,.023*a);
            c.font='bold '+(.143*a)+'px Georgia, serif'; c.textAlign='center'; c.fillStyle='#ffdda3';
            c.fillText(shops[id%shops.length],mid,y(4.16),a*1.35);
          }
        }
        c.drawImage(lamp,x(-1.6),y(7.6),3.2*a,4.8*a);
        c.drawImage(halo,x(-1.8),y(6.2),a*3.6,a*3.6);
        // Thin layers of haze, strongest at the far end of the arcade.
        if (z>8) {
          c.fillStyle='rgba(189,166,162,'+ Math.min(.67,(z-8)**2*.0002)+')';
          c.fillRect(x(-5.6),y(7.7),11.2*a,7.71*a);
        }
      }
      c.restore();
    }
    c.restore();
    for (let i=0;i<68;i++) {
      const p = (i*.618 + seconds*.006)%1;
      c.fillStyle='rgba(255,224,169,'+(.18+.17*Math.sin(seconds*.8+i))+')';
      c.fillRect(w*p,h*(.5+.36*Math.sin(i*38+seconds*.08)),1+i%2,1+i%2);
    }
    c.fillStyle=shade; c.fillRect(0,0,w,h);
  }
  resize();
  return { frame, resize };
}
