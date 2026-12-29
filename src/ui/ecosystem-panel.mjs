// All extension and receipt content goes through the text-only node factory.
import { nameAll, heardAs } from './names.mjs';

export function ecosystemPanel({call,act,say,node,button,row,text,box,projectId,section,receipts=[]}) {
  const scope=section ? String(section).toLowerCase() : 'all';
  const shown=id=>scope==='all' || scope===id;
  const host=node('section',null,{class:'ecosystem','aria-label':'Local ecosystem modules'});
  const note=text('Loading the local registry…',true), body=node('div');
  host.append(node('h2',({exchange:'Exchange',academy:'Academy',studios:'Studios'}[scope] || 'Local Ecosystem'),{tabindex:-1}),note,body);
  const approve=(label)=>{
    const input=node('input',null,{type:'checkbox'});
    const wrapper=node('label'); wrapper.append(input, node('span',label));
    return [wrapper,input];
  };
  const studioNames=(studios)=>nameAll(studios,{label:(x)=>x.label});
  const forStudio=(control,about)=>heardAs(control,control.textContent+' for '+about);
  // An imported manifest may carry any name, so packs of one name are told apart by their ids.
  const packNames=packs=>nameAll([...new Map(packs.map(p=>[p.id,p])).values()],{label:p=>p.name,mark:p=>p.id});
  const forPack=(control,name)=>heardAs(control,control.textContent+' of '+name);
  const confirm=(input,message)=>{if(!input.checked)throw Error(message);};
  const permissionChecks=(perms,verb)=>perms.map(p=>[p,...approve(verb+p)]);
  const requested=checks=>checks.filter(c=>c[2].checked).map(c=>c[0]);

  function render(s) {
    const sections=[];
    if(shown('exchange')) {
      const area=node('div'), output=node('div',null,{'aria-live':'polite'});
      const known=node('select',null,{'aria-label':'Bundled reference pack'});
      for(const m of s.samples) known.append(node('option',m.name+' · '+m.version,{value:m.id}));
      const custom=node('textarea',null,{rows:5,maxlength:32768,'aria-label':'Data-only manifest JSON',placeholder:'Paste a schema-1 data-only manifest'});
      const expected=node('input',null,{type:'text',maxlength:64,'aria-label':'Expected SHA-256 (optional)',placeholder:'Expected SHA-256 (optional)'});
      let reviewGeneration=0;
      const review=async(source)=>{
        const generation=++reviewGeneration;
        output.replaceChildren(text('Reviewing manifest locally…',true));
        try {
          const r=await call('ecosystem.preview',source,expected.value.trim()||null);
          if(generation!==reviewGeneration)return;
          const m=r.manifest, checks=permissionChecks(m.permissions,'Allow ');
          const assets=node('details');
          assets.append(node('summary','Inspect plain-text assets'));
          for(const a of m.assets) assets.append(node('h4',a.path),node('pre',a.text));
          const [confirmBox,decision]=approve('Reviewed this manifest and SHA-256');
          output.replaceChildren(box(node('h4',m.name+' · '+m.version),text(m.description),text('SHA-256: '+r.digest),
            text(r.matched?'Supplied digest verified.':'Computed locally; this is not a publisher signature.',true),
            ...checks.map(c=>c[1]),confirmBox,assets,
            button('Install reviewed data pack',()=>act(async()=>{
              confirm(decision,'Confirm the manifest review first.');
              await call('ecosystem.install',source,r.digest,requested(checks));
              say('Local data pack installed.');
            }),true)));
        } catch(error) { if(generation===reviewGeneration)output.replaceChildren(text(error.message || 'Manifest review failed.')); }
      };
      area.append(node('h3','Exchange · data packs'),text('Review an example or paste a manifest. Packs contain plain-text notes, never executable plug-ins.'),
        row(known,button('Review bundled pack',()=>review(known.value))),custom,expected,
        row(button('Review pasted manifest',()=>review(custom.value))),output);
      if(s.packs.length) {
        area.append(node('h4','Installed versions'));
        const packs=packNames(s.packs);
        for(const p of s.packs) {
          const line=box(text(p.name+' · '+p.version+(p.active?' · Active':' · Historical')),text(p.digest,true));
          if(!p.active) {
            const checks=permissionChecks(p.permissions,'Restore permission ');
            const [decisionBox,decision]=approve('Restore this prior version locally');
            for(const c of checks)heardAs(c[2],'Restore permission '+c[0]+' for '+packs.get(p.id)+' '+p.version);
            heardAs(decision,'Restore this prior version locally: '+packs.get(p.id)+' '+p.version);
            line.append(...checks.map(c=>c[1]),decisionBox,forPack(button('Restore '+p.version,()=>act(async()=>{
              confirm(decision,'Confirm the rollback first.');
              await call('ecosystem.rollback',p.id,p.version,requested(checks));
              say('Historical data pack restored.');
            })),packs.get(p.id)));
          }
          area.append(line);
        }
        const history=node('details'); history.append(node('summary','Exchange actions'));
        for(const a of s.exchangeHistory) history.append(text('#'+a.id+' '+a.kind+' · '+a.pack+' '+a.version));
        area.append(history);
      }
      sections.push(area);
    }
    if(shown('studios')) {
      const area=node('div'), template=node('select',null,{'aria-label':'Production studio template'});
      for(const t of s.templates) template.append(node('option',t.name,{value:t.id}));
      const label=node('input',null,{type:'text',maxlength:64,'aria-label':'Studio label',placeholder:'Studio name'});
      area.append(node('h3','Studios · production rooms'),text(projectId?'New studios attach to your current sample storefront.':'Choose a sample storefront before creating a studio.'),
        row(template,label,button('Create studio',()=>act(async()=>{
          await call('ecosystem.studio',template.value,label.value,projectId);
          say('Studio created for this storefront.');
        }),true,!projectId)));
      if(!s.studios.length) area.append(text('No local studios yet.',true));
      const called=studioNames(s.studios);
      for(const studio of s.studios) {
        const tpl=s.templates.find(t=>t.id===studio.template), steps=node('ol');
        for(const item of tpl?.stages ?? []) steps.append(node('li',item));
        const receipt=node('input',null,{type:'number',min:1,step:1,'aria-label':'Closing Shift receipt ID for '+called.get(studio.id),placeholder:'Receipt ID'});
        const latest=receipts.find(r=>r.project===studio.project);
        if(latest) receipt.value=String(latest.id);
        const link=box(node('h4',studio.label+' · '+(tpl?.name ?? studio.template)),text('Storefront '+studio.project.slice(0,8),true),steps,
          row(receipt,heardAs(button('Link real receipt',()=>act(async()=>{
            await call('ecosystem.link',studio.id,Number(receipt.value));
            say('Closing Shift receipt linked.');
          })),'Link real receipt to '+called.get(studio.id))));
        for(const r of studio.links) link.append(text('Receipt #'+r.receipt+' · '+r.status+' · '+r.mode,true));
        area.append(link);
      }
      sections.push(area);
    }
    if(shown('academy')) {
      const area=node('div');
      area.append(node('h3','Academy · evidence desk'),text('Evaluations are immutable and cover the documentation handoff only. Promotion sets a local designation, not an agent upgrade or a release.'));
      if(!s.studios.length) area.append(text('Create a studio and link a Closing Shift receipt first.',true));
      const called=studioNames(s.studios);
      for(const studio of s.studios) {
        const about=called.get(studio.id);
        const card=box(node('h4',studio.label));
        if(studio.enrollment) {
          card.append(text('Documentation holdout track · Enrolled. New promotions require a passing holdout result.',true));
        } else {
          const [label,answer]=approve('Require synthetic holdouts before new promotions in this studio');
          heardAs(answer,'Require synthetic holdouts before new promotions in '+about);
          card.append(text('Receipt-only track. Existing promotions remain valid if you enroll.',true),label,
            forStudio(button('Enroll in documentation holdouts',()=>act(async()=>{
              confirm(answer,'Confirm this studio’s holdout requirement first.');
              await call('ecosystem.enroll',studio.id,true);
              say('Academy enrollment recorded.');
            })),about));
        }
        if(!studio.links.length) card.append(text('Link a real Closing Shift receipt in Studios.',true));
        for(const r of studio.links) if(!studio.evaluations.some(e=>e.receipt===r.receipt))
          card.append(row(text('Receipt #'+r.receipt),forStudio(button('Evaluate receipt #'+r.receipt,()=>act(async()=>{
            const result=await call('ecosystem.evaluate',studio.id,r.receipt);
            say('Immutable evaluation recorded: '+result.verdict+'.');
          })),about)));
        for(const e of studio.evaluations) {
          const active=studio.activeEvaluation===e.id, details=node('details');
          details.append(node('summary','Checks for evaluation #'+e.id));
          // Evaluation numbers are unique across studios, so they are enough to tell these apart.
          const forEvaluation=(control)=>heardAs(control,control.textContent+' #'+e.id);
          const labels={patchReview:'Patch review recorded',validPatchFingerprint:'Patch fingerprint present',
            exactlyOneMissingBefore:'Exactly one missing link before',allLinksFoundAfter:'All links present afterwards',unchangedKnownLinks:'Other links unchanged'};
          for(const [key,ok] of Object.entries(e.details.checks)) details.append(text((labels[key]||key)+': '+(ok?'Pass':'Fail')));
          card.append(text('Evaluation #'+e.id+' · Receipt #'+e.receipt+' · '+e.verdict.toUpperCase()+(active?' · Current promotion':'')),details);
          if(e.academy) {
            const report=node('details');
            report.append(heardAs(node('summary','Synthetic holdout results: '+e.academy.verdict.toUpperCase()),'Synthetic holdout results: '+e.academy.verdict.toUpperCase()+' for evaluation #'+e.id),
              text('Fixture SHA-256: '+e.academy.fixtureDigest,true));
            const cases={'observatory-renamed-guide':'Repair the renamed guide',
              'greenhouse-ambiguous-guides':'Ask rather than guess between guides',
              'weather-station-multiple-missing':'Block when multiple links are missing'};
            for(const c of e.academy.results) report.append(text((cases[c.id]||c.id)+': '+c.verdict+' ('+c.status+')'));
            card.append(report);
          } else if(studio.enrollment&&e.verdict==='pass') {
            card.append(button('Run holdouts for evaluation #'+e.id,()=>act(async()=>{
              const result=await call('ecosystem.assess',studio.id,e.id,true);
              say('Local synthetic holdouts: '+result.verdict+'.');
            })));
          }
          if(active)card.append(heardAs(button('Export verified release card…',()=>act(async()=>{
            const result=await call('ecosystem.releaseCard',studio.id,e.id,true);
            say(result?'Local release card exported for receipt #'+result.receiptId+'.':'Export cancelled.');
          })),'Export verified release card… for evaluation #'+e.id));
          if(e.verdict==='pass' && (active || !studio.enrollment || e.academy?.verdict==='pass')) {
            const [label,approval]=approve((active?'Confirm rollback of ':'Approve locally promoting ')+'evaluation #'+e.id);
            card.append(label,forEvaluation(button(active?'Roll back promotion':'Promote evaluation',()=>act(async()=>{
              confirm(approval,'Confirm this exact decision first.');
              await call(active?'ecosystem.revert':'ecosystem.promote',studio.id,e.id,true);
              say(active?'Last promotion rolled back.':'Evaluation promoted locally.');
            }))));
          }
        }
        if(studio.decisions.length) {
          const d=node('details'); d.append(heardAs(node('summary','Decision history'),'Decision history of '+about));
          for(const a of studio.decisions) d.append(text('#'+a.id+' · '+a.kind+' · '+(a.evaluation?'Evaluation #'+a.evaluation:'Unpromoted')));
          card.append(d);
        }
        area.append(card);
      }
      sections.push(area);
    }
    body.replaceChildren(...sections);
  }
  void (async()=>{
    try {
      const state=await call('ecosystem.summary');
      note.textContent='Local records only. Nothing installs code, changes a project, or publishes externally.';
      render(state);
    } catch(error) { note.textContent=error.message || 'Local ecosystem unavailable.'; }
  })();
  return host;
}
