// Executive HQ is an installation-level organization selector, not another
// agent runtime. Organization profile metadata is owner-entered plain text.
const fields = [
  ['name','Organization name'],
  ['mission','Mission statement'],
  ['objectives','Business objectives'],
  ['productsServices','Products and services'],
  ['targetCustomers','Target customers'],
  ['brandGuidelines','Brand guidelines'],
  ['operatingProcedures','Operating procedures'],
];

export async function enterprisePanel({call,act,say,open,node,button,row,text,box}) {
  const view=await call('organizationsList');
  const active=view.organizations.find(item=>item.id===view.activeId);
  const next=view.organizations.find(item=>item.id===view.selectedId);
  if(!active||!next)throw Error('Organization catalogue is unavailable. No profile change was made.');
  const out=node('div',null,{class:'enterprise-headquarters'});
  out.append(text('Executive HQ manages separate local organizations. Each uses its own local worlds, HR, memory, tasks and permissions. Business profile notes are not automatically injected into agents.',true),
    box(node('h3','Current organization'),text(active.name),
      node('h3','Next normal launch'),text(next.name),
      text(active.id===next.id?'No organization change is pending.':'Another organization is selected for the next launch. The current workspace remains unchanged. Finish running work before quitting normally.',true)),
    row(button('Human Resources',()=>open('hr')),button('Memory Archive',()=>open('memory')),button('Command Mode',()=>open('command'))));
  function editor(record,heading,action,label) {
    const form=box(node('h3',heading));
    const controls=new Map();
    for(const [key,title] of fields) {
      const id='enterprise-'+(record?'edit':'create')+'-'+key;
      const isName=key==='name';
      const input=node(isName?'input':'textarea',null,{id,'aria-label':title,required:isName,maxlength:isName?80:1000,rows:isName?null:2});
      input.value=record?.[key]??'';
      controls.set(key,input);
      form.append(node('label',title,{for:id}),input);
    }
    form.append(text('Do not enter passwords, API keys, or other secrets in these notes.',true));
    form.append(button(label,()=>act(async()=>{
      const data=Object.fromEntries([...controls].map(([key,input])=>[key,input.value]));
      await action(data);
    }),true));
    return form;
  }
  out.append(editor(active,'Edit current business profile',async input=>{
    await call('organizationsUpdate',active.id,input);
    say('Current business profile saved. No agent work started.');
  },'Save business profile'));
  const choices=node('select',null,{'aria-label':'Organization for next launch'});
  for(const org of view.organizations)
    choices.append(node('option',org.name+(org.id===active.id?' · current':''),{value:org.id,selected:org.id===view.selectedId}));
  const choose=button('Choose for next launch…',()=>act(async()=>{
    const result=await call('organizationsSelect',choices.value);
    say(result.selectedId===choices.value?'Next-launch choice saved. No switch or restart performed.':'Organization choice cancelled.');
  }),true);
  out.append(box(node('h3','Organization directory'),row(choices,choose),
    text('Selecting an organization does not move files, terminate tasks, or restart the app. You may restore the current choice before quitting.',true)),
    editor(null,'Create an independent organization',async input=>{
      await call('organizationsCreate',input);
      say('Organization created. Your current organization stays open; choose the new one for a later launch.');
    },'Create organization'));
  return out;
}
