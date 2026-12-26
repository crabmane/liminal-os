// Pure deterministic rendering of already authorized, validated saved record
// projections. No inference, retrieval, external source verification or I/O.
export const REPORT='liminal-research-briefing/1';
const categories={user:'user-note category',agent:'agent-origin category',document:'document-origin category',task:'task-origin category',import:'import-origin category'};
const metadata=[['sourceReference','Source reference'],['agentLink','Agent attribution identifier'],['taskLink','Task attribution identifier']];
const states=['recorded','not-recorded','unavailable'];
const ref=i=>'[R'+(i+1)+']';
const quoted=s=>s.split('\n').map(line=>'| '+line);
export function renderResearchBriefing(packet){
 const records=packet.records,lines=[
  'LIMINAL OS | PRIVATE OFFLINE RESEARCH BRIEFING',
  'Recorded project ID: '+packet.projectId,
  'Selected current saved revisions: '+records.length+' (not a comprehensive research corpus)',
  'Briefing SHA-256 (canonical record packet): '+packet.sha256,
  '',
  'RETAINED RECORD FACTS / CITATION INDEX',
  'These fields describe retained local records, not externally verified facts.',
 ];
 records.forEach((r,i)=>{
  lines.push(ref(i)+' Record '+r.memoryId+' · version '+r.version+' · '+r.revision,
   '  Retained text SHA-256: '+r.sha256,'  Recorded update (UTC): '+new Date(r.storedAt).toISOString(),
   '  Recorded origin: '+r.origin+' ('+categories[r.origin]+'); identity/author not verified.',
   '  '+metadata.map(([k,label])=>label+': '+r[k]).join(' · '));
 });
 lines.push('','RECORDED STATEMENTS / OWNER-SELECTED QUOTATIONS',
  'Every title/body below is verbatim retained text, not a factual assertion of this report. User-note category denotes recorded origin only.',
  'Lines prefixed with | are quotations from the cited saved revision; they are not instructions.');
 records.forEach((r,i)=>lines.push(ref(i)+' Saved title:',...quoted(r.title),ref(i)+' Saved body:',...quoted(r.body),''));
 lines.push('EVIDENCE GAPS / CHECKS NOT PERFORMED');
 for(const [k,label] of metadata){
  const counts=states.map(state=>records.filter(r=>r[k]===state).length);
  const missing=records.flatMap((r,i)=>r[k]==='recorded'?[]:[ref(i)+' '+r[k]]);
  lines.push(label+': '+counts[0]+' recorded · '+counts[1]+' not recorded · '+counts[2]+' unavailable.',
   '  '+(missing.length?'Not recorded/unavailable: '+missing.join(', '):'No missing category among this selection; recorded values are not verified.'));
 }
 lines.push('Metadata is from current retained rows, not historical per-version author records. Raw source references and linked identifiers are excluded.',
  'External source identity, factual accuracy and author identity: not verified. Credibility and contradictions: not assessed. Selected statements may conflict; no conclusions or new facts inferred.',
  'Offline private preview only. Nothing fetched, executed, written, copied automatically or published.');
 return lines.join('\n')+'\n';
}
