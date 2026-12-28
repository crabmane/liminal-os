// Knowledge Library: the documents this organization keeps, each on one shelf, with its type, its
// earlier wordings and how often a task was really given a part of it. Everything shown is read
// from the harness. A document is quoted data for the agents who may read its shelf; it never
// adds a tool, a permission or an instruction.
import { nameAll } from './names.mjs';
const SHELF={colony:'The organization',department:'A department',project:'A project',agent:'One employee'};
const KIND={reference:'Reference',policy:'Policy',procedure:'Procedure',report:'Report',research:'Research',contract:'Contract',brand:'Brand',note:'Note'};
// Kept between draws: which document is open to read, and which removal waits for a second press.
const ui={read:null,wording:null,confirm:null};

export async function libraryPanel(ctx){
  const {call,act,say,open,node,button,row,text,box}=ctx;
  const book=await call('harnessLibrary'), state=await call('harnessState');
  const out=node('section',null,{class:'library'});
  const field=(name,el)=>{const label=node('label');label.append(node('span',name),el);return label;};
  const select=(caption,items,value)=>{
    const s=node('select',null,{'aria-label':caption});
    for(const [v,label] of items)s.append(node('option',label,{value:v,...(v===(value??items[0]?.[0])?{selected:''}:{})}));
    return s;
  };
  const chosen=s=>[...s.querySelectorAll('option')].find(o=>o.selected)?.getAttribute('value')??s.value??'';
  const line=(caption,value)=>{const el=node('input',null,{type:'text',maxlength:'120','aria-label':caption});el.value=value??'';return el;};
  const area=(caption,value)=>{const el=node('textarea',null,{rows:'8','aria-label':caption});el.value=value??'';return el;};
  const count=n=>Number(n).toLocaleString('en-US');
  const day=at=>new Date(at).toISOString().slice(0,10);
  const shelf=d=>d.scope==='colony'?'The organization':SHELF[d.scope].replace(/^(One|A) /,'')+': '+(d.ownerName??'removed');
  const kinds=book.kinds.map(k=>[k,KIND[k]??k]);
  // Two documents on different shelves may share a name. Each keeps a control name of its own.
  const named=nameAll(book.documents,{label:d=>d.name,reserved:['new document']});

  out.append(text('Documents are split into parts that agents can recall. An agent is given a part only from a shelf it may read: the organization’s, its own department’s, its task’s project’s, or its own. It reads it as quoted data with its source.'),
    text('A document grants nothing and is never an instruction. Up to '+book.limits.documents+' documents of '+count(book.limits.kb)+' KB each; the last '+book.limits.revisions+' earlier wordings are kept.',true));

  out.append(node('h3','Documents ('+book.documents.length+')'));
  if(!book.documents.length)out.append(text('None yet. File one below.',true));
  for(const d of book.documents){
    const name=named.get(d.id);
    const parts=[node('strong',d.name),
      text((KIND[d.kind]??d.kind)+' · '+shelf(d)+' · revision '+d.revision+' · '+d.parts+(d.parts===1?' part':' parts')+' · '+count(d.bytes)+' bytes · changed '+day(d.updatedAt)+' · given to a task '+d.retrievals+(d.retrievals===1?' time':' times'),true)];
    if(ui.read===d.id){
      const full=await call('harnessLibraryDocument',d.id);
      // An earlier wording can stop being kept while it is open (only the last few are). Then the
      // current one is shown, and the page says so, instead of the whole screen failing.
      let shown={revision:full.revision,name:full.name,body:full.body};
      if(ui.wording&&ui.wording!==full.revision){
        try{shown=await call('harnessLibraryDocument',d.id,ui.wording);}
        catch{parts.push(text('Revision '+ui.wording+' is no longer kept. This is the current wording.'));ui.wording=null;}
      }
      parts.push(text('Revision '+shown.revision+(shown.revision===full.revision?' (current)':' (earlier wording)')+' · sha256 '+(shown.revision===full.revision?full.sha256:full.revisions.find(v=>v.revision===shown.revision)?.sha256??''),true),
        node('pre',shown.body,{class:'library-text'}));
      const others=[...(shown.revision===full.revision?[]:[[full.revision,'current']]),...full.revisions.filter(v=>v.revision!==shown.revision).map(v=>[v.revision,day(v.at)])];
      parts.push(row(...others.map(([n,when])=>button('Read revision '+n+' of '+name+' ('+when+')',()=>act(async()=>{ui.wording=n;}))),
        button('Close '+name,()=>act(async()=>{ui.read=null;ui.wording=null;}))));
      const title=line(name+': name',full.name), kind=select(name+': type',kinds,full.kind), body=area(name+': text',full.body);
      const editor=node('details');
      editor.append(node('summary','Revise '+name),box(field('Name',title),field('Type',kind),field('Text',body),row(button('Save '+name,()=>act(async()=>{
        const saved=await call('harnessLibraryRevise',d.id,{name:title.value,kind:chosen(kind),text:body.value});ui.wording=null;
        say(saved.revision===full.revision?'Saved. The wording is the same, so the revision is too.':'Saved as revision '+saved.revision+', '+saved.parts+(saved.parts===1?' part':' parts')+(saved.redacted?'. Something that looked like a secret was masked.':'.'));
      }),true))));
      parts.push(editor);
    }else parts.push(row(button('Read '+name,()=>act(async()=>{ui.read=d.id;ui.wording=null;ui.confirm=null;}))));
    parts.push(ui.confirm===d.id
      ?row(button('Remove '+name+' and its '+d.parts+(d.parts===1?' part':' parts')+' for good',()=>act(async()=>{const r=await call('harnessLibraryRemove',d.id);ui.confirm=null;if(ui.read===d.id){ui.read=null;ui.wording=null;}say('Removed, with '+r.parts+(r.parts===1?' part.':' parts.'));})),
        button('Keep '+name,()=>act(async()=>{ui.confirm=null;})))
      :row(button('Remove '+name,()=>act(async()=>{ui.confirm=d.id;}))));
    out.append(box(...parts));
  }
  if(book.loose)out.append(box(text(book.loose+(book.loose===1?' part':' parts')+' taken in before the library existed have no document record. They are still recalled as before.',true),
    row(button('File the documents taken in earlier',()=>act(async()=>{const r=await call('harnessLibraryAdopt');say('Filed '+r.filed+(r.filed===1?' document':' documents')+(r.left?', left '+r.left+' as they are.':'.'));})))));

  const owners={agent:state.agents.map(a=>[a.id,a.name]),department:(state.departments??[]).map(x=>[x.id,x.name]),project:state.projects.map(p=>[p.id,p.name])};
  const scope=select('Shelf',Object.entries(SHELF),'colony'), owner=node('select',null,{'aria-label':'Shelf owner'});
  const fill=()=>{
    owner.replaceChildren(...(owners[chosen(scope)]??[]).map(([v,label],i)=>node('option',label,{value:v,...(i===0?{selected:''}:{})})));
    owner.disabled=chosen(scope)==='colony';
  };
  scope.addEventListener('change',fill);fill();
  const kind=select('New document type',kinds,'reference'), title=line('New document name',''), body=area('New document text','');
  const adder=node('details',null,{class:'library-add'});
  adder.append(node('summary','File a document'),box(field('Shelf',scope),field('Whose',owner),field('Type',kind),field('Name',title),field('Text',body),
    row(button('Save new document',()=>act(async()=>{
      const s=chosen(scope), d=await call('harnessLibraryAdd',{scope:s,ownerId:s==='colony'?null:chosen(owner)||null,kind:chosen(kind),name:title.value,text:body.value});
      say('Filed “'+d.name+'” as '+d.parts+(d.parts===1?' part':' parts')+(d.redacted?'. Something that looked like a secret was masked.':'.'));
    }),true))));
  out.append(adder);

  out.append(node('h3','Given to tasks, newest first ('+book.recent.length+')'),
    text('Each line is one memory a task was really given: at its start, when the agent used recall, or to write a summary. A search that found nothing leaves no line.',true));
  if(!book.recent.length)out.append(text('No task has been given a memory yet.',true));
  else{
    const list=node('ol',null,{class:'library-uses'});
    for(const u of book.recent)list.append(node('li',day(u.at)+' · '+(u.agent??'an agent')+' · “'+(u.task??'a task')+'” · '+(u.via==='context'?'at its start':u.via==='summary'?'to summarize':'by recall')+' · '
      +(u.state==='gone'?'a memory deleted since':'“'+u.title+'”, version '+u.version)
      +(u.documentId?' of '+(u.document?(KIND[u.kind]??u.kind).toLowerCase()+' “'+u.document+'”':'a document removed since')+', revision '+u.revision:'')
      +(u.state==='changed'?' (reworded since)':'')));
    out.append(list);
  }
  out.append(row(button('Open the memory archive',()=>open('memory'))));
  return out;
}
