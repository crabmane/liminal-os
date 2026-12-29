const turns=new WeakMap();
// True while the keyboard is in a field inside el.
export function typingIn(el,doc=globalThis.document){
  const a=doc?.activeElement;
  return !!a&&el.contains(a)&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
}
// True while text inside el is selected: someone reads or copies it, and a new page would let go of it.
export function readingIn(el,doc=globalThis.document){
  const s=doc?.getSelection?.();
  return !!s&&!s.isCollapsed&&!!s.anchorNode&&el.contains(s.anchorNode);
}
// True while el shows something that is shown once and is gone with the next drawing (a secret). Only
// what the person does may take it away.
export const showsOnce=(el)=>!!el.querySelector('[data-once]');
// make() returns the section, or a promise of it; failed(err) returns what to show instead.
// Resolves to true when the section was made, false when it could not be.
// Without inUse the redraw follows something the person did: the old section belongs to the state
// before it and is inert until the new one shows. With inUse the redraw is one nobody asked for (a
// live event): the old section stays usable while the new one is made, and when inUse() is true as
// the new one arrives, the new one is set aside. An inert field drops a click and the typing after it
// without a word, so a section is never frozen, or replaced, under someone who is typing in it.
export function fill(holder,make,failed,inUse){
  const turn=(turns.get(holder)??0)+1;
  turns.set(holder,turn);
  if(!inUse)holder.inert=true;
  const latest=()=>turns.get(holder)===turn;
  const show=(section)=>{
    if(!latest())return;
    // A holder that is still inert waits on an earlier redraw this one overtook: nobody can be using it.
    if(inUse&&!holder.inert&&inUse())return;
    if(section&&holder.isConnected)holder.replaceChildren(section);
    holder.inert=false;
  };
  return Promise.resolve().then(make).then((section)=>{show(section);return true;},(err)=>{show(failed(err));return false;});
}
