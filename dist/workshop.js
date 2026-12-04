'use strict';

const demoTitle='The Lighthouse Letters';
const formats=['Branching story','Draft workshop','Picture book','Illustrated fiction','Novel','Short story','Screenplay','Poetry','Memoir'];
const genres=['Fantasy','Science Fiction','Romance','Romantasy','Mystery','Thriller & Suspense','Horror','Historical Fiction','Contemporary Fiction','Literary Fiction','Adventure','Comedy & Satire','Nonfiction'];
const ages=['Ages 4–8','Early reader','Middle grade','Young adult','Adult'];
const audiences=['Personal','Group','Guild','Public'];
const reasons=['Harassment or abuse','Explicit or inappropriate material','Missing content warning','Copyright or attribution concern','Spam','Other'];
const projectFields=['pages','selected','audience','scope','accessSpaceId','genre','age','notes','ratings','comments','editions','title','format','summary','source','fandom','tags','guildName','invites','selection','stars','gallery','drafts','coverHidden','manuscriptByline'];
const moderationStatus=r=>r.status||(r.done?'Resolved':'Open');
const sampleScores={1:[43,10,0],2:[86,18,14],3:[48,11,8],4:[33,7,4],5:[14,3,0]};
const sampleProjects=[
 {id:'treaty',name:'A Treaty of Thorns',genre:'Romantasy',age:'Adult',format:'Branching story',pitch:'A rival court needs a wedding, and an alchemist needs an escape.',seed:'The prince offered an alliance, an apology, and a ring that was already warm. Iona accepted the apology first.'},
 {id:'satellites',name:'The Unlit Satellites',genre:'Science Fiction',age:'Adult',format:'Branching story',pitch:'A rescue crew hears from a ship that has yet to launch.',seed:'The call was dated six days in the future. Whoever was speaking used her first name.'},
 {id:'episode',name:'After the Last Episode',genre:'Science Fiction',age:'Young adult',format:'Branching story',source:'Fanfiction',fandom:'The Meridian Files (fictional)',pitch:'Alternate endings for a fictional space serial.',seed:'When the Meridian came out of the storm, the crew counted one more window than it had before.'},
 {id:'milo',name:'Milo and the Moon Kite',genre:'Fantasy',age:'Ages 4–8',format:'Picture book',pitch:'An illustrated read-aloud looking for feedback on page turns.',seed:'Milo put one foot on the hill and one hand on the string. The kite tugged twice. He tugged back.'},
 {id:'orchard',name:'The Missing Orchard',genre:'Mystery',age:'Adult',format:'Draft workshop',pitch:'The alibi works until somebody checks the harvest calendar.',seed:'Nell drew a circle around the harvest date. Every witness remembered the apples except the one who claimed to pick them.'}
];
const rooms=[
 ['Fantasy','Worldbuilding, character arcs, and speculative drafts'],
 ['Romantasy','Magic systems, romantic arcs, and critique swaps'],
 ['Science Fiction','Continuity, timelines, and speculative ideas'],
 ['Fanfiction','Fandoms, alternate endings, and spoiler-aware critique'],
 ['Picture Books','Illustration, page turns, and read-aloud feedback'],
 ['Mystery','Clues, alibis, and story logic'],
 ['Plot & continuity','Find a second set of eyes for a logic gap']
];
Object.assign(state,{
 title:state.title||demoTitle, projectKey:state.projectKey||'lighthouse',
 format:state.format||'Branching story', summary:state.summary||'A letter arrives at the lighthouse, dated tomorrow.',
 source:state.source||'Original', selection:state.selection||'Steward chooses',
 tags:state.tags||'Coastal gothic, Time slip', stars:state.stars||{}, projects:state.projects||{},
 follows:state.follows||[], discussions:state.discussions||{}, drafts:state.drafts||{}, invites:state.invites||'',
 reports:state.reports||[], saved:state.saved||[], roster:state.roster||[],
 messages:state.messages||[{from:'Ada Rowan',to:'Mina Park',body:'Would you check the timeline in Follow the light before Saturday’s workshop?'}]
});
let room='Fantasy', reportFilter='Open', queueFilter='All', searchTerm='';
const link=(hash,label,cls='button')=>'<a class="'+cls+'" href="#'+hash+'">'+(cls&&Object.hasOwn(routeIcons,hash)?iconLabel(routeIcons[hash],label):label)+'</a>';
const heading=(title,description,extra='')=>'<div class="section-head split"><div><h1>'+title+'</h1><p class="muted">'+description+'</p></div>'+extra+'</div>';
const pill=x=>'<span class="pill">'+esc(x)+'</span>';
const stat=x=>'<span>'+esc(x)+'</span>';
const textfield=(label,name,value='',required=false)=>input(label,name,value,required);
const dynAction=(key,label,id,cls='button')=>action(key,esc(label),cls,esc(id));
const commit=message=>{save();render();if(message)notify(message);};
const go=route=>{if(location.hash==='#'+route)render();else location.hash=route;};
const draftUpload='<label>Illustration (optional)<input type="file" name="image" accept="image/png,image/jpeg,image/webp,image/gif"></label>';
function publishable(p){
 const seen=new Set();
 while(p&&!seen.has(p.id)){
  if(p.hidden||['Draft seed','In review','Revision requested'].includes(p.tag))return false;
  if(!p.p)return true;
  seen.add(p.id);
  p=page(p.p);
 }
 return false;
}
const canProceed=p=>publishable(p)&&!p.closed&&p.extendPermission!=='No'&&
 (typeof matchingSpace!=='function'||!matchingSpace()?.archived);
const getScore=p=>{
 const [sum,count,votes]=state.projectKey==='lighthouse'?(sampleScores[p.id]||[0,0,0]):[0,0,0];
 const mine=state.stars[p.id]||0;
 return {average:(count+(mine?1:0))?((sum+mine)/(count+(mine?1:0))).toFixed(1):'Unrated',count:count+(mine?1:0),votes:votes+(state.ratings[p.id]?1:0),mine};
};
function rating(p){
 const s=getScore(p);
 return '<div class="rating"><strong>Rate this page</strong><div class="stars" role="group" aria-label="Rate this page">'+[1,2,3,4,5].map(n=>'<button class="button '+(n<=s.mine?'chosen':'')+'" aria-pressed="'+(s.mine===n)+'" aria-label="'+n+' '+(n===1?'star':'stars')+'" data-action="rate" data-id="'+p.id+':'+n+'">'+lucideIcon('star')+'</button>').join('')+'</div><small>'+esc(s.average)+(s.count?' / 5 · '+s.count+' ratings':'')+(p.p?' · '+s.votes+' path votes':'')+'</small></div>';
}
function pageActions(p){
 return '<div class="actions">'+dynAction('vote',state.ratings[p.id]?'Path vote added':'Vote to follow this path',p.id)+dynAction('feedback','Give critique',p.id)+dynAction('save-page',state.saved.some(x=>x.key===state.projectKey&&x.id===p.id)?'Remove bookmark':'Bookmark page',p.id)+dynAction('report','Report page',p.id)+'</div>';
}
image=function(p){
 if(p.imageHidden)return '<p class="note">This illustration was hidden by moderation.</p>';
 if(!p.image)return '';
 return '<figure class="picture-preview"><img class="attachment" src="'+esc(p.image)+'" alt="'+esc(p.alt)+'"><figcaption>'+esc(p.alt)+(p.illustrator?' · Illustration by '+authorLink(p.illustrator):'')+'</figcaption>'+dynAction('report-image','Report illustration',p.id)+'</figure>';
};
comments=function(p){
 return (state.comments[p.id]||[]).map((c,index)=>(typeof c==='string'?legacyCritique(c):
  '<div class="row"'+(c.id?' data-feedback-id="'+esc(c.id)+'" tabindex="-1"':'')+'><strong>'+authorLink(c.author)+'</strong> · '+esc(c.focus)+' · <small>Revision '+c.revision+'</small>'+
  (c.passage?'<blockquote>'+esc(c.passage)+'</blockquote>':'')+'<p>'+esc(c.body)+'</p>'+
  (typeof critiquePassageControls==='function'?critiquePassageControls(p,c,index):'')+'</div>')+
  (typeof critiqueRecognition==='function'?critiqueRecognition(p,index):'')).join('');
};
function legacyCritique(c){
 const split=c.indexOf(': ');
 return '<div class="row">'+(split>0?authorLink(c.slice(0,split))+': '+esc(c.slice(split+2)):esc(c))+'</div>';
}
function pageBody(p){const pageText=renderedManuscript(p);return (p.subtitle?'<p class="manuscript-subtitle">'+esc(p.subtitle)+'</p>':'')+(state.format==='Picture book'&&p.image&&!p.imageHidden?'<div class="spread">'+image(p)+pageText+'</div>':image(p)+pageText)+(p.narration?'<details><summary>Narration notes</summary><p>'+esc(p.narration)+'</p></details>':'');}
detail=function(p,full=false){
 if(!publishable(p))return '<p class="note">This page is currently unavailable to readers.</p>'+link('tree','Back to story tree');
 const path=trail(p);
 return '<div class="story-stats">'+pill(p.tag)+(p.closed?pill('Closed to continuations'):'')+'</div><h2 style="margin-top:10px">'+esc(p.t)+'</h2><p class="muted">By '+authorLink(p.a)+' · Revision '+(p.revision||1)+'</p>'+(!full&&path.length>1?'<p class="report-meta">Continues '+esc(path.at(-2).t)+'</p>':'')+pageBody(p)+
 '<div class="actions">'+(!full?dynAction('read','Read from here',p.id,'button primary'):'')+(canProceed(p)?dynAction('contribute','Continue this page',p.id,full?'button':'button primary'):'')+'</div>'+rating(p)+(p.p?pageActions(p):'<div class="actions">'+dynAction('feedback','Give critique',p.id)+dynAction('report','Report seed page',p.id)+'</div>')+
 '<details class="row"><summary>Steward tools</summary><div class="actions">'+(p.p?dynAction('feature',p.tag==='Featured'?'Remove feature':'Feature this path',p.id):'')+dynAction('toggle-open',p.closed?'Reopen for writing':'Close to continuations',p.id)+'</div></details>'+
 '<div class="row"><h3>Critiques <small>('+((state.comments[p.id]||[]).length)+')</small></h3>'+ (comments(p)||'<small>No critiques yet.</small>')+'</div>';
};

treeNode=function(p){
 const kids=children(p.id).sort((a,b)=>Number(b.tag==='Featured')-Number(a.tag==='Featured'));
 const s=getScore(p);
 return '<button class="node" data-action="select" data-id="'+p.id+'" aria-current="'+(p.id===active().id)+'"><span><strong>'+esc(p.t)+'</strong><small>'+esc(p.a)+(s.count?' · '+lucideIcon('star')+' '+s.average:'')+(p.p?' · '+s.votes+' votes':'')+'</small></span>'+pill(p.closed?'Closed':p.tag)+'</button>'+
 (kids.length?'<ul>'+kids.map(k=>'<li>'+treeNode(k)+'</li>').join('')+'</ul>':'');
};
function projectRecord(){return Object.fromEntries(projectFields.map(k=>[k,state[k]]));}
function freshProject(entry,data={}){
 return {title:entry.name,summary:entry.pitch,genre:entry.genre,age:entry.age,source:entry.source||'Original',fandom:entry.fandom||'',format:entry.format,
  pages:[{id:1,p:0,t:data.seedTitle||'First page',a:data.author||'Guest writer',body:entry.seed,tag:data.blank?'Draft seed':'Seed page',teaser:entry.pitch,image:data.image,alt:data.alt,illustrator:data.illustrator}],
  selected:1,audience:data.audience||'Public',scope:data.scope||'Anyone',notes:data.notes||'',ratings:{},comments:{},editions:[],stars:{},drafts:{},invites:'',guildName:'',tags:data.tags||'',selection:'Steward chooses',coverHidden:false};
}
function switchProject(key){
 if(key!==state.projectKey){
  const sample=sampleProjects.find(x=>x.id===key);
  const next=state.projects[key]||(sample?freshProject(sample):null);
  if(!next)return notify('This project is unavailable.');
  state.projects[state.projectKey]=projectRecord();
 Object.assign(state,next,{projectKey:key,accessSpaceId:next.accessSpaceId||'',manuscriptByline:next.manuscriptByline||''});
  save();
 }
 go('tree');
}
function projectStartPicker(){
 return '<fieldset class="project-start-picker"><legend>How would you like to start?</legend>'+
  '<label><input type="radio" name="start" value="blank" checked> Start blank</label>'+
  '<label><input type="radio" name="start" value="seed"> Start from a seed</label></fieldset>';
}
function syncProjectStart(form,submit){
 const seeded=form.querySelector('[name="start"]:checked').value==='seed';
 const fields=form.querySelector('[data-project-seed]');
 fields.hidden=!seeded;fields.disabled=!seeded;
 const access=form.querySelector('[data-project-space]');
 if(access){
  const audience=form.elements.audience.value;
  access.hidden=!seeded&&!['Group','Guild'].includes(audience);
  access.disabled=access.hidden;
 }
 submit.textContent=seeded?'Create project':'Start writing';
}
function blankProjectPanel(){
 return '<section class="panel"><h2>Write the first page</h2><p class="muted">Your project is ready. The story tree will appear after you publish its first page.</p>'+
  dynAction('studio-edit','Open Writing Studio',1,'button primary')+'</section>';
}
function newProject(){
 modal('Start a project',projectStartPicker()+input('Working title','title')+list('Access','audience',audiences,'Personal')+
 '<fieldset data-project-space hidden disabled>'+(typeof newProjectSpaceField==='function'?newProjectSpaceField():'')+'</fieldset>'+
 '<fieldset data-project-seed hidden disabled>'+list('Format','format',formats)+list('Genre','genre',genres)+list('Intended reading age','age',ages,'Young adult')+
 input('Project premise','pitch')+input('Seed page title','seedTitle')+area('First page','seed')+writingTools()+draftUpload+textfield('Illustration description','alt')+textfield('Illustrator credit','illustrator')+contributionTerms({})+'</fieldset>','Start writing',async f=>{
  const title=(f.get('title')||'').trim();
  if(!title)throw Error('Enter a working title.');
  const blank=f.get('start')==='blank';
  const access=typeof accessForNewProject==='function'?accessForNewProject(f):{};
  if(blank){
   const key='project-'+crypto.randomUUID();
   state.projects[key]={...freshProject({name:title,pitch:'',genre:'',age:'',format:'Branching story',seed:''},{
    author:state.profile.name,audience:f.get('audience'),blank:true
   }),...access};
   switchProject(key);
   setTimeout(()=>{if(state.projectKey===key&&!dialog.open)studioOpen('edit',1);},0);
   return;
  }
  const imageFile=await getImage(f.get('image'));if(imageFile&&!f.get('alt').trim())throw Error('Add an illustration description.');
  const terms=Object.fromEntries([...f].filter(([k])=>['ai','aiDetails','rightsOwner','extendPermission','editionPermission','audioPermission','verifiedRights'].includes(k))); validateContribution(terms,Boolean(imageFile)); const key='project-'+Date.now();
  state.projects[key]=freshProject({name:title,pitch:f.get('pitch'),genre:f.get('genre'),age:f.get('age'),format:f.get('format'),seed:f.get('seed')},{
   seedTitle:f.get('seedTitle'),author:state.profile.name,audience:f.get('audience'),scope:'Project team',image:imageFile,alt:f.get('alt'),illustrator:f.get('illustrator')});
  Object.assign(state.projects[key],access);Object.assign(state.projects[key].pages[0],terms); switchProject(key);notify('Your project and first page are ready.');
 });
 const form=$('#form'),sync=()=>syncProjectStart(form,$('#submit'));
 form.querySelectorAll('[name="start"],[name="audience"]').forEach(field=>field.addEventListener('change',sync));
 sync();
}
function home(){
 const projectCards=Object.keys(state.projects).filter(k=>k.startsWith('project-')&&k!==state.projectKey);
 const waiting=state.pages.filter(p=>p.tag==='In review').length;
 return heading('Your writing desk','Pick up a draft, find work to review, or start with a blank page.',action('new-project','＋ New project','button primary'))+
 '<div class="layout"><section class="stack"><article class="panel"><div class="overline" style="color:var(--green)">CONTINUE WORKING</div><h2>'+esc(state.title)+'</h2><p>'+esc(state.summary)+'</p><div class="stats">'+stat(state.audience)+stat(state.format)+stat(state.pages.length+' pages')+'</div><div class="actions">'+link('tree','Open workshop','button primary')+link('review',waiting+' awaiting review')+link('editions','Editions')+'</div></article>'+
 projectCards.map(k=>'<article class="panel"><h3>'+esc(state.projects[k].title)+'</h3>'+dynAction('open-project','Open project',k)+'</article>').join('')+
 '<article class="panel"><h2>Review requests</h2><p><strong>Plot & continuity</strong> · Ada Rowan</p><p class="muted">Can someone check whether the lighthouse signal fits the timeline?</p>'+dynAction('open-project','Open lighthouse workshop','lighthouse')+'</article></section>'+
 '<aside class="stack"><section class="panel"><h2>Your reading shelf</h2>'+ (state.saved.map(x=>'<div class="row">'+dynAction('saved-page',x.title,x.key+':'+x.id)+'</div>').join('')||'<p class="muted">Bookmark any branch to return to it here.</p>')+'</section><section class="panel"><h2>Communities you follow</h2>'+ (state.follows.map(x=>dynAction('room',x,x)).join(' ')||'<p class="muted">Follow a genre or review specialty.</p>')+' '+link('explore','Find a community')+'</section></aside></div>';
}
function workshopTree(){
 const count=state.pages.filter(p=>publishable(p)).length;
 return '<div class="layout"><section class="panel"><div class="panel-head"><div><h2>'+ (state.format==='Draft workshop'?'Draft outline':'Story tree')+'</h2><p class="muted">Start at the seed. Choose any open page to continue the story.</p></div>'+link('read','Reader view')+'</div><div class="stats">'+stat(count+' visible pages')+stat(state.pages.filter(p=>p.tag==='In review').length+' in review')+stat(state.selection)+'</div><div class="tree">'+(publishable(page(1))?treeNode(page(1)):'<p class="note">The seed is hidden. Visit Moderation to review the decision.</p>')+'</div></section><aside id="page-detail" class="panel" tabindex="-1">'+detail(active())+'</aside></div>';
}
function workshopRead(){
 if(page(1)?.tag==='Draft seed')return blankProjectPanel();
 const p=active();
 if(!publishable(p))return '<section class="panel reader">'+detail(p,true)+'</section>';
 const path=trail(p);
 const kids=children(p.id).sort((a,b)=>Number(b.tag==='Featured')-Number(a.tag==='Featured')||getScore(b).votes-getScore(a).votes);
 return '<section class="panel reader"><div class="actions">'+link('tree','Story tree')+dynAction('read','Start at seed',1)+(path.length>1?dynAction('read','Back to previous page',p.p):'')+'</div><details class="row"><summary>Featured path</summary><div class="crumbs">'+featuredTrail(page(1)).map(x=>dynAction('read',x.t,x.id)).join('')+'</div></details><div class="row"><small>'+path.map(x=>esc(x.t)).join(' / ')+'</small></div>'+
 detail(p,true)+(path.length>1?'<details class="row"><summary>Recap the path so far</summary><small>Recap from the approved page teasers</small><p>'+path.slice(0,-1).map(x=>esc(x.teaser)).join(' ')+'</p></details>':'')+
 '<div class="row"><h3>'+ (kids.length?'Choose what happens next':'End of this path')+'</h3>'+kids.slice(0,8).map(x=>action('read',esc(x.t)+(x.tag==='Featured'?' · Featured':'')+'<small>'+esc(x.teaser)+'</small>','choice',x.id)).join('')+(kids.length>8?'<div class="actions">'+link('tree','Browse all '+kids.length+' continuations')+'</div>':'')+'</div></section>';
}
function workshopQueue(){
 const waiting=state.pages.filter(x=>['In review','Revision requested'].includes(x.tag)&&!x.hidden);
 const visible=waiting.filter(p=>queueFilter==='All'||p.tag===queueFilter);
 return '<section class="panel"><div class="panel-head"><div><h2>Review queue</h2><p class="muted">Critique drafts, request changes, and approve new pages for the tree.</p></div>'+link('moderation','Content reports')+'</div><div class="filters">'+['All','In review','Revision requested'].map(x=>dynAction('queue-filter',x,x,'button '+(x===queueFilter?'active':''))).join('')+'</div>'+
 (visible.map(p=>'<article class="row">'+pill(p.tag)+'<h3>'+esc(p.t)+'</h3><small>'+authorLink(p.a)+' · Continues '+esc(page(p.p)?.t)+(p.focus?' · Seeking '+esc(p.focus):'')+'</small>'+pageBody(p)+rating(p)+(p.revisionNote?'<p class="note">'+esc(p.revisionNote)+'</p>':'')+'<div class="actions">'+dynAction('feedback','Give critique',p.id)+dynAction('approve','Approve to tree',p.id,'button primary')+dynAction('revision','Request revision',p.id)+(p.tag==='Revision requested'?dynAction('edit-submission','Edit and resubmit',p.id):'')+dynAction('report','Report page',p.id)+'</div>'+comments(p)+'</article>').join('')||'<p>No pages in this queue.</p>')+'</section>';
}
function moderation(){
 const all=state.reports.map((r,i)=>({r,i}));
 const visible=all.filter(({r})=>reportFilter==='All'||moderationStatus(r)===reportFilter);
 const count=s=>all.filter(({r})=>moderationStatus(r)===s).length;
 return heading('Moderation','Review reports about pages, images, and community discussions.',link('review','Writing review queue'))+
 '<div class="stats">'+stat(count('Open')+' open')+stat(count('In review')+' in review')+stat(count('Resolved')+' resolved')+stat(count('Dismissed')+' dismissed')+'</div>'+
 '<section class="panel"><div class="filters">'+['Open','In review','Resolved','Dismissed','All'].map(x=>dynAction('report-filter',x,x,'button '+(x===reportFilter?'active':''))).join('')+'</div>'+
 (visible.map(({r,i})=>'<article class="row"><div class="panel-head"><div><span class="report-meta">'+esc(r.kind||'Content')+' · '+esc(r.projectTitle||demoTitle)+'</span><h3>'+esc(r.target)+'</h3></div>'+pill(moderationStatus(r))+'</div><strong>'+esc(r.reason)+'</strong><p>'+esc(r.details||'No additional details.')+'</p>'+
 (r.snapshot?'<details><summary>View reported material</summary>'+(r.kind==='Image'?'<img class="attachment" src="'+esc(r.snapshot)+'" alt="Reported illustration">':'<p class="prose">'+esc(r.snapshot)+'</p>')+'</details>':'')+
 (r.note?'<p class="note">'+esc(r.note)+'</p>':'')+'<div class="actions">'+dynAction('report-decision','Review and decide',i,'button primary')+'</div></article>').join('')||'<p>No reports in this view. Use Report page or Report illustration on a project to try the workflow.</p>')+'</section>';
}
function reportTarget(kind,title,p,snapshot,extra={}){
 modal('Report '+title,'<p class="muted">Your report goes to the moderation inbox.</p>'+list('Reason','reason',reasons)+area('What should a moderator know?','details','',false),'Submit report',f=>{
  state.reports.push({kind,target:title,pageId:p?.id,projectKey:state.projectKey,projectTitle:state.title,reason:f.get('reason'),details:f.get('details'),snapshot,status:'Open',...extra});
  notify('Report submitted. Find its status under Moderation.');
 });
}
function decision(id){
 const r=state.reports[id];
 const target=r.projectKey===state.projectKey?state:state.projects[r.projectKey];
 const p=target?.pages.find(x=>x.id===r.pageId);
 const post=r.room?state.discussions[r.room]?.find(x=>x.id===r.postId):null; const flagged=p?(r.kind==='Image'?p.imageHidden:p.hidden):r.cover?target?.coverHidden:post?.hidden;
 const visibilityAction=flagged?'Restore reported content':'Hide reported content';
 const changes=r.room||p||(target&&r.cover);
 modal('Moderate '+r.target,'<p>'+esc(r.reason)+'</p>'+list('Decision','status',['In review','Resolved','Dismissed','Open'],moderationStatus(r))+ (changes?list('Content visibility','visibility',['Leave as is',visibilityAction]):'')+
 area('Decision note','note',r.note||'',false),'Save decision',f=>{
  r.status=f.get('status');r.note=f.get('note');
  if(f.get('visibility')===visibilityAction){
   if(p)p[r.kind==='Image'?'imageHidden':'hidden']=!flagged;
   if(r.cover&&target)target.coverHidden=!target.coverHidden;
   if(post)post.hidden=!flagged;
  }
  notify('Moderation decision saved.');
 });
}
function projectSettings(){
 return '<section class="panel"><div class="panel-head"><div><h2>Project settings</h2><p class="muted">Set the audience and contribution rules independently.</p></div>'+action('settings','Edit project settings','button primary')+action('reference-notes','Story reference notes')+'</div><div class="settings-grid">'+
 [['Genre and reading age',state.genre+' · '+state.age],['Format',state.format],['Branch selection',state.selection],['Content notes',state.notes||'None'],['Source',state.source+(state.fandom?' · '+state.fandom:'')],['Tags',state.tags||'None']].map(([k,v])=>'<article><strong>'+k+'</strong><p>'+esc(v)+'</p></article>').join('')+'</div></section>';
}
function editSettings(){
 modal('Project settings',input('Project title','title',state.title)+area('Premise','summary',state.summary)+list('Format','format',formats,state.format)+
 list('Genre','genre',genres,state.genre)+list('Intended reading age','age',ages,state.age)+list('Source','source',['Original','Fanfiction'],state.source)+textfield('Fandom','fandom',state.fandom)+textfield('Tropes and other tags','tags',state.tags)+
 textfield('Content notes','notes',state.notes)+list('Branch selection','selection',['Steward chooses','Member votes inform featuring'],state.selection),'Save project settings',f=>{Object.assign(state,Object.fromEntries(f));notify('Project settings saved.');});
}
function discover(){
 const tags=['All','Romantasy','Fanfiction','Picture Books',...genres];
 const entries=[{id:'lighthouse',name:demoTitle,genre:'Fantasy',age:'Young adult',format:'Branching story',pitch:'A warning arrives at a lighthouse, dated tomorrow.'},...sampleProjects];
 const visible=entries.filter(x=>(viewFilter==='All'||[x.genre,x.source,x.format==='Picture book'?'Picture Books':x.format].includes(viewFilter))&&(!searchTerm||Object.values(x).join(' ').toLowerCase().includes(searchTerm.toLowerCase())));
 return heading('Explore','Find a story, discover a genre, or meet writers who share your interests.',action('search','Search projects'))+
 '<div class="filters">'+[...new Set(tags)].map(x=>dynAction('filter',x,x,'button '+(x===viewFilter?'active':''))).join('')+'</div>'+
 (searchTerm?'<div class="note">Search for “'+esc(searchTerm)+'” '+action('clear-search','Clear')+'</div>':'')+
 '<div class="cards">'+visible.map(x=>'<article class="panel room">'+pill(x.source||x.genre)+'<h3 style="margin-top:10px">'+esc(x.name)+'</h3><small>'+esc(x.format)+' · '+esc(x.age)+'</small><p>'+esc(x.pitch)+'</p>'+dynAction('open-project','Open project',x.id)+'</article>').join('')+(visible.length?'':'<p>No projects match these filters.</p>')+'</div><section class="panel" style="margin-top:18px"><h2>Genre and craft communities</h2><div class="filters">'+rooms.map(([x])=>dynAction('room',x,x)).join('')+'</div></section>';
}
function guildView(){
 const title='The Wednesday Workshop';
 const posts=state.discussions[room]||[];
 return heading('Guilds & discussions','Meet writing partners, trade critiques, and talk craft.')+
 '<div class="layout"><section class="stack"><article class="panel room">'+pill('Invite-only guild')+'<h2>'+title+'</h2><p>Hosted by '+authorLink('Ada Rowan')+'</p><p>Fantasy · Mystery · Plot & continuity</p><p class="muted">A weekly draft exchange for people who enjoy untangling a plot.</p>'+action('guild',state.joined?'Leave demo guild':'Join demo guild','button primary')+' '+dynAction('room','Open guild forum',title)+'</article>'+
 '<article class="panel"><div class="panel-head"><div><h2>'+esc(room)+'</h2><p class="muted">'+esc(rooms.find(x=>x[0]===room)?.[1]||'Guild discussion forum')+'</p></div>'+dynAction('follow-room',state.follows.includes(room)?'Unfollow':'Follow',room)+'</div>'+
 '<div class="thread"><strong>'+ (room===title?'What are you revising this week?':'What are you reading or working on?')+'</strong><p class="muted">Share a draft question, a reading recommendation, or a request for feedback.</p></div>'+
 posts.filter(p=>!p.hidden).map(p=>'<div class="thread"><strong>'+esc(p.title)+'</strong><small> · '+authorLink(p.author)+'</small><p>'+esc(p.body)+'</p>'+dynAction('report-post','Report post',p.id)+'</div>').join('')+
 ((room!==title||state.joined)?dynAction('discuss','Start a discussion',room,'button primary'):'<p class="note">Join the demo guild to post.</p>')+'</article></section>'+
 '<aside class="panel"><h2>Communities</h2>'+rooms.map(([x,d])=>'<div class="row">'+dynAction('room',x,x)+'<p><small>'+esc(d)+'</small></p></div>').join('')+'</aside></div>';
}
function inbox(){
 return heading('Inbox','Private message and workshop invitation preview.',action('message','New message','button primary'))+
 '<div class="layout"><section class="panel"><h2>Messages</h2>'+state.messages.map(m=>'<article class="row"><strong>'+authorLink(m.from)+'</strong><small> to '+authorLink(m.to)+'</small><p>'+esc(m.body)+'</p>'+dynAction('message','Reply',m.from===state.profile.name?m.to:m.from)+'</article>').join('')+'</section>'+
 '<aside class="stack"><section class="panel"><h2>Workshop invitations</h2><p>The Wednesday Workshop · Weekly draft exchange</p>'+link('guilds','View guild')+'</section><section class="panel"><h2>Message preferences</h2><p>'+esc(state.profile.messages||'Message requests allowed')+'</p>'+action('profile','Edit preferences')+'</section></aside></div>';
}
function richProfile(){
 const p=state.profile;
 return heading('Personal page','Show people what you love and how you like to help.',action('profile','Edit personal page','button primary'))+
 '<div class="layout"><section class="panel profile-cover">'+pill(p.theme+' theme')+'<h2 style="margin-top:8px">'+esc(p.name)+'</h2><p>'+esc(p.bio)+'</p><div class="stats">'+p.role.split(',').map(x=>stat(x.trim())).join('')+'</div><p><strong>Review specialties</strong> · '+esc(p.skills||'None listed')+'</p><p><strong>Interests</strong> · '+esc(p.interests||'Fantasy, Mystery')+'</p><p><strong>Availability</strong> · '+esc(p.availability||'Open to critique swaps')+'</p><p><strong>Profile audience</strong> · '+esc(p.visibility||'Public')+'</p></section>'+
 '<aside class="stack"><section class="panel"><h2>Featured work</h2><p>'+esc(p.featured||'The Other Shore · The Lighthouse Letters')+'</p>'+link('home','Your reading shelf')+'</section><section class="panel"><h2>Membership & storage</h2><p>Founding membership · $1.99/month concept</p><p class="muted">'+state.pages.filter(x=>x.image).length+' illustration uploads in this project</p>'+action('membership','View plan preview')+'</section></aside></div>';
}
function continuation(id,editing=false){
 const current=page(id)||active();
 const parent=editing?page(current.p):current;
 if(!canProceed(parent))return notify('This page is closed to new continuations.');
 const draft=editing?current:(state.drafts[parent.id]||{});
 const title=editing?'Revise '+current.t:'Continue '+parent.t;
 modal(title,(typeof branchContext==='function'?branchContext(parent,false):'')+input('Page title','t',draft.t)+area('Write the next page','body',draft.body)+writingTools()+
 textfield('Spoiler-light teaser','teaser',draft.teaser)+action('suggest-teaser','Preview suggested teaser')+
 list('Feedback focus','focus',['Plot & continuity','Pacing','Character','Worldbuilding','Illustration','Line edit','General'],draft.focus)+
 draftUpload+textfield('Illustration description','alt',draft.alt)+textfield('Illustrator credit','illustrator',draft.illustrator)+
 area('Narration notes (optional)','narration',draft.narration,false)+contributionTerms(draft)+action('save-draft','Save draft','button',parent.id),'Submit for review',async f=>{
  const imageFile=await getImage(f.get('image'))||draft.image;
  if(imageFile&&!f.get('alt').trim())throw Error('Add a description for the illustration.');
  const entry=Object.fromEntries([...f].filter(([k])=>k!=='image')); validateContribution(entry, Boolean(imageFile));
  if(!entry.teaser.trim())entry.teaser='Continue with '+entry.t+'.';
  Object.assign(entry,{image:imageFile,tag:'In review'});
  if(editing)Object.assign(current,entry,{revision:(current.revision||1)+1});
  else state.pages.push({...entry,id:Date.now(),p:parent.id,a:state.profile.name});
  delete state.drafts[parent.id];
  if(typeof isMapWorkspace!=='function'||!isMapWorkspace())go('review');
  notify('Page submitted to the review queue.');
 });
}
function editionBuilder(){
 const choices=state.pages.filter(p=>publishable(p)&&trail(p).every(x=>rightsFor(x).edition));
 if(!choices.length)return notify('No eligible path yet. Check Rights & credits for publication permissions.');
 const current=featuredTrail(page(1)).filter(p=>choices.includes(p)).at(-1)||choices[0];
 const fields=input('Edition title','title',state.title)+'<label>Final page<select name="endpoint">'+choices.map(p=>'<option value="'+p.id+'" '+(p.id===current.id?'selected':'')+'>'+esc(trail(p).map(x=>x.t).join(' / '))+'</option>').join('')+'</select></label>'+
 '<label><input style="width:auto" type="checkbox" required> Contributor and artwork permissions confirmed</label>';
 modal('Assemble a path edition',fields,'Save credited edition',f=>{
  const path=structuredClone(trail(page(f.get('endpoint')))).map(p=>p.imageHidden?{...p,image:''}:p);
  state.editions.push({title:f.get('title'),path});
  notify('Edition saved with exact page revisions and credits.');
 });
}
function richEditions(){
 return '<section class="panel"><div class="panel-head"><div><h2>Editions</h2><p class="muted">Pin the revisions, artwork, and credits for a selected reading path.</p></div>'+action('edition','Assemble edition','button primary')+'</div>'+
 (state.editions.map((e,i)=>'<article class="row"><h3>'+esc(e.title)+'</h3><ol>'+e.path.map(p=>'<li>'+esc(p.t)+' · '+authorLink(p.a)+(p.illustrator?' · Illustration by '+authorLink(p.illustrator):'')+' · Revision '+(p.revision||1)+'</li>').join('')+'</ol><div class="actions">'+dynAction('print','Print or save PDF',i)+
 (typeof editionExchangeButtons==='function'?editionExchangeButtons(i):'')+action('audio',iconLabel('headphones','Audiobook'),'button',i)+'</div></article>').join('')||'<p class="note">Choose a final page to see how its path becomes a credited edition.</p>')+'</section>';
}
Object.assign(handlers,{
 'new-project':newProject,'open-project':switchProject,settings:editSettings,
 select:id=>{select(id);if(matchMedia('(max-width: 720px)').matches){$('#page-detail')?.focus({preventScroll:true});$('#page-detail')?.scrollIntoView({block:'start'});}},
 'queue-filter':x=>{queueFilter=x;render();},'report-filter':x=>{reportFilter=x;render();},
 'toggle-open':id=>{const p=page(id);p.closed=!p.closed;commit(p.closed?'Continuations closed.':'Page reopened.');},
 rate:value=>{const [id,n]=value.split(':').map(Number);state.stars[id]=state.stars[id]===n?0:n;commit(state.stars[id]?'Rating saved.':'Rating cleared.');},
 vote:id=>{
  const p=page(id);state.ratings[id]=!state.ratings[id];
  if(state.selection==='Member votes inform featuring'){
   const choices=children(p.p).sort((a,b)=>getScore(b).votes-getScore(a).votes);
   const winner=choices[0];
   if(winner&&getScore(winner).votes>0&&winner.tag!=='Featured')handlers.feature(winner.id);
  }
  commit(state.ratings[id]?'Path vote added.':'Path vote removed.');
 },
 contribute:id=>continuation(id),'edit-submission':id=>continuation(id,true),
 revision:id=>modal('Request revision',area('What would help this page?','note'),'Send revision request',f=>{
  const p=page(id);p.tag='Revision requested';p.revisionNote=f.get('note');
  if(typeof addWritingNotice==='function')addWritingNotice('revision-request',p,p.a,p.revisionNote);
  notify('Revision requested.');
 }),
 approve:id=>{
  const p=page(id);if(!publishable(page(p.p)))return notify('The parent page must be visible first.');
  const pending=p.tag==='In review'||p.tag==='Revision requested';
  p.tag='Open';
  if(pending&&typeof addWritingNotice==='function')addWritingNotice('submission-approved',p,p.a,'Your continuation was approved and is now in the tree.');
  commit('Approved. The page is now in the tree.');
 },
 'suggest-teaser':()=>{
  const body=$('#fields textarea[name="body"]').value.trim(), field=$('#fields input[name="teaser"]');
  if(!body)return notify('Write a little of the page first.');
  const first=body.split(/[.!?](?:\s|$)/)[0];
  field.value=first.length>110?first.slice(0,110).replace(/\s+\S*$/,'')+'…':first+'.';
  field.focus();notify('Local teaser preview. Edit it to avoid spoilers.');
 },
 'save-draft':id=>{
  const data=new FormData($('#form'));
  state.drafts[id]=Object.fromEntries([...data].filter(([k])=>k!=='image'));
  save();notify('Draft text saved in this browser.');
 },
 feedback:id=>{
  const p=page(id);
  modal('Critique '+p.t,'<p class="muted">Revision '+(p.revision||1)+' · '+authorLink(p.a)+'</p>'+
   list('Focus','focus',['Plot & continuity','Pacing','Character','Worldbuilding','Illustration','Line edit','General'])+
   textfield('Quoted passage (optional)','passage')+area('What would help the author revise?','body'),'Post critique',f=>{
    const critique={id:crypto.randomUUID(),author:state.profile.name,focus:f.get('focus'),passage:f.get('passage'),body:f.get('body'),revision:p.revision||1};
    (state.comments[id]??=[]).push(critique);
    if(typeof addWritingNotice==='function')addWritingNotice('critique',p,p.a,critique.body,critique.id);
    notify('Critique posted for this revision.');
   });
 },
 report:id=>{const p=page(id);reportTarget('Page',p.t,p,p.body);},
 'report-image':id=>{const p=page(id);reportTarget('Image',p?p.t+' illustration':state.title+' cover',p,p?.image||'cover.png',{cover:!p});},
 'report-post':id=>{const p=(state.discussions[room]||[]).find(x=>x.id===Number(id));if(p)reportTarget('Discussion',p.title,null,p.body,{room,postId:p.id});},
 'report-decision':decision,
 'save-page':id=>{
  const p=page(id), i=state.saved.findIndex(x=>x.key===state.projectKey&&x.id===p.id);
  if(i>=0)state.saved.splice(i,1);else state.saved.push({id:p.id,key:state.projectKey,title:p.t});
  commit(i>=0?'Bookmark removed.':'Saved to your reading shelf.');
 },
 'saved-page':value=>{const [key,id]=value.split(':');switchProject(key);select(id,'read');},
 room:x=>{room=x;go('guilds');},
 'follow-room':x=>{state.follows=state.follows.includes(x)?state.follows.filter(y=>y!==x):[...state.follows,x];commit();},
 discuss:x=>modal('Start a discussion',input('Title','title')+area('Post','body'),'Publish locally',f=>{(state.discussions[x]??=[]).push({id:Date.now(),author:state.profile.name,title:f.get('title'),body:f.get('body')});notify('Discussion posted in the prototype.');}),
 search:()=>modal('Search Netyarn',input('Title, genre, fandom, or format','query',searchTerm),'Search',f=>{searchTerm=f.get('query').trim();viewFilter='All';go('explore');}),
 'clear-search':()=>{searchTerm='';render();},
 message:to=>modal('New private message',input('To (pen name)','to',to)+area('Message','body'),'Save demo message',f=>{state.messages.push({from:state.profile.name,to:f.get('to'),body:f.get('body')});notify('Message added to the local inbox.');}),
 profile:()=>{
  const p=state.profile;
  modal('Edit personal page',input('Pen name','name',p.name)+area('Bio','bio',p.bio,false)+
   input('Roles (reader, reviewer, editor, writer, illustrator)','role',p.role)+textfield('Review specialties','skills',p.skills)+textfield('Interests','interests',p.interests)+textfield('Availability','availability',p.availability)+textfield('Featured work','featured',p.featured)+
   list('Theme','theme',['Journal','Midnight','Zine'],p.theme)+list('Profile audience','visibility',['Public','Guild','Private'],p.visibility)+list('Messaging','messages',['Message requests allowed','Guild members only','Closed'],p.messages),'Save personal page',f=>{Object.assign(p,Object.fromEntries(f));notify('Personal page updated.');});
 },
 edition:editionBuilder
});
Object.assign(views,{home,tree:workshopTree,read:workshopRead,review:workshopQueue,moderation,explore:discover,guilds:guildView,inbox,profile:richProfile,'project-settings':projectSettings,editions:richEditions});
const baseRender=render;
const routeLabel={home:'Home',workshop:'Workshop',tree:'Story tree',read:'Read',review:'Review queue',editions:'Editions',explore:'Explore',guilds:'Guilds & discussions',inbox:'Inbox',profile:'Personal page',moderation:'Moderation','project-settings':'Project settings'};
render=function(){
 baseRender();
 const route=routeFromHash();
 const project=['tree','read','review','editions','project-settings','rights'].includes(route);
 $('#breadcrumbs').hidden=project;
 $('#breadcrumbs').innerHTML=route==='home'?'<span aria-current="page">Home</span>':link('home','Home','')+'<span aria-hidden="true">/</span>'+(project&&route!=='tree'?link('tree',esc(state.title),'')+'<span aria-hidden="true">/</span>':'')+'<span aria-current="page">'+routeLabel[route]+'</span>';
 if(project){
  $('.hero h1').textContent=state.title;$('.hero p').textContent=state.summary;
  $('.projectbar strong').textContent=state.title;
  const hasCover=state.projectKey==='lighthouse'&&!state.coverHidden;
  $('#hero').classList.toggle('no-cover',!hasCover);
  $('.cover-report').hidden=!hasCover;
  $('.projectbar button[data-action="contribute"]').hidden=!canProceed(active());
  document.querySelector('.top a[href="#workshop"]').classList.add('active');
 }
 document.title=(project?state.title+' · ':'')+'Netyarn';
};
$('.skip').addEventListener('click',ev=>{ev.preventDefault();$('#view').focus();});
window.addEventListener('hashchange',()=>window.scrollTo(0,0));
render();
