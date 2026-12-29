// Communications Center: which outside AI clients may read this world, what they did, and one list of
// everything this app is connected to or could be. The page gives access to nobody by itself: the main
// process asks for it in a native dialog that names everything the access opens. What a client sent is a
// stranger's text and is shown as such; a press here decides exactly the proposal that was read.
import { nameAll } from './names.mjs';
import { place } from './studio-panel.mjs';
// Every name a control of this page can carry: the fixed ones, one set per access and one per entry of the list.
const FIXED={name:'Name of the new access',scope:'What the new access covers',days:'When the new access ends',give:'Give access…',secret:'The secret',settings:'The text for the client’s settings',
  copySecret:'Copy the secret',copySettings:'Copy the text for the settings',away:'Put the secret away',over:'Accesses that are over',older:'Earlier calls',decided:'Proposals that are over',choose:'Choose what it covers',all:'All projects, also those made later'};
const ITEM={revoke:n=>'Revoke '+n,revokeNow:n=>'Revoke '+n+' for good',keep:n=>'Keep '+n,may:n=>'What '+n+' may do'};
const PROPOSAL={approve:n=>'Approve '+n,deny:n=>'Deny '+n};
const every=table=>n=>Object.values(table).map(f=>f(n));
const DAYS=[[7,'After 7 days'],[30,'After 30 days'],[90,'After 90 days'],[365,'After a year'],['','Only when you revoke it']];
const OUTCOME={ok:'answered',refused:'refused',error:'it failed'};
// An access that is refused and not over stays in the list, where it can be revoked.
const REFUSED={clock:'Refused for now: this computer’s clock was set back to before this access was given or last tried. It opens again when the clock is right.',shut:'It opens nothing: its project is not there any more, or its record is damaged.'};
const CALLS=10;
// Kept between draws: an access waiting for a second press to be revoked, what is typed and ticked in
// the form, and which boxes are open. The page is drawn again on every live event, so these are kept
// under the record's own id (never its name, which two records may share) and put back. The secret of a
// new access is not here and nowhere else in this file's memory: it stands in one box on the page.
const ui={world:null,confirm:null,typed:new Map(),folds:new Map()};

// What an access is called on every screen that names it: two of one name are told apart by number.
export const clientNames=grants=>nameAll(grants,{label:g=>place(g.name),made:g=>g.createdAt,reserved:Object.values(FIXED),forms:every(ITEM)});

export async function commsPanel(ctx){
  const {call,act,say,open,hasPanel,node,button,row,text,box}=ctx;
  const desk=await call('harnessComms'), links=await call('harnessConnections');
  if(ui.world!==desk.world){ui.world=desk.world;ui.confirm=null;ui.typed.clear();ui.folds.clear();}
  const gone=g=>g.state==='revoked'||g.state==='ended', live=desk.grants.filter(g=>!gone(g)), over=desk.grants.filter(gone);
  const doc=globalThis.document, out=node('section',null,{class:'comms'}), slot=node('div',null,{class:'comms-once'});
  // A control knows its record and its part, so the keyboard finds it again after a draw.
  const at=(el,id,part)=>{el.setAttribute('data-at',id+' '+part);return el;};
  const press=(id,part,name,fn,main)=>at(button(name,fn,main),id,part);
  const field=(caption,el)=>{const label=node('label');label.append(node('span',caption),el);return label;};
  const fold=(id,caption,...items)=>{
    const d=node('details'), s=at(node('summary',caption),id,'fold');
    d.open=ui.folds.get(id)??false;
    d.addEventListener('toggle',()=>ui.folds.set(id,d.open));
    d.append(s,...items);
    return d;
  };
  const list=(items)=>{const ul=node('ul');for(const i of items)ul.append(node('li',i));return ul;};
  const when=t=>new Date(t).toLocaleString();
  const size=n=>n<1024?n+' bytes':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB';
  const chosen=s=>[...s.querySelectorAll('option')].find(o=>o.selected)?.getAttribute('value')??s.value??'';
  const projects=nameAll(desk.projects.map((p,made)=>({...p,made})),{label:p=>place(p.name),made:p=>p.made,reserved:[FIXED.choose,FIXED.all]});
  const covers=g=>g.allProjects?'all projects, also those made later':projects.has(g.projectId)?'the project “'+projects.get(g.projectId)+'”':'a project that is not there any more';
  const named=clientNames(desk.grants), who=x=>named.has(x.grantId)?'“'+named.get(x.grantId)+'”':x.client;
  const can=new Map(desk.capabilities.map(c=>[c.id,c]));

  out.append(slot,text('Another AI program can read this world, and suggest work for it, when you give it access. You choose what it may read, and for which project. It can change nothing here: what it suggests waits for you below.'),
    text('An access limits a program that keeps to it. A program that runs as you can open this world’s files by itself, with or without an access.',true));

  out.append(node('h3','Outside clients ('+live.length+')'));
  if(!live.length)out.append(text('No outside client has access to this world.',true));
  for(const g of live){
    const name=named.get(g.id);
    const parts=[node('strong',name),text('It covers '+covers(g)+'.'),...(REFUSED[g.state]?[text(REFUSED[g.state])]:[]),
      text((g.lastUsedAt?'Last tried '+when(g.lastUsedAt):'Not tried yet')+' · '+(g.expiresAt===null?'no end until you revoke it':'ends '+when(g.expiresAt))+' · given '+when(g.createdAt),true),
      fold(g.id,ITEM.may(name),list(g.capabilities.map(c=>(can.get(c)?.label??c)+': '+(can.get(c)?.words??''))))];
    if(ui.confirm===g.id)parts.push(text('The program that has this access is refused from its next call on, and what it suggested that you did not decide is set aside. This cannot be undone; you can only give a new access.'),
      row(press(g.id,'revokeNow',ITEM.revokeNow(name),()=>act(async()=>{await call('harnessMcpRevoke',g.id);ui.confirm=null;say('Revoked. Its next call is refused.');}),true),
        press(g.id,'keep',ITEM.keep(name),()=>act(async()=>{ui.confirm=null;}))));
    else parts.push(row(press(g.id,'revoke',ITEM.revoke(name),()=>act(async()=>{ui.confirm=g.id;}))));
    out.append(box(...parts));
  }
  if(over.length)out.append(fold('over',FIXED.over+' ('+over.length+')',list(over.map(g=>named.get(g.id)+' · '+(g.status==='revoked'?'you revoked it '+when(g.revokedAt):'it ended by itself '+when(g.expiresAt))+' · '+(g.lastUsedAt?'last tried '+when(g.lastUsedAt):'never tried')))));

  // The form for a new access. Nothing is ticked and nothing is covered until the owner chooses it.
  const keep=(part,el,event,read=()=>el.value)=>{el.addEventListener(event,()=>ui.typed.set(part,read()));return at(el,'new',part);};
  const choice=(part,caption,items,value)=>{
    const s=node('select',null,{'aria-label':caption}), had=ui.typed.get(part), pick=items.some(([v])=>String(v)===had)?had:String(value);
    for(const [v,label] of items)s.append(node('option',label,{value:String(v),...(String(v)===pick?{selected:''}:{})}));
    return keep(part,s,'change',()=>chosen(s));
  };
  const name=keep('name',node('input',null,{type:'text',maxlength:'60','aria-label':FIXED.name}),'input');
  name.value=ui.typed.get('name')??'';
  const scope=choice('scope',FIXED.scope,[['',FIXED.choose],...desk.projects.map(p=>[p.id,projects.get(p.id)]),['*',FIXED.all]],'');
  const days=choice('days',FIXED.days,DAYS,30);
  const ticks=desk.capabilities.map(c=>{
    const el=node('input',null,{type:'checkbox','aria-label':c.label,'aria-describedby':'comms-may-'+c.id});
    el.checked=ui.typed.get('may '+c.id)??false;
    return {c,el:keep('may '+c.id,el,'change',()=>el.checked)};
  });
  const may=node('fieldset');
  may.append(node('legend','What the new access may do'),...ticks.map(({c,el})=>{const l=node('label',null,{class:'comms-may'}), w=node('span');w.append(node('strong',c.label),node('span',' '+c.words,{class:'muted',id:'comms-may-'+c.id}));l.append(el,w);return l;}));
  const give=press('new','give',FIXED.give,async()=>{
    // Where this page stands: a live event may draw it again while the question is on the screen.
    const holder=out.parentNode;
    give.disabled=true;say('');
    try{
      const made=await call('harnessMcpGrant',{name:name.value,capabilities:ticks.filter(t=>t.el.checked).map(t=>t.c.id),...(chosen(scope)==='*'?{allProjects:true}:chosen(scope)?{projectId:chosen(scope)}:{}),...(chosen(days)?{days:Number(chosen(days))}:{})});
      if(!made){say('No access was given.');return;}
      ui.typed.clear();
      if(!holder?.isConnected){say('The access “'+place(made.grant.name)+'” was given, but this page was closed before its secret could be shown. Revoke it and give a new one.');return;}
      const once=secret(made);
      // A redraw that failed meanwhile left a sentence here and no place for it: the secret goes there instead.
      (holder.querySelector('.comms-once')??holder).replaceChildren(once);
      // Then the page as it is now, with the new access in it, around that same box.
      const fresh=await commsPanel(ctx).catch(()=>null);
      if(fresh&&once.isConnected){fresh.querySelector('.comms-once').append(once);holder.replaceChildren(fresh);}
      once.querySelector('h3')?.focus();
      say('Access given. Its secret is on this page, once.');
    }catch(e){say(e.message);}
    finally{give.disabled=false;}
  },true);
  out.append(box(node('h4','Give a program access'),field('Name, to know it by',name),field('It covers',scope),may,field('It ends',days),
    text('You are asked once more, with everything this opens. Then the secret is shown, once.',true),row(give)));

  // The secret, in the only place it is ever shown. Drawing the page again leaves it out, for nothing keeps it.
  function secret(made){
    const b=box(node('h3','The secret of “'+place(made.grant.name)+'”',{tabindex:'-1'}),text('Copy it now. Another button on this page takes this box away, and then nobody can see the secret again, not even this app. Until then the page shows nothing new.'));
    b.setAttribute('data-once','');b.classList.add('comms-secret');
    const line=node('input',null,{type:'text',readonly:'','aria-label':FIXED.secret,autocomplete:'off',spellcheck:'false'}), whole=node('textarea',null,{readonly:'',rows:'12','aria-label':FIXED.settings,autocomplete:'off',spellcheck:'false'});
    line.value=made.secret;whole.value=made.settings;
    const copy=(el,what)=>()=>{
      el.focus();el.select();
      let done=false;
      try{done=doc.execCommand('copy');}catch{}
      say(done?what+' is on the clipboard, where other programs can read it. Copy something else when you are done.':'It could not be copied. It is selected: press Ctrl+C, or Command+C on a Mac.');
    };
    b.append(field('The secret',line),row(button(FIXED.copySecret,copy(line,'The secret'),true)),
      field('The text for the client’s settings, with the secret in it',whole),
      text('A client that starts programs over standard input and output takes this text in its settings. It names the places where this app and this world are now, so it has to be changed when either is moved.',true),
      row(button(FIXED.copySettings,copy(whole,'The text')),button(FIXED.away,()=>act(async()=>{say('The secret is put away.');}))));
    return b;
  }

  out.append(node('h3','What they did'),node('h4','Suggestions that wait for you ('+desk.waiting.length+')'));
  if(!desk.waiting.length)out.append(text('Nothing is waiting.',true));
  // The same name as in the Approval Office: who, what, and the start of the proposal's own id.
  const title=x=>who(x)+'’s proposal of '+x.what+' ('+x.id.slice(0,8)+')';
  for(const x of desk.waiting){
    const decide=(word,decision,main)=>press(x.id,decision,PROPOSAL[decision](title(x)),()=>act(async()=>{say((await call('harnessMcpDecide',x.id,decision,x.mark)).ending);}),main);
    out.append(box(node('strong',who(x)+' proposes '+x.what),text('This is text written by an outside client, a program you let in. Nothing has been changed. · sent '+when(x.at),true),
      ...x.fields.flatMap(f=>f.long?[text(f.label+':',true),node('pre',f.text,{class:'comms-sent',tabindex:'0',role:'group','aria-label':f.label+' of '+title(x),'data-at':x.id+' '+f.label})]:[text(f.label+': '+f.text)]),
      ...(x.hidden?[text(x.hidden+(x.hidden===1?' character in it does not show, or shows as something else. It is':' characters in it do not show, or show as something else. They are')+' printed here as \\u{…} codes, and would be kept as sent.')]:[]),
      ...(x.why?[text(x.why)]:[]),
      row(...(x.canApprove?[decide('Approve','approve',true)]:[]),decide('Deny','deny'))));
  }
  if(desk.decided.length)out.append(fold('decided',FIXED.decided+' ('+desk.decided.length+')',list(desk.decided.map(r=>when(r.decidedAt??r.at)+' · '+who(r)+' proposed '+r.summary+' · '+r.ending))));
  out.append(node('h4','Calls'));
  if(!desk.calls.length)out.append(text('No client has called yet.',true));
  else{
    const said=c=>when(c.at)+' · '+(named.get(c.grantId)??place(c.grantName??'an access'))+' · '+c.tool.replaceAll('_',' ')+' · '+OUTCOME[c.outcome]+(c.projectId?' · '+(projects.has(c.projectId)?'project “'+projects.get(c.projectId)+'”':'a project that is not there any more'):'')+(c.bytes?' · '+size(c.bytes):'');
    out.append(text('Newest first. What was asked and what was answered is not kept, only that it was.',true),list(desk.calls.slice(0,CALLS).map(said)));
    if(desk.calls.length>CALLS)out.append(fold('older',FIXED.older+' ('+(desk.kept>desk.calls.length?'the newest '+(desk.calls.length-CALLS)+' of '+(desk.kept-CALLS):desk.calls.length-CALLS)+')',list(desk.calls.slice(CALLS).map(said))));
  }

  out.append(node('h3','Connections'),text('What this app works with, what is set up, and what is missing for the rest. It is worked out from this world and this computer each time you look; nothing is asked over the network.',true));
  for(const group of new Set(links.items.map(i=>i.group))){
    out.append(node('h4',group));
    for(const i of links.items.filter(x=>x.group===group))out.append(box(node('strong',i.name+' · '+links.states[i.state]),text(i.now),...(i.blocker?[text('Missing: '+i.blocker,true)]:[]),
      // The entry about outside clients points to this page, which is open.
      ...(i.where&&i.where.panel!=='comms'&&hasPanel(i.where.panel)?[row(press(i.id,'open','Open '+i.where.label+' for '+i.name,()=>open(i.where.panel)))]:[])));
  }
  // The old page is still on the screen here. When the keyboard is on one of its controls, the same
  // control of the new page gets it, once that page is there and nothing else has taken it.
  const from=doc?.activeElement?.closest?.('.comms [data-at]')?.getAttribute('data-at');
  // How far each text of a client was read stays too, under the proposal's id: whoever keeps calling must
  // not be able to send the owner back to the start of what is to be decided.
  const read=new Map([...(doc?.querySelectorAll?.('.comms .comms-sent')??[])].filter(e=>e.scrollTop>0).map(e=>[e.getAttribute('data-at'),e.scrollTop]));
  if(read.size)setTimeout(()=>{for(const e of out.querySelectorAll('.comms-sent'))if(read.has(e.getAttribute('data-at')))e.scrollTop=read.get(e.getAttribute('data-at'));},0);
  if(from)setTimeout(()=>{
    const now=doc.activeElement;
    if(out.isConnected&&(!now||now===doc.body))[...out.querySelectorAll('[data-at]')].find(e=>e.getAttribute('data-at')===from)?.focus();
  },0);
  return out;
}
