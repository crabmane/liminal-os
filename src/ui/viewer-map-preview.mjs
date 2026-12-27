// Purely local display overlay, never a world or operation state mutation.
const effects=Object.freeze({
  'lights-accent':{className:'viewer-map-light',label:'Lighting accent'},
  'weather-mist':{className:'viewer-map-mist',label:'Mist'},
  'dance-gesture':{className:'viewer-map-gesture',label:'Gesture cue'}
});
export function createViewerMapPreview({picture,route}){
  let current=null,lastRoute=null,epoch={};
  function clear(slot=current){
    if(!slot||current!==slot)return;
    current=null;slot.observer?.disconnect();slot.element.remove();try{slot.onClear?.();}catch{}
  }
  function reconcile(){
    let next=null;try{next=route();}catch{}
    if(next!==lastRoute){lastRoute=next;epoch={};clear();}
    const slot=current;
    if(slot)try{if(!slot.valid()||next!==slot.route||!slot.element.isConnected||!picture.isConnected||globalThis.document?.hidden)clear(slot);}catch{clear(slot);}
  }
  function mount(panelCurrent){
    const allowed=()=>{try{return panelCurrent()&&picture.isConnected&&!!picture.parentElement&&!globalThis.document?.hidden&&route()!==null;}catch{return false;}};
    function capture(){reconcile();return allowed()?epoch:null;}
    function apply(effect,ownerCurrent,expectedEpoch,onClear){
      reconcile();
      if(!Object.hasOwn(effects,effect)||expectedEpoch!==epoch||!allowed()||typeof ownerCurrent!=='function'||!ownerCurrent())return null;
      const style=effects[effect],element=picture.ownerDocument.createElement('div');
      element.className='viewer-map-preview '+style.className;
      element.setAttribute('data-viewer-map-preview',''); // No viewer-supplied class or text.
      const label=picture.ownerDocument.createElement('span');label.className='viewer-map-preview-label';
      label.textContent='Cosmetic viewer preview, not real events · '+style.label;
      element.append(label);
      clear();
      const slot={element,route:route(),valid:()=>allowed()&&ownerCurrent(),observer:null,onClear};
      current=slot;
      try{
        picture.parentElement.append(element);
        // Defensive detached-panel cleanup even if normal route cleanup was missed.
        const Observer=picture.ownerDocument.defaultView?.MutationObserver;
        if(!Observer)throw Error('No detach observation.');
        slot.observer=new Observer(reconcile);slot.observer.observe(picture.ownerDocument.body,{childList:true,subtree:true});
        reconcile();
      }catch{clear(slot);}
      return current===slot?()=>clear(slot):null; // A stale cleanup never affects a newer slot.
    }
    return Object.freeze({allowed,capture,apply});
  }
  return Object.freeze({mount,reconcile,clear:()=>{epoch={};clear();}});
}
