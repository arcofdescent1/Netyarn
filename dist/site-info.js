'use strict';

const netyarnOperator='Seppi Holdings, 1673 East 1860 North, Lehi, UT 84043, United States';
const policyDate='Effective December 4, 2026';
const siteInfoPages={
 about:{title:'About Netyarn',intro:'A workshop for collaborative writing and branching stories.',sections:[
  ['Start with a story','Browse public stories in Explore. In Workshop, writers can start a private draft, invite collaborators, and review continuations before publishing them on a branch.'],
  ['Write under a pen name','Your pen name and handle identify your published work and contributions. Use project access settings to choose who can read and collaborate.']
 ]},
 help:{title:'Help & contact',intro:'Get help with an account, report a concern, or send feedback.',sections:[
  ['Account and project help','Use the sign-in screen for password recovery. In a shared project, check Access & invitations to see who can open it. For a draft that will not save, keep Studio open and use its recovery download if offered.'],
  ['Send a request','Choose a topic below and include only the details needed to understand the issue. For a report, include a direct link to the relevant page if you have one.']
 ]},
 guidelines:{title:'Community guidelines',intro:'Make room for honest critique and different voices.',sections:[
  ['Critique the work','Be specific and constructive. Respect project boundaries and the author’s right to decline feedback, revisions, or collaboration.'],
  ['Keep people safe','Harassment, threats, impersonation, and sharing someone’s private information without permission are prohibited. Keep mature material appropriately labeled. Do not post sexual content involving minors.'],
  ['Reports and appeals','Use Report where it appears, or send a Safety & moderation request with the relevant link. To ask for a review of a decision, include the decision and any context that helps explain your appeal.']
 ],topic:'safety'},
 accessibility:{title:'Accessibility',intro:'Tell us where the site makes reading or writing harder.',sections:[
  ['Navigate with a keyboard','Use Tab to move between controls and the Skip to content link to reach the main page. On a project, use the branch list when you prefer a list to the visual story map.'],
  ['Make illustrations readable','Add a useful text description when uploading an illustration. For accessibility feedback, include the page, the task you were trying to complete, and your browser or assistive technology if you are comfortable sharing it.']
 ],topic:'accessibility'},
 terms:{title:'Terms of use',intro:policyDate,sections:[
  ['Who operates Netyarn','Netyarn is operated by '+netyarnOperator+'. These terms cover using netyarn.com and its hosted Workshop. Contact us through Help & contact or at the mailing address above.'],
  ['Eligibility and your account','You must be 18 or older to create a member account. Public stories can be read without an account. Use accurate registration information, keep your sign-in details secure, and respect each project’s access rules. Your published identity can be a pen name.'],
  ['Your work and permission to host it','You keep the rights you hold in your work. By uploading it, you grant Seppi Holdings a nonexclusive, royalty-free permission to store, copy, format, and display it as needed to operate Netyarn and serve the audience you choose. This permission lasts while your work is hosted and as needed for orderly removal and backup retention. Public pages may be indexed, linked, or copied by others.'],
  ['Collaboration and publication','Share material you have permission to use. A critique, continuation, or guild membership does not automatically grant rights to publish someone else’s work, change their credit, or make a claim to payment or royalties. Agree on credits, permissions, and any compensation before publishing a shared edition or distributing it elsewhere.'],
  ['Conduct, moderation, and appeals','Follow the Community guidelines. We may restrict access or remove material when necessary to enforce these terms, respond to a rights or safety concern, or comply with law. To report a problem or appeal a decision, use Help & contact and include the relevant link or reference.'],
  ['NetyarnAI and availability','AI tools are optional, and their output can contain errors. Review any suggestions you use and follow the project’s disclosure rules. Features may change or be unavailable. Keep copies of important work. You can stop using the service or request account closure through Help & contact.'],
  ['Changes to these terms','We update the effective date when we revise these terms. We’ll provide notice of material changes and request fresh acceptance when needed. These terms do not limit rights you have under applicable law.']
 ],topic:'account'},
 privacy:{title:'Privacy notice',intro:policyDate,sections:[
  ['Who is responsible for your information','Seppi Holdings operates Netyarn. You can send a Privacy request through Help & contact, or write to '+netyarnOperator+'.'],
  ['What we collect','We collect a real name, pen name, handle, email address, password verification data, and terms acceptance when you register. We also receive content and files you add to projects, project and collaboration activity, invite addresses, support messages, and technical information such as IP address and session or abuse-prevention data.'],
  ['How we use information','We use it to operate accounts, save and show work, enforce project access, deliver account and invitation emails, respond to support and rights requests, and keep the service secure. Private drafts are available to their author in the normal Workshop interface. Published work is shared according to its audience. Your real name and email are kept out of public profiles and bylines.'],
  ['Browser storage','A first-party cookie keeps you signed in. Browser storage can remember reading and story map positions or preview work. See Cookies & browser storage for controls and what clearing that data does.'],
  ['Providers and disclosure','Cloudflare hosts the site, database, and hosted AI. Resend handles verification, password reset, invitation, and support notification email. These providers may process data outside your location. We may disclose information as required by law or to protect the service and its users. We do not sell personal information or use it for targeted advertising.'],
  ['Optional AI tools','When you choose a hosted AI check, the relevant draft text and selected project or published branch context are sent to the hosted model. Your writing stays editable and you decide whether to apply a suggestion. Continuity checkpoint records may contain quoted passages and findings.'],
  ['How long we keep records','Hosted continuity checkpoints expire after 30 days of inactivity. We keep account and project records while needed to provide the service and handle requests concerning them. We retain support, security, and rights records as needed to resolve the issue, protect the service, or meet legal obligations. Older copies may remain in backups until those backups expire.'],
  ['Your choices and requests','You can update your pen name and choose the audience for your projects. Send a Privacy request for access, correction, deletion, or any other right available where you live. We may ask you to verify your identity before releasing or changing account information. If we deny a request, you may ask for a review through the same form.'],
  ['Age and changes','Member accounts are for people 18 or older. If you believe a minor has registered, contact us so we can investigate. We post changes here and update the date above.']
 ],topic:'privacy'},
 cookies:{title:'Cookies & browser storage',intro:'What Netyarn saves in your browser.',sections:[
  ['Sign-in cookie','The hosted site uses a first-party session cookie for sign-in. Signing out ends the current session.'],
  ['Reading and preferences','Browser storage can remember your reading position, story map position, and preferences. The browser-based preview also stores sample work and edits on your device. Clearing site data can remove that progress and browser-only work.'],
  ['Manage browser data','You can clear or block site storage in your browser settings. Blocking sign-in cookies can prevent account features from working.']
 ]},
 copyright:{title:'Copyright & contributor rights',intro:'Respect authorship, credits, and permission to publish.',sections:[
  ['Contributions and editions','Before exporting or publishing a shared edition, agree on which contributions are included, how writers are credited, and where the edition may be distributed. A pen name or collective byline does not change who owns a contribution.'],
  ['Fan work and illustrations','A genre label or attribution does not grant permission to use someone else’s work. Check the rights for artwork, excerpts, source material, and translations before sharing them.'],
  ['Report a copyright concern','Include the URL of the material, a description of the original work, and how you are connected to it. Use the Copyright request topic to reach Netyarn about the concern.']
 ],topic:'copyright'},
 ai:{title:'NetyarnAI & disclosure',intro:'AI support is optional. You decide which suggestions to use.',sections:[
  ['What gets sent','Hosted tools receive the draft passage or other writing context needed for the check you choose. Hosted branch continuity checks compare draft text with published pages on that path.'],
  ['Review the output','Suggestions can miss errors or misunderstand your story. Check each finding against the quoted passages before accepting it. Running a check leaves the draft unchanged until you apply a suggestion.'],
  ['Declare meaningful AI use','Use the submission disclosure when AI helped edit or generate submitted writing or artwork. Check the project’s rules before submitting.']
 ]},
 status:{title:'Service status',intro:'Check the connection to this Netyarn environment.',sections:[]}
};
const supportTopics={account:'Account or project help',privacy:'Privacy request',safety:'Safety & moderation',copyright:'Copyright concern',accessibility:'Accessibility feedback',feedback:'Product feedback'};
const siteInfoGroups=[
 ['Netyarn',[['about','book-open'],['explore','compass'],['workshop','git-fork']]],
 ['Help & safety',[['help','message-square'],['guidelines','shield-check'],['accessibility','person-standing'],['status','activity']]],
 ['Policies',[['terms','clipboard-list'],['privacy','lock-keyhole'],['cookies','sliders-horizontal'],['copyright','file-check'],['ai','sparkles']]]
];
function siteInfoRoute(){
 const match=/^#info\/([a-z-]+)(?:\/([a-z-]+))?$/.exec(location.hash);
 return match?{id:match[1],topic:match[2]}:null;
}
function siteInfoLink(id,icon,current){
 const label=siteInfoPages[id]?.title||({explore:'Explore stories',workshop:'Workshop'})[id];
 const href=siteInfoPages[id]?'#info/'+id:id==='explore'?'#shared/explore':sharedStaging||sharedAccount?'#shared':'#workshop';
 return '<a href="'+href+'"'+(current===id?' aria-current="page"':'')+'>'+iconLabel(icon,esc(label))+'</a>';
}
function renderSiteFooter(){
 const footer=$('#site-footer'),current=siteInfoRoute()?.id||'';
 const context=[current,Boolean(sharedStaging||sharedAccount)].join(':');
 if(footer.dataset.context===context)return;
 footer.dataset.context=context;
 footer.innerHTML='<div class="site-footer-inner"><div class="site-footer-brand"><a class="brand" href="'+
  (sharedStaging?(sharedAccount?'#shared':'#shared/explore'):'#home')+'"><img class="brand-mark" src="netyarn-mark.svg" alt="" width="24" height="24">Netyarn</a></div>'+
  siteInfoGroups.map(([name,links],index)=>'<nav aria-labelledby="footer-group-'+index+'"><h2 id="footer-group-'+index+'">'+esc(name)+'</h2><ul>'+
   links.map(([id,icon])=>'<li>'+siteInfoLink(id,icon,current)+'</li>').join('')+'</ul></nav>').join('')+
  '<div class="site-footer-base"><small>© '+new Date().getFullYear()+' Netyarn</small><button type="button" data-action="site-top">'+iconLabel('chevron-up','Back to top')+'</button></div></div>';
}
function siteSupportForm(topic){
 if(!sharedStaging)return '<a class="button" href="https://netyarn.com/#info/help/'+esc(Object.hasOwn(supportTopics,topic)?topic:'account')+'">'+iconLabel('message-square','Open hosted support')+'</a>';
 return '<form id="site-support-form"><label>Topic<select name="topic">'+Object.entries(supportTopics).map(([id,label])=>
  '<option value="'+id+'"'+(id===topic?' selected':'')+'>'+esc(label)+'</option>').join('')+'</select></label>'+
  '<label>Reply email<input type="email" name="email" autocomplete="email" maxlength="254" required></label>'+
  '<label>Page link (optional)<input type="url" name="url" maxlength="1000"></label>'+
  '<label>What can we help with?<textarea name="message" minlength="10" maxlength="4000" required></textarea></label>'+
  '<button class="button primary" type="submit">'+iconLabel('send','Send request')+'</button><p role="status" data-support-result></p></form>';
}
function renderSiteInfo(){
 const {id,topic}=siteInfoRoute(),page=Object.hasOwn(siteInfoPages,id)?siteInfoPages[id]:null;
 $('#hero').hidden=true;$('#workspace').hidden=true;$('#breadcrumbs').hidden=true;
 document.body.classList.remove('project-workspace-open');
 document.title=(page?.title||'Page unavailable')+' · Netyarn';
 const view=$('#view');
 view.innerHTML='<div class="site-info-layout"><article class="site-info-document"><h1>'+esc(page?.title||'Page unavailable')+'</h1>'+
  '<p class="site-info-intro">'+esc(page?.intro||'Choose a page from the help and policy links.')+'</p>'+
  (page?.sections||[]).map(([heading,copy])=>'<section><h2>'+esc(heading)+'</h2><p>'+esc(copy)+'</p></section>').join('')+
  (id==='help'?siteSupportForm(topic):page?.topic?'<a class="button" href="#info/help/'+page.topic+'">'+iconLabel('message-square','Contact Netyarn')+'</a>':'')+
  (id==='status'?'<p data-site-status role="status">Checking service…</p>':'')+'</article><aside class="site-info-rail">'+
  siteInfoGroups.slice(1).map(([name,links])=>'<nav aria-label="'+esc(name)+'"><h2>'+esc(name)+'</h2><ul>'+
   links.map(([key,icon])=>'<li>'+siteInfoLink(key,icon,id)+'</li>').join('')+'</ul></nav>').join('')+'</aside></div>';
 if(id==='status')void refreshSiteStatus(view.querySelector('[data-site-status]'));
}
async function refreshSiteStatus(node){
 const endpoint=sharedStaging?'/api/'+(sharedProduction?'production':'staging')+'/health':'/api/shared/session';
 try{
  const response=await fetch(endpoint,{cache:'no-store'});
  if(!response.ok)throw Error();
  const data=await response.json();
  if(sharedStaging&&!data.database)throw Error();
  node.textContent=sharedStaging?(data.emailConfigured?'Website and account database responding. Email delivery is configured.':'Website and account database responding. Email delivery is unavailable.'):
   'The account service responded.';
 }catch{node.textContent='A live service check is unavailable from this page.';}
}
document.addEventListener('submit',async event=>{
 const form=event.target;
 if(form.id!=='site-support-form')return;
 event.preventDefault();
 const button=form.querySelector('button'),result=form.querySelector('[data-support-result]');
 button.disabled=true;
 try{
  const {reference}=await sharedRequest('support',Object.fromEntries(new FormData(form)));
  form.reset();
  result.textContent='Request received. Your reference is '+reference+'.';
 }catch(error){result.textContent=error.message;}
 finally{button.disabled=false;}
});
document.addEventListener('click',event=>{
 if(event.target.closest('[data-auth-policy]'))authDialog().close();
});
handlers['site-top']=()=>{
 window.scrollTo(0,0);
 document.querySelector('.top .brand')?.focus({preventScroll:true});
};
