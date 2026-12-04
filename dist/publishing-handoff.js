'use strict';

function editionPrintMarkup(edition){
 const credits=[...new Set(edition.path.map(p=>p.rightsOwner||p.a).filter(Boolean))];
 return '<article class="print-only edition-print-sheet"><header><h1>'+esc(edition.title)+'</h1>'+(edition.version?'<p>Version '+edition.version+'</p>':'')+'<p>Contributors: '+credits.map(esc).join(', ')+'</p></header>'+
  edition.path.map(p=>'<section><header><h2>'+esc(p.t)+'</h2>'+
   (p.subtitle?'<p class="manuscript-subtitle">'+esc(p.subtitle)+'</p>':'')+
   '<p>'+esc(p.rightsOwner||p.a)+(p.illustrator?' · Illustration by '+esc(p.illustrator):'')+'</p>'+
   ((p.ai||p.acceptedAi?.length)?'<p>AI disclosure: '+[p.ai,p.aiDetails,...(p.acceptedAi||[])].filter(Boolean).map(esc).join(' · ')+'</p>':'')+'</header>'+
   (p.image&&!p.imageHidden?'<img class="attachment" src="'+esc(p.image)+'" alt="'+esc(p.alt||'')+'">':'')+
   renderedManuscript(p,'edition-'+p.id)+'</section>').join('')+'</article>';
}

function printPathEdition(id){return printEdition(state.editions[id]);}
async function printEdition(edition){
 const view=$('#view');
 if(!edition||view.querySelector('.edition-print-sheet'))return;
 view.insertAdjacentHTML('beforeend',editionPrintMarkup(edition));
 const sheet=view.lastElementChild;
 const title=document.title;
 try{
  await Promise.allSettled([...sheet.querySelectorAll('img')].map(img=>img.decode()));
  document.title=edition.title+(edition.version?' - v'+edition.version:'');
  window.print();
 }finally{
  document.title=title;
  sheet.remove();
 }
}

function blockedNarrationPages(edition){
 return edition.path.filter(p=>{
  const current=page(p.id);
  return !rightsFor(p).audio||!current||!publishable(current)||!rightsFor(current).audio;
 });
}

function narrationPayload(edition){
 return {title:edition.title,author:edition.byline||[...new Set(edition.path.map(p=>p.rightsOwner||p.a).filter(Boolean))].join(', '),
  chapters:edition.path.map(p=>({...exchangeChapter(p),narrationAllowed:rightsFor(p).audio}))};
}

function openEditionNarration(index){
 const edition=state.editions[index];
 if(!edition)return;
 const storageKey='netyarn-narration:'+JSON.stringify([state.projectKey,index,edition.title]);
 let id=edition.narrationJob;
 try{id||=localStorage.getItem(storageKey);}catch{}
 const panel=document.createElement('dialog');
 panel.setAttribute('aria-labelledby','narration-heading');
 const projectKey=state.projectKey;
 panel.innerHTML='<form method="dialog"><button class="close" aria-label="Close">×</button></form>'+
  '<h2 id="narration-heading">Narrabind audiobook</h2><p><strong>'+esc(edition.title)+'</strong> · '+edition.path.length+' chapters</p>'+
  '<div class="narration-body" aria-live="polite"></div><div class="actions narration-actions"></div>';
 document.body.append(panel);
 panel.showModal();
 const body=panel.querySelector('.narration-body'),actions=panel.querySelector('.narration-actions');
 let timer;
 const blocked=()=>state.projectKey!==projectKey?edition.path:blockedNarrationPages(edition);
 const button=(label,handler)=>{
  const control=document.createElement('button');
  control.className='button primary';control.type='button';control.textContent=label;
  control.addEventListener('click',handler);
  actions.append(control);
 };
 const showBlocked=pages=>{
  body.innerHTML='<p>These chapters need audiobook permission or are unavailable.</p><ul>'+
   pages.map(p=>'<li>'+esc(p.t)+'</li>').join('')+'</ul>';
  actions.innerHTML='<a class="button" href="#rights">Rights &amp; credits</a>';
  actions.firstElementChild.addEventListener('click',()=>panel.close());
 };
 const remember=jobId=>{
  id=jobId;
  edition.narrationJob=jobId;
  try{if(jobId)localStorage.setItem(storageKey,jobId);else localStorage.removeItem(storageKey);}catch{}
 };
 async function request(operation){
  clearTimeout(timer);
  const post=operation!=='status';
  if(post&&blocked().length)return showBlocked(blocked());
  const url='/api/narration'+(id?'/'+id:'')+(operation==='retry'?'/retry':'');
  if(post){actions.replaceChildren();body.textContent='Preparing the Narrabind job…';}
  try{
   const response=await fetch(url,post?{method:'POST',headers:{'Content-Type':'application/json'},
    body:operation==='start'?JSON.stringify(narrationPayload(edition)):undefined}:undefined);
   const job=await response.json();
   if(response.status===404&&operation==='status'){
    remember(null);
    if(panel.open)void ready();
    return;
   }
   if(!response.ok)throw Error(job.error||'The local audiobook service could not respond.');
   remember(job.id);
   if(!panel.open)return;
   if(post)panel.querySelector('.close').focus();
   if(job.status==='running'){
    body.innerHTML='<p>'+esc(job.stage)+'</p><progress aria-label="Audiobook progress" max="100" value="'+Math.floor(job.progress*100)+'"></progress>';
    timer=setTimeout(()=>request('status'),2000);
    return;
   }
   actions.replaceChildren();
   if(job.status==='failed'){
    body.textContent=job.error;
    if(blocked().length)return showBlocked(blocked());
    return ready(job.error,'retry');
   }
   if(blocked().length)return showBlocked(blocked());
   body.textContent='Your chaptered audiobook is ready to download.';
   const download=document.createElement('a');
   download.className='button primary';
   download.href=url+'/download';
   download.download=manuscriptSlug(edition.title).slice(0,100)+'.m4b';
   download.textContent='Download M4B';
   actions.append(download);
  }catch(error){
   if(!panel.open)return;
   body.textContent=error.message;
   actions.replaceChildren();
   button(operation==='status'?'Check status':'Try again',()=>request(operation));
  }
 }
 async function ready(message,operation='start'){
  if(blocked().length)return showBlocked(blocked());
  body.textContent=message||'Checking the local Narrabind runtime…';
  actions.replaceChildren();
  let readiness;
  try{
   const response=await fetch('/api/narration/status',{cache:'no-store'});
   if(!response.ok)throw Error('The local audiobook service could not respond.');
   readiness=await response.json();
  }catch(error){
   readiness={ready:false,message:error.message};
  }
  if(!panel.open)return;
  if(!readiness.ready){
   body.textContent=readiness.message;
   button('Check again',()=>ready(message,operation));
   return;
  }
  body.textContent=message||'All chapters have audiobook permission. Narrabind will generate a chaptered M4B on this computer.';
  button(operation==='start'?'Generate audiobook':'Retry audiobook',()=>request(operation));
 }
 panel.addEventListener('close',()=>{clearTimeout(timer);panel.remove();});
 if(!hasLocalBridge())body.textContent='Open the local Netyarn Studio to generate an audiobook with Narrabind.';
 else if(id)void request('status');
 else ready();
}

Object.assign(handlers,{print:printPathEdition,audio:openEditionNarration});
