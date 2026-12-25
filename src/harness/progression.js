'use strict';

// A read-only career recommendation, derived anew from durable owner-accepted,
// independently checked task evidence. A recommendation is neither a promotion,
// a quality rating nor permission to dispatch work. No new database or events.
const {performanceView}=require('./performance');

// One validated, unique owner acceptance earns 100 points of *checked-work*
// experience. Scripted local checks count as checked work, not as AI performance.
// Thresholds are intentionally based on accepted task counts, never tokens or text.
const POINTS_PER_ACCEPTED_TASK=100;
const RANKS=Object.freeze([
  ['Intern',0],['Junior Associate',2],['Associate',5],['Specialist',10],
  ['Senior Specialist',20],['Team Lead',35],['Department Manager',55],
  ['Director',80],['Executive',120],['Chief Operator',180],
].map(([name,minimumAcceptedTasks])=>Object.freeze({name,minimumAcceptedTasks})));

function rankForAcceptedCount(count) {
  if (!Number.isSafeInteger(count)||count<0||!Number.isSafeInteger(count*POINTS_PER_ACCEPTED_TASK))
    throw Error('Invalid accepted task count.');
  let i=0;
  while(i+1<RANKS.length&&count>=RANKS[i+1].minimumAcceptedTasks)i++;
  const next=RANKS[i+1]??null;
  return {
    rankRecommendation:RANKS[i].name,rankLevel:i+1,
    experiencePoints:count*POINTS_PER_ACCEPTED_TASK,
    nextRank:next?{name:next.name,minimumAcceptedTasks:next.minimumAcceptedTasks,
      acceptedTasksRemaining:next.minimumAcceptedTasks-count,
      experiencePointsRemaining:(next.minimumAcceptedTasks-count)*POINTS_PER_ACCEPTED_TASK}:null,
  };
}

function progressionFromView(view) {
  return {version:1,agentId:view.agentId,former:view.former,
    acceptedTotal:view.acceptedTotal,acceptedScriptedTotal:view.acceptedScriptedTotal,
    acceptedOtherTotal:view.acceptedOtherTotal,invalidRecords:view.invalidRecords,
    pointsPerAcceptedTask:POINTS_PER_ACCEPTED_TASK,
    ...rankForAcceptedCount(view.acceptedTotal),recommendationOnly:true,
    evidenceBasis:'Owner-accepted checked task history (scripted work distinguished; no model quality rating).'};
}

function progressionView(h,agentId) { return progressionFromView(performanceView(h,agentId)); }

module.exports={POINTS_PER_ACCEPTED_TASK,RANKS,rankForAcceptedCount,progressionView,progressionFromView};
