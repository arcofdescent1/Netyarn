'use strict';

const activityLabels={
 mention:['message-square','mentioned you'],
 critique:['clipboard-list','left a critique'],
 'suggested-edit':['pencil','suggested edits'],
 'revision-request':['pencil','requested a revision'],
 'edit-decision':['check','reviewed your suggested edits'],
 'submission-approved':['check','approved your continuation'],
 'space-invite':['users','invited you'],
 'space-request':['users','requested to join'],
 'space-decision':['shield-check','Join request decided'],
 'forum-outcome':['shield-check','Moderation outcome'],
 branch:['git-fork','New branch pages']
};
const writingActivity=['critique','suggested-edit','revision-request','edit-decision','submission-approved'];
let returnFromNotification=false, activityStudioTarget=null;
function isActivityNotice(notice){return Object.hasOwn(activityLabels,notice.kind);}
function queueActivity(kind,recipient,fields){
 if(!recipient||recipient===state.profile.name)return;
 state.discussionNotices.push({
  id:crypto.randomUUID(),kind,recipient,author:state.profile.name,at:Date.now(),read:false,...fields
 });
}
function mentionedMembers(text,names){
 const source=String(text||'');
 const found=new Set();
 const candidates=[...new Set(names)].filter(Boolean).sort((a,b)=>b.length-a.length);
 for(const match of source.matchAll(/(?:^|[^\p{L}\p{N}_])@/gu)){
  const after=source.slice(match.index+match[0].length);
  const name=candidates.find(candidate=>after.slice(0,candidate.length).toLowerCase()===candidate.toLowerCase()&&
   !/[\p{L}\p{N}_]/u.test(after[candidate.length]||''));
  if(name)found.add(name);
 }
 return [...found];
}
function addMentionNotices(post,root,hash,space){
 const names=space?[...communityMembers(space).keys()]:[
  ...Object.keys(demoAuthors),state.profile.name,
  ...publicProjects().flatMap(([,project])=>project.pages.filter(page=>visibleIn(project,page)).map(page=>page.a)),
  ...state.topics.map(topic=>topic.author)
 ];
 for(const recipient of mentionedMembers(post.title+' '+post.body,names)){
  const prior=state.discussionNotices.find(notice=>notice.hash===hash&&notice.reply===post.id&&notice.recipient===recipient);
  if(prior)prior.kind='mention';
  else queueActivity('mention',recipient,{hash,reply:post.id,title:root.title});
 }
}
function addWritingNotice(kind,page,recipient,text,ref){
 if(!page)return;
 queueActivity(kind,recipient,{projectKey:state.projectKey,pageId:page.id,title:page.t,text,ref});
}
function addSpaceActivity(kind,space,recipient,text=''){
 queueActivity(kind,recipient,{spaceId:space.id,title:space.name,text});
}
function addForumOutcome(recipient,title,outcome,text=''){
 queueActivity('forum-outcome',recipient,{title,outcome,text});
}
function addExistingDemoSuggestionNotice(){
 if(state.activityDemoSuggestionAdded)return;
 const project=projectSnapshot('lighthouse'),page=project?.pages.find(item=>item.id===4);
 const suggestion=state.suggestions.lighthouse?.[4]?.find(item=>item.id==='demo-suggestion');
 if(!page||page.a===suggestion?.author||!suggestion?.edits.some(edit=>edit.status==='Pending'))return;
 state.discussionNotices.push({
  id:crypto.randomUUID(),kind:'suggested-edit',recipient:page.a,author:suggestion.author,projectKey:'lighthouse',
  pageId:page.id,title:page.t,text:suggestion.note,ref:suggestion.id,at:Date.now(),read:false
 });
 state.activityDemoSuggestionAdded=true;save();
}
function readableActivityProject(key){
 const project=projectSnapshot(key);
 if(!project)return null;
 const audience=project.audience||'Public', owner=project.pages.find(page=>!page.p)?.a;
 if(audience==='Public'||owner===state.profile.name)return project;
 if(['Personal','Private'].includes(audience))return null;
 const space=spaceById(project.accessSpaceId)||state.spaces.find(item=>item.kind==='Guild'&&item.name===project.guildName);
 return space?.membership||words(project.invites).includes(state.profile.name)?project:null;
}
function activityContext(notice){
 const project=readableActivityProject(notice.projectKey);
 const page=project?.pages.find(page=>page.id===notice.pageId);
 if(!page||page.hidden)return {};
 if(!visibleIn(project,page)&&page.a!==state.profile.name)return {};
 return {project,page};
}
function activityNoticeVisible(notice){
 if(notice.recipient!==state.profile.name)return false;
 if(notice.kind==='mention'){
  if(notice.hash.startsWith('#forum/'))return !!forumPublicTarget(notice.reply);
  const space=spaceById(decodeURIComponent(notice.hash.split('/')[1]));
  const target=space?.membership&&communityFindPost(space,notice.reply);
  return !!target&&!target.hidden;
 }
 if(writingActivity.includes(notice.kind))return !!activityContext(notice).page;
 if(notice.kind==='branch'){
  const {project,page}=activityContext(notice);
  return !!page&&!!notice.pages?.some(id=>visibleIn(project,project.pages.find(item=>item.id===id)));
 }
 const space=spaceById(notice.spaceId);
 if(notice.kind==='space-invite')return !!space&&!space.archived&&communityInvitation(space);
 if(notice.kind==='space-request')return !!space&&communityStaff(space)&&space.joinRequests?.some(request=>request.name===notice.text);
 return notice.kind==='space-decision'||notice.kind==='forum-outcome';
}
function syncBranchActivity(){
 let changed=false;
 for(const follow of Object.values(state.branchFollows)){
  const project=readableActivityProject(follow.key),branch=project?.pages.find(page=>page.id===follow.id);
  if(!visibleIn(project,branch))continue;
  const ids=descendantPages(follow.id,project.pages).filter(page=>page.a!==state.profile.name&&
   visibleIn(project,page)&&!follow.seen.includes(page.id)).map(page=>page.id);
  let notice=state.discussionNotices.find(item=>item.kind==='branch'&&item.recipient===state.profile.name&&
   item.projectKey===follow.key&&item.pageId===follow.id);
  if(!ids.length){
   if(notice&&!notice.read){notice.read=true;changed=true;}
   continue;
  }
  if(!notice){
   notice={id:crypto.randomUUID(),kind:'branch',recipient:state.profile.name,projectKey:follow.key,pageId:follow.id,
    title:branch.t,pages:[],read:false,at:Date.now()};
   state.discussionNotices.push(notice);
  }
  const added=ids.filter(id=>!notice.pages.includes(id));
  if(added.length){
   notice.pages=notice.read?ids:[...new Set([...notice.pages,...added])];
   notice.read=false;notice.at=Date.now();changed=true;
  }
 }
 if(changed)save();
}
function activityNoticeHref(notice){
 if(notice.kind==='mention')return notice.hash+'/reply/'+encodeURIComponent(notice.reply);
 if(notice.kind==='space-invite')return communityPageHash(notice.spaceId);
 if(notice.kind==='space-request')return communityPageHash(notice.spaceId)+'/requests';
 return '';
}
function activityNoticeRow(notice){
 const [icon,summary]=activityLabels[notice.kind],href=activityNoticeHref(notice);
 const title=notice.kind==='forum-outcome'?notice.outcome:
  notice.kind==='branch'?notice.pages.length+' '+(notice.pages.length===1?'new page':'new pages'):
  notice.kind==='space-decision'?summary+' · '+notice.text:
  notice.kind==='space-request'?notice.text+' '+summary:notice.author+' '+summary;
 const element=href?'a':'button';
 return '<li><'+element+(href?' href="'+esc(href)+'"':' type="button"')+' data-reply-notice="'+esc(notice.id)+'" class="'+(notice.read?'':'unread')+'">'+
  lucideIcon(icon)+'<span><strong>'+esc(title)+'</strong><small>'+esc(notice.title)+'</small></span>'+
  (!notice.read?'<span class="notice-unread-dot" aria-label="Unread"></span>':'')+'</'+element+'></li>';
}
function rememberNotificationMap(link){
 if(link?.hash&&$('#map-viewport')){
  returnFromNotification=true;
  saveMapPosition($('#map-viewport'));
 }
}
function showActivityWriting(notice,context){
 const {project,page}=context;
 const own=page.a===state.profile.name&&notice.projectKey===state.projectKey;
 const critique=notice.kind==='critique'&&(project.comments?.[page.id]||[]).find(item=>item?.id===notice.ref);
 const suggestion=(state.suggestions[notice.projectKey]?.[page.id]||[]).find(item=>item.id===notice.ref);
 const detail=critique?.passage?'<blockquote>'+esc(critique.passage)+'</blockquote>':'';
 const edits=suggestion?suggestion.edits.map(edit=>'<div class="tracked-change">'+pill(edit.status)+
  '<div><del>'+esc(edit.before)+'</del></div><div><ins>'+esc(edit.after||'(remove text)')+'</ins></div></div>').join(''):'';
 modal(activityLabels[notice.kind][1].replace(/^./,letter=>letter.toUpperCase())+' · '+page.t,
  '<p class="muted">'+esc(project.title)+' · '+authorLink(notice.author)+'</p>'+detail+
  (notice.text?'<p class="prose">'+esc(notice.text)+'</p>':'')+edits+
  (own?'<button class="button primary" type="button" data-action="activity-open-studio" data-id="'+esc(notice.id)+'">'+
   iconLabel('pencil','Open in Writing Studio')+'</button>':''),
  'Done',()=>{});
}
function showActivityBranch(notice,context){
 const {project,page}=context;
 const entries=notice.pages.map(id=>project.pages.find(item=>item.id===id)).filter(item=>visibleIn(project,item));
 modal('New pages after '+page.t,'<p class="muted">'+esc(project.title)+' · '+entries.length+' '+(entries.length===1?'continuation':'continuations')+'</p>'+
  entries.map((item,index)=>'<details class="row"'+(index===0?' open':'')+'><summary>'+esc(item.t)+'</summary><p class="muted">By '+
   authorLink(item.a)+'</p>'+renderedManuscript(item,'activity-'+item.id)+'</details>').join(''),'Done',()=>{});
}
function openActivityNotice(event,notice){
 if(!isActivityNotice(notice))return false;
 const href=activityNoticeHref(notice);
 if(href)return false;
 event.preventDefault();
 notice.read=true;save();replyPopover.hidePopover();updateReplyNotices();
 const context=activityContext(notice);
 if(notice.kind==='branch'&&context.page)showActivityBranch(notice,context);
 else if(writingActivity.includes(notice.kind)&&context.page)showActivityWriting(notice,context);
 else if(notice.kind==='forum-outcome')modal(notice.outcome,
  '<p><strong>'+esc(notice.title)+'</strong></p>'+(notice.text?'<p>'+esc(notice.text)+'</p>':''),'Done',()=>{});
 else if(notice.kind==='space-decision'){
  const space=spaceById(notice.spaceId);
  modal('Join request '+notice.text.toLowerCase(),'<p>'+esc(notice.title)+'</p>'+
   (space?.membership?'<p><a class="button" href="'+communityPageHash(space.id)+'" data-action="activity-visit-space">'+iconLabel('users','Open space')+'</a></p>':''),'Done',()=>{});
 }
 return true;
}
Object.assign(handlers,{
 'activity-visit-space':()=>{if(dialog.open)dialog.close();if($('#map-viewport'))returnFromNotification=true;},
 'activity-open-studio':id=>{
  const notice=state.discussionNotices.find(item=>item.id===id&&activityNoticeVisible(item));
  if(!notice||!writingActivity.includes(notice.kind)||notice.projectKey!==state.projectKey)return;
  const {page}=activityContext(notice);
  if(page?.a!==state.profile.name)return;
  dialog.close();
  studioOpen(page.tag==='Revision requested'?'revise':'edit',page.id);
  if(!studioDialog.open)return;
  setStudioTab('feedback');
  if(notice.ref){
   const target=studioDialog.querySelector('[data-feedback-id="'+CSS.escape(notice.ref)+'"]');
   if(target){target.scrollIntoView({block:'nearest'});target.focus({preventScroll:true});}
  }
 },
 'activity-return-map':()=>{returnFromNotification=false;go('tree');}
});
function focusMembershipRequests(){
 const parts=location.hash.split('/');
 if(parts[0]==='#guilds'&&parts[2]==='requests'){
  const panel=$('#community-membership-requests');
  panel?.scrollIntoView({block:'start'});panel?.focus({preventScroll:true});
 }
}
window.addEventListener('hashchange',()=>requestAnimationFrame(focusMembershipRequests));
const renderBeforeActivity=render;
render=function(){
 syncBranchActivity();
 renderBeforeActivity();
 const route=routeFromHash();
 if(route==='tree')returnFromNotification=false;
 if(returnFromNotification&&['forum','guilds'].includes(route)){
  $('#view').insertAdjacentHTML('afterbegin','<div class="activity-return">'+
   action('activity-return-map',iconLabel('chevron-left','Back to story map'))+'</div>');
 }
};
addExistingDemoSuggestionNotice();
render();
requestAnimationFrame(focusMembershipRequests);
