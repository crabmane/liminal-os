'use strict';
const { createHash }=require('node:crypto');
const hash=value=>createHash('sha256').update(value).digest('hex');
const hex=/^[0-9a-f]{64}$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const escape=value=>String(value).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const checks={
  patchReview:'Patch review recorded',
  validPatchFingerprint:'Patch fingerprint present',
  exactlyOneMissingBefore:'Exactly one missing documentation link before',
  allLinksFoundAfter:'All documentation links present afterwards',
  unchangedKnownLinks:'Other known links unchanged'
};
const modes={
  'scripted-offline':'Deterministic local check',
  'scheduled-offline':'Scheduled deterministic local check',
  'local-ollama':'Local Ollama with deterministic verification'
};
function renderStudioReleaseCard(ecosystem,studioId,evaluationId) {
  if(typeof studioId!=='string'||!uuid.test(studioId)||!Number.isSafeInteger(evaluationId)||evaluationId<1)
    throw Error('Invalid local studio or evaluation.');
  const studio=ecosystem.summary().studios.find(s=>s.id===studioId);
  if(!studio || studio.activeEvaluation!==evaluationId)
    throw Error('Only the studio’s current promoted evaluation can produce a release card.');
  const item=studio.evaluations.find(e=>e.id===evaluationId);
  if(!item || item.studio!==studio.id || item.verdict!=='pass' || item.policy!=='documentation-handoff-v1' ||
    !Object.keys(checks).every(k=>item.details?.checks?.[k]===true))
    throw Error('A passing documentation handoff evaluation is required.');
  const link=studio.links.find(l=>l.receipt===item.receipt);
  const evidence=ecosystem.evidence(studio,item.receipt);
  if(!link || !hex.test(link.digest) || link.digest!==item.details.linkedDigest ||
    link.digest!==hash(JSON.stringify(evidence)) || evidence.id!==item.receipt || evidence.project!==studio.project ||
    evidence.status!=='review' || !hex.test(evidence.sourceDigest) || !hex.test(evidence.patchDigest))
    throw Error('The linked Closing Shift source receipt is no longer valid for this studio.');
  const decision=studio.decisions.find(d=>d.evaluation===evaluationId);
  if(!decision) throw Error('The current promotion has no recorded decision.');
  const evaluated=new Date(item.at).toISOString(), selected=new Date(decision.at).toISOString();
  const change=evidence.after.find((x,i)=>evidence.before[i]?.exists===false && x.exists===true);
  if(!change)throw Error('No single verified documentation handoff was found.');
  const previous=evidence.before.find(x=>x.line===change.line && !x.exists);
  if(!previous)throw Error('No matching original link evidence was found.');
  const html=`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'">
<title>LIMINAL OS · Studio release card</title>
<style>
:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#10201e;color:#eff8ef;font:1rem/1.6 system-ui,sans-serif}main{max-width:58rem;margin:3rem auto;padding:1.75rem;border:1px solid #648681;border-radius:1rem;background:#182a28}h1{line-height:1.12;margin:.15em 0;font-size:clamp(1.6rem,5vw,3rem)}h2{margin:1.2rem 0 .35rem;font-size:1.15rem}.eyebrow{color:#aff2d1;font-weight:700;letter-spacing:.11em}p{margin:.5rem 0}code,dd{overflow-wrap:anywhere}dt{font-weight:700;color:#c7e9da}dd{margin:0 0 .5rem}ul{padding-left:1.25rem}.footer{border-top:1px solid #648681;padding-top:.85rem;color:#c7e9da}@media(max-width:60rem){main{margin:1rem}}@media print{body,main{background:#fff;color:#111}main{margin:0;border:0;padding:0}.eyebrow,dt,.footer{color:#111}}
</style>
</head>
<body><main>
<p class="eyebrow">LIMINAL OS / STUDIOS</p>
<h1>${escape(studio.label)}</h1>
<p><strong>Release card · Local documentation handoff</strong></p>
<p>Evaluation #${item.id} passed and is the selected local promotion. This is a snapshot, not a published release or a claim that a repository was changed.</p>
<h2>Verified finding</h2>
<p><code>README.md:${change.line}</code> — proposed link target changed from <code>${escape(previous.target)}</code> to <code>${escape(change.target)}</code>. The original was not modified by this evidence check.</p>
<ul>${Object.values(checks).map(label=>'<li>'+escape(label)+': Pass</li>').join('')}</ul>
<h2>Evidence record</h2>
<dl><dt>Run mode</dt><dd>${escape(modes[evidence.mode]||evidence.mode)}</dd>
<dt>Closing Shift receipt</dt><dd>#${evidence.id}</dd>
<dt>Evaluation policy</dt><dd>${escape(item.policy)}</dd>
<dt>Evaluated</dt><dd><time datetime="${escape(evaluated)}">${escape(evaluated)}</time></dd>
<dt>Local decision</dt><dd>#${decision.id} (${escape(decision.kind)}) · <time datetime="${escape(selected)}">${escape(selected)}</time></dd>
<dt>Sample-source SHA-256</dt><dd><code>${evidence.sourceDigest}</code></dd>
<dt>Linked-evidence SHA-256</dt><dd><code>${link.digest}</code></dd>
<dt>Proposed-patch SHA-256</dt><dd><code>${evidence.patchDigest}</code></dd></dl>
<p class="footer">Prepared for local review. The hashes identify the evaluated inputs and evidence; they do not establish a publisher signature.</p>
</main></body></html>
`;
  return {html,filename:'studio-release-'+studioId.slice(0,8)+'-evaluation-'+evaluationId+'.html',sha256:hash(html),
    studioId,evaluationId,receiptId:item.receipt};
}
module.exports={renderStudioReleaseCard};
