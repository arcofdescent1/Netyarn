'use strict';

const spaceKinds=['Group','Guild'];
const contributionScopes=['Anyone with reading access','Space members','Invited contributors','Project owner'];
const recognitionReasons=['Sharp eye','Thoughtful critique','Great continuation','Generous mentor'];
state.spaces??=[
 {id:'lighthouse-beta',kind:'Group',name:'Lighthouse Beta Readers',description:'A short-term circle for the lighthouse manuscript.',purpose:'Beta reading',owner:'Ada Rowan',members:[{name:'Ada Rowan',role:'Owner'},{name:'Eli Chen',role:'Reviewer'}],membership:'Reviewer'},
 {id:'weekend-pages',kind:'Group',name:'Weekend Pages',description:'A small weekend sprint and exchange of first pages.',purpose:'Writing sprint',owner:state.profile.name,members:[],membership:'Owner'},
 {id:'wednesday',kind:'Guild',name:'The Wednesday Workshop',description:'A weekly exchange for speculative fiction and mystery writers.',purpose:'Workshop',owner:'Ada Rowan',members:[{name:'Ada Rowan',role:'Owner'},{name:'June Bell',role:'Editor'}],membership:'Member'},
 {id:'continuity-guild',kind:'Guild',name:'Continuity Guild',description:'A community for beta readers and editors who enjoy untangling timelines.',purpose:'Editing and continuity',owner:'Eli Chen',members:[{name:'Eli Chen',role:'Owner'}],membership:'Reviewer'},
 {id:'romantasy-guild',kind:'Guild',name:'Romantasy Guild',description:'Magic systems, slow burns, and critique swaps.',purpose:'Genre community',owner:'June Bell',members:[{name:'June Bell',role:'Owner'}],membership:''}
];
state.recognition??=[];
state.joined=Boolean(state.spaces.find(s=>s.id==='wednesday')?.membership);

const spaceById=id=>state.spaces.find(s=>s.id===id);
const projectOwner=()=>page(1)?.a||state.profile.name;
const audienceName=()=>({Private:'Personal','Invite-only':'Group'}[state.audience]||state.audience||'Personal');
function matchingSpace(){
 const selected=spaceById(state.accessSpaceId);
 if(selected)return selected;
 if(state.audience==='Guild'&&state.guildName)return state.spaces.find(s=>s.kind==='Guild'&&s.name===state.guildName);
 return null;
}
function readableNames(space){
 const names=(space?.members||[]).map(m=>m.name);
 if(space?.membership)names.push(state.profile.name);
 return [...new Set([projectOwner(),...names])];
}
function authorList(names){return names.map(authorLink).join(', ');}
function scopeName(){
 const name={Anyone:'Anyone with reading access','Group members':'Space members','Guild members':'Space members','Project team':'Invited contributors'}[state.scope]||state.scope;
 return contributionScopes.includes(name)?name:'Project owner';
}
function accessInfo(){
 const audience=audienceName(), space=matchingSpace(), invitees=words(state.invites);
 const owner=projectOwner(), readNames=space?readableNames(space):[...new Set([owner,...invitees])];
 const read=audience==='Public'?'Anyone':audience==='Personal'?authorLink(owner):authorList(readNames);
 let write;
 if(space?.archived)write='Paused while '+esc(space.name)+' is archived';
 else if(audience==='Personal'||scopeName()==='Project owner')write=authorLink(owner);
 else if(scopeName()==='Anyone with reading access')write=read;
 else if(scopeName()==='Space members'&&space)write=authorList(readableNames(space));
 else write=authorList([...new Set([owner,...invitees.filter(n=>audience==='Public'||readNames.includes(n))])]);
 return {audience,space,read,write};
}
function accessSummary(){
 const a=accessInfo();
 return '<div class="access-summary">'+pill(a.audience)+(a.space?' '+pill(a.space.name):'')+
  '<dl><dt>Can read</dt><dd>'+a.read+'</dd><dt>Can contribute</dt><dd>'+a.write+'</dd></dl>'+
  (a.space?.archived?'<p class="note">Archived. Previous work keeps the same audience.</p>':'')+
  '<small>Access is simulated in this browser prototype.</small></div>';
}
function showAccess(){
 modal('Project access · '+state.title,accessSummary()+
  action('edit-project-access',iconLabel('sliders-horizontal','Edit access')),'Done',()=>{});
}
function spaceChoices(current='',audience){
 return '<option value="">No linked space</option>'+state.spaces.filter(s=>s.membership&&(s.kind===audience||!audience)).map(s=>
  '<option value="'+esc(s.id)+'" '+(s.id===current?'selected':'')+'>'+esc(s.name)+' · '+s.kind+(s.archived?' (archived)':'')+'</option>').join('');
}
function newProjectSpaceField(){
 return '<label>Group or guild (optional for public work)<select name="access-space">'+spaceChoices()+'</select></label>';
}
function accessForNewProject(f){
 const audience=f.get('audience'), space=spaceById(f.get('access-space'));
 if(spaceKinds.includes(audience)&&(!space?.membership||space.kind!==audience||space.archived)){
  throw Error('Choose an active '+audience.toLowerCase()+' you belong to.');
 }
 return {accessSpaceId:audience==='Personal'?'':space?.id||'',scope:audience==='Personal'?'Project owner':space?'Space members':'Project owner'};
}
function editAccess(){
 if(dialog.open)dialog.close();
 modal('Edit project access',list('Who can read?','audience',audiences,audienceName())+
  '<label>Linked group or guild<select name="space">'+spaceChoices(matchingSpace()?.id)+'</select></label>'+
  list('Who can contribute?','scope',contributionScopes,scopeName())+textfield('Invited contributor pen names, separated by commas','invites',state.invites)+
  '<p class="muted">Contributors also need reading access. A public project can limit contributions to its linked group or guild.</p>','Save access',f=>{
   const audience=f.get('audience'), space=spaceById(f.get('space')), scope=f.get('scope');
   if(spaceKinds.includes(audience)&&(!space?.membership||space.kind!==audience)){
    if(!(audienceName()==='Group'&&!matchingSpace()&&!space&&audience==='Group'))throw Error('Choose a '+audience.toLowerCase()+' you belong to.');
   }
   if(audience!=='Personal'&&scope==='Space members'&&!space)throw Error('Choose a linked space, or choose a different contribution rule.');
   Object.assign(state,{audience,accessSpaceId:audience==='Personal'?'':space?.id||'',scope:audience==='Personal'?'Project owner':scope,invites:f.get('invites')});
   notify('Project access updated.');
  });
}
function memberships(kind,discover=false){
 const entries=state.spaces.filter(s=>s.kind===kind&&(discover?!s.membership&&!s.archived:s.membership));
 return entries.map(s=>'<article class="row"><div class="panel-head"><div><h3>'+esc(s.name)+'</h3><small>'+esc(s.purpose)+'</small></div>'+
  (s.archived?pill('Archived'):s.membership?pill(s.membership):'')+'</div>'+
  '<p>'+esc(s.description)+'</p>'+dynAction('open-space','View '+kind.toLowerCase(),s.id)+'</article>').join('')||
  '<p class="muted">'+(discover?'No open '+kind.toLowerCase()+'s to join.':'No '+kind.toLowerCase()+' memberships yet.')+'</p>';
}
function spacesPanel(all=false){
 return '<div class="layout spaces-panels"><section class="panel"><div class="panel-head"><h2>My groups</h2>'+action('new-group',iconLabel('plus','New group'))+'</div>'+memberships('Group')+'</section>'+
 '<section class="panel"><div class="panel-head"><h2>My guilds</h2>'+action('new-guild',iconLabel('plus','New guild'))+'</div>'+memberships('Guild')+'</section></div>'+
 (all?'<section class="panel spaces-panels"><h2>Find a group or guild</h2><div class="layout"><div>'+memberships('Group',true)+'</div><div>'+memberships('Guild',true)+'</div></div></section>':'');
}
function openSpace(id){
 const s=spaceById(id);
 if(!s)return;
 const current=s.membership?[{name:state.profile.name,role:s.membership}]:[];
 const members=[...s.members.filter(m=>m.name!==state.profile.name),...current];
 const entries=[...new Map([...Object.entries(state.projects),[state.projectKey,state]]).entries()].filter(([,p])=>p.accessSpaceId===id&&
  (s.membership||p.audience==='Public'));
 const manage=s.membership==='Owner'&&s.kind==='Group';
 modal(s.name,pill(s.kind)+(s.archived?' '+pill('Archived'):'')+'<p>'+esc(s.description)+'</p>'+
  '<h3>Members</h3>'+members.map(m=>'<p>'+authorLink(m.name)+' · '+esc(m.role)+'</p>').join('')+
  '<h3>Linked projects</h3>'+(entries.map(([key,p])=>'<p>'+dynAction('space-project',p.title,key)+'</p>').join('')||'<p class="muted">No projects linked yet.</p>')+
  (typeof groupTranscriptCards==='function'?groupTranscriptCards(s):'')+
  '<div class="actions">'+
  (!s.archived&&!manage?dynAction('space-membership',s.membership?'Leave '+s.kind.toLowerCase():'Join demo '+s.kind.toLowerCase(),id):'')+
  (manage?dynAction('space-archive',s.archived?'Reopen group':'Archive group',id):'')+'</div>',
  'Done',()=>{});
}
function createSpace(kind){
 modal('New '+kind.toLowerCase(),input('Name','name')+
  list('Purpose','purpose',kind==='Group'?['Project team','Reading group','Beta reading','Writing sprint']:['Workshop','Genre community','Editing and continuity'])+
  area('Description','description','',false)+textfield('Demo member pen names, separated by commas','members'),
  'Create '+kind.toLowerCase(),f=>{
   const name=f.get('name').trim();
   if(!name)throw Error('Enter a name for the space.');
   state.spaces.push({id:'space-'+Date.now(),kind,name,purpose:f.get('purpose'),description:f.get('description'),
    owner:state.profile.name,members:words(f.get('members')).filter(n=>n!==state.profile.name).map(n=>({name:n,role:'Member'})),membership:'Owner'});
   notify(kind+' created.');
  });
}
function changeMembership(id){
 const s=spaceById(id);
 if(!s||s.archived||s.membership==='Owner')return;
 s.membership=s.membership?'':'Member';
 if(s.id==='wednesday')state.joined=Boolean(s.membership);
 dialog.close();
 commit(s.membership?'Joined '+s.name+'.':'Left '+s.name+'.');
 openSpace(id);
}
function archiveGroup(id){
 const s=spaceById(id);
 if(s?.kind!=='Group'||s.membership!=='Owner')return;
 dialog.close();
 modal((s.archived?'Reopen ':'Archive ')+s.name,
  '<p>'+(s.archived?'The group will resume activity with the same members.':'The group and its projects keep their existing audience. New contributions are paused until the group is reopened.')+'</p>',
  s.archived?'Reopen group':'Archive group',()=>{s.archived=!s.archived;if(!s.archived)s.reopenedAt=Date.now();notify(s.archived?'Group archived.':'Group reopened.');});
}
function projectAccessButton(){
 const a=accessInfo();
 return action('project-access',iconLabel('sliders-horizontal','Access · '+esc(a.audience)+(a.space?' · '+esc(a.space.name):'')),'button access-chip');
}
function critiqueTarget(pageId,index){
 const p=page(pageId), c=p&&(state.comments[p.id]||[])[index];
 if(!p||!c)return null;
 const name=typeof c==='string'?c.split(': ')[0]:c.author;
 return name?{id:p.id,key:state.projectKey+':'+p.id+':'+index,name,title:p.t,project:state.title}:null;
}
function given(type,target){
 return state.recognition.some(x=>x.type===type&&x.target===target.key&&x.from===state.profile.name);
}
function critiqueRecognition(p,index){
 const target=critiqueTarget(p.id,index);
 if(!target||target.name===state.profile.name)return '';
 const id=p.id+':'+index;
 return '<div class="actions critique-rewards">'+
 (given('Thanks',target)?pill('Thanks recorded'):action('thank-reviewer',iconLabel('message-square','Record thanks'),'button',id))+'</div>';
}
function recognize(id){
 const [idPage,index]=id.split(':').map(Number);
 const target=critiqueTarget(idPage,index);
 if(!target||target.name===state.profile.name||given('Thanks',target))return;
 modal('Thank '+target.name,
  '<p class="muted">For their critique on '+esc(target.title)+'.</p>'+
  list('What stood out?','reason',recognitionReasons,'Thoughtful critique')+
  area('Personal note (optional)','note','',false),'Record thanks',f=>{
   if(given('Thanks',target))throw Error('This recognition was already recorded.');
   state.recognition.push({target:target.key,type:'Thanks',from:state.profile.name,to:target.name,reason:f.get('reason'),
    note:f.get('note'),title:target.title,project:target.project});
   notify('Thanks recorded on this device.');
  });
}
function rewardHistory(){
 const items=state.recognition.filter(x=>x.from===state.profile.name||x.to===state.profile.name);
 return '<section class="panel recognition-panel"><div class="panel-head"><h2>Recognition on this device</h2></div>'+
 (items.length?items.slice().reverse().map(x=>'<div class="row"><strong>'+esc(x.reason)+'</strong> · '+esc(x.type==='Gold'?x.amount+' Gold':'Thanks')+
  '<p>'+ (x.from===state.profile.name?'To '+authorLink(x.to):'From '+authorLink(x.from))+' · '+esc(x.title)+'</p>'+
  (x.note?'<small>'+esc(x.note)+'</small>':'')+'</div>').join(''):'<p class="muted">Record thanks from the story tree’s Review panel.</p>')+'</section>';
}
Object.assign(handlers,{
 'project-access':showAccess,'edit-project-access':editAccess,
 'new-group':()=>createSpace('Group'),'new-guild':()=>createSpace('Guild'),
 'open-space':openSpace,'space-membership':changeMembership,'space-archive':archiveGroup,
 'space-project':key=>{dialog.close();handlers['open-project'](key);},
 guild:()=>changeMembership('wednesday'),
 'thank-reviewer':recognize
});
const previousHomeWithFollows=views.home;
views.home=()=>previousHomeWithFollows()+spacesPanel()+rewardHistory();
const previousGuilds=views.guilds;
views.guilds=()=>spacesPanel(true)+previousGuilds();
const previousProjectSettings=views['project-settings'];
views['project-settings']=()=>'<section class="panel project-access-panel"><div class="panel-head"><h2>Project access</h2>'+
 action('edit-project-access',iconLabel('sliders-horizontal','Edit access'))+'</div>'+accessSummary()+'</section>'+previousProjectSettings();
const previousPersonalWithPhotos=views.profile;
views.profile=()=>previousPersonalWithPhotos()+rewardHistory();
const renderWithAccess=render;
render=function(){
 renderWithAccess();
 const button=$('#audience');
 if(button)button.innerHTML=iconLabel('sliders-horizontal','Access · '+esc(audienceName()));
};
render();
