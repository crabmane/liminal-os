// Pure review-only policy for the existing model laboratory, not execution
// routing. No credential, model probe, authority or transport dependencies.
import { plannedCostLimit } from './model-cost.mjs';
export const ROUTE_POLICIES=Object.freeze(['loopback-address','configured-ai','verified-private']);
const keys=(o,k)=>o&&typeof o==='object'&&[Object.prototype,null].includes(Object.getPrototypeOf(o))&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));

export function routingPolicy(input){
  if(!keys(input,['route','requireVerifiedTools','requireVerifiedContext','maxEstimatedUSD'])||
     !ROUTE_POLICIES.includes(input.route)||typeof input.requireVerifiedTools!=='boolean'||
     typeof input.requireVerifiedContext!=='boolean'||typeof input.maxEstimatedUSD!=='string'||
     (input.maxEstimatedUSD!==''&&plannedCostLimit(input.maxEstimatedUSD)===null))return null;
  return {route:input.route,requireVerifiedTools:input.requireVerifiedTools,requireVerifiedContext:input.requireVerifiedContext,maxEstimatedUSD:input.maxEstimatedUSD};
}
// Existing presentation order, not measured model performance or privacy.
export function modelReviewOrder(a,b){
  const order=['loopback','worker','claude','remote-http','scripted','scripted-worker'];
  return order.indexOf(a.route)-order.indexOf(b.route)||
    (a.units===null&&b.units===null?0:a.units===null?1:b.units===null?-1:BigInt(a.units)<BigInt(b.units)?-1:BigInt(a.units)>BigInt(b.units)?1:0);
}

export function assessRouting(review,policy){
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
