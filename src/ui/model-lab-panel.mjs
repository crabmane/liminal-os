const routeText={
  loopback:'Loopback endpoint · may relay elsewhere; privacy unverified',
  worker:'Worker machine · different execution host; connectivity unverified',
  claude:'Claude Code sign-in · remote service; fees and capabilities unknown',
  'remote-http':'Remote HTTP-compatible API · data leaves this device',
  scripted:'Scripted (not AI) · cannot fulfill model token requirements',
  'scripted-worker':'Scripted on worker (not AI) · different execution host; connectivity unverified'
};
const modelLabel=c=>c.scripted?'scripted (not AI)':c.model??'Model name hidden, unspecified or unsafe';
export function modelLabPanel({call,say,node,button,row,text,box}){
  const section=node('section',null,{'aria-label':'Model Research Laboratory'}),form=node('div');
  const toggle=button('Open Model Research Laboratory',async()=>{
    if(!section.isConnected)return;toggle.disabled=true;
    try{const v=await call('harnessModelLab');if(section.isConnected)mount(v);}
    catch(e){if(section.isConnected)say(e.message);}
    finally{toggle.disabled=false;}
  });
  section.append(node('h3','Model Research Laboratory'),text('Read-only comparison. No model discovery, health checks, inference, credentials, provider changes or automatic routing.',true),toggle,form);
  function mount(v){
    if(v.reason){form.replaceChildren(text(v.reason,true));return;}
    const input=node('input',null,{type:'text',inputmode:'numeric',maxlength:8,'aria-label':'Requested input tokens'});
    const output=node('input',null,{type:'text',inputmode:'numeric',maxlength:8,'aria-label':'Requested output tokens'});
    const label=(s,x)=>{const l=node('label');l.append(node('span',s),x);return l;};
    const result=node('div',null,{'role':'status','aria-live':'polite'});let busy=false;
    const rows=v.candidates.map(c=>{
      const select=node('input',null,{type:'checkbox','aria-label':'Compare '+c.name}),
        a=node('input',null,{type:'text',inputmode:'decimal',maxlength:13,'aria-label':'Input USD per million for '+c.name}),
        b=node('input',null,{type:'text',inputmode:'decimal',maxlength:13,'aria-label':'Output USD per million for '+c.name});
      a.disabled=c.scripted||c.model===null;b.disabled=c.scripted||c.model===null;
      const m=v.usage?.models?.find(m=>m.provider===c.provider&&m.model===c.model);
      const history=m?('World-wide recorded matching provider/model group, not this employee or endpoint: '+m.reportedTokensIn+' reported input / '+m.reportedTokensOut+' reported output; '+m.estimatedTokensIn+' estimated input / '+m.estimatedTokensOut+' estimated output.'):'No identifiable matching model history in the bounded current-world usage view.';
      return {c,select,a,b,card:box(label('Compare '+c.name,select),text(c.provider+' · '+modelLabel(c)),text(routeText[c.route],true),
        text(history,true),label('Input USD/million (your rate)',a),label('Output USD/million (your rate)',b))};
    });
    const current=()=>section.isConnected&&form.isConnected;
    const compare=button('Compare selected models',async()=>{
      if(busy||!current())return;
      if(![input.value,output.value].every(s=>/^(?:0|[1-9]\d{0,7})$/.test(s))){result.replaceChildren(text('Enter nonnegative whole token requirements.',true));return;}
      const candidates=rows.filter(x=>x.select.checked).map(({c,a,b})=>({agentId:c.id,configRevision:c.configRevision,inputRate:a.value,outputRate:b.value}));
      busy=true;compare.disabled=true;toggle.disabled=true;
      for(const x of [input,output,...rows.flatMap(r=>[r.select,r.a,r.b])])x.disabled=true;
      try{
        const v=await call('harnessModelCompare',viewId,{inputTokens:Number(input.value),outputTokens:Number(output.value),candidates});
        if(!current())return;
        result.replaceChildren(node('h4','Suggested review order · loopback first'),
          text(v.inputTokens+' requested input / '+v.outputTokens+' requested output tokens; capacity, capability, latency, availability, privacy and actual charges unknown.',true),
          ...v.candidates.map(c=>box(node('strong',c.name+' · '+modelLabel(c)),text(routeText[c.route],true),
            text(c.scripted?'Not AI; no model quote.':c.estimate?'What-if request cost: '+c.estimate+' at your entered rates.':c.model===null?'Unknown estimate · no safe exact model label.':'Unknown estimate · no rates supplied.',true))),
          text('Grouped by route; within a route, known manual estimates are ordered low-to-high. This is not a model selection or a measured recommendation. Review requirements and choose explicitly outside this laboratory.',true));
      }catch(e){if(current())result.replaceChildren(text(e.message,true));}
      finally{busy=false;compare.disabled=false;toggle.disabled=false;input.disabled=false;output.disabled=false;for(const r of rows){r.select.disabled=false;r.a.disabled=r.c.scripted||r.c.model===null;r.b.disabled=r.c.scripted||r.c.model===null;}}
    });
    const viewId=v.worldId;
    const stale=()=>{result.replaceChildren(text('Inputs changed. Calculate again.',true));};
    for(const el of [input,output,...rows.flatMap(r=>[r.a,r.b])])el.addEventListener('input',stale);
    for(const r of rows)r.select.addEventListener('change',stale);
    const usage=v.usage;
    form.replaceChildren(text('Choose up to eight employees. Enter explicit token requirements and optional manual rates per employee’s current provider/model. Rates are not stored or verified; blank rates mean unknown. No cached-token pricing, subscriptions, failed-call fees or electricity included.',true),
      text(usage?.available?usage.inspectedSteps+' latest returned world steps inspected · '+usage.scriptedSteps+' scripted · '+usage.unknownSteps+' unknown · '+usage.omittedModelSteps+' omitted groups'+(usage.olderHistoryOmitted?' · older history omitted':''):'Recorded usage unavailable.',true),
      text((v.omitted?'Roster capped at 100. ':'')+(v.invalid?v.invalid+' invalid configurations excluded.':''),true),
      label('Requested input tokens',input),label('Requested output tokens',output),...rows.map(r=>r.card),row(compare),result);
  }
  return section;
}
