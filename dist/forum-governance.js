'use strict';

state.discussionNotices??=[];
state.forumDecisions??=[];
const boardGuidelines={
 Fantasy:'Label spoilers and explain how a proposed change affects the world’s established rules.',
 Romantasy:'Label spoilers and content notes, especially when discussing sensitive relationship scenes.',
 'Science Fiction':'Separate established science, personal speculation, and the story’s fictional rules.',
 Fanfiction:'Name the fandom, label spoilers, and credit the source when sharing a reference.',
 'Picture Books':'Include the intended reading age and flag any material that needs an adult reader.',
 Mystery:'Flag solution and ending spoilers before describing clues or twists.',
 'Plot & continuity':'Name the scene, page, or branch and explain the inconsistency you see.'
};
function forumRules(board,compact=false){
 const rules=['Critique the writing. Keep feedback specific and respectful.',
  'Share excerpts you own or have permission to share. Ask before reposting someone’s draft.',
  'Label spoilers and sensitive material before readers encounter it.'];
 if(Object.hasOwn(boardGuidelines,board))rules.push(boardGuidelines[board]);
 const title=board?'Board rules':'Forum rules';
 return (compact?'<details class="forum-rules"><summary>':'<section class="home-side-card forum-rules"><h2>')+
  iconLabel('clipboard-list',title)+(compact?'</summary>':'</h2>')+
  '<ol>'+rules.map(rule=>'<li>'+esc(rule)+'</li>').join('')+'</ol>'+(compact?'</details>':'</section>');
}
function addReplyNotice(parent,root,reply,hash){
 for(const recipient of new Set([parent.author,root.author])){
  if(!recipient||recipient===reply.author)continue;
  state.discussionNotices.push({id:crypto.randomUUID(),recipient,author:reply.author,title:root.title,
   reply:reply.id,hash,at:Date.now(),read:false});
 }
}
function visibleReplyNotice(notice){
 if(notice.recipient!==state.profile.name)return false;
 if(typeof isActivityNotice==='function'&&isActivityNotice(notice))return activityNoticeVisible(notice);
 if(notice.kind==='space-outcome')return typeof spaceOutcomeForNotice==='function'&&!!spaceOutcomeForNotice(notice);
 if(typeof notice.hash!=='string')return false;
 if(notice.hash.startsWith('#forum/'))return !!forumPublicTarget(notice.reply);
 if(notice.hash.startsWith('#guilds/')){
  const space=spaceById(decodeURIComponent(notice.hash.split('/')[1]));
  const thread=space?.membership&&communityFindPost(space,notice.reply);
  return !!thread&&!thread.hidden;
 }
 return false;
}
const replyPopover=$('#reply-notifications');
const replyBell=$('#header-notifications');
replyBell.insertAdjacentHTML('afterbegin',lucideIcon('bell'));
function updateReplyNotices(){
 const notices=state.discussionNotices.filter(visibleReplyNotice).sort((a,b)=>b.at-a.at);
 const unread=notices.filter(notice=>!notice.read).length;
 const label=unread?'Notifications, '+unread+' unread':'Notifications';
 document.querySelectorAll('[popovertarget="reply-notifications"]').forEach(trigger=>{
  const badge=trigger.querySelector('.unread-badge');
  trigger.title=label;trigger.setAttribute('aria-label',label);
  badge.hidden=!unread;badge.textContent=unread>99?'99+':String(unread);
 });
 replyPopover.querySelector('[data-action="notices-read"]').disabled=!unread;
 if(replyPopover.matches(':popover-open'))$('#reply-notification-list').innerHTML=notices.length?
  '<ul class="reply-notification-list">'+notices.map(notice=>{
   const outcome=notice.kind==='space-outcome';
   if(typeof isActivityNotice==='function'&&isActivityNotice(notice))return activityNoticeRow(notice);
   const href=outcome?spaceOutcomeHref(notice):notice.hash+'/reply/'+encodeURIComponent(notice.reply);
   return '<li><a href="'+esc(href)+'" data-reply-notice="'+esc(notice.id)+'" class="'+(notice.read?'':'unread')+'">'+
    lucideIcon(outcome?'shield-check':'message-square')+'<span><strong>'+esc(outcome?notice.label:notice.author+' replied')+
    '</strong><small>'+esc(notice.title)+'</small></span>'+
    (!notice.read?'<span class="notice-unread-dot" aria-label="Unread"></span>':'')+'</a></li>';
  }).join('')+'</ul>':
  '<p class="muted reply-notifications-empty">Replies, writing feedback, and updates from your spaces appear here.</p>';
}
replyPopover.addEventListener('beforetoggle',event=>{
 if(event.newState!=='open')return;
 const bounds=(event.source||$('#map-notifications')||replyBell).getBoundingClientRect();
 replyPopover.style.setProperty('--quick-inbox-top',Math.ceil(bounds.bottom+8)+'px');
 replyPopover.style.setProperty('--quick-inbox-right',Math.max(12,Math.round(innerWidth-bounds.right))+'px');
});
replyPopover.addEventListener('toggle',event=>{if(event.newState==='open')updateReplyNotices();});
replyPopover.addEventListener('click',event=>{
 const link=event.target.closest('[data-reply-notice]');
 if(!link)return;
 const notice=state.discussionNotices.find(item=>item.id===link.dataset.replyNotice&&visibleReplyNotice(item));
 if(!notice)return;
 if(typeof openActivityNotice==='function'&&openActivityNotice(event,notice))return;
 if(typeof rememberNotificationMap==='function')rememberNotificationMap(link);
 notice.read=true;save();replyPopover.hidePopover();updateReplyNotices();
 if(link.hash===location.hash)focusDiscussionReply();
});
function focusDiscussionReply(){
 const [,kind,forumId,forumReplyKind,forumReply]=location.hash.split('/');
 const outcome=routeFromHash()==='guilds'&&forumId==='outcome'&&['report','appeal'].includes(forumReplyKind);
 const reply=routeFromHash()==='forum'&&kind==='thread'&&forumReplyKind==='reply'?forumReply:
  routeFromHash()==='guilds'&&forumId==='reply'?forumReplyKind:'';
 if(!reply&&!outcome)return;
 let id;
 try{id=decodeURIComponent(outcome?forumReply:reply);}catch{return;}
 const target=document.getElementById(outcome?'space-outcome-'+forumReplyKind+'-'+id:'discussion-reply-'+id);
 if(!target)return;
 target.scrollIntoView({block:'center'});target.focus({preventScroll:true});
}
window.addEventListener('hashchange',()=>{
 if(replyPopover.matches(':popover-open'))replyPopover.hidePopover();
 requestAnimationFrame(focusDiscussionReply);
});

function forumPostRecord(postId){
 const pending=state.topics.map(post=>({post,root:post}));
 while(pending.length){
  const item=pending.pop();
  if(String(item.post.id)===String(postId))return item;
  for(const post of item.post.replies||[])pending.push({post,root:item.root});
 }
 return null;
}
function newForumDecision(post,root,kind,reason){
 state.forumDecisions.push({id:crypto.randomUUID(),postId:post.id,rootId:root.id,board:root.tag,
  target:post.title||'Reply in '+root.title,author:post.author,moderator:state.profile.name,kind,reason,at:Date.now()});
}
function latestForumDecision(post,kind){
 return state.forumDecisions.findLast(item=>item.postId===post.id&&(!kind||item.kind===kind));
}
function forumDecisionLink(item){
 return forumThreadHref(item.rootId)+(item.rootId===item.postId?'':'/reply/'+encodeURIComponent(item.postId));
}
function forumModerationNotice(post){
 const item=latestForumDecision(post);
 if(!item||item.author!==state.profile.name)return '';
 const appeal=item.appeal;
 return '<section class="forum-moderation-notice"'+(post.hidden?' id="discussion-reply-'+esc(post.id)+'" tabindex="-1"':'')+'>'+
  '<h2>'+iconLabel('shield-check',item.ended?(item.kind==='Hidden'?'Post restored':'Replies reopened'):(item.kind==='Hidden'?'Post hidden by a moderator':'Replies locked by a moderator'))+'</h2>'+
  '<p><strong>'+esc(item.target)+'</strong></p><p>'+esc(item.reason)+'</p>'+
  (appeal?'<p><strong>Appeal '+esc(appeal.status.toLowerCase())+'</strong>'+(appeal.response?' · '+esc(appeal.response):'')+'</p>':
   !item.ended?action('forum-appeal',iconLabel('message-square','Appeal decision'),'button',esc(item.id)):'')+'</section>';
}
function myForumDecisions(){
 const records=state.forumDecisions.filter(item=>item.author===state.profile.name).slice().reverse().slice(0,10);
 return records.length?'<section class="home-side-card"><h2>'+iconLabel('shield-check','Your moderation notices')+'</h2>'+
  records.map(item=>'<details class="row"><summary>'+esc(item.target)+' · '+
   esc(item.appeal?'Appeal '+item.appeal.status.toLowerCase():item.ended?'Decision reversed':item.kind)+'</summary>'+
   '<p>'+esc(item.reason)+'</p>'+(item.appeal?.response?'<p>'+esc(item.appeal.response)+'</p>':'')+
   '<div class="actions"><a href="'+forumDecisionLink(item)+'" class="button">Open discussion</a>'+
   (!item.appeal&&!item.ended?dynAction('forum-appeal','Appeal decision',item.id):'')+'</div></details>').join('')+'</section>':'';
}
function forumAppealQueue(){
 const appeals=state.forumDecisions.filter(item=>item.appeal&&forumIsModerator(item.board));
 return '<section class="panel forum-appeal-queue"><h2>'+iconLabel('message-square','Forum appeals')+'</h2>'+
  (appeals.map(item=>'<article class="row"><h3>'+esc(item.target)+'</h3><p class="muted">'+esc(item.board)+' · '+esc(item.appeal.status)+'</p>'+
   '<p><strong>Original reason</strong> '+esc(item.reason)+'</p><p><strong>Appeal</strong> '+esc(item.appeal.message)+'</p>'+
   (item.appeal.status==='Pending'?dynAction('forum-appeal-review','Review appeal',item.id):'<p>'+esc(item.appeal.response)+'</p>')+'</article>').join('')||
   '<p class="muted">No appeals for the boards you moderate.</p>')+'</section>';
}
const priorModerationRoute=views.moderation;
views.moderation=()=>forumAppealQueue()+priorModerationRoute();
const priorForumReportDecision=handlers['report-decision'];
handlers['report-decision']=id=>{
 const report=state.reports[id];
 if(!report?.forumId)return priorForumReportDecision(id);
 const record=forumPostRecord(report.forumId);
 if(!record||!forumIsModerator(record.root.tag))return notify('A moderator of this board can review the report.');
 const {post,root}=record,visibility=post.hidden?'Restore post':'Hide post';
 modal('Moderate '+report.target,list('Report status','status',['Open','In review','Resolved','Dismissed'],moderationStatus(report))+
  list('Post visibility','visibility',['Leave as is',visibility])+
  area('Reason shown to the author when hiding','reason','',false)+area('Decision note','note',report.note||'',false),'Save decision',form=>{
   const choice=form.get('visibility'),reason=form.get('reason').trim();
   if(choice==='Hide post'&&!reason)throw Error('Explain the decision to the author before hiding this post.');
   const previousStatus=report.status;
   report.status=form.get('status');report.note=form.get('note');
   if(choice==='Hide post'){
    post.hidden=true;newForumDecision(post,root,'Hidden',reason);
   }else if(choice==='Restore post'){
    post.hidden=false;
    const decision=latestForumDecision(post,'Hidden');if(decision)decision.ended=true;
   }
   if(typeof addForumOutcome==='function'&&previousStatus!==report.status&&['Resolved','Dismissed'].includes(report.status)){
    addForumOutcome(report.reporter,report.target,'Report '+report.status.toLowerCase());
   }
  });
};
const previousForumToggle=handlers['forum-moderation-toggle'];
handlers['forum-moderation-toggle']=value=>{
 const [field,id]=value.split(':');
 if(field!=='locked')return previousForumToggle(value);
 const thread=state.topics.find(post=>post.id===id&&!post.hidden);
 if(!thread||!forumIsModerator(thread.tag))return;
 if(thread.locked){
  thread.locked=false;
  const item=latestForumDecision(thread,'Locked');if(item)item.ended=true;
  forumRefreshAction('forum-moderation-toggle',value);
 }else modal('Lock replies',area('Reason shown to the author','reason'),'Lock replies',form=>{
  const reason=form.get('reason').trim();
  if(!reason)throw Error('Enter a reason for locking replies.');
  thread.locked=true;newForumDecision(thread,thread,'Locked',reason);
 });
};
Object.assign(handlers,{
 'notices-read':()=>{
  state.discussionNotices.filter(visibleReplyNotice).forEach(notice=>{notice.read=true;});
  save();updateReplyNotices();
 },
 'forum-appeal':id=>{
  const item=state.forumDecisions.find(entry=>entry.id===id);
  if(!item||item.author!==state.profile.name||item.appeal||item.ended)return;
  modal('Appeal moderation decision','<p>'+esc(item.reason)+'</p>'+area('What should the moderator reconsider?','message'),
   'Submit appeal',form=>{
    const message=form.get('message').trim();
    if(!message)throw Error('Explain what should be reconsidered.');
    item.appeal={message,status:'Pending'};
   });
 },
 'forum-appeal-review':id=>{
  const item=state.forumDecisions.find(entry=>entry.id===id);
  if(!item||item.appeal?.status!=='Pending'||!forumIsModerator(item.board))return;
  modal('Review appeal','<p>'+esc(item.appeal.message)+'</p>'+
   list('Outcome','status',['Uphold decision','Grant appeal'])+area('Response to the author','response'),'Save appeal outcome',form=>{
    const response=form.get('response').trim();
    if(!response)throw Error('Enter a response for the author.');
    const granted=form.get('status')==='Grant appeal';
    const record=forumPostRecord(item.postId);
    if(granted&&record&&latestForumDecision(record.post,item.kind)===item&&!item.ended){
     record.post[item.kind==='Hidden'?'hidden':'locked']=false;item.ended=true;
    }
    Object.assign(item.appeal,{status:granted?'Granted':'Upheld',response});
    if(typeof addForumOutcome==='function')addForumOutcome(item.author,item.target,'Appeal '+item.appeal.status.toLowerCase(),response);
   });
 }
});
const renderBeforeForumGovernance=render;
render=function(){renderBeforeForumGovernance();updateReplyNotices();};
render();
requestAnimationFrame(focusDiscussionReply);
