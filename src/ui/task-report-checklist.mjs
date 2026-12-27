// Data-only interactive view of a retained reply. No IPC, clipboard, HTML,
// execution, persistence, inferred provenance or mutation of task state.
const encoder=new TextEncoder();
export function parseTaskReportChecklist(report){
  if(typeof report!=='string'||report.length>8192||encoder.encode(report).length>8192)return null;
  const lines=report.split('\n');
  // Require whole packet, LF only, and explicit terminal marker.
  if(lines.length<3||lines.length>22||lines[0]!=='liminal-checklist/1'||lines.at(-1)!=='end-checklist')return null;
  const labels=[],seen=new Set();
  for(const line of lines.slice(1,-1)){
    if(!line.startsWith('- [ ] '))return null;
    const label=line.slice(6);
    if(!label||label.trim()!==label||label.length>240||encoder.encode(label).length>240||
       /[\p{C}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\uFFFD]/u.test(label)||
       !/[\p{L}\p{N}\p{S}]/u.test(label)||
       // Obvious markup and URI schemes, not a universal URL/confusable detector.
       /[<>\[\]{}`*~_\\|]|&(?:#|[a-z]+;)|^(?:#|[-+]\s|\d+[.)]\s)|^(?:-\s*){3,}$/i.test(label)||
       /\b[a-z][a-z0-9+.-]*:(?=\S)|\b(?:https?|ftp|file|mailto|data|javascript|vbscript|tel|sms|wss?):|\bwww\./i.test(label))return null;
    const key=label.normalize('NFC').toLowerCase().replace(/\s+/gu,' ');
    if(seen.has(key))return null;
    seen.add(key);labels.push(label);
  }
  return Object.freeze(labels);
}
export function taskReportChecklist({node,button,row,text,current},labels){
  const host=node('section',null,{'aria-label':'Retained task report checklist'});
  let view=null,opening=null,reviewed=new Set();
  const active=()=>host.isConnected&&current();
  const close=()=>{
    reviewed.clear();
    if(view){view.replaceChildren();view.remove();view=null;}
    if(opening)opening.disabled=false;
  };
  host.addEventListener('liminal-task-checklist-close',()=>{
    close();host.replaceChildren();host.remove();
  });
  opening=button('Review checklist',()=>{
    if(!active()||view)return;
    reviewed=new Set();
    const mounted=node('div');
    view=mounted;opening.disabled=true;
    const owned=()=>active()&&view===mounted&&mounted.isConnected&&host.contains(mounted);
    const count=node('p','0 of '+labels.length+' labels reviewed',{role:'status','aria-live':'polite'});
    const list=node('ul'),toggles=[];
    const refresh=()=>{
      count.textContent=reviewed.size+' of '+labels.length+' labels reviewed';
      for(let i=0;i<toggles.length;i++){
        toggles[i].textContent=reviewed.has(i)?'Clear review mark':'Mark reviewed';
        toggles[i].setAttribute('aria-pressed',String(reviewed.has(i)));
      }
    };
    labels.forEach((label,i)=>{
      const toggle=button('Mark reviewed',()=>{
        if(!owned())return;
        if(reviewed.has(i))reviewed.delete(i);else reviewed.add(i);
        refresh();
      });
      toggle.setAttribute('aria-label','Review label '+(i+1)+': '+label);
      toggle.setAttribute('aria-pressed','false');
      toggles.push(toggle);
      const li=node('li');li.append(node('span',label),toggle);list.append(li);
    });
    mounted.append(count,list,row(button('Reset review marks',()=>{if(owned()){reviewed.clear();refresh();}}),
      button('Close checklist',()=>{if(owned()){close();opening.focus?.();}})));
    host.append(mounted);toggles[0]?.focus?.();
  });
  host.append(text('Recorded task reply, not verified facts or task completion. Origin is not independently verified; the report may be truncated. Review marks are local to this open view and reset on refresh; they do not approve or execute anything.',true),opening);
  return host;
}
