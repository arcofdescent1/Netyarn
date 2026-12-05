'use strict';

let sharedMapContext=null, sharedMapStudioReturn=null, sharedMapFocus=false, sharedPendingResume=null;
function sharedMapModel(project,key){
 const published=project.pages.filter(page=>page.status==='published'&&!page.hidden).map(page=>({
  ...page,p:page.parent,t:page.title,a:page.authorName+(page.authorHandle?' · @'+page.authorHandle:''),rating:page.rating||{average:0,count:0,mine:0}
 }));
 const root=published.find(page=>!page.p);
 if(!root)return null;
 const children=new Map(), pages=new Map();
 for(const page of published){
  if(!children.has(page.p))children.set(page.p,[]);
  children.get(page.p).push(page);
 }
 const stack=[root];
 while(stack.length){
  const page=stack.pop();
  if(pages.has(page.id))continue;
  pages.set(page.id,page);
  for(const child of children.get(page.id)||[])stack.push(child);
 }
 return {project,key,root,children,pages};
}
function sharedMapPath(context,selected){
 const result=[];
 for(let page=selected;page;page=context.pages.get(page.p))result.push(page);
 return result.reverse();
}
function sharedMapDetail(context,page,mode){
 const {project,children}=context;
 const pending=project.staff?project.pages.filter(item=>item.parent===page.id&&item.status==='pending'&&!item.hidden):[];
 const writer=!project.archived&&['owner','steward','contributor'].includes(project.role);
 const tabs=[['read','Read','book-open'],['review','Review','clipboard-list'],['continue','Continue','plus']];
 let content;
 if(mode==='review'){
  content='<div class="row"><h3>Page ratings</h3><p>'+esc(page.rating.count?String(page.rating.average)+' out of 5 · '+page.rating.count+' ratings':'No ratings yet')+'</p>'+
   (project.member&&!project.archived?'<form data-shared-form="rate" data-project="'+project.id+'" data-page="'+page.id+'">'+
    list('Your rating','stars',['1','2','3','4','5'],String(page.rating.mine||5))+sharedButton('Save rating','star')+'</form>':'')+'</div>'+
   '<div class="row"><h3>Critiques</h3>'+sharedCritiques(project,page)+(project.critiques.some(item=>item.page===page.id)?'':'<p class="muted">No critiques yet.</p>')+'</div>'+
   sharedRevisionControls(project,page)+sharedSuggestionCards(project,page)+
   (!sharedStaging&&page.author!==sharedAccount.id?'<details class="row"><summary>Report this page</summary><form data-shared-form="report" data-project="'+project.id+'" data-page="'+page.id+'" data-keep-map>'+
    area('Reason','reason')+sharedButton('Send report','flag')+'</form></details>':'')+
   (pending.length&&!project.archived?'<div class="row"><h3>Awaiting review</h3>'+pending.map(item=>
    '<details class="row"><summary>'+esc(item.title)+'</summary>'+sharedPendingReview(project,item)+'</details>').join('')+'</div>':'');
 }else if(mode==='continue'){
  const next=children.get(page.id)||[];
  const draft=project.drafts.find(draft=>draft.parent===page.id&&!draft.revision_of);
  content='<p class="muted">A continuation starts after this page. Submissions appear in the review queue before joining the map.</p>'+
   (writer?sharedAction(sharedPath(project.id,'draft')+'/'+page.id,draft?'Continue your draft':'Draft a continuation','plus','button primary'):
    '<p class="note">'+(project.archived?'This community is archived.':'Your project role can read this page.')+'</p>')+
   '<div class="row"><h3>Direct continuations</h3>'+next.slice(0,mapColumns).map(item=>dynAction('shared-map-select',item.t,item.id,'choice')).join('')+
   (next.length>mapColumns?'<small>Use the continuation range on the map to browse the rest.</small>':'')+
   (!next.length?'<p class="muted">No published continuations yet.</p>':'')+'</div>';
 }else{
  content=sharedManuscript(page,'shared-map')+sharedRevisionControls(project,page)+sharedEditionRights(project,page)+hostedSiteReport(project,page);
 }
 return '<aside class="panel map-detail" id="page-detail" tabindex="-1">'+
  '<div class="map-panel-heading"><small>SELECTED PAGE</small><h3>'+esc(page.t)+'</h3><p class="muted">'+esc(page.a)+' · Revision '+page.version+'</p></div>'+
  '<nav class="map-panel-tabs" aria-label="Selected page actions">'+tabs.map(([id,label,icon])=>
   '<button class="button" data-action="shared-map-panel" data-id="'+id+'" aria-pressed="'+(mode===id)+'">'+iconLabel(icon,label)+'</button>').join('')+
  '</nav><div class="map-detail-body">'+content+'</div></aside>';
}
function sharedMapMarkup(context){
 const {project,key,root,pages,children}=context,m=mapState(key);
 const selected=pages.get(m.selected)||root;
 if(!m.selected||!pages.has(m.selected)){m.selected=selected.id;m.open.add(root.id);m.center=true;}
 const mode=m.panelMode||'read';
 const layout=mapLayout(selected,m,{root,children,path:sharedMapPath(context,selected)});
 const pending=project.staff?project.pages.filter(p=>p.parent===selected.id&&p.status==='pending'&&!p.hidden).length:0;
 return '<div class="story-map-workspace" data-shared-story-map><section class="panel map-panel">'+
  '<header class="map-workspace-header"><div><h2>Story map</h2><div class="map-project-meta"><p>'+esc(project.title)+'</p>'+
  '<span class="pill">'+esc(project.audience)+'</span></div></div>'+
  '<div class="map-view-actions">'+action('shared-map-search','Jump to page','button map-search-control')+
  '<div class="map-view-switch" role="group" aria-label="Story view"><span aria-current="true">'+iconLabel('git-fork','Map')+'</span>'+
   sharedAction(sharedPath(project.id,'list'),'Branch list','list')+'</div>'+
  '<div class="map-mode-actions">'+
   mapIconButton('shared-map-fullscreen',m.fullscreen?'minimize':'maximize',m.fullscreen?'Exit full screen':'Full-screen map')+'</div></div></header>'+
  '<div class="map-path-row">'+mapCrumbs(layout.path,'shared-map-select')+'<div class="map-path-actions">'+
   action('shared-map-reset','Collapse to path','button map-quiet-control')+'</div></div>'+
  mapCanvas(layout,{shared:true,key,selected:selected.id})+
  mapOverview(layout,{page:selected,forks:children.get(selected.id)||[],pending,reachable:pages.size,panelAction:'shared-map-panel'})+
  '<div class="map-caption"><span><i></i> Your path</span><span><i></i> Selected page</span><span><small>Drag to pan · Ctrl + scroll to zoom</small></span>'+
  '<div class="actions">'+action('branch-detail-jump','Selected page details')+'</div></div></section>'+sharedMapDetail(context,selected,mode)+'</div>';
}
function sharedVisualStory(project){
 const key='shared:'+sharedAccount.id+':'+project.id;
 const context=sharedMapModel(project,key);
 if(context&&sharedPendingResume?.account===sharedAccount.id&&sharedPendingResume.project===project.id){
  const position=sharedPendingResume.position;
  if(context.pages.has(position.selected))mapStates.set(key,{...position,open:new Set(position.open),groups:new Map(position.groups),center:false});
  sharedPendingResume=null;
 }
 sharedMapContext=context;
 return context?sharedMapMarkup(context):sharedStory(project);
}
let sharedMapSync=Promise.resolve();
function captureSharedMap(sync=false){
 const viewport=$('[data-shared-map]');
 if(!viewport||!sharedMapContext||viewport.dataset.project!==sharedMapContext.key)return;
 const m=mapState(sharedMapContext.key);
 saveMapPosition(viewport);
 m.overview=Boolean($('.map-overview')?.open);
 m.panelScroll=$('.map-detail-body')?.scrollTop||0;
 if(!sharedAccount)return;
 const project=sharedMapContext.project.id;
 try{localStorage.setItem('netyarn-last-shared-map:'+sharedAccount.id,JSON.stringify({
  id:project,page:sharedMapContext.pages.get(m.selected)?.title||'',updated:Date.now()
 }));}catch{}
 if(sync&&m.selected){
  const {selected,zoom,scroll,fullscreen}=m;
  const account=sharedAccount.id;
  const position={selected,zoom,scroll,fullscreen,open:[...m.open].filter(id=>typeof id==='string'),groups:[...m.groups]};
  sharedMapSync=sharedMapSync.then(()=>sharedAccount?.id===account&&discoveryApi('resume',{project,position})).catch(()=>{});
 }
}
function mountSharedStoryMap(){
 const viewport=$('[data-shared-map]');
 if(!viewport||!sharedMapContext)return;
 const m=mapState(sharedMapContext.key);
 document.body.classList.toggle('map-fullscreen',m.fullscreen);
 mountMap();
 mountMapOverview(m.overview===true,selectSharedMapPage);
 const panel=$('.map-detail-body');
 if(panel)panel.scrollTop=m.panelScroll||0;
 captureSharedMap();
 if(sharedMapFocus){
  sharedMapFocus=false;
  $('.map-panel-tabs [aria-pressed="true"]')?.focus({preventScroll:true});
 }
}
function redrawSharedMap(){
 const wrapper=$('[data-shared-story-map]');
 if(!wrapper||!sharedMapContext)return;
 wrapper.outerHTML=sharedMapMarkup(sharedMapContext);
 mountSharedStoryMap();
}
function selectSharedMapPage(id,mode){
 if(!sharedMapContext?.pages.has(id))return;
 captureSharedMap();
 const m=mapState(sharedMapContext.key);
 m.selected=id;m.open.add(id);m.center=true;m.panelScroll=0;
 if(mode)m.panelMode=mode;
 redrawSharedMap();
 if(mode)$('[data-action="shared-map-panel"][data-id="'+mode+'"]')?.focus({preventScroll:true});
 else focusMapButton(id,'map-page');
}
function changeSharedMapBranch(id,change,focus){
 if(!sharedMapContext?.pages.has(id))return;
 captureSharedMap();
 const m=mapState(sharedMapContext.key),old=mapNodeOffset(id);
 change(m);
 redrawSharedMap();
 const next=mapNodeOffset(id),viewport=$('[data-shared-map]');
 if(old&&next&&viewport){
  viewport.scrollLeft+=next.x-old.x;
  viewport.scrollTop+=next.y-old.y;
  saveMapPosition(viewport);
 }
 focusMapButton(id,focus);
}
function jumpSharedMapRange(id,group){
 if(!Number.isInteger(group)||group<0)return;
 changeSharedMapBranch(id,m=>m.groups.set(id,group),'map-range');
}
function openSharedMapSearch(){
 const context=sharedMapContext;
 if(!context)return;
 modal('Jump to a shared page','<label>Search by title or author<input type="search" id="shared-map-query"></label>'+
  '<div id="shared-map-search-results"></div>','Done',()=>{});
 const field=$('#shared-map-query');
 function update(){
  const query=field.value.trim().toLowerCase();
  const hits=[...context.pages.values()].filter(page=>[page.t,page.a].some(value=>String(value).toLowerCase().includes(query)));
  $('#shared-map-search-results').innerHTML='<p role="status">'+hits.length+' published '+(hits.length===1?'page':'pages')+'</p>'+
   hits.slice(0,16).map(page=>'<div class="row">'+dynAction('shared-map-search-pick',page.t,page.id)+
    '<small> '+esc(page.a)+'</small></div>').join('')+(hits.length>16?'<p class="muted">Narrow your search to see later results.</p>':'');
 }
 field.addEventListener('input',update);update();field.focus();
}
function sharedMapBeforeRoute(){
 if(sharedMapStudioReturn?.href!==location.hash)sharedMapStudioReturn=null;
 const viewport=$('[data-shared-map]');
 if(!viewport||!sharedMapContext)return;
 captureSharedMap(true);
 const [section,id,tab]=sharedArgs();
 if(section==='inbox')sharedInboxReturn={account:sharedAccount?.id,href:sharedPath(sharedMapContext.project.id)};
 if(section==='project'&&id===sharedMapContext.project.id&&['draft','edit-draft','revise'].includes(tab)){
  sharedMapStudioReturn={project:id,account:sharedAccount?.id,href:location.hash};
 }
}
Object.assign(handlers,{
 'shared-map-select':selectSharedMapPage,
 'shared-map-rate':id=>selectSharedMapPage(id,'review'),
 'shared-map-panel':mode=>{
  if(!['read','review','continue'].includes(mode)||!sharedMapContext)return;
  captureSharedMap();
  const m=mapState(sharedMapContext.key);m.panelMode=mode;m.panelScroll=0;
  redrawSharedMap();
  $('[data-action="shared-map-panel"][data-id="'+mode+'"]')?.focus({preventScroll:true});
 },
 'shared-map-toggle':id=>changeSharedMapBranch(id,m=>{
  if(!m.open.delete(id))m.open.add(id);
  else if(sharedMapPath(sharedMapContext,sharedMapContext.pages.get(m.selected)).slice(0,-1).some(page=>page.id===id))m.selected=id;
 },'map-toggle'),
 'shared-map-group':value=>{const [id,group]=value.split(':');jumpSharedMapRange(id,Number(group));},
 'shared-map-reset':()=>{
  if(!sharedMapContext)return;
  captureSharedMap();
  const m=mapState(sharedMapContext.key);m.open.clear();m.groups.clear();m.center=true;redrawSharedMap();
  $('[data-action="shared-map-reset"]')?.focus({preventScroll:true});
 },
 'shared-map-fullscreen':()=>{
  if(!sharedMapContext)return;
  captureSharedMap();
  const m=mapState(sharedMapContext.key);m.fullscreen=!m.fullscreen;redrawSharedMap();
  $('[data-action="shared-map-fullscreen"]')?.focus({preventScroll:true});
 },
 'shared-map-search':openSharedMapSearch,
 'shared-map-search-pick':id=>{dialog.close();selectSharedMapPage(id);}
});
document.addEventListener('change',event=>{
 const select=event.target;
 if(!select.closest('[data-shared-story-map]'))return;
 if(select.matches('.map-range'))jumpSharedMapRange(select.dataset.parent,Number(select.value));
 if(select.matches('.map-ancestors')&&select.value)selectSharedMapPage(select.value);
});
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&$('[data-shared-map]')&&mapState(sharedMapContext.key).fullscreen&&!dialog.open&&!studioDialog.open)handlers['shared-map-fullscreen']();
});
