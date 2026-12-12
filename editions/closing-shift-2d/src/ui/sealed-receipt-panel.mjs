const describeCounts=counts=>counts===null?'not recorded':counts.broken+' missing of '+counts.checked+' checked';
const date=ms=>new Date(ms).toLocaleString();
export function sealedReceiptSource({call,node,button,box,text,say},r){
  const host=node('section',null,{'aria-label':'Encrypted receipt export'});
  const result=node('section');
  const count=list=>Array.isArray(list)?{checked:list.length,broken:list.filter(x=>!x.exists).length}:null;
  const start=button('Approve encrypted export…',async()=>{
    start.disabled=true;
    try{
      const out=await call('sealedExport',{receiptId:r.id,approved:true});
      if(!host.isConnected)return;
      if(!out){say('Encrypted export cancelled.');return;}
      const code=node('input',null,{type:'text',readonly:true,autocomplete:'off',spellcheck:'false','aria-label':'New receipt code'});
      code.value=out.code;
      result.replaceChildren(text('Save this code securely before leaving. The app will not store it. Give it only to the intended recipient through a separate trusted channel.',true),
        code,button('Hide receipt code',()=>{code.value='';result.replaceChildren();}));
      say('Encrypted file saved. Nothing was sent.');
    }catch(e){if(host.isConnected)say(e.message);}
    finally{start.disabled=false;}
  });
  host.append(box(node('h3','Encrypted receipt file'),text(
    'Export receipt #'+r.id+' · '+r.status+' · '+date(r.created)+'. Before: '+describeCounts(count(r.before))+
    '. After: '+describeCounts(count(r.after))+'. No patch, paths, world name, or files.',true),
    text('The file is unreadable without its separate receipt code. Anyone who obtains both can open it.',true),
    start,result));
  return host;
}

export async function sealedReceiptInbox(host,{call,node,button,box,text,say,act,projectId}){
  const preview=node('section'), result=node('section');
  const code=node('input',null,{type:'password',autocomplete:'off',spellcheck:'false',
    maxlength:43,'aria-label':'Receipt code from sender',placeholder:'43-character receipt code'});
  const open=button('Approve and choose encrypted receipt…',async()=>{
    if(!code.value.trim()){say('Enter the receipt code from the sender.');return;}
    const value=code.value.trim();
    code.value='';
    open.disabled=true;
    try{
      const plan=await call('sealedPreview',projectId,{code:value,approved:true});
      if(!host.isConnected){
        if(plan)await call('sealedDiscard',projectId,plan.token);
        return;
      }
      if(!plan){say('Encrypted receipt selection cancelled.');return;}
      const s=plan.summary;
      preview.replaceChildren(box(text('External receipt #'+s.receipt+' · '+s.status+' · '+date(s.checkedAt)),
        text('Before: '+describeCounts(s.before)+'. After: '+describeCounts(s.after)+'. This is a supplied summary, not a locally verified receipt.',true),
        button('Approve encrypted summary import into this project',()=>act(async()=>{
          const r=await call('sealedImport',projectId,{token:plan.token,fingerprint:plan.fingerprint,approved:true});
          say(r.alreadyImported?'This file is already imported.':'External summary saved in this project.');
        }),true),
        button('Cancel encrypted receipt import',async()=>{
          try{await call('sealedDiscard',projectId,plan.token);}catch(e){if(host.isConnected)say(e.message);}
          finally{preview.replaceChildren();open.disabled=false;}
        })));
      say('Review the external summary before importing.');
    }catch(e){if(host.isConnected)say(e.message);}
    finally{open.disabled=preview.childNodes.length>0;}
  });
  host.append(node('h3','Encrypted receipt files'),
    text('Open a file and code from someone you trust. Opening shows a preview; a separate approval saves only the summary in this project.',true),
    code,open,preview,result);
  const saved=await call('sealedList',projectId);
  if(!host.isConnected)return;
  for(const {summary:s,fingerprint} of saved)result.append(box(
    text('Imported external summary · receipt #'+s.receipt+' · '+s.status+' · '+date(s.checkedAt)),
    text('Before: '+describeCounts(s.before)+'. After: '+describeCounts(s.after)+'.',true),
    text('Stored fingerprint '+fingerprint,true)));
}
