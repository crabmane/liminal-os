import {modelArenaPanel} from './model-arena-panel.mjs';
import { plannedCost } from '../core/model-cost.mjs';
import { routingPolicy,modelReviewOrder,assessRouting } from '../core/model-routing.mjs';
const routeText={
  loopback:'Loopback endpoint · may relay elsewhere; privacy unverified',
  worker:'Worker machine · different execution host; connectivity unverified',
  claude:'Claude Code sign-in · remote service; fees and capabilities unknown',
  'remote-http':'Remote HTTP-compatible API · data leaves this device',
  scripted:'Scripted (not AI) · cannot fulfill model token requirements',
  'scripted-worker':'Scripted on worker (not AI) · different execution host; connectivity unverified'
};
const modelLabel=c=>c.scripted?'scripted (not AI)':c.model??'Model name hidden, unspecified or unsafe';
const reasonText={
  'not-ai':'Scripted, not AI.',
  'model-name-unavailable':'No safe exact model name is available.',
  'route-not-loopback':'Configured route is not a loopback address.',
  'private-processing-unverified':'Private on-device processing is not verified.',
  'tool-capability-unverified':'Required model tool capability is not verified.',
  'context-capacity-unverified':'Required context capacity is not verified.',
  'cost-unknown':'No estimate from both manual rates.',
  'cost-over-cap':'What-if estimate exceeds the entered cap.'
};
const routePolicyText={'loopback-address':'Loopback address only (may relay; not a privacy guarantee)','configured-ai':'Any selected configured AI route (remote permitted for review only)','verified-private':'Verified private on-device processing required'};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Compare the exact bounded expected protocol, not any untrusted display text.
const sameData=(expected,actual)=>{
  if(expected===null||typeof expected!=='object')return expected===actual;
  if(Array.isArray(expected))return Array.isArray(actual)&&expected.length===actual.length&&expected.every((v,i)=>sameData(v,actual[i]));
  return !!actual&&typeof actual==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(actual))&&
    Object.keys(actual).length===Object.keys(expected).length&&Object.keys(expected).every(k=>Object.hasOwn(actual,k)&&sameData(expected[k],actual[k]));
};
function expectedRouting(rows,input,worldId){
  if(!input.candidates.length||input.candidates.length>8||!input.policy||
     ![input.inputTokens,input.outputTokens].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=10000000)||input.inputTokens+input.outputTokens===0)throw Error('Invalid routing selection.');
  const seen=new Set(),review=input.candidates.map(q=>{
    const c=rows.find(r=>r.c.id===q.agentId)?.c;
    if(!c||seen.has(q.agentId)||!uuid.test(c.id)||!(/^[a-f0-9]{64}$/.test(c.configRevision))||q.configRevision!==c.configRevision||
       typeof c.name!=='string'||c.name.length>200||!['ollama','magnitude','openai-compatible','claude-code','scripted'].includes(c.provider)||
       !(c.model===null||typeof c.model==='string'&&c.model.length<=120)||!Object.hasOwn(routeText,c.route)||typeof c.scripted!=='boolean'||
       c.capability!=='unknown'||c.availability!=='unknown')throw Error('Invalid routing candidate.');
    seen.add(q.agentId);
    const supplied=q.inputRate!==''||q.outputRate!=='';
    const cost=supplied?plannedCost(input.inputTokens,input.outputTokens,q.inputRate,q.outputRate):null;
    if(supplied&&(!cost||c.scripted||c.model===null))throw Error('Invalid manual rates.');
    return {id:c.id,name:c.name,provider:c.provider,model:c.model,route:c.route,scripted:c.scripted,configRevision:c.configRevision,
      capability:c.capability,availability:c.availability,estimate:cost?.usd??null,units:cost?.units??null};
  }).sort(modelReviewOrder);
  return {inputTokens:input.inputTokens,outputTokens:input.outputTokens,candidates:review.map(({units,...c})=>c),
    actualCost:null,availabilityVerified:false,routing:assessRouting(review,input.policy),worldId};
}

const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const count=(n,max)=>Number.isSafeInteger(n)&&n>=0&&n<=max&&!Object.is(n,-0);
function validTiming(v,q,world){
 if(!exact(v,['format','worldId','agentId','configRevision','inspected','olderHistoryOmitted','counts','timing','executionAuthorized'])||
    v.format!=='liminal-retained-model-timing/1'||v.worldId!==world||v.agentId!==q.agentId||v.configRevision!==q.configRevision||
    !count(v.inspected,1000)||typeof v.olderHistoryOmitted!=='boolean'||v.executionAuthorized!==false||
    !exact(v.counts,['matching','other','scripted','worker','unknown'])||!Object.values(v.counts).every(n=>count(n,1000))||
    Object.values(v.counts).reduce((a,b)=>a+b,0)!==v.inspected)return false;
 if(v.counts.matching===0)return v.timing===null;
 if(!exact(v.timing,['minMs','p50Ms','p95Ms','maxMs']))return false;
 const {minMs,p50Ms,p95Ms,maxMs}=v.timing,ms=[minMs,p50Ms,p95Ms,maxMs];
 return ms.every((n,i)=>count(n,86400000)&&(!i||n>=ms[i-1]))&&(v.counts.matching!==1||minMs===maxMs);
}

export function modelLabPanel({call,say,node,button,row,text,box,modelLabCurrent=()=>false,worldId}){
  const section=node('section',null,{'aria-label':'Model Research Laboratory'}),form=node('div');
  let routingEpoch=0,opening=false,invalidateRouting=()=>{};
  const arena=modelArenaPanel({call,node,button,row,text,box,worldId,modelLabCurrent});
  section.addEventListener('liminal-model-routing-close',()=>{routingEpoch++;invalidateRouting();arena.dispatchEvent(new window.Event('liminal-model-arena-close'));});
  const toggle=button('Open Model Research Laboratory',async()=>{
    if(!section.isConnected||opening||toggle.disabled)return;opening=true;toggle.disabled=true;
    routingEpoch++;invalidateRouting();arena.dispatchEvent(new window.Event('liminal-model-arena-close'));const openedEpoch=routingEpoch;
    try{const v=await call('harnessModelLab');if(section.isConnected)mount(v,openedEpoch);}
    catch(e){if(section.isConnected)say(e.message);}
    finally{opening=false;toggle.disabled=false;}
  });
  section.append(node('h3','Model Research Laboratory'),text('Read-only comparison. No model discovery, health checks, inference, credentials, provider changes or automatic routing.',true),toggle,form,arena);
  function mount(v,openedEpoch){
    invalidateRouting();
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
    const current=()=>section.isConnected&&form.isConnected&&form.contains(input);
    const timingResult=node('div',null,{'role':'status','aria-live':'polite','aria-label':'Retained model timing result'});
    const routingResult=node('div',null,{'role':'status','aria-live':'polite','aria-label':'Contextual routing dry run'});
    const route=node('select',null,{'aria-label':'Routing route boundary'});
    for(const [value,caption] of Object.entries(routePolicyText))route.append(node('option',caption,{value,selected:value==='loopback-address'}));
    const tools=node('input',null,{type:'checkbox','aria-label':'Require verified model tool support'}),context=node('input',null,{type:'checkbox','aria-label':'Require verified model context capacity'});
    const cap=node('input',null,{type:'text',inputmode:'decimal',maxlength:13,'aria-label':'Maximum estimated request USD'});
    cap.value='';
    const viableRoster=openedEpoch===routingEpoch&&v.worldId===worldId&&modelLabCurrent();
    const routingCurrent=()=>viableRoster&&current()&&modelLabCurrent()&&!opening;
    let inputEpoch=0;
    const invalidateView=()=>{inputEpoch++;routingResult.replaceChildren();timingResult.replaceChildren();};
    invalidateRouting=invalidateView;
    const candidates=()=>rows.filter(x=>x.select.checked).map(({c,a,b})=>({agentId:c.id,configRevision:c.configRevision,inputRate:a.value,outputRate:b.value}));
    const tokensValid=()=>[input.value,output.value].every(s=>/^(?:0|[1-9]\d{0,7})$/.test(s));
    const request=()=>({inputTokens:Number(input.value),outputTokens:Number(output.value),candidates:candidates(),
      policy:routingPolicy({route:route.value,requireVerifiedTools:tools.checked===true,requireVerifiedContext:context.checked===true,maxEstimatedUSD:cap.value})});
    const dryRun=button('Evaluate routing dry run',async()=>{
      if(busy||!current())return;
      invalidateView();
      if(!routingCurrent()){routingResult.replaceChildren(text('Routing review selection changed. Reopen Executive HQ or reload Model Research Laboratory.',true));return;}
      if(!tokensValid()){routingResult.replaceChildren(text('Enter nonnegative whole token requirements.',true));return;}
      const q=request();let expected;
      try{expected=expectedRouting(rows,q,worldId);}catch{routingResult.replaceChildren(text('Choose 1–8 unchanged model configurations, valid token counts, complete manual rates where supplied, and a valid optional USD cap.',true));return;}
      const capturedInput=inputEpoch,capturedScope=routingEpoch;
      const same=()=>routingCurrent()&&capturedInput===inputEpoch&&capturedScope===routingEpoch&&tokensValid()&&sameData(q,request());
      busy=true;syncBusy();
      try{
        const answer=await call('harnessModelCompare',viewId,q);
        if(!same())return;
        if(!sameData(expected,answer))throw Error('Routing review mismatch.');
        const {routing,candidates}=expected;
        const recommended=routing.recommended?candidates.find(c=>c.id===routing.recommended.agentId):null;
        routingResult.replaceChildren(node('h4','Routing dry run · review only'),
          text(routePolicyText[q.policy.route]+' · '+(q.policy.maxEstimatedUSD===''?'No manual estimate cap entered.':'Maximum manual estimate: $'+q.policy.maxEstimatedUSD+'.'),true),
          text(recommended?'First candidate for owner review: '+recommended.name+' · '+modelLabel(recommended)+' · '+routeText[recommended.route]:'No candidate satisfies the review policy.',true),
          ...routing.admissions.map((admission,i)=>box(node('strong',candidates[i].name+' · '+modelLabel(candidates[i])),
            text(routeText[admission.route],true),
            text(admission.eligibleForReview?'Eligible for review only.':admission.reasons.map(r=>reasonText[r]).join(' '),true),
            text(candidates[i].estimate?'What-if request estimate: '+candidates[i].estimate+' at your entered rates.':'Estimate unknown or not AI.',true))),
          text('Configured routes and manual arithmetic only. No verified model capability, context size, privacy, availability, latency, or actual billing. No model selected for execution; no fallback, dispatch or permission change.',true));
      }catch{if(same())routingResult.replaceChildren(text('Routing review unavailable or changed. Reload Model Research Laboratory.',true));}
      finally{busy=false;syncBusy();}
    });
    const timingCurrent=()=>routingCurrent()&&openedEpoch===routingEpoch;
    const timingRead=button('Read retained model timing',async()=>{
      if(busy||!current())return;
      invalidateView();
      if(!timingCurrent()){timingResult.replaceChildren(text('Timing selection changed. Reopen Model Research Laboratory.',true));return;}
      const chosen=rows.filter(r=>r.select.checked);
      if(chosen.length!==1||chosen[0].c.scripted||chosen[0].c.model===null||chosen[0].c.route==='worker'){
        timingResult.replaceChildren(text('Choose exactly one non-scripted, non-worker model with an identifiable model label.',true));return;
      }
      const c=chosen[0].c,q={agentId:c.id,configRevision:c.configRevision},capturedInput=inputEpoch,capturedScope=routingEpoch;
      const same=()=>timingCurrent()&&capturedInput===inputEpoch&&capturedScope===routingEpoch&&
        rows.filter(r=>r.select.checked).length===1&&chosen[0].select.checked;
      busy=true;syncBusy();
      try{
        const v=await call('harnessModelTiming',viewId,q);
        if(!same())return;
        if(!validTiming(v,q,worldId))throw Error();
        const k=v.counts,m=v.timing;
        timingResult.replaceChildren(node('h4','Retained model timing · historical only'),
          text(c.provider+' · '+modelLabel(c)),
          text(v.inspected+' returned steps inspected · '+k.matching+' exact provider/model matches · '+k.other+' other labels · '+k.scripted+' scripted · '+k.worker+' worker · '+k.unknown+' unknown'+(v.olderHistoryOmitted?' · earlier history omitted':''),true),
          text(m?'Recorded elapsed ms: minimum '+m.minMs+' · p50 '+m.p50Ms+' · p95 '+m.p95Ms+' · maximum '+m.maxMs+'.':'No matching valid elapsed measurements; timing unavailable.'),
          text('Recorded harness elapsed duration for retained returned steps; nearest-rank percentiles. Inputs, endpoints, caches and workload may differ across records. Not a controlled benchmark, model quality, throughput, success rate, provider processing time or a speed ranking. No new inference or model selection.',true));
      }catch{if(same())timingResult.replaceChildren(text('Retained timing unavailable or changed. Reload Model Research Laboratory.',true));}
      finally{busy=false;if(current())syncBusy();}
    });
    const syncBusy=()=>{
      timingRead.disabled=busy;compare.disabled=busy;dryRun.disabled=busy;toggle.disabled=busy;input.disabled=busy;output.disabled=busy;
      for(const r of rows){r.select.disabled=busy;r.a.disabled=busy||r.c.scripted||r.c.model===null;r.b.disabled=busy||r.c.scripted||r.c.model===null;}
      for(const el of [route,tools,context,cap])el.disabled=busy;
    };
    const compare=button('Compare selected models',async()=>{
      if(busy||!current())return;
      if(![input.value,output.value].every(s=>/^(?:0|[1-9]\d{0,7})$/.test(s))){result.replaceChildren(text('Enter nonnegative whole token requirements.',true));return;}
      const candidates=rows.filter(x=>x.select.checked).map(({c,a,b})=>({agentId:c.id,configRevision:c.configRevision,inputRate:a.value,outputRate:b.value}));
      busy=true;syncBusy();
      try{
        const v=await call('harnessModelCompare',viewId,{inputTokens:Number(input.value),outputTokens:Number(output.value),candidates});
        if(!current())return;
        result.replaceChildren(node('h4','Suggested review order · loopback first'),
          text(v.inputTokens+' requested input / '+v.outputTokens+' requested output tokens; capacity, capability, latency, availability, privacy and actual charges unknown.',true),
          ...v.candidates.map(c=>box(node('strong',c.name+' · '+modelLabel(c)),text(routeText[c.route],true),
            text(c.scripted?'Not AI; no model quote.':c.estimate?'What-if request cost: '+c.estimate+' at your entered rates.':c.model===null?'Unknown estimate · no safe exact model label.':'Unknown estimate · no rates supplied.',true))),
          text('Grouped by route; within a route, known manual estimates are ordered low-to-high. This is not a model selection or a measured recommendation. Review requirements and choose explicitly outside this laboratory.',true));
      }catch(e){if(current())result.replaceChildren(text(e.message,true));}
      finally{busy=false;syncBusy();}
    });
    const viewId=v.worldId;
    const stale=()=>{result.replaceChildren(text('Inputs changed. Calculate again.',true));invalidateView();};
    for(const el of [input,output,...rows.flatMap(r=>[r.a,r.b])])el.addEventListener('input',stale);
    for(const r of rows)r.select.addEventListener('change',stale);
    for(const el of [route,tools,context,cap]){el.addEventListener('input',invalidateView);el.addEventListener('change',invalidateView);}
    const usage=v.usage;
    form.replaceChildren(text('Choose up to eight employees. Enter explicit token requirements and optional manual rates per employee’s current provider/model. Rates are not stored or verified; blank rates mean unknown. No cached-token pricing, subscriptions, failed-call fees or electricity included.',true),
      text(usage?.available?usage.inspectedSteps+' latest returned world steps inspected · '+usage.scriptedSteps+' scripted · '+usage.unknownSteps+' unknown · '+usage.omittedModelSteps+' omitted groups'+(usage.olderHistoryOmitted?' · older history omitted':''):'Recorded usage unavailable.',true),
      text((v.omitted?'Roster capped at 100. ':'')+(v.invalid?v.invalid+' invalid configurations excluded.':''),true),
      label('Requested input tokens',input),label('Requested output tokens',output),...rows.map(r=>r.card),row(compare),result,
      node('h4','Historical timing evidence'),text('Select one model configuration above. Read at most the latest 1,000 returned step records in the latest 10,000 event IDs in this world. Exact recorded provider/model group only; worker, scripted and invalid records are counted separately. No provider request, task text, prompt, endpoint or secret is returned.',true),timingRead,timingResult,
      node('h4','Contextual routing dry run'),text('Use the same selected configurations and entered tokens/rates to exclude options that do not meet your review policy. Verified privacy, tools or context are currently unknown and therefore fail closed if required. A blank cap does not filter unknown estimates.',true),
      label('Route boundary',route),label('Require verified model tool support',tools),label('Require verified model context capacity',context),
      label('Maximum estimated request USD (optional; 0–100000, six decimal places)',cap),row(dryRun),routingResult);
  }
  return section;
}
