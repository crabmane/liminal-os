// One provider-local transient list. No shared records, cross-provider search,
// export, derived audience data or analytics. Callers pass validated text only.
const MAX_QUERY=120,MAX_ROWS=50;
const validQuery=x=>typeof x==='string'&&x.length<=MAX_QUERY&&!/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/u.test(x);
export function createProviderFeed(platform,history,node,limit=MAX_ROWS){
  if(!['Twitch','YouTube','Kick'].includes(platform)||!Number.isInteger(limit)||limit<1||limit>MAX_ROWS)throw Error('Unknown provider or feed limit.');
  let rows=[],query='';
  const search=node('div',null,{'aria-label':platform+' message search'});
  const label=node('label','Search retained '+platform+' messages');
  const input=node('input',null,{type:'search',maxlength:MAX_QUERY,autocomplete:'off',spellcheck:false,'aria-label':'Search retained '+platform+' messages'});
  const status=node('p',null,{role:'status','aria-live':'polite','aria-label':platform+' message filter status'});
  // Nesting the input gives native label semantics in addition to its
  // accessible name, without shared IDs across the independent panels.
  label.append(input);search.append(label,status);
  function render(invalid=false){
    const folded=query.toLowerCase();
    const visible=folded?rows.filter(r=>r.text.toLowerCase().includes(folded)):rows;
    history.replaceChildren(...visible.map(e=>node('li',platform+' · '+new Date(e.receivedAtMs).toISOString()+' — '+e.text)));
    input.disabled=rows.length===0;
    status.textContent=invalid?'Search cleared: enter at most '+MAX_QUERY+' literal characters without controls. '+rows.length+' retained local messages.':
      (folded?visible.length+' of '+rows.length+' retained '+platform+' messages match.':rows.length+' retained '+platform+' messages shown.')+' This is only the current local display, not complete chat.';
  }
  function onSearch(){
    if(!rows.length){query='';input.value='';render();return;}
    if(!validQuery(input.value)){query='';input.value='';render(true);return;}
    query=input.value;render();
  }
  input.addEventListener('input',onSearch);
  input.addEventListener('change',onSearch);
  input.addEventListener('search',onSearch);
  function clear(){rows=[];query='';input.value='';render();}
  function append(events){
    rows.push(...events.map(e=>({text:e.text,receivedAtMs:e.receivedAtMs})));
    rows.sort((a,b)=>a.receivedAtMs-b.receivedAtMs);
    rows=rows.slice(-limit);
    render();
  }
  clear();return Object.freeze({clear,append,search});
}
