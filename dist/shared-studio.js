'use strict';

let sharedStudioReviewTarget=null;
const sharedStudioFields=['title','body','subtitle','teaser','notes','stage','image','alt','aiUsed','aiInserted','scraps','aiResearch','aiVoiceSample','aiBible','transcripts','reviewDecisions'];
function sharedStudioPayload(draft){
 return Object.fromEntries(sharedStudioFields.map(key=>[key,draft[key]??(['scraps','aiResearch','transcripts','reviewDecisions'].includes(key)?[]:['aiUsed','aiInserted'].includes(key)?false:'')]));
}
function startSharedStudio(project,section,id){
 if(studioDialog.open)return true;
 const fromMap=typeof sharedMapStudioReturn!=='undefined'&&sharedMapStudioReturn?.project===project.id&&
  sharedMapStudioReturn.account===sharedAccount?.id&&sharedMapStudioReturn.href===location.hash;
 if(fromMap)sharedMapStudioReturn=null;
 if(project.archived||!sharedAccount)return false;
 const existing=project.drafts.find(d=>section==='edit-draft'?d.id===id:section==='revise'?d.revision_of===id:d.parent===id&&!d.revision_of);
 const targetId=existing?.revision_of||(section==='revise'?id:null);
 const target=targetId&&project.pages.find(p=>p.id===targetId&&p.author===sharedAccount.id&&['revision','published'].includes(p.status)&&!p.hidden);
 const parentId=existing?.parent||(target?.parent)||(section==='draft'?id:null);
 const editingPublished=Boolean(existing&&target?.status==='published');
 const starter=!!existing&&!existing.parent&&!existing.revision_of&&project.role==='owner';
 const writer=['owner','steward','contributor'].includes(project.role);
 if((section==='edit-draft'&&!existing)||(targetId&&!target)||(!starter&&!target&&!writer))return false;
 const byId=new Map(project.pages.map(p=>[p.id,p]));
 const path=[];
 for(let parent=parentId;parent;){
  const page=byId.get(parent);
  if(!page||page.hidden||page.status!=='published'||path.some(p=>p.id===page.id))return false;
  path.push({...page,t:page.title,a:page.authorName,revision:page.version,markup:'manuscript'});
  parent=page.parent;
 }
 if(!starter&&!editingPublished&&!path.length)return false;
 const draft={...sharedStudioPayload(existing||target||{}),versions:[]};
 studioSession={
  shared:{project,account:sharedAccount.id,parent:parentId,revisionOf:target?.id,reference:target?.id||parentId,starter,editingPublished,path:path.reverse(),
   id:existing?.id,version:existing?.version||0,checkpoints:existing?.checkpoints||[],queue:Promise.resolve(),href:location.hash,fromMap,
   saved:JSON.stringify(sharedStudioPayload(draft))},
  projectKey:project.id,id:existing?.id||target?.id||parentId,mode:starter?'edit':target?'revise':'continue',
  shareContext:true,draft,trigger:document.activeElement,saveState:existing?'Saved to your account':'Shared draft · unsaved'
 };
 launchStudio();
 if(sharedStudioReviewTarget&&sharedStudioReviewTarget.draft===existing?.id){
  const target=sharedStudioReviewTarget;
  sharedStudioReviewTarget=null;
  setStudioTab('feedback');
  focusHostedTarget('shared-suggestion-'+target.suggestion);
 }
 return true;
}

function sharedStudioDirty(s){return s.shared.saved!==JSON.stringify(sharedStudioPayload(s.draft));}
function sharedStudioStatus(s,message){
 if(studioSession!==s)return;
 s.saveState=message;
 const conflict=studioGet('#shared-studio-conflict');
 if(conflict)conflict.hidden=!s.shared.conflict;
 updateStudioFooter();
}
function queueSharedStudio(s,task){
 const result=s.shared.queue.then(()=>{
  if(sharedAccount?.id!==s.shared.account)throw Error('Sign back in as the draft owner before saving.');
  return task();
 });
 s.shared.queue=result.catch(()=>{});
 return result;
}
async function flagSharedStudioError(s,error){
 if(error.status===409&&s.shared.id){
  try{
   const {project}=await sharedRequest('project/'+s.shared.project.id);
   const latest=project.drafts.find(draft=>draft.id===s.shared.id);
   if(latest&&latest.version!==s.shared.version)s.shared.conflict=latest;
  }catch{}
 }
 s.storageFull=true;
 sharedStudioStatus(s,s.shared.conflict?'Another version was saved · review conflict':error.message+' · edits are still open');
}
function saveSharedStudio(s,{label,overwriteVersion,candidate}={}){
 clearTimeout(studioTimer);
 if(studioSession===s)syncStudioDraft();
 const fields=structuredClone(sharedStudioPayload(candidate||s.draft)), fingerprint=JSON.stringify(fields),remote=s.shared;
 return queueSharedStudio(s,async()=>{
  if(remote.conflict&&overwriteVersion===undefined)throw Error('Review the save conflict before saving.');
  if(remote.id&&!label&&overwriteVersion===undefined&&remote.saved===fingerprint)return true;
  sharedStudioStatus(s,'Saving to your account…');
  const result=await sharedRequest('project/'+remote.project.id+'/draft',{
   ...fields,id:remote.id,parent:remote.parent,revisionOf:remote.revisionOf,version:overwriteVersion??remote.version,
   ...(label?{checkpointLabel:label}:{}),...(overwriteVersion!==undefined?{preserveCurrent:true}:{})
  });
  remote.id=result.id;
  remote.version=result.version;
  remote.saved=fingerprint;
  remote.checkpoints=result.checkpoints;
  remote.conflict=null;
  s.storageFull=false;
  if(studioSession===s&&location.hash===remote.href){
   remote.href=sharedPath(remote.project.id,'edit-draft')+'/'+result.id;
   history.replaceState(null,'',remote.href);
  }
  sharedStudioStatus(s,sharedStudioDirty(s)?'Unsaved changes':'Saved to your account');
  return true;
 }).catch(async error=>{await flagSharedStudioError(s,error);throw error;});
}
function persistSharedStudio(){
 const s=studioSession;
 if(!s||s.shared.conflict)return Promise.resolve(false);
 return saveSharedStudio(s).catch(()=>false);
}
async function closeSharedStudio(){
 const s=studioSession;
 if(!s?.shared||s.shared.closing)return;
 s.shared.closing=true;
 try{
  let saved;
  do{saved=await persistSharedStudio();}
  while(saved&&studioSession===s&&sharedStudioDirty(s));
  if(saved){
   if(studioSession===s)studioDialog.close();
  }else if(studioSession===s){
   modal('Your shared draft has unsaved edits','<p>Keep the Studio open to retry or resolve the conflict. You can download a recovery copy before leaving.</p>'+
    '<div class="actions">'+action('studio-recovery-download','Download recovery copy')+
    '<button type="button" class="button" data-action="studio-discard-unsaved">Discard unsaved edits and close</button></div>',
    'Keep writing',()=>{});
  }
 }finally{s.shared.closing=false;}
}
function finishSharedStudio(session){
 if(location.hash===session.shared.href){
  const remote=session.shared;
  if(remote.fromMap)sharedMapFocus=true;
  location.hash=sharedPath(remote.project.id,remote.starter||remote.editingPublished||remote.fromMap?'story':'drafts');
 }
}
function sharedStudioContext(){
 const s=studioSession,last=s.shared.path.at(-1);
 return '<h3>Story context</h3>'+
  (last?'<div class="studio-scene-card"><small>PREVIOUS PAGE</small><h3>'+esc(last.t)+'</h3>'+
   '<blockquote>'+esc(last.body.trim().split(/\n\s*\n/).at(-1).slice(-410))+'</blockquote>'+
   action('studio-reference-page','Read the page','button',last.id)+'</div>':'<p>This draft starts the shared story.</p>')+
  '<details class="studio-reference"><summary>Draft details and illustration</summary>'+
  textfield('Subtitle','shared-studio-subtitle',s.draft.subtitle)+textfield('Teaser','shared-studio-teaser',s.draft.teaser)+
  '<label>Illustration (up to 240 KB)<input type="file" id="shared-studio-illustration" accept="image/png,image/jpeg,image/gif,image/webp"></label>'+
  textfield('Illustration description','shared-studio-alt',s.draft.alt)+
  (s.draft.image?'<img class="attachment" src="'+esc(s.draft.image)+'" alt="'+esc(s.draft.alt)+'">'+action('shared-studio-remove-image','Remove illustration'):'')+'</details>'+
  '<details class="studio-reference"><summary>Private draft notes</summary><label>Notes<textarea id="studio-notes" rows="4">'+esc(s.draft.notes)+'</textarea></label></details>';
}
function bindSharedStudioDetails(area){
 const s=studioSession;
 for(const field of ['subtitle','teaser','alt']){
  area.querySelector('[name="shared-studio-'+field+'"]')?.addEventListener('input',event=>{
   s.draft[field]=event.target.value;scheduleStudioSave();
  });
 }
 const picker=area.querySelector('#shared-studio-illustration');
 picker?.addEventListener('change',async()=>{
  const file=picker.files[0];
  if(!file)return;
  if(file.size>240*1024){notify('Choose an illustration under 240 KB.');return;}
  try{
   const image=await getImage(file);
   if(studioSession!==s)return;
   s.draft.image=image;drawInspector();scheduleStudioSave();
  }catch(error){notify(error.message);}
 });
}
function sharedStudioFeedback(){
 const s=studioSession;
 const target=s.shared.project.pages.find(page=>page.id===s.shared.reference);
 const critiques=s.shared.project.critiques.filter(critique=>critique.page===target?.id);
 return '<h3>Project critique</h3>'+
  (target?.note?'<p class="note">'+esc(target.note)+'</p>':'')+
  (critiques.length?critiques.map(critique=>'<div class="row"><strong>'+sharedIdentity(critique.authorName,critique.authorHandle)+'</strong><p>'+esc(critique.body)+'</p>'+sharedReviewAnchor(critique,target,s.shared.project)+'</div>').join(''):
   '<p class="muted">No critiques on this page yet.</p>')+(target?sharedSuggestionCards(s.shared.project,target,true):'');
}
function sharedStudioAiContext(){
 const {project,path}=studioSession.shared;
 const excerpts=[...new Map([path[0],...path.slice(-3)].filter(Boolean).map(page=>[page.id,page])).values()];
 return ['Project: '+project.title,project.summary?'Premise: '+project.summary:'',
  path.length?'Current path: '+path.map(page=>page.t).join(' → ').slice(0,900):'',
  ...excerpts.map(page=>page.t+' (revision '+page.revision+'): '+aiDraftSlice(page.body,650))].filter(Boolean).join('\n');
}
function sharedStudioVersions(){
 const remote=studioSession.shared;
 return '<h3>Shared draft checkpoints</h3><p class="muted">Checkpoints belong to this account and project.</p>'+
  '<div class="actions">'+action('shared-studio-snapshot',iconLabel('save','Save checkpoint'),'button primary')+
  action('studio-recovery-download','Download recovery copy')+action('studio-recovery-import','Restore from file')+'</div>'+
  (remote.checkpoints.length?remote.checkpoints.map(item=>'<div class="row"><strong>'+esc(item.label)+'</strong><div class="actions">'+
   dynAction('shared-studio-compare','Compare',item.id)+dynAction('shared-studio-restore','Restore checkpoint',item.id)+'</div></div>').join(''):
   '<p class="muted">No checkpoints yet.</p>');
}
function sharedStudioSnapshot(){
 const s=studioSession;
 modal('Save a draft checkpoint',input('Checkpoint name','label','Draft '+(s.shared.checkpoints.length+1)),'Save checkpoint',async form=>{
  if(studioSession!==s)throw Error('This Studio has closed.');
  await saveSharedStudio(s,{label:form.get('label')});
  if(studioSession===s)setStudioTab('versions');
 });
}
async function compareSharedCheckpoint(checkpoint){
 const s=studioSession,remote=s.shared;
 try{
  const data=await sharedRequest('project/'+remote.project.id+'/checkpoint',{id:remote.id,checkpoint});
  if(studioSession===s)compareStudioVersion(data);
 }catch(error){notify(error.message);}
}
function restoreSharedCheckpoint(checkpoint){
 const s=studioSession,remote=s.shared;
 modal('Restore checkpoint','<p>Your current draft is saved as a checkpoint before restoring the selected version.</p>','Restore checkpoint',async()=>{
  if(studioSession!==s)throw Error('This Studio has closed.');
  clearTimeout(studioTimer);
  syncStudioDraft();
  const before=structuredClone(sharedStudioPayload(s.draft));
  try{
   await queueSharedStudio(s,async()=>{
    if(remote.conflict)throw Error('Review the save conflict before restoring.');
    const result=await sharedRequest('project/'+remote.project.id+'/restore-draft',{id:remote.id,version:remote.version,checkpoint,before});
    remote.version=result.version;remote.checkpoints=result.checkpoints;
    const fields=sharedStudioPayload(result.fields);
    remote.saved=JSON.stringify(fields);
    s.storageFull=false;
    if(studioSession===s&&JSON.stringify(sharedStudioPayload(s.draft))===JSON.stringify(before)){
     replaceStudioDraft({...fields,versions:[]});
     sharedStudioStatus(s,'Checkpoint restored to your account');
    }else sharedStudioStatus(s,'Checkpoint restored · newer edits are still open');
   });
  }catch(error){await flagSharedStudioError(s,error);throw error;}
 });
}
function resolveSharedStudioConflict(){
 const s=studioSession,remote=s.shared,latest=remote.conflict;
 if(!latest)return;
 const columns=(label,draft)=>'<section><strong>'+label+'</strong><h3>'+esc(draft.title||'Untitled draft')+'</h3><pre>'+esc(draft.body)+'</pre></section>';
 syncStudioDraft();
 modal('Review draft conflict','<p>Another tab saved this draft. Keeping yours checkpoints the current server version first.</p>'+
  '<div class="studio-version-compare">'+columns('This tab',s.draft)+columns('Saved version',latest)+'</div>'+
  '<div class="actions">'+action('shared-studio-use-latest','Use saved version')+action('studio-recovery-download','Download this tab’s draft')+'</div>',
  'Save mine and keep a checkpoint',async()=>{
   if(studioSession!==s||remote.conflict!==latest)throw Error('Review the newest conflict first.');
   await saveSharedStudio(s,{overwriteVersion:latest.version});
  });
}
function sharedStudioAiDisclosure(){
 const {draft}=studioSession;
 return draft.aiInserted?'AI-generated text will be declared on the published page.':
  draft.aiUsed?'AI assistance will be declared on the published page.':'';
}
async function submitSharedStudio(){
 if(typeof speechMayClose==='function'&&!speechMayClose())return;
 const s=studioSession,remote=s.shared;
 syncStudioDraft();
 if(!s.draft.title.trim()||!s.draft.body.trim())return notify('Add a title and some text first.');
 modal(remote.editingPublished?'Publish page revision':remote.starter?'Publish first page':'Review submission','<p><strong>'+esc(s.draft.title)+'</strong> · '+studioWords(s.draft.body)+' words</p>'+sharedAppearsAs()+
  '<p data-editorial-disclosure>'+esc(sharedStudioAiDisclosure())+'</p>'+editorialControls(),
  remote.editingPublished?'Publish revision':remote.starter?'Publish first page':'Submit for review',async()=>{
   if(studioSession!==s)throw Error('This Studio has closed.');
   await saveSharedStudio(s);
   try{
    await queueSharedStudio(s,()=>{
     if(sharedStudioDirty(s))throw Error('The draft changed while reviewing. Save and review it again.');
     return sharedRequest('project/'+remote.project.id+(remote.editingPublished?'/publish-revision':'/submit'),{id:remote.id,version:remote.version});
    });
   }catch(error){await flagSharedStudioError(s,error);throw error;}
   notify(remote.editingPublished?'Page revision published.':remote.starter?'First page published.':'Page submitted for review.');
   studioDialog.close();
  });
 refreshEditorialChecks();
}
Object.assign(handlers,{
 'shared-studio-open':()=>render(),
 'shared-studio-snapshot':sharedStudioSnapshot,
 'shared-studio-compare':compareSharedCheckpoint,
 'shared-studio-restore':restoreSharedCheckpoint,
 'shared-studio-conflict':resolveSharedStudioConflict,
 'shared-studio-use-latest':()=>{
  const s=studioSession,remote=s?.shared,latest=remote?.conflict;
  if(!latest)return;
  clearTimeout(studioTimer);
  remote.version=latest.version;remote.checkpoints=latest.checkpoints;
  const fields=sharedStudioPayload(latest);
  remote.saved=JSON.stringify(fields);remote.conflict=null;s.storageFull=false;
  dialog.close();replaceStudioDraft({...fields,versions:[]});
  sharedStudioStatus(s,'Saved version loaded');
 },
 'shared-studio-remove-image':()=>{studioSession.draft.image='';drawInspector();scheduleStudioSave();}
});
window.addEventListener('beforeunload',event=>{
 if(!studioSession?.shared)return;
 syncStudioDraft();
 if(sharedStudioDirty(studioSession)){event.preventDefault();event.returnValue='';}
});
