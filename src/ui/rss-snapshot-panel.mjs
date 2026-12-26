import {compareRssSnapshots,LIMIT} from './rss-snapshot.mjs';
export const RESET='liminal-rss-snapshot-reset',SCRUB='liminal-rss-snapshot-clear';
export function rssSnapshotPanel({node,button,row,text,isCurrent}){
 const root=node('section',null,{'aria-label':'Offline publication snapshot comparison'}),out=node('div',null,{role:'status','aria-live':'polite'});
 const old=node('textarea',null,{'aria-label':'Earlier RSS 2.0 snapshot',maxlength:String(LIMIT.bytes),rows:'5',autocomplete:'off',spellcheck:'false'});
 const next=node('textarea',null,{'aria-label':'Later RSS 2.0 snapshot',maxlength:String(LIMIT.bytes),rows:'5',autocomplete:'off',spellcheck:'false'});
 const checked=node('input',null,{type:'checkbox','aria-label':'Confirm these snapshots are from the same publication'});
 const label=node('label');label.append(checked,node('span','I confirm these are two snapshots from the same publication, in earlier/later order.'));
 let revoked=false;
 const active=()=>{if(revoked||!root.isConnected||!isCurrent())return false;for(let e=root;e;e=e.parentElement)if(e.inert||e.hasAttribute('inert'))return false;return true;};
 const reset=()=>{checked.checked=false;compare.disabled=true;out.replaceChildren(text('Paste both snapshots and confirm their order before comparing.',true));};
 function scrub(){old.value='';next.value='';reset();}
 function revoke(){revoked=true;scrub();old.disabled=true;next.disabled=true;checked.disabled=true;clear.disabled=true;out.replaceChildren();}
 const clear=button('Clear pasted snapshots',()=>{if(active())scrub();});
 const date=d=>d.state==='recorded'?d.value:d.state==='not-reported'?'not reported':'unavailable';
 const item=e=>e.title+' · recorded date: '+date(e.date);
 const compare=button('Compare supplied RSS snapshots',()=>{
  if(!active()||!checked.checked||!old.value||!next.value||!root.contains(compare)||!root.contains(old)||!root.contains(next)||!root.contains(checked)||!root.contains(out))return;
  out.replaceChildren(text('Comparing supplied metadata locally…',true));
  try{
   const v=compareRssSnapshots(old.value,next.value);if(!active())return;
   const report=node('section',null,{'aria-label':'Compared publication metadata'});
   report.append(node('h4','Recorded channel: '+v.channelTitle),text(v.beforeCount+' earlier listed items · '+v.afterCount+' later listed items. Only the two supplied documents were compared.',true));
   for(const [caption,items,format] of [
    ['Newly listed',v.newlyListed,item],['No longer listed',v.noLongerListed,item],
    ['Changed title/date metadata',v.changed,e=>item(e.before)+' → '+item(e.after)+' · '+e.fields.join(', ')+(e.dateIndeterminate?' · date unavailable for comparison':'')],
    ['Unchanged compared metadata',v.unchanged,item],['Date unavailable for comparison',v.indeterminate,e=>item(e.before)+' → '+item(e.after)]
   ]){
    report.append(node('h5',caption+' · '+items.length));
    if(items.length){const list=node('ul');for(const e of items)list.append(node('li',format(e)));report.append(list);}
   }
   report.append(text('Entries match by the exact recorded GUID only, with matching supplied channel title and link. No longer listed is not a deletion. Unchanged compared metadata is not an unchanged article. Source identity, dates and publication claims are not independently verified. No website, body, raw GUID or link was opened, copied, stored or sent.',true));
   out.replaceChildren(report);
  }catch{if(active())out.replaceChildren(text('Comparison unavailable. Use bounded RSS 2.0 snapshots with matching channel title/link and unique GUIDs and plain titles for all items. No partial result was prepared.',true));}
 });
 for(const el of [old,next])for(const event of ['input','change'])el.addEventListener(event,()=>{if(active())reset();});
 checked.addEventListener('change',()=>{if(!active())return;compare.disabled=!(checked.checked&&old.value&&next.value);out.replaceChildren(text(checked.checked?'Ready for one local comparison.':'Confirm the two snapshots before comparing.',true));});
 root.addEventListener(RESET,revoke);root.addEventListener(SCRUB,scrub);
 root.append(node('h3','Research Institute · offline publication comparison'),text('Paste two RSS 2.0 XML snapshots (no more than 128 KiB and 100 items each). No live feeds, subscriptions, background monitoring, external downloads, model or storage. Unsupported namespaces, Atom/RDF, DTDs and malformed XML are refused.',true),old,next,label,row(compare,clear),out);reset();return root;
}
