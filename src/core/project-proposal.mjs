// Data-only shared fixed review graph. No agent step, tool or project creation.
export const PROPOSAL_TEMPLATE='daily-project-proposal';
export const PROPOSAL_KIND='project-proposal';
export const PROPOSAL_FLAG='LIMINAL-PROPOSAL:YES';
export const PROPOSAL_REVIEW='review-proposal';
const freeze=(x)=>{if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;};
export const PROPOSAL_STEPS=freeze([
 {id:'proposal',kind:PROPOSAL_KIND,title:'Failure review proposal',after:[]},
 {id:'proposed',kind:'condition',title:'Proposal exists?',after:['proposal'],step:'proposal',test:'contains',value:PROPOSAL_FLAG},
 {id:PROPOSAL_REVIEW,kind:'approval',title:'Review proposal only',after:['proposed'],when:{step:'proposed',is:'yes'},prompt:'Inspect the retained proposal in run Details. Approve or deny this draft review only; no project, assignment or work will be created.',onFailure:'stop'}
]);
export const hasProposalStep=steps=>Array.isArray(steps)&&steps.some(s=>s?.kind===PROPOSAL_KIND);
export const isProposalGraph=steps=>JSON.stringify(steps)===JSON.stringify(PROPOSAL_STEPS);
export const noAgentTemplate=id=>id==='daily-recorded-activity'||id===PROPOSAL_TEMPLATE;
