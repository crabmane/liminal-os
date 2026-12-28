// Executive Headquarters: the organization this world runs as. Everything shown is what the
// harness holds for the active world. Every figure is the owner's own entry: a KPI is not a
// measurement and a budget is a plan. Nothing on this screen starts work or grants anything.
import { nameAll } from './names.mjs';
const SECTIONS=[
  ['objective','Objectives','What the organization is trying to reach.'],
  ['product','Products and services','What it offers.'],
  ['customer','Target customers','Who it is for.'],
  ['brand','Brand guidelines','How it sounds and looks.'],
  ['procedure','Operating procedures','How recurring work is done.'],
  ['policy','Policies','Rules the organization keeps.'],
  ['kpi','KPIs','Your own readings, with the day you read them. The app does not measure these yet.'],
  ['budget','Budgets','A plan in tokens, money or both. It does not pause work yet.'],
];
const CHOICES={state:['open','met','dropped'],type:['product','service'],aspect:['voice','visual','naming','other'],period:['month','quarter','year','total']};
// The fields each kind keeps beside its title and text: [key, caption, how it is typed].
const FIELDS={
  objective:[['state','State','choice'],['due','Due date','date']],
  product:[['type','Kind','choice'],['price','Price','line']],
  customer:[['segment','Segment','line']],
  brand:[['aspect','Covers','choice']],
  procedure:[],policy:[],
  kpi:[['target','Target','number'],['unit','Unit','line'],['current','Current value','number'],['asOf','Read on','date']],
  budget:[['period','Period','choice'],['tokens','Tokens','number'],['amount','Amount, in minor units such as cents','number'],['currency','Currency, such as USD','line']],
};

export async function hqPanel(ctx){
  const {call,act,say,open,node,button,row,text,box}=ctx;
  const org=await call('harnessOrg'), state=await call('harnessState');
  const out=node('section',null,{class:'hq'});
  const field=(name,el)=>{const label=node('label');label.append(node('span',name),el);return label;};
  const line=(caption,max,value)=>{const el=node('input',null,{type:'text',maxlength:max,'aria-label':caption});el.value=value??'';return el;};
  const area=(caption,max,value)=>{const el=node('textarea',null,{maxlength:max,rows:3,'aria-label':caption});el.value=value??'';return el;};
  const select=(caption,items,value)=>{
    const s=node('select',null,{'aria-label':caption});
    for(const [v,label] of items)s.append(node('option',label,{value:v,...(v===(value??items[0][0])?{selected:''}:{})}));
    return s;
  };
  const chosen=s=>[...s.querySelectorAll('option')].find(o=>o.selected)?.getAttribute('value')??s.value??'';
  const names=list=>Object.fromEntries((list??[]).map(x=>[x.id,x.name]));
  const departments=names(state.departments), projects=names(state.projects);

  if(!org.founded){
    const name=line('Organization name',org.limits.name), mission=area('Mission',org.limits.mission);
    const tagline=line('Tagline',org.limits.tagline), emblem=select('Emblem',[['','No emblem'],...org.emblems.map(e=>[e,e])]);
    const found=button('Found organization',()=>act(async()=>{
      const v=await call('harnessOrgFound',{name:name.value,mission:mission.value,identity:{tagline:tagline.value,emblem:chosen(emblem)}});
      say(v.name+' founded.');
    }),true,true);
    name.addEventListener('input',()=>{found.disabled=!name.value.trim();});
    out.append(node('h3','This world has no organization yet'),
      text('Give this world its organization. It keeps its own agents, departments, projects, memory and files, apart from every other world.',true),
      box(field('Name',name),field('Mission',mission),field('Tagline',tagline),field('Emblem',emblem),row(found)),
      text('Founding hires no one, starts no work and grants no permission.',true));
    return out;
  }

  const plaque=node('div',null,{class:'hq-plaque'});
  plaque.append(node('strong',org.name),node('span',[org.identity.emblem,org.identity.tagline].filter(Boolean).join(' · ')||'Executive Headquarters'));
  if(org.identity.color)plaque.style.borderColor=org.identity.color;
  out.append(plaque);
  if(org.mission)out.append(text(org.mission));
  out.append(text(org.counts.agents+' agent(s) · '+org.counts.departments+' department(s) · '+org.counts.projects+' project(s)',true),
    row(button('HR Department',()=>open('hr')),button('Command Mode',()=>open('command')),button('Treasury',()=>open('treasury')),button('Worlds',()=>open('worlds'))));

  const name=line('Organization name',org.limits.name,org.name), mission=area('Mission',org.limits.mission,org.mission);
  const tagline=line('Tagline',org.limits.tagline,org.identity.tagline), emblem=select('Emblem',[['','No emblem'],...org.emblems.map(e=>[e,e])],org.identity.emblem??'');
  const color=line('Colour, written #rrggbb',7,org.identity.color);
  const profile=node('details',null,{class:'hq-edit'});
  profile.append(node('summary','Edit profile'),box(field('Name',name),field('Mission',mission),field('Tagline',tagline),field('Emblem',emblem),field('Colour',color),
    row(button('Save profile',()=>act(async()=>{
      const v=await call('harnessOrgUpdate',{name:name.value,mission:mission.value,identity:{tagline:tagline.value,emblem:chosen(emblem),color:color.value.trim()}},org.revision);
      say('Saved '+v.name+'.');
    }),true))));
  out.append(profile);

  // Two records may share a title. Each keeps a control name of its own for as long as it exists,
  // archived or not, and none takes a name this page uses itself ("Edit profile", "Save new kpi").
  const named=nameAll([...org.records,...org.archived],{reserved:['profile',...SECTIONS.map(([kind])=>'new '+kind)]});
  // One small form per kind. read() returns what the harness will check again.
  const form=(kind,record)=>{
    // Every control on the page gets its own name: "New kpi Target", "On time: Target".
    const data=record?.data??{}, tag=record?named.get(record.id)+': ':'New '+kind+' ';
    const title=line(tag+'title',org.limits.title,record?.title), body=area(tag+'text',org.limits.body,record?.body);
    const inputs=FIELDS[kind].map(([key,caption,how])=>{
      const el=how==='choice'?select(tag+caption,CHOICES[key].map(c=>[c,c]),data[key])
        :node('input',null,{type:how==='line'?'text':how,'aria-label':tag+caption,...(how==='number'?{step:'any'}:{})});
      if(how!=='choice')el.value=data[key]??'';
      return [key,caption,how,el];
    });
    const department=select(tag+'department',[['','No department'],...Object.entries(departments)],record?.departmentId??'');
    const project=select(tag+'project',[['','No project'],...Object.entries(projects)],record?.projectId??'');
    const read=()=>{
      const d={};
      for(const [key,,how,el] of inputs){
        const raw=how==='choice'?chosen(el):el.value.trim();
        if(raw==='')continue;
        d[key]=how==='number'?Number(raw):raw;
      }
      return {title:title.value,body:body.value,data:d,departmentId:chosen(department)||null,projectId:chosen(project)||null};
    };
    return {read,fields:[field('Title',title),...inputs.map(([,caption,,el])=>field(caption,el)),field('Text',body),field('Department',department),field('Project',project)]};
  };
  const summary=r=>[...FIELDS[r.kind].filter(([key])=>r.data[key]!==undefined).map(([key,caption])=>caption+': '+r.data[key]),
    r.departmentId?'Department: '+(departments[r.departmentId]??'unknown'):'',r.projectId?'Project: '+(projects[r.projectId]??'unknown'):''].filter(Boolean).join(' · ');

  for(const [kind,label,note] of SECTIONS){
    const list=org.records.filter(r=>r.kind===kind);
    out.append(node('h3',label+' ('+list.length+')'),text(note,true));
    for(const r of list){
      const edit=form(kind,r), editor=node('details'), name=named.get(r.id);
      editor.append(node('summary','Edit '+name),box(...edit.fields,row(button('Save '+name,()=>act(async()=>{
        await call('harnessOrgRecordUpdate',r.id,edit.read(),r.revision);say('Saved.');
      }),true))));
      const card=box(node('strong',r.title),...(summary(r)?[text(summary(r),true)]:[]),...(r.body?[text(r.body)]:[]),editor,
        row(button('Archive '+name,()=>act(async()=>{await call('harnessOrgRecordArchive',r.id,r.revision,true);say('Archived. It is kept under Archived records.');}))));
      card.classList?.add('hq-record');
      out.append(card);
    }
    const add=form(kind), adder=node('details',null,{class:'hq-add'});
    adder.append(node('summary','Add to '+label.toLowerCase()),box(...add.fields,row(button('Save new '+kind,()=>act(async()=>{
      const r=await call('harnessOrgRecordAdd',{kind,...add.read()});say('Saved "'+r.title+'".');
    }),true))));
    out.append(adder);
  }

  if(org.archived.length){
    const shelf=node('details',null,{class:'hq-archived'});
    shelf.append(node('summary','Archived records ('+org.archived.length+')'));
    for(const r of org.archived)shelf.append(box(node('strong',r.title),text(r.kind,true),
      row(button('Restore '+named.get(r.id),()=>act(async()=>{await call('harnessOrgRecordArchive',r.id,r.revision,false);say('Restored.');})))));
    out.append(shelf);
  }
  return out;
}
