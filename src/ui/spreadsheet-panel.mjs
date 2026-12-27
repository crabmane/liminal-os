const valid=s=>typeof s==='string'&&s.length<=120&&new TextEncoder().encode(s).length<=240&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(s);
const uuid=s=>typeof s==='string'&&s.length===36&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(s);
function checked(v){
  if(!v||typeof v.worldId!=='string'||!uuid(v.scope)||v.version!==1||!(v.revision===null||uuid(v.revision))||v.cells?.length!==6||!v.cells.every(r=>r.length===5&&r.every(valid)))throw Error('Spreadsheet unavailable.');
  return v;
}
export function sumSelected(values){
  let total=0n;
  for(const s of values){
    if(!valid(s))throw Error('Use single-line bounded cells.');
    if(s==='')continue;
    const m=/^([+-]?)([0-9]{1,9})(?:\.([0-9]{1,6}))?$/.exec(s);
    if(!m||m[0]!==s)throw Error('Selected nonnumeric cell. Use up to 9 whole and 6 decimal digits.');
    total+=(m[1]==='-'?-1n:1n)*(BigInt(m[2])*1000000n+BigInt((m[3]||'').padEnd(6,'0')));
  }
  const sign=total<0n?'-':'';if(total<0n)total=-total;
  const frac=String(total%1000000n).padStart(6,'0').replace(/0+$/,'');
  return sign+String(total/1000000n)+(frac?'.'+frac:'');
}
export async function spreadsheetPanel({call,node,button,text,row,isCurrent,registerCleanup}){
  const out=node('section',null,{class:'local-spreadsheet','aria-label':'Local Spreadsheet'});
  let saved=null,disposed=false,pending=false;
  const current=()=>!disposed&&isCurrent()&&out.isConnected;
  const status=node('p','',{role:'status'}),result=node('p','',{role:'status'}),table=node('table',null,{'aria-label':'Spreadsheet cells'});
  const fields=[],selected=[];
  const header=node('tr');header.append(node('th','Row',{scope:'col'}));for(let c=0;c<5;c++)header.append(node('th',String.fromCharCode(65+c),{scope:'col'}));table.append(header);
  for(let r=0;r<6;r++){
    const tr=node('tr');tr.append(node('th',String(r+1),{scope:'row'}));const line=[];
    for(let c=0;c<5;c++){
      const coordinate=String.fromCharCode(65+c)+(r+1),td=node('td');
      // Single-line text input strips CR/LF on assignment/paste. A textarea preserves
      // the line break (CRLF may normalize to LF), so it is rejected, never joined.
      const input=node('textarea',null,{rows:1,'aria-label':'Cell '+coordinate});
      const flag=node('input',null,{type:'checkbox','aria-label':'Select '+coordinate});
      input.addEventListener('input',()=>{if(!current())return;result.textContent='';status.textContent=valid(input.value)?'Unsaved draft.':'Invalid cell; single-line bounded text only.';});
      flag.addEventListener('change',()=>{if(current())result.textContent='';});
      line.push(input);selected.push({input,flag});td.append(input,flag);tr.append(td);
    }
    fields.push(line);table.append(tr);
  }
  const sum=button('Sum selected cells',()=>{if(!current()||pending)return;try{result.textContent='SUM: '+sumSelected(selected.filter(x=>x.flag.checked).map(x=>x.input.value));}catch(e){result.textContent=e.message;}});
  const save=button('Save spreadsheet',()=>run(async()=>{
    const old=saved,cells=fields.map(r=>r.map(x=>x.value));
    if(!cells.every(r=>r.every(valid)))throw Error('Invalid cell; single-line bounded text only.');
    const next=checked(await call('harnessSpreadsheetSave',old.worldId,old.scope,{revision:old.revision,cells}));
    if(!current())return;
    if(next.worldId!==old.worldId||next.scope!==old.scope||next.revision===old.revision)throw Error('Spreadsheet outcome unavailable.');
    saved=next;status.textContent='Spreadsheet saved.';
  }));
  const reload=button('Reload spreadsheet (discard draft)',()=>run(async()=>{const next=checked(await call('harnessSpreadsheet'));if(current()){saved=next;fill();status.textContent='Spreadsheet reloaded.';}}));
  function fill(){fields.forEach((r,i)=>r.forEach((input,j)=>input.value=saved.cells[i][j]));selected.forEach(x=>x.flag.checked=false);result.textContent='';}
  function lock(){save.disabled=pending||!saved;sum.disabled=pending||!saved;reload.disabled=pending;selected.forEach(({input,flag})=>{input.disabled=pending||!saved;flag.disabled=pending||!saved;});}
  async function run(fn){if(!current()||pending)return;pending=true;lock();try{await fn();}catch(e){if(current())status.textContent=e.message;}finally{pending=false;if(current())lock();}}
  registerCleanup(()=>{disposed=true;saved=null;selected.forEach(({input,flag})=>{input.value='';flag.checked=false;});status.textContent='';result.textContent='';out.replaceChildren();});
  const scroll=node('div');scroll.style.overflowX='auto';scroll.append(table);
  out.append(text('Private 6 × 5 local table. Text is literal; no executable formulas. Select cells explicitly for exact decimal SUM; blank cells are skipped. Save explicitly. Reload discards drafts.',true),scroll,row(sum,save,reload),result,status);
  lock();
  try{const v=checked(await call('harnessSpreadsheet'));if(!disposed&&isCurrent()){saved=v;fill();lock();}}catch(e){if(!disposed&&isCurrent())status.textContent=e.message;}
  return out;
}
