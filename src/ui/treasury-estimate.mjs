// Decimal USD per million tokens, represented as integer microdollars.
// No floating point pricing, no persistence, no network request.
const rate=s=>{
  if(typeof s!=='string'||!s.length||s.length>13||!/^(?:0|[1-9][0-9]{0,5})(?:\.[0-9]{1,6})?(?![\s\S])/.test(s))return null;
  const [whole,frac='']=s.split('.');
  const value=BigInt(whole)*1000000n+BigInt(frac.padEnd(6,'0'));
  return value<=100000000000n?value:null;
};
const valid=n=>Number.isSafeInteger(n)&&n>=0;
const usd=n=>{
  const whole=n/1000000000000n, frac=(n%1000000000000n).toString().padStart(12,'0').replace(/0+$/,'');
  return '$'+whole+(frac?'.'+frac:'');
};
export function estimateCost(model,inputRate,outputRate){
  const a=rate(inputRate),b=rate(outputRate);
  if(a===null||b===null||!model||!['reportedTokensIn','reportedTokensOut','estimatedTokensIn','estimatedTokensOut'].every(k=>valid(model[k])))return null;
  const subtotal=kind=>usd(BigInt(model[kind+'TokensIn'])*a+BigInt(model[kind+'TokensOut'])*b);
  return {reported:subtotal('reported'),estimated:subtotal('estimated')};
}
export function treasuryEstimate(view,{node,button,row,text}){
  const section=node('section',null,{'aria-label':'Treasury cost estimate'});
  section.append(node('h3','Treasury · local what-if cost estimate'),text('Not a bill or budget cap. Enter your own USD rates per million input and output tokens for one recorded provider/model. Rates are not saved or looked up. A provider kind/model label can cover different endpoints or historical prices. Cached tokens, provider fees, subscriptions, failed/unreturned calls and model costs outside these records are unknown.',true));
  if(!view?.available){section.append(text(view?.reason??'No model usage projection available.',true));return section;}
  section.append(text(`${view.inspectedSteps} latest returned steps inspected · ${view.scriptedSteps} scripted steps (not AI; no model fee) · ${view.unknownSteps} unknown or unreadable steps · ${view.omittedModelSteps} steps in omitted model groups.${view.olderHistoryOmitted?' Older steps are not included.':''}`,true));
  if(!view.models.length){section.append(text('No identifiable recorded model usage to estimate. Actual charges are unknown.',true));return section;}
  const select=node('select',null,{'aria-label':'Recorded model for estimate'});
  view.models.forEach((m,i)=>select.append(node('option',m.provider+' · '+m.model,{value:i})));
  const input=node('input',null,{type:'text',inputmode:'decimal','aria-label':'Input USD per million tokens',placeholder:'Input $/million',maxlength:13});
  const output=node('input',null,{type:'text',inputmode:'decimal','aria-label':'Output USD per million tokens',placeholder:'Output $/million',maxlength:13});
  const result=node('p','Choose a recorded model and enter both rates. No pricing is assumed.',{role:'status','aria-live':'polite'});
  const clear=()=>{result.textContent='Rates or model changed. Calculate to refresh.';};
  select.addEventListener('change',clear);input.addEventListener('input',clear);output.addEventListener('input',clear);
  section.append(row(select,input,output,button('Calculate what-if cost',()=>{
    const model=view.models[Number(select.value||'0')],value=estimateCost(model,input.value,output.value);
    result.textContent=value?`Reported counts (${model.reportedTokensIn} in / ${model.reportedTokensOut} out): ${value.reported} at your rates. Estimated counts (${model.estimatedTokensIn} in / ${model.estimatedTokensOut} out): ${value.estimated} at your rates. Actual charges unknown; no total bill inferred.`:'Enter both nonnegative decimal rates (0–100000 USD, up to six decimal places).';
  })),result);return section;
}
