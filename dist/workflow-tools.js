'use strict';

state.branchFollows??={};
state.readerPositions??={};
state.branchBriefs??={};
state.feedbackRequests??=[{key:'lighthouse',id:2,focus:'Plot & continuity',question:'Does the lighthouse signal fit the timeline?',goal:3,at:1}];
const focusAreas=['Plot & continuity','Pacing','Character','Worldbuilding','Illustration','Line edit','General'];
let capturedPassage=null;
let feedbackFocus='All specialties';
let directoryFilters={};
const refKey=id=>state.projectKey+':'+id;
function allAccepted(){
 const byParent=new Map(),roots=[];
 for(const p of state.pages){
  if(p.hidden||['Draft seed','In review','Revision requested'].includes(p.tag))continue;
  if(!p.p){roots.push(p);continue;}
  if(!byParent.has(p.p))byParent.set(p.p,[]);
  byParent.get(p.p).push(p);
 }
 const accepted=new Set(),pending=roots;
 while(pending.length){
  const p=pending.pop();
  if(accepted.has(p.id))continue;
  accepted.add(p.id);
  for(const child of byParent.get(p.id)||[])pending.push(child);
 }
 return state.pages.filter(p=>accepted.has(p.id));
}
function descendantPages(id,pages=state.pages){
 const index=new Map();
 for(const p of pages){if(!index.has(p.p))index.set(p.p,[]);index.get(p.p).push(p);}
 const pending=[id],seen=new Set();
 while(pending.length){
  const next=pending.pop();if(seen.has(next))continue;
  seen.add(next);for(const p of index.get(next)||[])pending.push(p.id);
 }
 return pages.filter(p=>p.id!==id&&seen.has(p.id));
}
function branchPanelTools(p){
 const follow=state.branchFollows[refKey(p.id)];
 const unread=follow?descendantPages(p.id,allAccepted()).filter(x=>!follow.seen.includes(x.id)).length:0;
 return '<div class="branch-panel-tools">'+action('follow-branch',iconLabel('bookmark',follow?'Following branch':'Follow branch'),'button',p.id)+
  (unread?pill(unread+' new '+(unread===1?'page':'pages')):'')+action('feedback-queue',iconLabel('clipboard-list','Needs feedback'))+'</div>';
}
function passageTools(p){
 return '<div class="passage-tools">'+
  '<button type="button" class="button" data-action="passage-critique" data-id="'+p.id+'" title="Select text in the page to critique a passage">'+
  iconLabel('message-square','Critique a passage')+'</button></div>';
}
document.addEventListener('pointerdown',event=>{
 if(!event.target.closest('[data-action="passage-critique"]'))return;
 capturePassage();
});
document.addEventListener('selectionchange',capturePassage);
function capturePassage(){
 const selection=window.getSelection?.();
 if(!selection||selection.isCollapsed||!selection.rangeCount)return;
 const range=selection.getRangeAt(0), prose=$('.map-detail-body .prose');
 if(!prose||!prose.contains(range.startContainer)||!prose.contains(range.endContainer))return;
 const before=range.cloneRange();
 before.selectNodeContents(prose);
 before.setEnd(range.startContainer,range.startOffset);
 const selected=active(), quote=range.toString();
 let start=before.toString().length;
 if(selected.markup==='manuscript'){
  start=selected.body.indexOf(quote);
  if(start>=0&&selected.body.indexOf(quote,start+1)>=0)start=-1;
 }
 if(quote.trim())capturedPassage={key:refKey(selected.id),revision:selected.revision||1,start,end:start+quote.length,quote};
}
function passageCritique(id){
 capturePassage();
 const p=page(id), selection=capturedPassage;
 if(!selection||selection.key!==refKey(id)||selection.revision!==(p.revision||1))return notify('Select a passage in the current page first.');
 modal('Critique this passage','<blockquote>'+esc(selection.quote)+'</blockquote>'+
  list('Focus','focus',focusAreas)+area('What would help the author revise?','body'),'Post critique',f=>{
   const critique={id:crypto.randomUUID(),author:state.profile.name,focus:f.get('focus'),passage:selection.quote,anchor:selection.start>=0?[selection.start,selection.end]:undefined,body:f.get('body'),revision:selection.revision};
   (state.comments[id]??=[]).push(critique);
   if(typeof addWritingNotice==='function')addWritingNotice('critique',page(id),page(id).a,critique.body,critique.id);
   mapPanelMode='review';capturedPassage=null;notify('Critique anchored to this passage and revision.');
  });
}
const previousPassageBody=pageBody;
pageBody=function(p){
 const markup=previousPassageBody(p);
 const anchors=(state.comments[p.id]||[]).map(c=>{
  const linked=typeof currentCritiqueAnchor==='function'?currentCritiqueAnchor(p,c):null;
  return linked?.anchor;
 }).filter(Boolean).sort((a,b)=>a[0]-b[0]);
 if(!anchors.length)return markup;
 const ranges=[];
 for(const anchor of anchors){
  const last=ranges.at(-1);
  if(last&&anchor[0]<=last[1])last[1]=Math.max(last[1],anchor[1]);else ranges.push([...anchor]);
 }
 if(p.markup==='manuscript'){
  const rendered=renderedManuscript(p), text=rendered.split(/(<[^>]*>)/);
  for(const [start,end] of ranges){
   const quote=esc(p.body.slice(start,end));
   if(!quote)continue;
   const matches=text.map((part,i)=>i%2===0&&part.includes(quote)?i:-1).filter(i=>i>=0);
   if(matches.length!==1)continue;
   const i=matches[0],at=text[i].indexOf(quote);
   if(text[i].indexOf(quote,at+quote.length)>=0)continue;
   text[i]=text[i].slice(0,at)+'<mark class="anchored-critique" title="This passage has critique in Review">'+quote+'</mark>'+text[i].slice(at+quote.length);
  }
  return markup.replace(rendered,()=>text.join(''));
 }
 let offset=0;
 const annotated=ranges.map(([start,end])=>{
  const before=esc(p.body.slice(offset,start));
  offset=end;
  return before+'<mark class="anchored-critique" title="This passage has critique in Review">'+esc(p.body.slice(start,end))+'</mark>';
 }).join('')+esc(p.body.slice(offset));
 return markup.replace('<p class="prose">'+esc(p.body)+'</p>',()=>'<p class="prose">'+annotated+'</p>');
};
function projectSnapshot(key){
 return key===state.projectKey?state:state.projects[key];
}
function visibleIn(project,p){
 if(!p||p.hidden||['Draft seed','In review','Revision requested'].includes(p.tag))return false;
 return !p.p||visibleIn(project,project.pages.find(x=>x.id===p.p));
}
function openPageRef(key,id,mode='read'){
 const snapshot=projectSnapshot(key);
 const target=snapshot?.pages.find(p=>p.id===Number(id));
 if(!visibleIn(snapshot,target))return notify('This page is unavailable.');
 if(key!==state.projectKey)switchProject(key);
 treeDisplay='map';
 mapPanelMode=mode;
 selectMapPage(id);
}
function recordReading(){
 const p=active();
 if(!publishable(p))return;
 state.readerPositions[state.projectKey]={id:p.id,title:p.t,project:state.title};
 for(const x of trail(p)){
  const follow=state.branchFollows[refKey(x.id)];
  if(follow&&!follow.seen.includes(p.id))follow.seen.push(p.id);
 }
}
const originalMapSelect=selectMapPage;
selectMapPage=function(id){
 const p=page(id);
 if(publishable(p)){
  state.readerPositions[state.projectKey]={id:p.id,title:p.t,project:state.title};
  for(const x of trail(p)){
   const follow=state.branchFollows[refKey(x.id)];
   if(follow&&!follow.seen.includes(p.id))follow.seen.push(p.id);
  }
 }
 originalMapSelect(id);
};
handlers['map-select']=id=>selectMapPage(id);
const priorReadView=views.read;
views.read=()=>{if(publishable(active())){recordReading();save();}return priorReadView();};
function followsShelf(){
 const positions=Object.entries(state.readerPositions);
 const followed=Object.entries(state.branchFollows);
 return '<div class="layout workflow-shelf"><section class="panel"><h2>Resume reading</h2>'+
 (positions.map(([key,r])=>'<div class="row"><small>'+esc(r.project)+'</small><p>'+action('resume-branch',iconLabel('book-open',esc(r.title)),'button',esc(key+':'+r.id))+'</p></div>').join('')||'<p class="muted">Open a story page to save your place.</p>')+
 '</section><section class="panel"><h2>Followed branches</h2>'+
 (followed.map(([key,r])=>{
  const project=projectSnapshot(r.key);
  if(!project)return '';
  const unseen=descendantPages(r.id,project.pages).filter(p=>visibleIn(project,p)&&!r.seen.includes(p.id));
  return '<div class="row"><small>'+esc(r.project)+'</small><p>'+action('resume-branch',iconLabel('git-branch',esc(r.title)),'button',esc(key))+
   (unseen.length?' '+pill(unseen.length+' new'):'')+'</p>'+unseen.slice(0,3).map(p=>'<p>'+dynAction('resume-branch',p.t,r.key+':'+p.id)+'</p>').join('')+'</div>';
 }).join('')||'<p class="muted">Follow a branch from the map to see when it grows.</p>')+'</section></div>';
}
const previousHome=views.home;
views.home=()=>'<div class="actions workflow-home-actions">'+action('feedback-queue',iconLabel('clipboard-list','Needs feedback'))+'</div>'+previousHome()+followsShelf();
function contextFacts(p){
 return trail(p).map(x=>({title:x.t,facts:state.branchBriefs[refKey(x.id)]?.facts})).filter(x=>x.facts);
}
function branchContext(p,editor){
 const brief=state.branchBriefs[refKey(p.id)];
 const projectFacts=state.continuityFacts?.[state.projectKey];
 const inherited=contextFacts(p);
 return '<details class="branch-brief" '+(brief||inherited.length||projectFacts?'open':'')+'><summary>'+lucideIcon('clipboard-list')+' Branch brief & continuity</summary>'+
 (brief?.prompt?'<p><strong>Prompt</strong> '+esc(brief.prompt)+'</p>':'<p class="muted">No writing prompt for this page.</p>')+
 (brief?.rules?'<p><strong>Character boundaries</strong> '+esc(brief.rules)+'</p>':'')+
 (projectFacts?'<div class="branch-fact"><small>Project-wide facts</small><p>'+esc(projectFacts)+'</p></div>':'')+
 inherited.map(x=>'<div class="branch-fact"><small>'+esc(x.title)+' · along this path</small><p>'+esc(x.facts)+'</p></div>').join('')+
 (editor?action('edit-branch-brief',iconLabel('pencil','Edit as steward'),'button',p.id):'')+'</details>';
}
function editBranchBrief(id){
 const p=page(id), brief=state.branchBriefs[refKey(id)]||{};
 modal('Branch brief for '+p.t,area('Prompt','prompt',brief.prompt,false)+area('Character or viewpoint boundaries','rules',brief.rules,false)+area('Facts established on this page','facts',brief.facts,false),'Save brief',f=>{
  state.branchBriefs[refKey(id)]=Object.fromEntries(f);
  notify('Brief saved for this branch.');
 });
}
function feedbackRequests(){
 return state.feedbackRequests.filter(r=>visibleIn(projectSnapshot(r.key),projectSnapshot(r.key)?.pages.find(p=>p.id===r.id)));
}
function critiqueCount(r){
 return (projectSnapshot(r.key)?.comments[r.id]||[]).length;
}
function feedbackRows(){
 const matches=feedbackRequests().filter(r=>feedbackFocus==='All specialties'||r.focus===feedbackFocus)
  .sort((a,b)=>Number(critiqueCount(a)>=a.goal)-Number(critiqueCount(b)>=b.goal)||critiqueCount(a)-critiqueCount(b)||a.at-b.at);
 return matches.map(r=>{
  const project=projectSnapshot(r.key),p=project.pages.find(x=>x.id===r.id);
  return '<div class="row"><small>'+esc(project.title)+' · '+authorLink(p.a)+' · '+esc(r.focus)+' · '+critiqueCount(r)+' of '+r.goal+' critiques</small><h3>'+esc(p.t)+'</h3><p>'+esc(r.question)+'</p>'+
   dynAction('open-feedback-page','Review this page',r.key+':'+r.id)+'</div>';
 }).join('')||'<p class="muted">No requests match this specialty.</p>';
}
function feedbackQueue(){
 modal('Needs feedback','<p class="muted">Pages with fewer critiques appear first.</p>'+
  list('Specialty','feedback-specialty',['All specialties',...focusAreas],feedbackFocus)+
  (publishable(active())?dynAction('request-feedback','Request feedback on selected page',active().id):'')+
  '<div id="feedback-rows">'+feedbackRows()+'</div>','Done',()=>{});
 $('#fields select[name="feedback-specialty"]').addEventListener('change',ev=>{
  feedbackFocus=ev.target.value;$('#feedback-rows').innerHTML=feedbackRows();
 });
}
function requestFeedback(id){
 if(dialog.open)dialog.close();
 const existing=state.feedbackRequests.find(r=>r.key===state.projectKey&&r.id===Number(id));
 modal('Request feedback on '+page(id).t,list('Specialty','focus',focusAreas,existing?.focus)+area('What question should readers answer?','question',existing?.question)+
  list('Critique goal','goal',['1','2','3','4','5'],String(existing?.goal||3)),'Post request',f=>{
   const entry={key:state.projectKey,id:Number(id),focus:f.get('focus'),question:f.get('question'),goal:Number(f.get('goal')),at:existing?.at||Date.now()};
   if(existing)Object.assign(existing,entry);else state.feedbackRequests.push(entry);
   notify('Added to Needs feedback.');
  });
}
Object.assign(handlers,{
 'follow-branch':id=>{
  const p=page(id),key=refKey(id);
  if(state.branchFollows[key]){delete state.branchFollows[key];return commit('Branch unfollowed.');}
  state.branchFollows[key]={key:state.projectKey,id:p.id,title:p.t,project:state.title,seen:descendantPages(p.id,allAccepted()).map(x=>x.id)};
  commit('Branch followed. New pages will appear on your writing desk.');
 },
 'resume-branch':ref=>{const [key,id]=ref.split(':');openPageRef(key,id);},
 'passage-critique':passageCritique,'edit-branch-brief':editBranchBrief,
 'feedback-queue':feedbackQueue,'request-feedback':requestFeedback,
 'open-feedback-page':ref=>{dialog.close();const [key,id]=ref.split(':');openPageRef(key,id,'review');}
});
const directoryMetadata={
 lighthouse:{tags:'Time slip, Coastal gothic',warnings:'Peril'},
 treaty:{tags:'Enemies to lovers, Slow burn',warnings:'Violence'},
 satellites:{tags:'Space opera, First contact',warnings:'Peril'},
 episode:{tags:'Alternate ending, Found family',warnings:'Spoilers'},
 milo:{tags:'Read-aloud, Adventure',warnings:''},
 orchard:{tags:'Alibi, Small town',warnings:'Peril'}
};
const words=value=>String(value||'').split(',').map(x=>x.trim()).filter(Boolean);
function directoryEntries(){
 const base=[{id:'lighthouse',name:demoTitle,genre:'Fantasy',age:'Young adult',format:'Branching story',pitch:'A warning arrives at a lighthouse, dated tomorrow.'},...sampleProjects];
 const demoIds=new Set(base.map(project=>project.id));
 for(const key of new Set([...Object.keys(state.projects),state.projectKey])){
  if(!demoIds.has(key)&&key.startsWith('project-')){
   const project=projectSnapshot(key);
   if(project?.audience==='Public')base.push({id:key,name:project.title,genre:project.genre,age:project.age,format:project.format,pitch:project.summary});
  }
 }
 return base.filter(p=>{
  const saved=projectSnapshot(p.id);
  return !saved||saved.audience==='Public'&&saved.pages.some(page=>!page.p&&visibleIn(saved,page));
 }).map(p=>{
  const saved=projectSnapshot(p.id);
  return {...p,...directoryMetadata[p.id],...(saved?{name:saved.title,genre:saved.genre,age:saved.age,format:saved.format,pitch:saved.summary,source:saved.source,fandom:saved.fandom,
   tags:saved.tags||directoryMetadata[p.id]?.tags,warnings:saved.notes||directoryMetadata[p.id]?.warnings}:{})};
 });
}
const discoveryPageSize=24;
function discoveryPager(actionName,page,total,label){
 if(total<=discoveryPageSize)return '';
 const start=page*discoveryPageSize;
 return '<nav class="actions discovery-pager" aria-label="'+label+' pages">'+
  (page>0?action(actionName,iconLabel('chevron-left','Previous'),'button',page-1):'')+
  '<span>Showing '+(start+1)+'–'+Math.min(start+discoveryPageSize,total)+' of '+total+'</span>'+
  (start+discoveryPageSize<total?action(actionName,iconLabel('chevron-right','Next'),'button',page+1):'')+'</nav>';
}
function filterDirectory(entries,f){
 return entries.filter(p=> (!f.genre||p.genre===f.genre)&&(!f.fandom||p.fandom===f.fandom)&&(!f.age||p.age===f.age)&&
  (!f.source||(p.source||'Original')===f.source)&&(!f.format||p.format===f.format)&&(!f.tag||words(p.tags).includes(f.tag))&&
  (!f.warning||!words(p.warnings).includes(f.warning))&&(!searchTerm||Object.values(p).join(' ').toLowerCase().includes(searchTerm.toLowerCase())));
}
function directorySelect(labels,key,values){
 return '<label>'+labels+'<select data-directory="'+key+'"><option value="">Any</option>'+options(values,directoryFilters[key])+'</select></label>';
}
function directory(){
 const entries=directoryEntries();
 const values=k=>[...new Set(entries.flatMap(p=>words(p[k])))].sort();
 const visible=filterDirectory(entries,directoryFilters);
 return heading('Explore','Find a story by combining the filters that matter to you.',action('search','Search projects'))+
 '<section class="panel directory-filters"><div class="panel-head"><strong>Filter stories</strong>'+action('clear-directory','Clear filters')+'</div><div class="directory-grid">'+
 [['Genre','genre'],['Fandom','fandom'],['Trope or tag','tag'],['Reading age','age'],['Format','format'],['Source','source'],['Exclude content note','warning']].map(([label,key])=>
  directorySelect(label,key,key==='source'?['Original','Fanfiction']:values({tag:'tags',warning:'warnings'}[key]||key))).join('')+
 '</div>'+(searchTerm?'<p class="note">Search for “'+esc(searchTerm)+'”</p>':'')+'<p class="report-meta">'+visible.length+' matching '+(visible.length===1?'story':'stories')+'</p></section>'+
 '<div class="cards">'+visible.map(p=>'<article class="panel room">'+pill(p.source==='Fanfiction'?'Fanfiction':p.genre)+'<h3>'+esc(p.name)+'</h3><small>'+esc(p.format)+' · '+esc(p.age)+(p.fandom?' · '+esc(p.fandom):'')+'</small>'+
 (typeof directoryAuthor==='function'?'<div class="report-meta">'+authorLink(directoryAuthor(p.id))+'</div>':'')+
 '<p>'+esc(p.pitch)+'</p><p class="report-meta">'+esc(p.tags||'')+(p.warnings?' · Content: '+esc(p.warnings):'')+'</p>'+dynAction('open-project','Open project',p.id)+'</article>').join('')+'</div>'+
 '<section class="panel" style="margin-top:16px"><h2>Genre and craft communities</h2><div class="actions">'+rooms.map(([x])=>dynAction('room',x,x)).join('')+'</div></section>';
}
views.explore=directory;
handlers['clear-directory']=()=>{directoryFilters={};searchTerm='';render();};
document.addEventListener('change',ev=>{
 const key=ev.target.dataset.directory;
 if(!key)return;
 directoryFilters[key]=ev.target.value;
 render();
 document.querySelector('[data-directory="'+key+'"]')?.focus();
});
function mapOverview(layout,options={}){
 const width=layout.width,height=layout.height;
 const p=options.page||active(), forks=options.forks||children(p.id);
 const pending=options.pending??state.pages.filter(x=>x.p===p.id&&x.tag==='In review'&&!x.hidden).length;
 const reachable=options.reachable??allAccepted().length, canOpen=options.canOpen||canProceed;
 return '<details class="map-overview"><summary>'+lucideIcon('git-branch')+' Map overview <small>'+reachable+' story pages</small></summary>'+
 '<div class="overview-content"><div><svg class="overview-svg" viewBox="0 0 '+width+' '+height+'" role="img" aria-label="Overview of expanded branches; highlighted rectangle is the visible map area">'+
 layout.edges.map(mapEdge).join('')+layout.nodes.map(n=>'<rect class="overview-node '+(n.p.id===p.id?'current':layout.pathIds.has(n.p.id)?'route':'')+'" x="'+(n.x-mapCard.width/2)+'" y="'+n.y+'" width="'+mapCard.width+'" height="'+mapCard.height+'" rx="12"/>').join('')+
 '<rect id="overview-window" fill="none" stroke="currentColor" vector-effect="non-scaling-stroke" stroke-width="2" x="0" y="0" width="0" height="0"/></svg>'+
 '<small>Click or tap the overview to pan. The map shows expanded branches.</small></div>'+
 '<div><strong>Directly after this page</strong><p class="report-meta">'+(options.page?forks.length+' published':forks.filter(canOpen).length+' open')+' · '+pending+' awaiting review'+
 (options.page?'':' · '+forks.filter(x=>x.tag==='Ending').length+' endings')+'</p>'+
 (forks.length?'<label>Jump to a continuation<select id="overview-jump"><option value="">Choose a page</option>'+forks.map(x=>'<option value="'+x.id+'">'+esc(x.t)+
  (options.page?'':' · '+esc(x.tag==='Ending'?'Ending':canOpen(x)?'Open':'Closed'))+'</option>').join('')+'</select></label>':'<small>No approved continuations yet.</small>')+
 (pending?dynAction(options.panelAction||'map-panel-mode','See pages awaiting review','review'):'')+'</div></div></details>';
}
function drawOverviewWindow(){
 const map=mapElements(), rect=$('#overview-window');
 if(!map||!rect)return;
 const {viewport,stage}=map, z=Number(stage.dataset.zoom)||1;
 rect.setAttribute('x',Math.max(0,(viewport.scrollLeft-Number(stage.dataset.offset||0))/z));
 rect.setAttribute('y',viewport.scrollTop/z);
 rect.setAttribute('width',Math.min(Number(stage.dataset.width),viewport.clientWidth/z));
 rect.setAttribute('height',Math.min(Number(stage.dataset.height),viewport.clientHeight/z));
}
let overviewOpen=false;
const beforeWorkflowRender=render;
render=function(){
 const previous=$('.map-overview');
 if(previous)overviewOpen=previous.open;
 beforeWorkflowRender();
 mountMapOverview(overviewOpen,selectMapPage);
};
function mountMapOverview(open,selectPage){
 const overview=$('.map-overview'), map=mapElements();
 if(!overview||!map)return;
 overview.open=open;
 overview.addEventListener('toggle',drawOverviewWindow);
 map.viewport.addEventListener('scroll',drawOverviewWindow,{passive:true});
 const svg=overview.querySelector('.overview-svg');
 svg.addEventListener('click',ev=>{
  const matrix=svg.getScreenCTM();
  if(!matrix)return;
  const point=new DOMPoint(ev.clientX,ev.clientY).matrixTransform(matrix.inverse());
  const z=Number(map.stage.dataset.zoom)||1;
  map.viewport.scrollLeft=point.x*z+Number(map.stage.dataset.offset||0)-map.viewport.clientWidth/2;
  map.viewport.scrollTop=point.y*z-map.viewport.clientHeight/2;
 });
 $('#overview-jump')?.addEventListener('change',ev=>{if(ev.target.value)selectPage(ev.target.value);});
 drawOverviewWindow();
}
const originalZoom=applyMapZoom;
applyMapZoom=function(...args){originalZoom(...args);drawOverviewWindow();};
function editionChecks(path){
 const findings=[];
 for(const p of path){
  const rights=rightsFor(p);
  if(!rights.edition)findings.push({page:p.t,text:'PDF / ebook permission is missing',blocking:true});
  if(!String(p.rightsOwner||p.a||'').trim())findings.push({page:p.t,text:'Author or rights-holder credit is missing',blocking:true});
  if(p.image&&!p.imageHidden&&!String(p.illustrator||'').trim())findings.push({page:p.t,text:'Illustrator credit is missing',blocking:true});
  if(!rights.audio)findings.push({page:p.t,text:'Audiobook permission is missing',blocking:false});
 }
 return findings;
}
function editionPreview(path){
 const issues=editionChecks(path);
 return '<div class="edition-preview"><h3>Edition preview</h3><ol>'+path.map(p=>'<li>'+esc(p.t)+' · '+(p.a?authorLink(p.a):'Credit missing')+
  (p.illustrator?' · Art by '+authorLink(p.illustrator):'')+' · Revision '+(p.revision||1)+'</li>').join('')+'</ol>'+
 (issues.length?'<ul>'+issues.map(i=>'<li><strong>'+esc(i.page)+'</strong> · '+esc(i.text)+(i.blocking?'':' (PDF can still be saved)')+'</li>').join('')+'</ul>':
 '<p class="note">Credits, edition permissions, and audiobook permissions are ready.</p>')+'</div>';
}
handlers.edition=()=>{
 const pages=allAccepted();
 if(!pages.length)return notify('Add a visible story page first.');
 const preferred=featuredTrail(page(1)).filter(publishable).at(-1)||pages[0];
 modal('Preview a path edition',input('Edition title','title',state.title)+
  '<label>Last page<select name="endpoint">'+pages.map(p=>'<option value="'+p.id+'" '+(p.id===preferred.id?'selected':'')+'>'+esc(trail(p).map(x=>x.t).join(' / '))+'</option>').join('')+'</select></label>'+
  '<div id="edition-preflight">'+editionPreview(trail(preferred))+'</div>'+
  '<label><input type="checkbox" style="width:auto" required> I have reviewed the credits and permissions.</label>','Save credited edition',f=>{
   const path=trail(page(f.get('endpoint')));
   if(editionChecks(path).some(x=>x.blocking))throw Error('Resolve the missing credits or edition permissions before saving.');
   state.editions.push({title:f.get('title'),byline:state.manuscriptByline||'',path:structuredClone(path).map(p=>p.imageHidden?{...p,image:''}:p)});
   notify('Edition saved with the previewed pages and credits.');
  });
 $('#fields select[name="endpoint"]').addEventListener('change',ev=>{
  $('#edition-preflight').innerHTML=editionPreview(trail(page(ev.target.value)));
 });
};
render();
