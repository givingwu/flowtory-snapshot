'use strict';
// A versioned view over persisted check logs and independent review. Legacy
// records remain readable; absent provenance is explicit rather than invented.
function verificationView(state, freshness) {
  const id='verification-'+state.record.id;
  const checks=state.input.criteria.map(c=>({id:id+'-'+c.id,verificationId:id,criterionIds:[c.id],kind:'command',spec:{argv:[...c.command]},required:true}));
  const evidence=state.checks.map((c,i)=>({id:id+'-evidence-'+i,verificationId:id,checkId:id+'-'+c.id,criterionId:c.id,attemptId:null,artifactRefs:[c.reference],collectedAt:c.collectedAt||null,checkResult:{passed:c.passed,argv:c.argv||null,cwd:c.cwd||null,exitCode:c.exitCode??null,output:c.output},snapshotId:state.checkSnapshot||state.verifiedSnapshot||null,provenance:c.collectedAt?'command-execution':'legacy-log'}));
  const invalid=['changed','unknown','stale'].includes(freshness);
  const assessments=state.input.criteria.map(c=>{
    const ev=evidence.filter(e=>e.criterionId===c.id);
    const review=state.verification?.criteria?.find(v=>v.id===c.id);
    const outcome=invalid?'review':ev.some(e=>!e.checkResult.passed)?'fail':ev.length&&review?.status==='pass'&&state.verifiedSnapshot?'pass':review?.status==='fail'?'fail':'review';
    return {id:id+'-assessment-'+c.id,verificationId:id,criterionId:c.id,outcome,evidenceIds:ev.map(e=>e.id),reason:invalid?'Evidence snapshot is changed or unavailable':review?.reason||'Required verification is incomplete'};
  });
  return {id,runId:state.record.id,planSnapshot:checks,subject:{projectId:state.record.projectId||state.record.workspaceId||null,commit:state.baseCommit||null},scope:{kind:'git-worktree',exclusions:['ignored files','external services']},status:state.record.endedAt?'completed':'running',checks:[...checks,{id:id+'-review',verificationId:id,criterionIds:state.input.criteria.map(c=>c.id),kind:'independent-review',required:true}],evidence,assessments,review:state.verification||null,freshness};
}
module.exports={verificationView};
