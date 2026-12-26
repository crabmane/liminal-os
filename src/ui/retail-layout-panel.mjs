// Read-only edition of Godot 2D retail_layout_review.gd / 3D city.gd.
// No IPC, file, URL, profile, clipboard, provider or world authority.
const LIMIT=128;
const DECOR=['original','quiet-plaza','open-skyline','minimal'];
const PRESETS=['original','display-counters','quiet-seating'];
const PALETTE=['#80938a','#949c7a','#79928e','#aa9483','#858b77'];
// Registry v10 commercial.assets, godot-meters-xz. This is only a map marker.
const CATALOGUE=Object.freeze({x:36,z:22});
export function decodeRetailLayout(text){
  if(typeof text!=='string'||!text.length||text.length>LIMIT||/[^\x20-\x7e]/.test(text))return null;
  let value;
  try{value=JSON.parse(text);}catch{return null;}
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const {seed,version}=value;
  if(!Number.isInteger(seed)||seed<0||seed>9999||!Number.isInteger(version)||version<1||version>3)return null;
  let decor='original',retail='original';
  if(version>=2){if(!DECOR.includes(value.decor))return null;decor=value.decor;}
  if(version===3){if(!PRESETS.includes(value.retail))return null;retail=value.retail;}
  const canonical=version===1?{seed,version}:version===2?{decor,seed,version}:{decor,retail,seed,version};
  // Exact serialization also rejects duplicate/extra/reordered/escaped fields,
  // alternate numbers, noninteger spellings, or any whitespace.
  return text===JSON.stringify(canonical)?{version,seed,decor,retail}:null;
}
export async function reviewRetailLayout(text){
  const record=decodeRetailLayout(text);
  if(!record)return null;
  // File-backed Electron renderer WebCrypto; unavailable means no review.
  const bays=[];
  const keys=await Promise.all(Array.from({length:6},(_,i)=>
    globalThis.crypto.subtle.digest('SHA-256',new TextEncoder().encode('retail-v1:'+record.seed+':'+i))));
  for(let i=0;i<6;i++){
    const key=new DataView(keys[i]).getUint32(0,false);
    bays.push({id:'retail_v1_bay_'+i,x:[27,33,39][i%3],z:i<3?16.2:27.8,width:3.6,depth:1.4,color:PALETTE[key%PALETTE.length]});
  }
  const furniture=[];
  if(record.retail!=='original'){
    const counters=record.retail==='display-counters';
    for(let i=0;i<2;i++)furniture.push({x:i===0?30:39,z:(i===0)===counters?19:25,width:counters?2.8:2.6,depth:0.9});
  }
  return {record,bays,furniture};
}
export function retailLayoutPanel({node,button,row,text,isCurrent,registerCleanup}){
  const out=node('section',null,{'aria-label':'Portable Retail layout review'});
  const inputHost=node('label');
  const status=node('p','Paste one exact portable layout record, then choose Review layout.',{role:'status','aria-live':'polite'});
  const result=node('div',null,{'aria-label':'Reviewed layout'});
  let generation=0,closed=false,input;
  function newInput(){
    // Replace rather than reuse the old field on clear to discard native undo
    // history as well. No browser autofill or local saved input.
    if(input){input.value='';input.replaceChildren();}
    const next=node('textarea',null,{'aria-label':'Portable Retail layout JSON',rows:'4',spellcheck:'false',autocomplete:'off',autocapitalize:'off','data-retail-input':''});
    next.addEventListener('input',()=>{
      if(input!==next||closed)return;
      invalidate();
      if(next.value.length>LIMIT){
        newInput();input.focus();status.textContent='Refused: record exceeds 128 ASCII bytes. Input discarded.';
      }else status.textContent='Input changed. Review again to calculate a new diagram.';
    });
    input=next;
    inputHost.replaceChildren(node('span','Exact portable layout JSON (128 ASCII bytes maximum)'),input);
  }
  function invalidate(){generation++;result.replaceChildren();}
  const current=()=>!closed&&out.isConnected&&isCurrent();
  function cleanup(){
    closed=true;invalidate();
    window.removeEventListener('pagehide',cleanup);
    if(input){input.value='';input.replaceChildren();}
    inputHost.replaceChildren();input=null;
    status.textContent='Review closed.';
  }
  newInput();
  const clear=button('Clear layout review',()=>{
    if(!current())return;
    invalidate();newInput();status.textContent='Cleared. Nothing was saved.';input.focus();
  });
  const review=button('Review layout',async()=>{
    if(!current())return;
    invalidate();const turn=generation,field=input;
    const exact=field.value;
    if(!decodeRetailLayout(exact)){status.textContent='Refused: expected exact canonical v1, v2 or v3 layout JSON. No diagram shown.';return;}
    status.textContent='Calculating six shelf colors locally…';
    try{
      const layout=await reviewRetailLayout(exact);
      if(!current()||generation!==turn||input!==field||field.value!==exact)return;
      if(!layout)throw Error();
      draw(layout);
      status.textContent='Canonical layout reviewed locally. This is a schematic of the entered record, not a live world.';
    }catch{
      if(current()&&generation===turn&&input===field&&field.value===exact)status.textContent='Local layout calculation unavailable. No diagram shown.';
    }
  });
  function draw({record,bays,furniture}){
    const svgns='http://www.w3.org/2000/svg';
    const svgEl=(tag,attrs)=>{const el=document.createElementNS(svgns,tag);for(const [key,val] of Object.entries(attrs))el.setAttribute(key,String(val));return el;};
    const diagram=svgEl('svg',{viewBox:'0 0 34 16',role:'img','aria-label':'Illustrative top-down 34 by 16 meter Retail footprint',style:'display:block;width:100%;max-width:34rem;height:auto;'});
    const rect=(x,y,width,height,fill,more={})=>diagram.append(svgEl('rect',{x,y,width,height,fill,...more}));
    rect(0,6,14,4,'#7b8074');rect(14,0,20,16,'#929486');
    for(const [i,b] of [...bays,...furniture].entries()){
      const fill=b.color??(record.retail==='display-counters'?'#81776b':'#5d756c');
      rect(b.x-9-b.width/2,b.z-14-b.depth/2,b.width,b.depth,fill,{stroke:'#343e3c','stroke-width':0.07,'data-footprint':b.id??'furniture-'+(i-bays.length)});
    }
    diagram.append(svgEl('circle',{cx:CATALOGUE.x-9,cy:CATALOGUE.z-14,r:.25,fill:'#ebc695'}));
    const accessible=node('ul',null,{'aria-label':'Exact bay positions, dimensions and colors'});
    for(const b of bays)accessible.append(node('li',b.id+' · center x '+b.x+', z '+b.z+' m · '+b.width+' × '+b.depth+' m · '+b.color));
    const items=node('ul',null,{'aria-label':'Exact furniture positions and dimensions'});
    for(const [i,b] of furniture.entries())items.append(node('li',(record.retail==='display-counters'?'Display counter ':'Quiet seating ')+(i+1)+' · center x '+b.x+', z '+b.z+' m · '+b.width+' × '+b.depth+' m'));
    result.append(node('h3','Portable layout v'+record.version+' · seed '+record.seed),
      text('Decor: '+record.decor+' · Furniture: '+record.retail),
      text('Illustrative top-down footprint: corridor and six shelf bays. Decor label is recorded but not rendered as 3D ambience. Gold dot: bundled asset catalogue at x 36, z 22 m (registry v10; not a control).',true),
      diagram,accessible,node('h4','Cosmetic furniture'),furniture.length?items:text('Original: no added furniture.'));
  }
  out.append(text('Review canonical layout text from Godot 3D, matching the Godot 2D six-bay diagram. No applying, importing, file access, live location, collision, route, profile save, clipboard action or network.',true),
    text('Example v3: {"decor":"original","retail":"display-counters","seed":42,"version":3}',true),
    inputHost,row(review,clear),status,result);
  window.addEventListener('pagehide',cleanup,{once:true});
  registerCleanup(cleanup);
  return out;
}
