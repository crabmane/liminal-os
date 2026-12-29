import test from 'node:test';
import assert from 'node:assert/strict';
import { stationFinder, panelCommand } from '../src/ui/station-finder.mjs';

class Element {
  constructor(attrs={}) { this.children=[]; this.attrs={...attrs}; this.id=attrs.id; this.textContent=''; this.listeners={}; this.value=''; this.open=false; }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children=items; }
  setAttribute(k,v) { this.attrs[k]=v; }
  removeAttribute(k) { delete this.attrs[k]; }
  addEventListener(k,f) { this.listeners[k]=f; }
  focus() {}
  showModal() { this.open=true; }
  close() { this.open=false; }
  fire(k,data={}) { const e={preventDefault(){this.prevented=true;}, ...data}; this.listeners[k]?.(e); return e; }
}

test('fixed open phrases map only to approved panel IDs, never caller text or executable actions', () => {
  for (const [phrase,id] of [['open treasury','treasury'],['OPEN  PLANNING ROOM','planning'],['open approval office','approvals'],['open memory archive','memory']])
    assert.equal(panelCommand(phrase)?.id,id);
  for (const phrase of ['open','open pause dispatch','open treasury; pause dispatch','open treasury\n','open https://example.invalid','open __proto__','open <script>','open treasury then open memory','open '+ 'a'.repeat(101)]) assert.equal(panelCommand(phrase)?.id,undefined,phrase);
  for (const phrase of ['treasury','>TRS','=2+2','@crew']) assert.equal(panelCommand(phrase),null);
});

test('mounted Finder previews, explicitly confirms, and refuses stale command intent', () => {
  const previous=globalThis.document;
  const fields=Object.fromEntries(['dialog','query','results','route','action','preview','clear','count','close'].map(k=>['finder-'+k,new Element()]));
  globalThis.document={getElementById:k=>fields[k]};
  try {
    let world='a'; const calls=[];
    const finder=stationFinder({
      node:(_tag,text,attrs)=>Object.assign(new Element(attrs),{textContent:text??''}),
      snapshot:()=>({world,from:'nexus',crew:[],pins:[]}),
      navigate:(...args)=>calls.push(args),
    });
    const input=fields['finder-query'],route=fields['finder-route'],preview=fields['finder-preview'],results=fields['finder-results'];
    const type=value=>{input.value=value;input.fire('input');};
    finder.open(); type('open treasury');
    assert.match(preview.textContent,/Open Treasury/);assert.equal(route.hidden,false);assert.equal(results.children.length,0);
    input.fire('keydown',{key:'Enter'});assert.equal(calls.length,0);
    input.value='open planning room';route.fire('click');assert.equal(calls.length,0);
    type('open treasury');world='b';finder.refresh();route.fire('click');assert.equal(calls.length,0);assert.equal(finder.active(),false);
    finder.open();type('open unsupported');assert.equal(route.hidden,true);route.fire('click');assert.equal(calls.length,0);
    type('open treasury');type('=2+2');assert.equal(route.hidden,true);route.fire('click');assert.equal(calls.length,0);
    type('open treasury');route.fire('click');assert.equal(calls.length,1);assert.equal(calls[0][0].id,'treasury');assert.equal(calls[0][0].kind,'App');assert.equal(calls[0][1],false);assert.equal(finder.active(),false);
    route.fire('click');assert.equal(calls.length,1);
    finder.open();type('>TRS');assert.ok(results.children.length);input.fire('keydown',{key:'Enter'});assert.equal(calls.length,2);assert.equal(calls[1][0].id,'treasury');
  } finally {if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});

test('explicit selected result actions follow app, crew and district selection without initiating work', () => {
  const previous=globalThis.document;
  const fields=Object.fromEntries(['dialog','query','results','route','action','preview','clear','count','close'].map(k=>['finder-'+k,new Element()]));
  globalThis.document={getElementById:k=>fields[k]};
  try {
    let world='a', crew=[{id:'kit',label:'Kit <img>',role:'Builder',status:'idle'}];
    const calls=[];
    const finder=stationFinder({
      node:(_tag,text,attrs)=>Object.assign(new Element(attrs),{textContent:text??''}),
      snapshot:()=>({world,from:'nexus',crew,pins:[]}),
      navigate:(...args)=>calls.push(args),
    });
    const input=fields['finder-query'],action=fields['finder-action'],route=fields['finder-route'];
    const type=value=>{input.value=value;input.fire('input');};
    finder.open(); type('>MEM');
    assert.equal(action.textContent,'Open Memory Archive'); assert.equal(action.hidden,false);
    action.fire('click'); assert.equal(calls[0][0].id,'memory'); assert.equal(calls[0][1],false);
    finder.open(); type('@kit');
    assert.equal(action.textContent,'Inspect Kit <img>'); assert.equal(action.hidden,false);
    crew=[]; action.fire('click'); assert.equal(calls.length,1); assert.equal(action.hidden,true);
    type('#04'); assert.match(action.textContent,/^Visit /); assert.equal(route.hidden,false);
    action.fire('click'); assert.equal(calls[1][0].kind,'District'); assert.equal(calls[1][1],false);
    finder.open(); type('#04'); input.value='>MEM'; action.fire('click'); assert.equal(calls.length,2);
    type('>MEM'); world='b'; action.fire('click'); assert.equal(calls.length,2); assert.equal(finder.active(),false);
    finder.open(); type('=2+2'); assert.equal(action.hidden,true); action.fire('click');
    type('open treasury'); assert.equal(action.hidden,true); action.fire('click'); assert.equal(calls.length,2);
    type('nothing matches'); assert.equal(action.hidden,true);
  } finally {if(previous===undefined)delete globalThis.document;else globalThis.document=previous;}
});
