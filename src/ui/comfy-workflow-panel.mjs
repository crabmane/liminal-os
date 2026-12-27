import {inspectComfyWorkflow,COMFY_LIMIT} from './comfy-workflow.mjs';
export function comfyWorkflowPanel({node,button,text,row,comfyCurrent}){
 const root=node('section',null,{'aria-label':'Offline ComfyUI workflow inspector'});
 const body=node('div'),out=node('div',null,{role:'status','aria-live':'polite'}),input=node('textarea',null,{'aria-label':'Pasted ComfyUI API-format JSON',maxlength:String(COMFY_LIMIT.bytes),rows:6,autocomplete:'off',spellcheck:'false'});
 let obsolete=false;
 const active=()=>{if(obsolete||!root.isConnected||!comfyCurrent())return false;for(let e=root;e;e=e.parentElement)if(e.inert||e.hasAttribute('inert'))return false;return true;};
 const clear=()=>{input.value='';out.replaceChildren();inspect.disabled=true;};
 const inspect=button('Inspect supplied workflow locally',()=>{
  if(!active()||!root.contains(input)||!root.contains(out)||!root.contains(inspect)||!input.value)return;
  out.replaceChildren();
  try{
   const v=inspectComfyWorkflow(input.value);if(!active())return;
   const report=node('section',null,{'aria-label':'Offline ComfyUI graph report'});
   report.append(node('h4','Supported bounded graph structure'),text(v.nodeCount+' nodes · '+v.linkCount+' recorded links · '+v.unrecognizedCount+' unrecognized class nodes.'));
   const nodes=node('ul');for(const n of v.nodes)nodes.append(node('li','Node '+n.id+' · '+(n.className??'Unrecognized/custom class (name withheld)')+' · '+n.literalCount+' literal inputs · '+n.linkCount+' linked inputs'));report.append(nodes);
   const edges=node('ul');for(const e of v.links)edges.append(node('li','Node '+e.source+' output '+e.output+' → node '+e.target));report.append(node('h5','Recorded link edges'),edges);
   report.append(text('Only graph shape and references were checked. Familiar class labels are from a small example catalogue, not a local installation. Unrecognized classes are unsupported by this inspector; they may be legitimate built-in or custom dependencies. Installed classes, input names/types, output availability, models, files and execution compatibility remain unverified. No input value, prompt, path, model name, title or unknown class name is included in this report.',true));
   out.replaceChildren(report);
  }catch{if(active())out.replaceChildren(text('Inspection unavailable. Use a bounded Export Workflow (API) JSON graph with unique decimal node IDs, supported scalar/link inputs, no dangling references and no cycles. Canvas-save JSON, nested/literal arrays, extended node metadata and other graph formats are unsupported. No partial report was prepared.',true));}
 });
 const reset=()=>{obsolete=true;clear();input.disabled=true;discard.disabled=true;open.disabled=true;body.replaceChildren();};
 const discard=button('Clear supplied workflow',()=>{if(active())clear();});
 const open=button('Open ComfyUI Workflow Inspector',()=>{if(active()&&root.contains(body)&&!body.contains(input)){clear();body.replaceChildren(input,row(inspect,discard),out);}});
 for(const event of ['input','change'])input.addEventListener(event,()=>{if(active()){out.replaceChildren();inspect.disabled=!input.value;}});
 root.addEventListener('liminal-comfy-workflow-reset',reset);
 root.addEventListener('liminal-comfy-workflow-clear',()=>clear());
 root.append(node('h3','Creative Studios · offline ComfyUI graph inspector'),text('Paste only non-secret JSON you are authorized to inspect from ComfyUI File → Export Workflow (API). Maximum 128 KiB, 128 nodes, 512 links. This local session preview never opens files, installs nodes, connects to ComfyUI, renders media, stores JSON or sends it anywhere.',true),open,body);return root;
}
