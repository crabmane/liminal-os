// The Residential District office and a constructed HR building share the same
// world roster. Keep the draft and any confirmation local to this panel.
import { avatar } from './staff-panel.mjs';
import { avatarSprite } from './sprites.mjs';
import { openCommand } from './command-panel.mjs';
import { classControls } from './professional-class.mjs';
import { feedbackPanel } from './feedback-panel.mjs';
import { performanceControls } from './performance-review.mjs';
import { academyRecommendationPanel } from './academy-recommendation-panel.mjs';
import { delegationEvaluationPanel } from './delegation-evaluation-panel.mjs';
import { workforcePanel } from './workforce-panel.mjs';
import { workloadPreviewPanel } from './workload-preview-panel.mjs';
import { employeeToolPolicyPanel } from './employee-tool-policy-panel.mjs';
import { departmentPerformancePanel } from './department-performance-panel.mjs';

export async function hrPanel(ctx) {
  const {call,act,say,open,node,button,row,text,box}=ctx;
  const state=await call('harnessState');
  const out=node('section',null,{class:'hr-department'});
  const leads=state.agents.filter(a=>!a.leadId);
  const staff=state.agents.filter(a=>a.leadId), former=state.formerAgents??[];
  const desk=node('div',null,{class:'hr-counter'});
  const clerk=avatar(out.ownerDocument,null,avatarSprite({hair:'bun',hairColor:'#7d3d36',accessory:'glasses',outfit:'#e2b05e'}));
  const plaque=node('div');
  plaque.append(node('strong','PERSONNEL  /  07'),node('span',staff.length+' on staff · '+former.length+' former'));
  desk.append(clerk,plaque);
  out.append(desk,text('Hire a sub-agent here. Any agent in this world can delegate work to them by name.',true),workforcePanel(ctx),departmentPerformancePanel(ctx));
  if(!leads.length){
    out.append(box(node('h3','Choose a lead first'),text('Create an agent or starter crew in Command Mode, then return here to hire sub-agents.'),
      button('Set up a lead',()=>open('command'),true)));
    return out;
  }
  const use=await call('harnessUsage');
  const registry=await call('harnessClasses');
  out.append(workloadPreviewPanel(ctx,state.projects,registry.catalog));
  const select=(caption,items)=>{
    const s=node('select',null,{'aria-label':caption});
    for(const [value,label] of items)s.append(node('option',label,{value}));
    return s;
  };
  const field=(name,el)=>{
    const label=node('label');
    label.append(node('span',name),el);
    return label;
  };
  const lead=select('Lead agent',leads.map(a=>[a.id,a.name+' · '+a.providerLabel]));
  const roles=Object.entries(state.professions);
  const job=select('Sub-agent profession',roles.map(([key,focus])=>[key,key+' · '+focus]));
  const name=node('input',null,{type:'text',maxlength:40,'aria-label':'Sub-agent name',placeholder:'e.g. Ren'});
  const hire=button('Hire sub-agent',()=>act(async()=>{
    const a=await call('harnessHire',{name:name.value.trim(),profession:job.value||roles[0][0],leadId:lead.value||leads[0].id});
    say(a.name+' hired. They are available in Command Mode.');
  }),true,true);
  name.addEventListener('input',()=>{hire.disabled=!name.value.trim();});
  const application=node('details',null,{class:'hr-application'});
  application.open=!staff.length;
  application.append(node('summary','Hire a sub-agent'),box(field('Reports to',lead),
    field('Name',name),field('Specialty',job),
    text('Uses the lead’s model. No private memories, approvals or department access transfer. Hiring starts no work.',true),row(hire)));
  out.append(application);
  out.append(node('h3','Lead professional classes'));
  for(const a of leads)out.append(box(node('strong',a.name+' · '+a.profession),classControls(ctx,registry,a,true),performanceControls(ctx,a,true),employeeToolPolicyPanel(ctx,a),academyRecommendationPanel(ctx,a),delegationEvaluationPanel(ctx,a)));
  const actionsFor=(a,card)=>{
    const manage=button('Assign task',()=>{openCommand(a.id);open('command');});
    const actions=row(manage);
    const fire=button('Fire '+a.name,async()=>{
      fire.disabled=true;
      try{
        const review=await call('harnessReviewFiring',a.id);
        const keep=button('Keep '+a.name,()=>{warning.replaceWith(actions);fire.disabled=false;fire.focus();});
        const confirm=button('Confirm firing',()=>act(async()=>{
          await call('harnessFire',review);
          say(a.name+' left the staff. Completed work and usage are still on file.');
        }));
        confirm.classList.add('hr-dismiss');
        const warning=box(node('strong','Fire '+review.name+'?'),
          text('Firing removes this sub-agent from the roster. Completed actions cannot be undone.'));
        if(review.tasks.length){
          warning.append(text('Cancel these tasks and notify any waiting caller'));
          const tasks=node('ul');
          for(const t of review.tasks)tasks.append(node('li',t.owner+' · '+t.title+(t.approval?' · void pending approval':'')));
          warning.append(tasks);
        }
        if(review.runs.length)warning.append(text('Stop these workflow runs, including parallel work — '+review.runs.map(r=>r.name).join(', ')));
        if(review.workflows.length)warning.append(text('Switch off these workflows until you enable them again — '+review.workflows.map(w=>w.name).join(', ')));
        warning.append(text('Keep the staff file, completed work and token history.',true),row(keep,confirm));
        actions.replaceWith(warning);
        keep.focus();
      }catch(e){fire.disabled=false;say(e.message);}
    });
    actions.append(fire);
    card.append(actions);
  };
  for(const [list,active] of [[staff,true],[former,false]]){
    if(!active&&!list.length)continue;
    out.append(node('h3',(active?'On staff':'Former staff')+' · '+list.length));
    if(!list.length)out.append(text('No sub-agents hired yet. Lead agents are managed in Command Mode.',true));
    for(const a of list){
      const leadName=leads.find(l=>l.id===a.leadId)?.name??'unknown lead';
      const usage=use.agents[a.id];
      const tokens=(usage?.tokensIn??0)+(usage?.tokensOut??0);
      const badge=avatar(out.ownerDocument,null,avatarSprite(a.avatar));
      const card=box(row(badge,node('strong',a.name+' · '+a.profession)),
        text((active?'Reports to ':'Worked with ')+leadName+' · '+a.providerLabel),
        text((active?a.state+' · ':'')+(usage?.open??0)+' open · '+(usage?.done??0)+' done · '+tokens.toLocaleString()+' recorded tokens'+(usage?.estimated?' (estimated)':''),true));
      card.setAttribute('data-hr-agent',a.id);
      card.append(classControls(ctx,registry,a,active),performanceControls(ctx,a,active));
      if(active){card.append(employeeToolPolicyPanel(ctx,a),academyRecommendationPanel(ctx,a),delegationEvaluationPanel(ctx,a));actionsFor(a,card);}
      else card.append(row(button('Rehire '+a.name,()=>act(async()=>{
        await call('harnessRehire',a.id,a.employmentVersion);
        say(a.name+' rehired. No previous work restarted.');
      }))));
      out.append(card);
    }
  }
  out.append(feedbackPanel(ctx,state));
  out.append(row(button('Command Mode',()=>open('command')),button('Automation Plant',()=>open('automation'))));
  return out;
}
