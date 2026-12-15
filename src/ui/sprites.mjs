// Editable, original bitmap sprites. Each character is one pixel, '.' is transparent.
const actor = {
  colors: { k:'#251d35', p:'#6b526c', m:'#ad7f97', l:'#e5b6b6', W:'#ffe2ca',
    v:'#384155', e:'#b8f8ed', c:'#83718c', C:'#bca0b7', b:'#443e58', t:'#574661' },
  rows: [
    '....kkkkkkk.....',
    '...kWWWWWWmk....',
    '..kWllllllmpk...',
    '..klvvvvvvmpk...',
    '..klvevvevmpk...',
    '..klvvvvvvmpk...',
    '..kmmmmmmmpk....',
    '...kkkkkkk......',
    '....kllCk.......',
    '...kllCtckk.....',
    '..kCllCccpmk....',
    '..kCllCtckkk....',
    '..kkCctck.......',
    '...kbbbbk.......',
    '...kbbkbk.......',
    '...ktk.ktkk.....',
    '...kkk.kkkk.....',
  ],
};
const cabinet = {
  colors: { k:'#1d183a', p:'#64478c', P:'#9459b7', l:'#e49af3', n:'#322951', b:'#2e617f', C:'#58cfe9', W:'#d9f9ed', A:'#ffdb92', m:'#b05191' },
  rows: [
    '....kkkkkkkk....',
    '...kPlPlPlPpk...',
    '..kPllllllllpk..',
    '..kPnnnnnnnnpk..',
    '..kPnCCCCCCnpk..',
    '..kPnCCWWWbnpk..',
    '..kPnCWWCCbnpk..',
    '..kPnbbbbbbnpk..',
    '..kPnnnnnnnnpk..',
    '..kPmAApmmpPpk..',
    '.kPllWWmPppPpk..',
    '.kPPmmmmpppPpk..',
    '..kPpnnnpppPpk..',
    '..kPpnAnnppPpk..',
    '..kPpnnnpppPpk..',
    '..kPPppppppPpk..',
    '...kkkkkkkkkk...',
  ],
};
const blossom = {
  colors: { k:'#4f2d58', d:'#895375', p:'#b45f96', P:'#dc81b7', H:'#ffc2d7', w:'#ffe1e8', b:'#8f616e', B:'#bd8a87' },
  rows: [
    '..........w.........',
    '........HPHH........',
    '.....ppPPwHPpp......',
    '....PdPHHHPpPPp.....',
    '...PPPHwPPPpHHPp....',
    '.ppHwPPPHHPppPPp....',
    'PPPPPHHPPPPhPHwHP...',
    'pPPHwPPPHpPPPHHPp...',
    'kpPPPHpPpPPHPPppk...',
    '.kpPPPppPPPPpPPp....',
    '..kpPppbdpPPpppk....',
    '...kkkpBbppppk......',
    '.....kkBbk..........',
    '.......Bbk..........',
    '......bBbk..........',
    '......bBbk..........',
    '.....bbBbk..........',
    '.....kkkkk..........',
  ].map((row)=>row.replaceAll('h','H')),
};
const fern = {
  colors:{ k:'#233a3c', d:'#35615e', m:'#488b78', L:'#81b18d', h:'#b7d28f', p:'#8d7084', S:'#cab0af' },
  rows:[
    '.......h.......','..L....L.......','...Lm..L..Lh...',
    '....Lm.L.mL....','hLL..mmm.md....','..Lmmmmmmmm....',
    '...m.mLdmm.LL..','....mmLmd..m...','....d.mdm......',
    '...kSSSSSSk....','...kpSSSSpk....','....kppppk.....',
    '....kppppk.....','.....kkkk......',
  ],
};
const spark = {
  colors:{ w:'#e2faff',c:'#85deee',b:'#4bafdb',d:'#67bdd9' },
  rows:[
    '........w........','.......wcw.......','........c........',
    '..w.....b.....w..','..c..w..d..w..c..','.b..c...d...c..b.',
    '.d..b...c...b..d.','b...d...b...d...b','d..b....b....b..d',
    '...d....d....d...','....c..w.w..c....','.....dbbdbbd.....',
  ],
};
const sofa={
  colors:{k:'#352940',p:'#a65c87',P:'#e5a0ac',q:'#7c5375',l:'#ffc9af',b:'#5c475a'},
  rows:[
    '....kkkkkkkkkk......','...kPPPPPPPPPPk.....','..kPllllllllPqk.....','..kPPPPPPPPPqk......',
    '.kkPPPPPPPPPqkk.....','kPqkpppppppqkkPk....','kPpqkppppppkqPqk....','kqPqqkkkkkkqpPqk....',
    '.kkqqPPPPPPqqqk.....','...kbbbbbbbbbk......','...kk.......kk......',
  ],
};
const lamp={
  colors:{k:'#352940',p:'#8b605a',P:'#d69d71',l:'#ffd799',w:'#fff0be',b:'#65506c'},
  rows:[
    '.......kkk.......','......klwlk......','.....kllwllk.....','....kpllwllpk....',
    '...kplllwlllpk...','...kkPPPPP Pkk...'.replaceAll(' ','P'),'......kPbk.......','......kPbk.......',
    '......kPbk.......','.....kbPPbk......','....kkkkkkkk.....',
  ],
};
const filecase={
  colors:{k:'#372e43',p:'#795565',P:'#b18075',l:'#e9aa8a',w:'#ffdd9d',b:'#6a5264'},
  rows:[
    '....kkkkkkkk....','...klllllllpk...','..kPPPPPPPPppk..','..kPkkkkkkPppk..',
    '..kPppwwppPppk..','..kPPPPPPPPppk..','..kPkkkkkkPppk..','..kPppwwppPppk..',
    '..kPPPPPPPPppk..','...kbbbbbbbbk...','....kkkkkkkk....',
  ],
};
// Staff avatars: one body, dressed by role so each agent reads at a glance.
const crewBase=[
  '....kkkkkk....','...kHHHHHHk...','..kHHHHHHHHk..','..kHssssssHk..',
  '..ksesssseHk..','..kssssssssk..','...kssmmssk...','....kkkkkk....',
  '...kJJJJJJk...','..kJJJLLJJJk..','.kJkJJLLJJkJk.','.kskJJJJJJksk.',
  '..k.kJJJJk.k..','....kPPPPk....','....kPkkPk....','....kPkkPk....','...kkk..kkk...',
];
const dress=(colors,edits)=>({colors:{k:'#231a33',s:'#f0c3b0',e:'#2b2440',m:'#b8707e',...colors},
  rows:crewBase.map((row,i)=>edits[i]??row)});
const coordinator=dress({H:'#3b2c55',J:'#7b5bc4',L:'#e9d7ff',P:'#3d3559',A:'#ffd69f'},
  {2:'..kAAAAAAAAk..',5:'.Akssssssssk..',6:'.AAkssmmssk...'});
const builder=dress({H:'#5d3b2e',J:'#d9874a',L:'#ffe08a',P:'#4a3d52',Y:'#ffc94d'},
  {0:'...kkkkkkkk...',1:'..kYYYYYYYYk..',2:'.kYYYYYYYYYYk.'});
const reviewer=dress({H:'#7d2f55',J:'#c4577f',L:'#ffd1e0',P:'#45304d',G:'#bdf4ff'},
  {4:'..kGeGGGeGHk..'});
const researcher=dress({H:'#2f4a4a',J:'#3f8f87',L:'#c9f3e6',P:'#2f3f4c',B:'#ffb76b'},
  {10:'.kJkJJLLJJkBBk',11:'.kskJJJJJJBBBk',12:'..k.kJJJJkkkk.'});
// Dream Colony avatars: built from the harness's part lists (src/harness/avatar.js), so every
// combination draws. One extra top row holds buns, spikes, hat crowns and antennae.
const HAIR={
  none:{1:'....kkkkkk....',2:'...kssssssk...',3:'..kssssssssk..',4:'..kssssssssk..',5:'..ksessssesk..'},
  short:{},
  long:{4:'..kHssssssHk..',5:'..kHesssseHk..',6:'.kHssssssssHk.',7:'.kHkssmmsskHk.',8:'.kHHkkkkkkHHk.',9:'.kHkJJJJJJkHk.'},
  bun:{0:'.....kHHk.....'},
  spiky:{0:'..kHk.kHk.kHk.',1:'...kHHHHHHk...'},
  swept:{2:'...kHHHHHHHk..',3:'..kHHHHHHHHHk.',4:'..kHHHssssHk..'},
};
const GEAR={
  none:[], glasses:[[5,3,'GeGGGeG']], visor:[[5,3,'VVVVVVV']], headband:[[3,3,'RRRRRRRR']],
  hat:[[0,4,'kkkkkk'],[1,3,'kTTTTTTk'],[2,1,'kTTTTTTTTTTk']], antenna:[[0,6,'Yk']], sparkle:[[0,11,'Y'],[1,10,'Y'],[1,12,'Y']],
};
const HEX=/^#[0-9a-f]{6}$/i;
const lighten=(hex)=>'#'+[1,3,5].map((i)=>Math.round(parseInt(hex.slice(i,i+2),16)*.55+255*.45).toString(16).padStart(2,'0')).join('');
const overlay=(row,col,text)=>row.slice(0,col)+text+row.slice(col+text.length);
export function avatarSprite(avatar={}){
  const pick=(v,fallback)=>HEX.test(v??'')?v:fallback;
  const robot=avatar.body==='robot', outfit=pick(avatar.outfit,'#1fa39a');
  const rows=['..............',...crewBase];
  for(const [i,row] of Object.entries(HAIR[avatar.hair]??HAIR.short))rows[i]=row;
  for(const [r,c,text] of GEAR[avatar.accessory]??[])rows[r]=overlay(rows[r],c,text);
  return {colors:{k:'#231a33',s:pick(avatar.skin,'#f0c3b0'),e:robot?'#7cf3ff':'#2b2440',m:robot?'#4b5563':'#b8707e',
    H:pick(avatar.hairColor,'#2b2118'),J:outfit,L:lighten(outfit),P:'#3d3559',G:'#bdf4ff',V:'#7cf3ff',R:'#ff6b6b',T:'#4b3f72',Y:'#ffd166'},rows};
}
export const CREW_SPRITES=Object.freeze({Coordinator:'coordinator',Builder:'builder',Reviewer:'reviewer',Researcher:'researcher'});
export const SPRITES = Object.freeze({ actor, cabinet, blossom, fern, spark, sofa, lamp, filecase, coordinator, builder, reviewer, researcher });
export const PX = 2;
export const snap = (v)=>Math.round(v/PX)*PX;

// Merge same-color runs into a single path per palette entry. The source art stays
// on a 2-unit raster grid at every zoom; no blur or pixelation filter is applied.
export function stamp(sprite, originX, originY, { flip = false, step = 0 } = {}) {
  const width=Math.max(...sprite.rows.map((r)=>r.length));
  const paths={};
  const x=snap(originX), y=snap(originY);
  sprite.rows.forEach((source, r)=>{
    let pixels=source.padEnd(width,'.');
    if(flip) pixels=[...pixels].reverse().join('');
    for(let c=0;c<width;){
      let end=c+1;
      while(end<width && pixels[end]===pixels[c])end++;
      const color=sprite.colors[pixels[c]];
      if(color){
        const span=(end-c)*PX;
        const bounce=r>=sprite.rows.length-3 && step ? ((c+end)>width?PX:0) : 0;
        paths[color]=(paths[color]||'')+`M${x+c*PX},${y+r*PX+bounce}h${span}v${PX}h-${span}z`;
      }
      c=end;
    }
  });
  return Object.entries(paths).map(([fill,d])=>({fill,d}));
}
