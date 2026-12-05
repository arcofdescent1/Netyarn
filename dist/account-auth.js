'use strict';

let authModalState={};
let gatedAuthRoute='';
const authDialog=()=>document.getElementById('account-auth');
const authModes={
 login:['Sign in','Welcome back to Netyarn.'],
 register:['Create your account','Choose how other writers and readers will see you.'],
 forgot:['Reset your password','Enter your account handle. We’ll email a code to your verified recovery address.'],
 reset:['Set a new password','If this account has a verified recovery email, a code is on its way.'],
 'login-code':['Verify it’s you',''],
 'email-start':['Recovery email','Verify a private email address so you can reset your password.'],
 'email-code':['Verify your email',''],
 'factor-start':['Two-factor verification','Choose how you’d like to verify future sign-ins.'],
 'factor-code':['Set up verification',''],
 'disable-start':['Turn off two-factor verification','Confirm your password and current verification method.'],
 'disable-code':['Confirm it’s you',''],
 'recovery-codes':['Save your recovery codes','Each code works once if you lose access to your verification method. Keep these somewhere private.']
};
const authSwitch=(mode,label)=>'<button type="button" class="auth-switch" data-shared-auth="'+mode+'">'+esc(label)+'</button>';
const authLocal=()=>['localhost','127.0.0.1','[::1]'].includes(location.hostname)?
 '<p class="auth-hint">Local preview delivers codes to the developer outbox.</p>':'';
function authPassword(label='Password',fresh=false){
 const group=(name,attrs)=>'<label>'+name+'<span class="auth-password"><input type="password" required maxlength="200" '+attrs+'>'+
  '<button type="button" class="icon-button" data-auth-password data-password-label="'+name.toLowerCase()+
  '" aria-label="Show '+name.toLowerCase()+'">'+lucideIcon('eye')+'</button></span></label>';
 const password=group(label,'name="password" autocomplete="'+(fresh?'new-password':'current-password')+'"'+
  (fresh?' minlength="12" aria-describedby="auth-password-length"':''));
 if(!fresh)return password;
 return password+'<p id="auth-password-length" class="auth-hint auth-password-check" aria-live="polite">Use 12 to 200 characters.</p>'+
  group('Confirm password','autocomplete="new-password" data-password-confirmation aria-describedby="auth-password-match"')+
  '<p id="auth-password-match" class="auth-hint auth-password-check" aria-live="polite">Retype your password.</p>';
}
function updatePasswordConfirmation(form){
 const confirmation=form.querySelector('[data-password-confirmation]');
 if(!confirmation)return true;
 const password=form.elements.password,value=password.value,repeat=confirmation.value;
 const lengthOk=value.length>=12&&value.length<=200,matchOk=Boolean(repeat&&repeat===value);
 password.setCustomValidity(value&&!lengthOk?'Use 12 to 200 characters.':'');
 confirmation.setCustomValidity(repeat&&!matchOk?'Passwords do not match.':'');
 for(const [id,valid,label] of [
  ['auth-password-length',lengthOk,!value?'Use 12 to 200 characters.':lengthOk?'Password length meets the requirement.':'Use 12 to 200 characters.'],
  ['auth-password-match',matchOk,!repeat?'Retype your password.':matchOk?'Passwords match.':'Passwords do not match.']
 ]){
  const status=form.querySelector('#'+id);
  if(status.textContent!==label)status.innerHTML=valid?iconLabel('check',label):label;
  status.classList.toggle('met',valid);
 }
 return lengthOk&&matchOk;
}
function authHandle(){
 return '<label>Handle<input name="handle" required minlength="3" maxlength="30" autocapitalize="none" autocomplete="username" value="'+esc(authModalState.handle||'')+'"></label>';
}
function authCode(recovery=false){
 return '<label>'+(recovery?'Verification or recovery code':'Six-digit code')+'<input name="code" required maxlength="'+(recovery?'24':'6')+'" '+(recovery?'':'inputmode="numeric" pattern="[0-9]{6}" ')+' autocomplete="one-time-code" autocapitalize="none" spellcheck="false"></label>';
}
function authForm(operation,fields,button,icon='arrow-right'){
 return '<form data-shared-form="'+operation+'">'+fields+sharedButton(button,icon)+'<p class="auth-error" role="alert"></p></form>';
}
function authModalBody(mode,state){
 const recoveryHint='<p class="auth-hint">You can also use a saved recovery code.</p>';
 const methodHint=state.method==='sms'?(state.deliveryFailed?'<p>A text code couldn’t be delivered. Use a saved recovery code or try signing in again.</p>':
  '<p>Enter the code sent to your mobile number.</p>'+authLocal()):'<p>Enter the current code from your authenticator app.</p>';
 switch(mode){
  case 'login': return authForm('login',authHandle()+authPassword()+authSwitch('forgot','Forgot password?'),'Sign in')+
   '<footer>New to Netyarn? '+authSwitch('register','Create an account')+'</footer>';
  case 'register': return authForm('register',
   '<div class="auth-row"><label>Pen name<input name="name" required maxlength="80" autocomplete="nickname"></label>'+authHandle()+'</div>'+
   '<label>Real name <small>Private</small><input name="realName" required maxlength="160" autocomplete="name"></label>'+
   '<label>Recovery email <small>Private'+(sharedProduction?'':' · optional')+'</small><input name="email" type="email" maxlength="254" autocomplete="email"'+(sharedProduction?' required':'')+'></label>'+
   (sharedStaging&&!sharedProduction?(sharedArgs()[0]==='join'?'<p class="auth-hint">Use the email address that received the invitation.</p>':
    '<label>Staging sign-up code<input name="stagingCode" type="password" required maxlength="128" autocomplete="off"></label>'):'')+
   authPassword('Password',true)+'<p class="auth-hint">Confirm your email to enable password recovery.</p>'+
   sharedAppearsAs('Your pen name · @handle')+
   (sharedStaging?'<label class="auth-policy-check"><input type="checkbox" name="termsVersion" value="2026-12-04" required>'+
    '<span>I am 18 or older and agree to the <a href="#info/terms" data-auth-policy>Terms of use</a>.</span></label>':'')+
   '<p class="auth-hint">Read the <a href="#info/privacy" data-auth-policy>Privacy notice</a>.</p>',
   'Create account')+'<footer>Already registered? '+authSwitch('login','Sign in')+'</footer>';
  case 'forgot': return authForm('auth-forgot',authHandle(),'Send reset code','mail')+'<footer>'+authSwitch('login','Back to sign in')+'</footer>';
  case 'reset': return authForm('auth-reset',authHandle()+authCode()+authPassword('New password',true)+authLocal(),'Reset password')+
   '<footer>'+authSwitch('forgot','Request another code')+'</footer>';
  case 'login-code': return methodHint+authForm('auth-login-code',authCode(true)+recoveryHint,'Verify and sign in','shield-check')+
   '<footer>'+authSwitch('login','Back to sign in')+'</footer>';
  case 'email-start': return authForm('auth-email-start','<label>Recovery email<input name="email" type="email" required maxlength="254" autocomplete="email" value="'+
   esc(state.security?.email||'')+'"></label>'+authPassword('Current password'),'Send verification code','mail');
  case 'email-code': return '<p>Enter the code sent to '+esc(state.destination)+'.</p>'+authLocal()+
   authForm('auth-email-confirm',authCode(),'Verify email','shield-check');
  case 'factor-start': return authForm('auth-factor-start',
   '<fieldset class="auth-options"><legend>Verification method</legend><label><input type="radio" name="method" value="totp" checked>'+lucideIcon('smartphone')+'<span><strong>Authenticator app</strong><small>Scan a QR code with your preferred app.</small></span></label>'+
   (sharedStaging?'':'<label><input type="radio" name="method" value="sms">'+lucideIcon('message-square')+'<span><strong>Text message</strong><small>Get a code by SMS when you sign in.</small></span></label>')+'</fieldset>'+
   '<label data-auth-phone hidden>Mobile number<input name="phone" type="tel" autocomplete="tel" placeholder="+12025550123" disabled></label>'+
   authPassword('Current password'),'Continue');
  case 'factor-code': {
   const qr=state.method==='totp'?qrcode(0,'M'):null;
   if(qr){qr.addData(state.uri);qr.make();}
   return (qr?'<p>Scan this QR code in your authenticator app, then enter the code it shows.</p><div class="auth-qr">'+
    qr.createSvgTag({cellSize:4,margin:16,title:'Netyarn authenticator setup QR code'})+'</div>'+
    '<details><summary>Enter a setup key manually</summary><code class="auth-key">'+esc(state.key)+'</code></details>':methodHint)+
    authForm('auth-factor-confirm',authCode(),'Enable verification','shield-check');
  }
  case 'disable-start': return authForm('auth-disable-start',authPassword('Current password'),'Continue');
  case 'disable-code': return methodHint+authForm('auth-disable-confirm',authCode(true)+recoveryHint,'Turn off verification','shield');
  case 'recovery-codes': return '<ul class="auth-recovery-codes">'+state.codes.map(code=>'<li><code>'+esc(code)+'</code></li>').join('')+'</ul>'+
   '<button class="button" type="button" data-auth-copy>'+iconLabel('copy','Copy codes')+'</button> <button class="button primary" type="button" data-auth-close>Done</button><p role="status" data-auth-status></p>';
  default: return '';
 }
}
function showAccountAuth(mode,details={},trigger=null){
 if(!authModes[mode])return;
 const dialog=authDialog(),[title,caption]=authModes[mode];
 const previousHandle=dialog.querySelector('[name="handle"]')?.value||authModalState.handle||'';
 authModalState={mode,route:location.hash,trigger:trigger||authModalState.trigger,handle:previousHandle,...details};
 dialog.innerHTML='<div class="auth-modal-inner"><header class="auth-modal-header"><span class="auth-mark">'+lucideIcon(mode==='login'||mode==='register'?'user':'shield-check')+'</span>'+
  '<button type="button" class="icon-button" data-auth-close aria-label="Close">'+lucideIcon('x')+'</button></header>'+
  '<h2 id="account-auth-title">'+title+'</h2>'+(caption?'<p class="auth-caption">'+caption+'</p>':'')+
  (details.notice?'<p class="auth-notice" role="status">'+esc(details.notice)+'</p>':'')+
  authModalBody(mode,authModalState)+'</div>';
 if(!dialog.open)dialog.showModal();
 (dialog.querySelector('input:not([disabled]),[data-auth-copy]')||dialog.querySelector('[data-auth-close]'))?.focus();
}
function gateAccountAuth(){
 if(sharedServiceMissing||gatedAuthRoute===location.hash)return;
 gatedAuthRoute=location.hash;
 if(!authDialog().open)showAccountAuth('login');
}
function finishAccountAuth(account){
 const route=authModalState.route;
 sharedAccount=account;
 sharedError='';
 authDialog().close();
 if(sharedArgs()[0]&&route===location.hash)render();
 else if(isSharedLocation())go('shared');
 else render();
}
async function submitAccountSecurity(operation,values){
 const state=authModalState;
 const result=await sharedRequest(operation,{...values,challenge:state.challenge,method:values.method||state.method});
 if(authModalState!==state||state.route!==location.hash)return;
 switch(operation){
  case 'auth-forgot': showAccountAuth('reset',{handle:values.handle});break;
  case 'auth-reset': showAccountAuth('login',{handle:values.handle,notice:'Password updated. Sign in with your new password.'});break;
  case 'auth-login-code':
   if(sharedProduction)sharedEmailVerified=Boolean(result.emailVerified);
   if(sharedStaging)sharedSiteAdmin=Boolean(result.siteAdmin);
   finishAccountAuth(result.account);break;
  case 'auth-email-start': showAccountAuth('email-code',{challenge:result.id,destination:result.destination});break;
  case 'auth-factor-start': showAccountAuth('factor-code',{...result,challenge:result.id});break;
  case 'auth-disable-start': showAccountAuth('disable-code',{...result,challenge:result.id});break;
  case 'auth-factor-confirm': render();showAccountAuth('recovery-codes',{codes:result.codes});break;
  case 'auth-disable-confirm':
  case 'auth-email-confirm':
   if(operation==='auth-email-confirm'){
    if(sharedProduction)sharedEmailVerified=true;
    if(sharedStaging)sharedSiteAdmin=Boolean(result.siteAdmin);
   }
   authDialog().close();render();notify(operation==='auth-email-confirm'?'Recovery email verified.':'Two-factor verification turned off.');break;
 }
}
function accountSecurityPanel(security){
 const method=security.method==='totp'?'Authenticator app':security.method==='sms'?'Text message · '+security.phone:'Off';
 return '<section class="panel account-security-panel"><h2>'+iconLabel('shield-check','Sign-in & security')+'</h2>'+
  '<div class="account-security-row"><div><strong>Recovery email</strong><p>'+esc(security.email?(security.email+(security.verified?' · Verified':' · Unverified')):'Add an email to reset your password.')+'</p></div>'+
  authSwitch('email-start',security.verified?'Change email':security.email?'Verify email':'Add email')+'</div>'+
  '<div class="account-security-row"><div><strong>Two-factor verification</strong><p>'+esc(method)+'</p></div>'+
  authSwitch(security.method?'disable-start':'factor-start',security.method?'Turn off':'Set up')+'</div></section>';
}
let profileSecurity={};
document.addEventListener('click',async event=>{
 const button=event.target.closest('[data-shared-auth], [data-auth-close], [data-auth-password], [data-auth-copy], #shared-entry');
 if(!button)return;
 if(button.id==='shared-entry'){
  if(sharedAccount||sharedServiceMissing)return;
  event.preventDefault();
  showAccountAuth('login',{},button);
 }else if(button.hasAttribute('data-shared-auth')){
  const mode=button.dataset.sharedAuth;
  showAccountAuth(mode,mode==='email-start'&&sharedArgs()[0]==='profile'?{security:profileSecurity}:{},button.closest('dialog')?null:button);
 }else if(button.hasAttribute('data-auth-close'))authDialog().close();
 else if(button.hasAttribute('data-auth-password')){
  event.preventDefault();
  const input=button.previousElementSibling,visible=input.type==='password';
  input.type=visible?'text':'password';
  button.setAttribute('aria-label',(visible?'Hide ':'Show ')+button.dataset.passwordLabel);
  button.innerHTML=lucideIcon(visible?'eye-off':'eye');
 }else{
  const status=authDialog().querySelector('[data-auth-status]');
  try{await navigator.clipboard.writeText(authModalState.codes.join('\n'));status.textContent='Recovery codes copied.';}
  catch{status.textContent='Select the codes above and copy them manually.';}
 }
});
document.addEventListener('input',event=>{
 const field=event.target;
 if(field.matches('#account-auth [name=password], #account-auth [data-password-confirmation]'))updatePasswordConfirmation(field.form);
});
document.addEventListener('change',event=>{
 if(!event.target.matches('#account-auth input[name="method"]'))return;
 const phone=authDialog().querySelector('[data-auth-phone]');
 phone.hidden=event.target.value!=='sms';
 phone.querySelector('input').disabled=phone.hidden;
 phone.querySelector('input').required=!phone.hidden;
});
authDialog().addEventListener('close',()=>{
 if(authDialog().open)return;
 const trigger=authModalState.trigger;
 authModalState={};
 authDialog().replaceChildren();
 if(trigger?.isConnected)trigger.focus();
});
window.addEventListener('hashchange',()=>{
 if(authDialog().open&&authModalState.route!==location.hash)authDialog().close();
 if(gatedAuthRoute!==location.hash)gatedAuthRoute='';
});
