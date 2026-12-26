'use strict';
// Synthetic documented REST v1 metadata, never a user's actual model inventory.
function model(type,key,loaded=0){
 return {type,publisher:'PRIVATE publisher',key,display_name:'PRIVATE display name',...(type==='llm'?{architecture:'fixture',capabilities:{vision:false,trained_for_tool_use:true,reasoning:{allowed_options:['off','on'],default:'off'}},description:'PRIVATE /home/example/model.gguf',variants:[key+'@q4'],selected_variant:key+'@q4'}:{}),
  quantization:{name:'Q4_K_M',bits_per_weight:4.5},size_bytes:12345678,params_string:null,
  loaded_instances:Array.from({length:loaded},(_,i)=>({id:key+'-PRIVATE-instance-'+i,config:{context_length:4096,...(type==='llm'?{eval_batch_size:128,parallel:2,flash_attention:true,num_experts:0,offload_kv_cache_to_gpu:true}:{})}})),
  max_context_length:type==='decision'?null:4096,format:type==='decision'?null:'gguf',...(type==='decision'?{decision_type:'fixture',has_vision_adapter:false}:{})};
}
function inventory(){return {models:[model('llm','PRIVATE-llm-one',2),model('llm','PRIVATE-llm-two'),model('embedding','PRIVATE-embed',1),model('decision','PRIVATE-decision')]};}
module.exports={model,inventory};
