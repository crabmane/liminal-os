// Ledger: the owner's own record of money in and out, items that come round, and an estimate of
// what recorded model calls cost at prices the owner wrote. Every figure is read from the harness.
// Nothing on this screen pays, charges or asks a provider for a bill.
import { nameAll } from './names.mjs';
const KIND={revenue:'Revenue',expense:'Expense'};
const EVERY={week:'every week',month:'every month',year:'every year'};
// Kept between draws: the range shown, the entry being changed, a removal waiting for a second press.
const ui={from:'',to:'',edit:null,confirm:null};

export async function ledgerPanel(ctx){
  const {call,act,say,open,node,button,row,text,box}=ctx;
  // A day the calendar does not have (2027-02-31) is not a date: it is never moved to another day.
  const date=v=>{const s=v.trim(),at=/^\d{4}-\d{2}-\d{2}$/.test(s)?Date.parse(s+'T00:00:00Z'):NaN;return Number.isFinite(at)&&new Date(at).toISOString().slice(0,10)===s?at:NaN;};
  const load=()=>call('harnessLedger',{...(ui.from?{from:date(ui.from)}:{}),...(ui.to?{to:date(ui.to)}:{})});
  // If the harness will not show the range that is kept, the range is forgotten and this month is
  // drawn, with the reason said: the page is never left with an error and none of its controls.
  let book;
  try{book=await load();}
  catch(err){
    if(!ui.from&&!ui.to)throw err;
    ui.from='';ui.to='';book=await load();
    say('Those days cannot be shown: '+err.message+' This month is shown instead.');
  }
  const state=await call('harnessState');
  const out=node('section',null,{class:'ledger'});
  const field=(name,el)=>{const label=node('label');label.append(node('span',name),el);return label;};
  const select=(caption,items,value)=>{
    const s=node('select',null,{'aria-label':caption});
    for(const [v,label] of items)s.append(node('option',label,{value:v,...(v===(value??items[0]?.[0])?{selected:''}:{})}));
    return s;
  };
  const chosen=s=>[...s.querySelectorAll('option')].find(o=>o.selected)?.getAttribute('value')??s.value??'';
  const line=(caption,value,max,extra={})=>{const el=node('input',null,{type:'text',maxlength:String(max),'aria-label':caption,...extra});el.value=value??'';return el;};
  const day=at=>new Date(at).toISOString().slice(0,10);
  // Hundredths in, a figure with two decimals out; and the other way for what is typed.
  const money=(n,cur)=>(n<0?'-':'')+Math.floor(Math.abs(n)/100).toLocaleString('en-US')+'.'+String(Math.abs(n)%100).padStart(2,'0')+(cur?' '+cur:'');
  const cents=v=>{const m=/^(\d{1,11})(?:\.(\d{1,2}))?$/.exec(v.trim());return m?Number(m[1])*100+Number((m[2]??'').padEnd(2,'0')):NaN;};
  // What is typed is checked here and answered in the form it is typed in. The harness speaks of
  // whole hundredths, which is how a caller sends a figure, not how the owner types one.
  const amount=v=>{const n=cents(v);if(!(n>0))throw Error('Give the amount like 12.50: above 0, digits only, with a point before the decimals and at most two of them.');return n;};
  const price=v=>{const n=cents(v);if(!(n<=book.limits.price))throw Error('Give each price like 0.50: digits only, with a point before the decimals and at most two of them, from 0 to '+money(book.limits.price).replaceAll(',','')+'.');return n;};
  const whose=e=>[e.projectName,e.departmentName,e.agentName].filter(Boolean).join(', ');
  const some=(list)=>[['','None'],...list.map(x=>[x.id,x.name])];
  const s=book.summary, words={price:p=>p.provider+' '+p.model,recurring:r=>(r.category||KIND[r.kind])+' '+money(r.amount,r.currency),entry:e=>day(e.day)+' '+(e.category||KIND[e.kind].toLowerCase())+' '+money(e.amount,e.currency)};
  // Two rents of the same amount are told apart by their own ids, so recording one never renames the other.
  const called=nameAll([...book.prices.map(p=>({id:words.price(p),label:words.price(p)})),...book.recurring.map(r=>({id:r.id,label:words.recurring(r)})),...book.entries.map(e=>({id:e.id,label:words.entry(e)}))],
    {label:x=>x.label,reserved:['new entry','new recurring item','new price']});

  out.append(text('Your own record of money in and out. Nothing here pays, charges or asks a provider for a bill: an entry is something you wrote down.'),
    text('Amounts are kept to two decimals. Currencies are never added together or converted. Today and this month follow this computer\'s calendar.',true));

  const from=line('Ledger from',ui.from||day(book.from),10,{placeholder:'YYYY-MM-DD'}), to=line('Ledger to',ui.to||day(book.to),10,{placeholder:'YYYY-MM-DD'});
  out.append(row(field('From',from),field('To',to),button('Show these days',()=>act(async()=>{
    const first=date(from.value), last=date(to.value);
    if(!Number.isFinite(first)||!Number.isFinite(last))throw Error('Give both days as dates like 2027-03-31.');
    // Refused before it is kept: a range the harness refuses would be asked for on every draw.
    if(last<first)throw Error('The last day is before the first. Put the earlier day in From and the later in To.');
    ui.from=from.value.trim();ui.to=to.value.trim();ui.edit=null;ui.confirm=null;
  })),button('This month',()=>act(async()=>{ui.from='';ui.to='';ui.edit=null;ui.confirm=null;}))));

  out.append(node('h3','From '+day(s.from)+' to '+day(s.to)));
  if(!s.totals.length)out.append(text('No entries in these days.',true));
  for(const t of s.totals)out.append(text(t.currency+': revenue '+money(t.revenue)+' · expenses '+money(t.expense)+' · net '+money(t.net)+' · '+t.entries+(t.entries===1?' entry':' entries')));
  for(const [title,list] of [['By category',s.byCategory],['By project',s.byProject],['By department',s.byDepartment],['By agent',s.byAgent]]){
    if(!list.length)continue;
    const table=node('table',null,{class:'ledger-sums'}), head=node('tr');
    for(const h of [title,'Currency','Revenue','Expenses'])head.append(node('th',h));
    table.append(head);
    for(const x of list){const tr=node('tr');tr.append(node('td',String(x.name)),node('td',x.currency),node('td',money(x.revenue)),node('td',money(x.expense)));table.append(tr);}
    out.append(table);
  }

  out.append(node('h3','Model calls in these days, at your prices'),text(book.costs.note,true),
    text('Calls are counted by the day in UTC, which near midnight is not always the day here.',true));
  if(!book.costs.models.length)out.append(text('No model call is recorded in these days.',true));
  else{
    const table=node('table',null,{class:'ledger-sums'}), head=node('tr');
    for(const h of ['Model','Calls','Tokens in','Tokens out','Estimate'])head.append(node('th',h));
    table.append(head);
    for(const m of book.costs.models){const tr=node('tr');tr.append(node('td',m.provider+' '+m.model),node('td',String(m.calls)),node('td',m.tokensIn.toLocaleString('en-US')),node('td',m.tokensOut.toLocaleString('en-US')+(m.tokensEstimated?' (partly estimated)':'')),node('td',m.priced?'about '+money(m.cost,m.currency):'no price written'));table.append(tr);}
    out.append(table);
    for(const t of book.costs.totals)out.append(text('Estimated: about '+money(t.cost,t.currency)));
    if(book.costs.unpriced)out.append(text(book.costs.unpriced+(book.costs.unpriced===1?' model has':' models have')+' no price and '+(book.costs.unpriced===1?'is':'are')+' in no total.',true));
  }
  const prices=node('details',null,{class:'ledger-prices'});
  prices.append(node('summary','Your prices ('+book.prices.length+')'),text('A price is a figure you type, per million tokens. The app knows no price of its own.',true));
  for(const p of book.prices){
    const name=called.get(words.price(p));
    prices.append(box(node('strong',p.provider+' '+p.model),text(money(p.inputPerMillion)+' in · '+money(p.outputPerMillion)+' out · '+p.currency+' per million tokens',true),
      row(button('Remove price for '+name,()=>act(async()=>{await call('harnessLedgerUnprice',p.provider,p.model,p.revision);say('Price removed.');})))));
  }
  const known=[...new Set(book.costs.models.map(m=>m.provider+'\u0000'+m.model))].map(k=>k.split('\u0000'));
  const pp=line('New price provider',known[0]?.[0]??'',40,{placeholder:'ollama'}), pm=line('New price model',known[0]?.[1]??'',120,{placeholder:'qwen3:8b'});
  const pi=line('New price per million tokens in','',14,{inputmode:'decimal',placeholder:'0.50'}), po=line('New price per million tokens out','',14,{inputmode:'decimal',placeholder:'1.50'}), pc=line('New price currency','',3,{placeholder:'EUR'});
  prices.append(box(field('Provider, as the table shows it',pp),field('Model',pm),field('Per million tokens in',pi),field('Per million tokens out',po),field('Currency',pc),
    row(button('Save new price',()=>act(async()=>{
      const have=book.prices.find(p=>p.provider===pp.value.trim()&&p.model===pm.value.trim());
      const p=await call('harnessLedgerPrice',{provider:pp.value,model:pm.value,inputPerMillion:price(pi.value),outputPerMillion:price(po.value),currency:pc.value.trim().toUpperCase()},have?have.revision:null);
      say('Your price for '+p.provider+' '+p.model+' is saved.');
    }),true))));
  out.append(prices);

  out.append(node('h3','What comes round ('+book.recurring.filter(r=>!r.endedAt).length+')'),text('A recurring item is never recorded by itself. Record each occurrence when it is due.',true));
  for(const r of book.recurring){
    const name=called.get(r.id);
    out.append(box(node('strong',KIND[r.kind]+' · '+money(r.amount,r.currency)+' · '+EVERY[r.every]+(r.category?' · '+r.category:'')),
      text((r.endedAt?'Ended.':'Next on '+day(r.nextDay)+(r.due?' (due now)':''))+(r.memo?' · '+r.memo:'')+(whose(r)?' · '+whose(r):''),true),
      ...(r.endedAt?[]:[row(...(r.due?[button('Record '+name+' for '+day(r.nextDay),()=>act(async()=>{const x=await call('harnessLedgerRecurringPost',r.id,r.revision);say('Recorded for '+day(x.entry.day)+'. Next on '+day(x.recurring.nextDay)+'.');}),true)]:[]),
        button('End '+name,()=>act(async()=>{await call('harnessLedgerRecurringEnd',r.id,r.revision);say('Ended. Its recorded entries are kept.');})))])));
  }

  const form=(prefix,v={})=>({kind:select(prefix+' kind',book.kinds.map(k=>[k,KIND[k]]),v.kind??'expense'),amount:line(prefix+' amount',v.amount!=null?money(v.amount).replaceAll(',',''):'',14,{inputmode:'decimal',placeholder:'12.50'}),
    currency:line(prefix+' currency',v.currency??'',3,{placeholder:'EUR'}),category:line(prefix+' category',v.category??'',book.limits.category),memo:line(prefix+' memo',v.memo??'',book.limits.memo),
    day:line(prefix+' day',v.day!=null?day(v.day):'',10,{placeholder:'YYYY-MM-DD, empty '+(v.day!=null?'keeps the day':'for today')}),project:select(prefix+' project',some(state.projects),v.projectId??''),
    department:select(prefix+' department',some(state.departments??[]),v.departmentId??''),agent:select(prefix+' agent',some(state.agents),v.agentId??'')});
  const read=f=>({amount:amount(f.amount.value),currency:f.currency.value.trim().toUpperCase(),category:f.category.value,memo:f.memo.value,projectId:chosen(f.project)||null,departmentId:chosen(f.department)||null,agentId:chosen(f.agent)||null});
  const when=f=>f.day.value.trim()===''?{}:{day:date(f.day.value)};

  out.append(node('h3','Entries ('+book.entries.length+(book.total>book.entries.length?' of '+book.total:'')+')'));
  if(!book.entries.length)out.append(text('None in these days.',true));
  for(const e of book.entries){
    const name=called.get(e.id);
    const parts=[node('strong',day(e.day)+' · '+KIND[e.kind]+' · '+money(e.amount,e.currency)+(e.category?' · '+e.category:'')),text([e.memo,whose(e),e.recurringId?'from an item that comes round':''].filter(Boolean).join(' · ')||'No memo.',true)];
    if(ui.edit===e.id){
      const f=form('Entry',e);
      parts.push(box(field('Amount',f.amount),field('Currency',f.currency),field('Category',f.category),field('Memo',f.memo),field('Day',f.day),field('Project',f.project),field('Department',f.department),field('Agent',f.agent),
        row(button('Save entry',()=>act(async()=>{const y=await call('harnessLedgerUpdate',e.id,{...read(f),...when(f)},e.revision);ui.edit=null;say(y.revision===e.revision?'Nothing changed.':'Entry saved.');}),true),
          button('Leave entry as it is',()=>act(async()=>{ui.edit=null;})))));
    }else parts.push(row(button('Change '+name,()=>act(async()=>{ui.edit=e.id;ui.confirm=null;})),
      ...(ui.confirm===e.id?[button('Remove '+name+' for good',()=>act(async()=>{await call('harnessLedgerRemove',e.id,e.revision);ui.confirm=null;say('Entry removed.');})),button('Keep '+name,()=>act(async()=>{ui.confirm=null;}))]
        :[button('Remove '+name,()=>act(async()=>{ui.confirm=e.id;ui.edit=null;}))])));
    out.append(box(...parts));
  }

  const n=form('New entry'), adder=node('details',null,{class:'ledger-add'});
  adder.open=!book.entries.length;
  adder.append(node('summary','Record an entry'),box(field('Kind',n.kind),field('Amount',n.amount),field('Currency',n.currency),field('Category',n.category),field('Memo',n.memo),field('Day',n.day),field('Project',n.project),field('Department',n.department),field('Agent',n.agent),
    row(button('Save new entry',()=>act(async()=>{const y=await call('harnessLedgerAdd',{kind:chosen(n.kind),...read(n),...when(n)});say('Recorded '+money(y.amount,y.currency)+' on '+day(y.day)+'. Nothing was paid or charged.');}),true))));
  const r=form('New recurring item'), every=select('New recurring item comes round',book.every.map(k=>[k,EVERY[k]]),'month'), rec=node('details',null,{class:'ledger-add'});
  rec.append(node('summary','Add something that comes round'),box(field('Kind',r.kind),field('Amount',r.amount),field('Currency',r.currency),field('Category',r.category),field('Memo',r.memo),field('Comes round',every),field('First day',r.day),field('Project',r.project),field('Department',r.department),
    row(button('Save new recurring item',()=>act(async()=>{
      const {agentId,...rest}=read(r);void agentId;
      const y=await call('harnessLedgerRecurringAdd',{kind:chosen(r.kind),...rest,every:chosen(every),...(r.day.value.trim()===''?{}:{nextDay:date(r.day.value)})});
      say('Saved: '+EVERY[y.every]+', next on '+day(y.nextDay)+'. Nothing was recorded yet.');
    }),true))));
  out.append(adder,rec);
  out.append(row(button('Treasury',()=>open('treasury')),button('Sales Floor',()=>open('crm')),button('Executive Headquarters',()=>open('hq'))));
  return out;
}
