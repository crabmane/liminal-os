// Training Academy: standing instructions the owner writes, which later tasks are given to read.
// Everything listed is what the harness holds, with how many tasks each was really given to.
// Nothing here trains or tunes a model, and nothing here changes what an agent may do.
import { nameAll } from './names.mjs';
const SCOPE={agent:'One agent',department:'A department',project:'A project',colony:'Everyone'};
const KIND={instruction:'Instruction',procedure:'Procedure',correction:'Correction'};

export async function academyPanel(ctx){
  const {call,act,say,open,node,button,row,text,box}=ctx;
  const book=await call('harnessAcademy'), state=await call('harnessState');
  const out=node('section',null,{class:'academy'});
  const field=(name,el)=>{const label=node('label');label.append(node('span',name),el);return label;};
  const select=(caption,items,value)=>{
    const s=node('select',null,{'aria-label':caption});
    for(const [v,label] of items)s.append(node('option',label,{value:v,...(v===(value??items[0]?.[0])?{selected:''}:{})}));
    return s;
  };
  const chosen=s=>[...s.querySelectorAll('option')].find(o=>o.selected)?.getAttribute('value')??s.value??'';
  const line=(caption,max,value)=>{const el=node('input',null,{type:'text',maxlength:max,'aria-label':caption});el.value=value??'';return el;};
  const area=(caption,max,value)=>{const el=node('textarea',null,{maxlength:max,rows:4,'aria-label':caption});el.value=value??'';return el;};
  // Two instructions may share a title, and one agent may have several corrections. Each keeps a
  // control name of its own for as long as it exists, retired or already used, and none takes the
  // name of this page's own "Save instruction".
  const named=nameAll([...book.instructions,...book.retired],{reserved:['instruction']});
  const asked=nameAll(book.corrections,{id:c=>c.reviewId,label:c=>'Make this a standing instruction for '+c.agentName,made:c=>c.at});
  const whom=x=>x.scope==='colony'?'Everyone':SCOPE[x.scope].replace(/^(One|A) /,'')+': '+(x.ownerName??'removed');

  out.append(text('Agents read these at the start of each task. That is how a correction sticks: by reading, every time.'),
    text('No model is trained or tuned here, and an instruction cannot change a tool, an approval or an autonomy level.',true));

  out.append(node('h3','Standing instructions ('+book.instructions.length+')'));
  if(!book.instructions.length)out.append(text('None yet. Write one below, or turn a correction from a review into one.',true));
  for(const x of book.instructions){
    const name=named.get(x.id), title=line(name+': title',book.limits.title,x.title), body=area(name+': words',book.limits.body,x.body);
    const editor=node('details');
    editor.append(node('summary','Reword '+name),box(field('Title',title),field('Words',body),row(button('Save '+name,()=>act(async()=>{
      const saved=await call('harnessAcademyUpdate',x.id,{title:title.value,body:body.value},x.version);say('Saved as version '+saved.version+'. Earlier tasks keep the wording they were given.');
    }),true))));
    out.append(box(node('strong',x.title),text(KIND[x.kind]+' · for '+whom(x)+' · version '+x.version+' · given to '+x.uses+' task(s)',true),text(x.body),editor,
      row(button('Retire '+name,()=>act(async()=>{await call('harnessAcademyRetire',x.id,x.version,true);say('Retired. No further task is given it.');})))));
  }

  // Who an instruction is for decides which list of owners is offered.
  const owners={agent:state.agents.map(a=>[a.id,a.name]),department:(state.departments??[]).map(d=>[d.id,d.name]),project:(state.projects??[]).map(p=>[p.id,p.name])};
  const scope=select('Instruction is for',book.scopes.map(s=>[s,SCOPE[s]]),'colony'), kind=select('Instruction kind',book.kinds.filter(k=>k!=='correction').map(k=>[k,KIND[k]]));
  const owner=node('select',null,{'aria-label':'Instruction owner'});
  const fill=()=>{
    owner.replaceChildren(...(owners[chosen(scope)]??[]).map(([v,label],i)=>node('option',label,{value:v,...(i===0?{selected:''}:{})})));
    owner.disabled=chosen(scope)==='colony';
  };
  scope.addEventListener('change',fill);
  fill();
  const title=line('New instruction title',book.limits.title), body=area('New instruction words',book.limits.body);
  const adder=node('details',null,{class:'academy-add'});
  adder.open=!book.instructions.length;
  adder.append(node('summary','Write an instruction'),box(field('For',scope),field('Which one',owner),field('Kind',kind),field('Title',title),field('Words',body),
    row(button('Save instruction',()=>act(async()=>{
      const s=chosen(scope), x=await call('harnessAcademyAdd',{scope:s,ownerId:s==='colony'?null:chosen(owner)||null,kind:chosen(kind),title:title.value,body:body.value});
      say('Saved "'+x.title+'". Tasks started from now on are given it.');
    }),true))));
  out.append(adder);

  const open_=book.corrections.filter(c=>!c.instructionId);
  out.append(node('h3','Corrections from reviews ('+open_.length+')'),text('Corrections you wrote in a personnel file. One press makes it a standing instruction for that agent.',true));
  for(const c of open_)out.append(box(node('strong',c.agentName),text(c.note),
    row(button(asked.get(c.reviewId),()=>act(async()=>{const x=await call('harnessAcademyFromReview',c.reviewId);say('Saved "'+x.title+'" for '+c.agentName+'.');}),true))));

  if(book.retired.length){
    const shelf=node('details',null,{class:'academy-retired'});
    shelf.append(node('summary','Retired instructions ('+book.retired.length+')'));
    for(const x of book.retired)shelf.append(box(node('strong',x.title),text(KIND[x.kind]+' · for '+whom(x)+' · given to '+x.uses+' task(s)',true),text(x.body),
      row(button('Switch on '+named.get(x.id),()=>act(async()=>{await call('harnessAcademyRetire',x.id,x.version,false);say('Switched on. Tasks started from now on are given it.');})))));
    out.append(shelf);
  }
  out.append(row(button('HR Department',()=>open('hr')),button('Memory Archive',()=>open('memory'))));
  return out;
}
