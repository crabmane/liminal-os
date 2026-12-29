const shades={'#':'#101429','.':'#a2a5c9',R:'#ffe9a6',X:'#b1f6d7',D:'#e9b7fa',',':'#424b73'};
const NS='http://www.w3.org/2000/svg';
function draw(w){
  const svg=document.createElementNS(NS,'svg');
  for(const [k,v] of Object.entries({viewBox:'0 0 32 32',role:'img','aria-label':w.name+' with six rooms and a continuous path between thresholds','shape-rendering':'crispEdges',class:'expansion-plan'}))svg.setAttribute(k,v);
  w.tiles.forEach((r,y)=>{for(let x=0;x<r.length;){
    const marker=r[x];let end=x+1;while(r[end]===marker)end++;
    const rect=document.createElementNS(NS,'rect');
    for(const [k,v] of Object.entries({x,y,width:end-x,height:1,fill:shades[marker]??w.color}))rect.setAttribute(k,v);
    svg.append(rect);x=end;
  }});
  return svg;
}
export async function expansionPanel(ctx){
  const {node,button,row,text,box,call,say,expansion,go}=ctx;
  const out=node('div',null,{'data-expansion-panel':''});
  // The finder can name this panel before any gate has been entered.
  if(!expansion){out.append(text('Expansion wings open from a station’s gate on the colony map. Choose a station with a gate, then enter it.'));return out;}
  const {side,station}=expansion;
  let pending=false;
  async function change(input){
    if(pending)return;
    pending=true;
    try{
      const w=await call('expansionChange',{side,...input});
      if(out.isConnected){say('');show(w);out.querySelector('h3')?.focus();}
    }catch(e){if(out.isConnected)say(e.message);}
    finally{pending=false;}
  }
  function show(w){
    out.replaceChildren(node('h3',w.name+' · block '+(w.block+1),{tabindex:-1}),draw(w),
      text('32 × 32 floor plan · Gold: return threshold · Mint: outward threshold · Lilac: doors. Surveying and fit-outs are colony records, not project actions.',true),
      row(button('Return to station',()=>go(station)),button('Previous block',()=>change({action:'visit',block:w.block-1}),false,w.block===0),
        button('Explore outward',()=>change({action:'visit',block:w.block+1}),true,w.block>=4095)));
    for(const r of w.rooms){
      const card=box(node('h4',r.discovered?r.name:'Unsurveyed door '+(r.id+1)));
      card.dataset.expansionRoom=String(r.id);
      if(!r.discovered)card.append(button('Survey door '+(r.id+1),()=>change({action:'discover',block:w.block,room:r.id})));
      else if(r.id===0) card.append(text('Landmark · '+w.landmark));
      else{
        const name=node('input',null,{value:r.use===null?'':r.name,placeholder:r.name,maxlength:40,'aria-label':'Bay '+r.id+' name'});
        const use=node('select',null,{'aria-label':'Bay '+r.id+' use'});
        w.uses.forEach((u,i)=>use.append(node('option',u,{value:i})));use.value=String(r.use??0);
        card.append(text(r.use===null?'Empty bay':'Fit-out: '+w.uses[r.use],true),row(name,use,
          button('Save bay '+r.id,()=>change({action:'build',block:w.block,room:r.id,name:name.value,use:Number(use.value)}))));
      }
      out.append(card);
    }
  }
  show(await call('expansionChange',{action:'visit',side,block:0}));
  return out;
}
