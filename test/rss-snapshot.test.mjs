import test from 'node:test';
import assert from 'node:assert/strict';
import {compareRssSnapshots,LIMIT} from '../src/ui/rss-snapshot.mjs';

test('external grammar and input allocation excess are rejected before any parser invocation',t=>{
 const old=globalThis.DOMParser;
 let calls=0;
 globalThis.DOMParser=class { constructor(){calls++;throw Error('Unexpected parser');} };
 t.after(()=>{if(old===undefined)delete globalThis.DOMParser;else globalThis.DOMParser=old;});
 for(const input of [
  null, {}, '', '\u0000', 'x'.repeat(LIMIT.bytes+1), 'é'.repeat(LIMIT.bytes/2+1),
  '<a/>'.repeat(LIMIT.nodes+1), '<?xml-stylesheet href="https://external.invalid/x"?>',
  '<!DOCTYPE rss [<!ENTITY x SYSTEM "https://external.invalid/x">]>',
  '<?xml version="1.0" encoding="UTF-16"?>', '<?xml version="1.1"?>',
  '<?xml version="1.0"?><?external x?>','<rss><![CDATA[<?unsafe?>]]></rss>',
 ])assert.throws(()=>compareRssSnapshots(input,'unused'),/Unsupported or invalid bounded RSS/);
 assert.equal(calls,0);
});
