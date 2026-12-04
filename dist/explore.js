'use strict';

state.followedProjects??=[];
let exploreMode='projects', exploreFollowing=false, exploreMore=false, explorePage=0;
const exploreChoices=[
 ['Fantasy','genre','Fantasy','sparkles'],['Romantasy','genre','Romantasy','sparkles'],
 ['Science fiction','genre','Science Fiction','compass'],['Mystery','genre','Mystery','search'],
 ['Fanfiction','source','Fanfiction','git-fork'],['Picture books','format','Picture book','book-open']
];
const exploreFields=[
 ['Genre','genre','genre'],['Fandom','fandom','fandom'],['Trope or tag','tag','tags'],
 ['Reading age','age','age'],['Format','format','format'],['Source','source','source'],
 ['Exclude content note','warning','warnings']
];
function matchesExplore(parts){
 const haystack=parts.flat().filter(Boolean).join(' ').toLowerCase();
 return searchTerm.toLowerCase().trim().split(/\s+/).every(word=>haystack.includes(word));
}
function exploreProjectMatches(project){
 return exploreFields.every(([,key,field])=>{
  const selected=directoryFilters[key];
  if(!selected)return true;
  if(key==='warning')return !words(project[field]).includes(selected);
  if(key==='tag')return words(project[field]).includes(selected);
  return (project[field]||(key==='source'?'Original':''))===selected;
 })&&matchesExplore([Object.values(project),directoryAuthor(project.id)])&&
  (!exploreFollowing||state.followedProjects.includes(project.id));
}
function exploreWriters(projects){
 const byName=new Map();
 const byProject=new Map(projects.map(project=>[project.id,project]));
 for(const [key,project] of publicProjects()){
  const metadata=byProject.get(key)||{name:project.title,genre:project.genre,format:project.format,source:project.source};
  const add=name=>{
   if(!name||name===state.profile.name)return;
   if(!byName.has(name))byName.set(name,new Map());
   byName.get(name).set(key,metadata);
  };
  for(const page of project.pages){
   if(!visibleIn(project,page))continue;
   add(page.a);
   if(!page.imageHidden)add(page.illustrator);
   for(const c of project.comments?.[page.id]||[])if(typeof c==='object')add(c.author);
  }
 }
 for(const name of Object.keys(demoAuthors))if(name!==state.profile.name&&!byName.has(name))byName.set(name,new Map());
 return [...byName].map(([name,works])=>{
  const profile=publicAuthor(name), projects=[...works.values()];
  return {...profile,projects,genres:[...new Set(projects.map(p=>p.genre).filter(Boolean))]};
 }).filter(writer=>!writer.private&&(!exploreFollowing||state.followedAuthors.includes(writer.name))&&
  matchesExplore([writer.name,writer.bio,writer.roles,writer.genres,...writer.projects.map(p=>[p.name,p.genre,p.source,p.format,p.tags])])
 ).sort((a,b)=>a.name.localeCompare(b.name));
}
function exploreFollowButton(key,id,label,following){
 const text=following?'Following':'Follow';
 return '<button type="button" class="button explore-follow" data-action="'+key+'" data-id="'+esc(id)+'" aria-pressed="'+following+
  '" aria-label="'+(following?'Unfollow ':'Follow ')+esc(label)+'">'+iconLabel(following?'check':'plus',text)+'</button>';
}
function exploreProjectCard(project){
 const snapshot=projectSnapshot(project.id), mainPage=snapshot?.pages.find(p=>!p.p);
 const art=mainPage?.image&&!mainPage.imageHidden?'<img src="'+esc(mainPage.image)+'" alt="'+esc(mainPage.alt||'')+'" loading="lazy">':
  project.id==='lighthouse'&&snapshot?.coverHidden?'<span class="home-art-placeholder">'+lucideIcon('book-open')+'</span>':homeProjectArtwork(project,false);
 const author=directoryAuthor(project.id);
 return '<article class="library-card explore-card">'+
  '<button type="button" class="home-project-art library-cover" data-action="open-project" data-id="'+esc(project.id)+'" aria-label="Open '+esc(project.name)+'">'+art+'</button>'+
  '<div class="library-card-body"><div class="explore-card-meta">'+pill(project.genre)+(project.source==='Fanfiction'?pill('Fanfiction'):'')+'<small>'+esc(project.age)+'</small></div>'+
  '<h3>'+dynAction('open-project',project.name,project.id,'home-title-button')+'</h3>'+
  '<p class="library-byline">'+esc(project.format)+(author?' · '+authorLink(author):'')+'</p><p class="library-pitch">'+esc(project.pitch)+'</p>'+
  '<div class="explore-story-tags">'+(project.fandom?'<small>'+iconLabel('git-fork',esc(project.fandom))+'</small>':'')+
  words(project.tags).slice(0,3).map(tag=>'<button type="button" class="explore-tag" data-action="explore-tag" data-id="'+esc(tag)+'">'+esc(tag)+'</button>').join('')+'</div>'+
  (project.warnings?'<small class="explore-content-note">'+iconLabel('flag',esc(project.warnings))+'</small>':'')+
  '<div class="library-card-actions">'+dynAction('open-project','Open project',project.id)+
  exploreFollowButton('explore-follow-project',project.id,project.name,state.followedProjects.includes(project.id))+'</div></div></article>';
}
function exploreWriterCard(writer){
 const initials=writer.name.split(/\s+/).slice(0,2).map(word=>word[0]).join('').toUpperCase();
 return '<article class="explore-writer"><div class="explore-writer-identity"><div class="explore-avatar">'+
  (writer.avatar?profileImage(writer.avatar,'','personal-avatar-photo'):esc(initials))+'</div><div><h3>'+authorLink(writer.name)+'</h3>'+
  '<p>'+esc((writer.roles||['Contributor']).join(' · '))+'</p></div></div>'+
  (writer.bio?'<p class="explore-writer-bio">'+esc(writer.bio)+'</p>':'')+
  '<div class="explore-writer-interests">'+writer.genres.slice(0,3).map(pill).join('')+'</div>'+
  (writer.projects.length?'<p class="explore-writer-work">'+lucideIcon('book-open')+' '+esc(writer.projects[0].name)+
   (writer.projects.length>1?' + '+(writer.projects.length-1)+' more':'')+'</p>':'')+
  '<div class="library-card-actions">'+exploreFollowButton('explore-follow-writer',writer.name,writer.name,state.followedAuthors.includes(writer.name))+
  action('explore-message-writer',iconLabel('send','Message'),'button',esc(writer.name))+'</div></article>';
}
function exploreResults(){
 const entries=directoryEntries();
 const result=exploreMode==='projects'?entries.filter(exploreProjectMatches):exploreWriters(entries);
 const noun=exploreMode==='projects'?'project':'writer';
 explorePage=Math.min(explorePage,Math.max(0,Math.ceil(result.length/discoveryPageSize)-1));
 const start=explorePage*discoveryPageSize;
 return '<div class="explore-result-heading"><h2 tabindex="-1">'+ (exploreFollowing?'Following':exploreMode==='projects'?'Projects':'Writers')+'</h2>'+
  '<span role="status">'+result.length+' '+noun+(result.length===1?'':'s')+'</span></div>'+
  (result.length?'<div class="explore-result-grid">'+result.slice(start,start+discoveryPageSize).map(exploreMode==='projects'?exploreProjectCard:exploreWriterCard).join('')+'</div>'+
   discoveryPager('explore-page',explorePage,result.length,exploreMode==='projects'?'Projects':'Writers'):
   '<div class="library-empty"><p>'+(exploreFollowing?'No followed '+noun+'s match this view.':'No '+noun+'s match your search.')+'</p>'+
   action('explore-clear','Clear search and filters')+'</div>');
}
function exploreFilters(entries){
 const selected=exploreFields.filter(([,key])=>directoryFilters[key]);
 return '<div class="explore-interests" role="group" aria-label="Popular interests">'+exploreChoices.map(([label,key,value,icon])=>
  '<button type="button" class="button" data-action="explore-interest" data-id="'+key+':'+value+'" aria-pressed="'+(directoryFilters[key]===value)+'">'+iconLabel(icon,label)+'</button>').join('')+
  '</div><details class="explore-refine"'+(exploreMore?' open':'')+'><summary>'+iconLabel('sliders-horizontal','More filters')+
  (selected.length?' '+pill(selected.length):'')+' '+lucideIcon('chevron-down')+'</summary><div class="directory-grid">'+
  exploreFields.map(([label,key,field])=>{
   const values=[...new Set(entries.flatMap(p=>['tags','warnings'].includes(field)?words(p[field]):[p[field]||(field==='source'?'Original':'')]).filter(Boolean))].sort();
   return '<label>'+label+'<select data-explore-filter="'+key+'"><option value="">Any</option>'+options(values,directoryFilters[key])+'</select></label>';
  }).join('')+'</div></details>'+
  (selected.length?'<div class="explore-active-filters" aria-label="Active filters">'+selected.map(([label,key])=>
   '<button type="button" class="button" data-action="explore-remove" data-id="'+key+'" aria-label="Remove '+esc(label)+' filter">'+
   esc((key==='warning'?'Exclude: ':'')+directoryFilters[key])+' '+lucideIcon('x')+'</button>').join('')+'</div>':'');
}
function exploreView(){
 return '<div class="explore-hub"><section class="explore-hero"><div class="explore-hero-art" aria-hidden="true"></div><div class="explore-hero-copy">'+
  '<h1>Explore</h1><p>Find stories you’d love to read and writers you’d love to meet.</p>'+
  '<label class="explore-search">'+lucideIcon('search')+
  '<input id="explore-query" type="search" autocomplete="off" aria-label="Search '+exploreMode+'" placeholder="'+
  (exploreMode==='projects'?'Search titles, authors, genres, and tropes':'Search names, genres, and interests')+'" value="'+esc(searchTerm)+'"></label></div></section>'+
  '<section class="explore-controls" aria-label="Explore options"><div class="explore-mode-row"><div class="home-feed-filters explore-modes" role="group" aria-label="Explore type">'+
  [['projects','Projects','book-open'],['writers','Writers','users']].map(([value,label,icon])=>
   '<button type="button" class="button" data-action="explore-mode" data-id="'+value+'" aria-pressed="'+(value===exploreMode)+'">'+iconLabel(icon,label)+'</button>').join('')+
  '</div><button type="button" class="button explore-following-only" data-action="explore-following" aria-pressed="'+exploreFollowing+'">'+iconLabel('bookmark','Following only')+'</button></div>'+
  (exploreMode==='projects'?exploreFilters(directoryEntries()):'')+'</section>'+
  '<section id="explore-results" aria-label="Search results">'+exploreResults()+'</section>'+
  '<section class="home-side-card explore-communities"><h2>'+iconLabel('users','Explore communities')+'</h2><div class="home-inline-actions">'+
  rooms.map(([name])=>dynAction('room',name,name)).join('')+'</div></section></div>';
}
function refreshExplore(actionName,id){
 if(actionName!=='explore-follow-writer'&&actionName!=='explore-follow-project')explorePage=0;
 render();
 const buttons=[...document.querySelectorAll('.explore-hub [data-action="'+actionName+'"]')];
 const match=buttons.find(button=>!id||button.dataset.id===id);
 (match||$('#explore-query'))?.focus({preventScroll:true});
}
function toggleExploreFollow(list,id,actionName){
 const index=list.indexOf(id);
 if(index===-1)list.push(id);
 else list.splice(index,1);
 save();refreshExplore(actionName,id);
}
Object.assign(handlers,{
 'explore-page':value=>{
  explorePage=Number(value);
  $('#explore-results').innerHTML=exploreResults();
  $('#explore-results h2')?.focus();
 },
 'explore-mode':mode=>{exploreMode=mode;refreshExplore('explore-mode',mode);},
 'explore-following':()=>{exploreFollowing=!exploreFollowing;refreshExplore('explore-following');},
 'explore-interest':value=>{
  const [key,selected]=value.split(':');
  directoryFilters[key]=directoryFilters[key]===selected?'':selected;
  refreshExplore('explore-interest',value);
 },
 'explore-tag':value=>{
  directoryFilters.tag=value;
  refreshExplore('explore-remove','tag');
  $('.explore-active-filters')?.scrollIntoView({block:'nearest'});
 },
 'explore-remove':key=>{delete directoryFilters[key];refreshExplore('explore-remove');},
 'explore-clear':()=>{searchTerm='';directoryFilters={};exploreFollowing=false;refreshExplore('explore-clear');},
 'explore-follow-project':id=>{if(directoryEntries().some(p=>p.id===id))toggleExploreFollow(state.followedProjects,id,'explore-follow-project');},
 'explore-follow-writer':name=>{if(name!==state.profile.name&&!publicAuthor(name).private)toggleExploreFollow(state.followedAuthors,name,'explore-follow-writer');},
 'explore-message-writer':name=>{openAuthor(name);handlers['author-message']();}
});
document.addEventListener('input',event=>{
 if(event.target.id!=='explore-query')return;
 searchTerm=event.target.value;
 explorePage=0;
 $('#explore-results').innerHTML=exploreResults();
});
document.addEventListener('change',event=>{
 const key=event.target.dataset.exploreFilter;
 if(!key)return;
 directoryFilters[key]=event.target.value;
 refreshExplore('explore-refine');
 $('[data-explore-filter="'+key+'"]')?.focus({preventScroll:true});
});
document.addEventListener('toggle',event=>{if(event.target.matches?.('.explore-refine'))exploreMore=event.target.open;},true);
authorDialog.addEventListener('close',()=>{
 if(!$('.explore-hub'))return;
 $('#explore-results').innerHTML=exploreResults();
});
views.explore=exploreView;
render();
