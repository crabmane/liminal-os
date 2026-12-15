// Construction in the wing the walker stands in: one building per generated wing. Every
// building opens a real part of the app; nothing here simulates work. `buildings` is the
// app's map of "cx:cy" -> building, `onChange(cx, cy, building|null)` reports a change and
// `onOpen(building)` opens what the building stands for.
import { locate, inFootprint } from './world.mjs';

export function constructionBox({node,button,row,text,box,world,call,buildings,onChange,onOpen}) {
  let at=null, catalog=null, revision=0;
  const status=node('p',null,{'aria-live':'polite'});
  const kind=node('select',null,{id:'build-kind','aria-label':'Building to put up'});
  const project=node('select',null,{id:'build-project','aria-label':'Project for the lab'});
  const about=text('',true);
  const pick=(select,value)=>{for(const o of select.children)if(o.value===value)o.selected=true;};
  const info=()=>catalog?.find((c)=>c.kind===kind.value);
  const here=()=>at&&buildings.get(at.cx+':'+at.cy);
  const lock=(on)=>{for(const el of [kind,project,build,demolish,enter])el.disabled=on;};
  const act=async(work)=>{
    const started=revision, spot=at;
    lock(true);
    try{await work(spot);}catch(error){if(started===revision)status.textContent=error.message;}
    finally{if(started===revision){lock(false);show();}}
  };
  const build=button('Build here',()=>act(async(spot)=>{
    const b=await call('build',world.seed,[spot.cx,spot.cy],{kind:kind.value,projectId:project.value||null});
    onChange(spot.cx,spot.cy,b);status.textContent='Built a '+b.label+'.';
  }));
  const demolish=button('Demolish',()=>act(async(spot)=>{
    await call('demolish',world.seed,[spot.cx,spot.cy]);
    onChange(spot.cx,spot.cy,null);status.textContent='Demolished. The wing is back to how the seed made it.';
  }),true);
  const enter=button('Open',()=>{const b=here();if(b)onOpen(b);});
  const projectLine=row(node('label','Project',{for:'build-project'}),project);
  const plan=box(node('label','Building',{for:'build-kind'}),row(kind,build),projectLine,about);
  const standing=box(text(''),row(enter,demolish));
  kind.addEventListener('change',()=>{show();if(info()?.needsProject)void loadProjects();});
  const element=box(node('h3','Construction'),
    text('One building per wing. Each one opens a real tool, building costs nothing, and only what you build is saved: the wings come back from the seed.',true),
    plan,standing,status);
  element.id='construction';element.hidden=true;

  function show(){
    const b=here();
    standing.hidden=!b;plan.hidden=!!b||!catalog;
    if(b){
      const c=catalog?.find((x)=>x.kind===b.kind);
      standing.firstChild.textContent='This wing has a '+b.label+(b.status?' · '+b.status:'')+'. '+(c?.about??'');
      enter.textContent='Open '+b.label;
    }
    const lab=!!info()?.needsProject;
    projectLine.hidden=!lab;
    const onPlot=!!at&&inFootprint(at.x,at.y);
    about.textContent=onPlot?'You are standing on the building plot. Step off it to build.':info()?.about??'';
    build.disabled=(lab&&!project.value)||onPlot;
  }
  async function loadCatalog(){
    if(catalog)return;
    try{
      catalog=await call('buildingCatalog');
      kind.replaceChildren(...catalog.map((c)=>node('option',c.label,{value:c.kind})));
      pick(kind,catalog[0]?.kind);
    }catch(error){status.textContent=error.message;}
    show();
  }
  async function loadProjects(){
    try{
      const state=await call('harnessState');
      const was=project.value;
      project.replaceChildren(...(state.projects??[]).map((p)=>node('option',p.name,{value:p.id})));
      pick(project,(state.projects??[]).some((p)=>p.id===was)?was:state.projects?.[0]?.id);
      if(!project.children.length)status.textContent='Make a project in Command Mode first; a Project Lab shows one project.';
    }catch(error){status.textContent=error.message;}
    show();
  }
  function update([x,y]){
    const next=locate(x,y), plot=next&&!next.hub&&!next.hood?next:null;
    if(plot?.cx===at?.cx&&plot?.cy===at?.cy){at=plot;if(at)show();return;}
    revision++;at=plot;element.hidden=!at;status.textContent='';lock(false);
    if(at){void loadCatalog();show();}
  }
  return {element,update};
}
