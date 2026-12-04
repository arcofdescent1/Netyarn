'use strict';

const defaultSpaceRules=[
 'Critique the writing and keep your feedback specific and respectful.',
 'Ask before sharing drafts or discussion excerpts outside this space.',
 'Label spoilers and sensitive subjects before readers encounter them.'
];
const rulesForSpace=space=>Array.isArray(space.rules)?space.rules:defaultSpaceRules;
const spaceModerationRef=(space,key)=>encodeURIComponent(JSON.stringify([space.id,key]));
function spaceModerationTarget(ref){
 try{
  const [id,key]=JSON.parse(decodeURIComponent(ref));
  const space=spaceById(id);
  return space?.membership?{space,key}:{};
 }catch{return {};}
}
function spaceRulesCard(space,compact=false){
 const rules=rulesForSpace(space);
 const contents=rules.length?'<ol>'+rules.map(rule=>'<li>'+esc(rule)+'</li>').join('')+'</ol>':
  '<p class="muted">This space has no additional rules.</p>';
 if(compact)return '<details class="forum-rules"><summary>'+iconLabel('clipboard-list','Space rules')+'</summary>'+contents+'</details>';
 return '<section class="home-side-card forum-rules"><h2>'+iconLabel('clipboard-list','Space rules')+'</h2>'+contents+'</section>';
}
function spaceReportButton(space,post){
 if(!space.membership||post.author===state.profile.name)return '';
 return action('space-report',iconLabel('flag','Report'),'button',spaceModerationRef(space,post.id));
}
function spaceSubject(thread){
 return thread.post.title||'Reply in '+thread.root.title;
}
function spaceDecision(space,postId,field='hidden'){
 return (space.moderationDecisions||[]).findLast(item=>item.postId===postId&&(item.field||'hidden')===field);
}
function recordSpaceModeration(space,action,subject,reason,sourceId){
 (space.moderationHistory??=[]).push({action,subject,reason,sourceId,actor:state.profile.name,at:Date.now()});
}
function spaceModerationHistory(space){
 if(space.membership!=='Owner')return '';
 const history=space.moderationHistory||[];
 const legacy=[...(space.moderationDecisions||[]).map(item=>({
  sourceId:item.id,action:item.field==='locked'?'Locked replies':'Hid content',subject:item.subject,
  reason:item.reason,actor:item.reviewer,at:item.at
 })),...(space.moderationReports||[]).filter(report=>report.status!=='Open').map(report=>({
  sourceId:report.id,action:report.status+' report',subject:report.subject,
  reason:report.note,actor:report.reviewedBy,at:report.reviewedAt
 })),...(space.moderationDecisions||[]).filter(item=>item.appeal&&item.appeal.status!=='Pending').map(item=>({
  sourceId:'appeal:'+item.id,action:'Appeal '+item.appeal.status.toLowerCase(),subject:item.subject,
  reason:item.appeal.response,actor:item.appeal.reviewer,at:item.appeal.reviewedAt
 }))].filter(item=>!history.some(entry=>entry.sourceId===item.sourceId));
 const entries=[...history,...legacy].sort((a,b)=>(b.at||0)-(a.at||0));
 return '<details class="space-mod-queue"><summary>'+iconLabel('clipboard-list','Moderation history')+' '+pill(entries.length)+'</summary>'+
  (entries.map(item=>'<article class="row space-history-entry"><h3>'+esc(item.action)+'</h3><p><strong>'+esc(item.subject)+'</strong></p>'+
   '<small>'+ (item.actor?authorLink(item.actor):'Moderator unrecorded')+
   (item.at?' · '+esc(new Date(item.at).toLocaleString()):'')+'</small>'+
   '<p>'+esc(item.reason||'Reason unrecorded for this earlier decision.')+'</p></article>').join('')||
  '<p class="muted">Decisions will appear here as moderators review reports and appeals.</p>')+'</details>';
}
function notifySpaceOutcome(space,kind,item){
 const recipient=kind==='report'?item.reporter:item.author;
 (state.discussionNotices??=[]).push({
  id:crypto.randomUUID(),kind:'space-outcome',recipient,spaceId:space.id,outcome:kind,outcomeId:item.id,
  title:item.subject,label:kind==='report'?'Report '+item.status.toLowerCase():'Appeal '+item.appeal.status.toLowerCase(),
  at:Date.now(),read:false
 });
}
function spaceOutcomeForNotice(notice){
 const space=spaceById(notice.spaceId);
 if(!space?.membership||notice.recipient!==state.profile.name)return null;
 if(notice.outcome==='report')return space.moderationReports?.find(item=>
  item.id===notice.outcomeId&&item.reporter===notice.recipient&&item.status!=='Open');
 if(notice.outcome==='appeal')return space.moderationDecisions?.find(item=>
  item.id===notice.outcomeId&&item.author===notice.recipient&&item.appeal&&item.appeal.status!=='Pending');
 return null;
}
function spaceOutcomeHref(notice){
 return communityPageHash(notice.spaceId)+'/outcome/'+notice.outcome+'/'+encodeURIComponent(notice.outcomeId);
}
function spaceHide(space,thread,reason,field='hidden'){
 thread.post[field]=true;
 const decision={
  id:crypto.randomUUID(), postId:thread.post.id, subject:spaceSubject(thread), author:thread.post.author,
  reason,field,reviewer:state.profile.name,at:Date.now()
 };
 (space.moderationDecisions??=[]).push(decision);
 recordSpaceModeration(space,field==='locked'?'Locked replies':'Hid content',decision.subject,reason,decision.id);
}
function spaceRestore(space,thread,field='hidden',reason=''){
 thread.post[field]=false;
 const decision=spaceDecision(space,thread.post.id,field);
 if(decision)decision.restored=true;
 if(reason)recordSpaceModeration(space,field==='locked'?'Unlocked replies':'Restored content',spaceSubject(thread),reason);
}
function spaceModerationDashboard(space){
 const reports=(space.moderationReports||[]).slice().reverse();
 const appeals=(space.moderationDecisions||[]).filter(item=>item.appeal).slice().reverse();
 const pendingReports=reports.filter(report=>report.status==='Open').length;
 const pendingAppeals=appeals.filter(item=>item.appeal.status==='Pending').length;
 return '<div class="space-mod-rules"><h3>'+iconLabel('clipboard-list','Rules')+'</h3>'+
  action('space-edit-rules',iconLabel('pencil','Edit rules'),'button',esc(space.id))+'</div>'+
  '<details class="space-mod-queue"'+(pendingReports?' open':'')+'><summary>'+iconLabel('flag','Reports')+' '+pill(pendingReports+' open')+'</summary>'+
  (reports.map(report=>'<article class="row"><h3>'+esc(report.subject)+'</h3><p>'+esc(report.reason)+' · '+esc(report.status)+'</p>'+
   (report.details?'<p>'+esc(report.details)+'</p>':'')+
   (report.status==='Open'?action('space-review-report','Review report','button',spaceModerationRef(space,report.id)):
    report.note?'<p class="muted">'+esc(report.note)+'</p>':'')+'</article>').join('')||'<p class="muted">No reports yet.</p>')+
  '</details><details class="space-mod-queue"'+(pendingAppeals?' open':'')+'><summary>'+iconLabel('message-square','Appeals')+' '+pill(pendingAppeals+' pending')+'</summary>'+
  (appeals.map(item=>'<article class="row"><h3>'+esc(item.subject)+'</h3><p>'+esc(item.appeal.status)+' · '+authorLink(item.author)+'</p>'+
   '<p>'+esc(item.appeal.message)+'</p>'+
   (item.appeal.status==='Pending'?action('space-review-appeal','Review appeal','button',spaceModerationRef(space,item.id)):
    '<p class="muted">'+esc(item.appeal.response)+'</p>')+'</article>').join('')||'<p class="muted">No appeals yet.</p>')+'</details>'+
  spaceModerationHistory(space);
}
function spaceModerationNotices(space){
 const name=state.profile.name;
 const decisions=(space.moderationDecisions||[]).filter(item=>item.author===name).slice().reverse();
 const reports=(space.moderationReports||[]).filter(item=>item.reporter===name).slice().reverse();
 if(!decisions.length&&!reports.length)return '';
 return '<section class="home-side-card"><h2>'+iconLabel('shield-check','Your moderation notices')+'</h2>'+
  decisions.map(item=>'<article class="row" tabindex="-1" id="space-outcome-appeal-'+esc(item.id)+'"><h3>'+esc(item.subject)+'</h3><p>'+
   (item.field==='locked'?(item.restored?'Replies reopened':'Replies locked'):(item.restored?'Restored':'Hidden'))+' · '+esc(item.reason)+'</p>'+
   (item.appeal?'<p>Appeal '+esc(item.appeal.status.toLowerCase())+(item.appeal.response?' · '+esc(item.appeal.response):'')+'</p>':
    !item.restored&&spaceDecision(space,item.postId,item.field)===item?action('space-appeal','Appeal decision','button',spaceModerationRef(space,item.id)):'')+'</article>').join('')+
  reports.map(report=>'<article class="row" tabindex="-1" id="space-outcome-report-'+esc(report.id)+'"><h3>'+esc(report.subject)+'</h3><p>Report '+
   esc(report.status.toLowerCase())+'</p>'+(report.outcomeNote?'<p>'+esc(report.outcomeNote)+'</p>':'')+'</article>').join('')+'</section>';
}
function spaceEditRules(id){
 const space=spaceById(id);
 if(!space||!communityStaff(space))return;
 modal('Edit rules for '+space.name,'<p class="muted">Enter one rule per line. Rules appear on the space page and in the discussion composer.</p>'+
  area('Rules','rules',rulesForSpace(space).join('\n'),false),'Save rules',form=>{
   if(!communityStaff(space))throw Error('Only space moderators can edit rules.');
   space.rules=form.get('rules').split(/\r?\n/).map(rule=>rule.trim()).filter(Boolean);
  });
}
function spaceReport(ref){
 const {space,key}=spaceModerationTarget(ref),thread=space&&communityFindPost(space,key);
 if(!thread||thread.hidden||thread.post.author===state.profile.name)return;
 const duplicate=()=>space.moderationReports?.some(report=>report.postId===key&&report.reporter===state.profile.name&&report.status==='Open');
 if(duplicate())return notify('You already have an open report for this post.');
 modal('Report to '+space.name,'<p class="muted">This report goes to the moderators of this space.</p>'+
  list('Reason','reason',reasons)+area('Details (optional)','details','',false),'Submit report',form=>{
   if(!space.membership||communityFindPost(space,key)?.hidden||duplicate())throw Error('This post is unavailable for a new report.');
   (space.moderationReports??=[]).push({id:crypto.randomUUID(),postId:key,subject:spaceSubject(thread),
    reporter:state.profile.name,reason:form.get('reason'),details:form.get('details'),snapshot:thread.post.body,status:'Open',at:Date.now()});
   notify('Report sent to the space moderators.');
  });
}
function spaceReviewReport(ref){
 const {space,key}=spaceModerationTarget(ref);
 const report=space?.moderationReports?.find(item=>item.id===key);
 if(!report||!communityStaff(space)||report.status!=='Open')return;
 const target=communityFindPost(space,report.postId);
 const choices=['Dismiss report','Resolve without changing visibility'];
 if(target)choices.push(target.post.hidden?'Restore reported content':'Hide reported content');
 modal('Review report','<p><strong>'+esc(report.subject)+'</strong> · '+esc(report.reason)+'</p>'+
  (report.details?'<p>'+esc(report.details)+'</p>':'')+'<details><summary>Reported content</summary><p class="prose">'+esc(report.snapshot)+'</p></details>'+
  list('Decision','choice',choices)+area('Response to the reporter','note')+
  (target&&!target.post.hidden?area('Reason shown to the author if hidden','reason','',false):''),'Save decision',form=>{
   if(!communityStaff(space)||report.status!=='Open')throw Error('This report is no longer open for review.');
   const choice=form.get('choice'),thread=communityFindPost(space,report.postId),note=form.get('note').trim();
   if(!note)throw Error('Explain the outcome to the reporter.');
   if(choice==='Hide reported content'){
    const reason=form.get('reason')?.trim();
    if(!reason)throw Error('Explain the decision to the author before hiding this content.');
    if(!thread||thread.post.hidden)throw Error('The post visibility has changed. Reopen the report.');
    spaceHide(space,thread,reason);
   }else if(choice==='Restore reported content'){
    if(!thread?.post.hidden)throw Error('The post visibility has changed. Reopen the report.');
    spaceRestore(space,thread,'hidden',note);
   }
   report.status=choice==='Dismiss report'?'Dismissed':'Resolved';
   Object.assign(report,{note,outcomeNote:note,reviewedBy:state.profile.name,reviewedAt:Date.now()});
   recordSpaceModeration(space,report.status+' report',report.subject,note,report.id);
   notifySpaceOutcome(space,'report',report);
  });
}
function spaceSetVisibility(ref){
 const {space,key}=spaceModerationTarget(ref),thread=space&&communityFindPost(space,key);
 if(!thread||!communityStaff(space))return;
 if(thread.post.hidden){spaceRestoreDialog(space,thread,'hidden');return;}
 modal('Hide '+spaceSubject(thread),area('Reason shown to the author','reason'),'Hide content',form=>{
  const reason=form.get('reason').trim();
  if(!reason)throw Error('Explain why the content was hidden.');
  if(!communityStaff(space)||thread.post.hidden)throw Error('This post is no longer available for this action.');
  spaceHide(space,thread,reason);
 });
}
function spaceToggleLock(ref){
 const {space,key}=spaceModerationTarget(ref),thread=space&&communityFindPost(space,key);
 if(!thread||thread.hidden||thread.root!==thread.post||space.archived||!communityStaff(space))return;
 if(thread.post.locked){spaceRestoreDialog(space,thread,'locked');return;}
 modal('Lock replies',area('Reason shown to the author','reason'),'Lock replies',form=>{
  const reason=form.get('reason').trim();
  if(!reason)throw Error('Enter a reason for locking replies.');
  if(!communityStaff(space)||space.archived||thread.post.locked||thread.post.hidden)throw Error('This discussion is unavailable for locking.');
  spaceHide(space,thread,reason,'locked');
 });
}
function spaceRestoreDialog(space,thread,field){
 const label=field==='locked'?'Unlock replies':'Restore content';
 modal(label,area('Reason for the moderation history','reason'),label,form=>{
  const reason=form.get('reason').trim();
  if(!reason)throw Error('Enter a reason for the moderation history.');
  if(!communityStaff(space)||!thread.post[field])throw Error('The content has already changed.');
  spaceRestore(space,thread,field,reason);
 });
}
function spaceAppeal(ref){
 const {space,key}=spaceModerationTarget(ref),item=space?.moderationDecisions?.find(entry=>entry.id===key);
 if(!item||item.author!==state.profile.name||item.appeal||item.restored||spaceDecision(space,item.postId,item.field)!==item)return;
 modal('Appeal moderation decision','<p>'+esc(item.reason)+'</p>'+area('What should moderators reconsider?','message'),'Submit appeal',form=>{
  const message=form.get('message').trim();
  if(!message)throw Error('Explain what should be reconsidered.');
  if(!space.membership||item.appeal||item.restored||spaceDecision(space,item.postId,item.field)!==item)throw Error('This decision can no longer be appealed.');
  item.appeal={message,status:'Pending'};
 });
}
function spaceReviewAppeal(ref){
 const {space,key}=spaceModerationTarget(ref),item=space?.moderationDecisions?.find(entry=>entry.id===key);
 if(!item||!communityStaff(space)||item.appeal?.status!=='Pending')return;
 modal('Review appeal','<p><strong>Original decision</strong> '+esc(item.reason)+'</p><p><strong>Appeal</strong> '+esc(item.appeal.message)+'</p>'+
  list('Outcome','outcome',['Uphold decision','Grant appeal'])+area('Response shown to the author','response'),'Save outcome',form=>{
   const response=form.get('response').trim();
   if(!response)throw Error('Enter a response for the author.');
   if(!communityStaff(space)||item.appeal?.status!=='Pending')throw Error('This appeal is no longer open for review.');
   const granted=form.get('outcome')==='Grant appeal',thread=communityFindPost(space,item.postId);
   const field=item.field||'hidden';
   if(granted&&thread?.post[field]&&spaceDecision(space,item.postId,field)===item)spaceRestore(space,thread,field,response);
   Object.assign(item.appeal,{status:granted?'Granted':'Upheld',response,reviewer:state.profile.name,reviewedAt:Date.now()});
   recordSpaceModeration(space,'Appeal '+item.appeal.status.toLowerCase(),item.subject,response,'appeal:'+item.id);
   notifySpaceOutcome(space,'appeal',item);
  });
}
Object.assign(handlers,{
 'space-edit-rules':spaceEditRules,'space-report':spaceReport,'space-review-report':spaceReviewReport,
 'community-post-visibility':spaceSetVisibility,'space-lock':spaceToggleLock,'space-appeal':spaceAppeal,'space-review-appeal':spaceReviewAppeal
});
render();
