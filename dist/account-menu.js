'use strict';

const accountMenu=$('#account-menu');
const accountAvatar=$('#account-avatar');
function accountMenuLink(route,icon,label){
 return '<a class="account-menu-item" href="#'+route+'">'+iconLabel(icon,label)+'</a>';
}
function accountMenuAction(key,icon,label){
 return '<button type="button" class="account-menu-item" data-action="'+key+'">'+iconLabel(icon,label)+'</button>';
}
function drawAccountMenu(){
 const profile=state.profile;
 accountMenu.innerHTML='<div class="account-menu-identity"><span class="account-menu-portrait">'+
  (profileImage(profileValue('avatar'),'','header-avatar-photo')||esc(profileInitials()))+
  '</span><div><strong>'+esc(profile.name)+'</strong>'+
  (profile.role?'<small>'+esc(profile.role)+'</small>':'')+'</div></div>'+
  '<div class="account-menu-section">'+accountMenuLink('profile','user','Your profile')+
  accountMenuAction('profile','pencil','Edit personal page')+'</div>'+
  '<div class="account-menu-section">'+accountMenuLink('workshop','git-fork','My projects')+
  accountMenuLink('guilds','users','My guilds &amp; groups')+
  accountMenuAction('account-saved-projects','bookmark','Saved projects')+'</div>'+
  '<div class="account-menu-section">'+accountMenuAction('account-preferences','sliders-horizontal','Preferences')+
  accountMenuAction('membership','book-copy','Local storage')+
  accountMenuLink('shared','user','Sign in to Shared Workshop')+'</div>';
}
accountMenu.addEventListener('beforetoggle',event=>{
 if(event.newState!=='open')return;
 drawAccountMenu();
 const bounds=accountAvatar.getBoundingClientRect();
 accountMenu.style.setProperty('--account-menu-top',Math.ceil(bounds.bottom+8)+'px');
 accountMenu.style.setProperty('--account-menu-right',Math.max(12,Math.round(innerWidth-bounds.right))+'px');
});
accountMenu.addEventListener('click',event=>{
 if(event.target.closest('.account-menu-item'))accountMenu.hidePopover();
});
window.addEventListener('hashchange',()=>{if(accountMenu.matches(':popover-open'))accountMenu.hidePopover();});
Object.assign(handlers,{
 'account-saved-projects':()=>{
  homeFeed='saved';
  go('home');
  requestAnimationFrame(()=>$('.home-feed-filters [aria-pressed="true"]')?.focus({preventScroll:true}));
 },
 'account-preferences':()=>{
  const profile=state.profile;
  modal('Preferences',list('Theme','theme',['Journal','Midnight','Zine'],profile.theme)+
   list('Profile audience','visibility',['Public','Guild','Private'],profile.visibility||'Public'),
   'Save preferences',form=>{
    savePersonalProfile({...profile,theme:form.get('theme'),visibility:form.get('visibility')});
    notify('Preferences saved.');
   });
 }
});
