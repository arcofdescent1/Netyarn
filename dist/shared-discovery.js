'use strict';

const discoveryFilters=[
 ['genre','Genre'],['fandom','Fandom'],['tags','Trope or tag'],['age','Reading age'],
 ['format','Format'],['source','Source'],['warnings','Exclude content note']
];
const discoveryState={mode:'projects',query:'',following:false,filters:{},offset:0,library:'all',home:'all'};
const discoveryApi=(path,data)=>sharedRequest('discovery/'+path,data);
const discoveryMember=()=>Boolean(sharedAccount&&(!sharedProduction||sharedEmailVerified));
const discoveryAuthor=handle=>'#shared/author/'+encodeURIComponent(handle);
const discoveryRoute=project=>project.role?sharedPath(project.id):publicStoryHref(project.id);
const discoveryTags=values=>(Array.isArray(values)?values:[]).map(tag=>pill(esc(tag))).join('');
const discoverySetting=(title,body)=>sharedShell(title,'',body);
function sharedCoreNavigation(){
 return sharedAction('#shared/home','Home','house','')+sharedAction('#shared/workshop','Workshop','git-fork','')+
  sharedAction('#shared/explore','Explore','compass','');
}
function markSharedCoreNavigation(){
 const [section]=sharedArgs();
 const target=['home','explore','workshop'].includes(section)?'#shared/'+section:
  ['','new','import','project'].includes(section)?'#shared/workshop':
  section==='community'?(sharedArgs()[1]==='forum'?'#shared/community/forum':'#shared/community'):'';
 sharedNavigation.querySelectorAll('a').forEach(link=>{
  const active=link.hash===target;
  link.classList.toggle('active',active);
  if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
 });
}

function discoveryArtwork(project,feature=false){
 if(project.cover)return '<img src="'+esc(project.cover)+'" alt="'+esc(project.coverAlt||'')+'" loading="'+(feature?'eager':'lazy')+'">';
 return homeProjectArtwork({...project,format:project.kind},feature);
}
function discoveryWriterLink(name,handle){
 return handle?'<a class="author-link" href="'+discoveryAuthor(handle)+'">'+esc(name||('@'+handle))+'</a>':esc(name);
}
function discoveryToggle(operation,id,active,label,icon){
 const verb=active?(operation==='save-project'?'Saved':'Following'):label;
 return '<button type="button" class="button" data-action="shared-discovery-toggle" data-id="'+esc(operation+':'+id+':'+Number(Boolean(active)))+
  '" aria-pressed="'+Boolean(active)+'">'+iconLabel(active?'check':icon,verb)+'</button>';
}
function discoveryProjectCard(project,context='library',feature=false){
 const href=discoveryRoute(project),home=context==='home';
 return '<article data-discovery-kind="story"'+(project.followed?' data-followed="true"':'')+' class="'+(home?'home-project-card'+(feature?' home-feature':''):'library-card explore-card')+'">'+
  '<a class="home-project-art'+(home?'':' library-cover')+'" href="'+href+'" aria-label="Open '+esc(project.title)+'">'+discoveryArtwork(project,feature)+'</a>'+
  '<div class="'+(home?'home-project-copy':'library-card-body')+'"><p class="library-meta">'+esc(project.kind)+
  (Array.isArray(project.genre)&&project.genre.length?' · '+esc(project.genre.join(', ')):'')+(project.age?' · '+esc(project.age):'')+'</p>'+
  '<h'+(feature?'2':'3')+'><a class="home-title-button" href="'+href+'">'+esc(project.title)+'</a></h'+(feature?'2':'3')+'>'+
  '<p class="library-byline">By '+discoveryWriterLink(project.authorName,project.authorHandle)+'</p>'+
  (project.summary?'<p class="library-pitch">'+esc(project.summary)+'</p>':'')+
  (project.role?'<div class="library-card-tags">'+pill(esc(project.audience))+pill(esc(project.role))+'</div>':
   '<div class="explore-story-tags">'+(project.fandom?pill(esc(project.fandom)):'')+discoveryTags(project.tags)+'</div>')+
  (Array.isArray(project.warnings)&&project.warnings.length?'<small class="explore-content-note">'+iconLabel('flag',esc(project.warnings.join(', ')))+'</small>':'')+
  '<div class="library-card-actions">'+sharedAction(href,project.role?'Open project':'Read story','book-open',feature?'button primary':'button')+
  (context==='library'?'':discoveryToggle(home?'save-project':'follow-project',project.id,home?project.saved:project.followed,home?'Save':'Follow',home?'bookmark':'plus'))+
  (project.pending?'<small>'+iconLabel('clipboard-list',project.pending+' in review')+'</small>':'')+'</div></div></article>';
}
function discoveryWriterCard(writer){
 const initials=writer.name.trim().split(/\s+/).slice(0,2).map(value=>value[0]).join('').toUpperCase();
 return '<article class="explore-writer"><div class="explore-writer-identity"><div class="explore-avatar">'+
  (writer.avatar?'<img src="'+esc(writer.avatar)+'" alt="" class="personal-avatar-photo" loading="lazy">':esc(initials))+'</div><div><h3>'+
  discoveryWriterLink(writer.name,writer.handle)+'</h3><p>@'+esc(writer.handle)+'</p></div></div>'+
  (writer.bio?'<p class="explore-writer-bio">'+esc(writer.bio)+'</p>':'')+
  '<div class="explore-writer-interests">'+discoveryTags([...(writer.role||[]),...(writer.genre||[]),...(writer.interest||[])])+'</div>'+
  '<div class="library-card-actions">'+sharedAction(discoveryAuthor(writer.handle),'View profile','user')+
  (writer.id!==sharedAccount?.id?discoveryToggle('follow-author',writer.id,writer.followed,'Follow','plus'):'')+'</div></article>';
}
function discoveryCatalogParams(home=false){
 const params=new URLSearchParams(home?{scope:discoveryState.home,following:discoveryState.home==='following'?'1':'0'}:
  {mode:discoveryState.mode,q:discoveryState.query,following:discoveryState.following?'1':'0',offset:discoveryState.offset});
 if(!home&&discoveryState.mode==='projects')for(const [key,value] of Object.entries(discoveryState.filters))if(value)params.set(key,value);
 return params;
}
function hostedExplore(catalog,facets){
 const writers=discoveryState.mode==='writers';
 const sample=!writers&&!discoveryState.query&&!discoveryState.following&&!Object.values(discoveryState.filters).some(Boolean)?publicReadingSample:null;
 const filters='<div class="directory-grid">'+discoveryFilters.map(([key,label])=>'<label>'+label+
  '<select data-shared-discovery-filter="'+key+'"><option value="">Any</option>'+
  (facets[key]||[]).map(({value})=>'<option value="'+esc(value)+'"'+(discoveryState.filters[key]===value?' selected':'')+'>'+esc(value)+'</option>').join('')+
  '</select></label>').join('')+'</div>';
 return '<div class="explore-hub"><section class="explore-hero"><div class="explore-hero-art" aria-hidden="true"></div>'+
  '<div class="explore-hero-copy"><h1>Explore</h1><p>Find stories and writers by the genres and interests you love.</p>'+
  '<form data-shared-form="discovery-search"><label class="explore-search">'+lucideIcon('search')+
  '<input name="query" type="search" maxlength="160" id="shared-explore-query" aria-label="Search '+(writers?'writers':'projects')+
  '" placeholder="'+(writers?'Search names, genres, and interests':'Search titles, authors, genres, and tropes')+'" value="'+esc(discoveryState.query)+'"></label>'+
  sharedButton('Search','search','button')+'</form></div></section>'+
  '<section class="explore-controls" aria-label="Explore options"><div class="home-feed-filters" role="group" aria-label="Explore type">'+
  [['projects','Projects','book-open'],['writers','Writers','users']].map(([mode,label,icon])=>discoveryTab('shared-discovery-mode',mode,label,icon,discoveryState.mode)).join('')+
  (discoveryMember()?discoveryTab('shared-discovery-following','following','Following only','bookmark',discoveryState.following?'following':''):'')+'</div>'+
  (!writers?'<details class="explore-refine"'+(Object.values(discoveryState.filters).some(Boolean)?' open':'')+'><summary>'+iconLabel('sliders-horizontal','Filters')+'</summary>'+filters+'</details>':'')+
  (discoveryState.query||Object.values(discoveryState.filters).some(Boolean)||discoveryState.following?action('shared-discovery-clear','Clear search and filters'):'')+
  '</section>'+(!writers?resumePublicReading([publicReadingSample,...catalog.items]):'')+
  '<section id="shared-discovery-results" aria-label="Search results" tabindex="-1"><div class="explore-result-heading"><h2>'+
  (writers?'Writers':'Projects')+'</h2><span role="status">'+catalog.total+' '+(writers?'writers':'projects')+'</span></div>'+
  (catalog.items.length?'<div class="explore-result-grid">'+catalog.items.map(item=>writers?discoveryWriterCard(item):discoveryProjectCard(item,'explore')).join('')+'</div>':
   '<div class="library-empty"><p>No '+(writers?'writers':'projects')+' match this view.</p></div>')+
  (sample?'<p>'+sharedAction(publicStoryHref(sample.id),'Read sample story · The Lighthouse Letters','book-open')+'</p>':'')+
  (catalog.total>catalog.pageSize?'<div class="actions">'+
   (discoveryState.offset?action('shared-discovery-page','Previous page','button',discoveryState.offset-catalog.pageSize):'')+
   (discoveryState.offset+catalog.pageSize<catalog.total?action('shared-discovery-page','Next page','button',discoveryState.offset+catalog.pageSize):'')+'</div>':'')+'</section></div>';
}
function discoveryTab(actionName,id,label,icon,current){
 return '<button type="button" class="button" data-action="'+actionName+'" data-id="'+id+'" aria-pressed="'+(current===id)+'">'+iconLabel(icon,label)+'</button>';
}
function sharedResumeEntry(projects,remote){
 if(!sharedAccount)return null;
 try{
  const last=JSON.parse(localStorage.getItem('netyarn-last-shared-map:'+sharedAccount.id)||'null');
  if(remote&&(!last||remote.updated>last.updated+3000)){
   const project=projects.find(item=>item.id===remote.project);
   if(project)return {project,position:remote.position,title:remote.position.title,remote:true};
  }
  const project=projects.find(item=>item.id===last?.id);
  if(!project)return null;
  const position=mapState('shared:'+sharedAccount.id+':'+project.id);
  return position.selected?{project,position,title:last.page}:null;
 }catch{return null;}
}
function sharedResumeCard(projects,remote){
 const entry=sharedResumeEntry(projects,remote);
 if(!entry)return '';
 const {project,position,title}=entry;
 const href=sharedPath(project.id);
 return '<section class="library-resume" aria-labelledby="library-resume-title"><div class="home-project-art library-resume-art">'+
  discoveryArtwork(project,true)+'</div><div class="library-resume-copy"><span class="library-resume-label">'+iconLabel('git-fork','Pick up where you left off')+
  '</span><h2 id="library-resume-title">'+esc(project.title)+'</h2>'+(title?'<p>'+iconLabel('book-open',esc(title))+'</p>':'')+
  sharedAction(href,'Resume story map','git-fork','button primary').replace('<a ','<a'+(entry.remote?' data-discovery-resume="'+esc(JSON.stringify({project:project.id,account:sharedAccount.id,position}))+'"':'')+' ')+
  (position.fullscreen?'<small>'+iconLabel('maximize','Opens full screen')+'</small>':'')+'</div></section>';
}
function hostedLibrary(data,invitations=[]){
 const filtered=data.projects.filter(item=>discoveryState.library==='all'||(discoveryState.library==='mine'?item.role==='owner':
  discoveryState.library==='reviewing'?['reviewer','steward'].includes(item.role):['contributor','reader','steward'].includes(item.role)));
 return '<div class="workshop-library"><header class="library-header"><div><h1>Workshop</h1><p class="muted">Projects you own or work on with others.</p></div>'+
  (discoveryMember()?'<div class="actions">'+sharedAction('#shared/import','Import manuscript','upload')+sharedAction('#shared/new','New project','plus','button primary')+'</div>':'')+'</header>'+
  (!discoveryMember()?'<section class="panel"><h2>Your project library</h2><p>Sign in to create projects, join a workshop, and resume your story map.</p>'+sharedAuthenticationForm()+'</section>':
   sharedResumeCard(data.projects,data.resume)+
   (invitations.length?'<section class="panel"><h2>Project invitations</h2>'+invitations.map(invitation=>
    '<article class="row"><h3>'+esc(invitation.title)+'</h3><p>'+sharedIdentity(invitation.inviter,invitation.inviterHandle)+' invited you as '+esc(invitation.role)+'.</p><form data-shared-form="invitation" data-invitation="'+esc(invitation.id)+'" class="actions">'+
    '<button class="button primary" type="submit" value="accept">Accept invitation</button><button class="button" type="submit" value="decline">Decline</button></form></article>').join('')+'</section>':'')+
   '<section aria-labelledby="library-projects-title"><div class="library-filterbar"><h2 id="library-projects-title">Project library</h2>'+
   '<div class="home-feed-filters" role="group" aria-label="Filter by project role">'+workshopFilters.map(([id,label,icon])=>discoveryTab('shared-discovery-library',id,label,icon,discoveryState.library)).join('')+'</div></div>'+
   (filtered.length?'<div class="library-grid">'+filtered.map(item=>discoveryProjectCard(item)).join('')+'</div>':
    '<div class="library-empty"><p>No projects match this role.</p>'+sharedAction('#shared/new','New project','plus')+'</div>')+'</section>')+'</div>';
}
function hostedHome(catalog,library,localSuggestions=''){
 const feature=discoveryState.home==='all'?catalog.items[0]:null;
 const sample=discoveryState.home==='all'&&!feature?'<article class="home-project-card home-feature">'+
  '<a class="home-project-art" href="'+publicStoryHref('sample')+'" aria-label="Read The Lighthouse Letters">'+homeProjectArtwork({id:'lighthouse'},true)+'</a>'+
  '<div class="home-project-copy"><p class="library-meta">Sample branching story</p><h2>The Lighthouse Letters</h2>'+
  '<p>'+esc(publicReadingSample.summary)+'</p>'+sharedAction(publicStoryHref('sample'),'Read sample story','book-open','button primary')+'</div></article>':'';
 return '<div class="home-hub"><header class="home-hub-heading"><h1>Story workshop</h1>'+sharedAction('#shared/explore','Explore projects','compass')+'</header>'+
  '<div class="home-grid"><div class="home-feed">'+(feature?discoveryProjectCard(feature,'home',true):sample)+
  '<section><div class="home-feed-heading"><h2>Project feed</h2><div class="home-feed-filters" role="group" aria-label="Filter projects">'+
  (discoveryMember()?[['all','All projects','compass'],['following','Following','users'],['feedback','Needs feedback','clipboard-list'],['saved','Saved','bookmark']]:
   [['all','All projects','compass'],['feedback','Needs feedback','clipboard-list']]).map(([id,label,icon])=>discoveryTab('shared-discovery-home',id,label,icon,discoveryState.home)).join('')+
  '</div></div><div class="home-feed-list">'+catalog.items.filter(item=>item!==feature).map(item=>discoveryProjectCard(item,'home')).join('')+
  (!catalog.items.length?'<p class="home-empty">No projects match this feed. Explore to find a story to read.</p>':'')+
  '</div></section></div><aside class="home-sidebar" aria-label="Workshop shortcuts"><section class="home-side-card">'+homeSectionTitle('pencil','Your writing desk')+
  (discoveryMember()?sharedAction('#shared','Open Workshop','git-fork','button primary')+sharedAction('#shared/new','New project','plus')+
   sharedAction('#shared/import','Import manuscript','upload'):'<p>Sign in to start a project or save work for later.</p>'+sharedAuthenticationForm())+
  '</section>'+resumePublicReading([publicReadingSample,...catalog.items])+sharedResumeCard(library.projects,library.resume)+'</aside></div>'+localSuggestions+'</div>';
}
function discoveryFormFields(fields,values){
 return fields.map(([key,label])=>key==='bio'?area(label,key,values[key]||'',false):
  '<label>'+label+'<input name="'+key+'" maxlength="'+(['genre','tags','warnings','role','interest','specialty'].includes(key)?360:100)+
  '" value="'+esc(Array.isArray(values[key])?values[key].join(', '):values[key]||'')+'"></label>').join('');
}
function discoveryMediaEditor(entity,id,slot,label,image){
 const route=entity+'/'+id+'/'+slot;
 return '<div class="discovery-image-editor">'+(image?.url?'<img class="attachment" src="'+esc(image.url)+'" alt="'+esc(image.alt)+'" loading="lazy">':'')+
  '<form data-shared-form="discovery-media" data-media="'+esc(route)+'"><label>'+label+
  '<input type="file" name="photo" required accept="image/png,image/jpeg,image/webp,image/gif"></label>'+
  '<label>Image description<input name="alt" maxlength="180" value="'+esc(image?.alt||'')+'"'+(slot==='avatar'?'':' required')+'></label>'+
  sharedButton(image?.url?'Replace image':'Save image','upload')+'</form>'+
  (image?.url?action('shared-discovery-remove-image','Remove '+label.toLowerCase(),'button',route):'')+'</div>';
}
function discoveryProfilePage(data,editing){
 const {writer,works=[],listed}=data,m=writer.metadata,images=writer.images;
 const pick=slot=>images.find(image=>image.slot===slot);
 const own=writer.id===sharedAccount?.id;
 return '<div class="personal-layout hosted-profile" data-profile-theme="'+esc(m.theme||'Journal')+'"><section class="panel personal-hero">'+
  '<div class="personal-cover">'+(pick('banner')?'<img class="personal-cover-photo" src="'+esc(pick('banner').url)+'" alt="'+esc(pick('banner').alt)+'">':'')+'</div>'+
  '<div class="personal-identity"><div class="personal-portrait">'+(pick('avatar')?'<img class="personal-avatar-photo" src="'+esc(pick('avatar').url)+'" alt="">':
   esc(writer.name.trim().split(/\s+/).slice(0,2).map(value=>value[0]).join('').toUpperCase()))+
  '</div><div class="personal-name"><h1>'+esc(writer.name)+'</h1><p>@'+esc(writer.handle)+'</p></div><div class="actions">'+
  (own?sharedAction('#shared/me','Edit profile','pencil')+sharedAction('#shared/profile','Account settings','sliders-horizontal'):
   discoveryToggle('follow-author',writer.id,writer.followed,'Follow writer','plus')+
   (discoveryMember()?sharedAction(messengerHref('direct',writer.handle),'Message','mail')+bridgeConnect(writer.handle):''))+'</div></div>'+
  '<div class="personal-roles">'+discoveryTags([...(m.role||[]),...(m.genre||[]),...(m.interest||[]),...(m.specialty||[])])+'</div></section>'+
  '<section class="panel"><h2>About</h2><p class="personal-about">'+esc(m.bio||'This writer hasn’t added a bio.')+'</p>'+
  (images.some(image=>image.slot.startsWith('gallery'))?'<div class="personal-gallery">'+images.filter(image=>image.slot.startsWith('gallery')).map(image=>
   '<figure><img class="personal-gallery-photo" src="'+esc(image.url)+'" alt="'+esc(image.alt)+'" loading="lazy"></figure>').join('')+'</div>':'')+'</section>'+
  (editing?'<section class="panel"><h2>Edit public profile</h2><form data-shared-form="discovery-profile">'+
   discoveryFormFields([['bio','Bio'],['role','Roles'],['genre','Genres'],['interest','Interests'],['specialty','Specialties']],m)+
   list('Profile theme','theme',['Journal','Midnight','Zine'],m.theme||'Journal')+
   '<label class="discovery-checkbox"><input type="checkbox" name="listed"'+(listed?' checked':'')+'> Include me in Explore even before I publish a public story</label>'+
   sharedButton('Save profile','save')+'</form><h3>Profile images</h3>'+[['avatar','Avatar'],['banner','Cover'],['gallery-1','Gallery photo 1'],['gallery-2','Gallery photo 2'],['gallery-3','Gallery photo 3']].map(([slot,label])=>
    discoveryMediaEditor('profile',writer.id,slot,label,pick(slot))).join('')+'</section>':
   '<section><h2>Public stories and contributions</h2>'+(works.length?'<div class="library-grid">'+works.map(item=>discoveryProjectCard(item,'explore')).join('')+'</div>':'<p class="muted">No public stories yet.</p>')+'</section>')+'</div>';
}
function discoveryProjectSettings(id,data){
 const {metadata,feedback,image}=data;
 return discoverySetting('Project discovery',sharedAction(sharedPath(id),'Back to story map','chevron-left')+
  '<section class="panel"><h2>Discovery details</h2><form data-shared-form="discovery-project" data-project="'+esc(id)+'">'+
  discoveryFormFields(discoveryFilters.filter(([key])=>key!=='format').map(([key,label])=>[key,key==='warnings'?'Content notes':label]),metadata)+
  '<label class="discovery-checkbox"><input type="checkbox" name="feedback"'+(feedback?' checked':'')+'> Show in Needs feedback when public</label>'+
  sharedButton('Save discovery details','save')+'</form><h3>Project cover</h3>'+discoveryMediaEditor('project',id,'cover',image?'New cover image':'Cover image',image)+'</section>');
}
function discoveryImportForm(){
 return discoverySetting('Import manuscript','<section class="panel"><form data-shared-form="discovery-import">'+
  '<p>Bring a Markdown or plain-text manuscript into a private draft. The original file stays on your device.</p>'+
  '<label>Working title<input name="title" maxlength="180" required></label><label>Manuscript<input type="file" name="manuscript" accept=".md,.txt,.markdown,text/plain,text/markdown" required></label>'+
  sharedButton('Open in Studio','upload')+'</form></section>');
}
async function renderDiscoverySurface(view,current,section,id,tab){
 const emit=markup=>{if(current===sharedRenderId)view.innerHTML=markup;};
 view.innerHTML='<p role="status">Opening Netyarn…</p>';
 try{
  if(discoveryMember()&&['','workshop','home'].includes(section))await sharedMapSync;
  if(section==='explore'){
   const [catalog,options]=await Promise.all([discoveryApi('catalog?'+discoveryCatalogParams()),discoveryApi('facets')]);
   emit(hostedExplore(catalog,options.facets));
  }else if(section==='home'){
   if(!discoveryMember()&&!['all','feedback'].includes(discoveryState.home))discoveryState.home='all';
   const [catalog,library,suggestions]=await Promise.all([discoveryApi('catalog?'+discoveryCatalogParams(true)),
    discoveryMember()?discoveryApi('library'):{projects:[]},
    discoveryMember()?sharedRequest(sharedStaging?'home-suggestions':'home'):null]);
   emit(hostedHome(catalog,library,suggestions?sharedHome(suggestions):''));
  }else if(section==='author')emit(discoveryProfilePage(await discoveryApi('author/'+encodeURIComponent(id)),false));
  else if(!discoveryMember()){
   emit(hostedLibrary({projects:[]}));
   if(section&&sharedAccount)emit(discoverySetting('Confirm your email',sharedAction('#shared/profile','Open account settings','shield-check')));
  }else if(section==='me')emit(discoveryProfilePage(await discoveryApi('profile'),true));
  else if(section==='import')emit(discoveryImportForm());
  else if(section==='project'&&tab==='discovery')emit(discoveryProjectSettings(id,await discoveryApi('project/'+encodeURIComponent(id))));
  else{
   const [library,projects]=await Promise.all([discoveryApi('library'),sharedRequest('projects')]);
   emit(hostedLibrary(library,projects.invitations));
  }
 }catch(error){
  emit(discoverySetting('Page unavailable','<p role="alert" class="note">'+esc(error.message)+'</p>'+sharedAction('#shared/explore','Explore','compass')));
 }
}
async function submitDiscovery(form,operation,values){
 if(operation==='discovery-search'){
  discoveryState.query=values.query.trim();discoveryState.offset=0;return redrawDiscovery('#shared-discovery-results');
 }
 if(operation==='discovery-profile')await discoveryApi('profile',{...values,listed:form.elements.listed.checked});
 else if(operation==='discovery-project')await discoveryApi('project/'+form.dataset.project,{...values,feedback:form.elements.feedback.checked});
 else if(operation==='discovery-media'){
  const file=values.photo;
  if(!file?.size||file.size>250000)throw Error('Choose an image smaller than 250 KB.');
  await discoveryApi('media/'+form.dataset.media,{image:await getImage(file),alt:values.alt});
 }else if(operation==='discovery-import'){
  const file=values.manuscript;
  if(!file?.size||file.size>250000||!/\.(md|markdown|txt)$/i.test(file.name))throw Error('Choose a Markdown or plain-text file under 250 KB.');
  const body=await file.text();
  if(!body.trim()||body.length>60000||body.includes('\ufffd')||body.includes('\0'))throw Error('Choose a UTF-8 manuscript with 1–60,000 characters.');
  const result=await discoveryApi('import',{title:values.title,body});
  location.hash=sharedPath(result.project,'edit-draft')+'/'+result.draft;return;
 }
 render();notify('Saved.');
}
document.addEventListener('click',event=>{
 const resume=event.target.closest('[data-discovery-resume]');
 if(resume)sharedPendingResume=JSON.parse(resume.dataset.discoveryResume);
},true);
async function redrawDiscovery(focus){
 const [section,id,tab]=sharedArgs();
 await renderDiscoverySurface($('#view'),++sharedRenderId,section,id,tab);
 if(focus)$(focus)?.focus({preventScroll:true});
}
Object.assign(handlers,{
 'shared-discovery-mode':mode=>{discoveryState.mode=mode;discoveryState.offset=0;return redrawDiscovery('#shared-explore-query');},
 'shared-discovery-following':()=>{discoveryState.following=!discoveryState.following;discoveryState.offset=0;return redrawDiscovery('[data-action=shared-discovery-following]');},
 'shared-discovery-library':id=>{discoveryState.library=id;return redrawDiscovery('[data-action=shared-discovery-library][aria-pressed=true]');},
 'shared-discovery-home':id=>{discoveryState.home=id;return redrawDiscovery('[data-action=shared-discovery-home][aria-pressed=true]');},
 'shared-discovery-page':offset=>{discoveryState.offset=Number(offset);return redrawDiscovery('#shared-discovery-results');},
 'shared-discovery-clear':()=>{Object.assign(discoveryState,{query:'',following:false,filters:{},offset:0});return redrawDiscovery('#shared-explore-query');},
 'shared-discovery-toggle':async(value,button)=>{
  if(!discoveryMember()){
   if(sharedAccount)go('shared/profile');else showAccountAuth('login',{},button);
   return;
  }
  const [operation,id,active]=value.split(':');
  try{
   await discoveryApi(operation,{id,active:active==='0'});
   await redrawDiscovery('[data-id="'+CSS.escape(operation+':'+id+':'+Number(active==='0'))+'"]');
  }catch(error){notify(error.message);}
 },
 'shared-discovery-remove-image':async route=>{
  if(!window.confirm('Remove this image from the profile or project?'))return;
  try{await discoveryApi('media/'+route,{remove:true});render();notify('Image removed.');}catch(error){notify(error.message);}
 }
});
document.addEventListener('change',event=>{
 const key=event.target.dataset.sharedDiscoveryFilter;
 if(!key)return;
 discoveryState.filters[key]=event.target.value;discoveryState.offset=0;
 void redrawDiscovery('[data-shared-discovery-filter="'+CSS.escape(key)+'"]');
});
