'use strict';

let hostedStudioAiEnabled=false;
let sharedStaging=false,sharedProduction=false,sharedEmailVerified=false,sharedSiteAdmin=false;
let sharedAccount=null, sharedReady=false, sharedError='', sharedRenderId=0;
let sharedServiceMissing=false;
const sharedRoot='#shared';
const sharedNavigation=$('#main-navigation');
const originalSharedNavigation=sharedNavigation.innerHTML;
const sharedHeaderNodes=['.site-search','.account-tools a[href="#moderation"]','#header-notifications','#account-avatar'].map(selector=>$(selector));
const sharedAction=(href,label,icon='book-open',cls='button')=>'<a class="'+cls+'" href="'+href+'">'+iconLabel(icon,esc(label))+'</a>';
const sharedButton=(label,icon='check',cls='button primary')=>'<button class="'+cls+'" type="submit">'+iconLabel(icon,label)+'</button>';
const sharedPath=(id,section='story')=>'#shared/project/'+id+'/'+section;
function sharedArgs(){return location.hash.slice(1).split('/').slice(1);}
function sharedShell(title,description,body){
 return '<div class="shared-workspace"><header class="section-head"><h1>'+esc(title)+'</h1>'+
  (description?'<p class="muted">'+esc(description)+'</p>':'')+'</header>'+body+'</div>';
}
async function sharedRequest(endpoint,data){
 const response=await fetch('/api/shared/'+endpoint,data===undefined?{cache:'no-store'}:{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
 });
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw Object.assign(new Error(result.error||'The request did not complete.'),{status:response.status});
 return result;
}
function sharedHeader(){
 if(sharedStaging){stagingHeader();return;}
 updateInboxEnvelope();
 const active=!!sharedAccount&&isSharedLocation();
 const guest=!sharedAccount&&['home','explore','read','join','author','workshop'].includes(sharedArgs()[0]);
 const mode=active?'member':guest?'guest':'demo';
 if(sharedNavigation.dataset.shared===mode)return;
 sharedNavigation.dataset.shared=mode;
 inboxEnvelope.hidden=guest;
 sharedNavigation.innerHTML=active?
  sharedCoreNavigation()+'<a href="#shared/community">'+iconLabel('shield-user','Guilds &amp; groups')+'</a>'+
  '<a href="#shared/community/forum">'+iconLabel('message-square','Forum')+'</a>':guest?
  sharedCoreNavigation():originalSharedNavigation;
 if(mode==='demo')sharedNavigation.querySelectorAll('a').forEach(decorateRouteIcon);
 for(const node of sharedHeaderNodes)if(node)node.hidden=active||guest;
 sharedProfileShortcut.hidden=!active;
 if(active){sharedProfileShortcut.innerHTML=messengerAvatar(sharedAccount);sharedProfileShortcut.href='#shared/me';delete sharedProfileShortcut.dataset.avatar;}
 sharedBell.hidden=!active;
 if(!active&&sharedBellPanel.matches(':popover-open'))sharedBellPanel.hidePopover();
 if(!sharedAccount&&sharedQuickInbox.matches(':popover-open'))sharedQuickInbox.hidePopover();
 $('.brand').href=active?'#shared/home':'#home';
}
const sharedBell=document.createElement('button');
sharedBell.type='button';
sharedBell.id='shared-bell';
sharedBell.className='account-icon';
sharedBell.hidden=true;
sharedBell.title='Notifications';
sharedBell.setAttribute('aria-label','Notifications');
sharedBell.setAttribute('popovertarget','shared-bell-panel');
sharedBell.innerHTML=lucideIcon('bell')+'<span class="shared-bell-count" hidden></span>';
const sharedBellPanel=document.createElement('section');
sharedBellPanel.id='shared-bell-panel';
sharedBellPanel.setAttribute('popover','auto');
sharedBellPanel.setAttribute('aria-label','Notifications');
$('.account-tools').append(sharedBell);
const sharedProfileShortcut=document.createElement('a');
sharedProfileShortcut.id='shared-profile-shortcut';sharedProfileShortcut.className='account-icon';sharedProfileShortcut.hidden=true;
sharedProfileShortcut.href='#shared/profile';sharedProfileShortcut.title='Account';sharedProfileShortcut.setAttribute('aria-label','Account');
$('.account-tools').append(sharedProfileShortcut);
document.body.append(sharedBellPanel);
let sharedBellLoad=0;
async function refreshSharedBell(){
 const account=sharedAccount?.id;
 if(!account||!isSharedLocation())return;
 const requestId=++sharedBellLoad;
 try{
  if(sharedStaging){
   const [community,activity]=await Promise.all([sharedRequest('community-notifications'),sharedRequest('activity-notices')]);
   if(requestId===sharedBellLoad&&sharedAccount?.id===account&&isSharedLocation()){
    const invitations=new Set(activity.items.filter(item=>item.kind==='space-invite').map(item=>item.href));
    renderCommunityNotices(community.items.filter(item=>item.kind!=='invite'||!invitations.has(sharedCommunityLink(item.space)+'/invitation')),
     activity.items,activity.unread+(community.unread||0));
   }
   return;
  }
  const {requests,ready,connections}=await sharedRequest('edition-notifications');
  if(requestId!==sharedBellLoad||sharedAccount?.id!==account||!isSharedLocation())return;
  const notices=[...requests,...ready,...connections].sort((a,b)=>b.created-a.created);
  const count=notices.filter(item=>!item.read_at).length;
  const badge=sharedBell.querySelector('span');
  badge.hidden=!count;badge.textContent=count>99?'99+':String(count);
  sharedBell.setAttribute('aria-label',count?'Notifications, '+count+' unread':'Notifications');
  sharedBellPanel.innerHTML='<h2>Notifications</h2>'+(notices.length?notices.map(item=>{
   const link=item.connection?'<a data-connection-notice="'+esc(item.id)+'" href="#shared/connections/'+esc(item.connection)+'">'+
    sharedIdentity(item.name,item.handle)+(item.kind==='requested'?' sent a connection request':' accepted your connection request')+'</a>':item.edition?'<a data-ready-notice="'+esc(item.edition)+'" href="'+sharedPath(item.project,'editions')+'/'+esc(item.edition)+
    '">'+esc(item.title)+' · Version '+item.version+'</a><p>All approvals came in. Open this version to export.</p>':
    '<a data-credit-notice="'+esc(item.page)+'" data-revision="'+item.revision+'" href="'+
    sharedPath(item.project,'credit')+'/'+esc(item.page)+'/'+item.revision+'">'+esc(item.pageTitle)+' · Revision '+item.revision+'</a>'+
    '<p>'+sharedIdentity(item.senderName,item.senderHandle)+(item.resolved_at?' requested an approval you’ve completed.':' requested your edition approval.')+'</p>';
   return '<article class="row">'+link+(item.read_at?'':'<small>Unread</small>')+'</article>';
  }).join(''):'<p>You’re caught up.</p>');
 }catch(error){
  if(requestId===sharedBellLoad&&sharedAccount?.id===account)sharedBellPanel.textContent=error.message;
 }
}
sharedBellPanel.addEventListener('toggle',event=>{if(event.newState==='open')void refreshSharedBell();});
window.addEventListener('focus',()=>void refreshSharedBell());
setInterval(()=>{if(!document.hidden)void refreshSharedBell();},30000);
sharedBellPanel.addEventListener('click',async event=>{
 const link=event.target.closest('[data-credit-notice],[data-ready-notice],[data-connection-notice]');
 if(!link)return;
 event.preventDefault();
 const data=link.dataset.connectionNotice?{connectionNotice:link.dataset.connectionNotice}:link.dataset.readyNotice?{edition:link.dataset.readyNotice}:{page:link.dataset.creditNotice,version:Number(link.dataset.revision)};
 try{await sharedRequest('edition-notifications/read',data);}
 catch(error){notify(error.message);}
 sharedBellPanel.hidePopover();
 if(location.hash===link.hash)render();else location.hash=link.hash;
});
document.addEventListener('click',async event=>{
 const button=event.target.closest('[data-edition-request],[data-edition-bulk],[data-edition-status-refresh]');
 if(!button)return;
 const panel=button.closest('[data-edition-compare]');
 const base='project/'+button.dataset.project;
 const reminder=button.hasAttribute('data-edition-reminder');
 let message='';
 button.disabled=true;
 try{
  if(button.hasAttribute('data-edition-bulk')){
   const {sent,waiting,unavailable}=await sharedRequest(base+'/request-edition-approvals',{
    before:panel.querySelector('[name="edition-before"]').value,after:panel.querySelector('[name="edition-after"]').value
   });
   message=(sent?sent+' '+(sent===1?'request':'requests')+' sent.':'No new requests sent.')+
    (waiting?' '+waiting+' already notified.':'')+(unavailable?' '+unavailable+' unavailable.':'');
  }else if(button.hasAttribute('data-edition-request')){
   const {sent}=await sharedRequest(base+'/request-edition-approval',{
    page:button.dataset.editionRequest,version:Number(button.dataset.revision),reminder
   });
   message=sent?(reminder?'Reminder sent.':'Request sent.'):(reminder?'A reminder is not due yet.':'Already requested.');
  }
  if(panel){
   const {project}=await sharedRequest(base);
   if(!panel.isConnected)return;
   for(const comparison of document.querySelectorAll('[data-edition-compare],form[data-shared-form="assemble-edition"]'))
    comparison.dispatchEvent(new CustomEvent('edition-status',{detail:project}));
   panel.querySelector('[data-edition-request-result]').textContent=message||'Approval status updated.';
  }else if(message){button.textContent=message;return;}
 }catch(error){notify(message?message+' '+error.message:error.message);}
 finally{if(panel||!message)button.disabled=false;}
});
const isSharedLocation=()=>location.hash==='#shared'||location.hash.startsWith('#shared/');
function sharedIdentity(name,handle){
 return esc(name)+(handle?' · @'+esc(handle):'');
}
function sharedAppearsAs(credit){
 return '<p class="shared-identity-preview"><strong>Appears as</strong> <span>'+
  (credit===undefined?sharedIdentity(sharedAccount?.name||'',sharedAccount?.handle):esc(credit))+'</span></p>';
}
function sharedAuthenticationForm(){
 return '<div class="actions"><button class="button primary" type="button" data-shared-auth="login">'+iconLabel('user','Sign in')+'</button>'+
  '<button class="button" type="button" data-shared-auth="register">Create an account</button></div>';
}
function sharedAuth(){
 if(sharedServiceMissing)return sharedShell('Shared Workshop','This preview saves work in this browser. Shared accounts and collaboration will be available in the hosted beta.',sharedAction('#home','Return to the preview','chevron-left'));
 return sharedShell('Shared Workshop','Sign in with your own account to work on projects with other members.',
  '<div class="shared-auth-layout"><section class="panel"><h2>Your account</h2>'+
  sharedAuthenticationForm()+'</section><aside class="panel"><h2>Find a story to read</h2><p>Explore public stories and their branches as a guest.</p>'+
  sharedAction('#shared/explore','Explore stories','compass')+'</aside></div>');
}
function sharedLibrary(data){
 return sharedShell('Shared Workshop','Projects you own, projects you belong to, and public stories.',
  '<div class="actions">'+sharedAction('#shared/new','New project','plus','button primary')+
  sharedAction('#shared/inbox','Inbox','mail')+sharedAction('#shared/profile','Account','user')+'</div>'+
  (data.invitations?.length?'<section class="panel"><h2>Project invitations</h2>'+data.invitations.map(invitation=>
   '<article class="row"><h3>'+esc(invitation.title)+'</h3><p>'+sharedIdentity(invitation.inviter,invitation.inviterHandle)+' invited you as '+esc(invitation.role)+'.</p>'+
   '<form data-shared-form="invitation" data-invitation="'+invitation.id+'" class="actions">'+
   '<button class="button primary" type="submit" value="accept">Accept invitation</button>'+
   '<button class="button" type="submit" value="decline">Decline</button></form></article>').join('')+'</section>':'')+
  '<div class="shared-cards">'+(data.projects.map(project=>'<article class="panel"><p class="report-meta">'+esc(project.kind)+' · '+esc(project.audience)+'</p><h2>'+
   esc(project.title)+'</h2><p>'+esc(project.summary)+'</p>'+pill(project.role)+
   '<div class="actions">'+sharedAction(sharedPath(project.id),'Open project','book-open')+'</div></article>').join('')||
   '<section class="panel"><p>No shared projects yet. Create one or ask a project owner to add your account handle.</p></section>')+'</div>');
}
function sharedAudienceControls(communities,audience='Personal',spaceId=''){
 const scopes=['Personal','Invite only',...new Set(communities.map(space=>space.kind)),'Public'];
 if(!scopes.includes(audience))scopes.push(audience);
 const linked=audience==='Group'||audience==='Guild';
 return list('Who can read?','audience',scopes,audience)+
  '<label data-shared-project-community'+(linked?'':' hidden')+'>Linked community<select name="spaceId"'+(linked?' required':' disabled')+'>'+
  '<option value="">Choose a community</option>'+communities.map(space=>'<option value="'+esc(space.id)+'" data-kind="'+esc(space.kind)+'"'+
   (space.id===spaceId?' selected':'')+(space.kind===audience?'':' disabled hidden')+'>'+esc(space.title)+'</option>').join('')+'</select></label>';
}
function sharedCreate(communities,hosted=false){
 return sharedShell('New shared project','Choose how to start and who can read the project.',
 '<section class="panel"><form data-shared-form="project">'+sharedAppearsAs()+projectStartPicker()+'<label>Working title<input name="title" required maxlength="180"></label>'+
 sharedAudienceControls(communities,hosted?'Invite only':'Personal')+
 '<fieldset data-project-seed hidden disabled>'+list('Format','kind',['Branching story','Draft workshop','Picture book'])+
 area('Summary','summary','',false)+'<label>Seed title<input name="seedTitle" required maxlength="180"></label>'+
 '<label>Seed text<textarea name="seed" required maxlength="60000"></textarea></label></fieldset>'+
 '<details><summary>Discovery tags</summary>'+sharedTagFields('project',[])+
 discoveryFormFields([['fandom','Fandom'],['age','Reading age'],['source','Source'],['warnings','Content notes']],{})+'</details>'+sharedButton('Start writing','plus')+
 ' '+sharedAction('#shared','Back to Workshop','chevron-left')+'</form></section>');
}
function sharedProjectNav(project,section){
 const links=[['story','Story map','git-fork'],['drafts','My drafts','pencil']];
 if(project.staff&&!project.archived)links.push(['review','Review queue','clipboard-list']);
 if(project.role==='owner')links.push(['discovery','Discovery & cover','image']);
 if(project.member)links.push(['editions','Editions','book-copy']);
 if(project.member)links.push(['chat','Project chat','message-square']);
 if(project.canOutreach)links.push(['outreach','Ask a group','send']);
 if(project.staff||project.reports.length||project.decisions.length)links.push(['moderation',project.staff?'Moderation':'My moderation notices','shield-check']);
 if(project.staff)links.push(['tags','Tags','tag']);
 if(project.role==='owner')links.push(['access','Access','sliders-horizontal']);
 if(project.emailPreferences)links.push(['email','Email notifications','mail']);
 return '<nav class="shared-project-nav" aria-label="Shared project navigation">'+links.map(([key,name,icon])=>
  sharedAction(sharedPath(project.id,key),name,icon,'button'+(section===key?' active':'')).replace('<a ','<a '+(section===key?'aria-current="page" ':''))).join('')+'</nav>';
}
function sharedCritiqueThreads(project){
 const threads=new Map();
 for(const critique of project.critiques){
  const key=critique.parent||critique.page;
  if(!threads.has(key))threads.set(key,[]);
  threads.get(key).push(critique);
 }
 return threads;
}
function sharedCritiques(project,page,threads=sharedCritiqueThreads(project)){
 const canCritique=!project.archived&&project.member&&project.role!=='reader';
 function critiqueForm(reply){
  return '<details><summary>'+(reply?'Reply':'Give critique')+'</summary><form data-shared-form="critique" data-project="'+project.id+'" data-page="'+page.id+'"'+
   (reply?' data-parent-critique="'+reply.id+'"':'')+'>'+sharedAppearsAs()+area(reply?'Reply text':'Critique','body')+
   (!reply?'<details><summary>Anchor to a passage</summary><input type="hidden" name="anchorVersion" value="'+page.version+'">'+
    '<label>Exact wording on revision '+page.version+'<textarea name="anchorQuote" maxlength="4000"></textarea></label></details>':'')+sharedButton(reply?'Post reply':'Post critique','message-square')+'</form></details>';
 }
 function thread(parent,depth=0){
  return (threads.get(parent)||[]).map(critique=>'<article class="row shared-critique" id="shared-critique-'+esc(critique.id)+'" style="--critique-depth:'+Math.min(depth,4)+'">'+
   '<strong>'+sharedIdentity(critique.authorName,critique.authorHandle)+'</strong><p>'+esc(critique.body)+'</p>'+(canCritique?critiqueForm(critique):'')+
   sharedReviewAnchor(critique,page,project)+hostedSiteReport(project,page,critique)+'</article>'+
   thread(critique.id,depth+1)).join('');
 }
 return thread(page.id)+(canCritique?critiqueForm():'');
}
function sharedManuscript(page,prefix){
 return (page.subtitle?'<p class="muted">'+esc(page.subtitle)+'</p>':'')+
  (page.image?'<img class="attachment" src="'+esc(page.image)+'" alt="'+esc(page.alt)+'">':'')+
  '<div class="manuscript-rendered">'+manuscriptHtml(page.body,prefix+'-'+page.id)+'</div>'+sharedAiDisclosure(page);
}
function sharedEditionRights(project,page,open=false){
 if(sharedStaging||page.author!==sharedAccount.id||!project.member)return '';
 const form='<form data-shared-form="edition-permission" data-project="'+project.id+'" data-page="'+page.id+'" data-version="'+page.version+'">';
 const creditOptions=[['pen','Pen name',sharedAccount.name]];
 if(project.creditGuild)creditOptions.push(['guild','Collective guild',project.creditGuild.title]);
 return '<details'+(open?' open':'')+'><summary>Edition rights · '+(page.editionAllowed?'Granted':'Approval required')+'</summary>'+
  (page.editionCredit?'<p>Approved credit for revision '+page.version+'</p>'+sharedAppearsAs(page.editionCredit):'')+
  '<p class="muted">Approve a byline for editions using this revision, including reader links. Changing or withdrawing approval blocks access that relied on the previous credit.</p>'+
  form+'<input type="hidden" name="decision" value="grant">'+
  '<label>Appears as<select name="credit" required><option value="">Choose your byline</option>'+
  creditOptions.map(([kind,label,name])=>'<option value="'+kind+'" data-byline="'+esc(name)+'">'+esc(name)+' · '+label+'</option>').join('')+
  '</select></label><p class="shared-identity-preview" data-credit-preview hidden><strong>Appears as</strong> <span></span></p>'+sharedButton('Approve edition credit','file-check')+'</form>'+
  (page.editionAllowed?form+'<input type="hidden" name="decision" value="revoke">'+
   sharedButton('Withdraw edition approval','undo-2','button')+'</form>':'')+'</details>';
}
function sharedStory(project){
 const isWriter=!project.archived&&['owner','steward','contributor'].includes(project.role);
 const threads=sharedCritiqueThreads(project);
 const published=project.pages.filter(page=>page.status==='published'&&!page.hidden);
 const byParent=new Map();
 for(const page of published){if(!byParent.has(page.parent))byParent.set(page.parent,[]);byParent.get(page.parent).push(page);}
 function card(page,depth=0){
  return '<article class="panel shared-story-page" style="--shared-depth:'+Math.min(depth,5)+'"><div class="panel-head"><div><h3>'+esc(page.title)+'</h3><small>By '+sharedIdentity(page.authorName,page.authorHandle)+'</small></div></div>'+
   sharedManuscript(page,'shared')+
   '<div class="actions">'+(isWriter?sharedAction(sharedPath(project.id,'draft')+'/'+page.id,'Write continuation','plus'):'')+
  (!sharedStaging&&page.author!==sharedAccount.id?sharedAction(sharedPath(project.id,'report')+'/'+page.id,'Report page','flag'):'')+'</div>'+
  sharedRevisionControls(project,page)+hostedSiteReport(project,page)+sharedEditionRights(project,page)+
   sharedCritiques(project,page,threads)+sharedSuggestionCards(project,page)+'</article>'+
   (byParent.get(page.id)||[]).map(child=>card(child,depth+1)).join('');
 }
 const starter=project.drafts.find(draft=>draft.parent===null&&!draft.revision_of);
 return '<section class="shared-story">'+((byParent.get(null)||[]).map(page=>card(page)).join('')||
  '<p class="muted">No published pages yet.</p>'+(starter&&!project.archived?sharedAction(sharedPath(project.id,'edit-draft')+'/'+starter.id,'Write the first page','pencil','button primary'):''))+'</section>';
}
function sharedDrafts(project){
 const submissions=project.pages.filter(page=>page.parent&&page.author===sharedAccount.id&&page.status!=='published');
 return '<section class="panel"><h2>My drafts</h2>'+
 (project.drafts.map(draft=>'<div class="row"><strong>'+esc(draft.title||'Untitled draft')+'</strong>'+
  '<div class="actions">'+sharedAction(sharedPath(project.id,'edit-draft')+'/'+draft.id,project.archived?'View saved draft':'Continue editing')+'</div></div>').join('')||
  '<p class="muted">Start a continuation from a story page.</p>')+'</section><section class="panel"><h2>My submissions</h2>'+
 (submissions.map(page=>'<div class="row"><strong>'+esc(page.title)+'</strong> '+pill(page.status)+(page.note?'<p>'+esc(page.note)+'</p>':'')+
  (page.status==='revision'&&!page.hidden?'<div class="actions">'+sharedAction(sharedPath(project.id,'revise')+'/'+page.id,'Revise submission','pencil')+'</div>':'')+'</div>').join('')||
  '<p class="muted">No submissions awaiting review.</p>')+'</section>';
}
function sharedDraftForm(project,section,id){
 if(!project.archived)return '<section class="panel"><h2>Writing Studio</h2><p>Open the shared draft to write, preview, or restore a checkpoint.</p>'+
  action('shared-studio-open','Open Writing Studio','button primary')+'</section>';
 const draft=section==='edit-draft'&&project.drafts.find(item=>item.id===id);
 if(!draft)return '<p class="note">This project’s community is archived. Existing drafts are listed under My drafts.</p>';
 return '<section class="panel"><h2>'+esc(draft.title||'Untitled draft')+'</h2><p class="muted">This saved draft is read-only while the community is archived.</p>'+
  '<div class="manuscript-rendered">'+manuscriptHtml(draft.body,'archived-draft-'+draft.id)+'</div>'+
  '<button type="button" class="button" data-archived-draft="'+draft.id+'">'+iconLabel('save','Download draft copy')+'</button></section>';
}
function sharedReview(project){
 if(!project.staff)return '<p class="note">The review queue is available to project owners and stewards.</p>';
 if(project.archived)return '<p class="note">Reopen the community before reviewing submissions.</p>';
 return '<section class="panel"><h2>Review queue</h2>'+
  (project.pages.filter(page=>page.status==='pending'&&!page.hidden).map(page=>'<article class="row" id="shared-review-'+esc(page.id)+'"><h3>'+esc(page.title)+'</h3>'+
   sharedPendingReview(project,page)+'</article>').join('')||'<p class="muted">Nothing is awaiting review.</p>')+'</section>';
}
function sharedPendingReview(project,page){
 return '<small>By '+sharedIdentity(page.authorName,page.authorHandle)+'</small>'+sharedManuscript(page,'shared-review')+
  '<form data-shared-form="review" data-project="'+project.id+'" data-page="'+page.id+'" data-version="'+page.version+'">'+
  list('Decision','decision',['published','revision','rejected'],'published')+area('Review note (required for revision or rejection)','note','',false)+
  sharedButton('Save review decision')+'</form>'+sharedCritiques(project,page);
}
function sharedAiDisclosure(page){
 return page.aiUsed?'<p class="report-meta">AI disclosure · '+(page.aiInserted?'Contains AI-generated text':'AI-assisted drafting')+'</p>':'';
}
function sharedAccess(project){
 if(project.role!=='owner')return '<p class="note">The project owner manages access.</p>';
 return '<div class="shared-cards"><section class="panel"><h2>Audience</h2><form data-shared-form="settings" data-project="'+project.id+'">'+
  sharedAudienceControls(project.communities,project.audience,project.space_id)+sharedButton('Save audience')+'</form>'+
  '<p class="muted">Personal is owner-only. Group and Guild projects inherit community membership. Public projects can be read by guests.</p></section>'+
  emailProjectInvitationPanel(project)+(project.space_id?'<section class="panel"><h2>Linked community</h2>'+
   sharedAction(sharedCommunityLink(project.space_id),'Manage community membership','users')+'</section>':
  '<section class="panel"><h2>Invite to project</h2><form data-shared-form="invite" data-project="'+project.id+'">'+
  '<label>Public handle<input name="handle" required maxlength="30"></label>'+
  list('Invite as','role',['contributor','reviewer','reader','steward'])+sharedButton('Send invitation','send')+'</form>'+
  '<p class="muted">Invitations appear in the recipient’s Workshop. Access starts when they accept.</p>'+
  project.invitations.map(invite=>'<form class="row" data-shared-form="withdraw-invite" data-project="'+project.id+'" data-invitation="'+invite.id+'">'+
   '<span>@'+esc(invite.handle)+' · '+esc(invite.role)+' · Pending</span> '+sharedButton('Withdraw','x','button')+'</form>').join('')+'</section>')+
  '<section class="panel"><h2>Project roles</h2>'+(project.members.length?'<form data-shared-form="member" data-project="'+project.id+'">'+
  '<label>Member<select name="handle">'+project.members.map(member=>'<option value="'+esc(member.handle)+'">@'+esc(member.handle)+'</option>').join('')+'</select></label>'+
  list('Project role','role',['reader','reviewer','contributor','steward','none'])+sharedButton('Save role')+
  '<p class="muted">Choose none to remove access. Stewards review submissions and moderate. Contributors write and submit. Reviewers can post critiques. All members can read and join project chat.</p></form>':'<p class="muted">Accepted members will appear here.</p>')+
  project.members.map(member=>'<div class="row">'+esc(member.name)+' <small>@'+esc(member.handle)+'</small> '+pill(member.role)+'</div>').join('')+'</section></div>';
}
function sharedModeration(project){
 return '<section class="panel"><h2>'+(project.staff?'Moderation dashboard':'My moderation notices')+'</h2><h3>Reports</h3>'+
  (project.reports.map(report=>'<article class="row"><strong>'+esc(report.reason)+'</strong> '+pill(report.status)+
   (report.outcome?'<p>'+esc(report.outcome)+'</p>'+(report.reviewerName?'<small>Resolved by '+sharedIdentity(report.reviewerName,report.reviewerHandle)+'</small>':''):'')+
   (project.staff&&report.status==='open'&&report.reporter!==sharedAccount.id&&project.pages.find(p=>p.id===report.page)?.author!==sharedAccount.id?
    '<form data-shared-form="moderate" data-project="'+project.id+'" data-report="'+report.id+'">'+
     list('Outcome','action',project.pages.find(p=>p.id===report.page)?.hidden?['dismiss','restore']:['dismiss','hide'])+area('Decision reason','reason')+sharedButton('Resolve report','shield-check')+'</form>':
    project.staff&&report.status==='open'?'<p class="muted">Another moderator must resolve this report.</p>':'')+'</article>').join('')||'<p class="muted">No reports.</p>')+
  '<h3>Decisions and appeals</h3>'+(project.decisions.map(decision=>'<article class="row"><strong>'+esc(decision.action)+' · '+sharedIdentity(decision.actorName,decision.actorHandle)+'</strong><p>'+esc(decision.reason)+'</p>'+
  (decision.appeal_status?'<p>Appeal '+esc(decision.appeal_status)+(decision.appealActorName?' · '+sharedIdentity(decision.appealActorName,decision.appealActorHandle):'')+'</p>':'')+(decision.response?'<p>'+esc(decision.response)+'</p>':'')+
  (decision.action==='hide'&&decision.author===sharedAccount.id&&!decision.appeal&&project.pages.find(p=>p.id===decision.page)?.hidden?
   '<form data-shared-form="appeal" data-project="'+project.id+'" data-decision="'+decision.id+'">'+area('Reason for appeal','reason')+sharedButton('Submit appeal')+'</form>':'')+
  (decision.appeal_status==='pending'&&project.staff&&decision.actor!==sharedAccount.id&&decision.author!==sharedAccount.id?
   '<form data-shared-form="appeal-decision" data-project="'+project.id+'" data-decision="'+decision.id+'"><p>'+esc(decision.appeal)+'</p>'+
   list('Appeal outcome','decision',['upheld','granted'])+area('Response to the author','reason')+sharedButton('Save appeal decision')+'</form>':'')+'</article>').join('')||'<p class="muted">No decisions.</p>')+'</section>';
}
function sharedProjectPage(project,section,id,revision){
 const renderers={story:sharedVisualStory,list:sharedStory,drafts:sharedDrafts,review:sharedReview,access:sharedAccess,moderation:sharedModeration,editions:sharedEditions};
 let content;
 if(section==='editions'&&id)content=sharedEditionVersion(project,id);
 else if(Object.hasOwn(renderers,section))content=renderers[section](project);
 else if(section==='credit')content=sharedCreditReview(project,id,revision);
 else if(section==='tags')content=sharedProjectTags(project);
 else if(section==='email')content=emailPreferencePanel(project.emailPreferences,project.id)||'<p class="note">Join or follow this project to manage email notifications.</p>';
 else if(['draft','edit-draft','revise'].includes(section))content=sharedDraftForm(project,section,id);
 else if(section==='report')content='<section class="panel"><h2>Report page</h2><form data-shared-form="report" data-project="'+project.id+'" data-page="'+esc(id)+'">'+area('Reason','reason')+sharedButton('Send report','flag')+'</form></section>';
 else if(section==='chat')content=project.member?'<section class="panel"><h2>Project chat</h2>'+
  sharedBubbles(project.chat)+(!project.archived?'<form data-shared-form="chat" data-project="'+project.id+'">'+sharedAppearsAs()+area('Write a message','body')+sharedButton('Send message','send')+'</form>':'')+'</section>':'<p class="note">Project chat is for members.</p>';
 else content=sharedStory(project);
 return sharedShell(project.title,project.audience+' · '+project.role,'<div class="shared-project-header">'+sharedAction('#shared','All projects','chevron-left')+
  sharedProjectNav(project,section==='list'?'story':section)+sharedTagPills(project.tags)+(project.archived?'<p class="note">This project’s community is archived. Writing and discussions are read-only.</p>':'')+'</div>'+content);
}
function sharedCreditReview(project,id,revision){
 const page=project.pages.find(page=>page.id===id&&page.author===sharedAccount.id&&page.status==='published'&&!page.hidden);
 if(!project.member||!page)return '<section class="panel"><h2>Credit request unavailable</h2><p>This page is no longer available to approve.</p></section>';
 if(String(page.version)!==revision)return '<section class="panel"><h2>This request was for revision '+esc(revision)+'</h2>'+
  '<p>The page is now on revision '+page.version+'.</p>'+sharedAction(sharedPath(project.id,'credit')+'/'+page.id+'/'+page.version,'Review current revision','book-open')+'</section>';
 return '<section class="panel"><h2>'+esc(page.title)+'</h2><p>Edition credit · Revision '+page.version+'</p>'+
  sharedManuscript(page,'edition-credit')+sharedEditionRights(project,page,true)+'</section>';
}
function editionRequestButton(project,page,revision,reminder=false){
 return '<button type="button" class="button" data-edition-request="'+esc(page)+'" data-project="'+esc(project.id)+
  '" data-revision="'+revision+'"'+(reminder?' data-edition-reminder':'')+'>'+iconLabel('bell',reminder?'Send reminder':'Request approval')+'</button>';
}
function editionRequestStatus(project,page){
 if(page.currentApproved)return '';
 const request=page.request;
 if(!request)return '<div><small>Not yet notified</small> '+editionRequestButton(project,page.id,page.currentRevision)+'</div>';
 const due=Date.now()>=request.remindAt;
 const date=value=>new Date(value).toLocaleString();
 return '<div><small>Notified '+esc(date(request.sentAt))+' · '+(request.readAt?'Opened':'Unread')+'</small></div>'+
  (due?'<div><small>Reminder due</small> '+editionRequestButton(project,page.id,page.currentRevision,true)+'</div>':
   '<div><small>Reminder available '+esc(date(request.remindAt))+'</small></div>');
}
function editionApprovalStatus(page){
 if(page.status==='unavailable')return 'Page unavailable';
 const contributor=sharedIdentity(page.authorName,page.authorHandle);
 if(page.status==='approved')return 'Approved by '+contributor;
 if(page.status==='approval-needed')return 'Approval needed from '+contributor;
 if(page.status==='superseded')return page.currentApproved?'Newer revision approved by '+contributor:'Current revision needs approval from '+contributor;
 return 'Current credit approved by '+contributor+' · new edition version required';
}
function editionComparison(left,right,project){
 if(left.id===right.id)return '<p>Choose two different versions.</p>';
 function cell(page){
  if(!page)return '<td>—</td>';
  if(page.status==='unavailable')return '<td>Page unavailable</td>';
  return '<td><strong>'+esc(page.title)+'</strong><br>Revision '+page.revision+' · '+esc(page.byline)+
   '<br><small>'+editionApprovalStatus(page)+'</small>'+
   editionRequestStatus(project,page)+'</td>';
 }
 const rows=[];
 for(let index=0;index<Math.max(left.comparison.length,right.comparison.length);index++){
  const before=left.comparison[index],after=right.comparison[index],changes=[];
  if(before?.status==='unavailable'||after?.status==='unavailable')changes.push('Page unavailable');
  else if(!before)changes.push('Page added');
  else if(!after)changes.push('Page removed');
  else if(before.id!==after.id)changes.push('Different branch');
  else{
   if(before.revision!==after.revision)changes.push('Revision changed');
   if(before.title!==after.title)changes.push('Title changed');
   if(before.byline!==after.byline)changes.push('Byline changed');
  }
  rows.push('<tr><th scope="row">Page '+(index+1)+'<small>'+esc(changes.join(' · ')||'Unchanged')+'</small></th>'+
   cell(before)+cell(after)+'</tr>');
 }
 const pending=new Map([...left.comparison,...right.comparison].filter(page=>page.id&&!page.currentApproved).map(page=>[page.id,page]));
 const newRequests=[...pending.values()].filter(page=>!page.request).length;
 return '<div class="actions"><button type="button" class="button primary" data-edition-bulk data-project="'+esc(project.id)+'"'+
  (newRequests?'':' disabled')+'>'+iconLabel('bell','Request all missing approvals')+'</button>'+
  '<button type="button" class="button" data-edition-status-refresh data-project="'+esc(project.id)+'">'+iconLabel('refresh-cw','Refresh status')+'</button></div>'+
  '<table class="edition-comparison"><thead><tr><th scope="col">Story path</th>'+
  [left,right].map(edition=>'<th scope="col">Version '+edition.version+'<small>'+esc(edition.title)+' · '+(edition.available?'Ready to export':'Export blocked')+'</small></th>').join('')+
  '</tr></thead><tbody>'+rows.join('')+'</tbody></table>';
}
function editionComparePicker(versions){
 if(versions.length<2)return '';
 const picker=(name,label,selected)=>'<label>'+label+'<select name="'+name+'">'+versions.map(edition=>
  '<option value="'+esc(edition.id)+'"'+(edition.id===selected?' selected':'')+'>Version '+edition.version+'</option>').join('')+'</select></label>';
 return '<details class="row" data-edition-compare><summary>Compare versions</summary><div class="edition-compare-pickers">'+
  picker('edition-before','Earlier version',versions[1].id)+picker('edition-after','Later version',versions[0].id)+
  '</div><p data-edition-request-result role="status"></p><div class="edition-compare-result" data-edition-comparison></div></details>';
}
function mountSharedEditionTools(project){
 for(const comparison of document.querySelectorAll('[data-edition-compare]')){
  const update=(current=project)=>{
   const editions=new Map(current.editions.map(edition=>[edition.id,edition]));
   const before=editions.get(comparison.querySelector('[name="edition-before"]').value);
   const after=editions.get(comparison.querySelector('[name="edition-after"]').value);
   comparison.querySelector('[data-edition-comparison]').innerHTML=before&&after?editionComparison(before,after,current):'<p>These edition versions are unavailable.</p>';
  };
  let current=project;
  comparison.addEventListener('change',()=>{comparison.querySelector('[data-edition-request-result]').textContent='';update(current);});
  comparison.addEventListener('edition-status',event=>{current=event.detail;update(current);});
  update();
 }
 const form=$('form[data-shared-form="assemble-edition"]');
 if(!form)return;
 let pages=new Map(project.pages.map(page=>[page.id,page]));
 const update=()=>{
  const missing=[];
  for(let page=pages.get(form.elements.page.value);page;page=pages.get(page.parent)){
   if(!page.editionAllowed)missing.unshift('<li>'+sharedIdentity(page.authorName,page.authorHandle)+' · '+esc(page.title)+' (revision '+page.version+') '+editionRequestButton(project,page.id,page.version)+'</li>');
  }
  form.querySelector('[data-edition-preflight]').innerHTML=missing.length?
   '<p><strong>Still needs approval</strong></p><ul>'+missing.join('')+'</ul>':'<p>All contributors on this path have approved.</p>';
  form.elements.awaitApprovals.value=missing.length?'yes':'';
  form.querySelector('button[type="submit"]').innerHTML=missing.length?iconLabel('bell','Save version and request approvals'):iconLabel('book-copy','Assemble credited edition');
 };
 form.addEventListener('edition-status',event=>{
  pages=new Map(event.detail.pages.map(page=>[page.id,page]));
  update();
 });
 form.addEventListener('change',event=>{
  if(event.target.name==='previous'){
   const {title,page}=form.elements,option=event.target.selectedOptions[0];
   title.value=option.dataset.title;
   if([...page.options].some(item=>item.value===option.dataset.page))page.value=option.dataset.page;
  }
  update();
 });
 update();
}
function sharedEditionExport(edition){
 if(!edition.available){
  if(edition.waiting&&edition.comparison.every(page=>['approved','approval-needed'].includes(page.status)))
   return '<p>Waiting for contributor approvals.</p>';
  return '<p>Export unavailable. Create a new version after every contributor approves the current credit and revision.</p>';
 }
 const control=(kind,label)=>'<button type="button" class="button" data-shared-edition="'+esc(edition.id)+'" data-format="'+kind+'">'+label+'</button>';
 return '<p><strong>Ready to export</strong> · '+edition.path.length+' credited pages</p>'+
  sharedAppearsAs([...new Set(edition.path.map(page=>page.a))].join(', '))+'<div class="actions">'+control('pdf','Print or save PDF')+
  (exchangeAvailable()?control('docx','Download DOCX')+control('epub','Download EPUB'):'')+'</div>';
}
function sharedEditionReader(edition,heading='h2'){
 const prefix='read-edition-'+edition.id;
 const contents=edition.path.length>1?'<nav class="edition-reader-contents" aria-label="Edition contents"><h3>Contents</h3><ol>'+
  edition.path.map((page,index)=>'<li><button class="button" type="button" data-edition-chapter="'+prefix+'-'+index+'">'+esc(page.t)+'</button></li>').join('')+'</ol></nav>':'';
 return '<div class="edition-reader"><header><p class="muted">Version '+edition.version+'</p><'+heading+'>'+esc(edition.title)+'</'+heading+'>'+
  '<p>'+[...new Set(edition.path.map(page=>page.a))].map(esc).join(', ')+'</p></header>'+contents+
  edition.path.map((page,index)=>{
   const id=prefix+'-'+index;
   return '<section class="edition-reader-page" id="'+id+'" tabindex="-1"><h3>'+esc(page.t)+'</h3><p class="muted">'+esc(page.a)+'</p>'+
    (page.subtitle?'<p>'+esc(page.subtitle)+'</p>':'')+
    (page.image?'<img class="attachment" src="'+esc(page.image)+'" alt="'+esc(page.alt)+'" loading="lazy">':'')+
    '<div class="manuscript-rendered">'+manuscriptHtml(page.body,id)+'</div>'+
    (page.ai?'<p class="muted">'+esc(page.ai)+'</p>':'')+'</section>';
  }).join('')+'</div>';
}
function sharedEditionPublishing(project,edition){
 const published=edition.publicationAudience;
 const url=new URL('#shared/edition/'+edition.id,location.href).href;
 const form=operation=>'<form data-shared-form="'+operation+'" data-project="'+esc(project.id)+'">'+
  '<input type="hidden" name="edition" value="'+esc(edition.id)+'">';
 const isOwner=project.role==='owner';
 return '<section class="panel"><h2>Publish version '+edition.version+'</h2>'+
  (published?'<p>Published · '+(published==='public'?'Anyone with the link':'Project members')+'</p>':'')+
  (published&&edition.available?'<label>Reader link<input data-edition-share readonly value="'+esc(url)+'"></label><div class="actions">'+
   '<button type="button" class="button" data-copy-edition-link>'+iconLabel('clipboard-list','Copy link')+'</button>'+
   sharedAction('#shared/edition/'+edition.id,'Open published edition','book-open')+'</div>':'')+
  (isOwner&&edition.available&&!project.archived?form('publish-edition')+
   '<label>Who can read this version?<select name="audience"><option value="project">Project members</option>'+
   (project.audience==='Public'?'<option value="public"'+(published==='public'?' selected':'')+'>Anyone with the link</option>':'')+
   '</select></label><p class="muted">'+(project.audience==='Public'?
    'Anyone with the link can read without signing in if you choose that audience.':
    'Project members sign in to read. Public links are available for public projects.')+'</p>'+
   sharedButton(published?'Update reader access':'Publish this version','book-check')+'</form>':'')+
  (published&&isOwner?form('unpublish-edition')+sharedButton('Unpublish this version','book-open','button')+'</form>':'')+
  '</section>';
}
document.addEventListener('click',async event=>{
 const chapter=event.target.closest('[data-edition-chapter]');
 if(chapter){document.getElementById(chapter.dataset.editionChapter)?.focus();return;}
 const button=event.target.closest('[data-copy-edition-link]');
 if(!button)return;
 const field=button.closest('.panel').querySelector('[data-edition-share]');
 try{await navigator.clipboard.writeText(field.value);notify('Reader link copied.');}
 catch{field.focus();field.select();notify('Reader link selected for copying.');}
});
function sharedEditionVersion(project,id){
 const edition=project.editions.find(item=>item.id===id);
 if(!edition)return '<section class="panel"><h2>Edition version unavailable</h2></section>';
 const pending=edition.comparison.filter(page=>page.status==='approval-needed');
 return '<section class="panel"><div class="actions">'+sharedAction(sharedPath(project.id,'editions'),'All edition versions','chevron-left')+
  '</div><h2>'+esc(edition.title)+'</h2><p>Version '+edition.version+'</p>'+sharedEditionExport(edition)+
  (pending.length?'<h3>Still needs approval</h3><ul>'+pending.map(page=>'<li>'+sharedIdentity(page.authorName,page.authorHandle)+
   ' · '+esc(page.title)+' (revision '+page.revision+')</li>').join('')+'</ul>':'')+'</section>'+
  (edition.available?'<details class="panel edition-reader-preview"><summary>Final reader preview</summary>'+sharedEditionReader(edition)+'</details>':'')+
  (edition.available||edition.publicationAudience?sharedEditionPublishing(project,edition):'');
}
function sharedEditions(project){
 const myPages=project.pages.filter(page=>page.author===sharedAccount.id&&page.status==='published'&&!page.hidden);
 const myCredits=myPages.length?'<section class="panel"><h2>Your edition credits</h2>'+myPages.map(page=>
  '<article class="row"><h3>'+esc(page.title)+'</h3>'+sharedEditionRights(project,page)+'</article>').join('')+'</section>':'';
 if(!project.staff)return myCredits||'<p class="note">Your published pages will appear here for credit approval.</p>';
 const pages=new Map(project.pages.map(page=>[page.id,page]));
 const published=project.pages.filter(page=>{
  for(let current=page;current;current=pages.get(current.parent)){
   if(current.hidden||current.status!=='published')return false;
  }
  return true;
 });
 const optionsMarkup=published.map(page=>'<option value="'+page.id+'">'+esc(page.title)+'</option>').join('');
 const series=new Map();
 for(const edition of project.editions){
  if(!series.has(edition.series))series.set(edition.series,[]);
  series.get(edition.series).push(edition);
 }
 const histories=[...series.values()].map(versions=>versions.sort((a,b)=>b.version-a.version));
 const versionOptions=histories.map(([latest])=>'<option value="'+esc(latest.id)+'" data-title="'+esc(latest.title)+
  '" data-page="'+esc(latest.endPage||'')+'">'+esc(latest.title)+' · Version '+(latest.version+1)+'</option>').join('');
 return '<section class="panel"><h2>Path editions</h2>'+
  (project.archived?'<p>This community is archived. Saved editions are still available where permissions allow.</p>':published.length?'<form data-shared-form="assemble-edition" data-project="'+project.id+'">'+input('Edition title','title',project.title)+
   (versionOptions?'<label>Save as<select name="previous"><option value="" data-title="'+esc(project.title)+'">New edition · Version 1</option>'+versionOptions+'</select></label>':'')+
   '<label>Final page<select name="page">'+optionsMarkup+'</select></label>'+
   '<label>Version note <small>Optional</small><textarea name="changeNote" maxlength="500" rows="2"></textarea></label>'+
   '<input type="hidden" name="awaitApprovals" value=""><div data-edition-preflight aria-live="polite"></div>'+sharedButton('Assemble credited edition','book-copy')+'</form>':
   '<p>Publish a page before assembling an edition.</p>')+'</section>'+
  histories.map(versions=>'<section class="panel"><h3>'+esc(versions[0].title)+'</h3>'+editionComparePicker(versions)+'<div aria-label="Version history">'+versions.map((edition,index)=>{
   return '<article class="row"><h4>Version '+edition.version+(index===0?' <span class="pill">Latest</span>':'')+'</h4>'+
    (edition.title!==versions[0].title?'<p>'+esc(edition.title)+'</p>':'')+
    '<p class="muted">'+esc(new Date(edition.created).toLocaleDateString())+'</p>'+
    (edition.change_note?'<p>'+esc(edition.change_note)+'</p>':'')+
    sharedEditionExport(edition)+sharedAction(sharedPath(project.id,'editions')+'/'+edition.id,'Open version','book-open')+'</article>';
  }).join('')+'</div></section>').join('')+myCredits;
}
document.addEventListener('click',async event=>{
 const button=event.target.closest('[data-shared-edition]');
 if(!button)return;
 button.disabled=true;
 try{
  const [,id]=sharedArgs();
  const {project}=await sharedRequest('project/'+encodeURIComponent(id));
  if(!button.isConnected)return;
  const edition=project.editions.find(item=>item.id===button.dataset.sharedEdition&&item.available);
  if(!edition){notify('The edition is no longer available.');render();return;}
  const kind=button.dataset.format;
  if(kind==='pdf')await printEdition(edition);
  else await exportManuscript(kind,edition,'shared:'+edition.id+':'+kind);
 }catch(error){notify(error.message);}
 finally{button.disabled=false;}
});
function sharedBubbles(messages){
 return '<div class="shared-chat-history">'+(messages.map(message=>'<article class="chat-bubble'+(message.sender===sharedAccount.id?' mine':'')+'">'+
  '<small class="messenger-mini-contact">'+messengerAvatar({name:message.senderName,avatar:message.senderAvatar})+sharedIdentity(message.senderName,message.senderHandle)+'</small><p>'+esc(message.body)+'</p></article>').join('')||
  '<p class="muted">No messages yet.</p>')+'</div>';
}
const sharedTagFacets={genre:'Genres',topic:'Topics',theme:'Themes',trope:'Tropes',interest:'Interests',role:'Roles',specialty:'Specialties'};
function sharedTagFields(entity,tags){
 const facets={profile:['genre','interest','role','specialty'],project:['genre','theme','trope'],community:['genre','interest','specialty']}[entity];
 const examples={genre:'Fantasy, Romantasy',theme:'Found family, Grief',trope:'Slow burn, Time loop',interest:'Worldbuilding, Picture books',role:'Reader, Editor',specialty:'Continuity, Line editing'};
 return '<fieldset><legend>Discovery tags</legend><p class="muted">Separate tags with commas. Use up to eight per field.</p>'+
  facets.map(facet=>'<label>'+sharedTagFacets[facet]+'<input name="'+facet+'" maxlength="400" placeholder="'+examples[facet]+'" value="'+
   esc(tags.filter(tag=>tag.facet===facet).map(tag=>tag.tag).join(', '))+'"></label>').join('')+'</fieldset>';
}
function sharedTagPills(tags=[]){
 return tags.length?'<ul class="shared-tag-pills" aria-label="Discovery tags">'+tags.map(tag=>
  '<li class="pill" title="'+esc(sharedTagFacets[tag.facet])+'">'+esc(tag.tag)+'</li>').join('')+'</ul>':'';
}
function sharedProjectTags(project){
 return '<section class="panel"><h2>Project tags</h2><p>Public project tags appear in Explore. Other project tags are visible to people with project access.</p>'+
  '<form data-shared-form="metatags" data-project="'+project.id+'">'+sharedTagFields('project',project.tags)+sharedButton('Save project tags','tag')+'</form></section>';
}
function sharedProfile(tags,preferences,avatar,security,email){
 return sharedShell('Account','Your handle and account ID stay the same when you change your pen name.',
  '<section class="panel"><h2>@'+esc(sharedAccount.handle)+'</h2>'+messengerAvatar({...sharedAccount,avatar})+
  '<form data-shared-form="chat-avatar"><label>Inbox avatar<input type="file" name="photo" accept="image/png,image/jpeg,image/webp" required></label>'+
  sharedButton('Save avatar','user')+'</form>'+(avatar?'<form data-shared-form="remove-chat-avatar">'+sharedButton('Remove avatar','x','button')+'</form>':'')+sharedTagPills(tags)+'<form data-shared-form="profile"><label>Pen name<input name="name" required maxlength="80" value="'+esc(sharedAccount.name)+'"></label>'+
  sharedButton('Save pen name')+'</form><form data-shared-form="profile-tags">'+sharedTagFields('profile',tags)+
  '<p class="muted">Adding tags lists your public pen name and handle in Explore.</p>'+sharedButton('Save discovery tags','tag')+'</form><form data-shared-form="logout">'+sharedButton('Sign out','user','button')+'</form>'+
  sharedBridgePreferences(preferences)+'<p class="muted">The local Writing Studio saves its own drafts on this device.</p>'+sharedAction('#workshop','Open local Studio','pencil')+'</section>'+accountSecurityPanel(security)+emailPreferencePanel(email)+'<section class="panel email-preferences"><h2>Invite someone to Netyarn</h2><p class="muted">Send them a link to create a free account.</p>'+emailInviteForm()+'</section>');
}
document.addEventListener('click',async event=>{
 const control=event.target.closest('[data-archived-draft]');
 if(!control)return;
 try{
  const {project}=await sharedRequest('project/'+encodeURIComponent(sharedArgs()[1]));
  const draft=project.drafts.find(item=>item.id===control.dataset.archivedDraft);
  if(!draft||!control.isConnected)return;
  saveDraftRecoveryFile({type:'netyarn-studio-recovery',version:1,projectKey:project.id,pageId:draft.id,mode:'shared',draft:sharedStudioPayload(draft)},draft.title);
 }catch(error){notify(error.message);}
});
const renderBeforeShared=render;
render=function(){
 if(!sharedReady){
  $('#hero').hidden=true;$('#workspace').hidden=true;$('#breadcrumbs').hidden=true;
  $('#view').innerHTML='<p role="status" class="muted">Checking your session…</p>';
  return;
 }
 renderSiteFooter();
 if(siteInfoRoute()){
  if(typeof sharedMapBeforeRoute==='function')sharedMapBeforeRoute();
  sharedRenderId++;
  closeSharedMessenger();
  if(sharedQuickInbox.matches(':popover-open'))sharedQuickInbox.hidePopover();
  if(sharedStaging)stagingHeader();else sharedHeader();
  renderSiteInfo();
  return;
 }
 if(sharedStaging&&!isSharedLocation()){
  const route=location.hash.slice(1);
  history.replaceState(null,'','#shared/'+(['home','explore','workshop'].includes(route)?route:'home'));
 }
 if(sharedAccount&&!isSharedLocation()&&routeFromHash()==='inbox')history.replaceState(null,'','#shared/inbox');
 if(!sharedServiceMissing&&location.hash==='#explore')history.replaceState(null,'','#shared/explore');
 if(typeof sharedMapBeforeRoute==='function')sharedMapBeforeRoute();
 if(sharedArgs()[0]!=='inbox')sharedInboxReturn=null;
 if(sharedQuickInbox.matches(':popover-open')&&sharedQuickInbox.dataset.route!==location.hash)sharedQuickInbox.hidePopover();
 const useShared=isSharedLocation();
 if(!useShared||sharedArgs()[0]!=='inbox')closeSharedMessenger();
 if(!useShared){
  sharedRenderId++;
  sharedHeader();
  renderBeforeShared();
  void refreshInboxBadge();
  if(!sharedAccount&&routeFromHash()==='inbox'){
   $('#breadcrumbs').hidden=true;
   const [,kind,key]=location.hash.slice(1).split('/');
   void openSharedMessenger($('#view'),sharedRenderId,kind,key);
  }
  if(!sharedServiceMissing&&!$('#shared-entry')){
   const entry=document.createElement('a');entry.id='shared-entry';entry.href='#shared';entry.className='button shared-entry';
   document.querySelector('.account-tools')?.append(entry);
  }
  if($('#shared-entry')){
   $('#shared-entry').hidden=sharedServiceMissing;
   $('#shared-entry').innerHTML=iconLabel('user',sharedAccount?'Shared Workshop':'Sign in');
  }
  if(sharedServiceMissing&&routeFromHash()==='home'){
   $('#view').insertAdjacentHTML('afterbegin','<p class="note">Netyarn preview · Work is saved in this browser.</p>');
  }
  return;
 }
 sharedHeader();
 if(!$('#shared-entry')){
  $('.account-tools').insertAdjacentHTML('beforeend','<a class="button shared-entry" id="shared-entry" href="#shared">'+iconLabel('user','Sign in')+'</a>');
 }
 $('#shared-entry').hidden=Boolean(sharedAccount)||!['home','read','explore','join','author','workshop'].includes(sharedArgs()[0]);
 if(!$('#shared-entry').hidden)$('#shared-entry').innerHTML=iconLabel('user','Sign in');
 const demoMap=$('#map-viewport:not([data-shared-map])');
 if(demoMap){
  saveMapPosition(demoMap);
  if(sharedArgs()[0]==='inbox'){
   const project=demoMap.dataset.project,{selected,zoom,scroll,fullscreen}=mapState(project);
   inboxMapReturn={project,id:selected,zoom,scroll,fullscreen};
   sharedInboxReturn={account:sharedAccount?.id,demo:true};
  }
 }
 document.body.classList.remove('map-fullscreen','project-workspace-open');
 $('#hero').hidden=true;$('#workspace').hidden=true;$('#breadcrumbs').hidden=true;
 const current=++sharedRenderId, view=$('#view');
 const [section,id,tab,item,revision]=sharedArgs();
 if(!sharedServiceMissing&&(['home','explore','author','me','workshop','import'].includes(section)||
  (!section&&sharedAccount)||(section==='project'&&tab==='discovery'))){
  markSharedCoreNavigation();
  if(!sharedStaging){void refreshSharedBell();void refreshInboxBadge();}
  void renderDiscoverySurface(view,current,section,id,tab);
  return;
 }
 if(sharedStaging){void renderStaging(view,current,section,id,tab,item,revision);return;}
 if(section==='read'){void openPublicStory(view,current,id,tab,item);return;}
 if(section==='join'){void openEmailInvitation(view,current,id);return;}
 if(section==='edition'){
  view.innerHTML='<p role="status">Opening edition…</p>';
  sharedRequest('edition/'+encodeURIComponent(id||'')).then(({edition})=>{
   if(current===sharedRenderId)view.innerHTML='<article class="shared-workspace">'+sharedEditionReader(edition,'h1')+'</article>';
  }).catch(error=>{
   if(current!==sharedRenderId)return;
   view.innerHTML=error.status===401?sharedAuth():sharedShell('Edition unavailable','', '<p class="note">'+esc(error.message)+'</p>');
   if(error.status===401)gateAccountAuth();
  });
  return;
 }
 if(!sharedAccount&&section!=='explore'){view.innerHTML=sharedAuth();gateAccountAuth();if(sharedError)view.insertAdjacentHTML('afterbegin','<p class="note" role="alert">'+esc(sharedError)+'</p>');return;}
 void refreshSharedBell();void refreshInboxBadge();
 sharedNavigation.querySelectorAll('a').forEach(link=>{
  const selected=link.hash===(section==='explore'?'#shared/explore':section==='community'?(id==='forum'?'#shared/community/forum':'#shared/community'):
   section==='inbox'?'#shared/inbox':section==='profile'?'#shared/profile':section==='home'?'#shared/home':
   section==='connections'?'#shared/connections':'#shared');
  link.classList.toggle('active',selected);
  if(selected)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
 });
 if(section==='inbox'){void openSharedMessenger(view,current,id,tab);return;}
 if(section==='profile'){
  Promise.all([sharedRequest('profile'),sharedRequest('auth-security'),sharedRequest('email-preferences')]).then(([data,security,email])=>{if(current!==sharedRenderId)return;profileSecurity=security;view.innerHTML=sharedProfile(data.tags,data.bridges,data.avatar,security,email);})
   .catch(error=>{if(current===sharedRenderId)view.textContent=error.message;});
  return;
 }
 if(section==='community'&&id==='new'){view.innerHTML=sharedCommunityCreate();return;}
 view.innerHTML='<p role="status" class="muted">Loading shared workspace…</p>';
 const endpoint=section==='new'?'community':section==='explore'?'discover':section==='community'?'community'+(id?'/'+encodeURIComponent(id):''):
  section==='project'?'project/'+encodeURIComponent(id||'')+(tab==='outreach'?'/outreach':''):
  section==='home'?'home':section==='connections'?'connections':'projects';
 sharedRequest(endpoint).then(data=>{
  if(current!==sharedRenderId)return;
  view.innerHTML=section==='new'?sharedCreate(data.spaces.filter(space=>space.member&&!space.archived&&space.kind!=='Forum')):
   section==='explore'?sharedExplore(data):section==='community'?(id?sharedCommunityPage(data):sharedCommunityLibrary(data)):section==='project'?(tab==='outreach'?sharedOutreach(id,data):sharedProjectPage(data.project,tab||'story',item,revision)):
   section==='home'?sharedHome(data):
   section==='connections'?sharedConnections(data):sharedLibrary(data);
  if(section==='connections'&&id)document.getElementById('connection-'+id)?.scrollIntoView({block:'center'});
  if(section==='explore')filterSharedExplore();
  if(section==='project'&&(!tab||tab==='story')){
   mountSharedStoryMap();
   if(item)selectSharedMapPage(item,revision==='review'?'review':'read');
  }
  if(section==='project'&&tab==='editions')mountSharedEditionTools(data.project);
  if(section==='project'&&['draft','edit-draft','revise'].includes(tab)&&!data.project.archived&&!startSharedStudio(data.project,tab,item)){
   view.innerHTML=sharedShell(data.project.title,'','<p class="note">This draft is unavailable or your role can’t edit it.</p>'+
    sharedAction(sharedPath(data.project.id,'drafts'),'Back to my drafts','chevron-left'));
  }
 }).catch(error=>{
  if(current!==sharedRenderId)return;
  view.innerHTML=sharedShell('Shared Workshop','','<p class="note" role="alert">'+esc(error.message)+'</p>'+sharedAction('#shared','Back to Workshop','chevron-left'));
 });
};
async function sharedSubmit(form,submitter){
 const operation=form.dataset.sharedForm, values=Object.fromEntries(new FormData(form));
 if(!updatePasswordConfirmation(form)){form.reportValidity();return;}
 if(operation.startsWith('discovery-'))return submitDiscovery(form,operation,values);
 if(operation==='site-admin-decision'){
  await sharedRequest('admin/'+form.dataset.category+'/'+form.dataset.caseId,values);
  render();notify('Decision recorded.');return;
 }
 if(operation==='chat-report'){
  const result=await sharedRequest('chat-report',{kind:form.dataset.chatKind,key:form.dataset.chatKey,message:form.dataset.message,reason:values.reason});
  form.reset();form.querySelector('[data-chat-report-result]').textContent='Report sent. Reference '+result.reference+'.';return;
 }
 if(operation==='site-report'){
  const kind=values.kind==='Page'?'page':values.kind==='Illustration'?'image':'critique';
  const {reference}=await sharedRequest('project/'+form.dataset.project+'/site-report',{...values,kind,page:form.dataset.page});
  form.reset();form.querySelector('[data-site-report-result]').textContent='Report sent. Reference '+reference+'.';return;
 }
 if(operation==='follow-author'){await sharedRequest(operation,values);render();return;}
 if(operation==='reader-follow'||operation==='reader-feedback'){
  const id=form.dataset.project;
  const follow=operation==='reader-follow';
  if(follow)await discoveryApi('follow-project',{id,active:values.follow==='true'});
  else await sharedRequest('public-story/'+id+'/feedback',{page:values.page,version:Number(values.version),body:values.body});
  location.hash=publicStoryHref(id,values.page);
  notify(follow?(values.follow==='true'?'Story followed.':'Story unfollowed.'):'Feedback posted.');return;
 }
 if(operation.startsWith('community-'))return submitSharedCommunity(form,submitter,values);
 if(operation.startsWith('auth-'))return submitAccountSecurity(operation,values);
 if(['email-preferences','email-invite','project-email-invite','withdraw-email-invite','accept-email-invitation'].includes(operation))return submitAccountMail(form,operation,values);
 if(operation==='register'||operation==='login'){
  if(sharedStaging&&!sharedProduction&&operation==='register'&&sharedArgs()[0]==='join')values.invite=sharedArgs()[1];
  const modal=authModalState,result=await sharedRequest(operation,values);
  sharedSiteAdmin=Boolean(result.siteAdmin);
  if(modal!==authModalState||modal.route!==location.hash){
   if(result.account){sharedAccount=result.account;render();}
   return;
  }
  if(result.challenge){showAccountAuth('login-code',{...result.challenge,challenge:result.challenge.id});return;}
  if(sharedProduction)sharedEmailVerified=Boolean(result.emailVerified);
  finishAccountAuth(result.account);
  if(result.verification?.id)showAccountAuth('email-code',{challenge:result.verification.id,destination:result.verification.destination});
  else if(result.verification?.deliveryFailed)notify('Account created. Request a new verification code from Account settings.');
  return;
 }
 if(operation==='logout'){
  await sharedRequest('logout',{});closeSharedMessenger();messengerDrafts.clear();sharedAccount=null;sharedSiteAdmin=false;sharedError='';go('home');return;
 }
 if(operation==='dismiss-suggestion'){await sharedRequest(operation,values);render();return;}
 if(operation==='bridge-preferences'){
  await sharedRequest(operation,{suggestions:form.elements.suggestions.checked,open:form.elements.open.checked});render();notify('Preferences saved.');return;
 }
 if(operation==='connection'){
  const result=await sharedRequest('connections',values);
  render();notify(values.action==='request'?(result.sent?'Connection requested.':'A connection or request already exists.'):
   values.action==='accept'?'Connection accepted.':'Connections updated.');return;
 }
 if(operation==='outreach'){
  await sharedRequest('project/'+form.dataset.project+'/outreach',{space:values.space,request:values.request,message:values.message});
  location.hash=sharedCommunityLink(values.space);notify('Approved message sent to member chat.');return;
 }
 if(operation==='profile-tags'){await sharedRequest(operation,values);render();notify('Discovery tags saved.');return;}
 if(operation==='profile'){
  sharedAccount=(await sharedRequest('profile',values)).account;render();return;
 }
 if(operation==='project'){
  const data=await sharedRequest('projects',values);
  location.hash=data.draftId?sharedPath(data.id,'edit-draft')+'/'+data.draftId:sharedPath(data.id);return;
 }
 if(operation==='message')return sendMessengerMessage(form,values);
 if(operation==='chat-avatar'||operation==='remove-chat-avatar'){
  if(operation==='chat-avatar')await messengerAvatarUpload(form);
  else await sharedRequest('chat-avatar',{image:''});
  render();notify('Avatar updated.');return;
 }
 if(operation==='invitation'){
  const result=await sharedRequest('invitation',{id:form.dataset.invitation,decision:submitter.value});
  if(submitter.value==='accept')location.hash=sharedPath(result.id);
  else render();
  return;
 }
 const project=form.dataset.project, base='project/'+project+'/';
 if(form.dataset.page)values.page=form.dataset.page;
 if(form.dataset.parentCritique)values.parent=form.dataset.parentCritique;
 if(operation==='critique'&&values.anchorQuote?.trim())values.anchor={version:Number(values.anchorVersion),quote:values.anchorQuote};
 if(operation==='reanchor-critique')values.anchor={version:Number(values.version),quote:values.quote};
 if(form.dataset.invitation)values.id=form.dataset.invitation;
 if(operation==='review'||operation==='edition-permission')values.version=Number(form.dataset.version);
 if(operation==='edition-permission'&&values.decision==='grant')values.byline=form.elements.credit.selectedOptions[0]?.dataset.byline;
 if(operation==='rate')values.stars=Number(values.stars);
 if(form.dataset.report)values.report=form.dataset.report;
 if(form.dataset.decision)values.id=form.dataset.decision;
 if(operation==='assemble-edition')values.awaitApprovals=values.awaitApprovals==='yes';
 const result=await sharedRequest(base+operation,values);
 if(operation==='assemble-edition'&&result.waiting){location.hash=sharedPath(project,'editions')+'/'+result.id;return;}
 if(operation==='report'&&!form.hasAttribute('data-keep-map')){location.hash=sharedPath(project,'moderation');return;}
 render();notify(operation==='publish-edition'?'Edition published.':operation==='unpublish-edition'?'Edition unpublished.':operation==='invite'?'Invitation sent.':operation==='withdraw-invite'?'Invitation withdrawn.':'Saved.');
}
document.addEventListener('change',event=>{
 const field=event.target;
 if(field.name==='credit'&&field.form?.dataset.sharedForm==='edition-permission'){
  const preview=field.form.querySelector('[data-credit-preview]');
  preview.hidden=!field.value;
  preview.querySelector('span').textContent=field.selectedOptions[0]?.dataset.byline||'';
 }
 const form=event.target.closest('form[data-shared-form="project"]');
 if(form&&event.target.name==='start')syncProjectStart(form,form.querySelector('button[type="submit"]'));
 if(event.target.name==='audience'){
  const field=event.target.closest('form')?.querySelector('[data-shared-project-community]');
  if(!field)return;
  const choice=field.querySelector('select'),kind=event.target.value;
  field.hidden=kind!=='Group'&&kind!=='Guild';
  choice.disabled=field.hidden;
  choice.required=!field.hidden;
  for(const option of choice.options)if(option.value)option.disabled=option.hidden=option.dataset.kind!==kind;
  if(choice.selectedOptions[0]?.disabled)choice.value='';
 }
});
document.addEventListener('input',event=>{
 const form=event.target.closest('form[data-shared-form="register"]');
 if(!form||!['name','handle'].includes(event.target.name))return;
 const name=form.elements.name.value.trim()||'Your pen name';
 const handle=form.elements.handle.value.trim().toLowerCase()||'handle';
 form.querySelector('.shared-identity-preview span').textContent=name+' · @'+handle;
});
document.addEventListener('submit',async event=>{
 const form=event.target.closest('form[data-shared-form]');
 if(!form)return;
 event.preventDefault();
 const buttons=[...form.querySelectorAll('button[type="submit"]')];
 buttons.forEach(button=>button.disabled=true);
 form.querySelector('.shared-form-error')?.remove();
 const inline=form.querySelector('.auth-error');if(inline)inline.textContent='';
 try{await sharedSubmit(form,event.submitter);}
 catch(error){if(form.isConnected){const inline=form.querySelector('.auth-error');if(inline)inline.textContent=error.message;else form.insertAdjacentHTML('beforeend','<p class="shared-form-error note" role="alert">'+esc(error.message)+'</p>');}}
 finally{buttons.forEach(button=>button.disabled=false);}
});
render();
sharedRequest('session').then(data=>{sharedAccount=data.account;hostedStudioAiEnabled=Boolean(data.studioAi);sharedProduction=data.environment==='production';sharedStaging=sharedProduction||data.environment==='staging';sharedEmailVerified=Boolean(data.emailVerified);sharedSiteAdmin=Boolean(data.siteAdmin);}).catch(error=>{
 sharedServiceMissing=error.status===404;
 if(!sharedServiceMissing)sharedError='The shared service is unavailable. The browser demo is still available.';
}).finally(()=>{sharedReady=true;render();});
