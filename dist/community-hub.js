'use strict';

const communityDefaults={
 'lighthouse-beta':{tags:'Fantasy, Mystery, Beta reading',art:'lighthouse'},
 'weekend-pages':{tags:'Writing, First pages',art:'milo'},
 wednesday:{tags:'Fantasy, Mystery, Critique',art:'lighthouse'},
 'continuity-guild':{tags:'Science Fiction, Editing, Continuity',art:'satellites'},
 'romantasy-guild':{tags:'Romantasy, Fantasy, Worldbuilding',art:'treaty'}
};
const groupPurposes=['Project team','Reading group','Beta reading','Writing sprint','Interest group'];
const guildPurposes=['Workshop','Genre community','Editing and continuity','Writing craft'];
const joinModes=['Open','Request to join','Invite only'];
let communityTab='mine', communityQuery='', communityInterest='', communityActivity='', communityRoom='';
function communityMeta(space){
 return Object.hasOwn(communityDefaults,space.id)?communityDefaults[space.id]:{};
}
function communityTags(space){return words(space.tags??communityMeta(space).tags);}
function communityJoinMode(space){return space.joinMode||(space.kind==='Guild'?'Request to join':'Invite only');}
function communityStaff(space){return ['Owner','Moderator'].includes(space.membership);}
function communityPosts(space){
 return state.discussions[space.id]||(space.id==='wednesday'?state.discussions[space.name]:[])||[];
}
function communityMembers(space){
 const members=new Map([[space.owner,'Owner']]);
 for(const member of space.members)if(member.name!==space.owner&&member.name!==state.profile.name)members.set(member.name,member.role);
 if(space.membership)members.set(state.profile.name,space.membership);
 return members;
}
function communityProjects(space){
 return [...new Map([...Object.entries(state.projects),[state.projectKey,state]])]
  .filter(([,project])=>project.accessSpaceId===space.id&&(space.membership||project.audience==='Public'));
}
function communityArt(space){
 const art=communityMeta(space).art;
 return space.cover?profileImage(space.cover,'','community-cover-photo'):
  art?homeProjectArtwork({id:art},false):'<span class="community-cover-fallback">'+lucideIcon(space.kind==='Guild'?'shield-check':'users')+'</span>';
}
function communityAvatar(space){
 return '<span class="community-avatar">'+(space.avatar?profileImage(space.avatar,'','community-avatar-photo'):
  lucideIcon(space.kind==='Guild'?'shield-check':'users'))+'</span>';
}
function communityLatest(space){
 const posts=communityPosts(space).filter(p=>!p.hidden);
 return Math.max(Number(space.createdAt)||0,Number(space.reopenedAt)||0,...posts.map(post=>Number(post.id)||0),
  ...(space.transcriptShares||[]).map(item=>Number(item.at)||0));
}
function communityStatus(space){
 if(space.archived)return 'Archived';
 const latest=communityLatest(space);
 return latest&&Date.now()-latest<7*86400000?'Active this week':'Open';
}
function communityInvitation(space){
 return (space.pendingInvites||[]).some(invite=>invite.name===state.profile.name);
}
function communityRequest(space){
 return (space.joinRequests||[]).some(request=>request.name===state.profile.name);
}
function communityCanSee(space){
 return Boolean(space.membership||communityInvitation(space)||space.kind==='Guild'&&space.listed!==false&&!space.archived);
}
function communityJoinControls(space){
 if(space.archived)return '';
 if(space.membership)return space.membership==='Owner'?'':dynAction('community-membership','Leave '+space.kind.toLowerCase(),space.id);
 if(communityInvitation(space))return dynAction('community-membership','Accept invitation',space.id,'button primary');
 if(communityRequest(space))return dynAction('community-membership','Withdraw request',space.id);
 if(communityJoinMode(space)==='Invite only')return pill('Invite only');
 return dynAction('community-membership',communityJoinMode(space)==='Open'?'Join '+space.kind.toLowerCase():'Request to join',space.id,'button primary');
}
function communityCard(space){
 const status=communityStatus(space),count=communityMembers(space).size;
 const href=communityPageHash(space.id);
 return '<article class="library-card community-card"><a class="home-project-art library-cover" href="'+href+
  '" aria-label="Open '+esc(space.name)+'">'+communityArt(space)+'</a><div class="library-card-body">'+communityAvatar(space)+
  '<div class="community-card-meta">'+iconLabel(space.kind==='Guild'?'shield-check':'users',space.kind)+' · '+esc(space.purpose)+
  '<span class="community-status'+(status==='Active this week'?' recent':'')+'">'+esc(status)+'</span></div>'+
  '<h3><a class="home-title-button" href="'+href+'">'+esc(space.name)+'</a></h3>'+
  '<p class="library-pitch">'+esc(space.description)+'</p><div class="library-card-tags">'+communityTags(space).slice(0,4).map(pill).join('')+'</div>'+
  '<p class="community-membership">'+iconLabel('users',count+' '+(count===1?'member':'members'))+
  (space.membership?' · '+esc(space.membership):'')+(space.endsOn?' · End-date reminder '+esc(space.endsOn):'')+'</p>'+
  '<div class="library-card-actions"><a class="button" href="'+href+'">'+iconLabel('book-open',space.membership?'Open '+space.kind.toLowerCase():'View '+space.kind.toLowerCase())+'</a>'+
  (space.membership?'':communityJoinControls(space))+'</div></div></article>';
}
function communityResults(){
 const matches=state.spaces.filter(space=>communityCanSee(space)&&
  (communityTab==='mine'?(space.membership||communityInvitation(space)):space.kind==='Guild'&&space.listed!==false&&!space.archived)&&
  (!communityInterest||communityTags(space).includes(communityInterest))&&
  (!communityActivity||communityStatus(space)===communityActivity)&&
  communityQuery.toLowerCase().trim().split(/\s+/).every(word=>
   [space.name,space.kind,space.purpose,space.description,space.owner,...communityTags(space)].join(' ').toLowerCase().includes(word))
 ).sort((a,b)=>Number(a.archived)-Number(b.archived)||communityLatest(b)-communityLatest(a)||a.name.localeCompare(b.name));
 const sections=communityTab==='mine'?['Group','Guild']:['Guild'];
 return '<p class="community-count muted" role="status">'+matches.length+' '+(matches.length===1?'space':'spaces')+'</p>'+
  (matches.length?sections.map(kind=>{
   const rows=matches.filter(space=>space.kind===kind);
   return rows.length?'<section class="community-section"><h2>'+iconLabel(kind==='Guild'?'shield-check':'users',
    communityTab==='mine'?(kind==='Guild'?'My guilds':'My groups'):'Guild directory')+'</h2><div class="library-grid">'+rows.map(communityCard).join('')+'</div></section>':'';
  }).join(''):'<div class="library-empty"><p>No spaces match these filters.</p>'+action('community-reset','Clear filters')+'</div>');
}
function communityRooms(){
 const current=communityRoom;
 return '<section class="home-side-card community-rooms"><h2>'+iconLabel('message-square','Discussion rooms')+'</h2>'+
  '<div class="home-inline-actions">'+rooms.map(([name])=>dynAction('room',name,name,current===name?'button primary':'button')).join('')+'</div>'+
  (current?'<div id="community-room" class="community-room" tabindex="-1"><h3>'+esc(current)+'</h3>'+
   '<p class="muted">'+esc(rooms.find(([name])=>name===current)?.[1]||'')+'</p><div class="actions">'+
   dynAction('follow-room',state.follows.includes(current)?'Unfollow room':'Follow room',current)+
   dynAction('discuss','Start a discussion',current)+'</div>'+
   (state.discussions[current]||[]).filter(p=>!p.hidden).map(post=>'<article class="row"><strong>'+esc(post.title)+'</strong> · '+authorLink(post.author)+
    '<p>'+esc(post.body)+'</p>'+dynAction('report-post','Report post',post.id)+'</article>').join('')+'</div>':'')+'</section>';
}
function communityHub(){
 const tags=[...new Set(state.spaces.filter(communityCanSee).flatMap(communityTags))].sort((a,b)=>
  Number(state.follows.includes(b))-Number(state.follows.includes(a))||a.localeCompare(b));
 return '<div class="community-hub"><section class="explore-hero community-hero"><div class="explore-hero-art" aria-hidden="true"></div>'+
  '<div class="explore-hero-copy"><h1>Guilds &amp; groups</h1><p>Find a writing circle for this draft or a guild to grow with.</p>'+
  '<label class="explore-search">'+lucideIcon('search')+'<input type="search" id="community-query" autocomplete="off" aria-label="Search guilds and groups" placeholder="Search by name, genre, or craft" value="'+esc(communityQuery)+'"></label></div></section>'+
  '<div class="community-overview"><div>'+iconLabel('users','Groups')+'<p>Small circles for a draft, read-along, sprint, or shared interest.</p></div>'+
  '<div>'+iconLabel('shield-check','Guilds')+'<p>Ongoing communities run by owners and moderators.</p></div></div>'+
  '<section class="explore-controls community-toolbar" aria-label="Community controls"><div class="explore-mode-row"><div class="home-feed-filters explore-modes" role="group" aria-label="Community view">'+
  [['mine','My spaces','users'],['discover','Discover guilds','compass']].map(([id,label,icon])=>
   '<button class="button" type="button" data-action="community-tab" data-id="'+id+'" aria-pressed="'+(communityTab===id)+'">'+iconLabel(icon,label)+'</button>').join('')+
  '</div><div class="actions">'+action('new-group',iconLabel('plus','New group'))+action('new-guild',iconLabel('plus','New guild'),'button primary')+'</div></div>'+
  '<div class="community-filters"><label>Interest<select id="community-interest"><option value="">Any interest</option>'+options(tags,communityInterest)+'</select></label>'+
  '<label>Activity<select id="community-activity"><option value="">Any activity</option>'+options(['Active this week','Open','Archived'],communityActivity)+'</select></label></div></section>'+
  '<div id="community-results">'+communityResults()+'</div>'+communityRooms()+'</div>';
}
function communityPageHash(id){return '#guilds/'+encodeURIComponent(id);}
function communityOpen(id){
 const space=spaceById(id);
 if(!space||!communityCanSee(space)){go('guilds');return;}
 if(dialog.open)dialog.close();
 const hash=communityPageHash(id);
 if(location.hash!==hash)location.hash=hash;
}
function communityPageSpace(){
 if(!location.hash.startsWith('#guilds/'))return null;
 try{return spaceById(decodeURIComponent(location.hash.split('/')[1]));}catch{return null;}
}
function communitySection(title,icon,content,id){
 return '<section class="home-side-card community-page-section" id="'+id+'" tabindex="-1"><h2>'+iconLabel(icon,title)+'</h2>'+content+'</section>';
}
function communityActivityFeed(space){
 const events=communityPosts(space).filter(post=>!post.hidden).map(post=>({at:Number(post.id),label:post.title,author:post.author,icon:'message-square'}));
 for(const share of space.transcriptShares||[]){
  if(Number.isFinite(share.at))events.push({at:share.at,label:share.title,author:share.author,icon:'clipboard-list'});
 }
 if(space.createdAt)events.push({at:space.createdAt,label:'Space created',author:space.owner,icon:'plus'});
 if(space.reopenedAt)events.push({at:space.reopenedAt,label:'Group reopened',author:space.owner,icon:'users'});
 return events.filter(event=>Number.isFinite(event.at)&&event.at>0).sort((a,b)=>b.at-a.at).slice(0,5).map(event=>
  '<article class="community-activity-item">'+lucideIcon(event.icon)+'<div><strong>'+esc(event.label)+'</strong><small>'+
  authorLink(event.author)+' · '+esc(new Date(event.at).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}))+'</small></div></article>'
 ).join('')||'<p class="muted">Recent posts and shared excerpts will appear here.</p>';
}
const communityOpenThreads=new Set();
const communitySorts=new Map();
const communityPostTypes=['Discussion','Critique request','Announcement'];
const communityThreadKey=(space,post)=>JSON.stringify([space.id,post.id]);
const communityPostRef=(space,post)=>esc(encodeURIComponent(communityThreadKey(space,post)));
function communityFindPost(space,postId){
 const pending=communityPosts(space).map(post=>({post,root:post,hidden:!!post.hidden}));
 while(pending.length){
  const item=pending.pop();
  if(item.post.id===postId)return item;
  for(const post of item.post.replies||[])pending.push({post,root:item.root,hidden:item.hidden||!!post.hidden});
 }
 return null;
}
function communityVoteScore(post){
 return (Number(post.score)||0)+(Array.isArray(post.upvotes)?post.upvotes.length:0);
}
function communityReplyCount(post,staff){
 return (post.replies||[]).reduce((total,reply)=>total+(reply.hidden&&!staff?0:1+communityReplyCount(reply,staff)),0);
}
function communityVoteButton(space,post){
 const selected=(post.upvotes||[]).includes(state.profile.name);
 const score=communityVoteScore(post);
 return '<button type="button" class="button community-upvote" data-action="community-vote" data-id="'+communityPostRef(space,post)+
  '" aria-label="'+(selected?'Remove upvote':'Upvote')+' · '+score+' '+(score===1?'vote':'votes')+'" aria-pressed="'+selected+'"'+
  (space.archived||post.hidden?' disabled':'')+'>'+lucideIcon('arrow-up')+' <span>'+score+'</span></button>';
}
function communityThreadActions(space,post,root,locked=false){
 const ref=communityPostRef(space,post),staff=communityStaff(space);
 return '<div class="actions community-thread-actions">'+
  (!space.archived&&!post.hidden&&!locked?action('community-reply',iconLabel('message-square','Reply'),'button',ref):'')+
  (staff&&root&&!space.archived&&!post.hidden?action('community-pin',iconLabel('pin',post.pinned?'Unpin':'Pin'),'button',ref):'')+
  (staff?action('community-post-visibility',iconLabel('shield-check',post.hidden?'Restore':'Hide'),'button',ref):'')+
  (staff&&root&&!post.hidden&&!space.archived&&typeof spaceToggleLock==='function'?
   action('space-lock',iconLabel('shield-check',post.locked?'Unlock replies':'Lock replies'),'button',ref):'')+
  (!post.hidden&&typeof spaceReportButton==='function'?spaceReportButton(space,post):'')+'</div>';
}
function communityThreadReplies(space,post,depth=0,ancestorHidden=false,locked=false){
 const staff=communityStaff(space);
 return (post.replies||[]).filter(reply=>!reply.hidden||staff).map(reply=>{
  const hidden=ancestorHidden||!!reply.hidden;
  return '<article class="community-thread-reply" id="discussion-reply-'+esc(reply.id)+'" tabindex="-1"><div class="community-thread-row">'+communityVoteButton(space,hidden?{...reply,hidden:true}:reply)+
   '<div><small>'+authorLink(reply.author)+(reply.hidden?' · Hidden':'')+'</small><p>'+esc(reply.body)+'</p>'+
   (!ancestorHidden?communityThreadActions(space,reply,false,locked):'')+'</div></div>'+
   (depth<3?communityThreadReplies(space,reply,depth+1,hidden,locked):'')+'</article>'+
   (depth>=3?communityThreadReplies(space,reply,depth+1,hidden,locked):'');
 }).join('');
}
function communityDiscussionCard(space,post){
 const count=communityReplyCount(post,communityStaff(space));
 const type=communityPostTypes.includes(post.type)?post.type:'Discussion';
 return '<article class="community-discussion-post" id="discussion-reply-'+esc(post.id)+'" tabindex="-1"><div class="community-thread-row">'+communityVoteButton(space,post)+
  '<div><div class="community-thread-meta">'+(post.pinned&&!post.hidden?iconLabel('pin','Pinned'):'')+
  (type!=='Discussion'?pill(type):'')+(post.hidden?pill('Hidden'):'')+(post.locked?pill('Replies locked'):'')+'</div><h3>'+esc(post.title)+'</h3>'+
  '<small>'+authorLink(post.author)+'</small><p>'+esc(post.body)+'</p>'+communityThreadActions(space,post,true,post.locked)+'</div></div>'+
  (count?'<details class="community-thread" data-community-thread="'+esc(communityThreadKey(space,post))+'"'+
   (communityOpenThreads.has(communityThreadKey(space,post))||communityHashReplyRoot(space)===post?' open':'')+'><summary>'+iconLabel('message-square',count+' '+(count===1?'reply':'replies'))+'</summary>'+
   communityThreadReplies(space,post,0,!!post.hidden,!!post.locked)+'</details>':'')+'</article>';
}
function communityHashReplyRoot(space){
 const [, ,section,reply]=location.hash.split('/');
 if(section!=='reply'||!reply)return null;
 try{return communityFindPost(space,decodeURIComponent(reply))?.root;}catch{return null;}
}
function communityDiscussion(space){
 const sort=communitySorts.get(space.id)||'Top';
 const visible=communityPosts(space).filter(post=>!post.hidden||communityStaff(space)).slice();
 const pinned=visible.filter(post=>post.pinned&&!post.hidden).sort((a,b)=>(b.pinnedAt||b.id)-(a.pinnedAt||a.id));
 const posts=visible.filter(post=>!post.pinned||post.hidden).sort((a,b)=>
  (sort==='Top'?communityVoteScore(b)-communityVoteScore(a):0)||b.id-a.id);
 return '<div class="community-discussion-toolbar">'+
  (!space.archived?action('community-post',iconLabel('plus','Start a discussion'),'button primary',esc(space.id)):'')+
  '<label>Sort posts<select data-community-sort="'+esc(space.id)+'">'+options(['Top','Newest'],sort)+'</select></label></div>'+
  (pinned.length?'<section class="community-pinned"><h3>'+iconLabel('pin','Pinned posts')+'</h3>'+pinned.map(post=>communityDiscussionCard(space,post)).join('')+'</section>':'')+
  (posts.length?posts.map(post=>communityDiscussionCard(space,post)).join(''):
   pinned.length?'':'<p class="muted">No discussions yet.</p>');
}
function communityThreadTarget(ref){
 const [id,postId]=JSON.parse(decodeURIComponent(ref)),space=spaceById(id);
 return {space,thread:space?.membership?communityFindPost(space,postId):null};
}
function refreshCommunityThread(actionName,ref){
 const top=window.scrollY;
 commit();
 window.scrollTo(0,top);
 [...document.querySelectorAll('[data-action="'+actionName+'"]')].find(button=>button.dataset.id===ref)?.focus({preventScroll:true});
}
function communityRoster(space){
 return [...communityMembers(space)].map(([name,role])=>'<div class="community-roster-row">'+authorLink(name)+pill(role)+
  (space.membership==='Owner'&&role!=='Owner'?
   action('community-moderator',role==='Moderator'?'Remove moderator role':'Make moderator','button',esc(encodeURIComponent(JSON.stringify([space.id,name])))):'')+'</div>').join('');
}
function communityManage(space){
 const id=space.id, requests=space.joinRequests||[],invitations=space.pendingInvites||[];
 return '<div class="actions">'+(!space.archived?action('community-invite',iconLabel('plus','Invite people'),'button primary',esc(id)):'')+
  (space.membership==='Owner'?action('community-edit',iconLabel('sliders-horizontal','Space settings'),'button',esc(id)):'')+
  (space.kind==='Group'&&space.membership==='Owner'?dynAction('space-archive',space.archived?'Reopen group':'Archive group',id):'')+'</div>'+
  '<div class="community-manage-queues" id="community-membership-requests" tabindex="-1"><div><h3>Join requests</h3>'+
  (requests.map(request=>'<div class="row">'+authorLink(request.name)+(request.note?'<p>'+esc(request.note)+'</p>':'')+
   (!space.archived?'<div class="actions">'+action('community-request-decision','Approve','button primary',esc(encodeURIComponent(JSON.stringify([id,request.name,true]))))+
    action('community-request-decision','Decline','button',esc(encodeURIComponent(JSON.stringify([id,request.name,false]))))+'</div>':'')+'</div>').join('')||
   '<p class="muted">No pending requests.</p>')+'</div><div><h3>Invitations</h3>'+
  (invitations.map(invite=>'<div class="row">'+esc(invite.name)+' · Invited '+action('community-revoke','Revoke','button',
   esc(encodeURIComponent(JSON.stringify([id,invite.name]))))+'</div>').join('')||'<p class="muted">No pending invitations.</p>')+'</div></div>';
}
function communityPage(){
 const space=communityPageSpace();
 const back='<a class="button" href="#guilds">'+iconLabel('chevron-left','All guilds &amp; groups')+'</a>';
 if(!space||!communityCanSee(space))return '<div class="community-page"><p>'+back+'</p><h1>Space unavailable</h1></div>';
 const member=Boolean(space.membership),staff=communityStaff(space);
 const projects=communityProjects(space),kind=space.kind;
 const sections=member?[
  ['community-activity','Activity','sparkles'],['community-discussions','Discussions','message-square'],
  ['community-projects','Projects','book-open'],['community-members','Members','users']
 ]:[['community-projects','Projects','book-open']];
 if(staff)sections.push(['community-management','Manage','shield-check']);
 return '<div class="community-page"><div class="community-page-back">'+back+'</div><header class="community-page-banner">'+
  '<div class="home-project-art community-page-art" aria-hidden="true">'+communityArt(space)+'</div>'+
  '<div class="community-page-identity">'+communityAvatar(space)+'<div><div class="community-page-kicker">'+esc(kind)+' · '+esc(communityStatus(space))+'</div>'+
  '<h1>'+esc(space.name)+'</h1><p>'+esc(space.purpose)+(space.endsOn?' · End-date reminder '+esc(space.endsOn):'')+'</p></div></div></header>'+
  '<div class="community-page-intro panel"><div><p>'+esc(space.description)+'</p><p class="muted">Owned by '+authorLink(space.owner)+
  ' · '+esc(space.membership||communityJoinMode(space))+'</p>'+(space.endsOn?'<p class="muted">This date is a reminder. The group stays open until its owner archives it.</p>':'')+
  '<div class="library-card-tags">'+communityTags(space).map(pill).join('')+'</div></div>'+
  '<div class="actions">'+communityJoinControls(space)+
  (staff&&!space.archived?action('community-invite',iconLabel('plus','Invite people'),'button primary',esc(space.id)):'')+
  (staff?action('community-section-jump',iconLabel('shield-check','Moderation dashboard'),'button','community-management'):'')+'</div></div>'+
  (communityRequest(space)?'<p class="note">Your membership request is pending.</p>':'')+
  '<nav class="community-page-nav" aria-label="Space sections">'+sections.map(([id,label,icon])=>action('community-section-jump',iconLabel(icon,label),'button',id)).join('')+'</nav>'+
  (!member&&typeof spaceRulesCard==='function'?spaceRulesCard(space):'')+
  '<div class="community-page-grid"><div class="community-page-stack">'+
  (member?communitySection('Discussions','message-square',communityDiscussion(space)+groupTranscriptCards(space),'community-discussions'):'')+
  communitySection('Linked projects','book-open',projects.map(([key,p])=>'<article class="community-project-row"><div><h3>'+esc(p.title)+'</h3><small>'+
   esc(p.format)+' · '+esc(p.audience)+'</small></div>'+dynAction('space-project','Open project',key)+'</article>').join('')||
   '<p class="muted">No projects linked yet.</p>','community-projects')+
  (staff?communitySection('Moderation dashboard','shield-check',
   (typeof spaceModerationDashboard==='function'?spaceModerationDashboard(space):'')+communityManage(space),'community-management'):'')+
  '</div>'+(member?'<aside class="community-page-stack" aria-label="Activity and members">'+
   (typeof spaceRulesCard==='function'?spaceRulesCard(space):'')+
   communitySection('Recent activity','sparkles',communityActivityFeed(space),'community-activity')+
   communitySection('Members','users',communityRoster(space),'community-members')+
   (typeof spaceModerationNotices==='function'?spaceModerationNotices(space):'')+'</aside>':'')+'</div></div>';
}
function communityFields(kind,space){
 return input('Name','name',space?.name||'')+
  list('Purpose','purpose',kind==='Group'?groupPurposes:guildPurposes,space?.purpose)+
  area('Description','description',space?.description||'',false)+
  textfield('Genres and interests, separated by commas','tags',space?communityTags(space).join(', '):'')+
  (kind==='Group'?'<label>End-date reminder (optional)<input type="date" name="end" aria-describedby="community-end-help" value="'+esc(space?.endsOn||'')+'"></label><p class="muted" id="community-end-help">The group stays open after this date. The owner can archive it from the group dashboard.</p>':
   list('How members join','join',joinModes,space?communityJoinMode(space):'Request to join')+
   '<label><input class="community-checkbox" type="checkbox" name="listed" '+(space?.listed===false?'':'checked')+'> List this guild in Discover</label>')+
  '<label>Cover image <input type="file" name="cover" accept="image/png,image/jpeg,image/webp,image/gif"></label>'+
  '<label>Avatar image <input type="file" name="avatar" accept="image/png,image/jpeg,image/webp,image/gif"></label>';
}
function openCommunityAfterSave(id){
 setTimeout(()=>communityOpen(id),0);
}
function editCommunity(kind,space){
 if(space&&space.membership!=='Owner')return;
 if(dialog.open)dialog.close();
 modal(space?'Space settings':'New '+kind.toLowerCase(),communityFields(kind,space)+
  (!space?textfield('Invite pen names (optional)','invite'):''),
  space?'Save settings':'Create '+kind.toLowerCase(),async form=>{
   const name=form.get('name').trim();
   if(!name)throw Error('Enter a name for the space.');
   const [cover,avatar]=await Promise.all([optionalPhoto(form.get('cover')),optionalPhoto(form.get('avatar'))]);
   const data={name,purpose:form.get('purpose'),description:form.get('description'),tags:form.get('tags'),
    endsOn:kind==='Group'?form.get('end'):'',joinMode:kind==='Group'?'Invite only':form.get('join'),listed:kind==='Guild'&&form.has('listed')};
   if(cover)data.cover=cover;
   if(avatar)data.avatar=avatar;
   const entry=space||{id:'space-'+crypto.randomUUID(),kind,owner:state.profile.name,members:[],membership:'Owner',createdAt:Date.now()};
   Object.assign(entry,data);
   if(!space){
    entry.pendingInvites=[...new Set(words(form.get('invite')))].filter(n=>n!==state.profile.name).map(name=>({name}));
    state.spaces.push(entry);communityTab='mine';communityQuery='';communityInterest='';communityActivity='';
    if(typeof addSpaceActivity==='function')entry.pendingInvites.forEach(invite=>addSpaceActivity('space-invite',entry,invite.name));
   }
   openCommunityAfterSave(entry.id);
  });
}
function updateCommunityMembership(id){
 const space=spaceById(id),name=state.profile.name;
 if(!space||!communityCanSee(space)||space.archived||space.membership==='Owner')return;
 if(space.membership)space.membership='';
 else if(communityInvitation(space)){
  space.pendingInvites=space.pendingInvites.filter(invite=>invite.name!==name);space.membership='Member';
 }else if(communityRequest(space))space.joinRequests=space.joinRequests.filter(request=>request.name!==name);
 else if(communityJoinMode(space)==='Open')space.membership='Member';
 else if(communityJoinMode(space)==='Request to join'){
  if(dialog.open)dialog.close();
  return modal('Request to join '+space.name,area('Introduce yourself (optional)','note','',false),'Send request',form=>{
   (space.joinRequests??=[]).push({name,note:form.get('note')});
   if(typeof addSpaceActivity==='function'){
    for(const [recipient,role] of communityMembers(space))if(['Owner','Moderator'].includes(role))addSpaceActivity('space-request',space,recipient,name);
   }
   openCommunityAfterSave(id);
  });
 }else return;
 if(id==='wednesday')state.joined=Boolean(space.membership);
 if(dialog.open)dialog.close();
 commit();
 communityOpen(id);
}
function communityInvite(id){
 const space=spaceById(id);
 if(!space||!communityStaff(space)||space.archived)return;
 dialog.close();
 modal('Invite people to '+space.name,textfield('Pen names, separated by commas','names','',true),'Save invitations',form=>{
  const roster=communityMembers(space),invites=space.pendingInvites??=[];
  for(const name of new Set(words(form.get('names')))){
   if(!roster.has(name)&&!invites.some(r=>r.name===name)){
    invites.push({name});
    if(typeof addSpaceActivity==='function')addSpaceActivity('space-invite',space,name);
   }
  }
  openCommunityAfterSave(id);
 });
}
function changeCommunityRequest(value){
 const [id,name,approve]=JSON.parse(decodeURIComponent(value)),space=spaceById(id);
 if(!space||!communityStaff(space)||space.archived||!space.joinRequests?.some(r=>r.name===name))return;
 space.joinRequests=space.joinRequests.filter(r=>r.name!==name);
 if(approve&&!communityMembers(space).has(name)){
  space.members.push({name,role:'Member'});
  space.pendingInvites=(space.pendingInvites||[]).filter(r=>r.name!==name);
 }
 if(typeof addSpaceActivity==='function')addSpaceActivity('space-decision',space,name,approve?'Approved':'Declined');
 commit();communityOpen(id);
}
Object.assign(handlers,{
 'open-space':communityOpen,'new-group':()=>editCommunity('Group'),'new-guild':()=>editCommunity('Guild'),
 'community-section-jump':id=>{
  const section=document.getElementById(id);
  section?.scrollIntoView({block:'start'});
  section?.focus({preventScroll:true});
 },
 'community-edit':id=>{const space=spaceById(id);if(space)editCommunity(space.kind,space);},
 guild:()=>updateCommunityMembership('wednesday'),
 'community-membership':updateCommunityMembership,'space-membership':updateCommunityMembership,
 'community-invite':communityInvite,'community-request-decision':changeCommunityRequest,
 'community-revoke':value=>{
  const [id,name]=JSON.parse(decodeURIComponent(value)),space=spaceById(id);
  if(!space||!communityStaff(space))return;
  space.pendingInvites=(space.pendingInvites||[]).filter(invite=>invite.name!==name);
  commit();communityOpen(id);
 },
 'community-moderator':value=>{
  const [id,name]=JSON.parse(decodeURIComponent(value)),space=spaceById(id);
  if(space?.membership!=='Owner'||name===space.owner)return;
  const member=space.members.find(m=>m.name===name);
  if(!member)return;
  if(member.role==='Moderator'){member.role=member.previousRole||'Member';delete member.previousRole;}
  else{member.previousRole=member.role;member.role='Moderator';}
  commit();communityOpen(id);
 },
 'community-post':id=>{
  const space=spaceById(id);
  if(!space?.membership||space.archived)return;
  dialog.close();
  modal('Post in '+space.name,(typeof spaceRulesCard==='function'?spaceRulesCard(space,true):'')+input('Title','title')+
   list('Post type','type',communityStaff(space)?communityPostTypes:communityPostTypes.slice(0,2))+
   '<p class="muted">Use @Pen Name to mention a member.</p>'+area('Post','body'),'Publish locally',form=>{
   if(!space.membership||space.archived)throw Error('This space is closed to new posts.');
   const type=form.get('type');
   if(!communityPostTypes.includes(type)||type==='Announcement'&&!communityStaff(space))throw Error('Choose an available post type.');
   const post={id:Date.now(),author:state.profile.name,title:form.get('title'),body:form.get('body'),type,replies:[]};
   (state.discussions[id]??=[...communityPosts(space)]).push(post);
   if(typeof addMentionNotices==='function')addMentionNotices(post,post,communityPageHash(id),space);
   openCommunityAfterSave(id);
  });
 },
 'community-reply':ref=>{
  const {space,thread}=communityThreadTarget(ref);
  if(!thread||thread.hidden||thread.root.locked||space.archived)return;
  modal('Reply to '+(thread.post.title||thread.post.author),'<p class="muted">Use @Pen Name to mention a member.</p>'+area('Reply','body'),'Post reply locally',form=>{
   const current=communityThreadTarget(ref).thread, body=form.get('body').trim();
   if(!current||current.hidden||current.root.locked||space.archived)throw Error('This discussion is closed to replies.');
   if(!body)throw Error('Write a reply first.');
   const reply={id:crypto.randomUUID(),author:state.profile.name,body,replies:[]};
   (current.post.replies??=[]).push(reply);
   if(typeof addReplyNotice==='function')addReplyNotice(current.post,current.root,reply,communityPageHash(space.id));
   if(typeof addMentionNotices==='function')addMentionNotices(reply,current.root,communityPageHash(space.id),space);
   communityOpenThreads.add(communityThreadKey(space,current.root));
  });
 },
 'community-vote':ref=>{
  const {space,thread}=communityThreadTarget(ref);
  if(!thread||thread.hidden||space.archived)return;
  const voters=thread.post.upvotes??=[], index=voters.indexOf(state.profile.name);
  if(index<0)voters.push(state.profile.name);
  else voters.splice(index,1);
  refreshCommunityThread('community-vote',ref);
 },
 'community-pin':ref=>{
  const {space,thread}=communityThreadTarget(ref);
  if(!thread||thread.hidden||thread.post!==thread.root||!communityStaff(space)||space.archived)return;
  thread.post.pinned=!thread.post.pinned;
  thread.post.pinnedAt=thread.post.pinned?Date.now():null;
  refreshCommunityThread('community-pin',ref);
 },
 'community-tab':tab=>{
  communityTab=tab;communityActivity='';render();
  $('[data-action="community-tab"][aria-pressed="true"]')?.focus({preventScroll:true});
 },
 'community-reset':()=>{communityQuery='';communityInterest='';communityActivity='';render();$('#community-query')?.focus();},
 room:name=>{
  const space=state.spaces.find(item=>item.name===name);
  if(space){communityOpen(space.id);return;}
  room=name;communityRoom=name;go('guilds');requestAnimationFrame(()=>$('#community-room')?.focus());
 }
});
document.addEventListener('input',event=>{
 if(event.target.id!=='community-query')return;
 communityQuery=event.target.value;$('#community-results').innerHTML=communityResults();
});
document.addEventListener('change',event=>{
 if(event.target.dataset.communitySort){
  communitySorts.set(event.target.dataset.communitySort,event.target.value);
  render();$('[data-community-sort]')?.focus({preventScroll:true});
  return;
 }
 if(event.target.id==='community-interest')communityInterest=event.target.value;
 else if(event.target.id==='community-activity')communityActivity=event.target.value;
 else return;
 $('#community-results').innerHTML=communityResults();
});
document.addEventListener('toggle',event=>{
 const key=event.target.dataset?.communityThread;
 if(!key||!event.target.isConnected)return;
 if(event.target.open)communityOpenThreads.add(key);
 else communityOpenThreads.delete(key);
},true);
views.guilds=()=>location.hash.startsWith('#guilds/')?communityPage():communityHub();
routeLabel.guilds='Guilds & groups';
render();
