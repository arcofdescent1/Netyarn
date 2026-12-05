'use strict';

const sharedCommunityLink=id=>'#shared/community'+(id?'/'+id:'');
function communityForm(operation,id,body){
 return '<form data-shared-form="community-'+operation+'" data-space="'+esc(id||'')+'">'+(['post','chat'].includes(operation)?sharedAppearsAs():'')+body+'</form>';
}
function communityButtons(id,offer){
 return communityForm('offer',id,'<input type="hidden" name="id" value="'+esc(offer.id)+'"><div class="actions">'+
 '<button class="button primary" type="submit" value="accept">Accept</button>'+
 '<button class="button" type="submit" value="decline">Decline</button></div>');
}
function sharedCommunityLibrary(data){
 return sharedShell('Guilds & groups','Find writing communities and manage your memberships.',
  '<div class="actions">'+sharedAction(sharedCommunityLink('new'),'New guild or group','plus','button primary')+sharedAction(sharedCommunityLink('forum'),'Open the forum','message-square')+'</div>'+
  (data.invitations.length?'<section class="panel"><h2>Invitations</h2>'+data.invitations.map(offer=>
   '<article class="row"><h3>'+esc(offer.title)+'</h3><p>Invited as '+esc(offer.role)+'.</p>'+communityButtons(offer.space,offer)+'</article>').join('')+'</section>':'')+
  '<div class="community-overview"><div>'+iconLabel('shield-user','Guilds')+'<p>Ongoing communities with owners and moderators.</p></div>'+
  '<div>'+iconLabel('users','Groups')+'<p>Reading, writing, and project spaces that owners can archive.</p></div></div>'+
  '<label>Find a community<input type="search" data-community-search="space"></label>'+
  [['Your communities',true],['Discover communities',false]].map(([heading,mine])=>{
   const spaces=data.spaces.filter(space=>space.kind!=='Forum'&&Boolean(space.member)===mine&&!(!space.member&&space.policy==='Invite only'));
   return '<section class="community-section"><h2>'+heading+'</h2>'+(spaces.length?'<div class="library-grid">'+spaces.map(space=>
    '<article class="library-card community-card" data-community-match="space"><a class="library-cover home-project-art" href="'+sharedCommunityLink(space.id)+
    '" aria-label="Open '+esc(space.title)+'"><span class="community-cover-fallback">'+lucideIcon(communityIcon(space.kind))+'</span></a>'+
    '<div class="library-card-body"><p class="community-card-meta">'+iconLabel(communityIcon(space.kind),esc(space.kind))+' · '+
    esc(space.archived?'Archived':space.member?'Member':space.policy)+'</p><h3>'+esc(space.title)+'</h3><p>'+esc(space.description)+'</p>'+
    '<p class="muted">'+esc(space.tags)+'</p>'+sharedTagPills(space.metaTags)+
    sharedAction(sharedCommunityLink(space.id),'Open community',communityIcon(space.kind))+'</div></article>').join('')+'</div>':
    '<p class="muted">'+(mine?'Your groups and guilds will appear here when you join.':'No discoverable communities yet.')+'</p>')+'</section>';
  }).join(''));
}
function sharedCommunityCreate(){
 return sharedShell('New guild or group','Guilds suit ongoing communities. Groups can be archived by their owner.',
  '<section class="panel">'+communityForm('create','',list('Community type','kind',['Group','Guild'])+
   input('Name','title')+area('Description','description','',false)+input('Genres and interests','tags','',false)+
   list('Joining policy','policy',['Invite only','Request to join','Open'])+
   '<label data-shared-community-end>Group end-date reminder<input type="date" name="end"></label>'+sharedButton('Create community','plus'))+'</section>');
}
function communityVote(id,post,value,icon,label){
 const active=Number(post.voted)===value;
 return communityForm('vote',id,'<input type="hidden" name="post" value="'+esc(post.id)+'">'+
  '<input type="hidden" name="vote" value="'+value+'"><input type="hidden" name="active" value="'+Number(!active)+'">'+
  '<button type="submit" class="icon-button" aria-label="'+label+'" title="'+label+'" aria-pressed="'+active+'">'+lucideIcon(icon)+'</button>');
}
function focusCommunityTarget(kind,id){
 const target=kind==='reply'?document.getElementById('community-post-'+id):
  kind==='moderation'?document.getElementById('community-report-'+id):kind==='invitation'?$('#community-membership'):null;
 if(target){target.tabIndex=-1;target.focus({preventScroll:true});target.scrollIntoView({block:'nearest'});}
 else notify('This item is no longer available.');
}
function renderCommunityNotices(items,activity=[],total){
 items=[...items,...activity].sort((a,b)=>b.created-a.created);
 const count=total??items.filter(item=>!item.seen).length,badge=sharedBell.querySelector('span');
 badge.hidden=!count;badge.textContent=count>99?'99+':String(count);
 sharedBell.setAttribute('aria-label',count?'Notifications, '+count+' unread':'Notifications');
 const labels={invite:'invited you to join',reply:'has a new reply',decision:'has a report outcome',appeal:'has an appeal outcome'};
 sharedBellPanel.innerHTML='<h2>Notifications</h2>'+(items.length?items.map(item=>{
  if(item.href)return '<article class="row"><a data-activity-notice="'+esc(item.id)+'" href="'+esc(item.href)+'">'+
   esc(item.title)+(item.count>1?' · '+item.count+' pages':'')+(item.name?' · '+esc(item.name):'')+'</a>'+
   (item.seen?'':'<small>Unread</small>')+'</article>';
  const target=item.kind==='invite'?'/invitation':item.kind==='reply'?'/reply/'+item.target:'/moderation/'+item.target;
  return '<article class="row"><a data-community-notice="'+esc(item.id)+'" href="'+sharedCommunityLink(item.space)+target+'">'+
   esc(item.title)+' '+esc(labels[item.kind])+'</a>'+(item.seen?'':'<small>Unread</small>')+'</article>';
 }).join(''):'<p>You’re caught up.</p>');
}
document.addEventListener('click',async event=>{
 const link=event.target.closest('[data-community-notice],[data-activity-notice]');
 if(!link)return;
 event.preventDefault();
 try{
  await sharedRequest(link.dataset.activityNotice?'activity-notices':'community-notifications',
   {id:link.dataset.activityNotice||link.dataset.communityNotice});
  sharedBellPanel.hidePopover();
  if(location.hash===link.hash)render();else location.hash=link.hash;
 }catch(error){notify(error.message);}
});
function sharedCommunityPage(data){
 const {space,permissions,mine,posts,reports,members,offers,canReport,chat}=data,id=space.id;
 const archived=Boolean(space.archived),account=sharedAccount.id,cap=data.capabilities||{};
 const byParent=new Map();
 for(const post of posts){
  if(!byParent.has(post.parent))byParent.set(post.parent,[]);
  byParent.get(post.parent).push(post);
 }
 function postCard(post,depth=0){
  const children=byParent.get(post.id)||[];
  return '<article id="community-post-'+post.id+'" class="row shared-critique" style="--critique-depth:'+Math.min(depth,4)+'">'+
   (post.pin?'<div class="report-meta">'+iconLabel('pin',esc(post.pin))+'</div>':'')+
   (post.title?'<h3>'+esc(post.title)+'</h3>':'')+'<small>'+sharedIdentity(post.authorName,post.authorHandle)+'</small>'+
   '<p class="prose">'+esc(post.body)+'</p>'+
   (!archived?'<div class="actions">'+(cap.downvotes?'<div class="community-vote" aria-label="Vote score">'+
    communityVote(id,post,1,'arrow-up','Upvote')+'<strong>'+esc(String(post.votes))+'</strong>'+communityVote(id,post,-1,'arrow-down','Downvote')+'</div>':
    communityForm('vote',id,
    '<input type="hidden" name="post" value="'+post.id+'"><button type="submit" class="button" aria-pressed="'+Boolean(post.voted)+'">'+
    iconLabel('arrow-up',String(post.votes)+(post.votes===1?' vote':' votes'))+'</button>'))+'</div>'+
    '<details><summary>Reply</summary>'+communityForm('post',id,'<input type="hidden" name="parent" value="'+post.id+'">'+
    area('Reply text','body')+sharedButton('Post reply','message-square'))+'</details>':'')+
   (cap.pins&&permissions.staff&&!post.parent&&!archived?'<details><summary>Pin discussion</summary>'+communityForm('pin',id,
    '<input type="hidden" name="post" value="'+esc(post.id)+'">'+list('Pin type','pin',['','Announcement','Critique request'],post.pin)+sharedButton('Save pin','pin'))+'</details>':'')+
   (canReport&&post.author!==account?'<details><summary>Report</summary>'+communityForm('report',id,'<input type="hidden" name="post" value="'+post.id+'">'+
    area('Report reason','reason')+sharedButton('Send report','flag'))+'</details>':'')+
   '</article>'+children.map(child=>postCard(child,depth+1)).join('');
 }
 const management=permissions.staff&&space.kind!=='Forum'?'<section class="panel"><h2>Manage members</h2>'+
  (!archived?communityForm('invite',id,input('Account handle','handle')+
   (permissions.role==='owner'?list('Invite as','role',['member','moderator']):'<input type="hidden" name="role" value="member">')+sharedButton('Send invitation','send')):'')+
  offers.map(offer=>'<div class="row"><strong>@'+esc(offer.handle)+'</strong><p>'+esc(offer.kind==='request'?'Membership request':'Invitation pending')+'</p>'+
   (offer.kind==='request'&&!archived?communityButtons(id,offer):cap.roles&&!archived?communityForm('withdraw',id,
    '<input type="hidden" name="id" value="'+esc(offer.id)+'">'+sharedButton('Withdraw invitation','x','button')):'')+'</div>').join('')+
  (space.kind==='Group'&&permissions.role==='owner'?communityForm('archive',id,sharedButton(archived?'Reopen group':'Archive group','archive','button')):'')+'</section>':'';
 const rules='<section class="panel"><h2>Community rules</h2>'+
  (space.rules?'<p class="prose">'+esc(space.rules)+'</p>':'<p>Use specific, respectful feedback. Share work you have permission to post.</p>')+
  (permissions.staff&&!archived?'<details><summary>Edit rules</summary>'+communityForm('rules',id,area('Rules','rules',space.rules,false)+
   sharedButton('Save rules'))+'</details>':'')+'</section>';
 const chatPanel=permissions.member&&space.kind!=='Forum'?'<section class="panel"><h2>Member chat</h2><div class="shared-chat-history">'+
  (chat.map(message=>'<article class="chat-bubble'+(message.author===account?' mine':'')+'"><small>'+sharedIdentity(message.authorName,message.authorHandle)+'</small><p>'+
   esc(message.body)+'</p>'+(message.project_link?sharedAction(sharedPath(message.project_link),'Open project','book-open'):'')+'</article>').join('')||'<p class="muted">No messages yet.</p>')+'</div>'+
  (!archived?communityForm('chat',id,area('Write to the group','body')+sharedButton('Send to group','send')):'')+'</section>':'';
 const moderation=permissions.staff||reports.length?'<section class="panel"><h2>Moderation</h2>'+
  (reports.map(report=>{
   const hiddenId='<input type="hidden" name="id" value="'+report.id+'">';
   return '<article class="row" id="community-report-'+esc(report.id)+'"><h3>'+esc(report.title||'Reply')+'</h3>'+
    (report.reason?'<p>'+esc(report.reason)+'</p>':'')+
    (report.outcome?'<p>'+esc(report.decision)+' · '+sharedIdentity(report.actor_name,report.actor_handle)+' · '+esc(report.outcome)+'</p>':'<p>Awaiting review</p>')+
    (report.appeal?'<p>Appeal '+esc(report.verdict||'pending')+'</p><p>'+esc(report.appeal)+'</p>':'')+
    (report.response?'<p>'+sharedIdentity(report.appeal_actor_name,report.appeal_actor_handle)+' · '+esc(report.response)+'</p>':'')+
    (!report.actor&&permissions.staff&&report.reporter!==account&&report.author!==account?communityForm('moderate',id,hiddenId+
     list('Outcome','decision',['dismiss','hide'])+area('Decision reason','reason')+sharedButton('Resolve report','shield-check')):'')+
    (report.decision==='hide'&&report.author===account&&!report.appeal?communityForm('appeal',id,hiddenId+
     area('Appeal reason','reason')+sharedButton('Submit appeal','shield-check')):'')+
    (report.appeal&&!report.verdict&&permissions.staff&&![report.reporter,report.author,report.actor].includes(account)?communityForm('verdict',id,hiddenId+
     list('Appeal outcome','decision',['upheld','granted'])+area('Response','reason')+sharedButton('Decide appeal','shield-check')):'')+'</article>';
  }).join('')||'<p>No reports or appeals.</p>')+'</section>':'';
 const join=!permissions.member?'<section class="panel" id="community-membership"><h2>Membership</h2>'+
  (mine?.kind==='invitation'?'<p>You have an invitation.</p>'+communityButtons(id,mine):mine?.kind==='request'?'<p>Your request is pending.</p>':
   space.policy==='Invite only'?'<p>Ask an owner for an invitation.</p>':
   communityForm('join',id,sharedButton(space.policy==='Open'?'Join community':'Request to join','users')))+'</section>':'';
 return sharedShell(space.title,[space.kind,archived?'Archived':space.kind==='Forum'?'Public to signed-in writers':space.policy].join(' · '),
  '<div class="actions">'+sharedAction(sharedCommunityLink(),'All communities','chevron-left')+
  (permissions.member&&space.kind!=='Forum'?sharedAction(messengerHref('community',id),'Open chat in Inbox','mail'):'')+'</div><p>'+esc(space.description)+'</p>'+
  (space.kind==='Forum'&&!canReport?'<p class="muted">Forum reporting opens when a local moderator is configured.</p>':'')+
  (space.end_date?'<p class="muted">End-date reminder '+esc(space.end_date)+'. The group stays open until the owner archives it.</p>':'')+
  sharedTagPills(space.metaTags)+(permissions.staff&&!archived&&space.kind!=='Forum'?'<details class="panel"><summary>Edit community tags</summary>'+
   communityForm('metatags',id,sharedTagFields('community',space.metaTags)+sharedButton('Save community tags','tag'))+'</details>':'')+rules+join+(permissions.member?'<section class="panel"><h2>Discussions</h2>'+
   (posts.length?'<label>Search discussions<input type="search" data-community-search="discussion"></label>':'')+
   (!archived?'<details><summary>Start a discussion</summary>'+communityForm('post',id,input('Title','title')+area('Post text','body')+
    sharedButton('Publish discussion','message-square'))+'</details>':'')+
   [...(byParent.get(null)||[])].sort((a,b)=>Number(Boolean(b.pin))-Number(Boolean(a.pin))||b.votes-a.votes||b.created-a.created).map(post=>'<section class="shared-thread" data-community-match="discussion">'+postCard(post)+'</section>').join('')+
   (posts.length?'':'<p>No discussions yet.</p>')+'</section>':'')+
  (members.length?'<section class="panel"><h2>Members</h2>'+members.map(member=>'<p>'+esc(member.name)+' · @'+esc(member.handle)+' · '+esc(member.role)+
   ' '+(member.handle!==sharedAccount.handle?sharedAction('#shared/inbox/'+encodeURIComponent(member.handle),'Message','mail'):'')+'</p>'+
   (cap.roles&&permissions.role==='owner'&&member.role!=='owner'&&!archived?communityForm('member',id,
    '<input type="hidden" name="handle" value="'+esc(member.handle)+'">'+list('Role for @'+esc(member.handle),'role',['member','moderator','none'],member.role)+
    sharedButton('Save member role','users','button')):'')).join('')+
   (cap.roles&&permissions.role!=='owner'&&!archived?communityForm('leave',id,sharedButton('Leave community','log-out','button')):'')+'</section>':'')+
  (data.projects?.length?'<section class="panel"><h2>Linked projects</h2>'+data.projects.map(project=>
   '<p>'+sharedAction(sharedPath(project.id),project.title,'book-open')+'</p>').join('')+'</section>':'')+
  chatPanel+management+
  (cap.forumAdmin?'<section class="panel"><h2>Forum moderators</h2>'+
   communityForm('forum-role',id,input('Account handle','handle')+list('Role','role',['moderator','none'])+sharedButton('Save forum role','shield-check'))+
   (data.moderators.length?data.moderators.map(person=>'<p>'+sharedIdentity(person.name,person.handle)+'</p>').join(''):'<p>No appointed moderators.</p>')+'</section>':'')+
  moderation);
}
async function submitSharedCommunity(form,button,values){
 const operation=form.dataset.sharedForm.slice('community-'.length);
 const space=form.dataset.space;
 if(operation==='create'){
  const result=await sharedRequest('community',values);
  location.hash=sharedCommunityLink(result.id);
  return;
 }
 if(operation==='offer')values.decision=button.value;
 await sharedRequest('community/'+space+'/'+operation,values);
 if(operation==='leave')location.hash=sharedCommunityLink();
 else if(operation==='offer'&&button.value==='accept'&&location.hash===sharedCommunityLink())location.hash=sharedCommunityLink(space);
 else render();
}
document.addEventListener('change',event=>{
 if(event.target.name!=='kind'||!event.target.closest('[data-shared-form=community-create]'))return;
 const field=$('[data-shared-community-end]');
 field.hidden=event.target.value!=='Group';
 field.querySelector('input').disabled=field.hidden;
});

let sharedExploreQuery='',sharedFollowingOnly=false;
const sharedExploreTags=new Map();
function sharedExplore(data){
 const facets=new Map();
 for(const entry of [...data.projects,...data.writers])for(const {facet,tag} of entry.tags){
  if(!facets.has(facet))facets.set(facet,new Set());
  facets.get(facet).add(tag);
 }
 for(const [facet,tag] of sharedExploreTags)if(!facets.get(facet)?.has(tag))sharedExploreTags.delete(facet);
 const progress=readingProgress();
 const filters=[...facets].map(([facet,tags])=>list(sharedTagFacets[facet],'tag-'+facet,['Any',...[...tags].sort()],sharedExploreTags.get(facet)||'Any')).join('');
 const attributes=(item,terms)=>' data-shared-discovery="'+esc([...terms,...item.tags.map(tag=>tag.tag)].join(' ').toLowerCase())+
  '" data-tags="'+esc(JSON.stringify(item.tags))+'"';
 return sharedShell('Explore',sharedAccount?'Find public projects, writers, readers, and editors.':'Find a public story and follow the branch that interests you.',
  resumePublicReading(data.projects.length?data.projects:[publicReadingSample])+
  '<section class="panel"><label>'+(sharedAccount?'Search public stories and writers':'Search public stories')+'<input type="search" id="shared-explore-query" value="'+esc(sharedExploreQuery)+'"></label>'+
  (sharedAccount?'<label><input type="checkbox" id="shared-following-only"'+(sharedFollowingOnly?' checked':'')+'> Following only</label>':'')+
  '<div class="shared-tag-filters">'+filters+'</div></section>'+(!data.projects.length?'<section class="panel"><h2>Try a sample story</h2><p>Explore the branches of The Lighthouse Letters.</p>'+sharedAction(publicStoryHref(publicReadingSample.id),'Open sample story','book-open')+'</section>':'')+
  '<p id="shared-discovery-count" role="status"></p><div class="shared-cards">'+data.projects.map(project=>
   '<article class="panel"'+attributes(project,[project.title,project.authorName,project.handle,project.kind,project.summary])+
   ' data-discovery-kind="story" data-followed="'+Boolean(project.followed||project.storyFollowed)+'"><h2>'+esc(project.title)+'</h2><p>'+esc(project.kind)+' · '+esc(project.authorName)+' @'+esc(project.handle)+'</p>'+
   '<p>'+esc(project.summary)+'</p>'+sharedTagPills(project.tags)+'<div class="actions">'+sharedAction(publicStoryHref(project.id,progress[project.id]?.page),progress[project.id]?'Continue reading':'Read story','book-open','button primary')+
   (sharedAccount?sharedAction(sharedPath(project.id),'Workshop','git-fork'):'')+
   (sharedAccount&&project.handle!==sharedAccount.handle?sharedAction('#shared/inbox/'+encodeURIComponent(project.handle),'Message','mail')+
    '<form data-shared-form="follow-author"><input type="hidden" name="handle" value="'+esc(project.handle)+'">'+
    '<button class="button" type="submit" aria-pressed="'+Boolean(project.followed)+'">'+iconLabel('bookmark',project.followed?'Unfollow writer':'Follow writer')+'</button></form>':'')+
   '</div></article>').join('')+'</div>'+(data.writers.length?'<h2>People</h2><div class="shared-cards">'+data.writers.map(writer=>
   '<article class="panel"'+attributes(writer,[writer.name,writer.handle])+' data-discovery-kind="person" data-followed="false"><h3>'+
   sharedIdentity(writer.name,writer.handle)+'</h3>'+sharedTagPills(writer.tags)+
   (writer.handle!==sharedAccount.handle?sharedAction('#shared/inbox/'+encodeURIComponent(writer.handle),'Message','mail'):'')+
   '</article>').join('')+'</div>':''));
}
function filterSharedExplore(){
 const count=$('#shared-discovery-count');
 if(!count)return;
 const terms=sharedExploreQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
 let stories=0,people=0;
 for(const card of document.querySelectorAll('[data-shared-discovery]')){
  const tags=JSON.parse(card.dataset.tags);
  card.hidden=(sharedAccount&&sharedFollowingOnly&&card.dataset.followed==='false')||!terms.every(term=>card.dataset.sharedDiscovery.includes(term))||
   [...sharedExploreTags].some(([facet,value])=>value!=='Any'&&!tags.some(tag=>tag.facet===facet&&tag.tag===value));
  if(!card.hidden){if(card.dataset.discoveryKind==='story')stories++;else people++;}
 }
 count.textContent=stories+' '+(stories===1?'public story':'public stories')+(people?' · '+people+' '+(people===1?'person':'people'):'');
}
document.addEventListener('input',event=>{
 const kind=event.target.dataset.communitySearch;
 if(kind){
  const query=event.target.value.trim().toLowerCase();
  for(const card of document.querySelectorAll('[data-community-match]')){
   if(card.dataset.communityMatch===kind)card.hidden=!card.textContent.toLowerCase().includes(query);
  }
 }
 if(event.target.id==='shared-explore-query'){sharedExploreQuery=event.target.value;filterSharedExplore();}
 if(event.target.closest('.shared-tag-filters')){sharedExploreTags.set(event.target.name.slice(4),event.target.value);filterSharedExplore();}
 if(event.target.id==='shared-following-only'){sharedFollowingOnly=event.target.checked;filterSharedExplore();}
});
