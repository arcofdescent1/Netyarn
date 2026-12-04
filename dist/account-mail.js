'use strict';

const mailLabels={
 feedback:'Feedback on my pages or projects',
 replies:'Replies to my critiques',
 published:'New published pages in my projects or stories I follow',
 review:'Pages waiting for my review',
 invites:'Project invitations sent to my account'
};
function emailPreferencePanel(preferences,project=''){
 if(!preferences)return '';
 const fields=Object.entries(mailLabels).filter(([event])=>!project||event!=='invites').map(([event,label])=>{
  const enabled=preferences.events[event];
  return project?'<label>'+esc(label)+'<select name="'+event+'">'+
   [['inherit','Use account default'],['true','Send email'],['false','No email']].map(([value,text])=>
    '<option value="'+value+'"'+(value===(enabled===undefined?'inherit':String(enabled))?' selected':'')+'>'+text+'</option>').join('')+'</select></label>':
   '<label class="email-notification-option"><input type="checkbox" name="'+event+'"'+(enabled?' checked':'')+'><span>'+esc(label)+'</span></label>';
 }).join('');
 return '<section class="panel email-preferences"><h2>'+iconLabel('mail','Email notifications')+'</h2>'+
  '<p class="muted">'+(project?'Override your account defaults for this project.':'Choose when Netyarn emails you. You can override these choices per project.')+'</p>'+
  (!preferences.verified?'<p class="note">Verify your recovery email before notifications can be delivered. '+
   (project?sharedAction('#shared/profile','Open account settings','arrow-right'):authSwitch('email-start','Verify email'))+'</p>':'')+
  '<form data-shared-form="email-preferences"'+(project?' data-project="'+project+'"':'')+'>'+
  (!project?'<label class="email-notification-option"><input type="checkbox" name="paused"'+(preferences.events.paused?' checked':'')+'><span>Pause all activity emails</span></label>':'')+
  fields+sharedButton('Save email preferences','check')+'</form></section>';
}
function emailInviteForm({project='',page='',role=false}={}){
 return '<form data-shared-form="'+(role?'project-email-invite':'email-invite')+'"'+(project?' data-project="'+project+'"':'')+
  (page?' data-page="'+page+'"':'')+'><label>Email address<input type="email" name="email" required maxlength="254" autocomplete="off"></label>'+
  (role?list('Invite as','role',['reader','reviewer','contributor','steward']):'')+sharedButton('Send email invitation','send')+'</form>';
}
function emailProjectInvitationPanel(project){
 if(!['Public','Invite only'].includes(project.audience))return '';
 return '<section class="panel"><h2>'+iconLabel('mail','Invite by email')+'</h2>'+
  '<p class="muted">Invite someone who doesn’t have a Netyarn account. They’ll verify the address you enter before accepting. Links expire in seven days.</p>'+
  emailInviteForm({project:project.id,role:true})+project.emailInvitations.map(invite=>
   '<form class="account-security-row" data-shared-form="withdraw-email-invite" data-project="'+project.id+'" data-invitation="'+invite.id+'">'+
   '<span>'+esc(invite.email)+' · '+esc(invite.role)+'</span>'+sharedButton('Withdraw','x','button')+'</form>').join('')+'</section>';
}
async function openEmailInvitation(view,current,token){
 view.innerHTML='<p role="status">Opening invitation…</p>';
 try{
  const invite=await sharedRequest('email-join/'+encodeURIComponent(token||''));
  if(current!==sharedRenderId)return;
  const verified=invite.emailMatches;
  const control=invite.accepted?'<form data-shared-form="accept-email-invitation" data-token="'+token+'">'+sharedButton('Open project','book-open')+'</form>':
   !sharedAccount?sharedAuthenticationForm():verified?
   '<form data-shared-form="accept-email-invitation" data-token="'+token+'">'+sharedButton('Accept invitation','check')+'</form>':
   '<p>Verify the address that received this invitation ('+esc(invite.emailHint)+'). This address will also become your recovery email.</p>'+authSwitch('email-start','Verify email');
  view.innerHTML=sharedShell('Project invitation','', '<section class="panel"><h2>'+esc(invite.title||'You’re invited to a Netyarn project')+'</h2>'+
   '<p>'+esc(invite.sender)+' invited you as a '+esc(invite.role)+'.</p>'+control+'</section>');
 }catch(error){
  if(current===sharedRenderId)view.innerHTML=sharedShell('Invitation unavailable','', '<p class="note" role="alert">'+esc(error.message)+'</p>'+
   sharedAction('#shared/explore','Explore public stories','compass'));
 }
}
async function submitAccountMail(form,operation,values){
 const {project,page,invitation,token}=form.dataset;
 if(operation==='email-preferences'){
  const preferences=Object.fromEntries(Object.keys(mailLabels).filter(event=>!project||event!=='invites').map(event=>
   [event,project?(values[event]==='inherit'?'inherit':values[event]==='true'):form.elements[event].checked]));
  if(!project)preferences.paused=form.elements.paused.checked;
  await sharedRequest(project?'project/'+project+'/email-preferences':'email-preferences',preferences);
  notify('Email preferences saved.');
  return;
 }
 if(operation==='accept-email-invitation'){
  const result=await sharedRequest('email-join/'+token,{});
  location.hash=sharedPath(result.project);
  return;
 }
 if(operation==='withdraw-email-invite'){
  await sharedRequest('project/'+project+'/withdraw-email-invite',{id:invitation});
  render();notify('Invitation withdrawn.');return;
 }
 await sharedRequest(operation==='project-email-invite'?'project/'+project+'/email-invite':'email-invite',{...values,project,page});
 if(operation==='project-email-invite')render();
 else{form.reset();form.closest('details')?.removeAttribute('open');}
 notify('Email invitation sent.');
}
