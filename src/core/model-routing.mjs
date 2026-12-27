// Pure review-only policy for the existing model laboratory, not execution
// routing. No credential, model probe, authority or transport dependencies.
import { plannedCostLimit } from './model-cost.mjs';
export const ROUTE_POLICIES=Object.freeze(['loopback-address','configured-ai','verified-private']);
// Read exact enumerable own data descriptors once. Main additionally rejects
// all Proxy objects before calling this shared browser-safe policy parser.
const ownData=(o,names)=>{
  if(!o||typeof o!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(o))||Reflect.ownKeys(o).length!==names.length)return null;
  const values={};
  for(const name of names){
    const d=Object.getOwnPropertyDescriptor(o,name);
    if(!d||!d.enumerable||!Object.hasOwn(d,'value'))return null;
    values[name]=d.value;
  }
  return values;
};
export function routingPolicy(input){
  const p=ownData(input,['route','requireVerifiedTools','requireVerifiedContext','maxEstimatedUSD']);
  if(!p||!ROUTE_POLICIES.includes(p.route)||typeof p.requireVerifiedTools!=='boolean'||
     typeof p.requireVerifiedContext!=='boolean'||typeof p.maxEstimatedUSD!=='string'||
     (p.maxEstimatedUSD!==''&&plannedCostLimit(p.maxEstimatedUSD)===null))return null;
  return p;
}
// Existing presentation order, not measured model performance or privacy.
export function modelReviewOrder(a,b){
  const order=['loopback','worker','claude','remote-http','scripted','scripted-worker'];
  return order.indexOf(a.route)-order.indexOf(b.route)||
    (a.units===null&&b.units===null?0:a.units===null?1:b.units===null?-1:BigInt(a.units)<BigInt(b.units)?-1:BigInt(a.units)>BigInt(b.units)?1:0);
}

export function assessRouting(review,inputPolicy){
  const policy=routingPolicy(inputPolicy);
  if(!policy)throw Error('Invalid contextual routing policy.');
  const cap=policy.maxEstimatedUSD===''?null:BigInt(plannedCostLimit(policy.maxEstimatedUSD));
  const admissions=review.map(c=>{
    const reasons=[];
    if(c.scripted)reasons.push('not-ai');
    if(!c.scripted&&c.model===null)reasons.push('model-name-unavailable');
    if(policy.route==='loopback-address'&&c.route!=='loopback')reasons.push('route-not-loopback');
    // The registry has no evidence of on-device processing, tool support
    // or context capacity. A configured route is never evidence of any.
    if(policy.route==='verified-private')reasons.push('private-processing-unverified');
    if(policy.requireVerifiedTools)reasons.push('tool-capability-unverified');
    if(policy.requireVerifiedContext)reasons.push('context-capacity-unverified');
    if(cap!==null&&!c.scripted){
      if(c.units===null)reasons.push('cost-unknown');
      else if(BigInt(c.units)>cap)reasons.push('cost-over-cap');
    }
    return {agentId:c.id,route:c.route,eligibleForReview:reasons.length===0,reasons};
  });
  const first=admissions.find(a=>a.eligibleForReview);
  return {format:'liminal-model-routing/1',policy,admissions,recommended:first?{agentId:first.agentId,route:first.route}:null,executionAuthorized:false};
}
