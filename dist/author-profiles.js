'use strict';

const authorDialog=$('#author-dialog');
const demoAuthors={
 'Ada Rowan':{bio:'I write coastal mysteries and help host the Wednesday Workshop.',roles:['Writer','Steward']},
 'June Bell':{bio:'I write speculative fiction about families, memory, and the things we leave behind.',roles:['Writer','Beta reader']},
 'Eli Chen':{bio:'I like strange maps, impossible letters, and checking whether a story’s timeline holds together.',roles:['Writer','Reviewer']},
 'Sam Vale':{bio:'I write short speculative fiction and collaborate on branching stories.',roles:['Writer']}
};
state.followedAuthors??=[];
let viewedAuthor='', authorCompose=false, authorNotice='', authorTrigger=null;
const demoSeedAuthors={treaty:'June Bell',satellites:'Eli Chen',episode:'Sam Vale',milo:'Mina Park',orchard:'Ada Rowan'};
function directoryAuthor(key){
 return projectSnapshot(key)?.pages.find(p=>!p.p)?.a||(key==='lighthouse'?seed[0].a:demoSeedAuthors[key]);
}
function publicAuthor(name){
 if(name===state.profile.name){
  if((state.profile.visibility||'Public')!=='Public')return {name,private:true};
  return {name,bio:state.profile.bio||profileValue('about'),roles:words(state.profile.role),avatar:profileValue('avatar'),
   location:profileValue('location'),pronouns:profileValue('pronouns'),own:true};
 }
 return {name,...(Object.hasOwn(demoAuthors,name)?demoAuthors[name]:{})};
}
function publicProjects(){
 const projects=new Map(Object.entries(state.projects));
 projects.set(state.projectKey,state);
 if(!projects.has('lighthouse'))projects.set('lighthouse',{title:demoTitle,audience:'Public',pages:seed,comments:initial.comments});
 for(const item of sampleProjects){
  if(!projects.has(item.id))projects.set(item.id,freshProject(item,{author:demoSeedAuthors[item.id]}));
 }
 return [...projects].filter(([,p])=>p.audience==='Public');
}
function authorWorks(name){
 const stories=[], contributions=[];
 for(const [key,project] of publicProjects()){
  for(const p of project.pages){
   if(!visibleIn(project,p))continue;
   const authored=p.a===name;
   const illustrated=p.illustrator===name&&!p.imageHidden;
   const critiqued=(project.comments?.[p.id]||[]).some(c=>typeof c==='string'?c.startsWith(name+':'):c.author===name);
   if(!authored&&!illustrated&&!critiqued)continue;
   const work={key,id:p.id,name:p.t,project:project.title,teaser:p.teaser,excerpt:p.body,
    credits:[authored?(p.p?'Continuation':'Story seed'):'',illustrated?'Illustration':'',critiqued?'Critique':''].filter(Boolean)};
   if(!p.p&&authored)stories.push(work);else contributions.push(work);
  }
 }
 return {stories,contributions};
}
function worksList(entries,empty){
 return entries.map(w=>'<article class="author-work"><div><strong>'+esc(w.name)+'</strong><small>'+esc(w.project)+' · '+esc(w.credits.join(' · '))+'</small></div>'+
  (w.teaser?'<p>'+esc(w.teaser)+'</p>':'')+
  ((!w.credits.every(c=>c==='Critique')&&w.excerpt)?'<details><summary>Read a preview</summary><p class="prose">'+esc(w.excerpt.slice(0,420))+(w.excerpt.length>420?'…':'')+'</p></details>':'')+
  dynAction('author-open-work','Open in story map',w.key+':'+w.id)+'</article>').join('')||'<p class="muted">'+empty+'</p>';
}
function authorCard(){
 const profile=publicAuthor(viewedAuthor);
 const initials=profile.name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join('').toUpperCase();
 const followed=state.followedAuthors.includes(viewedAuthor);
 const pic=profile.avatar?profileImage(profile.avatar,'Portrait of '+profile.name,'personal-avatar-photo'):esc(initials);
 const close='<button class="close" type="button" data-action="author-close" aria-label="Close public profile">'+lucideIcon('x')+'</button>';
 if(authorCompose){
  authorDialog.innerHTML=close+'<h2 id="author-dialog-title">Local message for '+esc(viewedAuthor)+'</h2><form id="author-message-form">'+
   area('Message','body')+'<div class="actions"><button class="button primary" type="submit">'+iconLabel('save','Save in local Inbox')+'</button>'+
   action('author-message-back','Back to profile')+'</div><p class="muted">This message stays in this browser. Use Shared Workshop’s Inbox for direct delivery.</p></form>';
  authorDialog.querySelector('textarea')?.focus();
  return;
 }
 const identity='<div class="author-identity"><div class="author-avatar">'+pic+'</div><div><small>PUBLIC PROFILE</small><div class="profile-name-line"><h2 id="author-dialog-title">'+esc(profile.name)+'</h2></div>'+
  ([profile.pronouns,profile.location].filter(Boolean).length?'<p class="report-meta">'+[profile.pronouns,profile.location].filter(Boolean).map(esc).join(' · ')+'</p>':'')+'</div></div>';
 if(profile.private){authorDialog.innerHTML=close+identity+'<p class="note">This profile is not public.</p>';return;}
 const works=authorWorks(profile.name);
 authorDialog.innerHTML=close+identity+
  (profile.bio?'<p>'+esc(profile.bio)+'</p>':'')+
  (profile.roles?.length?'<div class="stats">'+profile.roles.map(pill).join(' ')+'</div>':'')+
  (!profile.own?'<div class="actions"><button class="button '+(followed?'':'primary')+'" aria-pressed="'+followed+'" data-action="author-follow">'+
   iconLabel('bookmark',followed?'Following':'Follow author')+'</button>'+action('author-message',iconLabel('send','Message'))+'</div>':'')+
  (authorNotice?'<p class="note" role="status">'+esc(authorNotice)+'</p>':'')+
  '<section class="row"><h3>Stories</h3>'+worksList(works.stories,'No public stories yet.')+'</section>'+
  '<section class="row"><h3>Contributions</h3>'+worksList(works.contributions,'No public contributions yet.')+'</section>';
}
function openAuthor(name,trigger){
 if(!name)return;
 viewedAuthor=name;authorCompose=false;authorNotice='';
 if(!authorDialog.open)authorTrigger=trigger||document.activeElement;
 authorCard();
 if(!authorDialog.open)authorDialog.showModal();
}
Object.assign(handlers,{
 'author-profile':name=>openAuthor(name),
 'author-close':()=>authorDialog.close(),
 'author-follow':()=>{
  if(!viewedAuthor||publicAuthor(viewedAuthor).own||publicAuthor(viewedAuthor).private)return;
  const index=state.followedAuthors.indexOf(viewedAuthor);
  if(index>=0)state.followedAuthors.splice(index,1);else state.followedAuthors.push(viewedAuthor);
  save();authorNotice=index>=0?'Author unfollowed.':'Author followed. Find them on your writing desk.';
  authorCard();authorDialog.querySelector('[data-action="author-follow"]')?.focus();
 },
 'author-message':()=>{authorCompose=true;authorCard();},
 'author-message-back':()=>{authorCompose=false;authorCard();authorDialog.querySelector('[data-action="author-message"]')?.focus();},
 'author-open-work':ref=>{
  const [key,id]=ref.split(':');
  if(!projectSnapshot(key)&&sampleProjects.some(project=>project.id===key)){
   const sample=sampleProjects.find(project=>project.id===key);
   state.projects[key]=freshProject(sample,{author:demoSeedAuthors[key]});
  }
  authorDialog.close();
  if(dialog.open)dialog.close();
  openPageRef(key,id);
 }
});
authorDialog.addEventListener('close',()=>{if(authorTrigger?.isConnected)authorTrigger.focus({preventScroll:true});authorTrigger=null;});
authorDialog.addEventListener('submit',event=>{
 if(event.target.id!=='author-message-form')return;
 event.preventDefault();
 const body=new FormData(event.target).get('body').trim();
 if(!body||viewedAuthor===state.profile.name)return;
 state.messages.push({from:state.profile.name,to:viewedAuthor,body});
 save();authorCompose=false;authorNotice='Message saved in your local Inbox.';
 authorCard();authorDialog.querySelector('[data-action="author-message"]')?.focus();
});
const previousOpenProject=handlers['open-project'];
handlers['open-project']=key=>{
 if(!projectSnapshot(key)&&Object.hasOwn(demoSeedAuthors,key)){
  const sample=sampleProjects.find(p=>p.id===key);
  state.projects[key]=freshProject(sample,{author:demoSeedAuthors[key]});
 }
 previousOpenProject(key);
};
const homeWithReading=views.home;
views.home=()=>homeWithReading()+
 '<section class="panel followed-authors"><h2>Followed authors</h2>'+
 (state.followedAuthors.length?'<div class="actions">'+state.followedAuthors.map(authorLink).join('')+'</div>':'<p class="muted">Follow an author from their public profile.</p>')+'</section>';
render();
