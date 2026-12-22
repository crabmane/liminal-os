// Filling a part of the page with a section that takes a moment to make (it asks the main process
// several things first). What the holder shows stays on screen until the new section is ready, so
// a panel that redraws on every live event does not flash empty. While it waits, the old section
// takes no clicks or focus: its buttons belong to a state that is being replaced. When two fills
// overlap, only the one started last is shown.
const turns=new WeakMap();
// make() returns the section, or a promise of it; failed(err) returns what to show instead.
// Resolves to true when the section was made, false when it could not be.
export function fill(holder,make,failed){
  const turn=(turns.get(holder)??0)+1;
  turns.set(holder,turn);
  holder.inert=true;
  const latest=()=>turns.get(holder)===turn;
  const show=(section)=>{
    if(!latest())return;
    if(section&&holder.isConnected)holder.replaceChildren(section);
    holder.inert=false;
  };
  return Promise.resolve().then(make).then((section)=>{show(section);return true;},(err)=>{show(failed(err));return false;});
}
