'use strict';

const mapColumns=7;
const mapCard={width:216,height:132,gap:36,row:189,padding:32};
const mapStates=new Map();
let treeDisplay='map';
let inboxMapReturn=null, focusReturnedMap=false;
let mapPanelMode='read';
let mapSaveTimer;
function mapState(key=state.projectKey){
 if(!mapStates.has(key)){
  let saved;
  try{saved=JSON.parse(localStorage.getItem('netyarn-story-map:'+key));}catch{}
  const scroll=saved?.scroll;
  mapStates.set(key,{
   open:new Set(Array.isArray(saved?.open)?saved.open:[1]),
   groups:new Map(Array.isArray(saved?.groups)?saved.groups.filter(pair=>Array.isArray(pair)&&pair.length===2):[]),
   zoom:Number.isFinite(saved?.zoom)?Math.min(2,Math.max(.15,saved.zoom)):1,
   selected:Number.isInteger(saved?.selected)||typeof saved?.selected==='string'?saved.selected:null,
   fullscreen:saved?.fullscreen===true,
   scroll:Number.isFinite(scroll?.x)&&Number.isFinite(scroll?.y)?scroll:null,
   center:!scroll
  });
 }
 return mapStates.get(key);
}
function saveMapPosition(viewport){
 const key=viewport?.dataset.project;
 if(!key)return;
 const m=mapState(key);
 m.scroll={x:viewport.scrollLeft,y:viewport.scrollTop};
 m.selected=viewport.dataset.sharedMap!==undefined?viewport.dataset.selected:Number(viewport.dataset.selected);
 const {selected,zoom,scroll,fullscreen}=m;
 try{
  localStorage.setItem('netyarn-story-map:'+key,JSON.stringify({selected,zoom,scroll,fullscreen,open:[...m.open],groups:[...m.groups]}));
  if(key===state.projectKey)localStorage.setItem('netyarn-last-story-map',key);
 }catch{}
}
function scheduleMapPosition(viewport){
 clearTimeout(mapSaveTimer);
 mapSaveTimer=setTimeout(()=>{if(viewport.isConnected)saveMapPosition(viewport);},150);
}
function mapChildren(){
 const indexed=new Map();
 for(const p of state.pages){
  if(!p.p||p.hidden||p.tag==='Draft seed'||p.tag==='In review'||p.tag==='Revision requested')continue;
  if(!indexed.has(p.p))indexed.set(p.p,[]);
  indexed.get(p.p).push(p);
 }
 for(const kids of indexed.values())kids.sort(branchComparator);
 return indexed;
}
function mapLayout(current,map,options={}){
 const path=options.path||trail(current);
 const pathIds=new Set(path.map(x=>x.id));
 const nextOnPath=new Map(path.slice(1).map(x=>[x.p,x.id]));
 const indexed=options.children||mapChildren();
 path.slice(0,-1).forEach(p=>map.open.add(p.id));
 let leaf=0,maxDepth=0;
 const nodes=[],edges=[];
 const stack=[{p:options.root||page(1),depth:0}];
 while(stack.length){
  const frame=stack.pop(),{p,depth}=frame;
  if(frame.node){
   const node=frame.node,below=frame.children.map(child=>child.node);
   node.x=below.length?(below[0].x+below.at(-1).x)/2:
    mapCard.padding+mapCard.width/2+leaf++*(mapCard.width+mapCard.gap);
   for(const child of below)edges.push({parent:node,child,active:pathIds.has(child.p.id)});
   continue;
  }
  const children=indexed.get(p.id)||[];
  const groups=Math.max(1,Math.ceil(children.length/mapColumns));
  const group=Math.min(Math.max(0,map.groups.get(p.id)||0),groups-1);
  const beginning=group*mapColumns;
  const open=children.length>0&&map.open.has(p.id);
  const windowed=open?children.slice(beginning,beginning+mapColumns):[];
  const pathChild=nextOnPath.get(p.id);
  const pinned=open&&!windowed.some(x=>x.id===pathChild)&&children.find(x=>x.id===pathChild);
  if(pinned)windowed.push(pinned);
  maxDepth=Math.max(maxDepth,depth);
  const node={p,y:mapCard.padding+depth*mapCard.row,open,total:children.length,group,groups,beginning,pinned};
  nodes.push(node);
  frame.node=node;
  frame.children=windowed.map(child=>({p:child,depth:depth+1}));
  stack.push(frame,...frame.children.slice().reverse());
 }
 return {nodes,edges,path,pathIds,width:mapCard.padding*2+leaf*mapCard.width+(leaf-1)*mapCard.gap,
  height:mapCard.padding*2+maxDepth*mapCard.row+mapCard.height};
}
function mapEdge({parent,child,active:highlight}){
 const y=parent.y+mapCard.height-1,end=child.y+1,bend=y+(end-y)*.54;
 return '<path class="'+(highlight?'visual-edge active':'visual-edge')+'" d="M '+parent.x+' '+y+' C '+parent.x+' '+bend+' '+child.x+' '+bend+' '+child.x+' '+end+'"/>';
}
function mapNode(n,layout,options={}){
 const {p,x,y,total,open,group,groups,beginning,pinned}=n;
 const current=p.id===layout.path.at(-1).id, onPath=layout.pathIds.has(p.id);
 const title=esc(p.t), label=p.p?(p.tag==='Featured'?'Featured page':p.a):'Story seed';
 const prefix=options.shared?'shared-map':'map';
 let controls='';
 if(total){
  const count=total+' '+(total===1?'continuation':'continuations');
  const toggleLabel=(open?'Hide ':'Show ')+count+' from '+title;
  controls='<button class="map-toggle" data-action="'+prefix+'-toggle" data-id="'+p.id+'" aria-expanded="'+open+'" aria-label="'+toggleLabel+'" title="'+toggleLabel+'">'+
   lucideIcon(open?'chevron-up':'chevron-down')+'</button>';
 }
 const score=options.shared?p.rating:getScore(p);
 const ratingLabel=score.count?'Rated '+score.average+' out of 5 from '+score.count+' '+(score.count===1?'rating':'ratings')+'. Open review panel.':'No ratings yet. Open review panel to rate this page.';
 controls+='<button class="map-rating" data-action="'+prefix+'-rate" data-id="'+p.id+'" aria-label="'+ratingLabel+'" title="'+ratingLabel+'">'+
  lucideIcon('star')+' <span>'+(score.count?score.average:'Unrated')+'</span></button>';
 if(!total){
  const ending=p.tag==='Ending';
  const status=ending?'Ending — this path is marked complete':'No continuations yet';
  controls+='<span class="map-leaf-status" role="img" aria-label="'+status+'" title="'+status+'">'+
   lucideIcon(ending?'book-check':'git-branch')+'</span>';
 }
 if(open&&groups>1){
   controls+='<div class="map-groups" aria-label="Continuation groups for '+title+'">'+
    '<button data-action="'+prefix+'-group" data-id="'+p.id+':'+(group-1)+'" aria-label="Previous continuations for '+title+'" '+(group===0?'disabled':'')+'>'+lucideIcon('chevron-left')+'</button>'+
    '<select class="map-range" data-parent="'+p.id+'" aria-label="Continuation range for '+title+' ('+total+' total)" title="Jump to a continuation range · '+total+' total">'+
    continuationRanges(total,mapColumns,group,true)+'</select>'+
    '<button data-action="'+prefix+'-group" data-id="'+p.id+':'+(group+1)+'" aria-label="Next continuations for '+title+'" '+(group+1===groups?'disabled':'')+'>'+lucideIcon('chevron-right')+'</button></div>';
 }
 return '<article class="visual-node '+(onPath?'on-route ':'')+(current?'selected':'')+'" style="left:'+(x-mapCard.width/2)+'px;top:'+y+'px" data-map-node="'+p.id+'">'+
  '<div class="map-page-byline"><small>'+lucideIcon(p.p?'book-open':'git-fork')+(!p.p||p.tag==='Featured'?esc(label)+' · ':'')+(options.shared?esc(p.a):authorLink(p.a))+'</small></div>'+
  '<button class="map-page" data-action="'+prefix+'-select" data-id="'+p.id+'" '+(current?'aria-current="location"':'')+' title="Open '+title+' in the page panel"><strong>'+title+'</strong></button>'+
  '<div class="map-node-actions">'+controls+'</div>'+(pinned?'<span class="map-pinned" title="The selected path stays visible outside this range">+ selected path</span>':'')+'</article>';
}
function mapCrumbs(path,selectAction='map-select'){
 const compact=path.length>8,visible=compact?[path[0],...path.slice(-4)]:path;
 return '<nav class="pathbar map-breadcrumb" aria-label="Selected story path">'+visible.map((p,i)=>
  (i?lucideIcon('chevron-right'):'')+
  (compact&&i===1?'<select class="map-ancestors" aria-label="Earlier pages on the selected path" title="Jump to an earlier page"><option value="">'+(path.length-5)+' earlier pages</option>'+
   path.slice(1,-4).map(ancestor=>'<option value="'+ancestor.id+'">'+esc(ancestor.t)+'</option>').join('')+'</select>'+lucideIcon('chevron-right'):'')+
  (p===path.at(-1)?'<span aria-current="location">'+esc(p.t)+'</span>':dynAction(selectAction,p.p?p.t:'Seed · '+p.t,p.id))).join('')+'</nav>';
}
function mapIconButton(key,icon,label){
 return '<button type="button" class="map-icon-control" data-action="'+key+'" title="'+label+'" aria-label="'+label+'">'+lucideIcon(icon)+'</button>';
}
function selectedPagePanel(p){
 const pending=state.pages.filter(x=>x.p===p.id&&x.tag==='In review'&&!x.hidden);
 const tabs=[['read','Read','book-open'],['review','Review','clipboard-list'],['continue','Continue','plus']];
 const header='<div class="map-panel-heading"><small>SELECTED PAGE</small><h3>'+esc(p.t)+'</h3><p class="muted">'+authorLink(p.a)+' · Revision '+(p.revision||1)+'</p></div>'+
 '<nav class="map-panel-tabs" aria-label="Selected page actions">'+tabs.map(([mode,label,icon])=>'<button class="button" data-action="map-panel-mode" data-id="'+mode+'" aria-pressed="'+(mapPanelMode===mode)+'">'+iconLabel(icon,label)+'</button>').join('')+'</nav>';
 let content;
 if(mapPanelMode==='review'){
  content=rating(p)+'<div class="actions">'+dynAction('feedback','Give critique',p.id)+dynAction('suggest-edits','Suggest edits',p.id)+dynAction('report','Report page',p.id)+'</div>'+
   '<details class="row"><summary>Steward tools</summary><div class="actions">'+
   (p.p?dynAction('feature',p.tag==='Featured'?'Remove feature':'Feature this path',p.id):'')+
   dynAction('toggle-open',p.closed?'Reopen for writing':'Close to continuations',p.id)+'</div></details>'+
   '<div class="row"><h3>Critiques</h3>'+(comments(p)||'<p class="muted">No critiques yet.</p>')+'</div>'+trackChanges(p);
 }else if(mapPanelMode==='continue'){
  content=(typeof branchContext==='function'?branchContext(p,true):'')+'<p class="muted">A continuation starts directly after this page and goes to the review queue.</p>'+
   (canProceed(p)?dynAction('contribute','Draft a continuation',p.id,'button primary'):'<p class="note">This page is closed to continuations.</p>')+
   '<div class="row"><h3>Direct continuations</h3>'+children(p.id).slice(0,7).map(x=>dynAction('map-select',x.t,x.id,'choice')).join('')+
   (children(p.id).length>7?'<small>Use the map’s continuation controls to see the rest.</small>':'')+'</div>';
 }else{
  content=(typeof passageTools==='function'?passageTools(p):'')+pageBody(p)+'<div class="actions">'+(p.p?dynAction('vote',state.ratings[p.id]?'Path vote added':'Vote for this path',p.id):'')+link('read','Open reader')+
   (typeof studioEditButton==='function'?studioEditButton(p):'')+'</div>';
 }
 if(pending.length)content+='<div class="row"><h3>Awaiting review</h3>'+pending.map(x=>
  '<details class="row"><summary>'+esc(x.t)+'</summary><p class="report-meta">By '+authorLink(x.a)+'</p>'+pageBody(x)+
  '<div class="actions">'+dynAction('feedback','Give critique',x.id)+dynAction('approve','Approve to tree',x.id,'button primary')+dynAction('revision','Request revision',x.id)+'</div></details>').join('')+'</div>';
 return '<aside class="panel map-detail" id="page-detail" tabindex="-1">'+header+
  (typeof branchPanelTools==='function'?branchPanelTools(p):'')+'<div class="map-detail-body">'+content+'</div></aside>';
}
function visualMap(){
 const p=active();
 if(!publishable(p))return branchBrowser();
 const m=mapState(),layout=mapLayout(p,m),mapFullscreen=m.fullscreen;
 return '<div class="story-map-workspace"><section class="panel map-panel"><header class="map-workspace-header"><div><h2>Story map</h2><div class="map-project-meta"><p>'+esc(state.title)+'</p>'+
 (typeof projectAccessButton==='function'?projectAccessButton():'')+'</div></div>'+
 '<div class="map-view-actions">'+action('branch-search','Jump to page','button map-search-control')+
 '<div class="map-view-switch" role="group" aria-label="Story view"><span aria-current="true">'+iconLabel('git-fork','Map')+'</span>'+action('map-display','Branch list','button')+'</div>'+
 '<div class="map-mode-actions">'+
 mapIconButton('map-fullscreen',mapFullscreen?'minimize':'maximize',mapFullscreen?'Exit full screen':'Full-screen map')+'</div></div></header>'+
 '<div class="map-path-row">'+mapCrumbs(layout.path)+'<div class="map-path-actions">'+
 action('map-reset','Collapse to path','button map-quiet-control')+
 (!state.projectKey.startsWith('wide-story')?'<details class="map-more"><summary class="button">More</summary><div>'+action('wide-demo','Try a 100-branch story')+'</div></details>':'')+'</div></div>'+
 mapCanvas(layout)+
 (typeof mapOverview==='function'?mapOverview(layout):'')+
 '<div class="map-caption"><span><i></i> Your path</span><span><i></i> Selected page</span><span>'+lucideIcon('chevron-down')+' Show continuations</span><small>Drag to pan · Ctrl + scroll to zoom</small><div class="actions">'+action('branch-detail-jump','Selected page details')+'</div></div></section>'+
 selectedPagePanel(p)+'</div>';
}
function mapCanvas(layout,options={}){
 return '<div class="map-canvas"><div class="map-floating-controls" role="group" aria-label="Map controls">'+
 '<div class="map-zoom-controls" role="group" aria-label="Zoom">'+mapIconButton('map-zoom-out','minus','Zoom out')+
 '<output id="map-zoom-label" aria-live="polite">100%</output>'+mapIconButton('map-zoom-in','plus','Zoom in')+'</div>'+
 mapIconButton('map-fit','maximize','Fit map')+mapIconButton('map-center','locate','Find selected page')+'</div>'+
 '<div class="map-viewport" id="map-viewport" tabindex="0" role="region" aria-label="Zoomable story map"'+
 (options.shared?' data-shared-map data-project="'+esc(options.key)+'" data-selected="'+esc(options.selected)+'"':'')+'>'+
 '<div id="map-scroll-area" class="map-scroll-area"><div id="map-stage" class="map-stage" style="--map-card-width:'+mapCard.width+'px;--map-card-height:'+mapCard.height+'px" data-width="'+layout.width+'" data-height="'+layout.height+'">'+
 '<svg class="map-lines" aria-hidden="true" width="'+layout.width+'" height="'+layout.height+'" viewBox="0 0 '+layout.width+' '+layout.height+'">'+
 layout.edges.filter(e=>!e.active).map(mapEdge).join('')+layout.edges.filter(e=>e.active).map(mapEdge).join('')+'</svg>'+
 layout.nodes.map(n=>mapNode(n,layout,options)).join('')+'</div></div></div></div>';
}
function mapElements(){
 const viewport=$('#map-viewport'),stage=$('#map-stage'),area=$('#map-scroll-area');
 return viewport&&stage&&area?{viewport,stage,area}:null;
}
function applyMapZoom(value,anchor,remember=true){
 const elements=mapElements();
 if(!elements)return;
 const {viewport,stage,area}=elements,m=mapState(viewport.dataset.project);
 const previous=Number(stage.dataset.zoom)||m.zoom;
 const zoom=Math.min(2,Math.max(.15,value));
 const width=Number(stage.dataset.width),height=Number(stage.dataset.height);
 const x=anchor?.x??viewport.clientWidth/2,y=anchor?.y??viewport.clientHeight/2;
 const oldOffset=Number(stage.dataset.offset)||0;
 const worldX=(viewport.scrollLeft+x-oldOffset)/previous,worldY=(viewport.scrollTop+y)/previous;
 const offset=Math.max(0,(viewport.clientWidth-width*zoom)/2);
 m.zoom=zoom;
 stage.dataset.zoom=zoom;
 stage.dataset.offset=offset;
 stage.style.width=width+'px';
 stage.style.height=height+'px';
 stage.style.transform='translateX('+offset+'px) scale('+zoom+')';
 area.style.width=Math.max(viewport.clientWidth,Math.ceil(width*zoom))+'px';
 area.style.height=Math.max(viewport.clientHeight,Math.ceil(height*zoom))+'px';
 if(remember){viewport.scrollLeft=worldX*zoom+offset-x;viewport.scrollTop=worldY*zoom-y;}
 $('#map-zoom-label').textContent=Math.round(zoom*100)+'%';
 if(remember)scheduleMapPosition(viewport);
}
function centerMapNode(id){
 const elements=mapElements();
 id??=elements?.viewport.dataset.selected||active().id;
 const node=elements?.stage.querySelector('[data-map-node="'+id+'"]');
 if(!node)return;
 const {viewport,stage}=elements;
 const z=mapState(viewport.dataset.project).zoom,offset=Number(stage.dataset.offset)||0;
 viewport.scrollLeft=offset+(node.offsetLeft+node.offsetWidth/2)*z-viewport.clientWidth/2;
 viewport.scrollTop=(node.offsetTop+node.offsetHeight/2)*z-viewport.clientHeight*.36;
}
function fitMap(){
 const elements=mapElements();
 if(!elements)return;
 const {viewport,stage}=elements;
 applyMapZoom(Math.min(1,viewport.clientWidth/Number(stage.dataset.width),viewport.clientHeight/Number(stage.dataset.height)),null,false);
 viewport.scrollLeft=0;
 viewport.scrollTop=0;
 scheduleMapPosition(viewport);
}
function mountMap(){
 const elements=mapElements();
 if(!elements)return;
 const {viewport}=elements,m=mapState(viewport.dataset.project);
 applyMapZoom(m.zoom,null,false);
 if(m.center!==false){centerMapNode();m.center=false;}
 else if(m.scroll){viewport.scrollLeft=m.scroll.x;viewport.scrollTop=m.scroll.y;}
 viewport.addEventListener('scroll',()=>scheduleMapPosition(viewport),{passive:true});
 viewport.addEventListener('wheel',event=>{
  if(!event.ctrlKey&&!event.metaKey)return;
  event.preventDefault();
  const bounds=viewport.getBoundingClientRect();
  applyMapZoom(m.zoom*Math.exp(-event.deltaY*.004),{x:event.clientX-bounds.left,y:event.clientY-bounds.top});
 },{passive:false});
 let drag=null;
 viewport.addEventListener('pointerdown',event=>{
  if(event.pointerType!=='mouse'||event.button!==0||event.target.closest('button,select,a'))return;
  drag={id:event.pointerId,x:event.clientX,y:event.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};
  viewport.setPointerCapture(event.pointerId);
  viewport.classList.add('dragging');
 });
 viewport.addEventListener('pointermove',event=>{
  if(!drag||drag.id!==event.pointerId)return;
  viewport.scrollLeft=drag.left+drag.x-event.clientX;
  viewport.scrollTop=drag.top+drag.y-event.clientY;
 });
 for(const type of ['pointerup','pointercancel','lostpointercapture'])viewport.addEventListener(type,()=>{
  drag=null;
  viewport.classList.remove('dragging');
 });
}
function focusMapButton(id,kind){
 $('.visual-node[data-map-node="'+id+'"] .'+kind)?.focus({preventScroll:true});
}
function mapNodeOffset(id){
 const node=$('.visual-node[data-map-node="'+id+'"]'), viewport=$('#map-viewport');
 if(!node||!viewport)return null;
 const card=node.getBoundingClientRect(), frame=viewport.getBoundingClientRect();
 return {x:card.left-frame.left,y:card.top-frame.top};
}
function renderAnchored(id,focus='map-toggle'){
 const old=mapNodeOffset(id);
 render();
 const next=mapNodeOffset(id),viewport=$('#map-viewport');
 if(old&&next&&viewport){
  viewport.scrollLeft+=next.x-old.x;
  viewport.scrollTop+=next.y-old.y;
  saveMapPosition(viewport);
 }
 focusMapButton(id,focus);
}
function jumpMapRange(id,group){
 if(!Number.isInteger(group)||group<0)return;
 mapState().groups.set(Number(id),group);
 renderAnchored(id,'map-range');
}
function selectMapPage(id){
 const p=page(id), m=mapState();
 if(!publishable(p))return;
 m.open.add(p.id);
 m.center=true;
 select(id,'tree');
 focusMapButton(id,'map-page');
}
function isMapWorkspace(){
 return treeDisplay==='map'&&routeFromHash()==='tree'&&publishable(active());
}
function inboxStoryMapLink(){
 return inboxMapReturn||mapState().selected?'<a class="button" href="#tree" data-action="inbox-story-map">'+iconLabel('chevron-left','Back to story map')+'</a>':'';
}
function toggleMapFullscreen(){
 const m=mapState();
 m.fullscreen=!m.fullscreen;
 render();
 $('[data-action="map-fullscreen"]')?.focus({preventScroll:true});
}
Object.assign(handlers,{
 'inbox-story-map':()=>{
  if(!inboxMapReturn)return;
  const {project,id,zoom,scroll,fullscreen}=inboxMapReturn;
  treeDisplay='map';
  if(project!==state.projectKey)switchProject(project);
  if(publishable(page(id)))state.selected=id;
  Object.assign(mapState(),{selected:active().id,zoom,scroll,fullscreen,center:false});
  focusReturnedMap=true;
 },
 'map-display':()=>{treeDisplay=treeDisplay==='map'?'list':'map';if(treeDisplay==='list')mapState().fullscreen=false;render();$('#view')?.focus({preventScroll:true});},
 'map-fullscreen':toggleMapFullscreen,
 'map-panel-mode':mode=>{mapPanelMode=mode;render();$('.map-panel-tabs [data-id="'+mode+'"]')?.focus({preventScroll:true});},
 'map-select':selectMapPage,
 'map-rate':id=>{mapPanelMode='review';selectMapPage(id);},
 'map-toggle':id=>{
  const p=page(id),m=mapState();
  if(m.open.has(p.id)){
   m.open.delete(p.id);
   if(trail(active()).slice(0,-1).some(x=>x.id===p.id))state.selected=p.id;
  }else m.open.add(p.id);
  save();renderAnchored(id);
 },
 'map-group':value=>{
  const [id,group]=value.split(':').map(Number);
  jumpMapRange(id,group);
 },
 'map-zoom-in':()=>applyMapZoom(mapState(mapElements()?.viewport.dataset.project).zoom*1.25),
 'map-zoom-out':()=>applyMapZoom(mapState(mapElements()?.viewport.dataset.project).zoom/1.25),
 'map-fit':fitMap,
 'map-center':()=>{const id=mapElements()?.viewport.dataset.selected||active().id;centerMapNode(id);focusMapButton(id,'map-page');},
 'map-reset':()=>{const m=mapState();m.open.clear();m.groups.clear();m.center=true;render();}
});
document.addEventListener('change',event=>{
 const select=event.target;
 if(select.closest('[data-shared-story-map]'))return;
 if(select.matches('.map-range'))jumpMapRange(select.dataset.parent,Number(select.value));
 if(select.matches('.map-ancestors')&&select.value)selectMapPage(select.value);
});
const jumpFromList=handlers['branch-jump'];
handlers['branch-jump']=id=>{
 if(treeDisplay==='list')return jumpFromList(id);
 dialog.close();
 selectMapPage(id);
};
const listTree=views.tree;
views.tree=()=>page(1)?.tag==='Draft seed'?blankProjectPanel():treeDisplay==='map'?visualMap():
 '<div class="actions map-list-switch">'+action('map-display','Visual map','button primary')+'</div>'+listTree();
const renderBeforeMap=render;
let mapBooting=document.readyState!=='complete';
document.addEventListener('DOMContentLoaded',()=>{
 mapBooting=false;
 if(routeFromHash()==='tree')render();
},{once:true});
render=function(){
 if(mapBooting&&routeFromHash()==='tree')return;
 const viewport=$('#map-viewport:not([data-shared-map])'),detailBody=$('.map-detail-body');
 const lastPanelTop=detailBody?.scrollTop||0,lastPanelKey=detailBody?.dataset.panel;
 if(viewport){
  saveMapPosition(viewport);
  if(location.hash==='#inbox'){
   const project=viewport.dataset.project,{selected,zoom,scroll,fullscreen}=mapState(project);
   inboxMapReturn={project,id:selected,zoom,scroll,fullscreen};
  }
 }
 if(viewport?.dataset.project!==state.projectKey&&treeDisplay==='map'&&routeFromHash()==='tree'){
  const m=mapState();
  if(!m.center&&publishable(page(m.selected)))state.selected=m.selected;
 }
 renderBeforeMap();
 document.body.classList.toggle('map-fullscreen',isMapWorkspace()&&mapState().fullscreen);
 mountMap();
 const nextViewport=$('#map-viewport'),newPanel=$('.map-detail-body');
 if(nextViewport){
  nextViewport.dataset.project=state.projectKey;
  nextViewport.dataset.selected=active().id;
  saveMapPosition(nextViewport);
 }
 if(nextViewport&&focusReturnedMap){focusReturnedMap=false;nextViewport.focus({preventScroll:true});}
 if(newPanel){
  newPanel.dataset.panel=state.projectKey+':'+active().id+':'+mapPanelMode;
  if(lastPanelKey===newPanel.dataset.panel)newPanel.scrollTop=lastPanelTop;
 }
};
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&isMapWorkspace()&&mapState().fullscreen&&!dialog.open&&!$('#quick-inbox').matches(':popover-open')&&!$('#reply-notifications').matches(':popover-open')&&!$('#writing-studio').open)toggleMapFullscreen();
});
window.addEventListener('pagehide',()=>saveMapPosition($('#map-viewport')));
window.addEventListener('resize',()=>{const map=mapElements();if(map)applyMapZoom(mapState(map.viewport.dataset.project).zoom);});
render();
