'use strict';

const forumFlairs=['Discussion','Critique request','Question','Recommendation','Announcement'];
const forumBoardArt={'Fantasy':'lighthouse','Romantasy':'treaty','Science Fiction':'satellites','Picture Books':'milo'};
const forumBoardStewards={'Fantasy':'Ada Rowan','Mystery':'Ada Rowan','Romantasy':'June Bell','Science Fiction':'Eli Chen','Fanfiction':'Sam Vale','Picture Books':'Mina Park','Plot & continuity':'Mina Park'};
const forumBoardIcons={'Fantasy':'sparkles','Romantasy':'star','Science Fiction':'compass','Fanfiction':'git-fork','Picture Books':'book-open','Mystery':'search','Plot & continuity':'clipboard-list'};
state.savedForumPosts??=[];
if(!state.forumSpotlightInitialized){
 const seedPost=state.topics.find(post=>post.id==='continuity');
 if(seedPost)seedPost.highlighted=true;
 state.forumSpotlightInitialized=true;save();
}
let forumSearch='',forumFeedScope='all',forumFlair='',forumFeedPage=0,lastForumBoard;
function forumRoute(){
 const [,kind,value='',section,anchor='']=location.hash.split('/');
 try{return {kind,id:decodeURIComponent(value),reply:section==='reply'?decodeURIComponent(anchor):''};}
 catch{return {kind,id:'',reply:''};}
}
function forumBoardHref(board){return '#forum/board/'+encodeURIComponent(board);}
function forumThreadHref(id){return '#forum/thread/'+encodeURIComponent(id);}
function forumBoardDetails(board){return rooms.find(([name])=>name===board);}
function forumIsModerator(board){return Object.hasOwn(forumBoardStewards,board)&&forumBoardStewards[board]===state.profile.name;}
function forumPublicTarget(id){
 const pending=state.topics.filter(post=>!post.hidden).map(post=>({post,root:post}));
 while(pending.length){
  const item=pending.pop();
  if(String(item.post.id)===String(id))return item;
  for(const post of item.post.replies||[])if(!post.hidden)pending.push({post,root:item.root});
 }
 return null;
}
function forumTextMatches(post){
 const search=[post.title,post.author,post.body,post.tag,post.flair].join(' ').toLowerCase();
 return forumSearch.toLowerCase().trim().split(/\s+/).every(word=>search.includes(word));
}
function forumOverviewPosts(board){
 const entries=state.topics.filter(post=>!post.hidden&&(!board||post.tag===board)&&
  (forumFeedScope!=='followed'||state.follows.includes(post.tag))&&
  (forumFeedScope!=='saved'||state.savedForumPosts.includes(post.id))&&
  (forumSort!=='Unanswered'||replyCount(post)===0)&&
  (!forumFlair||(post.flair||'Discussion')===forumFlair)&&forumTextMatches(post));
 return entries.reverse().sort((a,b)=>
  (board?Number(!!b.pinned)-Number(!!a.pinned):0)||
  (forumSort==='Top'?forumScore(b)-forumScore(a):0));
}
function forumPreviewCard(post){
 const saved=state.savedForumPosts.includes(post.id),count=replyCount(post),href=forumThreadHref(post.id);
 const text=post.body.length>280?post.body.slice(0,277)+'…':post.body;
 return '<article class="forum-feed-card">'+forumVotes(post)+'<div class="forum-feed-copy">'+
  '<div class="forum-feed-meta"><a href="'+forumBoardHref(post.tag)+'" class="forum-board-label">'+
   iconLabel(forumBoardIcons[post.tag]||'message-square',esc(post.tag))+'</a><span>By '+authorLink(post.author)+'</span></div>'+
  '<div class="forum-flairs">'+pill(post.flair||'Discussion')+(post.pinned?iconLabel('pin','Pinned'):'')+
  (post.locked?iconLabel('bookmark','Locked'):'')+'</div>'+
  '<h3><a href="'+href+'">'+esc(post.title)+'</a></h3><p>'+esc(text)+'</p>'+
  '<div class="forum-card-controls"><a class="button" href="'+href+'">'+iconLabel('message-square',count+' '+(count===1?'reply':'replies'))+'</a>'+
  action('forum-save',iconLabel(saved?'check':'bookmark',saved?'Saved':'Save'),'button',esc(post.id))+
  action('forum-report','Report','button',esc(post.id))+'</div></div></article>';
}
function forumResultList(board){
 if(lastForumBoard!==board){forumFeedPage=0;lastForumBoard=board;}
 const posts=forumOverviewPosts(board);
 forumFeedPage=Math.min(forumFeedPage,Math.max(0,Math.ceil(posts.length/discoveryPageSize)-1));
 const start=forumFeedPage*discoveryPageSize;
 return '<div class="forum-result-count" role="status" tabindex="-1">'+posts.length+' '+(posts.length===1?'discussion':'discussions')+'</div>'+
  (posts.length?posts.slice(start,start+discoveryPageSize).map(forumPreviewCard).join('')+discoveryPager('forum-page',forumFeedPage,posts.length,'Discussion'):'<div class="library-empty"><p>No discussions match this view.</p>'+action('forum-reset','Reset filters')+'</div>');
}
function forumSpaceLinks(){
 const spaces=state.spaces.filter(space=>space.membership);
 return '<section class="home-side-card forum-side-section"><h2>'+iconLabel('users','Your guilds &amp; groups')+'</h2>'+
  (spaces.map(space=>'<a class="forum-space-link" href="'+communityPageHash(space.id)+'">'+communityAvatar(space)+
   '<span><strong>'+esc(space.name)+'</strong><small>'+esc(space.kind)+' · '+esc(space.membership)+'</small></span>'+lucideIcon('chevron-right')+'</a>').join('')||
   '<p class="muted">Join a guild or group to see it here.</p>')+link('guilds','Browse guilds & groups')+'</section>';
}
function forumBoardsSidebar(){
 return '<section class="home-side-card forum-side-section"><h2>'+iconLabel('compass','Interest boards')+'</h2>'+
  '<div class="forum-board-list">'+rooms.map(([name])=>'<a href="'+forumBoardHref(name)+'">'+
   iconLabel(forumBoardIcons[name]||'message-square',esc(name))+(state.follows.includes(name)?lucideIcon('check'):'')+'</a>').join('')+'</div></section>';
}
function forumSpotlight(){
 const posts=state.topics.filter(post=>post.highlighted&&!post.hidden).sort((a,b)=>forumScore(b)-forumScore(a)).slice(0,3);
 return posts.length?'<section class="forum-highlight"><h2>'+iconLabel('shield-check','Moderator highlights')+'</h2><div>'+
  posts.map(post=>'<a href="'+forumThreadHref(post.id)+'"><small>'+esc(post.tag)+'</small><strong>'+esc(post.title)+'</strong></a>').join('')+
  '</div></section>':'';
}
function forumHeader(board){
 const details=board&&forumBoardDetails(board);
 const art=board&&Object.hasOwn(forumBoardArt,board)?forumBoardArt[board]:'lighthouse';
 const following=state.follows.includes(board);
 return (board?'<div class="community-page-back"><a href="#forum" class="button">'+iconLabel('chevron-left','All forums')+'</a></div>':'')+
  '<header class="community-page-banner forum-banner"><div class="home-project-art community-page-art" aria-hidden="true">'+homeProjectArtwork({id:art},true)+'</div>'+
  '<div class="community-page-identity"><div><div class="community-page-kicker">'+iconLabel(board?'compass':'message-square',board?'Interest board':'Public discussions')+'</div>'+
  '<h1>'+esc(board||'Forum')+'</h1><p>'+esc(details?.[1]||'Talk craft, trade critiques, and find your next conversation.')+'</p></div>'+
  '<div class="forum-banner-actions">'+(board?action('forum-board-follow',iconLabel(following?'check':'plus',following?'Following board':'Follow board'),'button',esc(board)):'')+
  action('forum-create',iconLabel('plus','New discussion'),'button primary',esc(board||''))+'</div></div></header>';
}
function forumFeed(board){
 return '<div class="forum-hub">'+forumHeader(board)+'<div class="forum-hub-grid"><section class="forum-main" aria-label="Discussion feed">'+
  (!board?forumSpotlight():'')+'<section class="forum-feeds-controls panel"><div class="forum-feed-options"><div class="home-feed-filters" role="group" aria-label="Forum feed">'+
  [['all','All discussions','message-square'],['followed','Following','users'],['saved','Saved','bookmark']].map(([key,label,icon])=>
  '<button type="button" class="button" data-action="forum-scope" data-id="'+key+'" aria-pressed="'+(forumFeedScope===key)+'">'+iconLabel(icon,label)+'</button>').join('')+'</div>'+
  '<label>Sort<select id="forum-feed-sort">'+options(['Top','New','Unanswered'],forumSort)+'</select></label></div>'+
  '<div class="forum-feed-options"><label class="forum-search"><span class="forum-search-icon">'+lucideIcon('search')+'</span><input id="forum-feed-query" type="search" aria-label="Search discussions" placeholder="Search discussions" value="'+esc(forumSearch)+'"></label>'+
  '<label>Post type<select id="forum-feed-flair"><option value="">Any</option>'+options(forumFlairs,forumFlair)+'</select></label></div></section>'+
  '<section id="forum-feed-results" aria-label="Forum results">'+forumResultList(board)+'</section></section><aside class="forum-side" aria-label="Forum communities">'+
  forumBoardsSidebar()+forumSpaceLinks()+
  '<section class="home-side-card forum-side-section"><h2>'+iconLabel('shield-check','Forum moderation')+'</h2><p class="muted">Keep critique specific and constructive. Report content for moderator review.</p>'+
  (Object.values(forumBoardStewards).includes(state.profile.name)?link('moderation','Open report queue'):'')+'</section>'+
  (typeof forumRules==='function'?forumRules(board):'')+(typeof myForumDecisions==='function'?myForumDecisions():'')+'</aside></div></div>';
}
function forumThreadPage(thread){
 const count=replyCount(thread);
 return '<div class="forum-hub"><div class="community-page-back"><a class="button" href="#forum">'+iconLabel('chevron-left','All forums')+'</a> <a class="button" href="'+forumBoardHref(thread.tag)+'">'+
  iconLabel('compass',esc(thread.tag))+'</a></div><div class="forum-hub-grid"><section class="panel forum-thread-page">'+
  '<div class="forum-flairs">'+pill(thread.flair||'Discussion')+(thread.pinned?iconLabel('pin','Pinned'):'')+(thread.highlighted?iconLabel('shield-check','Moderator highlight'):'')+'</div>'+
  (typeof forumModerationNotice==='function'?forumModerationNotice(thread):'')+
  '<h1>'+esc(thread.title)+'</h1><p class="muted">By '+authorLink(thread.author)+'</p><div class="forum-thread-body" id="discussion-reply-'+esc(thread.id)+'" tabindex="-1">'+forumVotes(thread)+'<div><p class="prose">'+esc(thread.body)+'</p>'+
  '<div class="actions">'+(!thread.locked?dynAction('forum-reply','Reply',thread.id,'button primary'):pill('Replies locked'))+
  action('forum-save',iconLabel(state.savedForumPosts.includes(thread.id)?'check':'bookmark',state.savedForumPosts.includes(thread.id)?'Saved':'Save'),'button',esc(thread.id))+
  dynAction('forum-report','Report discussion',thread.id)+'</div></div></div>'+
  (forumIsModerator(thread.tag)?'<details class="forum-thread-moderation"><summary>'+iconLabel('shield-check','Moderator tools')+'</summary><div class="actions">'+
   action('forum-moderation-toggle',iconLabel('pin',thread.pinned?'Unpin from board':'Pin to board'),'button',esc('pinned:'+thread.id))+
   action('forum-moderation-toggle',iconLabel('shield-check',thread.highlighted?'Remove highlight':'Highlight on Forum'),'button',esc('highlighted:'+thread.id))+
   action('forum-moderation-toggle',iconLabel('message-square',thread.locked?'Unlock replies':'Lock replies'),'button',esc('locked:'+thread.id))+'</div></details>':'')+
  '<h2>'+count+' '+(count===1?'reply':'replies')+'</h2>'+forumThreadReplies(thread,thread.locked)+
  (!count?'<p class="muted">No replies yet.</p>':'')+'</section><aside class="forum-side">'+forumBoardsSidebar()+forumSpaceLinks()+'</aside></div></div>';
}
function forumThreadReplies(post,locked,depth=0){
 return (post.replies||[]).map(reply=>reply.hidden?
  (typeof forumModerationNotice==='function'?forumModerationNotice(reply):''):
  '<article class="forum-reply forum-thread-reply" id="discussion-reply-'+esc(reply.id)+'" tabindex="-1">'+forumVotes(reply)+'<div><small>'+authorLink(reply.author)+'</small><p>'+esc(reply.body)+'</p>'+
  (typeof forumModerationNotice==='function'?forumModerationNotice(reply):'')+
  '<div class="actions">'+(!locked?dynAction('forum-reply','Reply',reply.id):'')+dynAction('forum-report','Report reply',reply.id)+'</div>'+
  (depth<3?forumThreadReplies(reply,locked,depth+1):'')+'</div></article>'+
  (depth>=3?forumThreadReplies(reply,locked,depth+1):'')).join('');
}
function forumHubView(){
 const {kind,id}=forumRoute();
 if(kind==='thread'){
  const thread=state.topics.find(post=>String(post.id)===id);
  if(thread?.hidden&&typeof forumModerationNotice==='function'){
   const notice=forumModerationNotice(thread);
   if(notice)return '<div class="forum-hub"><a href="#forum" class="button">All forums</a>'+notice+'</div>';
  }
  return thread&&!thread.hidden?forumThreadPage(thread):'<section class="forum-hub library-empty"><p>Discussion unavailable.</p><a class="button" href="#forum">All forums</a></section>';
 }
 return forumFeed(kind==='board'&&forumBoardDetails(id)?id:'');
}
function forumRefreshResults(){
 const {kind,id}=forumRoute();
 const results=$('#forum-feed-results');
 if(results)results.innerHTML=forumResultList(kind==='board'&&forumBoardDetails(id)?id:'');
}
function forumRefreshAction(actionName,id){
 const top=window.scrollY;
 const toolsOpen=$('.forum-thread-moderation')?.open;
 commit();
 if(toolsOpen&&$('.forum-thread-moderation'))$('.forum-thread-moderation').open=true;
 window.scrollTo(0,top);
 const next=[...document.querySelectorAll('[data-action="'+actionName+'"]')].find(button=>button.dataset.id===id);
 next?.focus({preventScroll:true});
}
function forumOpenThread(id){
 if(state.topics.some(post=>String(post.id)===String(id)&&!post.hidden))location.hash=forumThreadHref(id);
}
function createForumDiscussion(board=''){
 if(!forumBoardDetails(board))board=rooms[0][0];
 modal('New public discussion',input('Title','title')+list('Interest board','board',rooms.map(([name])=>name),board)+
  '<div id="forum-compose-rules"></div>'+
  list('Post type','flair',forumFlairs)+'<p class="muted">Use @Pen Name to mention a writer.</p>'+area('Post','body'),'Publish locally',form=>{
   const title=form.get('title').trim(),body=form.get('body').trim(),tag=form.get('board'),flair=form.get('flair');
   if(!title||!body||!forumBoardDetails(tag)||!forumFlairs.includes(flair))throw Error('Enter a title, an interest board, and a post.');
   if(flair==='Announcement'&&!forumIsModerator(tag))throw Error('Announcements are reserved for moderators of that board.');
   const id='post-'+crypto.randomUUID();
   const post={id,tag,flair,title,body,author:state.profile.name,score:0,replies:[]};
   state.topics.push(post);
   if(typeof addMentionNotices==='function')addMentionNotices(post,post,forumThreadHref(id));
   forumOpenThread(id);
  });
 const select=$('#fields select[name="board"]'), flair=$('#fields select[name="flair"]');
 const announcement=[...flair.options].find(option=>option.value==='Announcement');
 const updateAnnouncement=()=>{
  announcement.disabled=!forumIsModerator(select.value);
  if(flair.value==='Announcement'&&!forumIsModerator(select.value))flair.value='Discussion';
  if(typeof forumRules==='function')$('#forum-compose-rules').innerHTML=forumRules(select.value,true);
 };
 select.addEventListener('change',updateAnnouncement);updateAnnouncement();
}
Object.assign(handlers,{
 topic:()=>createForumDiscussion(forumRoute().kind==='board'?forumRoute().id:''),
 'forum-create':createForumDiscussion,'forum-open':forumOpenThread,'home-forum':forumOpenThread,
 'forum-back':()=>go('forum'),
 'forum-page':value=>{forumFeedPage=Number(value);forumRefreshResults();$('.forum-result-count')?.focus();},
 'forum-scope':key=>{forumFeedPage=0;forumFeedScope=key;render();$('.forum-feed-options [aria-pressed="true"]')?.focus({preventScroll:true});},
 'forum-reset':()=>{forumFeedPage=0;forumSearch='';forumFlair='';forumFeedScope='all';forumSort='Top';render();$('#forum-feed-query')?.focus();},
 'forum-board-follow':board=>{
  if(!forumBoardDetails(board))return;
  state.follows=state.follows.includes(board)?state.follows.filter(value=>value!==board):[...state.follows,board];
  forumRefreshAction('forum-board-follow',board);
 },
 'forum-save':id=>{
  if(!state.topics.some(post=>post.id===id&&!post.hidden))return;
  state.savedForumPosts=state.savedForumPosts.includes(id)?state.savedForumPosts.filter(value=>value!==id):[...state.savedForumPosts,id];
  forumRefreshAction('forum-save',id);
 },
 'forum-vote':value=>{
  const [id,raw]=value.split(':'), vote=Number(raw);
  if(!forumPublicTarget(id)||![1,-1].includes(vote))return;
  state.forumVotes[id]=state.forumVotes[id]===vote?0:vote;
  forumRefreshAction('forum-vote',value);
 },
 'forum-reply':id=>{
  const target=forumPublicTarget(id);
  if(!target||target.root.locked)return;
  modal('Reply to '+(target.post.title||target.post.author),'<p class="muted">Use @Pen Name to mention a writer.</p>'+area('Reply','body'),'Post reply locally',form=>{
   const active=forumPublicTarget(id), body=form.get('body').trim();
   if(!active||active.root.locked)throw Error('This discussion is closed to new replies.');
   if(!body)throw Error('Write a reply first.');
   const reply={id:'reply-'+crypto.randomUUID(),author:state.profile.name,body,score:0,replies:[]};
   (active.post.replies??=[]).push(reply);
   if(typeof addReplyNotice==='function')addReplyNotice(active.post,active.root,reply,forumThreadHref(active.root.id));
   if(typeof addMentionNotices==='function')addMentionNotices(reply,active.root,forumThreadHref(active.root.id));
  });
 },
 'forum-moderation-toggle':value=>{
  const [field,id]=value.split(':'),post=state.topics.find(thread=>thread.id===id&&!thread.hidden);
  if(!post||!forumIsModerator(post.tag)||!['pinned','highlighted','locked'].includes(field))return;
  post[field]=!post[field];
  forumRefreshAction('forum-moderation-toggle',value);
 }
});
document.addEventListener('input',event=>{
 if(event.target.id!=='forum-feed-query')return;
 forumFeedPage=0;forumSearch=event.target.value;forumRefreshResults();
});
document.addEventListener('change',event=>{
 if(event.target.id==='forum-feed-sort')forumSort=event.target.value;
 else if(event.target.id==='forum-feed-flair')forumFlair=event.target.value;
 else return;
 forumFeedPage=0;
 forumRefreshResults();
});
views.forum=forumHubView;
render();
