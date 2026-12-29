// Treasury: what the recorded work used, and the owner's limits that pause it. Every number is the
// harness's own count of tokens from recorded model calls. No price is known to the app, so no
// amount of money is shown anywhere on this screen.
import { nameAll } from './names.mjs';
const WHO={agent:'One agent',department:'A department',organization:'The organization'};
const WHEN={day:'each day',month:'each month',total:'in total'};

export async function treasuryPanel(ctx){
  const {call,act,say,open,node,button,row,text,box}=ctx;
  const book=await call('harnessTreasury'), org=await call('harnessOrg');
  const out=node('section',null,{class:'treasury'});
  const field=(name,el)=>{const label=node('label');label.append(node('span',name),el);return label;};
  const select=(caption,items,value)=>{
    const s=node('select',null,{'aria-label':caption});
    for(const [v,label] of items)s.append(node('option',label,{value:v,...(v===(value??items[0]?.[0])?{selected:''}:{})}));
    return s;
  };
  const chosen=s=>[...s.querySelectorAll('option')].find(o=>o.selected)?.getAttribute('value')??s.value??'';
  const count=n=>Number(n).toLocaleString('en-US');
  // A limit is named by its owner and its period, which the harness keeps one of a kind. The
  // number is only a guard for two owners that have lost their names.
  const r=book.report;

  out.append(text('Tokens recorded from model calls: what a provider reported, or what the harness estimated and marked.'),
    text('Cost: unknown. No price is known to the app, so no amount of money is shown. Days and months are counted in UTC.',true));

  const table=node('table',null,{class:'treasury-use'}), head=node('tr');
  for(const h of ['Who','Today','This month','In total'])head.append(node('th',h));
  table.append(head);
  const line=(name,x)=>{
    const tr=node('tr');
    tr.append(node('td',name),...['day','month','total'].map(p=>node('td',count(x[p].tokens)+(x[p].estimated?' (est.)':''))));
    table.append(tr);
  };
  line('The organization',r.organization);
  for(const d of r.departments)line('Department: '+d.name,d);
  for(const a of r.agents)line(a.name+(a.onStaff?'':' (former)'),a);
  out.append(node('h3','Recorded use'),table);

  out.append(node('h3','Spending limits ('+book.limits.length+')'),
    text('Checked before every model call. At a limit the task goes back to the queue and waits; nothing is cancelled. One call can pass a limit by the size of its own reply. Scripted (not AI) work uses no tokens and is never paused.',true));
  const whose=l=>l.scope==='organization'?'The organization':WHO[l.scope].replace(/^(One|A) /,'')+': '+(l.ownerName??'removed');
  const called=nameAll(book.limits,{label:l=>whose(l)+', '+WHEN[l.period]});
  for(const l of book.limits){
    const who=whose(l), name=called.get(l.id), mark=name.slice((who+', '+WHEN[l.period]).length);
    const amount=node('input',null,{type:'number',min:'0',step:'1','aria-label':'Tokens for '+name});
    amount.value=String(l.tokens);
    out.append(box(node('strong',who+' · '+WHEN[l.period]+mark),
      text(count(l.used)+' of '+count(l.tokens)+' tokens recorded'+(l.estimated?' (partly estimated)':'')+' · '+count(l.left)+' left',true),
      ...(l.reached?[text('Holding work now. It goes on when the period turns over or you raise the limit.')]:[]),
      row(amount,button('Save limit for '+name,()=>act(async()=>{
        const set=await call('harnessTreasuryLimit',{scope:l.scope,ownerId:l.ownerId,period:l.period,tokens:amount.value.trim()===''?NaN:Number(amount.value)},l.revision);say('Limit is now '+count(set.tokens)+' tokens '+WHEN[set.period]+'.');
      })),button('Remove limit for '+name,()=>act(async()=>{await call('harnessTreasuryUnlimit',l.id,l.revision);say('Limit removed.');})))));
  }

  const owners={agent:r.agents.filter(a=>a.onStaff).map(a=>[a.id,a.name]),department:r.departments.map(d=>[d.id,d.name])};
  const scope=select('Limit is for',book.scopes.map(s=>[s,WHO[s]]),'organization'), period=select('Limit period',book.periods.map(p=>[p,WHEN[p]]),'month');
  const owner=node('select',null,{'aria-label':'Limit owner'});
  const fill=()=>{
    owner.replaceChildren(...(owners[chosen(scope)]??[]).map(([v,label],i)=>node('option',label,{value:v,...(i===0?{selected:''}:{})})));
    owner.disabled=chosen(scope)==='organization';
  };
  scope.addEventListener('change',fill);
  fill();
  const tokens=node('input',null,{type:'number',min:'0',step:'1','aria-label':'New limit in tokens',placeholder:'for example 2000000'});
  const adder=node('details',null,{class:'treasury-add'});
  adder.open=!book.limits.length;
  adder.append(node('summary','Set a limit'),box(field('For',scope),field('Which one',owner),field('Period',period),field('Tokens',tokens),
    row(button('Save new limit',()=>act(async()=>{
      const s=chosen(scope), p=chosen(period), same=book.limits.find(l=>l.scope===s&&l.period===p&&(s==='organization'||l.ownerId===chosen(owner)));
      const set=await call('harnessTreasuryLimit',{scope:s,ownerId:s==='organization'?null:chosen(owner)||null,period:p,tokens:tokens.value.trim()===''?NaN:Number(tokens.value)},same?.revision);
      say('Limit set: '+count(set.tokens)+' tokens '+WHEN[set.period]+'.');
    }),true))));
  out.append(adder);

  const plans=org.founded?org.records.filter(x=>x.kind==='budget'):[];
  out.append(node('h3','Budgets written at headquarters ('+plans.length+')'),text('These are plans from the Executive Headquarters. They pause nothing; a limit above is what holds work.',true));
  for(const p of plans)out.append(box(node('strong',p.title),text([p.data.period,p.data.tokens!==undefined?count(p.data.tokens)+' tokens':'',p.data.amount!==undefined?count(p.data.amount)+' '+p.data.currency+' in its smallest unit (your own figure)':''].filter(Boolean).join(' · '),true)));
  out.append(row(button('Executive Headquarters',()=>open('hq')),button('Server Room',()=>open('server')),button('HR Department',()=>open('hr'))));
  return out;
}
