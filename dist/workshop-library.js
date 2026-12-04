'use strict';

const workshopFilters=[
 ['all','All projects','list'],['mine','My projects','pencil'],
 ['collaborating','Collaborating','users'],['reviewing','Reviewing','clipboard-list']
];
let workshopFilter='all';
function workshopLibraryEntries(){
 const name=state.profile.name;
 const samples=sampleProjects.filter(project=>demoSeedAuthors[project.id]===name);
 const keys=new Set([state.projectKey,...Object.keys(state.projects),...samples.map(project=>project.id)]);
 return [...keys].flatMap(key=>{
  const sample=samples.find(project=>project.id===key);
  const project=projectSnapshot(key)||(sample&&freshProject(sample,{author:name}));
  const seed=project?.pages.find(page=>!page.p);
  if(!seed)return [];
  const mine=seed.a===name;
  const audience=({Private:'Personal','Invite-only':'Group'})[project.audience]||project.audience||'Personal';
  const space=spaceById(project.accessSpaceId)||state.spaces.find(s=>s.kind==='Guild'&&s.name===project.guildName);
  const membership=space?.membership;
  const invited=words(project.invites).includes(name);
  if(!mine&&audience!=='Public'&&(audience==='Personal'||!(membership||invited)))return [];
  const wrote=project.pages.some(page=>page.p&&page.a===name&&!page.hidden);
  const collaborating=!mine&&(wrote||invited||['Owner','Member','Writer','Contributor'].includes(membership));
  const reviewing=['Reviewer','Editor'].includes(membership)||Object.values(project.comments||{}).some(comments=>
   comments.some(comment=>typeof comment==='string'?comment.startsWith(name+':')||comment.startsWith(name+' · '):comment.author===name)
  )||Object.values(state.suggestions?.[key]||{}).some(suggestions=>suggestions.some(s=>s.author===name));
  const position=mapState(key);
  return [{id:key,name:project.title,pitch:project.summary,genre:project.genre,format:project.format,project,seed,
   mine,collaborating,reviewing,audience,position,space,
   pending:project.pages.filter(page=>page.tag==='In review'&&!page.hidden).length}];
 });
}
function libraryCover(entry,featured=false){
 const fallback=()=>'<span class="library-cover-placeholder">'+lucideIcon(entry.format==='Picture book'?'book-open':'git-fork')+'</span>';
 if(entry.seed.image&&!entry.seed.imageHidden)return '<img src="'+esc(entry.seed.image)+'" alt="'+esc(entry.seed.alt||'')+'" loading="lazy">';
 if(entry.id==='lighthouse'&&entry.project.coverHidden)return fallback();
 return Object.hasOwn(homeArtwork,entry.id)?homeProjectArtwork(entry,featured):fallback();
}
function libraryCard(entry){
 const tags=[entry.mine?'Owner':'',entry.collaborating?'Collaborator':'',entry.reviewing?'Reviewer':''].filter(Boolean);
 const opening=iconLabel('book-open','Open project');
 const accessIcon=entry.audience==='Public'?'compass':entry.audience==='Personal'?'bookmark':'users';
 return '<article class="library-card">'+
  '<button type="button" class="home-project-art library-cover" data-action="library-open" data-id="'+esc(entry.id)+'" aria-label="Open '+esc(entry.name)+'">'+libraryCover(entry)+'</button>'+
  '<div class="library-card-body"><p class="library-meta">'+esc(entry.genre)+' · '+esc(entry.format)+'</p>'+
  '<h3>'+dynAction('library-open',entry.name,entry.id,'home-title-button')+'</h3>'+
  '<p class="library-byline">By '+authorLink(entry.seed.a)+'</p>'+
  (entry.pitch?'<p class="library-pitch">'+esc(entry.pitch)+'</p>':'')+
  '<div class="library-card-tags"><span>'+iconLabel(accessIcon,esc(entry.audience))+'</span>'+
  tags.map(role=>pill(role)).join('')+'</div>'+
  '<div class="library-card-actions">'+action('library-open',opening,'button',esc(entry.id))+
  (entry.pending?'<small>'+iconLabel('clipboard-list',entry.pending+' in review')+'</small>':'')+'</div></div></article>';
}
function resumeLibraryCard(entry){
 if(!entry)return '';
 const selected=entry.project.pages.find(page=>page.id===entry.position.selected);
 const page=visibleIn(entry.project,selected)?selected:null;
 return '<section class="library-resume" aria-labelledby="library-resume-title">'+
  '<div class="home-project-art library-resume-art" aria-hidden="true">'+libraryCover(entry,true)+'</div>'+
  '<div class="library-resume-copy"><span class="library-resume-label">'+iconLabel('git-fork','Pick up where you left off')+'</span>'+
  '<h2 id="library-resume-title">'+esc(entry.name)+'</h2>'+
  (page?'<p>'+iconLabel('book-open',esc(page.t))+'</p>':entry.pitch?'<p>'+esc(entry.pitch)+'</p>':'')+
  action('library-open',iconLabel('git-fork','Resume story map'),'button primary',esc(entry.id))+
  (entry.position.fullscreen?'<small>'+iconLabel('maximize','Opens full screen')+'</small>':'')+'</div></section>';
}
function workshopLibrary(){
 const entries=workshopLibraryEntries();
 let last;
 try{last=localStorage.getItem('netyarn-last-story-map');}catch{}
 const resume=entries.find(entry=>entry.id===last&&entry.position.selected)||
  entries.find(entry=>entry.id===state.projectKey&&entry.position.selected);
 const filtered=workshopFilter==='all'?entries:entries.filter(entry=>entry[workshopFilter]);
 return '<div class="workshop-library"><header class="library-header"><div><h1>Local Workshop</h1><p class="muted">Write, read, and export projects saved in this browser.</p></div>'+
  '<div class="actions">'+action('import-manuscript',iconLabel('upload','Import manuscript'))+
  action('new-project','New project','button primary')+'</div></header>'+
  resumeLibraryCard(resume)+
  '<section aria-labelledby="library-projects-title"><div class="library-filterbar"><h2 id="library-projects-title">Project library</h2>'+
  '<div class="home-feed-filters" role="group" aria-label="Filter by project role">'+workshopFilters.map(([id,label,icon])=>
   '<button type="button" class="button" data-action="library-filter" data-id="'+id+'" aria-pressed="'+(workshopFilter===id)+'">'+iconLabel(icon,label)+'</button>').join('')+'</div></div>'+
  (filtered.length?'<div class="library-grid">'+filtered.map(libraryCard).join('')+'</div>':
   '<div class="library-empty"><p>'+({mine:'Projects you own will appear here.',collaborating:'Projects you write on with others will appear here.',reviewing:'Projects you review will appear here.'}[workshopFilter]||'Start a project or bring in a manuscript to build your library.')+'</p>'+
   (workshopFilter==='all'||workshopFilter==='mine'?action('new-project','New project','button primary'):link('explore','Explore projects'))+'</div>')+
  '</section></div>';
}
Object.assign(handlers,{
 'library-filter':id=>{
  workshopFilter=id;
  render();
  $('.library-filterbar [aria-pressed="true"]')?.focus({preventScroll:true});
 },
 'library-open':id=>{
  if(!workshopLibraryEntries().some(entry=>entry.id===id))return;
  treeDisplay='map';
  handlers['open-project'](id);
 }
});
views.workshop=workshopLibrary;
render();
