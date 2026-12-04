'use strict';

const aiDeclarations=['No generative AI', 'AI-assisted editing or brainstorming', 'Contains AI-generated text', 'Contains AI-generated artwork', 'Contains AI-generated text and artwork'];
const yesNo=['No','Yes'];
function contributionTerms(p){
 const rights=rightsFor(p);
 return '<fieldset><legend>AI disclosure and rights</legend>'+
 list('AI use (required)','ai',['Select a declaration',...aiDeclarations],p.ai)+
 textfield('AI use details (required when used)','aiDetails',p.aiDetails)+
 textfield('Rights holder or coauthors','rightsOwner',p.rightsOwner)+
 list('Allow other writers to continue this page?','extendPermission',rights.extend?['Yes','No']:yesNo)+
 list('Allow inclusion in a credited PDF or ebook?','editionPermission',rights.edition?['Yes','No']:yesNo)+
 list('Allow narration in a credited audiobook?','audioPermission',rights.audio?['Yes','No']:yesNo)+
 '<label><input type="checkbox" name="verifiedRights" style="width:auto" required> I own this work or have permission to share the text and artwork under these terms.</label>'+
 '<p class="muted">You keep ownership. These choices define what collaborators may do with this contribution in Netyarn.</p></fieldset>';
}
function rightsFor(p){
 const demo=state.projectKey==='lighthouse'&&p.id<=5;
 return {
  extend:p.extendPermission?p.extendPermission==='Yes':true,
  edition:p.editionPermission?p.editionPermission==='Yes':demo,
  audio:p.audioPermission?p.audioPermission==='Yes':demo
 };
}
function validateContribution(entry,hasImage){
 if(!aiDeclarations.includes(entry.ai))throw Error('Choose an AI declaration before submitting.');
 if(entry.ai!==aiDeclarations[0]&&!entry.aiDetails?.trim())throw Error('Describe where you used AI.');
 if(entry.ai.includes('artwork')&&!hasImage)throw Error('Upload the artwork or update the AI declaration.');
 if(entry.verifiedRights!=='on')throw Error('Confirm that you have permission to share this work.');
}
function declaration(p){
 const rights=rightsFor(p), ai=p.ai||(state.projectKey==='lighthouse'&&p.id<=5?'No generative AI (sample)':'Declaration pending');
 return '<details class="page-rights"><summary>'+esc(ai)+(p.acceptedAi?.length?' · AI use in accepted edits':'')+' · Rights & credits</summary>'+
 '<p><strong>Rights holder</strong> '+authorLink(p.rightsOwner||p.a)+(p.illustrator?' · Illustration by '+authorLink(p.illustrator):'')+'</p>'+
 (p.aiDetails?'<p>'+esc(p.aiDetails)+'</p>':'')+(p.acceptedAi||[]).map(x=>'<p>'+esc(x)+'</p>').join('')+'<p><strong>Permissions</strong> '+esc([rights.extend&&'Continuations',rights.edition&&'PDF / ebook editions',rights.audio&&'Audiobooks'].filter(Boolean).join(' · ')||'Read and review')+'</p></details>';
}
function rightsView(){
 return '<section class="panel"><div class="panel-head"><div><h2>Rights & credits</h2><p class="muted">Track who owns each contribution and what collaborators may do with it.</p></div>'+link('editions','Go to editions')+'</div>'+
 '<p class="note">Contributors keep ownership. Shared editions use the exact approved revisions and credits. Publication and audio permissions are tracked separately.</p>'+
 state.pages.filter(p=>!p.hidden).map(p=>'<article class="row"><h3>'+esc(p.t)+'</h3><small>'+authorLink(p.a)+' · Revision '+(p.revision||1)+'</small>'+declaration(p)+
 (p.a===state.profile.name?dynAction('rights-edit','Edit my declarations and permissions',p.id):'')+'</article>').join('')+'</section>';
}
function writingTools(){
 return '<section class="toolbox" aria-label="Writing tools"><strong>Writing tools</strong><div class="actions">'+action('spell','Spelling & copy check')+action('continuity','Continuity check')+action('assist','Writing assistant')+'</div><small>Browser spellcheck is active in the editor. Checks and assistant ideas run locally in this prototype.</small><div id="writing-results" aria-live="polite"></div></section>';
}
function results(title,items){
 const box=$('#writing-results');
 if(box)box.innerHTML='<div class="note"><strong>'+esc(title)+'</strong><ul>'+items.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></div>';
}
function draftText(){return $('#fields textarea[name="body"]')?.value||$('#fields textarea[name="seed"]')?.value||'';}
function copyCheck(){
 const body=draftText();
 if(!body.trim())return results('Spelling & copy check',['Write a few lines to check.']);
 const items=[]; const words=new Set(body.toLowerCase().match(/[a-z]+/g)||[]);
 for(const [word,fix] of Object.entries({teh:'the',recieve:'receive',seperate:'separate',definately:'definitely',occured:'occurred',untill:'until',writting:'writing',thier:'their'})){
  if(words.has(word))items.push('Check “'+word+'”. Suggested spelling: “'+fix+'”.');
 }
 if(/\b([a-z]+)\s+\1\b/i.test(body))items.push('A word may be repeated. Check whether the repetition is intentional.');
 if(/\S {2,}\S/.test(body))items.push('Check extra spaces between words.');
 results('Spelling & copy check',items.length?items:['No issues found by the local checks. Look for additional suggestions from your browser spellchecker.']);
}
function continuityCheck(){
 const parent=page($('#fields [data-action="save-draft"]')?.dataset?.id)||active();
 const ancestors=trail(parent);
 const body=draftText();
 const notes=ancestors.map(x=>x.t+': '+(x.teaser||x.body.split(/[.!?]/)[0])).filter(Boolean).slice(-5);
 const inherited=typeof contextFacts==='function'?contextFacts(parent).map(x=>x.facts):[];
 const facts=[state.continuityFacts?.[state.projectKey]||'',...inherited].flatMap(x=>x.split('\n')).map(x=>x.trim()).filter(Boolean);
 const alerts=[];
 for(const fact of facts){
  const pair=fact.split('→').map(s=>s.trim());
  if(pair.length===2&&pair.every(Boolean)&&body.toLowerCase().includes(pair[0].toLowerCase())&&!body.toLowerCase().includes(pair[1].toLowerCase()))alerts.push('Verify '+pair[0]+'. This path’s reference notes say: '+pair[1]+'.');
 }
 results('Continuity check · selected path',[...alerts,...notes,...(facts.length?facts.map(x=>'Reference · '+x):[]),'Review timeline, names, point of view, and what each character knows at this point.']);
}
function assistantIdeas(){
 const body=draftText();
 const parent=page($('#fields [data-action="save-draft"]')?.dataset?.id)||active();
 const focus=$('#fields select[name="focus"]')?.value||'General';
 const excerpt=body.trim().split(/[.!?](?:\s|$)/).filter(Boolean).at(-1)?.slice(0,110);
 results('Writing assistant · local preview',[
  'Start from “'+parent.t+'”. Carry one unresolved detail into the next scene.',
  focus==='Plot & continuity'?'Trace the cause and effect of the next decision. What earlier detail makes it possible?':focus==='Illustration'?'Read the page aloud. Let the artwork carry one detail the words currently explain.':'Make the next action reveal something the character wants or fears.',
  excerpt?'Read “'+excerpt+'” as the lead-in to a page turn. What question does it leave open?':'Try one opening driven by a choice and another driven by a discovery.',
  'If you use generative AI to edit or create the submission, declare it below.'
 ]);
}
const previousBody=pageBody;
pageBody=p=>previousBody(p)+declaration(p);


Object.assign(state,{
 chats:state.chats||[{id:'workshop',title:'Wednesday Workshop',members:['Ada Rowan','Eli Chen',state.profile.name],messages:[{author:'Ada Rowan',text:'Which page should we discuss at this week’s workshop?'}]},{id:'lighthouse',title:'Lighthouse collaborators',members:['Ada Rowan','June Bell',state.profile.name],messages:[{author:'June Bell',text:'I left a continuity note on the light signal.'}]}],
 topics:state.topics||[{id:'continuity',tag:'Plot & continuity',title:'How do you keep branching timelines straight?',author:'Eli Chen',body:'I track what each character knows before every fork. What works for your group?',score:12,replies:[{id:'calendar',author:'June Bell',body:'One timeline per reading path helped our workshop.',score:4,replies:[]}]},{id:'romantasy',tag:'Romantasy',title:'Critique swap for slow-burn opening chapters',author:'Ada Rowan',body:'I’m looking for feedback on when the romantic tension becomes visible.',score:8,replies:[]}],
 forumVotes:state.forumVotes||{},continuityFacts:state.continuityFacts||{'lighthouse':'Mara → lighthouse keeper\nletter → dated tomorrow\nsignal → two flashes'}
});
let communication='dm', chatId='workshop', dmName='Ada Rowan', currentThread='', forumSort='Top', forumTag='All topics';
const people=()=>[...new Set(state.messages.flatMap(m=>[m.from,m.to]).filter(n=>n!==state.profile.name))];
const incomingDm=message=>message.to===state.profile.name&&message.from!==state.profile.name;
const incomingChat=message=>message.author!==state.profile.name;
function inboxThreads(){
 const direct=people().map(name=>({
  kind:'dm',id:name,label:name,
  messages:state.messages.filter(m=>(incomingDm(m)&&m.from===name)||(m.from===state.profile.name&&m.to===name))
 }));
 const groups=state.chats.filter(chat=>chat.members.includes(state.profile.name)).map(chat=>({
  kind:'chat',id:chat.id,label:chat.title,messages:chat.messages
 }));
 return [...direct,...groups];
}
function unreadThreadMessages(thread){
 return thread.messages.filter(message=>!message.read&&(thread.kind==='dm'?incomingDm(message):incomingChat(message)));
}
function updateInboxBadge(){
 const count=inboxThreads().reduce((total,thread)=>total+unreadThreadMessages(thread).length,0);
 const label=count?'Inbox, '+count+' unread '+(count===1?'message':'messages'):'Inbox';
 document.querySelectorAll('[popovertarget="quick-inbox"]').forEach(inbox=>{
  if(!inbox.querySelector('svg'))inbox.insertAdjacentHTML('afterbegin',lucideIcon('mail'));
  const badge=inbox.querySelector('.unread-badge');
  inbox.setAttribute('aria-label',label);inbox.title=label;
  badge.hidden=count===0;badge.textContent=count>99?'99+':String(count);
 });
}
const quickInbox=$('#quick-inbox');
let quickThread=null;
quickInbox.addEventListener('beforetoggle',event=>{
 if(event.newState!=='open')return;
 const trigger=event.source||$('#header-inbox');
 const bounds=trigger.getBoundingClientRect();
 quickInbox.style.setProperty('--quick-inbox-top',Math.ceil(bounds.bottom+8)+'px');
 quickInbox.style.setProperty('--quick-inbox-right',Math.max(12,Math.round(innerWidth-bounds.right))+'px');
});
function drawQuickInbox(){
 const content=$('#quick-inbox-content'),threads=inboxThreads();
 const thread=threads.find(t=>t.kind===quickThread?.kind&&t.id===quickThread.id);
 if(!thread){
  const items=threads.map(t=>({thread:t,unread:unreadThreadMessages(t).length})).sort((a,b)=>b.unread-a.unread);
  content.innerHTML=items.length?'<ul class="quick-inbox-threads">'+items.map(({thread:t,unread})=>{
   const last=t.messages.at(-1);
   return '<li><button type="button" data-quick-kind="'+t.kind+'" data-quick-thread="'+esc(t.id)+'"'+
    (unread?' aria-label="'+esc(t.label+', '+unread+' unread')+'"':'')+'>'+
    '<span><strong>'+esc(t.label)+'</strong><small>'+esc(last?.body??last?.text??'No messages yet')+'</small></span>'+
    (unread?'<span class="quick-thread-count" aria-hidden="true">'+unread+'</span>':'')+'</button></li>';
  }).join('')+'</ul>':'<p class="muted">You have no conversations yet.</p>';
  return;
 }
 const unread=unreadThreadMessages(thread);
 const shown=new Set([...unread,...thread.messages.slice(-5)]);
 const messages=thread.messages.filter(message=>shown.has(message));
 if(unread.length){unread.forEach(message=>{message.read=true;});save();updateInboxBadge();}
 content.innerHTML='<button type="button" class="button quick-inbox-back">'+iconLabel('chevron-left','Conversations')+'</button>'+
  '<h3>'+esc(thread.label)+'</h3><div class="quick-inbox-messages">'+messages.map(m=>
   '<p><strong>'+esc(m.from??m.author)+'</strong>'+esc(m.body??m.text)+'</p>').join('')+'</div>'+
  '<form class="quick-inbox-reply"><label>Reply<textarea name="reply" rows="2" required></textarea></label>'+
  '<button type="submit" class="button primary">'+iconLabel('send','Send reply')+'</button></form>';
}
quickInbox.addEventListener('toggle',event=>{
 if(event.newState!=='open')return;
 quickThread=null;$('#quick-inbox-status').textContent='';drawQuickInbox();
});
quickInbox.addEventListener('click',event=>{
 const button=event.target.closest('button');
 if(button?.dataset.quickKind){
  quickThread={kind:button.dataset.quickKind,id:button.dataset.quickThread};
  $('#quick-inbox-status').textContent='';drawQuickInbox();
  quickInbox.querySelector('textarea')?.focus();
 }else if(button?.classList.contains('quick-inbox-back')){
  quickThread=null;$('#quick-inbox-status').textContent='';drawQuickInbox();
  quickInbox.querySelector('[data-quick-thread]')?.focus();
 }
 if(event.target.closest('a[href="#inbox"]'))quickInbox.hidePopover();
});
quickInbox.addEventListener('submit',event=>{
 if(!event.target.matches('.quick-inbox-reply'))return;
 event.preventDefault();
 const text=new FormData(event.target).get('reply').trim();
 if(!text)return;
 const thread=inboxThreads().find(t=>t.kind===quickThread?.kind&&t.id===quickThread.id);
 if(!thread)return;
 saveChatMessage(thread.kind,thread.id,text);
 save();drawQuickInbox();
 $('#quick-inbox-status').textContent='Reply saved locally.';
 quickInbox.querySelector('textarea')?.focus();
});
window.addEventListener('hashchange',()=>{if(quickInbox.matches(':popover-open'))quickInbox.hidePopover();});
function communicationView(){
 const dm=communication==='dm';
 const groups=state.chats;
 const chat=groups.find(c=>c.id===chatId)||groups[0];
 const contacts=people();
 const unread=dm?state.messages.filter(m=>incomingDm(m)&&m.from===dmName&&!m.read):
  chat.members.includes(state.profile.name)?chat.messages.filter(m=>incomingChat(m)&&!m.read):[];
 if(unread.length){unread.forEach(message=>{message.read=true;});save();}
 const messages=dm?state.messages.filter(m=>(m.from===dmName&&m.to===state.profile.name)||(m.to===dmName&&m.from===state.profile.name)).map(m=>({author:m.from,text:m.body})):chat.messages;
 const threadList=dm?contacts.map(n=>dynAction('dm-thread',n,n,'button '+(n===dmName?'active':''))):groups.map(c=>dynAction('chat-thread',c.title,c.id,'button '+(c.id===chat.id?'active':'')));
 const back=typeof inboxStoryMapLink==='function'?inboxStoryMapLink():'';
 return heading('Inbox','Direct messages and private writing-group conversations.','<div class="actions">'+back+
  action(dm?'message':'new-chat',dm?'New direct message':'New group chat','button primary')+'</div>')+
 '<div class="filters" aria-label="Inbox sections">'+dynAction('communication','Direct messages','dm','button '+(dm?'active':''))+dynAction('communication','Group chats','chat','button '+(!dm?'active':''))+'</div>'+
 '<div class="messenger"><aside class="panel thread-list"><h2>'+ (dm?'People':'Groups')+'</h2>'+threadList.join('')+'</aside><section class="panel"><div class="panel-head"><div><h2>'+(dm?authorLink(dmName):esc(chat.title))+'</h2><p class="muted">'+(dm?'Direct conversation':esc(chat.members.join(', ')))+'</p></div>'+(!dm?dynAction('chat-members','Manage members',chat.id):'')+'</div>'+
 '<div class="chat-messages">'+(messages.map(m=>'<article class="messenger-message '+(m.author===state.profile.name?'mine':'')+'">'+
  (typeof messengerAvatar==='function'?messengerAvatar({name:m.author}):'')+'<div class="messenger-bubble"><header>'+authorLink(m.author)+'</header><p>'+esc(m.text)+'</p></div></article>').join('')||'<p class="muted">Start the conversation.</p>')+'</div>'+
 '<form id="chat-compose" data-kind="'+(dm?'dm':'chat')+'" data-thread="'+esc(dm?dmName:chat.id)+'">'+area('Write a message','message')+'<button class="button primary">Send</button></form></section></div>';
}
function forumItem(id){const locate=posts=>{for(const post of posts){if(String(post.id)===String(id))return post;const found=locate(post.replies);if(found)return found;}return null;};return locate(state.topics);}
function forumScore(x){return (x.score||0)+(state.forumVotes[x.id]||0);}
function forumVotes(x){
 const vote=(value,icon,label)=>{
  const selected=state.forumVotes[x.id]===value;
  return '<button class="button '+(selected?'active':'')+'" data-action="forum-vote" data-id="'+esc(x.id)+':'+value+
   '" aria-pressed="'+selected+'" aria-label="'+label+'" title="'+label+'">'+lucideIcon(icon)+'</button>';
 };
 const score=forumScore(x);
 return '<div class="forum-votes" role="group" aria-label="Vote on this post" data-vote="'+(state.forumVotes[x.id]||0)+'">'+
  vote(1,'arrow-up','Upvote')+'<strong aria-label="'+score+' votes" aria-live="polite">'+score+'</strong>'+vote(-1,'arrow-down','Downvote')+'</div>';
}
function replyCount(x){return x.replies.reduce((n,p)=>n+(p.hidden?0:1+replyCount(p)),0);}
function forumReplies(x){
 return x.replies.filter(p=>!p.hidden).map(p=>'<article class="forum-reply">'+forumVotes(p)+'<div><small>'+authorLink(p.author)+'</small><p>'+esc(p.body)+'</p><div class="actions">'+dynAction('forum-reply','Reply',p.id)+dynAction('forum-report','Report reply',p.id)+'</div>'+forumReplies(p)+'</div></article>').join('');
}
function forumView(){
 const thread=forumItem(currentThread);
 if(thread&&!thread.hidden)return heading(esc(thread.title),esc(thread.tag)+' · '+authorLink(thread.author),action('forum-back','All discussions'))+
 '<section class="panel forum-layout">'+forumVotes(thread)+'<div><p class="prose">'+esc(thread.body)+'</p><div class="actions">'+dynAction('forum-reply','Reply',thread.id,'button primary')+dynAction('forum-report','Report discussion',thread.id)+'</div><h2 style="margin-top:18px">Replies</h2>'+ (forumReplies(thread)||'<p class="muted">Be the first to reply.</p>')+'</div></section>';
 const items=state.topics.filter(x=>!x.hidden&&(forumTag==='All topics'||x.tag===forumTag)).slice();
 if(forumSort==='Top')items.sort((a,b)=>forumScore(b)-forumScore(a));
 else items.reverse();
 return heading('Forum','Start a discussion, swap critiques, and share recommendations.',action('topic','New discussion','button primary'))+
 '<div class="filters">'+['Top','New'].map(x=>dynAction('forum-sort',x,x,'button '+(x===forumSort?'active':''))).join('')+
 ['All topics',...rooms.map(([x])=>x)].map(x=>dynAction('forum-tag',x,x,'button '+(x===forumTag?'active':''))).join('')+'</div><div class="stack">'+
 (items.map(x=>'<article class="panel forum-layout">'+forumVotes(x)+'<div>'+pill(x.tag)+'<h3>'+esc(x.title)+'</h3><small>By '+authorLink(x.author)+' · '+replyCount(x)+' replies</small><p>'+esc(x.body)+'</p><div class="actions">'+dynAction('forum-open','Open discussion',x.id,'button primary')+dynAction('forum-report','Report discussion',x.id)+'</div></div></article>').join('')||'<p>No discussions in this topic yet.</p>')+'</div>';
}
function forumReport(id){
 const p=forumItem(id);
 if(!p)return;
 modal('Report forum content',list('Reason','reason',reasons)+area('Details (optional)','details','',false),'Submit report',f=>{
  state.reports.push({kind:'Forum',target:p.title||'Reply by '+p.author,projectTitle:'Community forum',forumId:p.id,reporter:state.profile.name,snapshot:p.body,reason:f.get('reason'),details:f.get('details'),status:'Open'});
  notify('Report sent to Moderation.');
 });
}
const previousDecision=handlers['report-decision'];
handlers['report-decision']=id=>{
 const r=state.reports[id];
 if(!r.forumId)return previousDecision(id);
 const p=forumItem(r.forumId), visibility=p?.hidden?'Restore post':'Hide post';
 modal('Moderate '+r.target,list('Decision','status',['Open','In review','Resolved','Dismissed'],moderationStatus(r))+list('Visibility','visibility',['Leave as is',visibility])+area('Decision note','note',r.note,false),'Save decision',f=>{
  r.status=f.get('status');r.note=f.get('note');if(p&&f.get('visibility')===visibility)p.hidden=!p.hidden;
  notify('Forum moderation decision saved.');
 });
};
Object.assign(handlers,{
 spell:copyCheck,continuity:continuityCheck,assist:assistantIdeas,
 'reference-notes':()=>modal('Story reference notes',area('One fact per line. Use “term → expected detail” for a simple check.','facts',state.continuityFacts[state.projectKey]||'',false),'Save story notes',f=>{state.continuityFacts[state.projectKey]=f.get('facts');notify('Continuity reference updated.');}),
 'rights-edit':id=>{
  const p=page(id);if(p.a!==state.profile.name)return;
  modal('Rights and AI declaration',contributionTerms(p),'Save declaration',f=>{
   const entry=Object.fromEntries(f);validateContribution(entry,Boolean(p.image));Object.assign(p,entry);notify('Permission changes apply to future editions. Saved editions retain their recorded permissions.');
  });
 },
 communication:x=>{communication=x;render();},
 'dm-thread':x=>{communication='dm';dmName=x;render();},
 'chat-thread':x=>{communication='chat';chatId=x;render();},
 message:to=>modal('New direct message',input('Recipient pen name','to',to)+area('Message','body'),'Send locally',f=>{
  dmName=f.get('to').trim();if(!dmName||dmName===state.profile.name)throw Error('Enter another member’s pen name.');
  state.messages.push({from:state.profile.name,to:dmName,body:f.get('body')});communication='dm';go('inbox');notify('Message saved in this browser.');
 }),
 'new-chat':()=>modal('New group chat',input('Group name','name')+input('Member pen names, separated by commas','members'),'Create group',f=>{
  chatId='chat-'+Date.now();state.chats.push({id:chatId,title:f.get('name'),members:[...new Set([state.profile.name,...f.get('members').split(',').map(x=>x.trim()).filter(Boolean)])],messages:[]});communication='chat';
 }),
 'chat-members':id=>{
  const chat=state.chats.find(c=>c.id===id);
  modal('Manage chat members',input('Member pen names, separated by commas','members',chat.members.join(', ')),'Save members',f=>{chat.members=[...new Set([state.profile.name,...f.get('members').split(',').map(x=>x.trim()).filter(Boolean)])];});
 },
 topic:()=>modal('Start a discussion',input('Title','title')+list('Community','tag',rooms.map(([x])=>x),forumTag)+area('Post','body'),'Publish locally',f=>{
  const id='post-'+Date.now();state.topics.push({id,title:f.get('title'),tag:f.get('tag'),body:f.get('body'),author:state.profile.name,score:0,replies:[]});currentThread=id;
 }),
 'forum-open':id=>{currentThread=id;render();},'forum-back':()=>{currentThread='';render();},
 'forum-sort':x=>{forumSort=x;render();},'forum-tag':x=>{forumTag=x;render();},
 'forum-vote':value=>{const [id,n]=value.split(':');state.forumVotes[id]=state.forumVotes[id]===Number(n)?0:Number(n);commit();},
 'forum-report':forumReport,
 'forum-reply':id=>modal('Reply to discussion',area('Reply','body'),'Post reply locally',f=>{forumItem(id).replies.push({id:'reply-'+Date.now(),body:f.get('body'),author:state.profile.name,score:0,replies:[]});})
});
function saveChatMessage(kind,thread,text){
 if(kind==='dm')state.messages.push({from:state.profile.name,to:thread,body:text});
 else state.chats.find(c=>c.id===thread).messages.push({author:state.profile.name,text});
}
document.addEventListener('submit',ev=>{
 if(ev.target.id!=='chat-compose')return;
 ev.preventDefault();
 const text=new FormData(ev.target).get('message').trim();
 if(!text)return notify('Write a message first.');
 const {kind,thread}=ev.target.dataset;
 saveChatMessage(kind,thread,text);
 commit('Message saved locally.');
 $('#chat-compose textarea')?.focus();
});
Object.assign(views,{inbox:communicationView,forum:forumView,rights:rightsView});
Object.assign(routeLabel,{forum:'Forum',rights:'Rights & credits'});
state.suggestions??={lighthouse:{4:[{
 id:'demo-suggestion',author:'Eli Chen',version:1,note:'Sharpen the page turn and make the return feel more immediate.',
 edits:[{before:'a narrow causeway glittered',after:'a narrow causeway emerged',status:'Pending'},{before:'barefoot and laughing',after:'barefoot, laughing into the wind',status:'Pending'}]
}]}};
function pageSuggestions(p){return state.suggestions[state.projectKey]?.[p.id]||[];}
function canDecide(p){return p.a===state.profile.name;}
function trackedEditMatches(body,edits){
 const matches=edits.map(e=>({e,start:body.indexOf(e.before)})).sort((a,b)=>a.start-b.start);
 if(matches.some(({e,start},i)=>!e.before||start<0||body.indexOf(e.before,start+1)>=0||
  (i&&matches[i-1].start+matches[i-1].e.before.length>start)))return null;
 return matches;
}
function withTrackedEdits(body,matches){
 for(const {e,start} of [...matches].reverse())body=body.slice(0,start)+e.after+body.slice(start+e.before.length);
 return body;
}
function recordSuggestionAI(p,suggestion){
 if(!suggestion.ai||suggestion.ai===aiDeclarations[0])return;
 const entry=suggestion.ai+' · '+suggestion.aiDetails, log=p.acceptedAi??=[];
 if(!log.includes(entry))log.push(entry);
}
function trackChanges(p){
 if(!publishable(p))return '';
 const suggestions=pageSuggestions(p);
 return '<section class="tracked"><div class="panel-head"><div><h3>Suggested edits</h3><small>Suggestions stay separate from the text until the author accepts them.</small></div>'+dynAction('suggest-edits','Suggest edits',p.id)+'</div>'+
 (suggestions.map(s=>{
  const pending=s.edits.some(e=>e.status==='Pending');
  return '<article class="row"><strong>'+authorLink(s.author)+'</strong> <small>· Proposed on revision '+s.version+'</small>'+(s.note?'<p>'+esc(s.note)+'</p>':'')+(s.ai?'<p><small>'+esc(s.ai)+(s.aiDetails?' · '+esc(s.aiDetails):'')+'</small></p>':'')+
   (pending&&canDecide(p)?'<div class="actions">'+dynAction('edit-decision','Accept all',p.id+':'+s.id+':all:accept','button primary')+dynAction('edit-decision','Reject all',p.id+':'+s.id+':all:reject')+'</div>':'')+
   s.edits.map((e,i)=>'<div class="tracked-change">'+pill(e.status)+'<div><del>'+esc(e.before)+'</del></div><div><ins>'+esc(e.after||'(remove text)')+'</ins></div>'+
   (e.status==='Pending'&&canDecide(p)?'<div class="actions">'+dynAction('edit-decision','Accept',p.id+':'+s.id+':'+i+':accept')+dynAction('edit-decision','Reject',p.id+':'+s.id+':'+i+':reject')+'</div>':'')+'</div>').join('')+'</article>';
 }).join('')||'<p class="muted">No suggested edits on this page.</p>')+
 (!canDecide(p)&&suggestions.length?'<small>Only '+authorLink(p.a)+' can accept or reject edits here.</small>':'')+
 (p.history?.length?'<details class="row"><summary>Revision history</summary>'+p.history.map(x=>'<div class="row"><strong>Revision '+x.revision+'</strong><p class="prose">'+esc(x.body)+'</p></div>').join('')+'</details>':'')+'</section>';
}
function suggestEdits(id){
 const p=page(id);
 const fields='<details><summary>Show current page text</summary><p class="prose">'+esc(p.body)+'</p></details>'+
 [1,2,3].map(i=>'<fieldset><legend>Change '+i+(i>1?' (optional)':'')+'</legend>'+
  area('Exact text to change','before'+i,'',i===1)+area('Replacement (empty removes the text)','after'+i,'',false)+'</fieldset>').join('')+
 textfield('Note to the author','note')+list('AI use in suggested text','ai',['Select a declaration',...aiDeclarations.slice(0,3)])+textfield('AI use details (required when used)','aiDetails');
 modal('Suggest edits to '+p.t,fields,'Submit tracked changes',f=>{
  const ai=f.get('ai'); if(!aiDeclarations.slice(0,3).includes(ai)||(ai!==aiDeclarations[0]&&!f.get('aiDetails')?.trim()))throw Error('Declare any AI used in the suggested text.'); const edits=[1,2,3].map(i=>({before:(f.get('before'+i)||'').trim(),after:f.get('after'+i)||'',status:'Pending'})).filter(e=>e.before);
  for(const e of edits){
   const index=p.body.indexOf(e.before);
   if(index<0||p.body.indexOf(e.before,index+1)>=0)throw Error('Quote a unique passage from the current page for each change.');
   if(e.before===e.after)throw Error('Enter a replacement that changes the quoted text.');
  }
  const suggestion={id:'suggest-'+crypto.randomUUID(),author:state.profile.name,version:p.revision||1,note:f.get('note'),ai,aiDetails:f.get('aiDetails'),edits};
  ((state.suggestions[state.projectKey]??={})[p.id]??=[]).push(suggestion);
  if(typeof addWritingNotice==='function')addWritingNotice('suggested-edit',p,p.a,suggestion.note,suggestion.id);
  notify('Suggestions sent to '+p.a+'. The page text is unchanged.');
 });
}
function decideEdits(value){
 const [id,sid,index,decision]=value.split(':');
 const p=page(id), suggestion=pageSuggestions(p).find(s=>s.id===sid);
 if(!canDecide(p)||!suggestion)return;
 const edits=(index==='all'?suggestion.edits:[suggestion.edits[Number(index)]]).filter(e=>e?.status==='Pending');
 if(!edits.length)return;
 if(decision==='reject'){
  edits.forEach(e=>e.status='Rejected');
  if(typeof addWritingNotice==='function')addWritingNotice('edit-decision',p,suggestion.author,'Suggested changes rejected.',suggestion.id);
  return commit('Pending changes rejected.');
 }
 const matches=trackedEditMatches(p.body,edits);
 if(!matches)return notify('The draft changed or suggestions overlap. Review the changes individually and request a fresh suggestion as needed.');
 (p.history??=[]).push({revision:p.revision||1,body:p.body});
 p.body=withTrackedEdits(p.body,matches);
 edits.forEach(e=>{e.status='Accepted';});
 recordSuggestionAI(p,suggestion);p.revision=(p.revision||1)+1;
 if(typeof addWritingNotice==='function')addWritingNotice('edit-decision',p,suggestion.author,edits.length+' suggested '+(edits.length===1?'change accepted.':'changes accepted.'),suggestion.id);
 commit(edits.length+' change'+(edits.length===1?'':'s')+' accepted. A new revision was saved.');
}
handlers['suggest-edits']=suggestEdits;
handlers['edit-decision']=decideEdits;
const previousDetail=detail;
detail=(p,full=false)=>previousDetail(p,full)+trackChanges(p);
const renderBeforeInboxBadge=render;
render=function(){renderBeforeInboxBadge();updateInboxBadge();};
render();
