import {activityStatement} from './activity.mjs';
import {anchoredQuote} from './studio-review.mjs';
import fields from '../shared-draft-fields.cjs';
const {draftMetadata,draftText}=fields;
const fault=(status,message)=>Object.assign(new Error(message),{status});
const writers=['owner','steward','contributor'];
const reviewers=[...writers,'reviewer'];
const staff=['owner','steward'];
const uuid=()=>crypto.randomUUID();

export function hostedProjectStudio(db){
 const byPage=(project,id)=>db.get('SELECT * FROM site_visible_pages WHERE project=? AND id=?',project,id||'');
 const checkpointList=id=>db.all('SELECT id,label,created FROM draft_checkpoints WHERE draft=? ORDER BY created DESC,rowid DESC',id);
 const mine=(project,account,id)=>db.get('SELECT * FROM drafts WHERE project=? AND owner=? AND id=?',project,account,id);
 const requireRole=(role,roles)=>{if(!roles.includes(role))throw fault(403,'Your project role cannot do that.');};
 const requireVersion=(data,existing)=>{
  if(!Number.isSafeInteger(data.version)||data.version!==existing.version)throw fault(409,'This draft changed. Compare it with the saved version.');
 };
 const snapshot=draft=>({title:draft.title,body:draft.body,...JSON.parse(draft.metadata)});
 function requireId(value){
  if(typeof value!=='string'||!(/^[a-f0-9-]{36}$/).test(value))throw fault(400,'Choose a valid project item.');
  return value;
 }
 function accessClause(project,account,roles){
  return {
   query:`EXISTS (SELECT 1 FROM hosted_project_roles r JOIN projects p ON p.id=r.project
    LEFT JOIN community_spaces s ON s.id=p.space_id WHERE r.project=? AND r.account=? AND COALESCE(s.archived,0)=0
     AND r.role IN ('owner'${roles.filter(role=>role!=='owner').map(()=>',?').join('')}))`,
   values:[project,account,...roles.filter(role=>role!=='owner')]
  };
 }
 async function draftContext(project,user,role,data,existing){
  const revision=existing?existing.revision_of:data.revisionOf||null;
  const starter=Boolean(existing&&!existing.parent&&!revision);
  requireRole(role,starter?['owner']:revision?reviewers:writers);
  if(starter){
   if(await db.get('SELECT 1 FROM pages WHERE project=? AND parent IS NULL',project.id))throw fault(409,'This project already has a first page.');
   return {parent:null,revision:null,starter};
  }
  const target=revision?await byPage(project.id,requireId(revision)):null;
  const base=existing&&target?.status==='published'?await db.get('SELECT version FROM studio_revision_bases WHERE draft=?',existing.id):null;
  if(revision&&(!target||target.author!==user.id||(target.status!=='revision'&&!base)))throw fault(403,'Only the current author can revise this page.');
  if(base&&base.version!==target.version)throw fault(409,'This published page has a newer revision.');
  if(base&&!target.parent)return {parent:null,revision,starter:false,base:base.version};
  const parent=existing?.parent||data.parent||target?.parent;
  const parentPage=await byPage(project.id,requireId(parent));
  if(!parentPage||parentPage.status!=='published')throw fault(409,'The parent page is unavailable.');
  if(target&&target.parent!==parent)throw fault(400,'A revision must keep its original parent.');
  return {parent,revision,starter:false,base:base?.version};
 }
 function permittedDraft(project,user,context){
  const guard=accessClause(project.id,user.id,context.starter?[]:context.revision?reviewers:writers);
  if(context.starter){
   guard.query+=' AND NOT EXISTS (SELECT 1 FROM pages WHERE project=? AND parent IS NULL)';
   guard.values.push(project.id);
  }
  if(context.revision){
   guard.query+=" AND EXISTS (SELECT 1 FROM site_visible_pages WHERE id=? AND project=? AND author=? AND status=? AND (? IS NULL OR version=?))";
   guard.values.push(context.revision,project.id,user.id,context.base?'published':'revision',context.base??null,context.base??null);
  }
  return guard;
 }
 // Owners always qualify. An empty role list produces an empty IN expression in SQLite.
 async function saveDraft(project,user,role,data,restoring){
  const existing=data.id?await mine(project.id,user.id,requireId(data.id)):null;
  if((data.id||restoring)&&!existing)throw fault(404,'Draft unavailable.');
  if(existing)requireVersion(data,existing);
  const context=await draftContext(project,user,role,data,existing);
  const guard=permittedDraft(project,user,context);
  let before=null,label=null,input=data;
  if(restoring){
   const entry=await db.get('SELECT contents FROM draft_checkpoints WHERE id=? AND draft=?',requireId(data.checkpoint),existing.id);
   if(!entry)throw fault(404,'Checkpoint unavailable.');
   const previous=data.before;
   before=previous?{title:draftText(previous.title,'title',180),body:draftText(previous.body,'draft',60000),...draftMetadata(previous,existing)}:snapshot(existing);
   input=JSON.parse(entry.contents);
  }else{
   if(data.checkpointLabel!==undefined){
    label=draftText(data.checkpointLabel,'checkpoint name',100).trim();
    if(!label)throw fault(400,'Enter a checkpoint name.');
   }
   if(existing&&data.preserveCurrent===true)before=snapshot(existing);
  }
  const title=draftText(input.title,'title',180),body=draftText(input.body,'draft',60000);
  const metadata=draftMetadata(input,restoring?null:existing);
  const contents={title,body,...metadata},now=Date.now(),nonce=uuid();
  const id=existing?.id||uuid();
  let write;
  if(existing){
   const limit=100-Number(Boolean(before))-Number(Boolean(label));
   write=db.stmt(`UPDATE drafts SET title=?,body=?,metadata=?,updated=?,version=version+1,mutation=?
    WHERE id=? AND project=? AND owner=? AND version=? AND submitted_for IS NULL AND ${guard.query}
    AND (SELECT COUNT(*) FROM draft_checkpoints WHERE draft=?)<=?`,
    title,body,JSON.stringify(metadata),now,nonce,id,project.id,user.id,existing.version,...guard.values,id,limit);
  }else{
   write=db.stmt(`INSERT OR IGNORE INTO drafts(id,project,owner,parent,revision_of,title,body,version,updated,metadata,mutation)
    SELECT ?,?,?,?,?,?,?,1,?,?,? WHERE ${guard.query}`,id,project.id,user.id,context.parent,context.revision,title,body,now,JSON.stringify(metadata),nonce,...guard.values);
  }
  const operations=[write];
  function addCheckpoint(name,values){
   operations.push(db.stmt(`INSERT INTO draft_checkpoints(id,draft,label,contents,created)
    SELECT ?,id,?,?,? FROM drafts WHERE id=? AND mutation=?`,uuid(),name,JSON.stringify(values),now,id,nonce));
  }
  if(before)addCheckpoint(restoring?'Before restore':'Before conflict resolution',before);
  if(label)addCheckpoint(label,contents);
  const [saved]=await db.batch(operations);
  if(!saved.meta.changes)throw fault(409,'The draft, permissions, or checkpoint limit changed. Reload before saving.');
  return {id,version:existing?existing.version+1:1,checkpoints:await checkpointList(id),...(restoring?{fields:contents}:{})};
 }
 async function submit(project,user,role,data){
  const draft=await mine(project.id,user.id,requireId(data.id));
  if(!draft)throw fault(404,'Draft unavailable.');
  requireVersion(data,draft);
  const context=await draftContext(project,user,role,data,draft);
  if(context.base)throw fault(409,'Publish this author revision from its revision review.');
  const info=JSON.parse(draft.metadata);
  if(!draft.title.trim()||!draft.body.trim())throw fault(400,'Add a title and body before submitting.');
  if(info.image&&!info.alt?.trim())throw fault(400,'Add a description for the illustration.');
  const safe={subtitle:info.subtitle||'',teaser:info.teaser||'',image:info.image||'',alt:info.alt||'',aiUsed:Boolean(info.aiUsed||info.aiInserted),aiInserted:Boolean(info.aiInserted)};
  const guard=permittedDraft(project,user,context);
  const nonce=uuid(),page=context.revision||uuid(),now=Date.now();
  const claim=db.stmt(`UPDATE drafts SET submitted_for=? WHERE id=? AND project=? AND owner=? AND version=?
   AND submitted_for IS NULL AND ${guard.query}`,nonce,draft.id,project.id,user.id,draft.version,...guard.values);
  const submitPage=context.revision?db.stmt(`UPDATE pages SET title=?,body=?,metadata=?,version=version+1,status='pending',note=''
   WHERE id=? AND EXISTS (SELECT 1 FROM drafts WHERE id=? AND submitted_for=?)`,draft.title,draft.body,JSON.stringify(safe),page,draft.id,nonce):
   db.stmt(`INSERT INTO pages(id,project,author,parent,title,body,created,status,metadata)
    SELECT ?,project,owner,parent,title,body,?,?,? FROM drafts WHERE id=? AND submitted_for=?`,page,now,context.starter?'published':'pending',JSON.stringify(safe),draft.id,nonce);
  const activity=context.starter?null:activityStatement(db,{kind:'review-request',actor:user.id,scope:project.id,target:page,
   sql:`SELECT r.account FROM hosted_project_roles r WHERE r.project=? AND r.role IN ('owner','steward')
    AND EXISTS(SELECT 1 FROM drafts WHERE id=? AND submitted_for=?)`,args:[project.id,draft.id,nonce]});
  const [claimed]=await db.batch([claim,submitPage,...(activity?[activity]:[]),db.stmt('DELETE FROM drafts WHERE id=? AND submitted_for=?',draft.id,nonce)]);
  if(!claimed.meta.changes)throw fault(409,'The draft or its permissions changed. Reload before submitting.');
  return {ok:true,page};
 }
 async function review(project,user,role,data){
  requireRole(role,staff);
  const decision=data.decision;
  if(!['published','revision','rejected'].includes(decision))throw fault(400,'Choose a review decision.');
  const note=draftText(data.note??'','review note',3000).trim();
  if(decision!=='published'&&!note)throw fault(400,'Add a review note for the writer.');
  const guard=accessClause(project.id,user.id,staff);
  const page=requireId(data.page);
  const write=db.stmt(`UPDATE pages SET status=?,note=? WHERE project=? AND id=? AND parent IS NOT NULL
   AND status='pending' AND version=? AND ${guard.query}`,decision,note,project.id,page,data.version??null,...guard.values);
  const event=uuid();
  const record=db.stmt('INSERT INTO hosted_review_events(id,page,project,decision,created,note,version) SELECT ?,?,?,?,?,?,? WHERE changes()=1',
   event,page,project.id,decision,Date.now(),note,data.version??null);
  const outcome=activityStatement(db,{kind:'review-decision',actor:user.id,scope:project.id,target:page,detail:event,
   sql:'SELECT author AS account FROM pages WHERE id=? AND EXISTS(SELECT 1 FROM hosted_review_events WHERE id=?)',args:[page,event]});
  const followers=activityStatement(db,{kind:'published',actor:user.id,scope:project.id,target:page,detail:event,
   sql:`SELECT r.account FROM hosted_project_roles r WHERE r.project=? AND r.account<>(SELECT author FROM pages WHERE id=?)
    AND EXISTS(SELECT 1 FROM hosted_review_events WHERE id=?)
    UNION SELECT f.account FROM project_follows f JOIN projects p ON p.id=f.project WHERE f.project=? AND p.audience='Public'
     AND f.account<>(SELECT author FROM pages WHERE id=?) AND EXISTS(SELECT 1 FROM hosted_review_events WHERE id=?)`,
   args:[project.id,page,event,project.id,page,event]});
  const [result]=await db.batch([write,record,outcome,...(decision==='published'?[followers]:[])]);
  if(!result.meta.changes)throw fault(409,'This submission changed. Reload the review queue.');
  return {ok:true};
 }
 async function critique(project,user,role,data){
  requireRole(role,reviewers);
  const page=await byPage(project.id,requireId(data.page));
  if(!page||!(page.status==='published'||staff.includes(role)&&page.status==='pending'))throw fault(404,'Page unavailable.');
  const parent=data.parent?requireId(data.parent):null;
  if(parent&&!await db.get('SELECT 1 FROM site_visible_critiques WHERE id=? AND page=? AND project=?',parent,page.id,project.id))throw fault(404,'Reply unavailable.');
  const body=draftText(data.body,'critique',5000).trim();
  if(!body)throw fault(400,'Write a critique before posting.');
  const guard=accessClause(project.id,user.id,page.status==='pending'?staff:reviewers);
  const critiqueId=uuid(),anchor=data.anchor?anchoredQuote(page,data.anchor):null;
  const write=db.stmt(`INSERT INTO project_critiques SELECT ?,?,?,?,?,?,? WHERE ${guard.query}
   AND EXISTS (SELECT 1 FROM site_visible_pages WHERE id=? AND status=? AND (? IS NULL OR version=?))`,
   critiqueId,project.id,page.id,user.id,parent,body,Date.now(),...guard.values,page.id,page.status,anchor?.version??null,anchor?.version??null);
  const saveAnchor=anchor?db.stmt(`INSERT INTO studio_critique_anchors(critique,project,page,original)
   SELECT id,project,page,? FROM project_critiques WHERE id=?`,JSON.stringify(anchor),critiqueId):null;
  const activity=activityStatement(db,{kind:parent?'critique-reply':'critique',actor:user.id,scope:project.id,target:page.id,detail:critiqueId,
   sql:parent?`SELECT p.author AS account FROM project_critiques p WHERE p.id=? AND EXISTS(SELECT 1 FROM project_critiques WHERE id=?)`:
    `SELECT author AS account FROM pages WHERE id=? AND EXISTS(SELECT 1 FROM project_critiques WHERE id=?)`,args:[parent||page.id,critiqueId]});
  const [result]=await db.batch([write,...(saveAnchor?[saveAnchor]:[]),activity]);
  if(!result.meta.changes)throw fault(409,'The page or permissions changed.');
  return {ok:true,id:critiqueId};
 }
 async function ratePage(project,user,role,data){
  requireRole(role,[...reviewers,'reader']);
  const stars=Number(data.stars);
  if(!Number.isInteger(stars)||stars<1||stars>5)throw fault(400,'Choose a rating from 1 to 5.');
  const page=requireId(data.page),guard=accessClause(project.id,user.id,[...reviewers,'reader']);
  const result=await db.run(`INSERT INTO project_ratings SELECT ?,?,? WHERE ${guard.query}
   AND EXISTS (SELECT 1 FROM site_visible_pages WHERE id=? AND project=? AND status='published')
   ON CONFLICT(page,account) DO UPDATE SET stars=excluded.stars`,page,user.id,stars,...guard.values,page,project.id);
  if(!result.meta.changes)throw fault(404,'Page unavailable.');
  return {ok:true};
 }
 return {
  async drafts(project,user,member){
   if(!member)return [];
   const [drafts,checkpoints]=await db.batch([
    db.stmt('SELECT * FROM drafts WHERE project=? AND owner=? AND submitted_for IS NULL ORDER BY updated DESC',project,user),
    db.stmt(`SELECT c.id,c.draft,c.label,c.created FROM draft_checkpoints c JOIN drafts d ON d.id=c.draft
     WHERE d.project=? AND d.owner=? AND d.submitted_for IS NULL ORDER BY c.created DESC,c.rowid DESC`,project,user)
   ]);
   const byDraft=Map.groupBy(checkpoints.results,entry=>entry.draft);
   return drafts.results.map(({metadata,mutation,submitted_for,...draft})=>({...draft,...JSON.parse(metadata),checkpoints:byDraft.get(draft.id)||[]}));
  },
  async handle(operation,project,user,role,data){
   if(operation==='checkpoint'){
    requireRole(role,[...reviewers,'reader']);
    const entry=await db.get(`SELECT c.label,c.contents FROM draft_checkpoints c JOIN drafts d ON d.id=c.draft
     WHERE c.id=? AND d.id=? AND d.project=? AND d.owner=?`,requireId(data.checkpoint),requireId(data.id),project.id,user.id);
    if(!entry)throw fault(404,'Checkpoint unavailable.');
    return {label:entry.label,checkpoint:JSON.parse(entry.contents)};
   }
   if(operation==='draft'||operation==='restore-draft')return saveDraft(project,user,role,data,operation==='restore-draft');
   if(operation==='submit')return submit(project,user,role,data);
   if(operation==='review')return review(project,user,role,data);
   if(operation==='critique')return critique(project,user,role,data);
   if(operation==='rate')return ratePage(project,user,role,data);
   throw fault(404,'Unsupported project operation.');
  }
 };
}
