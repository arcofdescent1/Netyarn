'use strict';

const {DatabaseSync}=require('node:sqlite');
const {randomUUID,randomBytes,createHash,scrypt,timingSafeEqual}=require('node:crypto');
const {promisify}=require('node:util');
const {createSharedCommunity}=require('./shared-community.cjs');
const {createAccountSecurity}=require('./account-security.cjs');
const {createAccountMail}=require('./account-mail.cjs');
const fs=require('node:fs');
const path=require('node:path');

const derive=promisify(scrypt);
const cookieName='netyarn_session';
const ttl=7*24*60*60*1000;
const roles=['reader','reviewer','contributor','steward'];
const kinds=['Branching story','Draft workshop','Picture book'];
const audiences=['Personal','Invite only','Group','Guild','Public'];
const communityAudiences=['Group','Guild'];
const fault=(status,message)=>Object.assign(new Error(message),{status});
const editionReminderDelay=24*60*60*1000;
const {createSharedBridges}=require('./shared-bridges.cjs');
const {createSharedMessaging}=require('./shared-messaging.cjs');
const digest=value=>createHash('sha256').update(value).digest('hex');
const uuid=()=>randomUUID();
function field(value,label,max,optional=false){
 if(typeof value!=='string'||value.length>max||(!optional&&!value.trim()))throw fault(400,'Enter a valid '+label+'.');
 return value.trim();
}
function choice(value,values,label){
 if(!values.includes(value))throw fault(400,'Choose a valid '+label+'.');
 return value;
}
function draftText(value,label,max){
 if(typeof value!=='string'||value.length>max)throw fault(400,'Enter a valid '+label+'.');
 return value;
}
function handleOf(value){
 const handle=field(value,'handle',30).toLowerCase();
 if(!/^[a-z0-9][a-z0-9_-]{2,29}$/.test(handle))throw fault(400,'Use 3–30 letters, numbers, hyphens, or underscores for your handle.');
 return handle;
}
function publicAccount(row){return {id:row.id,handle:row.handle,name:row.name};}
function sessionToken(request){
 const raw=(request.headers.cookie||'').split(';').map(part=>part.trim()).find(part=>part.startsWith(cookieName+'='))?.slice(cookieName.length+1);
 return /^[a-f0-9]{64}$/.test(raw||'')?digest(raw):null;
}

function createSharedApi({filename,origin,requestBytes,sendJson,deliver=async()=>{throw Error('Account delivery is unconfigured.');}}){
 if(filename!==':memory:')fs.mkdirSync(path.dirname(filename),{recursive:true});
 const db=new DatabaseSync(filename,{enableForeignKeyConstraints:true});
 if(filename!==':memory:')db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
 db.exec(`
 CREATE TABLE IF NOT EXISTS accounts(id TEXT PRIMARY KEY,handle TEXT UNIQUE NOT NULL,name TEXT NOT NULL,salt TEXT NOT NULL,secret TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS private_account_names(account TEXT PRIMARY KEY REFERENCES accounts(id),real_name TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts(id),expires INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES accounts(id),title TEXT NOT NULL,kind TEXT NOT NULL,audience TEXT NOT NULL,summary TEXT NOT NULL,created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS members(project TEXT NOT NULL REFERENCES projects(id),account TEXT NOT NULL REFERENCES accounts(id),role TEXT NOT NULL,PRIMARY KEY(project,account));
 CREATE TABLE IF NOT EXISTS invitations(id TEXT PRIMARY KEY,project TEXT NOT NULL REFERENCES projects(id),recipient TEXT NOT NULL REFERENCES accounts(id),role TEXT NOT NULL,UNIQUE(project,recipient));
 CREATE TABLE IF NOT EXISTS pages(id TEXT PRIMARY KEY,project TEXT NOT NULL REFERENCES projects(id),parent TEXT REFERENCES pages(id),author TEXT NOT NULL REFERENCES accounts(id),title TEXT NOT NULL,body TEXT NOT NULL,status TEXT NOT NULL,hidden INTEGER NOT NULL DEFAULT 0,note TEXT NOT NULL DEFAULT '',version INTEGER NOT NULL DEFAULT 1,created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS drafts(id TEXT PRIMARY KEY,project TEXT NOT NULL REFERENCES projects(id),owner TEXT NOT NULL REFERENCES accounts(id),parent TEXT REFERENCES pages(id),revision_of TEXT REFERENCES pages(id),title TEXT NOT NULL,body TEXT NOT NULL,version INTEGER NOT NULL,updated INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS draft_checkpoints(id TEXT PRIMARY KEY,draft TEXT NOT NULL REFERENCES drafts(id) ON DELETE CASCADE,label TEXT NOT NULL,contents TEXT NOT NULL,created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS critiques(id TEXT PRIMARY KEY,project TEXT NOT NULL REFERENCES projects(id),page TEXT NOT NULL REFERENCES pages(id),author TEXT NOT NULL REFERENCES accounts(id),body TEXT NOT NULL,created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY,project TEXT NOT NULL REFERENCES projects(id),page TEXT NOT NULL REFERENCES pages(id),reporter TEXT NOT NULL REFERENCES accounts(id),reason TEXT NOT NULL,status TEXT NOT NULL,outcome TEXT NOT NULL DEFAULT '',reviewer TEXT REFERENCES accounts(id),created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS decisions(id TEXT PRIMARY KEY,project TEXT NOT NULL REFERENCES projects(id),page TEXT NOT NULL REFERENCES pages(id),actor TEXT NOT NULL REFERENCES accounts(id),author TEXT NOT NULL REFERENCES accounts(id),action TEXT NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL,appeal TEXT,appeal_status TEXT,response TEXT,appeal_actor TEXT REFERENCES accounts(id));
 CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY,sender TEXT NOT NULL REFERENCES accounts(id),recipient TEXT REFERENCES accounts(id),project TEXT REFERENCES projects(id),body TEXT NOT NULL,created INTEGER NOT NULL,read_at INTEGER);
 CREATE TABLE IF NOT EXISTS project_follows(account TEXT NOT NULL REFERENCES accounts(id),project TEXT NOT NULL REFERENCES projects(id),PRIMARY KEY(account,project));
 CREATE TABLE IF NOT EXISTS public_reader_feedback(critique TEXT PRIMARY KEY REFERENCES critiques(id),page_revision INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS author_follows(follower TEXT NOT NULL REFERENCES accounts(id),author TEXT NOT NULL REFERENCES accounts(id),PRIMARY KEY(follower,author));
 CREATE TABLE IF NOT EXISTS shared_page_ratings(page TEXT NOT NULL REFERENCES pages(id),account TEXT NOT NULL REFERENCES accounts(id),stars INTEGER NOT NULL CHECK(stars BETWEEN 1 AND 5),PRIMARY KEY(page,account));
 CREATE TABLE IF NOT EXISTS publication_permissions(page TEXT PRIMARY KEY REFERENCES pages(id),version INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS edition_approval_requests(project TEXT NOT NULL REFERENCES projects(id),page TEXT NOT NULL REFERENCES pages(id),revision INTEGER NOT NULL,recipient TEXT NOT NULL REFERENCES accounts(id),sender TEXT NOT NULL REFERENCES accounts(id),created INTEGER NOT NULL,read_at INTEGER,resolved_at INTEGER,PRIMARY KEY(page,revision));
 CREATE INDEX IF NOT EXISTS edition_approval_inbox ON edition_approval_requests(recipient,created DESC);
 CREATE TABLE IF NOT EXISTS shared_metatags(entity TEXT NOT NULL CHECK(entity IN ('profile','project','community')),entity_id TEXT NOT NULL,facet TEXT NOT NULL,tag TEXT NOT NULL,PRIMARY KEY(entity,entity_id,facet,tag));
 CREATE INDEX IF NOT EXISTS shared_metatag_discovery ON shared_metatags(facet,tag,entity);
 CREATE TABLE IF NOT EXISTS shared_editions(id TEXT PRIMARY KEY,project TEXT NOT NULL REFERENCES projects(id),title TEXT NOT NULL,contents TEXT NOT NULL,created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS edition_waiting_pages(edition TEXT NOT NULL REFERENCES shared_editions(id),page TEXT NOT NULL REFERENCES pages(id),revision INTEGER NOT NULL,PRIMARY KEY(edition,page));
 CREATE INDEX IF NOT EXISTS edition_waiting_by_page ON edition_waiting_pages(page,revision);
 CREATE TABLE IF NOT EXISTS edition_ready_notices(edition TEXT PRIMARY KEY REFERENCES shared_editions(id),recipient TEXT NOT NULL REFERENCES accounts(id),created INTEGER NOT NULL,read_at INTEGER);
 CREATE INDEX IF NOT EXISTS edition_ready_inbox ON edition_ready_notices(recipient,created DESC);
 CREATE TABLE IF NOT EXISTS shared_outreach_sends(sender TEXT NOT NULL REFERENCES accounts(id),request TEXT NOT NULL,message TEXT NOT NULL,PRIMARY KEY(sender,request));
 CREATE TABLE IF NOT EXISTS shared_edition_publications(edition TEXT PRIMARY KEY REFERENCES shared_editions(id),audience TEXT NOT NULL CHECK(audience IN ('project','public')),published INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS pages_project ON pages(project,created);
 CREATE INDEX IF NOT EXISTS drafts_owner ON drafts(owner,project);
 CREATE INDEX IF NOT EXISTS messages_recipient ON messages(recipient,created);
 CREATE INDEX IF NOT EXISTS messages_sender ON messages(sender,created);
 CREATE INDEX IF NOT EXISTS messages_project ON messages(project,created);
 `);
 if(!db.prepare('PRAGMA table_info(critiques)').all().some(column=>column.name==='parent')){
  db.exec('ALTER TABLE critiques ADD COLUMN parent TEXT REFERENCES critiques(id)');
 }
 for(const table of ['drafts','pages']){
  if(!db.prepare('PRAGMA table_info('+table+')').all().some(column=>column.name==='metadata')){
   db.exec("ALTER TABLE "+table+" ADD COLUMN metadata TEXT NOT NULL DEFAULT '{}'");
  }
 }
 const get=(sql,...values)=>db.prepare(sql).get(...values);
 const all=(sql,...values)=>db.prepare(sql).all(...values);
 const run=(sql,...values)=>db.prepare(sql).run(...values);
 function transaction(fn){
  db.exec('BEGIN IMMEDIATE');
  try{const result=fn();db.exec('COMMIT');return result;}
  catch(error){db.exec('ROLLBACK');throw error;}
 }
 transaction(()=>{
  const permissionColumns=new Set(all('PRAGMA table_info(publication_permissions)').map(column=>column.name));
  if(!permissionColumns.has('approval'))db.exec('ALTER TABLE publication_permissions ADD COLUMN approval TEXT');
  if(!permissionColumns.has('byline'))db.exec('ALTER TABLE publication_permissions ADD COLUMN byline TEXT');
  if(!permissionColumns.has('guild'))db.exec('ALTER TABLE publication_permissions ADD COLUMN guild TEXT');
  const editionColumns=new Set(all('PRAGMA table_info(shared_editions)').map(column=>column.name));
  if(!editionColumns.has('series'))db.exec('ALTER TABLE shared_editions ADD COLUMN series TEXT REFERENCES shared_editions(id)');
  if(!editionColumns.has('version'))db.exec('ALTER TABLE shared_editions ADD COLUMN version INTEGER NOT NULL DEFAULT 1');
  if(!editionColumns.has('change_note'))db.exec("ALTER TABLE shared_editions ADD COLUMN change_note TEXT NOT NULL DEFAULT ''");
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS shared_edition_versions ON shared_editions(project,COALESCE(series,id),version)');
 });
 const bridges=createSharedBridges({db,get,all,run,transaction,field,choice,handleOf,fault,throttle});
 const community=createSharedCommunity({db,get,all,run,transaction,field,choice,handleOf,fault,metatags,replaceMetatags});
 if(!all('PRAGMA table_info(projects)').some(column=>column.name==='space_id')){
  db.exec('ALTER TABLE projects ADD COLUMN space_id TEXT REFERENCES community_spaces(id)');
 }
 const tagFacets={project:['genre','theme','trope'],profile:['genre','interest','role','specialty'],community:['genre','interest','specialty']};
 function metatags(entity,id){
  return all('SELECT facet,tag FROM shared_metatags WHERE entity=? AND entity_id=? ORDER BY facet,tag',entity,id);
 }
 function replaceMetatags(entity,id,values){
  const tags=tagFacets[entity].flatMap(facet=>{
   const source=field(values[facet]??'',facet+' tags',400,true);
   const entries=[...new Set(source.split(',').map(tag=>tag.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()).filter(Boolean))];
   if(entries.length>8||entries.some(tag=>tag.length>36||!/^[\p{L}\p{N}]/u.test(tag)||!/^[\p{L}\p{M}\p{N} &+.'’/_-]+$/u.test(tag)))
    throw fault(400,'Use up to eight '+facet+' tags, each up to 36 characters.');
   return entries.map(tag=>[facet,tag]);
  });
  run('DELETE FROM shared_metatags WHERE entity=? AND entity_id=?',entity,id);
  for(const [facet,tag] of tags)run('INSERT INTO shared_metatags VALUES (?,?,?,?)',entity,id,facet,tag);
 }
 const messaging=createSharedMessaging({db,get,all,run,transaction,field,choice,handleOf,fault,communityRole,accessFor,throttle});
 function communityRole(space,userId){
  if(!space)return null;
  if(space.owner===userId)return 'owner';
  return get('SELECT role FROM community_members WHERE space=? AND account=?',space.id,userId)?.role||null;
 }
 function communityForProject(audience,spaceId,user){
  if(!communityAudiences.includes(audience))return null;
  const space=get('SELECT * FROM community_spaces WHERE id=? AND kind=?',field(spaceId,'community',36),audience);
  if(!space||space.archived||!communityRole(space,user.id))throw fault(403,'Choose an active community you belong to.');
  return space.id;
 }
 function availableCommunities(user){
  return all(`SELECT id,kind,title FROM community_spaces s WHERE s.kind IN ('Group','Guild') AND s.archived=0
   AND (s.owner=? OR EXISTS(SELECT 1 FROM community_members m WHERE m.space=s.id AND m.account=?)) ORDER BY title`,user.id,user.id);
 }
 const attempts=new Map();
 function throttle(key,limit){
  const now=Date.now();
  if(attempts.size>1000)for(const [k,v] of attempts)if(v.until<=now)attempts.delete(k);
  const previous=attempts.get(key);
  if(previous?.until>now&&previous.count>=limit)throw fault(429,'Too many attempts. Wait a few minutes and try again.');
  attempts.set(key,previous?.until>now?{...previous,count:previous.count+1}:{until:now+5*60*1000,count:1});
 }
 function account(request){
  const key=sessionToken(request);
  return key?get('SELECT a.* FROM sessions s JOIN accounts a ON s.account=a.id WHERE s.token=? AND s.expires>?',key,Date.now()):null;
 }
 function issueSession(request,response,id){
  const raw=randomBytes(32).toString('hex'),key=sessionToken(request);
  transaction(()=>{
   run('DELETE FROM sessions WHERE expires<=? OR token=?',Date.now(),key);
   run('INSERT INTO sessions VALUES (?,?,?)',digest(raw),id,Date.now()+ttl);
  });
  response.setHeader('Set-Cookie',cookieName+'='+raw+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+ttl/1000+(origin.startsWith('https:')?'; Secure':''));
 }
 async function body(request){
  if(!/^application\/json(?:;|$)/i.test(request.headers['content-type']||''))throw fault(415,'Send JSON.');
  let parsed;
  try{parsed=JSON.parse((await requestBytes(request,512*1024)).toString('utf8'));}
  catch(error){if(error.status)throw error;throw fault(400,'Invalid JSON.');}
  if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw fault(400,'Send a JSON object.');
  return parsed;
 }
 function requireRole(access,allowed){
  if(!allowed.includes(access.role))throw fault(403,'Your project role cannot do that.');
 }
 function accessFor(id,user){
  const project=get('SELECT * FROM projects WHERE id=?',id);
  if(!project)throw fault(404,'Project unavailable.');
  const explicit=get('SELECT role FROM members WHERE project=? AND account=?',id,user.id)?.role;
  const space=project.space_id?get('SELECT * FROM community_spaces WHERE id=? AND kind=?',project.space_id,project.audience):null;
  const linked=communityRole(space,user.id);
  const role=project.owner===user.id?'owner':communityAudiences.includes(project.audience)?
   (linked?(explicit||'contributor'):null):explicit;
  if(!role&&(project.audience!=='Public'||!get("SELECT 1 FROM pages WHERE project=? AND parent IS NULL AND status='published' AND hidden=0",id)))throw fault(404,'Project unavailable.');
  return {project,role:role||'visitor',staff:role==='owner'||role==='steward',member:!!role,space,archived:Boolean(space?.archived)};
 }
 function projectPage(id,project){
  const item=get('SELECT * FROM pages WHERE id=? AND project=?',id,project.id);
  if(!item)throw fault(404,'Page unavailable.');
  return item;
 }
 function publishedLineage(page,project,ignorePageVisibility=false){
  if(!page)return false;
  if(!ignorePageVisibility&&(page.status!=='published'||page.hidden))return false;
  const chain=get(`WITH RECURSIVE ancestors(id,parent,status,hidden) AS (
   SELECT id,parent,status,hidden FROM pages WHERE id=? AND project=?
   UNION ALL SELECT p.id,p.parent,p.status,p.hidden FROM pages p JOIN ancestors a ON p.id=a.parent WHERE p.project=?
  ) SELECT COUNT(*) AS blocked FROM ancestors WHERE status<>'published' OR hidden=1`,page.parent,project.id,project.id);
  return chain.blocked===0;
 }
 function publicStory(id){
  const project=get("SELECT id,title,kind,summary FROM projects WHERE id=? AND audience='Public'",id);
  const seed=project&&get("SELECT * FROM pages WHERE project=? AND parent IS NULL AND status='published' AND hidden=0",id);
  if(!seed)throw fault(404,'This public story is unavailable.');
  return {project,seed};
 }
 function readPublicStory(id,requested,user){
  const {project,seed}=publicStory(id);
  const requestedPage=requested&&get('SELECT * FROM pages WHERE id=? AND project=?',requested,id);
  const unavailable=Boolean(requested&&!publishedLineage(requestedPage,project));
  const page=requestedPage&&!unavailable?requestedPage:seed;
  const path=all(`WITH RECURSIVE branch(id,parent,title,depth) AS (
   SELECT id,parent,title,0 FROM pages WHERE id=? AND project=?
   UNION ALL SELECT p.id,p.parent,p.title,b.depth+1 FROM pages p JOIN branch b ON p.id=b.parent WHERE p.project=?
  ) SELECT id,title FROM branch ORDER BY depth DESC`,page.id,id,id);
  const author=get('SELECT name,handle FROM accounts WHERE id=?',page.author);
  const {subtitle='',image='',alt='',aiUsed=false,aiInserted=false}=JSON.parse(page.metadata);
  const children=all(`SELECT p.id,p.title,json_extract(p.metadata,'$.teaser') teaser,a.name authorName
   FROM pages p JOIN accounts a ON a.id=p.author WHERE p.project=? AND p.parent=? AND p.status='published' AND p.hidden=0 ORDER BY p.created,p.id`,id,page.id);
  const feedback=all(`SELECT c.id,c.body,a.name,a.handle FROM critiques c
   JOIN public_reader_feedback f ON f.critique=c.id JOIN accounts a ON a.id=c.author
   WHERE c.project=? AND c.page=? AND f.page_revision=? ORDER BY c.created DESC LIMIT 30`,id,page.id,page.version);
  return {project,page:{id:page.id,title:page.title,body:page.body,version:page.version,subtitle,image,alt,aiUsed,aiInserted,authorName:author.name,authorHandle:author.handle},
   path,children,feedback,unavailable,following:Boolean(user&&get('SELECT 1 FROM project_follows WHERE account=? AND project=?',user.id,id))};
 }
 function auditNotice(decision,access,user){
  return access.staff||decision.author===user.id;
 }
 function draftMetadata(data,existing){
  const previous=existing?JSON.parse(existing.metadata):{};
  const metadata={};
  for(const [key,limit] of [['subtitle',180],['teaser',1200],['notes',20000],['alt',300],['stage',30],['aiVoiceSample',6000],['aiBible',16000]]){
   if(Object.hasOwn(data,key))metadata[key]=draftText(data[key],key,limit);
   else if(Object.hasOwn(previous,key))metadata[key]=previous[key];
  }
  for(const key of ['aiUsed','aiInserted']){
   if(Object.hasOwn(data,key)){
    if(typeof data[key]!=='boolean')throw fault(400,'Invalid AI disclosure.');
    metadata[key]=data[key];
   }else if(Object.hasOwn(previous,key))metadata[key]=previous[key];
  }
  if(Object.hasOwn(data,'scraps')){
   if(!Array.isArray(data.scraps)||data.scraps.length>100||
    data.scraps.some(text=>typeof text!=='string')||data.scraps.join('').length>60000)
    throw fault(400,'The draft can keep up to 100 scraps and 60,000 characters of cut text.');
   metadata.scraps=data.scraps;
  }else if(previous.scraps)metadata.scraps=previous.scraps;
  if(Object.hasOwn(data,'aiResearch')){
   if(!Array.isArray(data.aiResearch)||data.aiResearch.length>20||JSON.stringify(data.aiResearch).length>60000)
    throw fault(400,'Shared draft research is limited to 20 items and 60,000 characters.');
   metadata.aiResearch=data.aiResearch.map(note=>{
    if(!note||!Array.isArray(note.pages)||note.pages.length>100)throw fault(400,'Invalid research note.');
    return {title:field(note.title,'research title',255),pages:note.pages.map(page=>({
     text:draftText(page?.text,'research excerpt',20000),...(Number.isSafeInteger(page?.page)&&page.page>0?{page:page.page}:{})
    }))};
   });
  }else if(previous.aiResearch)metadata.aiResearch=previous.aiResearch;
  if(Object.hasOwn(data,'transcripts')){
   if(!Array.isArray(data.transcripts)||data.transcripts.length>20||JSON.stringify(data.transcripts).length>100000)
    throw fault(400,'This shared draft can store up to 20 transcripts and 100,000 characters.');
   metadata.transcripts=data.transcripts.map(entry=>{
    if(!entry||!Number.isFinite(entry.duration)||entry.duration<0||entry.duration>1800||!Array.isArray(entry.segments))
     throw fault(400,'Invalid transcript.');
    return {id:field(entry.id,'transcript identifier',36),title:draftText(entry.title,'transcript title',255),duration:entry.duration,
     segments:entry.segments.map(segment=>{
      if(!segment||!Number.isFinite(segment.start)||!Number.isFinite(segment.end)||
       segment.start<0||segment.end<segment.start||segment.end>entry.duration)
       throw fault(400,'Invalid transcript timestamp.');
      return {start:segment.start,end:segment.end,speaker:draftText(segment.speaker,'speaker name',150),
       text:draftText(segment.text,'transcript segment',12000),selected:segment.selected===true};
     })};
   });
  }else if(previous.transcripts)metadata.transcripts=previous.transcripts;
  if(Object.hasOwn(data,'image')){
   metadata.image='';
   if(data.image!==''){
    const match=typeof data.image==='string'&&data.image.length<=328000&&
     data.image.match(/^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
    if(!match)throw fault(400,'Choose a PNG, JPEG, GIF, or WebP illustration under 240 KB.');
    const bytes=Buffer.from(match[2],'base64');
    const valid={png:bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a',jpeg:bytes.subarray(0,3).toString('hex')==='ffd8ff',
     gif:/^GIF8[79]a$/.test(bytes.toString('ascii',0,6)),webp:bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'};
    if(bytes.length>240*1024||!valid[match[1]])throw fault(400,'The illustration format or size is invalid.');
    metadata.image=data.image;
   }
  }else if(previous.image)metadata.image=previous.image;
  return metadata;
 }
 function sharedCheckpoint(draft){
  return {title:draft.title,body:draft.body,...JSON.parse(draft.metadata)};
 }
 function insertCheckpoint(id,label,contents){
  if(get('SELECT COUNT(*) AS total FROM draft_checkpoints WHERE draft=?',id).total>=100){
   throw fault(409,'This draft has reached its checkpoint limit. Download a copy before starting a new draft.');
  }
  const entry={id:uuid(),label,created:Date.now()};
  run('INSERT INTO draft_checkpoints VALUES (?,?,?,?,?)',entry.id,id,label,JSON.stringify(contents),entry.created);
  return entry;
 }
 function draftCheckpoints(id){return all('SELECT id,label,created FROM draft_checkpoints WHERE draft=? ORDER BY created DESC,rowid DESC',id);}
 function validEditionCredit(credit,access){
  return Boolean(credit?.approval&&credit.byline&&(!credit.guild||credit.guild===access.space?.id&&access.space.kind==='Guild'));
 }
 function approvedEditionPath(edition,access){
  const path=JSON.parse(edition.contents);
  let parent=null;
  for(const item of path){
   const page=get('SELECT parent,status,hidden,version FROM pages WHERE id=? AND project=?',item.id,access.project.id);
   const credit=get('SELECT * FROM publication_permissions WHERE page=? AND version=?',item.id,item.revision);
   if(!page||page.parent!==parent||page.hidden||page.status!=='published'||page.version!==item.revision||
      !item.approval||!validEditionCredit(credit,access)||credit.approval!==item.approval)return null;
   parent=item.id;
  }
  return path.length?path:null;
 }
 function outreachGroups(access,user){
  const project=access.project;
  if(access.archived||!['owner','steward','contributor'].includes(access.role))return [];
  const root=get("SELECT id FROM pages WHERE project=? AND parent IS NULL AND status='published' AND hidden=0",project.id);
  if(!root)return [];
  return all(`SELECT s.id,s.title FROM community_spaces s WHERE s.kind IN ('Guild','Group') AND s.archived=0
   AND (?='Public' OR s.id=?) AND (s.owner=? OR EXISTS(SELECT 1 FROM community_members m WHERE m.space=s.id AND m.account=?))
   ORDER BY s.title`,project.audience,project.space_id,user.id,user.id);
 }
 function projectDetail(access,user){
  const {project,role,staff,member}=access;
  const pages=all('SELECT p.*,a.name authorName,a.handle authorHandle FROM pages p JOIN accounts a ON a.id=p.author WHERE p.project=? ORDER BY p.created,p.id',project.id);
  const byId=new Map(pages.map(page=>[page.id,page]));
  const ratings=new Map(all(`SELECT r.page,ROUND(AVG(r.stars),1) average,COUNT(*) count,
   MAX(CASE WHEN r.account=? THEN r.stars ELSE 0 END) mine FROM shared_page_ratings r JOIN pages p ON p.id=r.page
   WHERE p.project=? GROUP BY r.page`,user.id,project.id).map(item=>[item.page,item]));
  const allowed=new Map(all('SELECT x.* FROM publication_permissions x JOIN pages p ON p.id=x.page WHERE p.project=?',project.id)
   .filter(item=>validEditionCredit(item,access)).map(item=>[item.page,item]));
  const visible=new Map();
  function visiblePage(page){
   if(visible.has(page.id))return visible.get(page.id);
   const parent=byId.get(page.parent);
   const show=!page.hidden&&page.status==='published'&&(!parent||visiblePage(parent));
   visible.set(page.id,show);return show;
  }
  const readable=pages.filter(page=>staff||page.author===user.id||visiblePage(page)).map(({metadata,...page})=>
   ({...page,...JSON.parse(metadata),rating:ratings.get(page.id)||{average:0,count:0,mine:0},
    editionAllowed:allowed.get(page.id)?.version===page.version,editionCredit:(staff||page.author===user.id)&&allowed.get(page.id)?.version===page.version?allowed.get(page.id).byline:null,note:staff||page.author===user.id?page.note:''}));
  const drafts=all('SELECT * FROM drafts WHERE project=? AND owner=? ORDER BY updated DESC',project.id,user.id).map(({metadata,...draft})=>
   ({...draft,...JSON.parse(metadata),checkpoints:draftCheckpoints(draft.id)}));
  const members=staff?all('SELECT a.id,a.name,a.handle,m.role FROM members m JOIN accounts a ON a.id=m.account WHERE project=? ORDER BY a.name',project.id):[];
  const reports=all(`SELECT r.*,a.name reviewerName,a.handle reviewerHandle FROM reports r LEFT JOIN accounts a ON a.id=r.reviewer
   WHERE project=? ORDER BY r.created DESC`,project.id).filter(r=>staff||r.reporter===user.id);
  const decisions=all(`SELECT d.*,a.name actorName,a.handle actorHandle,r.name appealActorName,r.handle appealActorHandle FROM decisions d
   JOIN accounts a ON a.id=d.actor LEFT JOIN accounts r ON r.id=d.appeal_actor WHERE project=? ORDER BY d.created DESC`,project.id).filter(d=>auditNotice(d,access,user));
  const chat=member?all('SELECT m.*,a.name senderName,a.handle senderHandle FROM messages m JOIN accounts a ON a.id=m.sender WHERE m.project=? ORDER BY m.created,m.id',project.id):[];
  const visibleIds=new Set(readable.filter(page=>!page.hidden).map(page=>page.id));
  const critiques=all('SELECT c.*,a.name authorName,a.handle authorHandle FROM critiques c JOIN accounts a ON a.id=c.author WHERE c.project=? ORDER BY c.created',project.id).filter(c=>visibleIds.has(c.page));
  const invitations=role==='owner'?all('SELECT i.id,i.role,a.handle FROM invitations i JOIN accounts a ON a.id=i.recipient WHERE i.project=?',project.id):[];
  const approvalRequests=staff?new Map(all('SELECT page,revision,created,read_at FROM edition_approval_requests WHERE project=? AND resolved_at IS NULL',project.id)
   .map(row=>[row.page+':'+row.revision,row])):new Map();
  const editions=staff?all(`SELECT e.*,p.audience publicationAudience,p.published publishedAt FROM shared_editions e
   LEFT JOIN shared_edition_publications p ON p.edition=e.id WHERE e.project=? ORDER BY e.created DESC,e.version DESC,e.id`,project.id).map(({contents,...edition})=>{
   const path=JSON.parse(contents);
   const waiting=path.some(item=>item.awaitingCredit);
   const comparison=path.map(item=>{
    const page=byId.get(item.id);
    if(!page||!visiblePage(page))return {status:'unavailable'};
    const credit=allowed.get(item.id);
    let status='approved';
    if(page.version!==item.revision)status='superseded';
    else if(!credit||credit.version!==page.version)status='approval-needed';
    else if(!waiting&&(!item.approval||credit.approval!==item.approval))status='credit-changed';
    const request=approvalRequests.get(page.id+':'+page.version);
    return {id:item.id,title:item.t,revision:item.revision,byline:waiting?(credit?.version===item.revision?credit.byline:'Byline pending'):item.a,status,
     authorName:page.authorName,authorHandle:page.authorHandle,currentRevision:page.version,currentApproved:credit?.version===page.version,
     request:request?{sentAt:request.created,readAt:request.read_at,remindAt:request.created+editionReminderDelay}:null};
   });
   const available=!waiting&&comparison.every(item=>item.status==='approved');
   const ending=comparison.at(-1);
   return {...edition,series:edition.series||edition.id,available,waiting,endPage:ending?.id??null,comparison,
    path:available?path.map(({approval,...item})=>item):[]};
  }):[];
  return {...project,tags:metatags('project',project.id),canOutreach:outreachGroups(access,user).length>0,role,staff,member,archived:access.archived,creditGuild:access.space?.kind==='Guild'&&communityRole(access.space,user.id)?{id:access.space.id,title:access.space.title}:null,pages:readable,drafts,members,reports,decisions,chat,critiques,invitations,editions,
   emailInvitations:role==='owner'?mail.invitations(project.id):[],
   emailPreferences:member||get('SELECT 1 FROM project_follows WHERE account=? AND project=?',user.id,project.id)?mail.preferences(user,project.id):null,
   communities:role==='owner'?availableCommunities(user):[]};
 }
 function completeWaitingEditions(access,item){
  const editions=all(`SELECT e.id,e.contents FROM edition_waiting_pages w JOIN shared_editions e ON e.id=w.edition
   WHERE w.page=? AND w.revision=? AND e.project=?`,item.id,item.version,access.project.id);
  for(const edition of editions){
   const path=JSON.parse(edition.contents),complete=[];
   for(const {awaitingCredit,...entry} of path){
    const page=get('SELECT * FROM pages WHERE id=? AND project=?',entry.id,access.project.id);
    if(!page||page.version!==entry.revision||!publishedLineage(page,access.project))break;
    const credit=get('SELECT * FROM publication_permissions WHERE page=? AND version=?',page.id,page.version);
    if(!validEditionCredit(credit,access))break;
    complete.push({...entry,a:credit.byline,approval:credit.approval});
   }
   if(complete.length!==path.length)continue;
   run('UPDATE shared_editions SET contents=? WHERE id=?',JSON.stringify(complete),edition.id);
   run('DELETE FROM edition_waiting_pages WHERE edition=?',edition.id);
   run('INSERT INTO edition_ready_notices(edition,recipient,created) VALUES(?,?,?) ON CONFLICT(edition) DO NOTHING',
    edition.id,access.project.owner,Date.now());
  }
 }
 function editionApprovalDelivery(access,user,page,reminder=false){
  if(!page||!publishedLineage(page,access.project))return 'unavailable';
  const credit=get('SELECT * FROM publication_permissions WHERE page=? AND version=?',page.id,page.version);
  if(validEditionCredit(credit,access))return 'approved';
  let recipientAccess;
  try{recipientAccess=accessFor(access.project.id,{id:page.author});}
  catch(error){if(error.status!==404)throw error;}
  if(!recipientAccess?.member)return 'unavailable';
  const now=Date.now();
  if(reminder){
   const result=run(`UPDATE edition_approval_requests SET sender=?,created=?,read_at=NULL
    WHERE page=? AND revision=? AND resolved_at IS NULL AND created<=?`,user.id,now,page.id,page.version,now-editionReminderDelay);
   return result.changes?'sent':'waiting';
  }
  const result=run(`INSERT INTO edition_approval_requests(project,page,revision,recipient,sender,created)
   VALUES (?,?,?,?,?,?) ON CONFLICT(page,revision) DO UPDATE SET sender=excluded.sender,created=excluded.created,read_at=NULL,resolved_at=NULL
   WHERE edition_approval_requests.resolved_at IS NOT NULL`,access.project.id,page.id,page.version,page.author,user.id,now);
  return result.changes?'sent':'waiting';
 }
 function updateProject(user,access,operation,data){
  const {project,staff,member}=access;
  if(access.archived&&['draft','restore-draft','submit','review','critique','rate','chat','assemble-edition'].includes(operation)){
   throw fault(409,'This project’s community is archived. Its writing and discussions are read-only.');
  }
  if(operation==='settings'){
   requireRole(access,['owner']);
   const audience=choice(data.audience,audiences,'audience'),spaceId=communityForProject(audience,data.spaceId,user);
   if(audience==='Personal'&&get('SELECT 1 FROM members WHERE project=? LIMIT 1',project.id))throw fault(409,'Remove project members before making it Personal.');
   transaction(()=>{
    run('UPDATE projects SET audience=?,space_id=? WHERE id=?',audience,spaceId,project.id);
    if(audience!=='Public')run("UPDATE shared_edition_publications SET audience='project' WHERE audience='public' AND edition IN (SELECT id FROM shared_editions WHERE project=?)",project.id);
    if(audience==='Personal'||spaceId)run('DELETE FROM invitations WHERE project=?',project.id);
    if(audience==='Personal'||spaceId)mail.invalidate(project.id);
   });
  }else if(operation==='invite'||operation==='withdraw-invite'){
   requireRole(access,['owner']);
   if(operation==='withdraw-invite'){
    run('DELETE FROM invitations WHERE project=? AND id=?',project.id,field(data.id,'invitation',36));
    return {ok:true};
   }
   if(project.audience==='Personal'||project.space_id)throw fault(409,'Manage invitations in the linked community for this audience.');
   const recipient=get('SELECT id FROM accounts WHERE handle=?',handleOf(data.handle));
   if(!recipient)throw fault(404,'Account unavailable.');
   if(recipient.id===project.owner||get('SELECT 1 FROM members WHERE project=? AND account=?',project.id,recipient.id))throw fault(409,'That account already has access.');
   const role=choice(data.role,roles,'role');
   run('INSERT INTO invitations VALUES (?,?,?,?) ON CONFLICT(project,recipient) DO UPDATE SET role=excluded.role',uuid(),project.id,recipient.id,role);
   mail.queue('invites',project,[recipient.id],user.id);
  }else if(operation==='member'){
   requireRole(access,['owner']);
   if(project.audience==='Personal')throw fault(409,'Change the audience before adding members.');
   const recipient=get('SELECT id FROM accounts WHERE handle=?',handleOf(data.handle));
   if(!recipient)throw fault(404,'Account unavailable.');
   if(recipient.id===project.owner)throw fault(400,'Project ownership cannot be changed here.');
   const role=choice(data.role,[...roles,'none'],'role');
   if(project.space_id&&role!=='none'&&!communityRole(get('SELECT * FROM community_spaces WHERE id=?',project.space_id),recipient.id))throw fault(403,'Choose a member of the linked community.');
   transaction(()=>{
    run('DELETE FROM invitations WHERE project=? AND recipient=?',project.id,recipient.id);
    if(role==='none')run('DELETE FROM members WHERE project=? AND account=?',project.id,recipient.id);
    else run('INSERT INTO members VALUES (?,?,?) ON CONFLICT(project,account) DO UPDATE SET role=excluded.role',project.id,recipient.id,role);
   });
  }else if(operation==='checkpoint'){
   const draft=get('SELECT id FROM drafts WHERE id=? AND project=? AND owner=?',field(data.id,'draft',36),project.id,user.id);
   const entry=draft&&get('SELECT label,contents FROM draft_checkpoints WHERE id=? AND draft=?',field(data.checkpoint,'checkpoint',36),draft.id);
   if(!entry)throw fault(404,'Checkpoint unavailable.');
   return {label:entry.label,checkpoint:JSON.parse(entry.contents)};
  }else if(operation==='draft'||operation==='restore-draft'){
   const existing=data.id?get('SELECT * FROM drafts WHERE id=? AND project=? AND owner=?',data.id,project.id,user.id):null;
   if((data.id||operation==='restore-draft')&&!existing)throw fault(404,'Draft unavailable.');
   const revision=existing?existing.revision_of:data.revisionOf;
   if(revision){
    const target=projectPage(revision,project);
    if(target.author!==user.id||!member||target.status!=='revision' ||target.hidden)throw fault(403,'Only the current author can revise this submission.');
   }else requireRole(access,['owner','steward','contributor']);
   const starter=existing&&existing.parent===null&&!existing.revision_of;
   let parent;
   if(starter){
    requireRole(access,['owner']);
    if(get('SELECT 1 FROM pages WHERE project=? AND parent IS NULL',project.id))throw fault(409,'This project already has a first page.');
   }else{
    const parentId=existing?.parent||data.parent;
    parent=projectPage(parentId||(revision&&projectPage(revision,project).parent),project);
    if(revision&&projectPage(revision,project).parent!==parent.id)throw fault(400,'The revision must keep its original parent.');
    if(!publishedLineage(parent,project))throw fault(409,'The parent is unavailable.');
   }
   if(operation==='restore-draft'){
    if(data.version!==existing.version)throw fault(409,'This draft changed. Compare it with the saved version.');
    const checkpoint=get('SELECT contents FROM draft_checkpoints WHERE id=? AND draft=?',data.checkpoint,existing.id);
    if(!checkpoint)throw fault(404,'Checkpoint unavailable.');
    const contents=JSON.parse(checkpoint.contents);
    const before=data.before?{title:draftText(data.before.title,'title',180),
     body:draftText(data.before.body,'draft',60000),...draftMetadata(data.before,existing)}:sharedCheckpoint(existing);
    transaction(()=>{
     insertCheckpoint(existing.id,'Before restore',before);
     run('UPDATE drafts SET title=?,body=?,metadata=?,version=version+1,updated=? WHERE id=?',
      contents.title,contents.body,JSON.stringify(draftMetadata(contents)),Date.now(),existing.id);
    });
    return {id:existing.id,version:existing.version+1,fields:contents,checkpoints:draftCheckpoints(existing.id)};
   }
   const title=draftText(data.title,'title',180),text=draftText(data.body,'draft',60000),metadata=draftMetadata(data,existing);
   const label=data.checkpointLabel===undefined?'':field(data.checkpointLabel,'checkpoint name',100);
   if(existing){
    if(data.version!==existing.version)throw fault(409,'This draft changed. Compare it with the saved version.');
    transaction(()=>{
     if(data.preserveCurrent===true)insertCheckpoint(existing.id,'Before conflict resolution',sharedCheckpoint(existing));
     run('UPDATE drafts SET title=?,body=?,metadata=?,version=version+1,updated=? WHERE id=?',title,text,JSON.stringify(metadata),Date.now(),existing.id);
     if(label)insertCheckpoint(existing.id,label,{title,body:text,...metadata});
    });
    return {id:existing.id,version:existing.version+1,checkpoints:draftCheckpoints(existing.id)};
   }
   const id=uuid();
   transaction(()=>{
    run('INSERT INTO drafts(id,project,owner,parent,revision_of,title,body,version,updated,metadata) VALUES (?,?,?,?,?,?,?,?,?,?)',
     id,project.id,user.id,parent.id,revision||null,title,text,1,Date.now(),JSON.stringify(metadata));
    if(label)insertCheckpoint(id,label,{title,body:text,...metadata});
   });
   return {id,version:1,checkpoints:draftCheckpoints(id)};
  }else if(operation==='submit'){
   const draft=get('SELECT * FROM drafts WHERE id=? AND project=? AND owner=?',data.id,project.id,user.id);
   if(!draft)throw fault(404,'Draft unavailable.');
   if(data.version!==draft.version)throw fault(409,'This draft changed. Reload before submitting.');
   field(draft.title,'title',180);field(draft.body,'draft',60000);
   const {subtitle='',teaser='',image='',alt='',aiUsed=false,aiInserted=false}=JSON.parse(draft.metadata);
   if(image&&!alt.trim())throw fault(400,'Add a short description for the illustration before submitting.');
   const publicMetadata=JSON.stringify({subtitle,teaser,image,alt,aiUsed:aiUsed||aiInserted,aiInserted});
   if(draft.parent!==null&&!publishedLineage(projectPage(draft.parent,project),project))throw fault(409,'The parent is unavailable.');
   transaction(()=>{
    if(draft.parent===null&&!draft.revision_of){
     requireRole(access,['owner']);
     if(get('SELECT 1 FROM pages WHERE project=? AND parent IS NULL',project.id))throw fault(409,'This project already has a first page.');
     run("INSERT INTO pages(id,project,author,title,body,status,created,metadata) VALUES (?,?,?,?,?,'published',?,?)",uuid(),project.id,user.id,draft.title,draft.body,Date.now(),publicMetadata);
    }else if(draft.revision_of){
     const target=projectPage(draft.revision_of,project);
     if(!member||target.author!==user.id||target.status!=='revision'||target.hidden)throw fault(403,'This revision is unavailable.');
     run("UPDATE pages SET title=?,body=?,metadata=?,status='pending',note='',version=version+1 WHERE id=?",draft.title,draft.body,publicMetadata,target.id);
     mail.queue('review',project,projectStaff(project),user.id,'review');
    }else{
     requireRole(access,['owner','steward','contributor']);
     run("INSERT INTO pages(id,project,parent,author,title,body,status,created,metadata) VALUES(?,?,?,?,?,?,'pending',?,?)",uuid(),project.id,draft.parent,user.id,draft.title,draft.body,Date.now(),publicMetadata);
     mail.queue('review',project,projectStaff(project),user.id,'review');
    }
    run('DELETE FROM drafts WHERE id=?',draft.id);
   });
  }else if(operation==='review'){
   requireRole(access,['owner','steward']);
   const item=projectPage(data.page,project);
   if(item.status!=='pending'||item.hidden||data.version!==item.version||!publishedLineage(item,project,true))throw fault(409,'This submission changed. Reload the review queue.');
   const verdict=choice(data.decision,['published','revision','rejected'],'decision');
   const note=field(data.note??'','review note',3000,verdict==='published');
   transaction(()=>{
    run('UPDATE pages SET status=?,note=? WHERE id=?',verdict,note,item.id);
    if(verdict==='published')mail.queue('published',project,publishedRecipients(project),user.id,'story/'+item.id);
   });
  }else if(operation==='outreach'){
   const space=field(data.space,'group',36),request=field(data.request,'message request',36);
   if(!outreachGroups(access,user).some(group=>group.id===space))throw fault(403,'Choose an active group or guild whose members can read this project.');
   const text=data.message;
   field(text,'message',5000);
   return transaction(()=>{
    const previous=get(`SELECT c.id,c.space,c.body,c.project_link FROM shared_outreach_sends s
     JOIN community_chat c ON c.id=s.message WHERE s.sender=? AND s.request=?`,user.id,request);
    if(previous){
     if(previous.space!==space||previous.body!==text||previous.project_link!==project.id)throw fault(409,'This request already sent a different message. Open a new draft to send again.');
     return {id:previous.id};
    }
    const id=uuid();
    run('INSERT INTO community_chat(id,space,author,body,created,project_link) VALUES(?,?,?,?,?,?)',id,space,user.id,text,Date.now(),project.id);
    run('INSERT INTO shared_outreach_sends VALUES(?,?,?)',user.id,request,id);
    return {id};
   });
  }else if(operation==='metatags'){
   requireRole(access,['owner','steward']);
   transaction(()=>replaceMetatags('project',project.id,data));
  }else if(operation==='request-edition-approval'){
   requireRole(access,['owner','steward']);
   const page=projectPage(data.page,project);
   if(!publishedLineage(page,project)||page.version!==data.version)throw fault(409,'This revision is no longer available for approval.');
   const status=editionApprovalDelivery(access,user,page,data.reminder===true);
   if(status==='unavailable')throw fault(409,'This contributor needs project access before they can approve.');
   if(status==='approved')throw fault(409,'This revision already has an approved credit.');
   return {sent:status==='sent'};
  }else if(operation==='request-edition-approvals'){
   requireRole(access,['owner','steward']);
   const readEdition=id=>get('SELECT id,COALESCE(series,id) series,contents FROM shared_editions WHERE project=? AND id=?',
    project.id,field(id,'edition version',36));
   const before=readEdition(data.before),after=readEdition(data.after);
   if(!before||!after||before.id===after.id||before.series!==after.series)throw fault(404,'Choose two versions of the same edition.');
   const ids=new Set([...JSON.parse(before.contents),...JSON.parse(after.contents)].map(item=>item.id));
   return transaction(()=>{
    const totals={sent:0,waiting:0,approved:0,unavailable:0};
    for(const id of ids){
     const page=get('SELECT * FROM pages WHERE id=? AND project=?',id,project.id);
     totals[editionApprovalDelivery(access,user,page)]++;
    }
    return totals;
   });
  }else if(operation==='edition-permission'){
   const item=projectPage(data.page,project);
   if(!member||item.author!==user.id)throw fault(403,'Only this page’s author can grant edition permission.');
   if(data.version!==item.version)throw fault(409,'The page changed. Review the current revision before managing its credit.');
   if(data.decision==='grant'){
    if(!publishedLineage(item,project))throw fault(409,'Publish the page before granting edition permission.');
    const kind=choice(data.credit,['pen','guild'],'credit type');
    const guild=kind==='guild'?access.space:null;
    if(kind==='guild'&&(guild?.kind!=='Guild'||!communityRole(guild,user.id)))throw fault(403,'Guild credit requires membership in the linked guild.');
    const byline=guild?.title||user.name;
    if(data.byline!==byline)throw fault(409,'The byline changed. Refresh and check how your credit will appear.');
    const previous=get('SELECT * FROM publication_permissions WHERE page=?',item.id);
    transaction(()=>{
     if(!(previous?.approval&&previous.version===item.version&&previous.byline===byline&&previous.guild===(guild?.id??null)))run(`INSERT INTO publication_permissions(page,version,approval,byline,guild) VALUES(?,?,?,?,?)
     ON CONFLICT(page) DO UPDATE SET version=excluded.version,approval=excluded.approval,byline=excluded.byline,guild=excluded.guild`,
     item.id,item.version,uuid(),byline,guild?.id??null);
    run('UPDATE edition_approval_requests SET read_at=COALESCE(read_at,?),resolved_at=? WHERE page=? AND revision=?',Date.now(),Date.now(),item.id,item.version);
     completeWaitingEditions(access,item);
    });
   }else if(data.decision==='revoke')run('DELETE FROM publication_permissions WHERE page=?',item.id);
   else throw fault(400,'Choose a permission decision.');
  }else if(operation==='publish-edition'||operation==='unpublish-edition'){
   requireRole(access,['owner']);
   const id=field(data.edition,'edition version',36);
   const edition=get('SELECT * FROM shared_editions WHERE id=? AND project=?',id,project.id);
   if(!edition)throw fault(404,'Edition version unavailable.');
   if(operation==='unpublish-edition'){
    run('DELETE FROM shared_edition_publications WHERE edition=?',id);
   }else{
    if(access.archived)throw fault(409,'Reopen the community before publishing an edition.');
    const audience=choice(data.audience,['project','public'],'edition audience');
    if(audience==='public'&&project.audience!=='Public')throw fault(403,'Public links are available only for public projects.');
    transaction(()=>{
     if(!approvedEditionPath(edition,access))throw fault(409,'This edition version no longer has all required approvals.');
     run(`INSERT INTO shared_edition_publications VALUES(?,?,?)
      ON CONFLICT(edition) DO UPDATE SET audience=excluded.audience`,id,audience,Date.now());
    });
   }
  }else if(operation==='assemble-edition'){
   requireRole(access,['owner','steward']);
   const title=field(data.title,'edition title',180),path=[];
   let item=projectPage(data.page,project);
   if(!publishedLineage(item,project))throw fault(409,'Choose a published ending or continuation.');
   while(item){
    if(path.length>=250)throw fault(409,'An edition supports up to 250 pages.');
    const credit=get('SELECT * FROM publication_permissions WHERE page=? AND version=?',item.id,item.version);
    const approved=validEditionCredit(credit,access);
    if(!approved&&data.awaitApprovals!==true)throw fault(409,'The contributor needs to approve a byline for '+item.title+'.');
    const {subtitle='',image='',alt='',aiUsed,aiInserted}=JSON.parse(item.metadata);
    path.push({id:item.id,t:item.title,body:item.body,subtitle,image,alt,
     ...(aiUsed?{ai:aiInserted?'Contains AI-generated text':'AI-assisted drafting'}:{}),a:approved?credit.byline:'',approval:approved?credit.approval:null,revision:item.version,markup:'manuscript',...(!approved?{awaitingCredit:true}:{})});
    item=item.parent?projectPage(item.parent,project):null;
   }
   const note=field(data.changeNote??'','version note',500,true);
   const previousId=data.previous?field(data.previous,'previous edition',36):null;
   const contents=JSON.stringify(path.reverse()),id=uuid(),waiting=path.some(entry=>entry.awaitingCredit);
   return transaction(()=>{
    let series=null,version=1;
    if(previousId){
     const previous=get('SELECT id,series,version FROM shared_editions WHERE id=? AND project=?',previousId,project.id);
     if(!previous)throw fault(404,'Previous edition unavailable.');
     series=previous.series||previous.id;
     const latest=get('SELECT MAX(version) version FROM shared_editions WHERE project=? AND COALESCE(series,id)=?',project.id,series).version;
     if(latest!==previous.version)throw fault(409,'A newer version already exists. Refresh Editions and try again.');
     version=latest+1;
    }
    run('INSERT INTO shared_editions(id,project,title,contents,created,series,version,change_note) VALUES(?,?,?,?,?,?,?,?)',
     id,project.id,title,contents,Date.now(),series,version,note);
    if(waiting)for(const entry of path){
     run('INSERT INTO edition_waiting_pages VALUES(?,?,?)',id,entry.id,entry.revision);
     if(entry.awaitingCredit)editionApprovalDelivery(access,user,projectPage(entry.id,project));
    }
    return {id,series:series||id,version,waiting};
   });
  }else if(operation==='rate'){
   if(!member)throw fault(403,'Join the project to rate pages.');
   const item=projectPage(data.page,project);
   if(!publishedLineage(item,project))throw fault(404,'Page unavailable.');
   if(!Number.isInteger(data.stars)||data.stars<1||data.stars>5)throw fault(400,'Choose one to five stars.');
   run('INSERT INTO shared_page_ratings VALUES(?,?,?) ON CONFLICT(page,account) DO UPDATE SET stars=excluded.stars',item.id,user.id,data.stars);
  }else if(operation==='critique'){
   requireRole(access,['owner','steward','contributor','reviewer']);
   const item=projectPage(data.page,project);
   if(!publishedLineage(item,project)&&!(staff&&item.status==='pending'&&!item.hidden))throw fault(404,'Page unavailable.');
   const parent=data.parent?get('SELECT id,author FROM critiques WHERE id=? AND project=? AND page=?',field(data.parent,'reply target',36),project.id,item.id):null;
   if(data.parent&&!parent)throw fault(404,'Reply target unavailable.');
   transaction(()=>{
    run('INSERT INTO critiques(id,project,page,author,body,created,parent) VALUES (?,?,?,?,?,?,?)',uuid(),project.id,item.id,user.id,field(data.body,'critique',5000),Date.now(),parent?.id||null);
    if(parent)mail.queue('replies',project,[parent.author],user.id,item.status==='pending'?'review':'story/'+item.id+'/review');
    else mail.queue('feedback',project,[item.author,project.owner],user.id,item.status==='pending'?'review':'story/'+item.id+'/review');
   });
  }else if(operation==='report'){
   const item=projectPage(data.page,project);
   if(!publishedLineage(item,project)&&item.author!==user.id&&!staff)throw fault(404,'Page unavailable.');
   if(get("SELECT 1 FROM reports WHERE project=? AND page=? AND reporter=? AND status='open'",project.id,item.id,user.id))throw fault(409,'You already reported this page.');
   run("INSERT INTO reports(id,project,page,reporter,reason,status,created) VALUES(?,?,?,?,?,'open',?)",uuid(),project.id,item.id,user.id,field(data.reason,'reason',3000),Date.now());
  }else if(operation==='moderate'){
   requireRole(access,['owner','steward']);
   const report=get('SELECT * FROM reports WHERE id=? AND project=?',data.report,project.id);
   if(!report||report.status!=='open')throw fault(404,'Report unavailable.');
   if(report.reporter===user.id)throw fault(403,'Another moderator must decide your report.');
   const item=projectPage(report.page,project);
   if(item.author===user.id)throw fault(403,'Another moderator must decide a report about your page.');
   const action=choice(data.action,['dismiss','hide','restore'],'outcome'),reason=field(data.reason,'decision reason',3000);
   if((action==='hide'&&item.hidden)||(action==='restore'&&!item.hidden))throw fault(409,'Page visibility has changed.');
   transaction(()=>{
    if(action!=='dismiss'){
     run('UPDATE pages SET hidden=? WHERE id=?',action==='hide'?1:0,item.id);
     run('INSERT INTO decisions(id,project,page,actor,author,action,reason,created) VALUES (?,?,?,?,?,?,?,?)',uuid(),project.id,item.id,user.id,item.author,action,reason,Date.now());
    }
    run('UPDATE reports SET status=?,outcome=?,reviewer=? WHERE id=?',action==='dismiss'?'dismissed':'resolved',reason,user.id,report.id);
   });
  }else if(operation==='appeal'||operation==='appeal-decision'){
   const decision=get('SELECT * FROM decisions WHERE id=? AND project=?',data.id,project.id);
   if(!decision||decision.action!=='hide')throw fault(404,'Decision unavailable.');
   if(operation==='appeal'){
    if(decision.author!==user.id)throw fault(403,'Only the affected author can appeal.');
    if(decision.appeal)throw fault(409,'This decision was already appealed.');
    if(!projectPage(decision.page,project).hidden||get('SELECT id FROM decisions WHERE page=? ORDER BY rowid DESC LIMIT 1',decision.page)?.id!==decision.id)throw fault(409,'This moderation decision is no longer active.');
    run("UPDATE decisions SET appeal=?,appeal_status='pending' WHERE id=?",field(data.reason,'appeal',3000),decision.id);
   }else{
    requireRole(access,['owner','steward']);
    if(decision.actor===user.id||decision.author===user.id)throw fault(403,'Another moderator must review this appeal.');
    if(decision.appeal_status!=='pending')throw fault(409,'This appeal is no longer pending.');
    const verdict=choice(data.decision,['granted','upheld'],'outcome'),reason=field(data.reason,'appeal response',3000);
    transaction(()=>{
     if(verdict==='granted'&&get('SELECT id FROM decisions WHERE page=? ORDER BY rowid DESC LIMIT 1',decision.page)?.id===decision.id)run('UPDATE pages SET hidden=0 WHERE id=?',decision.page);
     run('UPDATE decisions SET appeal_status=?,response=?,appeal_actor=? WHERE id=?',verdict,reason,user.id,decision.id);
    });
   }
  }else if(operation==='chat'){
   if(!member)throw fault(403,'Project chat is for members.');
   run('INSERT INTO messages(id,sender,project,body,created) VALUES(?,?,?,?,?)',uuid(),user.id,project.id,field(data.body,'message',5000),Date.now());
  }else throw fault(404,'Unknown project operation.');
  return {ok:true};
 }
 const security=createAccountSecurity({db,get,run,transaction,derive,digest,fault,throttle,issueSession,publicAccount,handleOf,deliver});
 const mail=createAccountMail({db,get,all,run,transaction,digest,uuid,fault,origin,deliver,throttle,accessFor});
 function projectStaff(project){
  return [project.owner,...all("SELECT account FROM members WHERE project=? AND role='steward'",project.id).map(item=>item.account)];
 }
 function publishedRecipients(project){
  return [project.owner,...all('SELECT account FROM members WHERE project=? UNION SELECT account FROM project_follows WHERE project=? UNION SELECT account FROM community_members WHERE space=? UNION SELECT owner AS account FROM community_spaces WHERE id=?',project.id,project.id,project.space_id,project.space_id).map(item=>item.account)];
 }
 async function handle(request,response,route){
  if(request.method==='POST'&&(request.headers.origin!==origin||request.headers['sec-fetch-site']==='cross-site'))throw fault(403,'Open Netyarn from its local address.');
  const operation=route.slice('/api/shared/'.length);
  if(operation==='session'&&request.method==='GET'){
   const user=account(request);
   return sendJson(response,200,{account:user?publicAccount(user):null});
  }
  if(['register','login'].includes(operation)&&request.method==='POST'){
   throttle('auth:'+request.socket.remoteAddress,120);
   const data=await body(request),handle=handleOf(data.handle);
   throttle('auth:'+operation+':'+handle,12);
   if(typeof data.password!=='string'||data.password.length<12||data.password.length>200)throw fault(400,'Use a password of 12–200 characters.');
   let user=get('SELECT * FROM accounts WHERE handle=?',handle);
   if(operation==='register'){
    const name=field(data.name,'pen name',80),salt=randomBytes(16).toString('hex');
    const realName=field(data.realName,'real name',160);
    const secret=(await derive(data.password,salt,64)).toString('hex');
    if(get('SELECT 1 FROM accounts WHERE handle=?',handle))throw fault(409,'That handle is unavailable.');
    user={id:uuid(),handle,name};
    transaction(()=>{
     run('INSERT INTO accounts VALUES (?,?,?,?,?)',user.id,handle,name,salt,secret);
     run('INSERT INTO private_account_names(account,real_name) VALUES (?,?)',user.id,realName);
     security.registerEmail(user.id,data.email);
    });
   }else{
    const secret=await derive(data.password,user?.salt||'netyarn-local-login-timing',64);
    if(!user||!timingSafeEqual(secret,Buffer.from(user.secret,'hex')))throw fault(401,'The handle or password is incorrect.');
    if(get('SELECT secret FROM accounts WHERE id=?',user.id)?.secret!==user.secret)throw fault(401,'Sign in again with your current password.');
    const challenge=await security.beginLogin(user);
    if(challenge)return sendJson(response,200,{challenge});
    attempts.delete('auth:login:'+handle);
   }
   issueSession(request,response,user.id);
   return sendJson(response,operation==='register'?201:200,{account:publicAccount(user)});
  }
  if(operation==='logout'&&request.method==='POST'){
   run('DELETE FROM sessions WHERE token=?',sessionToken(request));
   response.setHeader('Set-Cookie',cookieName+'=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0'+(origin.startsWith('https:')?'; Secure':''));
   return sendJson(response,200,{ok:true});
  }
  const user=account(request);
  const join=/^email-join\/([a-f0-9]{64})$/.exec(operation);
  if(join&&['GET','POST'].includes(request.method)){
   if(request.method==='POST'&&!user)throw fault(401,'Sign in before accepting this invitation.');
   return sendJson(response,200,mail.join(join[1],user,request.method==='POST'));
  }
  if(operation.startsWith('auth-')&&request.method===(operation==='auth-security'?'GET':'POST')){
   const result=await security.dispatch(operation,request.method==='POST'?await body(request):{},request,response,user);
   if(result.refreshSession){issueSession(request,response,user.id);delete result.refreshSession;}
   return sendJson(response,200,result);
  }
  const reader=operation.match(/^edition\/([a-f0-9-]{36})$/);
  if(reader&&request.method==='GET'){
   response.setHeader('Cache-Control','private, no-store');
   const edition=get(`SELECT e.*,p.audience editionAudience FROM shared_edition_publications p
    JOIN shared_editions e ON e.id=p.edition WHERE e.id=?`,reader[1]);
   if(!edition)throw fault(404,'This edition link is unavailable.');
   const project=get('SELECT id,owner,audience FROM projects WHERE id=?',edition.project);
   const publicEdition=edition.editionAudience==='public'&&project.audience==='Public';
   if(!publicEdition){
    if(!user)throw fault(401,'Sign in to open this edition.');
    if(!accessFor(project.id,user).member)throw fault(404,'This edition link is unavailable.');
   }
   const ownerAccess=accessFor(project.id,{id:project.owner});
   const path=approvedEditionPath(edition,ownerAccess);
   if(!path)throw fault(404,'This edition link is unavailable.');
   return sendJson(response,200,{edition:{id:edition.id,title:edition.title,version:edition.version,
    path:path.map(({t,body,subtitle,image,alt,a,ai})=>({t,body,subtitle,image,alt,a,ai}))}});
  }
  const publicRead=operation.match(/^public-story\/([a-f0-9-]{36})(?:\/([a-f0-9-]{36}))?$/);
  if(publicRead&&request.method==='GET')return sendJson(response,200,readPublicStory(publicRead[1],publicRead[2],user));
  if(operation==='discover'&&request.method==='GET'){
   const projects=all(`SELECT p.id,p.title,p.kind,p.summary,a.handle,a.name authorName,
    EXISTS(SELECT 1 FROM author_follows f WHERE f.follower=? AND f.author=p.owner) followed,
    EXISTS(SELECT 1 FROM project_follows f WHERE f.account=? AND f.project=p.id) storyFollowed
    FROM projects p JOIN accounts a ON a.id=p.owner WHERE p.audience='Public' AND EXISTS(
     SELECT 1 FROM pages s WHERE s.project=p.id AND s.parent IS NULL AND s.status='published' AND s.hidden=0
    ) ORDER BY p.created DESC LIMIT 500`,user?.id??null,user?.id??null);
   const writers=user?all(`SELECT a.id,a.handle,a.name FROM accounts a WHERE EXISTS(
    SELECT 1 FROM shared_metatags t WHERE t.entity='profile' AND t.entity_id=a.id
   ) ORDER BY a.handle LIMIT 500`).map(writer=>({...publicAccount(writer),tags:metatags('profile',writer.id)})):[];
   return sendJson(response,200,{projects:projects.map(project=>({...project,tags:metatags('project',project.id)})),writers});
  }
  if(!user)throw fault(401,'Sign in to your shared workspace.');
  if(operation==='email-preferences'&&request.method==='GET')return sendJson(response,200,mail.preferences(user,''));
  if(operation==='email-preferences'&&request.method==='POST')return sendJson(response,200,mail.savePreferences(user,'',await body(request)));
  if(operation==='email-invite'&&request.method==='POST'){
   const data=await body(request);
   if(data.project){
    const {project}=publicStory(field(data.project,'project',36));
    const page=data.page?projectPage(field(data.page,'page',36),project):null;
    if(page&&!publishedLineage(page,project))throw fault(404,'Page unavailable.');
    data.readLink='#shared/read/'+project.id+(page?'/'+page.id:'');
   }else delete data.readLink;
   return sendJson(response,200,await mail.sendInvite(user,data));
  }
  const publicAction=operation.match(/^public-story\/([a-f0-9-]{36})\/(follow|feedback)$/);
  if(publicAction&&request.method==='POST'){
   const data=await body(request),{project}=publicStory(publicAction[1]);
   if(publicAction[2]==='follow'){
    if(typeof data.follow!=='boolean')throw fault(400,'Choose whether to follow this story.');
    if(data.follow)run('INSERT OR IGNORE INTO project_follows VALUES(?,?)',user.id,project.id);
    else run('DELETE FROM project_follows WHERE account=? AND project=?',user.id,project.id);
   }else{
    const page=projectPage(field(data.page,'page',36),project);
    if(!publishedLineage(page,project))throw fault(404,'Page unavailable.');
    if(data.version!==page.version)throw fault(409,'This page has changed. Read the current revision before posting feedback.');
    const note=field(data.body,'feedback',2000),id=uuid();
    throttle('public-reader-feedback:'+user.id,12);
    transaction(()=>{
     run('INSERT INTO critiques(id,project,page,author,body,created,parent) VALUES(?,?,?,?,?,?,NULL)',id,project.id,page.id,user.id,note,Date.now());
     run('INSERT INTO public_reader_feedback VALUES(?,?)',id,page.version);
     mail.queue('feedback',project,[page.author,project.owner],user.id,'story/'+page.id+'/review');
    });
    void mail.flush().catch(()=>{});
   }
   return sendJson(response,200,{ok:true});
  }
  if(operation==='home'&&request.method==='GET')return sendJson(response,200,bridges.home(user));
  if(operation==='dismiss-suggestion'&&request.method==='POST'){
   bridges.dismiss(user,await body(request));return sendJson(response,200,{ok:true});
  }
  if(operation==='bridge-preferences'&&request.method==='POST'){
   bridges.updatePreferences(user.id,await body(request));return sendJson(response,200,{ok:true});
  }
  if(operation==='connections'&&request.method==='GET')return sendJson(response,200,{connections:bridges.connections(user)});
  if(operation==='connections'&&request.method==='POST')return sendJson(response,200,bridges.updateConnection(user,await body(request)));
  if(operation==='edition-notifications'&&request.method==='GET'){
   const requests=all(`SELECT r.page,r.project,r.revision,r.created,r.read_at,r.resolved_at,p.title pageTitle,a.name senderName,a.handle senderHandle
    FROM edition_approval_requests r JOIN pages p ON p.id=r.page JOIN accounts a ON a.id=r.sender
    WHERE r.recipient=? ORDER BY r.created DESC LIMIT 100`,user.id).filter(notice=>{
     try{
      const access=accessFor(notice.project,user);
      const page=projectPage(notice.page,access.project);
      return access.member&&page.author===user.id&&publishedLineage(page,access.project);
     }catch(error){if(error.status===404)return false;throw error;}
    });
   const ready=all(`SELECT n.edition,n.created,n.read_at,e.project,e.title,e.version
    FROM edition_ready_notices n JOIN shared_editions e ON e.id=n.edition JOIN projects p ON p.id=e.project
    WHERE n.recipient=? AND p.owner=? ORDER BY n.created DESC LIMIT 100`,user.id,user.id);
   return sendJson(response,200,{requests,ready,connections:bridges.notices(user)});
  }
  if(operation==='edition-notifications/read'&&request.method==='POST'){
   const data=await body(request);
   if(data.connectionNotice){
    bridges.readNotice(user,data.connectionNotice);return sendJson(response,200,{ok:true});
   }
   if(data.edition){
    run('UPDATE edition_ready_notices SET read_at=COALESCE(read_at,?) WHERE edition=? AND recipient=?',Date.now(),field(data.edition,'edition version',36),user.id);
    return sendJson(response,200,{ok:true});
   }
   const page=field(data.page,'page',36);
   if(!Number.isInteger(data.version))throw fault(400,'Choose a revision.');
   run('UPDATE edition_approval_requests SET read_at=COALESCE(read_at,?) WHERE page=? AND revision=? AND recipient=?',Date.now(),page,data.version,user.id);
   return sendJson(response,200,{ok:true});
  }
  if(operation==='follow-author'&&request.method==='POST'){
   const data=await body(request),author=get(`SELECT a.id FROM accounts a WHERE a.handle=? AND EXISTS(
    SELECT 1 FROM projects p JOIN pages s ON s.project=p.id WHERE p.owner=a.id AND p.audience='Public'
    AND s.parent IS NULL AND s.status='published' AND s.hidden=0)`,handleOf(data.handle));
   if(!author||author.id===user.id)throw fault(404,'Public author unavailable.');
   transaction(()=>{
    if(!run('DELETE FROM author_follows WHERE follower=? AND author=?',user.id,author.id).changes)
     run('INSERT INTO author_follows VALUES(?,?)',user.id,author.id);
   });
   return sendJson(response,200,{ok:true});
  }
  if(operation==='community'||operation.startsWith('community/')){
   const data=await community(operation,request,user,body);
   if(request.method==='GET'&&data.space&&data.permissions.member){
    data.projects=all('SELECT id,title FROM projects WHERE space_id=? ORDER BY title',data.space.id);
    for(const message of data.chat){
     if(!message.project_link)continue;
     try{accessFor(message.project_link,user);}catch(error){if(error.status!==404)throw error;message.project_link=null;}
    }
   }
   return sendJson(response,200,data);
  }
  if(operation==='profile'&&request.method==='GET')return sendJson(response,200,{tags:metatags('profile',user.id),bridges:bridges.preferences(user.id),avatar:messaging.avatarFor(user)});
  if(operation==='profile-tags'&&request.method==='POST'){
   const data=await body(request);
   transaction(()=>replaceMetatags('profile',user.id,data));
   return sendJson(response,200,{ok:true});
  }
  if(operation==='profile'&&request.method==='POST'){
   const data=await body(request),name=field(data.name,'pen name',80);
   run('UPDATE accounts SET name=? WHERE id=?',name,user.id);
   return sendJson(response,200,{account:publicAccount({...user,name})});
  }
  if(operation==='projects'&&request.method==='GET'){
   const projects=all(`SELECT p.*, CASE WHEN p.owner=? THEN 'owner' WHEN m.role IS NOT NULL THEN m.role
     WHEN s.id IS NOT NULL AND (s.owner=? OR cm.account IS NOT NULL) THEN 'contributor' ELSE 'visitor' END AS role
    FROM projects p LEFT JOIN members m ON m.project=p.id AND m.account=?
    LEFT JOIN community_spaces s ON s.id=p.space_id AND s.kind=p.audience
    LEFT JOIN community_members cm ON cm.space=s.id AND cm.account=?
    WHERE p.owner=? OR (s.id IS NOT NULL AND (s.owner=? OR cm.account IS NOT NULL)) OR
     (m.account IS NOT NULL AND p.audience NOT IN ('Group','Guild','Personal')) OR (p.audience='Public' AND EXISTS (
     SELECT 1 FROM pages s WHERE s.project=p.id AND s.parent IS NULL AND s.status='published' AND s.hidden=0
    )) ORDER BY p.created DESC`,user.id,user.id,user.id,user.id,user.id,user.id);
   const invitations=all(`SELECT i.id,i.role,p.title,a.name inviter,a.handle inviterHandle FROM invitations i
    JOIN projects p ON p.id=i.project JOIN accounts a ON a.id=p.owner WHERE i.recipient=?`,user.id);
   return sendJson(response,200,{projects,invitations});
  }
  if(operation==='invitation'&&request.method==='POST'){
   const data=await body(request),decision=choice(data.decision,['accept','decline'],'response');
   const invite=get('SELECT * FROM invitations WHERE id=? AND recipient=?',field(data.id,'invitation',36),user.id);
   if(!invite)throw fault(404,'Invitation unavailable.');
   transaction(()=>{
    if(decision==='accept')run('INSERT INTO members VALUES (?,?,?) ON CONFLICT(project,account) DO NOTHING',invite.project,user.id,invite.role);
    run('DELETE FROM invitations WHERE id=?',invite.id);
   });
   return sendJson(response,200,{id:invite.project});
  }
  if(operation==='projects'&&request.method==='POST'){
   const data=await body(request),id=uuid();
   const start=choice(data.start??'seed',['blank','seed'],'starting point'),blank=start==='blank';
   const title=field(data.title,'title',180),kind=blank?'Branching story':choice(data.kind,kinds,'format'),audience=choice(data.audience,audiences,'audience');
   const spaceId=communityForProject(audience,data.spaceId,user);
   const seedTitle=blank?'':field(data.seedTitle,'seed title',180),seed=blank?'':field(data.seed,'seed',60000),summary=blank?'':field(data.summary??'','summary',2000,true);
   const draftId=blank?uuid():null;
   transaction(()=>{
    run('INSERT INTO projects(id,owner,title,kind,audience,summary,created,space_id) VALUES (?,?,?,?,?,?,?,?)',id,user.id,title,kind,audience,summary,Date.now(),spaceId);
    if(blank)run("INSERT INTO drafts(id,project,owner,title,body,version,updated) VALUES (?,?,?,'','',1,?)",draftId,id,user.id,Date.now());
    else run("INSERT INTO pages(id,project,author,title,body,status,created) VALUES (?,?,?,?,?,'published',?)",uuid(),id,user.id,seedTitle,seed,Date.now());
    replaceMetatags('project',id,data);
   });
   return sendJson(response,201,blank?{id,draftId}:{id});
  }
  const target=operation.match(/^project\/([a-f0-9-]{36})(?:\/([a-z-]+))?$/);
  if(target){
   if(target[2]==='outreach'&&request.method==='GET'){
    const access=accessFor(target[1],user);
    requireRole(access,['owner','steward','contributor']);
    return sendJson(response,200,{title:access.project.title,groups:outreachGroups(access,user)});
   }
   if(!target[2]&&request.method==='GET')return sendJson(response,200,{project:projectDetail(accessFor(target[1],user),user)});
   if(target[2]&&request.method==='POST'){
    const data=await body(request);
    const access=accessFor(target[1],user);
    if(target[2]==='email-invite'||target[2]==='withdraw-email-invite'){
     requireRole(access,['owner']);
     if(target[2]==='email-invite')return sendJson(response,200,await mail.sendInvite(user,data,access.project));
     mail.withdraw(access.project.id,field(data.id,'invitation',36));
     return sendJson(response,200,{ok:true});
    }
    if(target[2]==='email-preferences'){
     if(!access.member&&!get('SELECT 1 FROM project_follows WHERE account=? AND project=?',user.id,access.project.id))throw fault(403,'Join or follow this project first.');
     return sendJson(response,200,mail.savePreferences(user,access.project.id,data));
    }
    const result=updateProject(user,access,target[2],data);
    void mail.flush().catch(()=>{});
    return sendJson(response,200,result);
   }
  }
  if(operation==='chat-unread'&&request.method==='GET')return sendJson(response,200,{count:messaging.unread(user),avatar:messaging.avatarFor(user)});
  if(operation==='chat-inbox'&&request.method==='GET')return sendJson(response,200,messaging.list(user));
  const chat=operation.match(/^chat-thread\/(direct|room|community)\/([a-z0-9_-]{3,36})(?:\/([0-9]+))?$/);
  if(chat&&request.method==='GET'){
   const before=chat[3]?Number(chat[3]):undefined;
   if(before!==undefined&&(!Number.isSafeInteger(before)||before<1))throw fault(400,'Choose a valid message position.');
   return sendJson(response,200,messaging.history(user,chat[1],chat[2],before));
  }
  if(operation==='chat-send'&&request.method==='POST')return sendJson(response,200,messaging.send(user,await body(request)));
  if(operation==='chat-read'&&request.method==='POST'){
   messaging.read(user,await body(request));return sendJson(response,200,{ok:true});
  }
  if(operation==='chat-avatar'&&request.method==='POST'){
   messaging.avatar(user,(await body(request)).image);return sendJson(response,200,{ok:true});
  }
  if(operation==='messages'&&request.method==='GET'){
   const messages=all(`SELECT m.*,a.name senderName,b.name recipientName,a.handle senderHandle,b.handle recipientHandle,av.image senderAvatar,bv.image recipientAvatar
    FROM messages m JOIN accounts a ON a.id=m.sender JOIN accounts b ON b.id=m.recipient
    LEFT JOIN chat_avatars av ON av.account=a.id LEFT JOIN chat_avatars bv ON bv.account=b.id
    WHERE sender=? OR recipient=? ORDER BY created,id`,user.id,user.id);
   return sendJson(response,200,{messages});
  }
  if(operation==='messages'&&request.method==='POST'){
   const data=await body(request);
   const receiver=get('SELECT id FROM accounts WHERE handle=?',handleOf(data.to));
   if(!receiver||receiver.id===user.id)throw fault(400,'Choose another registered account.');
   run('INSERT INTO messages(id,sender,recipient,body,created) VALUES(?,?,?,?,?)',uuid(),user.id,receiver.id,field(data.body,'message',5000),Date.now());
   return sendJson(response,201,{ok:true});
  }
  if(operation==='messages/read'&&request.method==='POST'){
   const data=await body(request);
   run('UPDATE messages SET read_at=? WHERE sender=? AND recipient=? AND read_at IS NULL',Date.now(),field(data.sender,'sender',36),user.id);
   return sendJson(response,200,{ok:true});
  }
  throw fault(404,'Unknown shared operation.');
 }
 return {handle,close:()=>{mail.close();db.close();}};
}

module.exports={createSharedApi};
