import test from 'node:test';import assert from 'node:assert/strict';
import {inspectComfyWorkflow,COMFY_LIMIT} from '../src/ui/comfy-workflow.mjs';
const api={
 '3':{class_type:'KSampler',inputs:{seed:123456789,steps:20,cfg:8,model:['4',0],positive:['6',0],negative:['7',0],latent_image:['5',0]}},
 '4':{class_type:'CheckpointLoaderSimple',inputs:{ckpt_name:'PRIVATE_MODEL.safetensors'},_meta:{title:'PRIVATE_TITLE'}},
 '5':{class_type:'EmptyLatentImage',inputs:{width:512,height:512,batch_size:1}},
 '6':{class_type:'CLIPTextEncode',inputs:{text:'PRIVATE_PROMPT <img src="https://localhost.invalid/SECRET_PATH">',clip:['4',1]}},
 '7':{class_type:'CLIPTextEncode',inputs:{text:'PRIVATE_NEGATIVE',clip:['4',1]}},
 '8':{class_type:'VAEDecode',inputs:{samples:['3',0],vae:['4',2]}},
 '9':{class_type:'SaveImage',inputs:{filename_prefix:'PRIVATE_PATH/asset',images:['8',0]}}
};
const raw=x=>JSON.stringify(x);
test('official API-format representative graph projects only actual node labels, counts and edges',()=>{
 const v=inspectComfyWorkflow(raw(api));
 assert.deepEqual(v,{nodeCount:7,linkCount:9,unrecognizedCount:0,nodes:[
  {id:'3',className:'KSampler',literalCount:3,linkCount:4},{id:'4',className:'CheckpointLoaderSimple',literalCount:1,linkCount:0},{id:'5',className:'EmptyLatentImage',literalCount:3,linkCount:0},{id:'6',className:'CLIPTextEncode',literalCount:1,linkCount:1},{id:'7',className:'CLIPTextEncode',literalCount:1,linkCount:1},{id:'8',className:'VAEDecode',literalCount:0,linkCount:2},{id:'9',className:'SaveImage',literalCount:1,linkCount:1}
 ],links:[{source:'4',output:0,target:'3'},{source:'6',output:0,target:'3'},{source:'7',output:0,target:'3'},{source:'5',output:0,target:'3'},{source:'4',output:1,target:'6'},{source:'4',output:1,target:'7'},{source:'3',output:0,target:'8'},{source:'4',output:2,target:'8'},{source:'8',output:0,target:'9'}]});
 assert.doesNotMatch(raw(v),/PRIVATE|SECRET|localhost|ckpt_name|filename_prefix|123456789/);
 const custom=inspectComfyWorkflow(raw({...api,'10':{class_type:'PRIVATE_UNKNOWN',inputs:{value:'script:execute()',linked:['9',42]}}}));
 assert.equal(custom.unrecognizedCount,1);assert.deepEqual(custom.nodes.at(-1),{id:'10',className:null,literalCount:1,linkCount:1});assert.deepEqual(custom.links.at(-1),{source:'9',output:42,target:'10'});assert.doesNotMatch(raw(custom),/PRIVATE|execute/);
});
test('strict bounded subset refuses malformed, duplicate, ambiguous, unsupported, cyclic and dangling graphs',()=>{
 const n=(inputs={},extra={})=>({class_type:'SaveImage',inputs,...extra}); const bad=[
 undefined,42,'','null','[]','{}','{"nodes":[],"links":[]}','{"prompt":{}}','{"01":{"class_type":"SaveImage","inputs":{}}}',
 '{"1":{"inputs":{},"class_type":"SaveImage"},"\\u0031":{"inputs":{},"class_type":"KSampler"}}',
 '{"1":{"class_type":"SaveImage","inputs":{"x":1,"\\u0078":2}}}',
 '{"1":{"class_type":"SaveImage","class_type":"KSampler","inputs":{}}}',
 '{"1":{"class_type":"SaveImage","inputs":{"__proto__":1}}}',
 '{"1":{"class_type":"SaveImage","inputs":{"x":1e999}}}',
 '{"1":{"class_type":"SaveImage","inputs":{"x":"\\ud800"}}}',
 '{"1":{"class_type":"SaveImage","inputs":{"x":"\\u0000"}}}',
 '{"1":{"class_type":"SaveImage","inputs":{"x":'+'['.repeat(15)+'1'+']'.repeat(15)+'}}}',
 raw({'1':n({x:['1',0]})}),raw({'1':n({x:['2',0]})}),raw({'1':n({x:[1,0]})}),raw({'1':n({x:['2',0]}),'2':n({x:['1',0]})}),
 raw({'1':n({x:['2',-1]}),'2':n()}),raw({'1':n({x:['2',256]}),'2':n()}),raw({'1':n({x:['2',0.5]}),'2':n()}),
 raw({'1':n({x:['2',0,1]}),'2':n()}),raw({'1':n({x:[]})}),raw({'1':n({x:{url:'https://localhost.invalid'}})}),
 raw({'1':n({}, {extra:1})}),raw({'1':n({}, {_meta:{title:'a',other:1}})}),
 raw({'1':n({x:'😀'.repeat(70000)})}),raw({'1':n({x:'a'.repeat(COMFY_LIMIT.string+1)})}),
 raw(Object.fromEntries(Array.from({length:129},(_,i)=>[String(i),n()]))),
 raw({'1':n(Object.fromEntries(Array.from({length:65},(_,i)=>['i'+i,1])))}),
 raw(Object.fromEntries([['0',n()],...Array.from({length:9},(_,i)=>[String(i+1),n(Object.fromEntries(Array.from({length:64},(_,j)=>['i'+j,['0',j]])))])]))
 ];for(const [i,b] of bad.entries())assert.throws(()=>inspectComfyWorkflow(b),/Unsupported or invalid bounded/,String(i));
 // A structurally valid graph can contain parallel edges and isolated nodes.
 const good=inspectComfyWorkflow(raw({'1':n(),'2':n({a:['1',0],b:['1',0]}),'3':n({v:null,f:false,num:-0.5})}));
 assert.equal(good.linkCount,2);assert.equal(good.nodes[2].literalCount,3);
});
