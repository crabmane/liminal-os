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
// Inputs are requested token counts, not a prediction or commitment.
export function plannedCost(inputTokens,outputTokens,inputRate,outputRate){
  const a=rate(inputRate),b=rate(outputRate);
  if(a===null||b===null||!valid(inputTokens)||!valid(outputTokens))return null;
  const units=BigInt(inputTokens)*a+BigInt(outputTokens)*b;
  return {usd:usd(units),units:units.toString()};
}

// Exact USD cap in the same 10^-12 dollar units as plannedCost. The
// owner-entered cap accepts the same bounded decimal syntax as a rate.
export function plannedCostLimit(value){
  const amount=rate(value);
  return amount===null?null:(amount*1000000n).toString();
}
