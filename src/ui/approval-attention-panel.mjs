// Snapshot only. Native review desks retain all decision authority. The panel
// has no generic action dispatch, no notification polling and no write path.
const FORMAT='liminal-approval-attention/1', LIMIT=1000, MAX_TIME=8640000000000000;
const time=n=>Number.isSafeInteger(n)&&n>=0&&n<=MAX_TIME;
function validGroup(g){
  if(!g||typeof g!=='object')return false;
  if(g.status==='unavailable')return ['record-limit','invalid-time'].includes(g.reason)&&g.count===null&&g.oldestAt===null&&g.newestAt===null;
  return g.status==='recorded'&&g.reason===null&&Number.isInteger(g.count)&&g.count>=0&&g.count<=LIMIT&&
    (g.count===0?g.oldestAt===null&&g.newestAt===null:time(g.oldestAt)&&time(g.newestAt)&&g.oldestAt<=g.newestAt&&(g.count!==1||g.oldestAt===g.newestAt));
}
export function approvalAttentionPanel({call,isCurrent,worldId,open,node,button,row,text,box}){
  const out=node('section',null,{'aria-label':'Approval attention inbox'});
  const status=node('p','Not read yet.',{role:'status','aria-live':'polite'});
  const result=node('div');
  let busy=false;
  const current=()=>out.isConnected&&isCurrent();
  const review=(label,route)=>button(label,()=>{if(current())open(route);});
  const read=button('Read approval attention',async()=>{
    if(busy||!current())return;
    busy=true;read.setAttribute('aria-disabled','true');result.replaceChildren();status.textContent='Reading current-world recorded queues…';
    try{
      const r=await call('harnessApprovalAttention',worldId);if(!current())return;
      if(r?.worldId!==worldId||r.format!==FORMAT)throw Error();
      if(r.status==='unavailable'&&r.reason==='not-open'){
        status.textContent='The current world has no open Harness. No runtime was started by this inbox.';return;
      }
      if(r.status!=='recorded'||!time(r.takenAt)||!validGroup(r.tools)||!validGroup(r.workflows))throw Error();
      status.textContent='Local snapshot as of '+new Date(r.takenAt).toISOString()+'. Read again for current records.';
      function group(title,g){
        const card=box(node('h3',title));
        if(g.status==='unavailable')card.append(text(g.reason==='record-limit'?'Unavailable: more than 1,000 recorded items. Open the source desk.':'Unavailable: a stored timestamp is invalid. Open the source desk.'));
        else{
          card.append(node('strong',g.count+' recorded waiting item'+(g.count===1?'':'s')));
          if(g.count)card.append(text('Oldest recorded: '+new Date(g.oldestAt).toISOString()),text('Newest recorded: '+new Date(g.newestAt).toISOString()));
        }
        return card;
      }
      result.append(group('Tool approval queue',r.tools),group('Workflow review queue',r.workflows));
      if(r.tools.status==='recorded'&&r.workflows.status==='recorded')result.prepend(node('p',r.tools.count+r.workflows.count+' recorded items across both queues (not unique tasks).'));
      else result.prepend(text('Combined count unavailable.'));
    }catch{if(current())status.textContent='Approval attention could not be read. No current count is available.';}
    finally{busy=false;read.removeAttribute('aria-disabled');}
  });
  out.append(text('Read the two local recorded approval queues together. These are waiting records, not proof a request is still eligible or that an agent is working. No approval, denial, task execution or data transfer occurs here. Review the exact request in its source desk.',true),
    row(read,review('Review exact tool requests in Command Mode','command'),review('Review exact workflow requests in Automation Plant','automation')),status,result);
  return out;
}
