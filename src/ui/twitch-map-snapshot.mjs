// Separate private physical CRT, not the public OBS overlay or cosmetic effects.
export function createTwitchMapSnapshot({picture,route}){
 let slot=null,last=null,epoch={},blurred=false;
 const doc=picture.ownerDocument,win=doc.defaultView;
 function clear(s=slot){
  if(!s||slot!==s)return;slot=null;
  clearTimeout(s.timer);s.observer?.disconnect();s.element.replaceChildren();s.element.remove();
  try{s.onClear?.();}catch{}
 }
 function invalidate(){epoch={};clear();}
 function reconcile(){
  let r=null;try{r=route();}catch{}
  if(r!==last){last=r;invalidate();}
  if(slot)try{if(!slot.valid()||!picture.isConnected||!slot.element.isConnected||doc.hidden||performance.now()>=slot.expires||Date.now()<slot.wallStart||Date.now()>=slot.wallEnd)clear(slot);}catch{clear(slot);}
 }
 // Invalidate outstanding native review epoch as well as a displayed snapshot.
 win?.addEventListener('blur',()=>{blurred=true;invalidate();});win?.addEventListener('focus',()=>{blurred=false;});win?.addEventListener('pagehide',()=>{blurred=true;invalidate();});
 doc.addEventListener('visibilitychange',()=>{if(doc.hidden)invalidate();});
 function mount(panelCurrent){
  const allowed=()=>{try{return panelCurrent()&&picture.isConnected&&!!picture.parentElement&&!doc.hidden&&!blurred&&route()!==null;}catch{return false;}};
  const capture=()=>{reconcile();return allowed()?epoch:null;};
  function show(rows,ttlMs,expected,ownerCurrent,onClear){
   reconcile();
   if(!allowed()||expected!==epoch||!ownerCurrent()||!Array.isArray(rows)||rows.length<1||rows.length>8||rows.some(r=>!r||Object.keys(r).length!==2||typeof r.text!=='string'||r.text.length<1||r.text.length>500||/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(r.text)||!Number.isSafeInteger(r.receivedAtMs)||r.receivedAtMs<0||r.receivedAtMs>8640000000000000)||rows.reduce((n,r)=>n+new TextEncoder().encode(r.text).length,0)>2048||!Number.isSafeInteger(ttlMs)||ttlMs<1||ttlMs>30000)return null;
   const element=doc.createElement('section');element.className='twitch-map-crt';element.setAttribute('data-private-twitch-crt','');element.setAttribute('aria-label','Private local Twitch chat snapshot');
   const heading=doc.createElement('h3');heading.textContent='PRIVATE CRT · TWITCH SNAPSHOT';
   const label=doc.createElement('p');label.textContent='Manually selected receipts · not live chat · owner-approved local only';
   const list=doc.createElement('ol');
   for(const r of rows){const li=doc.createElement('li');li.textContent=new Date(r.receivedAtMs).toISOString()+' — '+r.text;list.append(li);}
   element.append(heading,label,list);clear();
   const s={element,onClear,valid:()=>allowed()&&ownerCurrent()&&expected===epoch,expires:performance.now()+ttlMs,wallStart:Date.now(),wallEnd:Date.now()+ttlMs,observer:null,timer:null};
   slot=s;
   try{
    const Observer=win?.MutationObserver;if(!Observer)throw Error();
    picture.parentElement.append(element);s.observer=new Observer(reconcile);s.observer.observe(doc.body,{childList:true,subtree:true});
    s.timer=setTimeout(()=>clear(s),ttlMs);s.timer?.unref?.();reconcile();
   }catch{clear(s);}
   return slot===s?()=>clear(s):null;
  }
  return Object.freeze({allowed,capture,show});
 }
 return Object.freeze({mount,reconcile,clear:invalidate});
}
