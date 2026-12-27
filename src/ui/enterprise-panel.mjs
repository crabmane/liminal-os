// Executive HQ is an installation-level organization selector, not another
// agent runtime. Organization profile metadata is owner-entered plain text.
import {modelLabPanel} from './model-lab-panel.mjs';
import {crmPanel} from './crm-panel.mjs';
import {campaignReviewPanel} from './campaign-review-panel.mjs';
import {captionPanel} from './caption-panel.mjs';
import {storyboardPanel} from './storyboard-panel.mjs';
import {contactSheetPanel} from './contact-sheet-panel.mjs';
import {comfyWorkflowPanel} from './comfy-workflow-panel.mjs';
import {screenplayPanel} from './screenplay-panel.mjs';
import {websiteStudioPanel} from './website-studio-panel.mjs';
import {launchPlanPanel} from './launch-plan-panel.mjs';
import {businessKnowledgePanel} from './business-knowledge-panel.mjs';
import {engineeringEvidencePanel} from './engineering-evidence-panel.mjs';
const fields = [
  ['name','Organization name'],
  ['mission','Mission statement'],
  ['objectives','Business objectives'],
  ['productsServices','Products and services'],
  ['targetCustomers','Target customers'],
  ['brandGuidelines','Brand guidelines'],
  ['operatingProcedures','Operating procedures'],
];

export async function enterprisePanel({call,act,say,open,node,button,row,text,box,storyboardComparisonCall,storyboardComparisonCurrent,screenplayCurrent,screenplayCall,comfyCurrent,modelLabCurrent,worldId}) {
  const view=await call('organizationsList');
  const active=view.organizations.find(item=>item.id===view.activeId);
  const next=view.organizations.find(item=>item.id===view.selectedId);
  if(!active||!next)throw Error('Organization catalogue is unavailable. No profile change was made.');
  const out=node('div',null,{class:'enterprise-headquarters'});
  out.append(text('Executive HQ manages separate local organizations. Each uses its own local worlds, HR, memory, tasks and permissions. Business profile notes are not automatically injected into agents.',true),
    box(node('h3','Current organization'),text(active.name),
      node('h3','Next normal launch'),text(next.name),
      text(active.id===next.id?'No organization change is pending.':'Another organization is selected for the next launch. The current workspace remains unchanged. Finish running work before quitting normally.',true)),
    row(button('Human Resources',()=>open('hr')),button('Memory Archive',()=>open('memory')),button('Command Mode',()=>open('command'))),
    row(button('Automation Plant',()=>open('automation'))),
    text('Review and turn on recurring workflows in Automation Plant for this active world. Selecting the next organization never starts it.',true));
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
  const recoveryName=node('input',null,{id:'enterprise-recovery-name','aria-label':'New recovery organization name',maxlength:80});
  out.append(box(node('h3','Selected-world recovery'),
    text('Save this organization’s business profile and current world only. The backup is unencrypted and may contain private work. Other worlds, workspace files and credential files are not included.',true),
    button('Export selected-world backup…',()=>act(async()=>{
      const result=await call('organizationsExport');
      say(result?'Verified selected-world backup saved ('+result.files+' files): '+result.folderLabel:'Organization backup cancelled.');
    }),true),
    node('label','New recovery organization name',{for:'enterprise-recovery-name'}),recoveryName,
    text('Recover only a trusted local backup into a new organization. Its selected world becomes the first world with execution paused; your current and next-launch choices stay unchanged.',true),
    button('Recover into new organization…',()=>act(async()=>{
      const result=await call('organizationsRecover',recoveryName.value);
      say(result?'Recovered '+result.name+'. Choose it explicitly for a future launch.':'Organization recovery cancelled.');
    }),true)));
  out.append(businessKnowledgePanel({call,say,open,node,button,row,text,box}));
  out.append(engineeringEvidencePanel({call,say,open,node,button,row,text,box}));
  out.append(launchPlanPanel({call,say,open,node,button,row,text,box}));
  out.append(modelLabPanel({call,say,node,button,row,text,box,modelLabCurrent,worldId}));
  out.append(crmPanel({call,say,node,button,row,text,box}));
  out.append(campaignReviewPanel({call,say,node,button,row,text,box}));
  out.append(captionPanel({call,say,node,button,row,text,box}));
  out.append(storyboardPanel({call,say,node,button,row,text,box,storyboardComparisonCall,storyboardComparisonCurrent,screenplayCurrent,screenplayCall}));
  out.append(contactSheetPanel({call,say,node,button,row,text,box}));
  if(screenplayCurrent&&screenplayCall)out.append(screenplayPanel({node,button,text,row,screenplayCurrent,screenplayCall}));
  if(comfyCurrent)out.append(comfyWorkflowPanel({node,button,text,row,comfyCurrent}));
  out.append(websiteStudioPanel({call,say,node,button,row,text,box}));
  return out;
}
