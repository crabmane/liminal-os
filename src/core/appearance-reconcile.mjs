// Conflict-aware merge of the existing portable appearance format. Pure data.
export const FORMAT='liminal-appearance-reconciliation/1';
const exact=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
function canonical(raw,districts,presets){
 if(typeof raw!=='string'||raw.length>4096||new TextEncoder().encode(raw).length>4096)throw Error('Invalid appearance profile.');
 const v=JSON.parse(raw);
 if(!exact(v,['schema','aesthetic','districtAesthetics'])||v.schema!==1||!presets.includes(v.aesthetic)||!v.districtAesthetics||typeof v.districtAesthetics!=='object'||Array.isArray(v.districtAesthetics)||
  Object.entries(v.districtAesthetics).some(([key,value])=>!districts.includes(key)||!presets.includes(value)))throw Error('Invalid appearance profile.');
 const expected=JSON.stringify({schema:1,aesthetic:v.aesthetic,districtAesthetics:Object.fromEntries(districts.filter(k=>Object.hasOwn(v.districtAesthetics,k)).map(k=>[k,v.districtAesthetics[k]]))},null,2);
 if(raw!==expected)throw Error('Invalid appearance profile.');
 return v;
}
export function reconcileAppearance(base,local,incoming,districts,presets){
 const profiles=[base,local,incoming].map(x=>canonical(x,districts,presets));
 const value=(p,field)=>field==='global'?p.aesthetic:p.districtAesthetics[field]??null;
 const rows=['global',...districts].map(field=>{
  const [before,here,there]=profiles.map(p=>value(p,field));
  const conflict=here!==there&&here!==before&&there!==before;
  return {field,base:before,local:here,incoming:there,merged:conflict?null:here===before?there:here,conflict};
 });
 const merged=rows.some(r=>r.conflict)?null:JSON.stringify({schema:1,aesthetic:rows[0].merged,districtAesthetics:Object.fromEntries(rows.slice(1).filter(r=>r.merged!==null).map(r=>[r.field,r.merged]))},null,2);
 return {format:FORMAT,base,local,incoming,merged,rows};
}
