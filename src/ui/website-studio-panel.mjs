// Safe DOM approximation of the static export. The generated HTML is never executed here.
import {THEMES} from '../core/website-template.mjs';
export function websiteStudioPanel({call,say,node,button,row,text,box}){
  const section=node('section',null,{'aria-label':'Website Studio'}),body=node('div');
  const open=button('Open Website Studio',async()=>{
    open.disabled=true;
    try{const v=await call('harnessWebsiteList');if(section.isConnected)mount(v);}
    catch(e){if(section.isConnected)say(e.message);}
    finally{open.disabled=false;}
  });
  section.append(node('h3','Web Development Studio · Local website draft'),
    text('Enter your own business copy. Create a single-page static English draft, with no JavaScript, form, external links or tracking. The call-to-action is informational text only; nothing is published.',true),open,body);
  function mount(v){
    if(v.reason){body.replaceChildren(text(v.reason,true));return;}
    if(!v.projects.length){body.replaceChildren(text('No existing project. Create one from Command Mode first.',true));return;}
    const project=node('select',null,{'aria-label':'Website project'}),theme=node('select',null,{'aria-label':'Website theme'});
    for(const [i,p] of v.projects.entries())project.append(node('option',p.name,{value:p.id,selected:i===0}));
    for(const [i,t] of Object.keys(THEMES).entries())theme.append(node('option',t==='sea-glass'?'Sea glass':'Warm concrete',{value:t,selected:i===0}));
    const field=(label,max)=>node('input',null,{'aria-label':label,maxlength:max});
    const name=field('Business name',100),headline=field('Website headline',140),description=field('Business description',500),cta=field('Next steps text',160);
    const services=Array.from({length:5},(_,i)=>field('Service '+(i+1),120));
    const label=(s,x)=>{const l=node('label');l.append(node('span',s),x);return l;};
    const output=node('div',null,{role:'status','aria-live':'polite'}),content=node('div');
    const controls=[project,theme,name,headline,description,cta,...services];let busy=false,draft=null;
    const current=()=>section.isConnected&&body.contains(project);
    const sync=()=>{if(!current())return;open.disabled=busy;for(const x of controls)x.disabled=busy;preview.disabled=busy;save.disabled=busy||!draft;};
    const clear=()=>{draft=null;content.replaceChildren();output.replaceChildren();sync();};
    const preview=button('Preview local website',async()=>{
      if(busy||!current())return;
      clear();busy=true;sync();
      try{
        const p=await call('harnessWebsitePreview',v.worldId,v.scope,{projectId:project.value,businessName:name.value,headline:headline.value,description:description.value,cta:cta.value,services:services.map(s=>s.value??'').filter(s=>s!==''),theme:theme.value});
        if(!current())return;
        draft=p;output.replaceChildren(text('Exact local HTML · '+p.bytes+' bytes · SHA-256 '+p.sha256),text('New '+p.file+' in '+p.projectName+'. Visual approximation only; native browser and accessibility audits not performed.',true));
        const f=p.fields,t=Object.hasOwn(THEMES,f.theme)?THEMES[f.theme]:THEMES['sea-glass'];
        const card=node('div',null,{'aria-label':'Website visual preview',style:'background:'+t.background+';color:'+t.ink+';padding:1rem;overflow-wrap:anywhere;border-radius:1rem'});
        const panelStyle='background:'+t.surface+';color:'+t.ink+';padding:1rem;margin:.5rem 0;border-radius:.5rem';
        card.append(node('p',f.businessName,{style:'font-weight:700;color:'+t.accent}),
          node('div',null,{style:panelStyle}),
          node('div',null,{style:panelStyle}),
          node('div',null,{style:'background:'+t.accent+';color:#fff;padding:1rem;border-radius:.5rem'}));
        card.children[1].append(node('h4',f.headline),node('p',f.description,{style:'color:'+t.muted}));
        const ul=node('ul');for(const x of f.services)ul.append(node('li',x));
        card.children[2].append(node('h4','Services'),ul);
        card.children[3].append(node('h4','Next steps'),node('p',f.cta));
        const literal=node('pre',p.text,{tabindex:0,'aria-label':'Exact website HTML',style:'white-space:pre-wrap;overflow-wrap:anywhere;max-height:20rem;overflow:auto'});
        const details=node('details');details.append(node('summary','Inspect exact HTML source'),literal);
        content.replaceChildren(card,details);
      }catch(e){if(current())output.replaceChildren(text(e.message,true));}
      finally{busy=false;sync();}
    });
    const save=button('Create new website draft…',async()=>{
      if(busy||!draft||!current())return;
      const ticket=draft.ticket;busy=true;sync();
      try{
        const r=await call('harnessWebsiteSave',v.worldId,v.scope,ticket);
        if(!current())return;
        draft=null;content.replaceChildren();
        output.replaceChildren(text(r?'Saved verified '+r.file+' · '+r.bytes+' bytes · SHA-256 '+r.sha256+'. Local project workspace only; nothing published.':'Website export cancelled. No file created.',true));
        if(r)say('Verified local website draft created.');
      }catch(e){if(current()){clear();output.replaceChildren(text(e.message,true));}}
      finally{busy=false;sync();}
    },true,true);
    for(const x of controls)x.addEventListener(x.tagName==='SELECT'?'change':'input',clear);
    body.replaceChildren(text((v.omitted?'Project list capped at 100. ':'')+'Use only verified owner-provided copy and one to five service labels. Do not include sensitive details or credentials. Export creates the fixed new website-draft.html in the project, never replacing an existing file.',true),
      label('Website project',project),label('Theme',theme),label('Business name',name),label('Headline',headline),label('Description',description),
      ...services.map((s,i)=>label('Service '+(i+1)+(i===0?' (required)':' (optional)'),s)),label('Next steps (informational text only)',cta),
      row(preview,save),output,content);
    sync();
  }
  return section;
}
