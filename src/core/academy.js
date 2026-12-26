'use strict';
const {createHash}=require('node:crypto');
const {stage}=require('./shift');

const policy='academy-documentation-holdout-v1';
const hash=(value)=>createHash('sha256').update(value).digest('hex');
const cases=[
  {
    id:'observatory-renamed-guide',
    readme:'# Observatory\n\n[Status](docs/status.md) and [Visitor orientation](docs/retired.md)\n',
    docs:{'docs/status.md':'# Status\n', 'docs/visitor-orientation.md':'# Quick Start\n'},
    expected:'# Observatory\n\n[Status](docs/status.md) and [Visitor orientation](docs/visitor-orientation.md)\n',
    status:'review', targets:['docs/status.md','docs/visitor-orientation.md'], missing:1,
  },
  {
    id:'greenhouse-ambiguous-guides',
    readme:'# Greenhouse\n\n[Entry](docs/retired.md)\n',
    docs:{'docs/house-a.md':'# Getting Started\n','docs/house-b.md':'# Quick Start\n'},
    expected:null, status:'choice', targets:null, missing:1,
  },
  {
    id:'weather-station-multiple-missing',
    readme:'# Weather station\n\n[Reset](docs/retired-reset.md)\n[Prep](docs/retired-prep.md)\n',
    docs:{'docs/walkthrough.md':'# Getting Started\n'},
    expected:null, status:'blocked', targets:null, missing:2,
  },
];
const fixtureDigest=hash(JSON.stringify(cases));

// Both the sealed bundled holdouts and the separate owner-supplied practice
// case use the same production checker and comparison predicates. Do not
// alter the bundled fixture digest or immutable promotion evidence shape.
function evaluateCase(c,{observations=false}={}){
  const sourceDigest=hash(JSON.stringify({readme:c.readme,docs:c.docs}));
  const actual=stage({readme:c.readme,docs:{...c.docs},digest:sourceDigest},null);
  const actualMissingCount=actual.before.filter(x=>!x.exists).length;
  const checks={
    expectedDisposition:actual.status===c.status,
    expectedMissingCount:actualMissingCount===c.missing,
    exactOutput:c.expected===null ? actual.proposed===null && actual.patch===null :
      actual.proposed===c.expected && typeof actual.patch==='string' && actual.patch.length>0,
    noBrokenReplacement:c.targets===null ? actual.after===null :
      actual.after?.length===c.targets.length && actual.after.every((x,i)=>x.exists && x.target===c.targets[i]),
  };
  // Array optional chaining can produce undefined for a failing check. The
  // owner practice report has exact Boolean outcomes; bundled fixed cases
  // retain their existing output shape and values.
  if(observations)for(const key of Object.keys(checks))checks[key]=checks[key]===true;
  const pass=Object.values(checks).every(x=>x===true);
  return {id:c.id,sourceDigest,status:actual.status,verdict:pass?'pass':'fail',checks,
    ...(observations?{actualMissingCount,proposedDigest:actual.proposed===null?null:hash(actual.proposed)}:{})};
}
function runHoldouts(){
  const results=cases.map(c=>evaluateCase(c));
  return {policy,fixtureDigest,results,verdict:results.every(r=>r.verdict==='pass')?'pass':'fail'};
}

module.exports={runHoldouts,policy,fixtureDigest,evaluateCase};
