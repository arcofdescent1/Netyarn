'use strict';

const sampleProfile={
 avatar:'mina-portrait.png',
 cover:'mina-cover.png',
 tagline:'Speculative fiction with one foot in folklore',
 location:'Pacific Northwest',
 pronouns:'she / her',
 now:'Revising a coastal ghost story and collecting strange local histories.',
 interests:'Coastal folklore, Quiet horror, Literary mysteries',
 availability:'Open to critique swaps',
 featured:'The Other Shore · The Lighthouse Letters',
 about:'I write about places where the ordinary world wears thin: lighthouses, small towns, and rooms everyone swears were empty. I like slow-burn mysteries with a little weather in them. If you’re looking for a second set of eyes on a timeline, I’m happy to trade pages.',
 gallery:[
  {id:'lighthouse-art',src:'cover.png',alt:'An illustration of a lighthouse above a dark, rocky coast',caption:'Visual notes for The Lighthouse Letters'},
  {id:'writing-desk',src:'mina-gallery.png',alt:'An open notebook beside a brass key and a small sprig',caption:'Working notes for a coastal ghost story'}
 ]
};
function profileValue(key){
 const p=state.profile;
 return Object.hasOwn(p,key)?p[key]:sampleProfile[key];
}
function profileInitials(){
 return state.profile.name.trim().split(/\s+/).slice(0,2).map(part=>part[0]).join('').toUpperCase()||'NY';
}
function profileImage(src,alt,cls){
 return src?'<img class="'+cls+'" src="'+esc(src)+'" alt="'+esc(alt)+'" decoding="async">':'';
}
function personalPage(){
 const p=state.profile, avatar=profileValue('avatar'), cover=profileValue('cover');
 const roles=words(p.role), interests=words(profileValue('interests'));
 const gallery=profileValue('gallery')||[];
 const location=profileValue('location'),pronouns=profileValue('pronouns'),tagline=profileValue('tagline');
 const now=profileValue('now'), about=profileValue('about'),featured=profileValue('featured');
 const links='<div class="actions">'+action('profile','Edit profile','button primary')+
  action('profile-photos',iconLabel('pencil','Edit photos'))+'</div>';
 return '<article class="panel personal-hero"><div class="personal-cover">'+profileImage(cover,'','personal-cover-photo')+'</div>'+
  '<div class="personal-identity"><div class="personal-portrait">'+(profileImage(avatar,'Portrait of '+p.name,'personal-avatar-photo')||esc(profileInitials()))+'</div>'+
  '<div class="personal-name"><div class="profile-name-line"><h1>'+esc(p.name)+'</h1></div>'+(tagline?'<p>'+esc(tagline)+'</p>':'')+
  '<div class="personal-meta">'+[pronouns,location,p.visibility||'Public'].filter(Boolean).map(x=>'<span>'+esc(x)+'</span>').join('')+'</div></div>'+links+'</div>'+
  (roles.length?'<div class="personal-roles">'+roles.map(pill).join('')+'</div>':'')+'</article>'+
  '<div class="layout personal-layout"><div class="stack"><section class="panel"><h2>About me</h2>'+
  (p.bio&&p.bio!==about?'<p class="personal-short-bio">'+esc(p.bio)+'</p>':'')+
  (about?'<p class="personal-about">'+esc(about)+'</p>':(!p.bio?'<p class="muted">Add a few words about what you write and read.</p>':''))+
  (now?'<div class="personal-now"><h3>What I’m working on</h3><p>'+esc(now)+'</p></div>':'')+'</section>'+
  '<section class="panel"><div class="panel-head"><h2>Gallery</h2>'+action('profile-gallery-add',iconLabel('plus','Add picture'))+'</div>'+
  (gallery.length?'<div class="personal-gallery">'+gallery.map(photo=>
    '<figure><button class="personal-gallery-open" data-action="profile-gallery-open" data-id="'+esc(photo.id)+'" aria-label="View picture: '+esc(photo.caption||photo.alt)+'">'+profileImage(photo.src,photo.alt,'personal-gallery-photo')+'</button>'+
    (photo.caption?'<figcaption>'+esc(photo.caption)+'</figcaption>':'')+'</figure>').join('')+'</div>':'<p class="muted">Add pictures from your writing desk, your research, or work you want to share.</p>')+
  '</section></div><aside class="stack"><section class="panel"><h2>Writing & reviewing</h2>'+
  (p.skills?'<p><strong>Review specialties</strong><br>'+esc(p.skills)+'</p>':'')+
  (profileValue('availability')?'<p><strong>Availability</strong><br>'+esc(profileValue('availability'))+'</p>':'')+
  (interests.length?'<div class="personal-interests"><strong>Interests</strong><div>'+interests.map(pill).join('')+'</div></div>':'')+'</section>'+
  '<section class="panel"><h2>Featured work</h2>'+(featured?'<p>'+esc(featured)+'</p>':'<p class="muted">Add a project you want to spotlight.</p>')+
  link('home','Your reading shelf')+'</section><section class="panel"><div class="panel-head"><h2>Account</h2>'+action('membership','Local storage')+'</div></section></aside></div>';
}
function editPersonalPage(){
 const p=state.profile;
 modal('Edit personal page',input('Pen name','name',p.name)+textfield('Profile headline','tagline',profileValue('tagline'))+
  '<div class="profile-fields">'+textfield('Pronouns','pronouns',profileValue('pronouns'))+textfield('Location','location',profileValue('location'))+'</div>'+
  textfield('Short bio','bio',p.bio)+area('About me','about',profileValue('about'),false)+area('What I’m working on','now',profileValue('now'),false)+
  input('Roles, separated by commas','role',p.role)+textfield('Review specialties','skills',p.skills)+textfield('Interests, separated by commas','interests',profileValue('interests'))+
  textfield('Availability','availability',profileValue('availability'))+textfield('Featured work','featured',profileValue('featured'))+
  '<div class="profile-fields">'+list('Theme','theme',['Journal','Midnight','Zine'],p.theme)+list('Profile audience','visibility',['Public','Guild','Private'],p.visibility)+'</div>'+
  list('Messaging','messages',['Message requests allowed','Guild members only','Closed'],p.messages),'Save profile',f=>{
   const update=Object.fromEntries(f), name=update.name.trim();
   if(!name)throw Error('Enter a pen name.');
   savePersonalProfile({...p,...update,name});notify('Personal page updated.');
  });
}
function savePersonalProfile(profile){
 try {localStorage.setItem('net-yarn-v1',JSON.stringify({...state,profile}));}
 catch {throw Error('Browser storage is full. Try a smaller image or remove a gallery picture.');}
 state.profile=profile;
}
const fileField=(label,name,required=false)=>'<label>'+label+'<input name="'+name+'" type="file" accept="image/png,image/jpeg,image/webp,image/gif" '+(required?'required':'')+'></label>';
async function optionalPhoto(file){return file?.size?getImage(file):'';}
function profilePhotos(){
 modal('Avatar and cover',fileField('Replace avatar','avatar')+
  '<label class="profile-check"><input type="checkbox" name="remove-avatar"> Use initials instead</label>'+
  fileField('Replace cover photo','cover')+
  '<label class="profile-check"><input type="checkbox" name="remove-cover"> Remove cover photo</label>'+
  '<small>PNG, JPEG, WebP, or GIF. Up to 1.5 MB per image.</small>','Save photos',async f=>{
   const [avatar,cover]=await Promise.all([optionalPhoto(f.get('avatar')),optionalPhoto(f.get('cover'))]);
   const update={...state.profile};
   if(avatar||f.get('remove-avatar'))update.avatar=avatar;
   if(cover||f.get('remove-cover'))update.cover=cover;
   savePersonalProfile(update);notify('Profile photos updated.');
  });
}
function addProfilePicture(){
 modal('Add a gallery picture',fileField('Picture','picture',true)+input('Image description','alt')+
  textfield('Caption','caption')+'<small>PNG, JPEG, WebP, or GIF. Up to 1.5 MB.</small>','Add picture',async f=>{
   const src=await optionalPhoto(f.get('picture')),alt=f.get('alt').trim();
   if(!src||!alt)throw Error('Choose a picture and add a description.');
   const gallery=[...(profileValue('gallery')||[]),{id:'photo-'+Date.now(),src,alt,caption:f.get('caption').trim()}];
   savePersonalProfile({...state.profile,gallery});notify('Picture added to your gallery.');
  });
}
function viewProfilePicture(id){
 const photo=(profileValue('gallery')||[]).find(x=>x.id===id);
 if(!photo)return;
 modal('Gallery picture',profileImage(photo.src,photo.alt,'profile-image-view')+
  textfield('Caption','caption',photo.caption)+input('Image description','alt',photo.alt)+
  action('profile-gallery-remove','Remove from gallery','button',esc(photo.id)),'Save picture details',f=>{
   const alt=f.get('alt').trim();
   if(!alt)throw Error('Add a description for the picture.');
   const gallery=profileValue('gallery').map(x=>x.id===id?{...x,alt,caption:f.get('caption').trim()}:x);
   savePersonalProfile({...state.profile,gallery});notify('Picture details updated.');
  });
}
function removeProfilePicture(id){
 dialog.close();
 modal('Remove gallery picture?','<p>This removes the picture from your profile gallery.</p>','Remove picture',()=>{
  savePersonalProfile({...state.profile,gallery:profileValue('gallery').filter(x=>x.id!==id)});notify('Picture removed from your gallery.');
 });
}
Object.assign(handlers,{profile:editPersonalPage,'profile-photos':profilePhotos,'profile-gallery-add':addProfilePicture,'profile-gallery-open':viewProfilePicture,'profile-gallery-remove':removeProfilePicture});
views.profile=personalPage;
const beforeProfileRender=render;
render=function(){
 beforeProfileRender();
 const header=$('.top .avatar');
 if(header)header.innerHTML=profileImage(profileValue('avatar'),'','header-avatar-photo')||esc(profileInitials());
};
render();
