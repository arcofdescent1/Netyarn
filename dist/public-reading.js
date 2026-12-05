'use strict';

const readingProgressKey='netyarn-public-reading-v1';
const readingId=/^[a-f0-9-]{36}$/;
const publicReadingSample={id:'sample',title:'The Lighthouse Letters',kind:'Sample branching story',
 summary:'A letter arrives at the lighthouse, dated tomorrow.'};
const samplePages=[
 {id:'seed',title:'A letter dated tomorrow',authorName:'Ada Rowan',body:'Mara found the letter beneath the lighthouse door. It was dated tomorrow. From the water came two flashes, then darkness.'},
 {id:'light',parent:'seed',title:'Follow the light',authorName:'Mina Park',teaser:'Follow the signal into the fog.',body:'Mara took the lantern down to the dock. The flashes came again, low over the water, where no boat should have been.'},
 {id:'reply',parent:'seed',title:'Send a reply',authorName:'Eli Chen',teaser:'Write back to the sender.',body:'Mara wrote three words: Who are you? She slid the paper through the gap beneath the door. When she opened it, the paper was gone.'},
 {id:'shore',parent:'light',title:'The other shore',authorName:'Mina Park',body:'At dawn, a boat brought Mara to the far shore. Someone had left a lantern burning in a window, beside a letter dated yesterday.'}
];
function sampleReading(id){
 const page=samplePages.find(item=>item.id===id)||samplePages[0];
 const path=[];
 for(let step=page;step;step=samplePages.find(item=>item.id===step.parent))path.unshift(step);
 return {project:publicReadingSample,page,path,children:samplePages.filter(item=>item.parent===page.id),feedback:[],unavailable:Boolean(id&&id!==page.id)};
}
function readingProgress(){
 try{
  const stored=JSON.parse(localStorage.getItem(readingProgressKey)||'{}');
  return Object.fromEntries(Object.entries(stored||{}).filter(([id,value])=>
   (id==='sample'?samplePages.some(page=>page.id===value?.page):readingId.test(id)&&readingId.test(value?.page||''))&&Number.isFinite(value.at)));
 }catch{return {};}
}
function rememberReading(project,page){
 const progress={...readingProgress(),[project]:{page,at:Date.now()}};
 const latest=Object.entries(progress).sort(([,a],[,b])=>b.at-a.at).slice(0,30);
 try{localStorage.setItem(readingProgressKey,JSON.stringify(Object.fromEntries(latest)));}catch{}
}
function forgetReading(project){
 const progress=readingProgress();
 delete progress[project];
 try{localStorage.setItem(readingProgressKey,JSON.stringify(progress));}catch{}
}
function publicStoryHref(project,page,action){
 return '#shared/read/'+encodeURIComponent(project)+(page?'/'+encodeURIComponent(page):'')+(action?'/'+action:'');
}
function resumePublicReading(projects){
 const progress=readingProgress(),project=projects.filter(item=>progress[item.id]).sort((a,b)=>progress[b.id].at-progress[a.id].at)[0];
 if(!project)return '';
 return '<aside class="public-reading-resume"><div><small>Continue reading</small><strong>'+esc(project.title)+'</strong></div>'+
  sharedAction(publicStoryHref(project.id,progress[project.id].page),'Resume story','book-open','button primary')+'</aside>';
}
function readerAction(project,page,action,following){
 if(!['follow','feedback'].includes(action))return '';
 const operation=action==='follow'?'reader-follow':'reader-feedback';
 const title=action==='follow'?following?'Following this story':'Follow this story':'Leave feedback';
 const close=sharedAction(publicStoryHref(project.id,page.id),'Back to reading','chevron-left');
 if(!sharedAccount)return '<section class="panel public-reading-action" data-reader-action><h2>'+title+'</h2>'+
  '<p>Sign in or create a free account to '+(action==='follow'?'follow':'leave feedback on')+' <strong>'+esc(project.title)+'</strong>. '+
  'You’ll return to '+esc(page.title)+'.</p>'+sharedAuthenticationForm()+close+'</section>';
 if(action==='follow')return '<section class="panel public-reading-action" data-reader-action><h2>'+title+'</h2>'+
  '<p>Find this story again with the Following filter in Explore.</p><form data-shared-form="'+operation+'" data-project="'+project.id+'">'+
  '<input type="hidden" name="page" value="'+page.id+'"><input type="hidden" name="follow" value="'+!following+'">'+
  '<div class="actions">'+sharedButton(following?'Unfollow story':'Follow story','bookmark')+close+'</div></form></section>';
 return '<section class="panel public-reading-action" data-reader-action><h2>Feedback on '+esc(page.title)+'</h2>'+
  '<p>Your feedback will appear publicly under your pen name and handle.</p>'+
  '<form data-shared-form="'+operation+'" data-project="'+project.id+'"><input type="hidden" name="page" value="'+page.id+'">'+
  '<input type="hidden" name="version" value="'+page.version+'">'+sharedAppearsAs()+
  '<label>Feedback<textarea name="body" required maxlength="2000" rows="4"></textarea></label>'+
  '<div class="actions">'+sharedButton('Post feedback','message-square')+close+'</div></form></section>';
}
function publicReadingView(data,action){
 const {project,page,path,children,feedback,following,unavailable}=data;
 const href=(id,operation)=>publicStoryHref(project.id,id,operation);
 const sample=project.id===publicReadingSample.id;
 const prior=path.at(-2);
 const crumbs=path.map((step,index)=>index===path.length-1?
  '<span aria-current="page">'+esc(step.title)+'</span>':
  '<a href="'+href(step.id)+'">'+esc(step.title)+'</a>').join(lucideIcon('chevron-right'));
 return '<div class="shared-workspace public-reader"><div class="public-reader-top">'+
  sharedAction('#shared/explore','Explore','chevron-left','public-reader-back')+
  (sample?'':'<div class="actions">'+sharedAction(href(page.id,'follow'),following?'Following':'Follow story','bookmark')+
  (!sharedStaging?sharedAction(href(page.id,'feedback'),'Leave feedback','message-square'):'')+
  (!sharedStaging&&sharedAccount?'<details class="public-email-share"><summary>'+iconLabel('send','Share by email')+'</summary>'+emailInviteForm({project:project.id,page:page.id})+'</details>':'')+'</div>')+'</div>'+
  '<header class="public-reader-cover"><p>'+esc(project.kind)+'</p><h1>'+esc(project.title)+'</h1>'+
  (project.summary?'<p>'+esc(project.summary)+'</p>':'')+'</header>'+
  (unavailable?'<p class="note">That page is unavailable. You’re back at the beginning of the story.</p>':'')+
  '<nav class="public-reader-path" aria-label="Story path">'+crumbs+'</nav>'+
  (!sample&&!unavailable&&(!sharedStaging||action==='follow')?readerAction(project,page,action,following):'')+
  '<article class="panel public-reader-page"><h2>'+esc(page.title)+'</h2><p class="muted">By '+(sample?sharedIdentity(page.authorName,page.authorHandle):discoveryWriterLink(page.authorName,page.authorHandle))+'</p>'+
  sharedManuscript(page,'public-story')+(!sample&&!unavailable?hostedSiteReport(project,page):'')+'</article>'+
  '<section class="panel public-reader-branches"><h2>'+(children.length?'Where next?':"You’re at the end of this branch.")+'</h2>'+
  (children.length?children.map(child=>'<a class="public-branch-link" href="'+href(child.id)+'">'+lucideIcon('git-fork')+
   '<span><strong>'+esc(child.title)+'</strong><small>'+esc(child.authorName)+(child.teaser?' · '+esc(child.teaser):'')+'</small></span>'+
   lucideIcon('chevron-right')+'</a>').join(''):'')+
  (prior?sharedAction(href(prior.id),'Previous page','chevron-left'):(!children.length?sharedAction('#shared/explore','Find another story','compass'):''))+'</section>'+
  (feedback.length?'<details class="panel public-reader-feedback"><summary>Reader feedback ('+feedback.length+')</summary>'+
   feedback.map(item=>'<article class="row"><strong>'+sharedIdentity(item.name,item.handle)+'</strong><p class="prose">'+esc(item.body)+'</p></article>').join('')+'</details>':'')+
  '</div>';
}
async function openPublicStory(view,renderId,project,page,action){
 if(project===publicReadingSample.id){
  const data=sampleReading(page||readingProgress()[project]?.page);
  rememberReading(project,data.page.id);
  view.innerHTML=publicReadingView(data);
  return;
 }
 if(!readingId.test(project||'')){view.innerHTML=sharedShell('Story unavailable','',sharedAction('#shared/explore','Explore','compass'));return;}
 const remembered=page||readingProgress()[project]?.page;
 const id=readingId.test(remembered||'')?remembered:'';
 view.innerHTML='<p role="status">Opening story…</p>';
 try{
  const data=await sharedRequest('public-story/'+project+(id?'/'+id:''));
  if(renderId!==sharedRenderId)return;
  rememberReading(project,data.page.id);
  view.innerHTML=publicReadingView(data,action);
  if(action&&!data.unavailable){
   const target=view.querySelector('[data-reader-action] textarea,[data-reader-action] input:not([type="hidden"]),[data-reader-action] button');
   target?.focus();
  }
 }catch(error){
  if(renderId!==sharedRenderId)return;
  if(error.status===404)forgetReading(project);
  view.innerHTML=sharedShell('Story unavailable','', '<p class="note">'+esc(error.message)+'</p>'+sharedAction('#shared/explore','Explore public stories','compass'));
 }
}
