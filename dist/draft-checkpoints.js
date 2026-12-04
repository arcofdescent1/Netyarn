'use strict';

function draftCheckpoint(draft){
 const {versions,...fields}=draft;
 return structuredClone(fields);
}
function namedDraftCheckpoint(label,draft){
 return {label,checkpoint:draftCheckpoint(draft)};
}
function checkpointFields(version){
 if(version.checkpoint)return version.checkpoint;
 const {label,...fields}=version;
 return fields;
}
function restoreCheckpoint(draft,version){
 const current=draftCheckpoint(draft), fields=structuredClone(checkpointFields(version));
 return {...(version.checkpoint?{}:current),...fields,versions:draft.versions};
}
function saveDraftRecoveryFile(data,name){
 const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
 const link=document.createElement('a');
 link.href=url;link.download=manuscriptSlug(name||'draft').slice(0,100)+'.netyarn-draft.json';
 document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function studioRecoveryContents(session){
 return {type:'netyarn-studio-recovery',version:1,projectKey:session.projectKey,mode:session.mode,pageId:session.id,
  savedAt:new Date().toISOString(),draft:structuredClone(session.draft)};
}
function downloadStudioRecovery(){
 if(!studioSession)return;
 syncStudioDraft();
 saveDraftRecoveryFile(studioRecoveryContents(studioSession),studioSession.draft.title||studioTitle());
}
const recoveryTextFields=['title','body','subtitle','teaser','notes','stage','narration','alt','illustrator','focus','ai','aiDetails','rightsOwner','extendPermission','editionPermission','audioPermission','aiVoiceSample','aiBible'];
function validatedRecoveryFields(fields,copy=false){
 if(!fields||typeof fields!=='object'||typeof fields.title!=='string'||typeof fields.body!=='string')throw Error('The recovery file has no valid draft.');
 const result={};
 for(const key of recoveryTextFields)if(typeof fields[key]==='string')result[key]=fields[key];
 for(const key of ['aiUsed','aiInserted'])if(typeof fields[key]==='boolean')result[key]=fields[key];
 if(fields.verifiedRights===true||fields.verifiedRights==='on')result.verifiedRights=fields.verifiedRights;
 if(typeof fields.image==='string'&&/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(fields.image))result.image=fields.image;
 if(Array.isArray(fields.scraps))result.scraps=fields.scraps.filter(text=>typeof text==='string');
 for(const [key,limit] of [['aiResearch',60000],['transcripts',100000]]){
  if(Array.isArray(fields[key])&&JSON.stringify(fields[key]).length<=limit)result[key]=fields[key];
 }
 if(!copy){
  if(Number.isInteger(fields.baseRevision)&&fields.baseRevision>0)result.baseRevision=fields.baseRevision;
  if(Array.isArray(fields.reviewDecisions))result.reviewDecisions=fields.reviewDecisions.filter(item=>
   item&&typeof item.id==='string'&&Number.isInteger(item.index)&&item.index>=0&&['accept','reject'].includes(item.decision)
  ).map(({id,index,decision})=>({id,index,decision}));
 }
 return result;
}
function studioRecoveryImport(file,session){
 if(file?.type!=='netyarn-studio-recovery'||file.version!==1)throw Error('Choose a Netyarn Studio recovery file.');
 const same=file.projectKey===session.projectKey&&file.pageId===session.id&&file.mode===session.mode;
 const imported=validatedRecoveryFields(file.draft,!same);
 const versions=(Array.isArray(file.draft.versions)?file.draft.versions:[]).map(version=>{
  if(!version||typeof version.label!=='string')throw Error('A recovery checkpoint is invalid.');
  const fields=validatedRecoveryFields(checkpointFields(version),!same);
  if(!same)fields.baseRevision=session.draft.baseRevision;
  if(!version.checkpoint)return {label:version.label,...fields};
  return {label:version.label,checkpoint:fields};
 });
 return {...imported,baseRevision:imported.baseRevision||session.draft.baseRevision,
  versions:[...session.draft.versions,namedDraftCheckpoint('Before recovery import',session.draft),...versions]};
}
function replaceStudioDraft(next){
 const preview=studioPreviewOpen,rich=typeof studioRichActive!=='undefined'&&studioRichActive;
 if(preview||rich)switchStudioPreview('write');
 studioSession.draft=next;
 studioGet('#studio-title').value=next.title;
 studioGet('#studio-body').value=next.body;
 if(preview)switchStudioPreview('preview');
 else if(rich&&richCompatible(next.body))openStudioRich();
 const saved=persistStudio();
 drawInspector();
 return saved;
}
function importStudioRecovery(){
 if(!studioSession)return;
 const session=studioSession;
 modal('Restore from a recovery copy','<p class="muted">Your current draft is kept as a checkpoint. A copy from another page restores the writing and notes here, with tracked decisions cleared.</p>'+
  '<label>Recovery file<input name="recovery" type="file" accept=".json,application/json" required></label>','Restore draft',async form=>{
   const upload=form.get('recovery');
   if(!upload?.size||upload.size>50*1024*1024)throw Error('Choose a recovery file under 50 MB.');
   let file;
   try{file=JSON.parse(await upload.text());}catch{throw Error('This recovery file is not valid JSON.');}
   if(studioSession!==session)throw Error('Keep the original draft open while restoring.');
   syncStudioDraft();
   if(session.shared){
    if(file?.type!=='netyarn-studio-recovery'||file.version!==1)throw Error('Choose a Netyarn Studio recovery file.');
    const fields=sharedStudioPayload(validatedRecoveryFields(file.draft,true));
    await saveSharedStudio(session,{label:'Before recovery import'});
    await saveSharedStudio(session,{candidate:fields});
    if(studioSession!==session)throw Error('This Studio has closed.');
    replaceStudioDraft({...fields,versions:[]});
    notify('Recovery copy saved to your shared draft.');
   }else if(replaceStudioDraft(studioRecoveryImport(file,session)))notify('Draft and checkpoints restored.');
  });
}
function studioRecoveryPrompt(){
 modal('Browser storage is full','<p>Your latest draft is still open. Download a recovery copy to keep the manuscript, private notes, and checkpoints before closing.</p>'+
  '<div class="actions"><button type="button" class="button primary" data-action="studio-recovery-download">'+iconLabel('save','Download recovery copy')+'</button>'+
  '<button type="button" class="button" data-action="studio-discard-unsaved">Close without saving</button></div>','Keep writing',()=>{});
}
function studioMayCloseWithRecovery(){
 if(!studioSession||persistStudio()!==false)return true;
 studioRecoveryPrompt();
 return false;
}
Object.assign(handlers,{
 'studio-recovery-download':downloadStudioRecovery,
 'studio-recovery-import':importStudioRecovery,
 'studio-discard-unsaved':()=>{
  if(!studioSession)return;
  studioSession.discardUnsaved=true;
  dialog.close();studioDialog.close();
 }
});
window.addEventListener('beforeunload',event=>{
 if(studioSession?.storageFull){event.preventDefault();event.returnValue='';}
});
