'use strict';

function focusHostedTarget(id){
 const target=document.getElementById(id);
 if(!target){notify('This item is no longer available.');return;}
 target.tabIndex=-1;
 target.focus({preventScroll:true});
 target.scrollIntoView({block:'nearest'});
}

function stagingHeader(){
 sharedNavigation.innerHTML=sharedCoreNavigation()+
  (discoveryMember()?sharedAction('#shared/community','Guilds & groups','shield-user','')+
   sharedAction('#shared/community/forum','Forum','message-square',''):'')+
  (sharedAccount&&sharedSiteAdmin?sharedAction('#shared/admin','Admin inbox','shield-check',''):'');
 for(const node of sharedHeaderNodes)if(node)node.hidden=true;
 updateInboxEnvelope();
 inboxEnvelope.hidden=!discoveryMember();
 if(discoveryMember())void refreshInboxBadge();
 sharedBell.hidden=!discoveryMember();
 if(discoveryMember())void refreshSharedBell();
 else if(sharedBellPanel.matches(':popover-open'))sharedBellPanel.hidePopover();
 sharedProfileShortcut.hidden=!sharedAccount;
 if(sharedAccount&&(sharedProfileShortcut.dataset.account!==sharedAccount.id||!sharedProfileShortcut.innerHTML)){
  sharedProfileShortcut.dataset.account=sharedAccount.id;
  delete sharedProfileShortcut.dataset.avatar;
  sharedProfileShortcut.innerHTML=messengerAvatar(sharedAccount);
 }
 sharedProfileShortcut.href='#shared/me';
 sharedProfileShortcut.title='My profile';
 sharedProfileShortcut.setAttribute('aria-label','My profile');
 $('.brand').href='#shared/home';
 markSharedCoreNavigation();
}
function stagingShell(title,body){
 return sharedShell(title,sharedProduction?'':'Accounts and invitations pilot',
  (sharedProduction?'':'<p class="note">Staging uses a separate database. Use test projects and approved testers.</p>')+body);
}
function stagingProfile(data,security,email,bridges){
 return stagingShell('Account','<section class="panel"><h2>'+esc(data.account.name)+'</h2><p>@'+esc(data.account.handle)+'</p>'+
  '<form data-shared-form="profile"><label>Pen name<input name="name" required maxlength="80" value="'+esc(data.account.name)+'"></label>'+
  sharedButton('Save pen name')+'</form></section>'+
  accountSecurityPanel(security)+emailPreferencePanel(email)+
  '<section class="panel"><h2>Connections</h2>'+sharedAction('#shared/connections','Manage connections','users')+sharedBridgePreferences(bridges)+'</section>'+
  '<form class="actions" data-shared-form="logout">'+sharedButton('Sign out','log-out','button')+'</form>');
}
function stagingProject(project,section){
 const audience='<section class="panel"><h2>Audience</h2><form data-shared-form="settings" data-project="'+project.id+'">'+
  sharedAudienceControls(project.communities,project.audience,project.space_id)+sharedButton('Save audience')+'</form></section>';
 const members='<section class="panel"><h2>Members</h2>'+
  (project.members.map(member=>'<p>'+sharedIdentity(member.name,member.handle)+' · '+esc(member.role)+'</p>').join('')||'<p>No accepted members yet.</p>')+'</section>';
 const roleForm=project.members.length?'<form data-shared-form="member" data-project="'+project.id+'">'+
  '<label>Member<select name="handle">'+project.members.map(member=>'<option value="'+esc(member.handle)+'">@'+esc(member.handle)+'</option>').join('')+'</select></label>'+
  list('Change project role','role',['reader','reviewer','contributor','steward',...(project.space_id?[]:['none'])])+sharedButton('Save role')+'</form>':'';
 const views={story:sharedVisualStory,list:sharedStory,drafts:sharedDrafts,review:sharedReview};
 const content=section==='access'&&project.role==='owner'?'<div class="shared-cards">'+audience+(project.space_id?'<section class="panel"><h2>Community membership</h2>'+sharedAction(sharedCommunityLink(project.space_id),'Manage membership','shield-user')+'</section>':emailProjectInvitationPanel(project))+members+
  (roleForm?'<section class="panel">'+roleForm+'</section>':'')+'</div>':
  views[section]?views[section](project):['draft','edit-draft','revise'].includes(section)?'<p role="status">Opening Writing Studio…</p>':sharedVisualStory(project);
 return stagingShell(project.title,'<div class="actions">'+sharedAction('#shared','All projects','chevron-left')+
  sharedAction(sharedPath(project.id),'Story map','git-fork')+(project.member?sharedAction(sharedPath(project.id,'drafts'),'My drafts','pencil'):'')+
  (project.staff?sharedAction(sharedPath(project.id,'review'),'Review queue','clipboard-list'):'')+
  (project.role==='owner'?sharedAction(sharedPath(project.id,'access'),'Access & invitations','mail'):'')+
  (project.role==='owner'?sharedAction(sharedPath(project.id,'discovery'),'Discovery & cover','image'):'')+
  (project.audience==='Public'?sharedAction(publicStoryHref(project.id),'Guest reader','external-link'):'')+
  (project.member?sharedAction(sharedPath(project.id,'email'),'Email notifications','bell'):'')+'</div>'+
  content);
}
function stagingExplore(data){
 return stagingShell('Explore',resumePublicReading(data.projects.length?data.projects:[publicReadingSample])+
  '<div class="shared-cards">'+(data.projects.length?data.projects.map(project=>'<article class="panel"><h2>'+esc(project.title)+'</h2><p>'+esc(project.summary)+'</p>'+
   sharedAction(publicStoryHref(project.id),'Read story','book-open')+'</article>').join(''):
   '<section class="panel"><h2>The Lighthouse Letters</h2>'+sharedAction(publicStoryHref(publicReadingSample.id),'Read sample story','book-open')+'</section>')+'</div>');
}
async function renderStaging(view,current,section,id,tab,item,revision){
 let project=null;
 if(section==='read'){await openPublicStory(view,current,id,tab,item);return;}
 if(section==='join'){await openEmailInvitation(view,current,id);return;}
 if(!sharedAccount&&section!=='explore'){
  view.innerHTML=stagingShell(sharedProduction?'Join Netyarn':'Netyarn staging',sharedAuthenticationForm()+sharedAction('#shared/explore','Explore stories','compass'));
  gateAccountAuth();return;
 }
 if(sharedProduction&&sharedAccount&&!sharedEmailVerified&&!['profile','explore'].includes(section)){
  view.innerHTML=stagingShell('Confirm your email','<p>Use the code sent at signup or request a new code in Account.</p>'+sharedAction('#shared/profile','Open account','shield-check'));
  return;
 }
 view.innerHTML='<p role="status">Opening Netyarn…</p>';
 try{
  if(section==='admin'){await renderSiteAdmin(view,current,id,tab);return;}
  if(section==='inbox'){await openSharedMessenger(view,current,id,tab);return;}
  let html;
  if(section==='explore')html=stagingExplore(await sharedRequest('discover'));
  else if(section==='profile'){
   const [data,security,email,bridges]=await Promise.all([sharedRequest('profile'),sharedRequest('auth-security'),
    sharedRequest('email-preferences'),sharedRequest('bridge-preferences')]);
   profileSecurity=security;
   html=stagingProfile(data,security,email,bridges);
  }else if(section==='connections')html=sharedConnections(await sharedRequest('connections'));
  else if(section==='report-outcome'){
   const result=await sharedRequest('report-outcome/'+encodeURIComponent(id)+'/'+encodeURIComponent(tab));
   html=sharedShell('Platform report outcome','',
    '<section class="panel"><h2>'+esc(result.decision)+'</h2><p>'+esc(result.reason)+'</p>'+
    '<p class="muted">'+esc(new Date(result.created).toLocaleString())+'</p></section>');
  }else if(section==='community'){
   if(id==='new')html=sharedCommunityCreate();
   else{
    const data=await sharedRequest('community'+(id?'/'+encodeURIComponent(id):''));
    html=id?sharedCommunityPage(data):sharedCommunityLibrary(data);
   }
  }
  else if(section==='new'){
   const {spaces}=await sharedRequest('community');
   html=sharedCreate(spaces.filter(space=>space.member&&!space.archived&&space.kind!=='Forum'),true);
  }
  else if(section==='project'){
   if(tab==='revision-note'){
    const {project:reference}=await sharedRequest('project/'+encodeURIComponent(id));
    if(!reference.suggestions.some(note=>note.id===revision&&note.page===item))throw Error('This suggested edit is unavailable.');
    const {id:draft}=await sharedRequest('project/'+id+'/open-revision',{page:item});
    if(current!==sharedRenderId)return;
    sharedStudioReviewTarget={draft,suggestion:revision};
    location.hash=sharedPath(id,'edit-draft')+'/'+draft;
    return;
   }
   project=(await sharedRequest('project/'+encodeURIComponent(id))).project;
   if(current!==sharedRenderId)return;
   if(tab==='email'){
    const email=await sharedRequest('project/'+encodeURIComponent(id)+'/email-preferences');
    html=sharedShell(project.title,'',sharedAction(sharedPath(id),'Back to story map','chevron-left')+emailPreferencePanel(email,id));
   }else if(tab==='review'&&item&&revision?.startsWith('review-decision~')){
    const page=await sharedRequest('review-outcome/'+id+'/'+encodeURIComponent(item)+'/'+encodeURIComponent(revision.split('~')[1]));
    html=sharedShell('Review outcome',project.title,sharedAction(sharedPath(id),'Back to story map','chevron-left')+
     '<section class="panel"><h2>'+esc(page.title)+'</h2>'+pill(esc(page.decision))+
      '<p class="muted">Revision '+esc(String(page.version))+' · '+esc(new Date(page.created).toLocaleString())+'</p>'+
      (page.note?'<p>'+esc(page.note)+'</p>':'')+
      (page.status==='revision'?sharedAction(sharedPath(id,'revise')+'/'+item,'Revise submission','pencil','button primary'):
       page.status==='published'?sharedAction(sharedPath(id)+'/'+item,'Open published page','book-open'):'')+'</section>');
   }else html=stagingProject(project,tab||'story');
  }
  else{
   const {projects}=await sharedRequest('projects');
   html=stagingShell('Workshop','<div class="actions">'+sharedAction('#shared/new','New project','plus','button primary')+
    sharedAction('#shared/profile','Account','user')+'</div><div class="shared-cards">'+(projects.map(project=>'<article class="panel"><h2>'+esc(project.title)+'</h2><p>'+
     esc(project.audience)+' · '+esc(project.role)+'</p>'+sharedAction(sharedPath(project.id),'Open project','book-open')+'</article>').join('')||'<p>No staging projects yet.</p>')+'</div>');
  }
  if(current!==sharedRenderId)return;
  view.innerHTML=html;
  if(section==='community'&&tab)focusCommunityTarget(tab,item);
  if(section==='connections'&&id)focusHostedTarget('connection-'+id);
  if(section==='project'&&tab==='review'&&item&&!revision?.startsWith('review-decision~'))focusHostedTarget('shared-review-'+item);
  if(project&&(!tab||tab==='story')){
   mountSharedStoryMap();
   if(item){
    const critique=revision?.startsWith('critique~')?revision.slice(9):'';
    const suggestion=revision?.startsWith('suggestion~')?revision.slice(11):'';
    selectSharedMapPage(item,revision==='review'||critique||suggestion?'review':'read');
    if(critique||suggestion)focusHostedTarget(critique?'shared-critique-'+critique:'shared-suggestion-'+suggestion);
   }
  }
  if(project&&['draft','edit-draft','revise'].includes(tab)&&!startSharedStudio(project,tab,item)){
   view.innerHTML=stagingShell(project.title,'<p class="note">This draft is unavailable or your role can’t edit it.</p>'+
    sharedAction(sharedPath(project.id,'drafts'),'Back to my drafts','chevron-left'));
  }
 }catch(error){
  if(current===sharedRenderId)view.innerHTML=stagingShell('Request unavailable','<p class="note" role="alert">'+esc(error.message)+'</p>'+sharedAction('#shared','Back to Workshop','chevron-left'));
 }
}
