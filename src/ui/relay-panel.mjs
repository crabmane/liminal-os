// Relay Tower: worker machines that run model calls for this colony's agents. Everything shown is
// read from the harness (the link, enrolled workers, their heartbeats and recent jobs); nothing is
// drawn as a worker that did not connect. A network address is opened only behind a native
// confirmation in the main process. State lives at module scope because every action re-renders.
import { nameAll, heardAs } from './names.mjs';
const relay={join:null,host:'127.0.0.1',port:'',confirm:null};

// The harness records times as epoch milliseconds.
const when=(at)=>{const t=typeof at==='number'?at:Date.parse(at);return Number.isFinite(t)?new Date(t).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}):'';};
const JOB={queued:'Queued',leased:'Running',done:'Done',failed:'Failed',cancelled:'Cancelled',abandoned:'Abandoned on restart'};

export async function relayPanel({call,act,say,node,button,row,text,box}){
  const out=node('div',null,{class:'relay-tower'});
  out.append(text('Worker machines run model calls for your agents: a Raspberry Pi or a second PC with Ollama, or one signed in to Claude Code. The link is encrypted with keys only this colony and its enrolled workers hold. Workers never run tools, read files or answer approvals: those stay on this computer.',true));
  const v=await call('harnessWorkers');
  if(relay.join&&relay.join.expiresAt<=Date.now())relay.join=null;
  out.append(linkSection(v),joinSection(v),workerSection(v),jobSection(v));
  return out;

  function linkSection(v){
    const s=node('section',null,{class:'relay-link','data-listening':v.listening?'yes':'no'});
    s.append(node('h3','Worker link'));
    if(v.listening){
      s.append(text('Open on '+v.host+':'+v.port+(v.host==='127.0.0.1'?' (this computer only).':' (reachable on that network).')+' '+v.online+' of '+v.enrolled+' enrolled worker'+(v.enrolled===1?'':'s')+' online'+(v.refused?' · '+v.refused+' connection'+(v.refused===1?'':'s')+' refused':'')+'.',true),
        row(button('Turn the link off',()=>act(async()=>{relay.join=null;await call('harnessWorkersOff');say('Worker link closed. Workers reconnect when it opens again.');}))));
      return s;
    }
    if(v.linkError)s.append(box(text('The link did not open: '+v.linkError)));
    if(v.retrying)s.append(row(button('Stop trying',()=>act(async()=>{await call('harnessWorkersOff');say('The worker link stays off.');}))));
    s.append(text(v.saved?(v.retrying?'Not open yet. It is set to ':'Off. It was set to ')+v.saved.host+':'+v.saved.port+'.':'Off. Nothing on this computer is listening for workers.',true));
    const sel=node('select',null,{'aria-label':'Worker link address'});
    for(const a of v.addresses)sel.append(node('option',a.label,{value:a.address,selected:a.address===relay.host}));
    sel.addEventListener('change',()=>{relay.host=sel.value;});
    const port=node('input',null,{type:'text','aria-label':'Worker link port',inputmode:'numeric',maxlength:'5',placeholder:String(v.defaultPort),value:relay.port});
    port.addEventListener('input',()=>{relay.port=port.value;});
    s.append(row(sel,port,button('Open the link',()=>act(async()=>{
      const p=relay.port.trim()?Number(relay.port):v.defaultPort;
      if(relay.host==='127.0.0.1'){await call('harnessWorkersListen',{host:'127.0.0.1',port:p});say('Worker link open on this computer only.');return;}
      const r=await call('harnessWorkersListenNetwork',{host:relay.host,port:p});
      say(r?'Worker link open on '+relay.host+':'+p+'.':'The link stays off.');
    }),true)),text('A Raspberry Pi or another PC needs a network address. This computer only is for a worker you run here, for testing.',true));
    return s;
  }

  function joinSection(v){
    const s=node('section',null,{class:'relay-join'});
    s.append(node('h3','Add a worker'));
    if(relay.join){
      s.append(text('On the worker machine, run this within 10 minutes (until '+when(relay.join.expiresAt)+'). The code works once.',true),
        node('pre','liminal-worker join '+relay.join.code,{class:'relay-code'}),
        text('Then start it with: liminal-worker run. It shows up below once it connects. The code holds a key: send it only to that machine.',true),
        row(button('Hide the code',()=>act(async()=>{relay.join=null;}))));
      return s;
    }
    s.append(text(v.listening?'Make a one-time join code, then run it on the worker machine with the liminal-worker program that comes with the app.':'Open the worker link first, so the join code can say where to connect.',true));
    if(v.listening)s.append(row(button('Make a join code',()=>act(async()=>{relay.join=await call('harnessWorkerEnroll');say('Join code made. It expires at '+when(relay.join.expiresAt)+'.');}),true)));
    return s;
  }

  function workerSection(v){
    const s=node('section',null,{class:'relay-workers'});
    s.append(node('h3','Workers ('+v.workers.filter((w)=>w.status==='active').length+')'));
    if(!v.workers.length)s.append(text('No workers enrolled yet.',true));
    // Two machines may share a name, and each card has the same controls.
    const named=nameAll(v.workers,{label:(w)=>w.name});
    for(const w of v.workers){
      const about=named.get(w.id);
      const card=node('article',null,{class:'relay-card','data-worker':w.id,'data-online':w.online?'yes':'no','data-status':w.status});
      const state=w.status==='revoked'?'revoked':w.online?'online':'offline';
      card.append(node('h4',w.name+' · '+state),
        text((w.platform?.os??'unknown system')+' '+(w.platform?.arch??'')+' · offers '+(w.offers.length?w.offers.join(', '):'nothing')+(w.models.length?' · Ollama models: '+w.models.join(', '):''),true),
        text(w.online?'Running '+w.running+' of '+w.concurrency+(w.load!=null?' · load '+w.load.toFixed(2):'')+(w.freeMB!=null?' · '+w.freeMB+' MB free':'')+' · connected '+when(w.onlineSince)
          :w.status==='revoked'?'Revoked '+when(w.revokedAt)+'. Its key no longer works.':(w.lastSeenAt?'Last seen '+when(w.lastSeenAt)+(w.address?' from '+w.address:''):'Never connected after joining.'),true));
      const controls=[];
      if(w.status==='active'){
        if(relay.confirm===w.id)controls.push(heardAs(button('Revoke '+w.name,()=>act(async()=>{relay.confirm=null;await call('harnessWorkerRevoke',w.id);say(w.name+' is revoked and disconnected.');}),true),'Revoke '+about),
          button('Keep it',()=>act(async()=>{relay.confirm=null;})));
        else controls.push(heardAs(button('Revoke…',()=>act(async()=>{relay.confirm=w.id;})),'Revoke… '+about));
      }else controls.push(heardAs(button('Remove from the list',()=>act(async()=>{await call('harnessWorkerForget',w.id);say(w.name+' removed.');})),'Remove from the list: '+about));
      card.append(row(...controls));
      s.append(card);
    }
    return s;
  }

  function jobSection(v){
    const s=node('section',null,{class:'relay-jobs'});
    s.append(node('h3','Recent worker jobs'));
    if(!v.jobs.length){s.append(text('No jobs yet. An agent set to run on a worker (Command Mode, “Runs on”) sends its model calls here.',true));return s;}
    const ul=node('ul');
    for(const j of v.jobs)ul.append(node('li',when(j.createdAt)+' · '+j.offers+' · '+(JOB[j.status]??j.status)+(j.worker?' on '+j.worker:'')+(j.attempts>1?' · try '+j.attempts:'')+(j.ms!=null?' · '+(j.ms/1000).toFixed(1)+' s':'')+(j.error?' · '+j.error:''),{'data-job':j.status}));
    s.append(ul);
    return s;
  }
}
