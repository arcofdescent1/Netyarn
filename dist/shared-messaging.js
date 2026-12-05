'use strict';

let messenger=null,quickMessenger=null,sharedInboxReturn=null,quickLoad=0,inboxBadgeLoad=0;
const messengerDrafts=new Map();
views.inbox=()=> '';
const messengerAccount=()=>sharedAccount?.id||demoMessengerAccount;
const messengerBase=()=>sharedAccount?'#shared/inbox':'#inbox';
const messengerAtInbox=()=>sharedAccount?sharedArgs()[0]==='inbox':routeFromHash()==='inbox';
async function messengerRequest(account,endpoint,data){
 return account===demoMessengerAccount?demoMessengerRequest(endpoint,data):sharedRequest(endpoint,data);
}
const sharedQuickInbox=document.createElement('section');
sharedQuickInbox.id='shared-quick-inbox';
sharedQuickInbox.setAttribute('popover','auto');
sharedQuickInbox.setAttribute('aria-label','Inbox');
document.body.append(sharedQuickInbox);
const inboxEnvelope=$('#header-inbox');
function updateInboxEnvelope(){
 const target='shared-quick-inbox';
 if(inboxEnvelope.getAttribute('popovertarget')===target)return;
 const previous=document.getElementById(inboxEnvelope.getAttribute('popovertarget'));
 if(previous?.matches(':popover-open'))previous.hidePopover();
 inboxEnvelope.setAttribute('popovertarget',target);
 if(!inboxEnvelope.querySelector('svg'))inboxEnvelope.insertAdjacentHTML('afterbegin',lucideIcon('mail'));
 inboxEnvelope.setAttribute('aria-label','Inbox');
 inboxEnvelope.querySelector('.unread-badge').hidden=true;
}
async function refreshInboxBadge(){
 const account=messengerAccount(),id=++inboxBadgeLoad;
 try{
  const {count,avatar}=await messengerRequest(account,'chat-unread');
  if(messengerAccount()!==account||inboxBadgeLoad!==id)return;
  const badge=inboxEnvelope.querySelector('.unread-badge');
  badge.textContent=count>99?'99+':count;badge.hidden=count===0;
  inboxEnvelope.setAttribute('aria-label',count?'Inbox, '+count+' unread':'Inbox');
  const profile=$('#shared-profile-shortcut');
  if(profile&&!profile.hidden&&profile.dataset.avatar!==avatar){
   profile.dataset.avatar=avatar;profile.innerHTML=messengerAvatar({...sharedAccount,avatar});
  }
 }catch{}
}
function messengerDraft(account,thread){
 const key=account+':'+(thread?thread.kind+':'+thread.key:'compose');
 if(!messengerDrafts.has(key))messengerDrafts.set(key,{body:'',to:'',reply:null,request:crypto.randomUUID()});
 return messengerDrafts.get(key);
}
function messengerMounted(data){
 return Boolean(data&&messengerAccount()===data.account&&(data.quick?
  quickMessenger===data&&sharedQuickInbox.matches(':popover-open'):messenger===data&&messengerAtInbox()));
}
function messengerFilters(data){
 const filters=[['all','All','mail'],['unread','Unread','bell'],['people','People','user'],['group','Groups','users'],['guild','Guilds','shield-user']];
 return filters.map(([id,label,icon])=>'<button type="button" class="button" data-chat-filter="'+id+'" aria-pressed="'+
  (id===data.filter)+'">'+iconLabel(icon,label)+'</button>').join('');
}
function closeSharedMessenger(){messenger?.ai?.abort();messenger=null;}
function messengerHref(kind,key){
 return messengerBase()+(kind==='direct'&&sharedAccount?'/'+encodeURIComponent(key):'/'+kind+'/'+encodeURIComponent(key));
}
function messengerEndpoint(kind,key){
 return 'chat-thread/'+kind+'/'+encodeURIComponent(key);
}
function messengerAvatar(person,kind=''){
 if(person?.avatar)return '<img class="messenger-avatar" src="'+esc(person.avatar)+'" alt="">';
 const initials=person?.name.trim().split(/\s+/).slice(0,2).map(word=>[...word][0]).join('').toUpperCase();
 return '<span class="messenger-avatar'+(kind?' messenger-'+kind.toLowerCase():'')+'" aria-hidden="true">'+(initials?esc(initials):lucideIcon(communityIcon(kind)))+'</span>';
}
function messengerFaces(thread){
 const people=thread.people.slice(0,2);
 return '<span class="messenger-faces">'+(people.length?people.map(person=>messengerAvatar(person)).join(''):messengerAvatar(null,thread.spaceKind))+'</span>';
}
function messengerTimestamp(value,day=false){
 if(!value)return '';
 const date=new Date(value);
 return '<time datetime="'+date.toISOString()+'">'+esc(day?
  date.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}):
  date.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}))+'</time>';
}
function messengerRows(data){
 const needle=data.query.trim().toLowerCase();
 const match=data.threads.filter(thread=>(data.filter==='all'||data.filter==='unread'&&thread.unread>0||
  data.filter==='people'&&thread.kind!=='community'||thread.spaceKind?.toLowerCase()===data.filter)&&
  [thread.title,thread.spaceKind,...thread.people.map(person=>person.handle)].some(value=>value?.toLowerCase().includes(needle)));
 return match.map(thread=>{
  const active=thread.kind===data.thread?.kind&&thread.key===data.thread?.key;
  const person=thread.kind==='direct'?thread.people[0]:null;
  const label=thread.title+(person?.handle?' @'+person.handle:'')+(thread.unread&&!active?' · '+thread.unread+' unread':'');
  return '<a class="messenger-thread" href="'+messengerHref(thread.kind,thread.key)+'"'+(active?' aria-current="page"':'')+
   (data.quick?' data-peek-thread="'+esc(thread.kind+'/'+encodeURIComponent(thread.key))+'"':'')+' aria-label="'+esc(label)+'">'+messengerFaces(thread)+'<span class="messenger-thread-text"><strong>'+esc(thread.title)+'</strong>'+
   '<small>'+esc(thread.body||thread.spaceKind||'No messages yet')+'</small></span>'+
   '<span class="messenger-thread-meta">'+messengerTimestamp(thread.created,true)+(thread.unread&&!active?'<span class="messenger-unread">'+thread.unread+'</span>':'')+
   '</span></a>';
 }).join('')||'<p class="muted">'+(needle?'No matching conversations.':'No conversations yet.')+'</p>';
}
function messengerMessages(thread){
 if(!thread.messages.length)return '<p class="messenger-empty">Start the conversation with a message.</p>';
 let previousDay='';
 return thread.messages.map(message=>{
  const day=new Date(message.created).toDateString(),mine=message.sender===(sharedAccount?.id||state.profile.name);
  const divider=!message.created||day===previousDay?'':'<div class="messenger-day">'+messengerTimestamp(message.created,true)+'</div>';
  previousDay=day;
  return divider+'<article class="messenger-message'+(mine?' mine':'')+'" id="chat-message-'+esc(message.id)+'">'+
   messengerAvatar({name:message.senderName,avatar:message.avatar})+'<div class="messenger-bubble">'+
   '<header><strong>'+esc(message.senderName)+'</strong>'+messengerTimestamp(message.created)+
   (!thread.archived?'<button type="button" class="messenger-reply-button" data-chat-reply="'+esc(message.id)+'" title="Reply to message" aria-label="Reply to '+esc(message.senderName)+'">'+
    lucideIcon('message-square')+'</button>':'')+'</header>'+
   (message.reply?'<blockquote><strong>'+esc(message.reply.author)+'</strong> '+esc(message.reply.text)+'</blockquote>':'')+
   '<p>'+esc(message.body)+'</p>'+
   (sharedStaging&&!mine?'<details class="site-report"><summary>'+iconLabel('flag','Report message')+'</summary>'+
    '<form data-shared-form="chat-report" data-chat-kind="'+esc(thread.kind)+'" data-chat-key="'+esc(thread.key)+'" data-message="'+esc(message.id)+'">'+
    '<label>Reason<textarea name="reason" required maxlength="2000"></textarea></label>'+sharedButton('Send report','flag')+'<p role="status" data-chat-report-result></p></form></details>':'')+
   (message.project_link?sharedAction(sharedPath(message.project_link),'Open project','book-open'):'')+'</div></article>';
 }).join('');
}
function messengerComposer(data,to){
 const thread=data.thread;
 if(thread?.archived)return '<p class="note">This chat is archived and read-only.</p>';
 return '<form data-shared-form="message" class="messenger-composer">'+
  (thread?'':'<label>To<input name="to" value="'+esc(data.draft.to||to||'')+'" required maxlength="270" placeholder="'+(data.demo?'Ada Rowan, Eli Chen':'@handle, @another-handle')+'"></label><p class="muted">Separate '+(data.demo?'names':'handles')+' with commas for a private group message.</p>')+
  '<div data-chat-reply-preview></div><label>Message<textarea name="body" rows="2" maxlength="5000" required placeholder="Write a message…">'+esc(data.draft.body)+'</textarea></label>'+
  '<div data-chat-ai-result></div><div class="actions"><button type="button" class="button" data-chat-ai>'+iconLabel('sparkles','NetyarnAI')+'</button>'+
  sharedButton('Send message','send')+'</div></form>';
}
function drawMessengerReply(data){
 const slot=data.view.querySelector('[data-chat-reply-preview]');
 if(!slot)return;
 const reply=data.draft.reply;
 slot.innerHTML=reply?'<blockquote>Replying to <strong>'+esc(reply.senderName)+'</strong> · '+esc(reply.body.slice(0,160))+
  '<button type="button" class="button" data-chat-cancel-reply aria-label="Cancel reply">'+lucideIcon('x')+'</button></blockquote>':'';
}
function drawMessengerMessages(data,{bottom=false}={}){
 const history=data.view.querySelector('[data-chat-history]');
 if(!history||!data.thread)return;
 const scroll=history.scrollTop;
 history.innerHTML=(data.thread.more?'<button type="button" class="button messenger-older" data-chat-older>Load earlier messages</button>':'')+
  '<div data-chat-messages>'+messengerMessages(data.thread)+'</div>';
 history.scrollTop=bottom?history.scrollHeight:scroll;
}
async function markMessengerRead(data){
 if(!data.thread||document.hidden||!messengerMounted(data))return;
 const history=data.view.querySelector('[data-chat-history]');
 if(!history||!history.offsetParent||history.scrollHeight-history.scrollTop-history.clientHeight>=85)return;
 const position=data.thread.messages.at(-1)?.seq;
 if(!position||position===data.read)return;
 const {kind,key}=data.thread;
 try{
  await messengerRequest(data.account,'chat-read',{kind,key,position});
  if(messengerMounted(data)){data.read=position;void refreshInboxBadge();}
 }catch{}
}
async function refreshMessenger(data=messenger){
 if(!messengerMounted(data)||data.loading||document.hidden)return;
 data.loading=true;
 try{
  const [inbox,thread]=await Promise.all([messengerRequest(data.account,'chat-inbox'),data.thread?
   messengerRequest(data.account,messengerEndpoint(data.thread.kind,data.thread.key)):null]);
  if(!messengerMounted(data))return;
  const rows=data.view.querySelector('[data-chat-threads]'),fingerprint=JSON.stringify(inbox.threads);
  if(fingerprint!==data.fingerprint){
   const focused=document.activeElement?.closest('.messenger-thread')?.hash;
   data.threads=inbox.threads;data.fingerprint=fingerprint;if(rows)rows.innerHTML=messengerRows(data);
   if(focused&&rows)[...rows.querySelectorAll('a')].find(link=>link.hash===focused)?.focus({preventScroll:true});
  }
  if(thread&&thread.archived!==data.thread.archived){
   if(data.quick)void openQuickMessenger(thread.kind,thread.key);else render();return;
  }
  if(thread&&JSON.stringify(thread.messages)!==JSON.stringify(data.thread.messages.slice(-thread.messages.length))){
   const old=data.thread.messages,earlier=old.filter(item=>item.seq<(thread.messages[0]?.seq??0));
   const history=data.view.querySelector('[data-chat-history]');
   const bottom=history.scrollHeight-history.scrollTop-history.clientHeight<85;
   data.thread={...thread,messages:[...earlier,...thread.messages],more:earlier.length?data.thread.more:thread.more};
   drawMessengerMessages(data,{bottom});
  }
  data.view.querySelector('[data-chat-update]').textContent='';
  await markMessengerRead(data);
 }catch(error){
  if(!messengerMounted(data))return;
  if(error.status===404||error.status===401){if(data.quick)void openQuickMessenger();else render();return;}
  const status=data.view.querySelector('[data-chat-update]');
  if(status)status.textContent='Inbox couldn’t refresh. Retrying shortly.';
 }finally{data.loading=false;}
}
async function openSharedMessenger(view,renderId,id,tab){
 const account=messengerAccount(),demo=account===demoMessengerAccount,compose=id==='compose'&&tab==='new';
 const kind=tab&&['direct','room','community'].includes(id)?id:'direct';
 const key=compose?null:tab?decodeURIComponent(tab):id&&decodeURIComponent(id);
 messenger?.ai?.abort();
 messenger=null;
 view.innerHTML='<p role="status">Loading conversations…</p>';
 try{
  const inbox=await messengerRequest(account,'chat-inbox');
  const first=demo&&!id?inbox.threads[0]:null;
  const thread=key||first?await messengerRequest(account,messengerEndpoint(first?.kind||kind,first?.key||key)):null;
  if(renderId!==sharedRenderId||messengerAccount()!==account)return;
  const data=messenger={view,account,demo,thread,threads:inbox.threads,filter:'all',query:'',draft:messengerDraft(account,thread),fingerprint:JSON.stringify(inbox.threads)};
  const back=demo||sharedInboxReturn?.account===account?'<div class="messenger-location">'+
   (demo||sharedInboxReturn?.demo?inboxStoryMapLink():sharedAction(sharedInboxReturn.href,'Back to story map','chevron-left','messenger-back'))+'</div>':'';
  const title=thread?'<header class="messenger-conversation-head">'+messengerFaces(thread)+'<div><h2>'+esc(thread.title)+'</h2><p>'+
   esc(thread.kind==='direct'?(demo?'Direct conversation':'@'+thread.key):thread.kind==='room'?'Private group · '+(thread.people.length+1)+' people':thread.spaceKind+' member chat')+'</p></div></header>':
   '<header class="messenger-conversation-head"><h2>New message</h2></header>';
  view.innerHTML='<div class="shared-workspace">'+back+
   '<div class="messenger-layout'+(thread&&(!demo||id)||compose?' is-open':'')+'"><aside class="panel messenger-rail"><div class="messenger-rail-heading"><h1>Inbox</h1>'+
   sharedAction(messengerBase()+'/compose/new','New message','plus','button primary')+'</div>'+
   '<label class="messenger-search">'+lucideIcon('search')+'<input id="messenger-search" type="search" placeholder="Find a conversation" aria-label="Find a conversation"></label>'+
   '<div class="messenger-filters" aria-label="Conversation filters">'+messengerFilters(data)+'</div>'+
   '<nav data-chat-threads aria-label="Conversations">'+messengerRows(data)+'</nav></aside>'+
   '<section class="panel messenger-conversation"><a class="button messenger-mobile-back" href="'+messengerBase()+'">'+iconLabel('chevron-left','All conversations')+'</a>'+title+
   '<p role="status" data-chat-update></p>'+(thread?'<div class="messenger-history" data-chat-history tabindex="0" aria-label="Messages"></div>':'')+
   messengerComposer(data,key)+'</section></div></div>';
  drawMessengerMessages(data,{bottom:true});drawMessengerReply(data);
  view.querySelector('[data-chat-history]')?.addEventListener('scroll',()=>void markMessengerRead(data),{passive:true});
  void markMessengerRead(data);
 }catch(error){
  if(renderId===sharedRenderId)view.innerHTML=sharedShell('Inbox','',
   '<p class="note" role="alert">'+esc(error.message)+'</p>'+sharedAction(messengerBase(),'All conversations','chevron-left'));
 }
}
async function sendMessengerMessage(form,values){
 const data=form.closest('#shared-quick-inbox')?quickMessenger:messenger,thread=data?.thread;
 if(!data||data.account!==messengerAccount())throw Error('Reopen this conversation.');
 const box=form.elements.body;
 data.sending=true;box.readOnly=true;data.ai?.abort();
 let result;
 try{
  result=await messengerRequest(data.account,'chat-send',{kind:thread?.kind||'compose',key:thread?.key||values.to,
   body:values.body,parent:data.draft.reply?.id,request:data.draft.request});
 }finally{data.sending=false;box.readOnly=false;}
 Object.assign(data.draft,{body:'',to:'',reply:null,request:crypto.randomUUID()});
 const href=messengerHref(result.kind,result.key);
 if(!form.isConnected)return;
 if(data.quick||location.hash===href||data.demo&&thread){
  form.elements.body.value='';form.querySelector('[data-chat-ai-result]').replaceChildren();
  drawMessengerReply(data);await refreshMessenger(data);form.elements.body.focus();
 }else location.hash=href;
}
async function messengerWritingHelp(data,button){
 const form=button.closest('form'),box=form.elements.body,original=box.value;
 const result=form.querySelector('[data-chat-ai-result]');
 if(data.sending)return;
 if(!original.trim()){result.textContent='Write a rough message or a short brief first.';return;}
 if(!hasLocalBridge()&&!(sharedStaging&&hostedStudioAiEnabled)){result.textContent='NetyarnAI is temporarily unavailable.';return;}
 button.disabled=true;
 const request=new AbortController();data.ai=request;
 result.textContent='Drafting from the text you entered…';
 try{
  let text;
  if(sharedStaging){
   ({text}=await sharedRequest('chat-ai',{text:original}));
  }else{
   const response=await fetch(qwenApi+'/chat',{method:'POST',headers:{'Content-Type':'application/json'},signal:request.signal,
   body:JSON.stringify({model:state.studioPrefs.model,messages:[
    {role:'system',content:'Turn the user’s draft or brief into one clear, friendly chat message. Preserve their intent and do not add unsupported claims. Return only the proposed message.'},
    {role:'user',content:original}
   ]})});
   const output=await response.json();text=output.message?.content;
   if(!response.ok)throw Error(output.error||'NetyarnAI did not return a usable draft.');
  }
  if(typeof text!=='string'||!text.trim()||text.length>5000)throw Error('NetyarnAI did not return a usable draft.');
  if(!form.isConnected||request.signal.aborted)return;
  if(box.value!==original){result.textContent='Your message changed. Ask again to draft from the current text.';return;}
  data.aiDraft={original,text};
  result.innerHTML='<div class="messenger-ai-preview"><strong>NetyarnAI draft</strong><p>'+esc(text)+'</p>'+
   '<button type="button" class="button" data-chat-use-ai>Use in composer</button> <button type="button" class="button" data-chat-dismiss-ai>Dismiss</button></div>';
 }catch(error){if(form.isConnected&&!request.signal.aborted)result.textContent=error.message;}
 finally{if(data.ai===request)data.ai=null;button.disabled=false;}
}
async function messengerAvatarUpload(form){
 const file=form.elements.photo.files[0];
 if(!file||file.size>6000000||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('Choose a PNG, JPEG, or WebP up to 6 MB.');
 const picture=await createImageBitmap(file);
 const canvas=document.createElement('canvas');canvas.width=canvas.height=96;
 const side=Math.min(picture.width,picture.height);
 canvas.getContext('2d',{alpha:false}).drawImage(picture,(picture.width-side)/2,(picture.height-side)/2,side,side,0,0,96,96);
 picture.close();
 return sharedRequest('chat-avatar',{image:canvas.toDataURL('image/jpeg',0.78)});
}
document.addEventListener('input',event=>{
 const data=event.target.closest('#shared-quick-inbox')?quickMessenger:messenger;
 if(!messengerMounted(data))return;
 if(event.target.id==='messenger-search'){
  data.query=event.target.value;data.view.querySelector('[data-chat-threads]').innerHTML=messengerRows(data);
 }
 if(event.target.matches('.messenger-composer [name="body"]'))data.draft.body=event.target.value;
 if(event.target.matches('.messenger-composer [name="to"]'))data.draft.to=event.target.value;
});
document.addEventListener('click',async event=>{
 const data=event.target.closest('#shared-quick-inbox')?quickMessenger:messenger;
 if(!messengerMounted(data))return;
 const button=event.target.closest('[data-chat-filter],[data-chat-reply],[data-chat-cancel-reply],[data-chat-older],[data-chat-ai],[data-chat-use-ai],[data-chat-dismiss-ai]');
 if(!button)return;
 if(button.dataset.chatFilter){
  data.filter=button.dataset.chatFilter;
  for(const filter of data.view.querySelectorAll('[data-chat-filter]'))filter.setAttribute('aria-pressed',String(filter===button));
  data.view.querySelector('[data-chat-threads]').innerHTML=messengerRows(data);
 }else if(button.dataset.chatReply||button.hasAttribute('data-chat-cancel-reply')){
  data.draft.reply=data.thread.messages.find(message=>message.id===button.dataset.chatReply)||null;
  drawMessengerReply(data);data.view.querySelector('[name="body"]')?.focus();
 }else if(button.hasAttribute('data-chat-ai'))void messengerWritingHelp(data,button);
 else if(button.hasAttribute('data-chat-use-ai')||button.hasAttribute('data-chat-dismiss-ai')){
  const form=button.closest('form'),box=form.elements.body;
  if(button.hasAttribute('data-chat-use-ai')&&data.aiDraft?.original===box.value){
   box.value=data.aiDraft.text;data.draft.body=box.value;
  }
  form.querySelector('[data-chat-ai-result]').replaceChildren();box.focus();
 }else if(!data.loading){
  data.loading=true;button.disabled=true;
  try{
   const {kind,key,messages}=data.thread;
   const earlier=await messengerRequest(data.account,messengerEndpoint(kind,key)+'/'+messages[0].seq);
   if(!messengerMounted(data))return;
   const history=data.view.querySelector('[data-chat-history]'),height=history.scrollHeight;
   data.thread.messages=[...earlier.messages,...messages];data.thread.more=earlier.more;
   drawMessengerMessages(data);history.scrollTop+=history.scrollHeight-height;
  }catch(error){notify(error.message);button.disabled=false;}
  finally{data.loading=false;}
 }
});
function quickInboxHeader(thread){
 const href=thread?messengerHref(thread.kind,thread.key):messengerBase();
 return '<header class="quick-messenger-heading"><h2>'+iconLabel('mail','Inbox')+'</h2><div class="actions">'+
  '<a class="account-icon" href="'+href+'" aria-label="Open full Inbox" title="Open full Inbox">'+lucideIcon('maximize')+'</a>'+
  '<button type="button" class="account-icon" data-peek-close aria-label="Close Inbox" title="Close Inbox">'+lucideIcon('x')+'</button></div></header>';
}
async function openQuickMessenger(kind,key){
 const token=++quickLoad,account=messengerAccount(),demo=account===demoMessengerAccount;
 if(!sharedQuickInbox.matches(':popover-open'))return;
 const filter=quickMessenger?.filter||'all';
 quickMessenger?.ai?.abort();quickMessenger=null;
 sharedQuickInbox.innerHTML=quickInboxHeader()+'<p class="quick-inbox-state" role="status">Loading conversations…</p>';
 try{
  const [inbox,thread]=await Promise.all([messengerRequest(account,'chat-inbox'),key?messengerRequest(account,messengerEndpoint(kind,key)):null]);
  if(token!==quickLoad||messengerAccount()!==account||!sharedQuickInbox.matches(':popover-open'))return;
  const data=quickMessenger={view:sharedQuickInbox,quick:true,account,demo,thread,threads:inbox.threads,filter,query:'',
   draft:messengerDraft(account,thread),fingerprint:JSON.stringify(inbox.threads)};
  sharedQuickInbox.innerHTML=quickInboxHeader(thread)+'<p role="status" data-chat-update></p>'+
   (thread?'<section class="quick-messenger-thread"><header class="messenger-conversation-head">'+
    '<button type="button" class="account-icon" data-peek-list aria-label="All conversations" title="All conversations">'+lucideIcon('chevron-left')+'</button>'+
    messengerFaces(thread)+'<div><h3>'+esc(thread.title)+'</h3><p>'+esc(thread.spaceKind?thread.spaceKind+' member chat':
     thread.kind==='room'?'Private conversation':demo?'Direct conversation':'@'+thread.key)+'</p></div></header>'+
    '<div class="messenger-history" data-chat-history tabindex="0" aria-label="Messages"></div>'+messengerComposer(data)+'</section>':
    '<div class="messenger-filters" aria-label="Filter conversations">'+messengerFilters(data)+'</div>'+
    '<nav data-chat-threads aria-label="Conversations">'+messengerRows(data)+'</nav>');
  drawMessengerMessages(data,{bottom:true});drawMessengerReply(data);
  sharedQuickInbox.querySelector('[data-chat-history]')?.addEventListener('scroll',()=>void markMessengerRead(data),{passive:true});
  sharedQuickInbox.querySelector(thread?'[data-peek-list]':'[data-chat-filter]')?.focus({preventScroll:true});
  void markMessengerRead(data);void refreshInboxBadge();
 }catch(error){
  if(token===quickLoad&&messengerAccount()===account&&sharedQuickInbox.matches(':popover-open'))
   sharedQuickInbox.innerHTML=quickInboxHeader()+'<p class="quick-inbox-state" role="alert">'+esc(error.message)+'</p>';
 }
}
sharedQuickInbox.addEventListener('toggle',event=>{
 if(event.newState==='open'){sharedQuickInbox.dataset.route=location.hash;void openQuickMessenger();}
 else{quickLoad++;quickMessenger?.ai?.abort();quickMessenger=null;sharedQuickInbox.replaceChildren();}
});
sharedQuickInbox.addEventListener('click',event=>{
 const target=event.target.closest('[data-peek-thread],[data-peek-list],[data-peek-close],a');
 if(!target)return;
 if(target.dataset.peekThread){
  event.preventDefault();const [kind,key]=target.dataset.peekThread.split('/');void openQuickMessenger(kind,decodeURIComponent(key));return;
 }
 if(target.hasAttribute('data-peek-list')){void openQuickMessenger();return;}
 sharedQuickInbox.hidePopover();
});
inboxEnvelope.addEventListener('click',event=>{
 if(messengerAtInbox()){
  event.preventDefault();
  const search=$('#messenger-search');
  (search?.offsetParent?search:$('.messenger-composer textarea'))?.focus();
 }
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){void refreshMessenger();void refreshMessenger(quickMessenger);void refreshInboxBadge();}});
setInterval(()=>{void refreshMessenger();void refreshMessenger(quickMessenger);},5000);
setInterval(()=>{if(!document.hidden)void refreshInboxBadge();},20000);
