const fault=(status,message)=>Object.assign(new Error(message),{status});
const uuid=()=>crypto.randomUUID();
const writers=['owner','steward','contributor','reviewer'];
const field=(value,max,label,optional=false)=>{
 if(typeof value!=='string'||value.length>max||(!optional&&!value.trim()))throw fault(400,'Enter a valid '+label+'.');
 return value;
};
export function anchoredQuote(page,anchor,max=4000){
 if(!anchor||!Number.isInteger(anchor.version)||anchor.version!==page.version)throw fault(409,'The page changed. Select a passage on the current revision.');
 const quote=field(anchor.quote,max,'exact passage');
 const start=Number.isInteger(anchor.start)?anchor.start:page.body.indexOf(quote);
 if(start<0||page.body.slice(start,start+quote.length)!==quote||
   (!Number.isInteger(anchor.start)&&page.body.indexOf(quote,start+1)!==-1))
  throw fault(409,'Select exact wording that occurs once in the current revision.');
 const end=start+quote.length,from=Math.max(0,start-160),to=Math.min(page.body.length,end+160);
 return {version:page.version,quote,start,end,leading:page.body.slice(from,start),trailing:page.body.slice(end,to)};
}
export const anchorInsert=(db,critique,project,page,anchor)=>db.stmt(
 'INSERT INTO studio_critique_anchors(critique,project,page,original) VALUES (?,?,?,?)',critique,project,page,JSON.stringify(anchor));
export async function enrichStudioReview(db,project,critiques,member,pages){
 if(!member)return {critiques,suggestions:[]};
 const [anchors,suggestions]=await Promise.all([
  db.all('SELECT critique,original,current FROM studio_critique_anchors WHERE project=?',project),
  db.all(`SELECT s.id,s.page,s.version,s.note,s.ai,s.created,a.name AS authorName,a.handle AS authorHandle,
   e.ordinal,e.start_offset AS start,e.end_offset AS end,e.quote,e.replacement,e.decision,e.decided_version AS decidedVersion
   FROM studio_suggestions s JOIN accounts a ON a.id=s.author JOIN studio_suggestion_edits e ON e.suggestion=s.id
   WHERE s.project=? ORDER BY s.created DESC,s.id,e.ordinal`,project)
 ]);
 const byId=new Map(anchors.map(anchor=>[anchor.critique,anchor]));
 const groups=new Map(),visible=new Set(pages.map(page=>page.id));
 for(const {ordinal,start,end,quote,replacement,decision,decidedVersion,...suggestion} of suggestions){
  if(!visible.has(suggestion.page))continue;
  if(!groups.has(suggestion.id))groups.set(suggestion.id,{...suggestion,edits:[]});
  groups.get(suggestion.id).edits.push({ordinal,start,end,quote,replacement,decision,decidedVersion});
 }
 return {critiques:critiques.map(critique=>{
  const anchor=byId.get(critique.id);
  return anchor?{...critique,anchor:JSON.parse(anchor.original),reanchor:anchor.current?JSON.parse(anchor.current):null}:critique;
 }),suggestions:[...groups.values()]};
}

export async function revisionWorkflow(db,{project,user,role,pageView,operation,data,guard='1',guardValues=[],notice}){
 if(!writers.includes(role)||project.archived)throw fault(403,'Your project role cannot revise or review this page.');
 if(operation==='publish-revision')return publishRevision(db,{project,user,pageView,data,guard,guardValues,notice});
 const page=await pageView(data.page,project.id);
 if(!page||page.status!=='published')throw fault(404,'This page is unavailable.');
 if(operation==='reanchor-critique'){
  if(page.author!==user.id)throw fault(403,'Only the page author can relink a critique.');
  const anchor=anchoredQuote(page,data.anchor);
  const result=await db.run(`UPDATE studio_critique_anchors SET current=? WHERE project=? AND page=? AND critique=?
   AND EXISTS(SELECT 1 FROM pages WHERE id=? AND version=?) AND ${guard}`,
   JSON.stringify(anchor),project.id,page.id,String(data.critique||''),page.id,page.version,...guardValues);
  if(!result.meta.changes)throw fault(409,'This critique or page revision changed.');
  return {ok:true};
 }
 if(operation==='suggest-edits'){
  if(page.author===user.id)throw fault(403,'Open your revision to edit your own text.');
  if(!Array.isArray(data.edits)||!data.edits.length||data.edits.length>8||typeof data.ai!=='boolean')
   throw fault(400,'Add one to eight edits and declare whether they used AI.');
  const edits=data.edits.map(edit=>{
   const range=anchoredQuote(page,edit);
   const replacement=field(edit.replacement,6000,'replacement text',true);
   if(range.quote===replacement)throw fault(400,'Enter a change to the original text.');
   return {...range,replacement};
  }).sort((a,b)=>a.start-b.start);
  if(edits.some((edit,i)=>i&&edits[i-1].end>edit.start))throw fault(400,'Choose passages that do not overlap.');
  const id=uuid();
  const create=db.stmt(`INSERT INTO studio_suggestions SELECT ?,?,?,?,?,?,?,? WHERE
   EXISTS(SELECT 1 FROM pages WHERE id=? AND version=? AND status='published') AND ${guard}`,
   id,project.id,page.id,user.id,page.version,field(data.note??'',3000,'suggestion note',true),Number(data.ai),Date.now(),
   page.id,page.version,...guardValues);
  const changes=edits.map((edit,i)=>db.stmt(`INSERT INTO studio_suggestion_edits(suggestion,ordinal,start_offset,end_offset,quote,replacement)
   SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM studio_suggestions WHERE id=?)`,id,i,edit.start,edit.end,edit.quote,edit.replacement,id));
  const activity=notice?.({type:'proposal',page:page.id,suggestion:id,author:page.author});
  const [created]=await db.batch([create,...changes,...(activity?[activity]:[])]);
  if(!created.meta.changes)throw fault(409,'The page changed before the edit was proposed.');
  return {id};
 }
 if(operation!=='open-revision')throw fault(404,'Revision action unavailable.');
 if(page.author!==user.id)throw fault(403,'Only the author can create a revision of this page.');
 const id=uuid(),metadata=page.metadata||'{}';
 await db.batch([
  db.stmt(`INSERT OR IGNORE INTO drafts(id,project,owner,parent,revision_of,title,body,version,updated,metadata)
   SELECT ?,project,author,parent,id,title,body,1,?,? FROM pages WHERE id=? AND version=? AND status='published' AND ${guard}
   AND NOT EXISTS(SELECT 1 FROM drafts WHERE project=? AND owner=? AND revision_of=?)`,
   id,Date.now(),metadata,page.id,page.version,...guardValues,project.id,user.id,page.id),
  db.stmt('INSERT INTO studio_revision_bases SELECT id,? FROM drafts WHERE id=?',page.version,id)
 ]);
 const existing=await db.get(`SELECT d.id,b.version AS base FROM drafts d JOIN studio_revision_bases b ON b.draft=d.id
  WHERE d.project=? AND d.owner=? AND d.revision_of=?`,project.id,user.id,page.id);
 if(!existing)throw fault(409,'The page changed. Open its current revision.');
 return existing;
}

async function publishRevision(db,{project,user,pageView,data,guard,guardValues,notice}){
 const draft=await db.get(`SELECT d.*,b.version AS base FROM drafts d JOIN studio_revision_bases b ON b.draft=d.id
  WHERE d.id=? AND d.project=? AND d.owner=?`,String(data.id||''),project.id,user.id);
 if(!draft)throw fault(404,'Revision draft unavailable.');
 if(data.version!==draft.version)throw fault(409,'This draft changed. Reload before publishing.');
 const page=await pageView(draft.revision_of,project.id);
 if(!page||page.author!==user.id||page.status!=='published'||page.version!==draft.base)
  throw fault(409,'A newer page revision exists. Download your recovery copy before starting a new revision.');
 if(!draft.title.trim()||!draft.body.trim())throw fault(400,'Add a title and body before publishing.');
 const {subtitle='',teaser='',image='',alt='',aiUsed=false,aiInserted=false,reviewDecisions=[]}=JSON.parse(draft.metadata);
 if(image&&!alt.trim())throw fault(400,'Add an illustration description.');
 const edits=await db.all(`SELECT s.id,s.author,s.ai,e.ordinal,e.decision,e.quote,e.replacement FROM studio_suggestions s
  JOIN studio_suggestion_edits e ON e.suggestion=s.id WHERE s.project=? AND s.page=? AND s.version=?`,project.id,page.id,page.version);
 const available=new Map(edits.map(edit=>[edit.id+':'+edit.ordinal,edit]));
 const decisions=reviewDecisions.map(record=>{
  const edit=available.get(record.id+':'+record.index);
  if(!edit||edit.decision!=='pending')throw fault(409,'One of the suggested edits changed. Reopen the review before publishing.');
  return {edit,decision:record.decision};
 });
 const used=decisions.some(({edit,decision})=>edit.ai&&decision==='accept');
 const next=page.version+1,id=uuid(),metadata=JSON.stringify({subtitle,teaser,image,alt,aiUsed:aiUsed||aiInserted||used,aiInserted:aiInserted||used});
 const claim=db.stmt(`INSERT OR IGNORE INTO studio_page_versions SELECT ?,id,version,title,body,metadata,? FROM pages
  WHERE id=? AND author=? AND version=? AND status='published' AND EXISTS(SELECT 1 FROM drafts WHERE id=? AND version=?) AND ${guard}`,
  id,Date.now(),page.id,user.id,page.version,draft.id,draft.version,...guardValues);
 const after=[db.stmt(`UPDATE pages SET title=?,body=?,metadata=?,version=? WHERE id=? AND EXISTS(SELECT 1 FROM studio_page_versions WHERE id=?)`,
  draft.title,draft.body,metadata,next,page.id,id),
  ...decisions.map(({edit,decision})=>db.stmt(`UPDATE studio_suggestion_edits SET decision=?,decided_version=?
   WHERE suggestion=? AND ordinal=? AND decision='pending' AND EXISTS(SELECT 1 FROM studio_page_versions WHERE id=?)`,
   decision,next,edit.id,edit.ordinal,id)),
  db.stmt('DELETE FROM drafts WHERE id=? AND EXISTS(SELECT 1 FROM studio_page_versions WHERE id=?)',draft.id,id)];
 if(notice)for(const [suggestion,entry] of new Map(decisions.map(({edit})=>[edit.id,edit]))){
  const activity=notice({type:'decision',page:page.id,suggestion,author:entry.author,snapshot:id});
  if(activity)after.push(activity);
 }
 const [saved]=await db.batch([claim,...after]);
 if(!saved.meta.changes)throw fault(409,'The page or draft changed. Your revision remains a draft.');
 return {ok:true,page:page.id,version:next};
}
