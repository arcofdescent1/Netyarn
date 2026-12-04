'use strict';

const homeArtwork=Object.freeze({
 lighthouse:{file:'cover.png',alt:'A lighthouse overlooking a misty coast'},
 treaty:{position:'left',alt:'Thorny roses and a gold ring in a dim palace'},
 satellites:{position:'center',alt:'A silent satellite above the curve of a planet'},
 milo:{position:'right',alt:'A child flying a moon-shaped kite at dusk'}
});
state.savedHomeProjects??=[];
let homeFeed='all';

function homeProjectArtwork(project,featured){
 const art=Object.hasOwn(homeArtwork,project.id)&&homeArtwork[project.id];
 if(art?.position)return '<span class="home-art-sprite-frame"><span class="home-art-sprite '+art.position+'" role="img" aria-label="'+art.alt+'"></span></span>';
 return art?'<img src="'+art.file+'" alt="'+art.alt+'"'+(featured?' fetchpriority="high"':' loading="lazy"')+'>':
  '<div class="home-art-placeholder" aria-hidden="true">'+lucideIcon(project.format==='Picture book'?'book-open':'git-fork')+'</div>';
}
function homeProjectCard(project,featured=false){
 const saved=state.savedHomeProjects.includes(project.id);
 const art=homeProjectArtwork(project,featured);
 const label=saved?'Remove saved project':'Save project';
 const author=projectSnapshot(project.id)?.pages[0]?.a||demoSeedAuthors[project.id];
 return '<article class="home-project-card'+(featured?' home-feature':'')+'">'+
  '<button type="button" class="home-project-art" data-action="open-project" data-id="'+esc(project.id)+'" aria-label="Open '+esc(project.name)+'">'+art+'</button>'+
  '<div class="home-project-copy"><p class="home-project-meta">'+lucideIcon(project.format==='Picture book'?'book-open':'git-fork')+
  '<span>'+esc(project.genre)+' · '+esc(project.source==='Fanfiction'?'Fanfiction':project.format)+'</span></p>'+
  '<h'+(featured?'2':'3')+'>'+dynAction('open-project',project.name,project.id,'home-title-button')+'</h'+(featured?'2':'3')+'>'+
  '<p>'+esc(project.pitch)+'</p>'+(author?'<span class="home-author">By '+authorLink(author)+'</span>':'')+
  '<div class="home-card-actions">'+action('open-project',iconLabel('book-open',featured?'Explore the story':'Open project'),featured?'button primary':'button',esc(project.id))+
  '<button type="button" class="button home-save-project" data-action="home-save-project" data-id="'+esc(project.id)+'" aria-pressed="'+saved+'" title="'+label+'" aria-label="'+label+': '+esc(project.name)+'">'+lucideIcon('bookmark')+'</button></div></div></article>';
}
function homeSectionTitle(icon,title){return '<h2>'+iconLabel(icon,title)+'</h2>';}
function homeDesk(){
 const saved=state.saved.slice(0,4), communities=state.follows.slice(0,5);
 const reading=Object.entries(state.readerPositions).filter(([key,r])=>{
  const project=projectSnapshot(key);
  return project&&visibleIn(project,project.pages.find(page=>page.id===r.id));
 }).slice(0,2);
 const branches=Object.entries(state.branchFollows).filter(([,r])=>{
  const project=projectSnapshot(r.key);
  return project&&visibleIn(project,project.pages.find(page=>page.id===r.id));
 }).slice(0,3);
 const waiting=state.pages.filter(p=>p.tag==='In review'&&!p.hidden).length;
 const recent=Object.keys(state.projects).filter(k=>k.startsWith('project-')&&k!==state.projectKey).slice(-4).reverse();
 return '<section class="home-side-card home-desk" id="home-desk" tabindex="-1">'+homeSectionTitle('pencil','Your writing desk')+
  '<p><strong>'+esc(state.title)+'</strong></p>'+link('tree','Continue in Workshop','button primary')+
  '<div class="home-desk-tools">'+action('new-project','New project')+action('import-manuscript',iconLabel('book-open','Import manuscript'))+
  (waiting?link('review',waiting+' awaiting review'):'')+'</div>'+
  (recent.length?'<details><summary>Your projects</summary><div class="home-inline-actions">'+recent.map(key=>dynAction('open-project',state.projects[key].title,key)).join('')+'</div></details>':'')+
  '</section><section class="home-side-card">'+homeSectionTitle('bookmark','Your reading shelf')+
  (reading.length?'<div class="home-inline-actions">'+reading.map(([key,r])=>action('resume-branch',iconLabel('book-open',esc(r.title)),'button',esc(key+':'+r.id))).join('')+'</div>':'')+
  (saved.length?'<div class="home-inline-actions">'+saved.map(x=>dynAction('saved-page',x.title,x.key+':'+x.id)).join('')+'</div>':'')+
  (branches.length?'<div class="home-inline-actions">'+branches.map(([key,r])=>{
   const project=projectSnapshot(r.key);
   const unread=descendantPages(r.id,project.pages).filter(p=>visibleIn(project,p)&&!r.seen.includes(p.id)).length;
   return action('resume-branch',iconLabel('git-branch',esc(r.title)+(unread?' · '+unread+' new':'')),'button',esc(key));
  }).join('')+'</div>':'')+
  (!reading.length&&!saved.length&&!branches.length?'<p class="muted">Save a story or follow a branch to find it again.</p>':'')+
  (state.savedHomeProjects.length?action('home-feed',iconLabel('bookmark','Saved projects'),'button','saved'):'')+'</section>'+
  '<section class="home-side-card">'+homeSectionTitle('users','Your communities')+
  (communities.length?'<div class="home-inline-actions">'+communities.map(x=>dynAction('room',x,x)).join('')+'</div>':'')+
  (state.followedAuthors.length?'<p class="home-authors">'+state.followedAuthors.slice(0,5).map(authorLink).join(' · ')+'</p>':'')+
  link('guilds','Browse groups & guilds')+'</section>';
}
function homeCommunity(){
 const requests=feedbackRequests().filter(r=>critiqueCount(r)<r.goal);
 const posts=state.topics.filter(post=>!post.hidden).sort((a,b)=>forumScore(b)-forumScore(a)).slice(0,2);
 return '<section class="home-side-card">'+homeSectionTitle('clipboard-list','Needs feedback')+
  requests.slice(0,2).map(r=>'<article class="home-mini-row"><small>'+esc(r.focus)+'</small><p>'+esc(r.question)+'</p>'+
  dynAction('open-feedback-page','Review this page',r.key+':'+r.id,'button')+'</article>').join('')+
  action('feedback-queue',iconLabel('clipboard-list','Browse requests'))+'</section>'+
  '<section class="home-side-card">'+homeSectionTitle('message-square','Forum conversations')+
  posts.map(post=>'<article class="home-mini-row"><small>'+esc(post.tag)+'</small>'+
  '<button type="button" class="home-title-button" data-action="home-forum" data-id="'+esc(post.id)+'">'+esc(post.title)+'</button>'+
  '<span class="home-reply-count">'+replyCount(post)+' '+(replyCount(post)===1?'reply':'replies')+'</span></article>').join('')+
  link('forum','Open forum')+'</section>';
}
function homeFeedView(){
 const projects=directoryEntries(),feature=projects.find(p=>p.id==='lighthouse')||projects[0];
 const requested=new Set(feedbackRequests().filter(r=>critiqueCount(r)<r.goal).map(r=>r.key));
 const rows=homeFeed==='saved'?projects.filter(p=>state.savedHomeProjects.includes(p.id)):
  homeFeed==='following'?projects.filter(p=>state.followedProjects?.includes(p.id)||state.followedAuthors.includes(directoryAuthor(p.id))):
  homeFeed==='feedback'?projects.filter(p=>requested.has(p.id)):projects.filter(p=>p!==feature);
 const filters=[['all','All projects','compass'],['following','Following','users'],['feedback','Needs feedback','clipboard-list'],['saved','Saved','bookmark']];
 return '<div class="home-hub"><header class="home-hub-heading"><h1>Story workshop</h1><div class="home-heading-actions">'+
  '<button type="button" class="button home-desk-jump" data-action="home-desk">'+iconLabel('pencil','Your desk')+'</button>'+
  link('explore','Explore projects')+'</div></header>'+
  '<div class="home-grid"><div class="home-feed">'+(homeFeed==='all'&&feature?homeProjectCard(feature,true):'')+
  '<section aria-labelledby="home-feed-title"><div class="home-feed-heading"><h2 id="home-feed-title">Project feed</h2>'+
  '<div class="home-feed-filters" role="group" aria-label="Filter projects">'+filters.map(([key,label,icon])=>
   '<button type="button" class="button" data-action="home-feed" data-id="'+key+'" aria-pressed="'+(homeFeed===key)+'">'+iconLabel(icon,label)+'</button>').join('')+'</div></div>'+
  '<div class="home-feed-list">'+(rows.length?rows.map(p=>homeProjectCard(p)).join(''):
   '<p class="home-empty">'+(homeFeed==='saved'?'Bookmark a project to add it here.':homeFeed==='following'?'Follow a project or writer from Explore to see their work here.':'No projects match this filter yet.')+'</p>')+
  '</div></section></div><aside class="home-sidebar" aria-label="Your workshop shortcuts">'+homeDesk()+homeCommunity()+'</aside></div></div>';
}
Object.assign(handlers,{
 'home-desk':()=>{$('#home-desk').scrollIntoView({block:'start'});$('#home-desk').focus({preventScroll:true});},
 'home-feed':key=>{
  homeFeed=key;render();
  const filter=$('.home-feed-filters [data-id="'+key+'"]');
  filter?.focus({preventScroll:true});
  if(filter){
   const bounds=filter.getBoundingClientRect();
   if(bounds.top<document.querySelector('.top').getBoundingClientRect().bottom||bounds.bottom>innerHeight)filter.scrollIntoView({block:'center'});
  }
 },
 'home-save-project':id=>{
  const index=state.savedHomeProjects.indexOf(id), top=window.scrollY;
  if(index===-1)state.savedHomeProjects.push(id);
  else state.savedHomeProjects.splice(index,1);
  save();render();window.scrollTo(0,top);
  const next=[...document.querySelectorAll('.home-save-project')].find(button=>button.dataset.id===id);
  (next||$('.home-feed-filters [aria-pressed="true"]'))?.focus({preventScroll:true});
 },
 'home-forum':id=>{currentThread=id;go('forum');}
});
views.home=homeFeedView;
render();
