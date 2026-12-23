// Works Electron's visual recipe editor without a window, for the evidence that both editions are held to.
import {visualGraphEditor} from '../src/ui/graph-editor.mjs';

class Element {
  constructor(tag,text,attributes={}){Object.assign(this,{tag,textContent:text??'',attributes:{...attributes},children:[],events:{},value:attributes?.value});}
  append(...nodes){this.children.push(...nodes);if(this.tag==='select')this.value??=nodes[0].value;}
  replaceChildren(){this.children=[];}
  addEventListener(name,act){(this.events[name]??=[]).push(act);}
  dispatchEvent(event){for(const act of this.events[event.type]??[])act(event);}
  getAttribute(name){return this.attributes[name]??null;}
  querySelectorAll(){return this.all().filter(e=>e.attributes['aria-label']);}
  all(){return this.children.flatMap(e=>[e,...e.all()]);}
  focus(){}
}

export function drive(data){
  const node=(tag,text,attributes)=>new Element(tag,text,attributes??{});
  const button=(text,act)=>Object.assign(node('button',text),{press:act});
  const editor=Object.assign(node('textarea'),{value:JSON.stringify(data),ownerDocument:{defaultView:{Event:class{constructor(type){this.type=type;}}}}});
  const {host}=visualGraphEditor({node,button,text:(text)=>node('p',text),editor});
  const named=(caption)=>host.all().find(e=>e.textContent===caption||e.attributes['aria-label']===caption);
  return {
    // What can be done now: the ticks, with a star on those that are set, and the steps that can go.
    shown:()=>[host.all().filter(e=>e.attributes.type==='checkbox').map(e=>(e.checked?'*':'')+e.attributes['aria-label']),
      host.all().filter(e=>e.press&&e.textContent.startsWith('Remove ')).map(e=>e.textContent.slice(7))],
    steps:()=>JSON.parse(editor.value).steps,
    act([what,id,other]){
      if(what==='add'){named('New step type').value=id;named('Add step').press();}
      else if(what==='remove')named('Remove '+id).press();
      else{const tick=named(id+' after '+other);tick.checked=!tick.checked;tick.dispatchEvent({type:'change'});}
    }
  };
}
