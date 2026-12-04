'use strict';
const seed = [
 {id:1,p:0,t:'A letter dated tomorrow',a:'Ada Rowan',tag:'Seed page',body:'By six, the sea had swallowed the road. Mara knew because the last telephone pole was gone, and because someone had slipped a dry envelope under the lighthouse door.\n\nInside was a letter in her own hand. The date was tomorrow.\n\nWhatever you do, it said, leave the light on.',teaser:'A warning arrives in Mara’s own handwriting.'},
 {id:2,p:1,t:'Follow the light',a:'June Bell',tag:'Featured',body:'Mara climbed the iron stairs. Halfway up, the beam went out. Far across the water, another light blinked twice. It was the signal her father had taught her for come home.',teaser:'A light across the water answers an old signal.'},
 {id:3,p:1,t:'Send a reply',a:'Eli Chen',tag:'Open',body:'Mara wrote three words: Who are you? She slid the paper through the gap under the door. A hand knocked, once, on the other side.',teaser:'Mara writes back and hears a knock.'},
 {id:4,p:2,t:'The other shore',a:'Mina Park',tag:'Ending',body:'When the tide pulled back, a narrow causeway glittered in the beam. On the far side her sister waited, barefoot and laughing, with a bundle of letters tied in red thread.',teaser:'The falling tide reveals a way across.'},
 {id:5,p:3,t:'A second envelope',a:'Sam Vale',tag:'In review',body:'The next envelope was wet. Mara held it to the lamp. There were two shadows inside.',teaser:'The reply comes with something unexpected.'}
];
const initial = {pages:seed, selected:1, audience:'Public', scope:'Anyone', genre:'Fantasy', age:'Young adult', notes:'Peril', ratings:{}, comments:{2:['Eli Chen: I love the signal. Could we plant a brief memory of her father in the opening?']}, reports:[], editions:[], profile:{name:'Mina Park',bio:'Speculative fiction, sharp pencils, and impossible coastlines.',role:'Writer, Beta reader',skills:'Plot & continuity, Worldbuilding',theme:'Journal'}, joined:false, posts:[]};
let state;
try {state=JSON.parse(localStorage.getItem('net-yarn-v1')) || initial;} catch {state=initial;}
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function authorLink(name){
 const author=esc(name);
 return author?'<button type="button" class="author-link" data-action="author-profile" data-id="'+author+'" aria-label="Open public profile for '+author+'">'+author+'</button>':'';
}
const page=id=>state.pages.find(p=>p.id===Number(id));
const active=()=>page(state.selected)||page(1);
const children=id=>state.pages.filter(p=>p.p===id && p.tag!=='In review' && p.tag!=='Revision requested' && !p.hidden);
function trail(p){
 const path=[],seen=new Set();
 for(let current=p;current&&!seen.has(current.id);current= current.p?page(current.p):null){
  path.push(current);seen.add(current.id);
 }
 return path.reverse();
}
const action=(key,label,cls='button',id='')=>'<button class="'+cls+'" data-action="'+key+'" data-id="'+id+'">'+actionContent(key,label)+'</button>';
const options=(values,current)=>values.map(v=>'<option'+(v===current?' selected':'')+'>'+esc(v)+'</option>').join('');
let viewFilter='All', toastTimer;
function notify(text){$('#toast').textContent=text;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('#toast').textContent='',3800);}
function save(){try {localStorage.setItem('net-yarn-v1',JSON.stringify(state));} catch {notify('Browser storage is full. This change is available until you reload.');}}
function select(id,route){state.selected=Number(id);save(); if(route&&location.hash!=='#'+route)location.hash=route;else render();}
function treeNode(p){
 const kids=children(p.id);
 return '<button class="node" data-action="select" data-id="'+p.id+'" aria-current="'+(p.id===active().id)+'"><span><strong>'+esc(p.t)+'</strong><small>'+esc(p.a)+'</small></span><span class="pill '+(p.tag==='Featured'?'featured':'')+'">'+esc(p.tag)+'</span></button>'+
 (kids.length?'<ul>'+kids.map(k=>'<li>'+treeNode(k)+'</li>').join('')+'</ul>':'');
}
function image(p){return p.image?'<img class="attachment" src="'+esc(p.image)+'" alt="'+esc(p.alt)+'">'+action('report-image','Report illustration','button',p.id):'';}
function comments(p){return (state.comments[p.id]||[]).map(c=>'<div class="row">'+esc(c)+'</div>').join('');}
function detail(p,full=false){
 return '<span class="pill">'+esc(p.tag)+'</span><h2 style="margin-top:10px">'+esc(p.t)+'</h2><p class="muted">By '+esc(p.a)+'</p>'+image(p)+'<p class="prose">'+esc(p.body)+'</p><div class="actions">'+
 (full?'':action('read','Read from here','button primary',p.id)+action('contribute','Continue this page','button',p.id))+action('feedback','Give feedback','button',p.id)+(p.p&&p.tag!=='In review'?action('vote',state.ratings[p.id]?'Following this path':'I’d follow this path','button',p.id):'')+action('report','Report page','button',p.id)+(p.p&&p.tag!=='In review'?action('feature',p.tag==='Featured'?'Remove feature':'Feature path','button',p.id):'')+'</div>'+comments(p);
}
function tree(){return '<div class="layout"><section class="panel"><h2>Story tree</h2><p class="muted">Select a page to read it or add what happens next.</p><div class="tree">'+treeNode(page(1))+'</div></section><aside class="panel">'+detail(active())+'</aside></div>';}
function featuredTrail(p){
 const kids=children(p.id);
 const next=kids.find(k=>k.tag==='Featured')||(kids.length===1?kids[0]:null);
 return next?[p,...featuredTrail(next)]:[p];
}
function read(){
 const p=active(), path=trail(p), kids=children(p.id).sort((a,b)=>Number(b.tag==='Featured')-Number(a.tag==='Featured'));
 return '<section class="panel reader"><details class="row" style="margin-bottom:14px"><summary>Featured reading path</summary><div class="crumbs">'+featuredTrail(page(1)).map(x=>action('read',esc(x.t),'button',x.id)).join('')+'</div></details><div class="crumbs">'+path.map(x=>action('read',esc(x.t),'button',x.id)).join('')+'</div>'+detail(p,true)+(path.length>1?'<details class="row"><summary>Recap the path so far</summary><p>'+path.slice(0,-1).map(x=>esc(x.teaser)).join(' ')+'</p></details>':'')+'<div class="row"><h3>'+(kids.length?'What happens next?':'End of this path for now')+'</h3>'+kids.map(x=>action('read',esc(x.t)+(x.tag==='Featured'?' · Featured':'')+'<small>'+esc(x.teaser)+'</small>','choice',x.id)).join('')+(!kids.length?action('contribute','Write what happens next','button primary',p.id):'')+'</div></section>';
}
function review(){
 const waiting=state.pages.filter(x=>x.tag==='In review');
 return '<section class="panel"><h2>Review queue</h2><p class="muted">Read submissions, give feedback, and decide what joins the tree.</p>'+ (waiting.map(p=>'<div class="row"><p><strong>'+esc(p.t)+'</strong> · '+esc(p.a)+'</p><small>Continues '+esc(page(p.p).t)+'</small>'+image(p)+'<p class="prose">'+esc(p.body)+'</p><div class="actions">'+action('feedback','Give feedback','button',p.id)+action('approve','Approve page','button primary',p.id)+action('report','Report page','button',p.id)+(p.p&&p.tag!=='In review'?action('feature',p.tag==='Featured'?'Remove feature':'Feature path','button',p.id):'')+'</div>'+comments(p)+'</div>').join('')||'<p>All submissions have been reviewed.</p>')+'</section><section class="panel" style="margin-top:16px"><h2>Moderation inbox</h2><p class="muted">Reports submitted in this prototype appear here.</p>'+ (state.reports.map((r,i)=>'<div class="row"><strong>'+esc(r.target)+'</strong> · '+esc(r.reason)+'<p>'+esc(r.details)+'</p>'+(r.done?'<span class="pill">Reviewed</span>':action('resolve','Mark reviewed','button',i))+'</div>').join('')||'<p>No reports in the inbox.</p>')+'</section>';
}
function editions(){
 return '<section class="panel"><h2>Editions</h2><p class="muted">Choose the final page of a reading path to assemble a manuscript with credits.</p>'+action('edition','Create edition','button primary')+
 state.editions.map((e,i)=>'<div class="row"><h3>'+esc(e.title)+'</h3><p>'+e.path.map(p=>esc(p.t)).join(' / ')+'</p><div class="actions">'+action('print','Print or save PDF','button',i)+action('audio','Narrabind audiobook','button',i)+'</div></div>').join('')+'</section>';
}
const projects=[
 ['The Lighthouse Letters','Fantasy','Young adult','A letter arrives at the lighthouse, dated tomorrow.'],
 ['A Treaty of Thorns','Romantasy','Adult','A rival court needs a wedding, and an alchemist needs an escape.'],
 ['The Unlit Satellites','Science Fiction','Adult','A rescue crew intercepts a transmission from a ship that has yet to launch.'],
 ['After the Last Episode','Fanfiction','Young adult','A fandom workshop for alternate endings.'],
 ['Milo and the Moon Kite','Picture Books','Ages 4–8','An illustrated read-aloud in search of feedback on page turns.'],
 ['The Missing Orchard','Mystery','Adult','The alibi works until someone checks the harvest calendar.']
];
function explore(){
 const tags=['All',...new Set([...projects.map(p=>p[1]),'Horror','Romance','Historical Fiction','Literary Fiction','Nonfiction'])];
 const matches=projects.filter(p=>viewFilter==='All'||p[1]===viewFilter);
 return '<div class="section-head"><h2>Explore</h2><p class="muted">Find a story to read or a community to write with.</p></div><div class="filters">'+tags.map(t=>action('filter',esc(t),'button '+(t===viewFilter?'active':''),esc(t))).join('')+'</div><div class="cards">'+matches.map(p=>'<article class="panel"><span class="pill">'+esc(p[1])+'</span><h3 style="margin-top:12px">'+esc(p[0])+'</h3><small>'+esc(p[2])+'</small><p>'+esc(p[3])+'</p>'+ (p===projects[0]?'<a class="button" href="#tree">Open project</a>':'<small>Sample listing</small>')+'</article>').join('')+(matches.length?'':'<p>No sample projects in this genre.</p>')+'</div>';
}
function guilds(){return '<section class="panel"><span class="pill">Invite-only workshop</span><h2 style="margin-top:9px">The Wednesday Workshop</h2><p>Fantasy · Mystery · Plot & continuity</p><p class="muted">A weekly draft exchange for writers and readers who enjoy untangling a good plot.</p>'+action('guild',state.joined?'Leave demo guild':'Join demo guild','button primary')+'</section><section class="panel" style="margin-top:16px"><h2>Guild discussion</h2><div class="row"><strong>What are you revising this week?</strong><p>Ada Rowan: I’m looking for someone to check the lighthouse timeline.</p></div>'+state.posts.map(p=>'<div class="row">'+esc(p)+'</div>').join('')+(state.joined?action('post','Reply to discussion'):'<p class="muted">Join the demo guild to reply.</p>')+'</section>';}
function profile(){
 const p=state.profile;
 return '<section class="panel"><div class="avatar" style="width:46px;margin:0 0 12px">'+esc(p.name.split(/\s+/).slice(0,2).map(x=>x[0]).join(''))+'</div><h2>'+esc(p.name)+'</h2><p>'+esc(p.bio)+'</p><p><strong>Roles</strong> · '+esc(p.role)+'</p><p><strong>Specialties</strong> · '+esc(p.skills)+'</p><p><strong>Theme</strong> · '+esc(p.theme)+'</p>'+action('profile','Edit personal page','button primary')+'</section>';
}
const views={tree,read,review,editions,explore,guilds,profile,workshop:()=>'',shared:()=>''};
function routeFromHash(){
 const hash=location.hash.slice(1);
 const route=hash.startsWith('inbox/')?'inbox':hash.startsWith('guilds/')?'guilds':hash.startsWith('forum/')?'forum':hash.startsWith('shared/')?'shared':hash;
 return Object.hasOwn(views,route)?route:'tree';
}
function render(){
 const route=routeFromHash();
 const project=['tree','read','review','editions','project-settings','rights'].includes(route);
 $('#hero').hidden=!project;$('#workspace').hidden=!project;
 document.body.classList.toggle('project-workspace-open',project);
 $('#audience').textContent=state.audience;
 $('.hero-meta').innerHTML=[state.genre,state.age,...(state.notes?[state.notes]:[])].map(x=>'<span>'+esc(x)+'</span>').join('');
 $('#count').textContent=state.pages.filter(p=>p.tag==='In review').length||'';
 $('.avatar').textContent=state.profile.name.split(/\s+/).slice(0,2).map(x=>x[0]).join('');
 document.body.dataset.theme=state.profile.theme;
 $('#view').innerHTML=views[route]();
 document.querySelectorAll('nav a, .account-tools a').forEach(a=>{const on=a.hash==='#'+route;a.classList.toggle('active',on);if(on)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
}
const dialog=$('#dialog');
function modal(title,fields,button,handler){
 $('#dialog-title').textContent=title;$('#fields').innerHTML=fields;$('#submit').textContent=button;
 $('#form').onsubmit=async ev=>{ev.preventDefault();const submit=$('#submit');submit.disabled=true;try {await handler(new FormData(ev.currentTarget));dialog.close();save();render();} catch(error){notify(error.message);} finally {submit.disabled=false;}};
 dialog.showModal();
}
const input=(label,name,value='',required=true)=>'<label>'+label+'<input name="'+name+'" value="'+esc(value)+'" '+(required?'required':'')+'></label>';
const area=(label,name,value='',required=true)=>'<label>'+label+'<textarea spellcheck="true" name="'+name+'" '+(required?'required':'')+'>'+esc(value)+'</textarea></label>';
const list=(label,name,values,current)=>'<label>'+label+'<select name="'+name+'">'+options(values,current)+'</select></label>';
function report(target){
 modal('Report '+target.kind,list('Reason','reason',['Inappropriate content','Harassment','Copyright concern','Missing content warning','Other'])+area('Details (optional)','details','',false),'Submit report',f=>{state.reports.push({target:target.title,reason:f.get('reason'),details:f.get('details')});notify('Report added to the demo moderation inbox.');});
}
function getImage(file){
 if(!file.size)return Promise.resolve('');
 if(!['image/png','image/jpeg','image/webp','image/gif'].includes(file.type)||file.size>1500000)throw Error('Choose a PNG, JPEG, WebP, or GIF under 1.5 MB.');
 return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Could not read the illustration.'));reader.readAsDataURL(file);});
}
const handlers={
 select:(id)=>select(id),
 read:(id)=>select(id,'read'),
 filter:(id)=>{viewFilter=id;render();},
 vote:(id)=>{state.ratings[id]=!state.ratings[id];save();render();},
 settings:()=>modal('Project settings',list('Who can read?','audience',['Private','Invite-only','Guild','Public'],state.audience)+list('Who can submit a continuation?','scope',['Project team','Invited contributors','Guild members','Anyone'],state.scope)+list('Genre','genre',['Fantasy','Romantasy','Science Fiction','Romance','Mystery','Fanfiction','Picture Books','Horror','Literary Fiction'],state.genre)+list('Intended reading age','age',['Ages 4–8','Middle grade','Young adult','Adult'],state.age)+input('Content notes','notes',state.notes,false),'Save settings',f=>{Object.assign(state,Object.fromEntries(f));notify('Project settings saved in this browser.');}),
 contribute:(id)=>{
  const p=page(id)||active();
  modal('Continue '+p.t,input('Page title','title')+area('What happens next?','body')+input('Spoiler-light teaser','teaser')+'<label>Illustration (optional)<input type="file" name="image" accept="image/png,image/jpeg,image/webp,image/gif"></label>'+input('Illustration description','alt','',false),'Submit for review',async f=>{
   const attachment=await getImage(f.get('image'));if(attachment&&!f.get('alt').trim())throw Error('Add a description for your illustration.');
   state.pages.push({id:Date.now(),p:p.id,t:f.get('title'),body:f.get('body'),teaser:f.get('teaser'),image:attachment,alt:f.get('alt'),a:state.profile.name,tag:'In review'});
   location.hash='review';notify('Page submitted for review.');
  });
 },
 feedback:(id)=>modal('Feedback on '+page(id).t,list('Focus','focus',['Plot & continuity','Pacing','Character','Worldbuilding','Illustration','Line edit','General'])+area('What did you notice?','body'),'Post feedback',f=>{(state.comments[id]??=[]).push(state.profile.name+' · '+f.get('focus')+': '+f.get('body'));notify('Feedback posted.');}),
 feature:(id)=>{
  const p=page(id), wasFeatured=p.tag==='Featured';
  children(p.p).forEach(sibling=>{if(sibling.tag==='Featured')sibling.tag=sibling.previousTag||'Open';});
  if(!wasFeatured){p.previousTag=p.tag;p.tag='Featured';}
  save();render();notify(wasFeatured?'Feature removed.':'Path featured.');
 },
 approve:(id)=>{page(id).tag='Open';save();render();notify('Page approved and added to the story tree.');},
 report:(id)=>report({kind:'page',title:page(id).t}),
 'report-image':(id)=>report({kind:'image',title:id?page(id).t+' illustration':'The Lighthouse Letters cover'}),
 resolve:(id)=>{state.reports[id].done=true;save();render();notify('Report marked reviewed.');},
 edition:()=>{
  const choices=state.pages.filter(p=>p.tag!=='In review' && p.tag!=='Revision requested' && !p.hidden);
  const fields=input('Edition title','title','The Lighthouse Letters')+'<label>Final page<select name="endpoint">'+choices.map(p=>'<option value="'+p.id+'" '+(p.id===4?'selected':'')+'>'+esc(p.t)+'</option>').join('')+'</select></label><label><span>Contributor and artwork permissions confirmed</span> <input style="width:auto" type="checkbox" required></label>';
  modal('Create a path edition',fields,'Save edition',f=>{state.editions.push({title:f.get('title'),path:structuredClone(trail(page(f.get('endpoint'))))});notify('Edition saved with pinned pages and credits.');});
 },
 profile:()=>modal('Edit personal page',input('Pen name','name',state.profile.name)+area('Bio','bio',state.profile.bio,false)+input('Roles','role',state.profile.role)+input('Review specialties','skills',state.profile.skills,false)+list('Theme','theme',['Journal','Midnight','Zine'],state.profile.theme),'Save profile',f=>{state.profile=Object.fromEntries(f);notify('Personal page updated.');}),
 guild:()=>{state.joined=!state.joined;save();render();notify(state.joined?'You joined the demo guild.':'You left the demo guild.');},
 post:()=>modal('Reply to the guild',area('Reply','body'),'Post reply',f=>{state.posts.push(state.profile.name+': '+f.get('body'));notify('Reply posted.');})
};
document.addEventListener('click',ev=>{const b=ev.target.closest('[data-action]');if(b&&Object.hasOwn(handlers,b.dataset.action))handlers[b.dataset.action](b.dataset.id);});
$('.close').onclick=()=>dialog.close();
window.addEventListener('hashchange',()=>render());
render();
