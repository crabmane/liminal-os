// Plugin Store: plugins add agent tools (WebAssembly, run sandboxed), professions, workflow
// templates and colour themes. Everything shown is read from the harness; nothing is fetched
// from the internet. The catalog ships with the app; a plugin from a folder is installed behind
// a native confirmation that lists what it may do. State lives at module scope because every
// action re-renders the panel.
import { nameAll, heardAs } from './names.mjs';
const store={review:null,tryIn:{},tryOut:{},confirm:null};
const CHANGE={install:'Install',update:'Update',older:'Older than the installed version',installed:'Installed',conflict:'Different from the installed copy'};

function adds(c){
  return [...c.tools.map((t)=>'agent tool '+t.name),...c.professions.map((p)=>'profession '+p.name),
    ...c.workflowTemplates.map((w)=>'workflow template '+w.name),...c.themes.map((t)=>'theme '+t.name),...(c.cityBuildings??[]).map((b)=>'city building '+b.name)].join(', ')||'nothing';
}

export async function marketPanel({call,act,say,node,button,row,text}){
  const out=node('div',null,{class:'plugin-store'});
  out.append(text('Plugins add agent tools, professions, workflow templates and colour themes. A plugin tool is WebAssembly that runs in a separate process with no file, network or program access, and every agent call to one waits for your approval. Plugins come from the catalog shipped with the app or from a folder you choose; nothing is downloaded.',true));
  const v=await call('harnessPlugins');
  out.append(installedSection(v),catalogSection(v),themeSection(v));
  return out;

  function perms(list){
    const ul=node('ul',null,{class:'plugin-perms'});
    if(!list.length)ul.append(node('li','Nothing: it runs no code.'));
    for(const p of list)ul.append(node('li',p.text,{'data-permission':p.id}));
    return ul;
  }

  function installedSection(v){
    const s=node('section',null,{class:'plugins-installed'});
    s.append(node('h3','Installed ('+v.installed.length+')'));
    if(!v.installed.length)s.append(text('No plugins yet. Install one from the catalog below.',true));
    // A tool name may be in two plugins, and two plugins may share a name.
    const titles=nameAll(v.installed,{label:p=>p.name});
    for(const p of v.installed){
      const about=titles.get(p.id);
      const card=node('article',null,{class:'plugin-card','data-plugin':p.id,'data-enabled':p.enabled?'yes':'no'});
      card.append(node('h4',p.name+' '+p.version+(p.enabled?'':' (off)')),
        text(p.description,true),text('By '+p.author+' · '+p.license+' · from the '+(p.source==='catalog'?'catalog':'a folder')+' · adds '+adds(p.contributes),true));
      if(p.note)card.append(text(p.note,true));
      card.append(node('p','It may:',{class:'small muted'}),perms(p.permissions));
      const named=(control,words)=>heardAs(control,words+' '+about);
      const controls=[named(button(p.enabled?'Turn off':'Turn on',()=>act(async()=>{const r=await call('harnessPluginEnable',p.id,!p.enabled);say(r.name+' is '+(r.enabled?'on.':'off.'));}),!p.enabled),p.enabled?'Turn off':'Turn on')];
      const older=p.versions.filter((x)=>x.version!==p.version);
      for(const o of older)controls.push(heardAs(button('Roll back to '+o.version,()=>act(async()=>{const r=await call('harnessPluginRollback',p.id,o.version);say(r.name+' is back at '+r.version+(r.note?'. '+r.note:'.'));})),'Roll back to '+o.version+' of '+about));
      if(store.confirm===p.id)controls.push(heardAs(button('Remove '+p.name+' and its kept versions',()=>act(async()=>{store.confirm=null;await call('harnessPluginRemove',p.id);say('Removed '+p.name+'.');}),true),'Remove '+p.name+' and its kept versions'+(about===p.name?'':': '+about)),
        button('Keep it',()=>act(async()=>{store.confirm=null;})));
      else controls.push(named(button('Remove…',()=>act(async()=>{store.confirm=p.id;})),'Remove…'));
      card.append(row(...controls));
      if(p.enabled)for(const t of p.contributes.tools)card.append(trySection(p,t,about));
      s.append(card);
    }
    return s;
  }

  // The user can run a tool on some text; agents ask for each run in Command Mode.
  function trySection(p,t,about){
    const key=p.id+'/'+t.name, box=node('div',null,{class:'plugin-try','data-try':key});
    const area=node('textarea',null,{'aria-label':'Text for '+t.name+' of '+about,rows:'3',maxlength:'20000',placeholder:'Text to give '+t.name});
    area.value=store.tryIn[key]??'';
    area.addEventListener('input',()=>{store.tryIn[key]=area.value;});
    box.append(node('p','Try the tool '+t.name+': '+t.description,{class:'small'}),area,
      row(heardAs(button('Run '+t.name,()=>act(async()=>{
        try{const r=await call('harnessPluginTry',p.id,t.name,store.tryIn[key]??'');store.tryOut[key]={ok:true,text:r.text,ms:r.ms};}
        catch(e){store.tryOut[key]={ok:false,text:String(e.message||e)};}
      }),true),'Run '+t.name+' of '+about)));
    const r=store.tryOut[key];
    if(r)box.append(node('pre',(r.ok?'':'Not run: ')+r.text+(r.ok?'\n('+r.ms+' ms, sandboxed)':''),{class:'plugin-result','data-ok':r.ok?'yes':'no'}));
    return box;
  }

  function catalogSection(v){
    const s=node('section',null,{class:'plugins-catalog'});
    s.append(node('h3','Catalog'),text('Plugins shipped with LIMINAL OS '+v.app+' (plugin SDK '+v.sdk+'). Review what one adds and may do before you install it.',true));
    const named=nameAll(v.catalog,{id:c=>c.catalogId,label:c=>c.name??c.catalogId});
    for(const c of v.catalog){
      const card=node('article',null,{class:'plugin-card','data-catalog':c.catalogId});
      if(c.error){card.append(node('h4',c.catalogId),text('Not usable: '+c.error,true));s.append(card);continue;}
      card.append(node('h4',c.name+' '+c.version),text(c.description,true),text('By '+c.author+' · '+c.license+' · adds '+adds(c.contributes)+' · '+CHANGE[c.change],true));
      const can=(c.change==='install'||c.change==='update')&&c.compatible;
      if(!c.compatible)card.append(text('Needs LIMINAL OS '+c.compat.app+'.',true));
      if(store.review===c.catalogId){
        card.append(node('p','It may:',{class:'small muted'}),perms(c.permissions),
          c.permissionsAdded.length&&c.installed?text('This version also asks to: '+c.permissionsAdded.join(', ')+'. It installs turned off; turn it on to allow that.',true):text('Fingerprint '+c.digest.slice(0,16),true),
          row(button(c.change==='update'?'Update now':'Install now',()=>act(async()=>{store.review=null;const r=await call('harnessPluginInstall',c.catalogId,c.digest);say(r.name+' '+r.version+' installed'+(r.enabled?' and on.':'; it is off. '+(r.note??'')));}),true),
            button('Cancel',()=>act(async()=>{store.review=null;}))));
      }else if(can)card.append(row(heardAs(button((c.change==='update'?'Review update':'Review and install')+'…',()=>act(async()=>{store.review=c.catalogId;})),(c.change==='update'?'Review update':'Review and install')+'… '+named.get(c.catalogId))));
      s.append(card);
    }
    s.append(row(button('Install from a folder…',()=>act(async()=>{const r=await call('harnessPluginInstallFolder');say(r?r.name+' '+r.version+' installed'+(r.enabled?' and on.':'; it is off.'):'Install cancelled.');}))),
      text('A folder plugin is third-party code: you see its author and permissions in a confirmation first. How to make one is in docs/PLUGIN_SDK.md.',true));
    return s;
  }

  function themeSection(v){
    const s=node('section',null,{class:'plugins-theme'});
    s.append(node('h3','Colour theme'));
    const sel=node('select',null,{'aria-label':'Colour theme'});
    sel.append(node('option','Default',{value:'',selected:!v.theme}));
    for(const t of v.themes)sel.append(node('option',t.name+' ('+t.plugin+')',{value:t.key,selected:v.theme?.key===t.key}));
    sel.addEventListener('change',()=>act(async()=>{const t=await call('harnessPluginTheme',sel.value||null);say(t?'Theme: '+t.name+'.':'Default colours.');}));
    s.append(v.themes.length?row(sel):text('No enabled plugin offers a theme.',true));
    return s;
  }
}

// Applies a plugin theme as CSS custom properties (CSSOM, allowed by the page's style-src 'self').
const VARS=['bg','panel','panel2','fg','muted','edge','accent','cyan','green'];
export function applyTheme(theme,doc=globalThis.document){
  const root=doc?.documentElement;
  if(!root)return;
  for(const k of VARS)root.style.removeProperty('--'+k);
  root.classList.toggle('plugin-theme',!!theme);
  if(!theme)return;
  for(const k of VARS){const c=theme.colors?.[k];if(typeof c==='string'&&/^#[0-9a-f]{6}$/.test(c))root.style.setProperty('--'+k,c);}
}
