'use strict';

const batchSize=12;
let branchSort='Featured first',branchFilter='All',branchPage=0,branchQuery='';
function continuationRanges(total,size,current,showTotal=false){
 return Array.from({length:Math.ceil(total/size)},(_,i)=>
  '<option value="'+i+'"'+(i===current?' selected':'')+'>'+(i*size+1)+'–'+Math.min((i+1)*size,total)+(showTotal?' of '+total:'')+'</option>').join('');
}
function descendants(id){
 const byParent=new Map();
 for(const p of state.pages){
  if(!p.p||p.hidden||['In review','Revision requested'].includes(p.tag))continue;
  if(!byParent.has(p.p))byParent.set(p.p,[]);
  byParent.get(p.p).push(p);
 }
 const counts=new Map();
 const count=key=>{
  if(!counts.has(key)){
   const pending=[key],order=[],seen=new Set();
   while(pending.length){
    const id=pending.pop();
    if(counts.has(id)||seen.has(id))continue;
    seen.add(id);order.push(id);
    for(const child of byParent.get(id)||[])pending.push(child.id);
   }
   for(const id of order.reverse())counts.set(id,(byParent.get(id)||[]).reduce((n,x)=>n+1+(counts.get(x.id)||0),0));
  }
  return counts.get(key);
 };
 return {count,kids:byParent.get(id)||[]};
}
function branchComparator(a,b){
 if(branchSort==='Most votes')return getScore(b).votes-getScore(a).votes||a.id-b.id;
 if(branchSort==='Highest rated')return (Number(getScore(b).average)||0)-(Number(getScore(a).average)||0)||getScore(b).count-getScore(a).count||a.id-b.id;
 if(branchSort==='Newest')return b.id-a.id;
 return Number(b.tag==='Featured')-Number(a.tag==='Featured')||getScore(b).votes-getScore(a).votes||a.id-b.id;
}
function isBranchMatch(p,raw){
 const q=raw.trim().toLowerCase();
 return [p.t,p.a,p.teaser].some(s=>String(s||'').toLowerCase().includes(q));
}
function branchCard(p,counts){
 const n=counts.count(p.id), total=children(p.id).length, stats=getScore(p);
 return '<article class="branch-card"><button class="branch-card-open" data-action="branch-open" data-id="'+p.id+'"><span class="branch-title">'+esc(p.t)+'</span><span class="branch-summary">'+esc(p.teaser||p.body.slice(0,110))+'</span></button><div class="branch-meta">'+authorLink(p.a)+(stats.count?'<span>'+lucideIcon('star')+' '+stats.average+'</span>':'')+(stats.votes?'<span>'+stats.votes+' votes</span>':'')+
 (total?'<span>'+total+' next '+(total===1?'page':'pages')+' · '+n+' total below</span>':'<span>End of path</span>')+'</div>'+(p.tag==='Featured'?pill('Featured'):p.closed?pill('Closed'):'')+'</article>';
}
function branchBar(p,path){
 return '<nav class="pathbar" aria-label="Story path">'+path.map((x,i)=>i===path.length-1?'<span aria-current="location">'+esc(x.t)+'</span>':dynAction('branch-open',i===0?'Seed · '+x.t:x.t,x.id)).join(lucideIcon('chevron-right'))+'</nav>'+
 '<div class="actions">'+(p.p?dynAction('branch-open','Back to parent',p.p)+dynAction('branch-open','Back to seed',1):'')+
 action('branch-search','Jump to any page')+action('branch-detail-jump','Selected page details')+link('read','Read this path')+'</div>';
}
function branchBrowser(){
 const p=active();
 if(!publishable(p)){
  const seed=page(1);
  return '<section class="panel"><h2>Story tree</h2><p class="muted">This page is currently unavailable.</p>'+(publishable(seed)?dynAction('branch-open','Return to seed',1):link('moderation','Review moderation'))+'</section>';
 }
 const path=trail(p), counts=descendants(p.id);
 const filtered=counts.kids.filter(x=>branchFilter==='All'||(branchFilter==='Featured'&&x.tag==='Featured')||(branchFilter==='Open to writing'&&canProceed(x))||(branchFilter==='Endings'&&children(x.id).length===0)).sort(branchComparator);
 branchPage=Math.min(branchPage,Math.max(0,Math.ceil(filtered.length/batchSize)-1));
 const start=branchPage*batchSize, shown=filtered.slice(start,start+batchSize);
 const siblings=p.p?children(p.p).length:1;
 return '<section class="panel branch-header"><div class="panel-head"><div><h2>Story tree</h2><p class="muted">Follow one branch at a time. Use the path above the page list to return to any earlier fork.</p></div>'+(!state.projectKey.startsWith('wide-story')?action('wide-demo','Try a 100-branch story'):'')+'</div>'+
 branchBar(p,path)+'</section>'+
 '<div class="layout branch-layout"><section class="panel"><h2>'+ (p.p?'Next pages':'From the seed')+'</h2><p class="muted">'+esc(p.t)+'</p><div class="stats">'+stat(counts.kids.length+' direct continuations')+stat(counts.count(p.id)+' pages below')+(p.p?stat(siblings+' paths from the previous page'):'')+'</div>'+
 '<div class="branch-controls"><label>Sort<select id="branch-sort">'+options(['Featured first','Most votes','Highest rated','Newest'],branchSort)+'</select></label><label>Show<select id="branch-filter">'+options(['All','Featured','Open to writing','Endings'],branchFilter)+'</select></label></div>'+
 (shown.length?'<p class="report-meta">Showing '+(start+1)+'–'+(start+shown.length)+' of '+filtered.length+' continuations</p><div class="branch-results">'+shown.map(x=>branchCard(x,counts)).join('')+'</div>':'<p class="note">'+(counts.kids.length?'No continuations match this filter.':'This page has no continuations yet.')+'</p>')+
 (filtered.length>batchSize?'<div class="actions branch-pager">'+(branchPage>0?dynAction('branch-batch','Previous '+batchSize,branchPage-1):'')+'<label>Continuation range · '+filtered.length+' total<select id="branch-range">'+continuationRanges(filtered.length,batchSize,branchPage)+'</select></label>'+
 (start+shown.length<filtered.length?dynAction('branch-batch','Next '+Math.min(batchSize,filtered.length-start-shown.length),branchPage+1):'')+'</div>':'')+'</section>'+
 '<aside class="panel branch-detail" id="page-detail" tabindex="-1">'+detail(p)+'</aside></div>';
}
function openBranch(id){
 branchPage=0;branchFilter='All';select(id,'tree');
 if(location.hash==='#tree')$('#branch-sort')?.focus({preventScroll:true});
}
function branchSearch(){
 modal('Jump to any page','<label>Search title, author, or teaser<input id="branch-search" value="'+esc(branchQuery)+'"></label><div id="branch-search-results"></div>','Done',()=>{});
 showMatches();
 $('#branch-search').addEventListener('input',ev=>{branchQuery=ev.target.value;showMatches();});
}
function showMatches(){
 const hits=allAccepted().filter(p=>isBranchMatch(p,branchQuery));
 $('#branch-search-results').innerHTML='<p class="report-meta">'+hits.length+' matches'+(hits.length>12?' · Showing the first 12. Refine your search to narrow the list.':'')+'</p>'+
 hits.slice(0,12).map(p=>'<div class="row">'+dynAction('branch-jump',p.t,p.id)+'<small style="display:block">'+esc(trail(p).map(x=>x.t).join(' / '))+'</small></div>').join('');
}
function wideDemo(){
 const key='wide-story';
 if(!state.projects[key]){
  const demo=freshProject({name:'The City Under Glass',pitch:'A guest seed at the scale of a busy writing community.',genre:'Science Fiction',age:'Young adult',format:'Branching story',seed:'A bell rang beneath the glass city. Sera opened the sealed transit map and found a station inked directly over her front door.'},{author:'Guest author',seedTitle:'The station beneath the city'});
  const places=['the flooded archive','the west platform','the mirrored garden','the engine room','the glass market','the empty tram','the old observatory','the forgotten river','the silent dome','the eastern staircase'];
  const leads=['Take the map to','Listen for the bell at','Follow the clockmaker into','Ask for help at','Hide the map near','Look for a crossing through','Find the last train to','Read the warning at','Meet the conductor at','Turn back toward'];
  const authors=['June Bell','Ada Rowan','Eli Chen','Sam Vale','Mina Park'];
  for(let i=0;i<100;i++){
   const id=100+i, place=places[i%10], t=leads[Math.floor(i/10)]+' '+place;
   demo.pages.push({id,p:1,t,a:authors[i%authors.length],tag:i===0?'Featured':'Open',teaser:'Sera tests the map at '+place+'.',body:'Sera carried the map to '+place+'. The bell sounded again, closer this time. She noticed a second hand had drawn a small door at the edge of the paper.'});
   if(i%8===0)demo.pages.push({id:300+i,p:id,t:'The door opens',a:authors[(i+1)%authors.length],tag:'Open',teaser:'The map reveals a route under the glass.',body:'She traced the mark with her finger. Below the pavement, something answered.'});
  }
  state.projects[key]=demo;
 }
 branchPage=0;branchFilter='All';switchProject(key);
}
Object.assign(handlers,{
 'branch-open':openBranch,'branch-search':branchSearch,'branch-detail-jump':()=>{const panel=document.getElementById('page-detail');panel?.focus({preventScroll:true});panel?.scrollIntoView({block:'start'});},
 'branch-jump':id=>{dialog.close();openBranch(id);},
 'branch-batch':n=>{branchPage=Number(n);render();$('#branch-sort')?.focus({preventScroll:true});},
 'wide-demo':wideDemo
});
document.addEventListener('change',ev=>{
 if(ev.target.id==='branch-range'){
  branchPage=Number(ev.target.value);render();$('#branch-range')?.focus({preventScroll:true});return;
 }
 if(ev.target.id==='branch-sort')branchSort=ev.target.value;
 else if(ev.target.id==='branch-filter')branchFilter=ev.target.value;
 else return;
 branchPage=0;
 render();
 document.getElementById(ev.target.id)?.focus();
});
views.tree=branchBrowser;
render();
