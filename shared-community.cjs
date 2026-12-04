'use strict';

const {randomUUID}=require('node:crypto');
const forumId='forum';
const staffRoles=['owner','moderator'];

function createSharedCommunity({db,get,all,run,transaction,field,choice,handleOf,fault,metatags,replaceMetatags}){
 db.exec(`
 CREATE TABLE IF NOT EXISTS community_spaces(id TEXT PRIMARY KEY,owner TEXT REFERENCES accounts(id),kind TEXT NOT NULL,title TEXT NOT NULL,description TEXT NOT NULL,tags TEXT NOT NULL,policy TEXT NOT NULL,end_date TEXT NOT NULL,archived INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS community_members(space TEXT REFERENCES community_spaces(id),account TEXT REFERENCES accounts(id),role TEXT NOT NULL,PRIMARY KEY(space,account));
 CREATE TABLE IF NOT EXISTS community_offers(id TEXT PRIMARY KEY,space TEXT REFERENCES community_spaces(id),account TEXT REFERENCES accounts(id),kind TEXT NOT NULL,role TEXT NOT NULL,UNIQUE(space,account));
 CREATE TABLE IF NOT EXISTS community_posts(id TEXT PRIMARY KEY,space TEXT REFERENCES community_spaces(id),parent TEXT REFERENCES community_posts(id),author TEXT REFERENCES accounts(id),title TEXT NOT NULL,body TEXT NOT NULL,created INTEGER NOT NULL,hidden INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS community_votes(post TEXT REFERENCES community_posts(id),account TEXT REFERENCES accounts(id),PRIMARY KEY(post,account));
 CREATE TABLE IF NOT EXISTS community_chat(id TEXT PRIMARY KEY,space TEXT NOT NULL REFERENCES community_spaces(id),author TEXT NOT NULL REFERENCES accounts(id),body TEXT NOT NULL,created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS community_reports(id TEXT PRIMARY KEY,space TEXT REFERENCES community_spaces(id),post TEXT REFERENCES community_posts(id),reporter TEXT REFERENCES accounts(id),reason TEXT NOT NULL,outcome TEXT,actor TEXT REFERENCES accounts(id),decision TEXT,appeal TEXT,verdict TEXT,appeal_actor TEXT REFERENCES accounts(id),response TEXT);
 CREATE INDEX IF NOT EXISTS community_posts_space ON community_posts(space,created);
 CREATE INDEX IF NOT EXISTS community_reports_space ON community_reports(space);
 CREATE INDEX IF NOT EXISTS community_offers_account ON community_offers(account);
 CREATE INDEX IF NOT EXISTS community_chat_space ON community_chat(space,created);
 INSERT OR IGNORE INTO community_spaces(id,owner,kind,title,description,tags,policy,end_date,archived)
 VALUES ('forum',NULL,'Forum','Forum','Talk writing craft, ask for critiques, and share what you are reading.','','Open','',0);
 `);
 if(!all('PRAGMA table_info(community_spaces)').some(column=>column.name==='rules')){
  db.exec("ALTER TABLE community_spaces ADD COLUMN rules TEXT NOT NULL DEFAULT ''");
 }
 if(!all('PRAGMA table_info(community_chat)').some(column=>column.name==='project_link')){
  db.exec('ALTER TABLE community_chat ADD COLUMN project_link TEXT REFERENCES projects(id)');
 }
 function forumStaff(){return (process.env.NETYARN_FORUM_MODERATORS||'').split(',').map(handle=>handle.trim()).filter(Boolean);}
 function forumModerated(){return forumStaff().some(handle=>Boolean(get('SELECT id FROM accounts WHERE handle=?',handle)));}

 function access(space,user){
  const role=space.owner===user.id?'owner':get('SELECT role FROM community_members WHERE space=? AND account=?',space.id,user.id)?.role;
  return {member:space.id===forumId||Boolean(role),staff:staffRoles.includes(role)||space.id===forumId&&
   forumStaff().includes(user.handle),role};
 }
 function available(space,user){
  return access(space,user).member||space.policy!=='Invite only'&&!space.archived||
   Boolean(get("SELECT 1 FROM community_offers WHERE space=? AND account=? AND kind='invitation'",space.id,user.id));
 }
 function getPost(space,id){
  const post=get('SELECT * FROM community_posts WHERE id=? AND space=?',id,space.id);
  if(!post)throw fault(404,'Discussion unavailable.');
  return post;
 }
 function visible(space,post){
  while(post){
   if(post.hidden)return false;
   post=post.parent?getPost(space,post.parent):null;
  }
  return true;
 }
 function summary(user){
  const spaces=all('SELECT id,owner,kind,title,description,tags,policy,end_date,archived FROM community_spaces ORDER BY kind,title')
   .filter(space=>available(space,user)).map(space=>({...space,...access(space,user),metaTags:metatags('community',space.id)}));
  const invitations=all(`SELECT o.id,o.space,o.role,s.title FROM community_offers o
   JOIN community_spaces s ON s.id=o.space WHERE o.account=? AND o.kind='invitation' AND s.archived=0`,user.id);
  return {spaces,invitations};
 }
 function detail(space,user){
  const permissions=access(space,user);
  space={...space,metaTags:metatags('community',space.id)};
  if(!available(space,user))throw fault(404,'Community unavailable.');
  const mine=get('SELECT id,kind FROM community_offers WHERE space=? AND account=?',space.id,user.id);
  if(!permissions.member)return {space,permissions,mine,posts:[],reports:[],members:[],offers:[],chat:[]};
  const allPosts=all(`SELECT p.*,a.name authorName,a.handle authorHandle,
   (SELECT COUNT(*) FROM community_votes v WHERE v.post=p.id) votes,
   EXISTS(SELECT 1 FROM community_votes v WHERE v.post=p.id AND v.account=?) voted
   FROM community_posts p JOIN accounts a ON a.id=p.author WHERE p.space=? ORDER BY p.created,p.rowid`,user.id,space.id);
  const visibleIds=new Set(),posts=[];
  for(const post of allPosts){
   if(!post.hidden&&(!post.parent||visibleIds.has(post.parent))){visibleIds.add(post.id);posts.push(post);}
  }
  const reports=all(`SELECT r.*,p.author,p.title,a.name actor_name,a.handle actor_handle,b.name appeal_actor_name,b.handle appeal_actor_handle
   FROM community_reports r JOIN community_posts p ON p.id=r.post
   LEFT JOIN accounts a ON a.id=r.actor LEFT JOIN accounts b ON b.id=r.appeal_actor WHERE r.space=? ORDER BY r.rowid DESC`,space.id)
   .filter(report=>permissions.staff||report.reporter===user.id||Boolean(report.decision&&report.author===user.id))
   .map(report=>permissions.staff||report.reporter===user.id?report:{...report,reporter:null,reason:null});
  const members=space.id===forumId?[]:all(`SELECT a.name,a.handle,'owner' role FROM accounts a WHERE a.id=?
   UNION ALL SELECT a.name,a.handle,m.role FROM community_members m JOIN accounts a ON a.id=m.account WHERE m.space=?`,space.owner,space.id);
  const offers=permissions.staff?all('SELECT o.*,a.handle FROM community_offers o JOIN accounts a ON a.id=o.account WHERE o.space=?',space.id):[];
  const chat=space.id===forumId?[]:all(`SELECT m.*,a.name authorName,a.handle authorHandle FROM community_chat m
   JOIN accounts a ON a.id=m.author WHERE m.space=? ORDER BY m.created DESC,m.rowid DESC LIMIT 100`,space.id).reverse();
  return {space,permissions,mine,posts,reports,members,offers,chat};
 }
 function addMember(space,account,role){
  run('INSERT OR IGNORE INTO community_members VALUES(?,?,?)',space.id,account,role);
 }
 function update(space,user,operation,data){
  const {member,staff,role}=access(space,user);
  if(!available(space,user))throw fault(404,'Community unavailable.');
  if(operation==='archive'){
   if(role!=='owner'||space.kind!=='Group')throw fault(403,'Only the group owner can archive or reopen it.');
   run('UPDATE community_spaces SET archived=? WHERE id=?',space.archived?0:1,space.id);
   return {ok:true};
  }
  if(space.archived&&!['report','moderate','appeal','verdict'].includes(operation))throw fault(409,'This group is archived.');
  if(operation==='metatags'){
   if(!staff||space.id===forumId)throw fault(403,'Only community moderators can edit discovery tags.');
   transaction(()=>replaceMetatags('community',space.id,data));
  }else if(operation==='rules'){
   if(!staff)throw fault(403,'Only moderators can change community rules.');
   run('UPDATE community_spaces SET rules=? WHERE id=?',field(data.rules??'','rules',5000,true),space.id);
  }else if(operation==='chat'){
   if(!member||space.id===forumId)throw fault(403,'Chat is available to guild and group members.');
   run('INSERT INTO community_chat(id,space,author,body,created) VALUES (?,?,?,?,?)',randomUUID(),space.id,user.id,field(data.body,'message',5000),Date.now());
  }else if(operation==='join'){
   if(member||space.policy==='Invite only')throw fault(403,'Membership is unavailable.');
   if(space.policy==='Open')addMember(space,user.id,'member');
   else run("INSERT OR IGNORE INTO community_offers VALUES(?,?,?,'request','member')",randomUUID(),space.id,user.id);
  }else if(operation==='invite'){
   if(!staff||space.id===forumId)throw fault(403,'Only space moderators can invite.');
   const account=get('SELECT * FROM accounts WHERE handle=?',handleOf(data.handle));
   if(!account)throw fault(404,'Account unavailable.');
   if(access(space,account).member)throw fault(409,'Already a member.');
   const offeredRole=choice(data.role,role==='owner'?['member','moderator']:['member'],'role');
   run("INSERT INTO community_offers VALUES(?,?,?,'invitation',?) ON CONFLICT(space,account) DO UPDATE SET kind='invitation',role=excluded.role",
    randomUUID(),space.id,account.id,offeredRole);
  }else if(operation==='offer'){
   const offer=get('SELECT * FROM community_offers WHERE id=? AND space=?',field(data.id,'offer',36),space.id);
   if(!offer||!(offer.kind==='request'?staff:offer.account===user.id))throw fault(404,'Invitation or request unavailable.');
   const decision=choice(data.decision,['accept','decline'],'response');
   transaction(()=>{
    if(decision==='accept')addMember(space,offer.account,offer.role);
    run('DELETE FROM community_offers WHERE id=?',offer.id);
   });
  }else if(operation==='post'){
   if(!member)throw fault(403,'Join the space to post.');
   const parent=data.parent?getPost(space,field(data.parent,'reply target',36)):null;
   if(parent&&!visible(space,parent))throw fault(404,'Discussion unavailable.');
   const id=randomUUID();
   run('INSERT INTO community_posts(id,space,parent,author,title,body,created) VALUES (?,?,?,?,?,?,?)',id,space.id,parent?.id||null,
    user.id,parent?'':field(data.title,'title',180),field(data.body,'post',12000),Date.now());
   return {id};
  }else if(operation==='vote'){
   if(!member)throw fault(403,'Join the space to vote.');
   const post=getPost(space,field(data.post,'discussion',36));
   if(!visible(space,post))throw fault(404,'Discussion unavailable.');
   transaction(()=>{
    if(!run('DELETE FROM community_votes WHERE post=? AND account=?',post.id,user.id).changes)
     run('INSERT INTO community_votes VALUES(?,?)',post.id,user.id);
   });
  }else if(operation==='report'){
   if(!member)throw fault(403,'Join the space to report.');
   if(space.id===forumId&&!forumModerated())throw fault(409,'Forum moderators have not been configured.');
   const post=getPost(space,field(data.post,'discussion',36));
   if(post.author===user.id||!visible(space,post))throw fault(404,'Discussion unavailable.');
   if(get('SELECT id FROM community_reports WHERE post=? AND reporter=? AND actor IS NULL',post.id,user.id))throw fault(409,'You already reported this discussion.');
   run('INSERT INTO community_reports(id,space,post,reporter,reason) VALUES (?,?,?,?,?)',randomUUID(),space.id,post.id,user.id,field(data.reason,'reason',3000));
  }else if(['moderate','appeal','verdict'].includes(operation)){
   if(!member)throw fault(403,'Join the space to view moderation.');
   const report=get('SELECT * FROM community_reports WHERE space=? AND id=?',space.id,field(data.id,'report',36));
   if(!report)throw fault(404,'Report unavailable.');
   const post=getPost(space,report.post);
   if(operation==='moderate'){
    if(!staff||report.reporter===user.id||post.author===user.id)throw fault(403,'An independent moderator must review this report.');
    if(report.actor)throw fault(409,'The report has already been reviewed.');
    const decision=choice(data.decision,['dismiss','hide'],'decision'),reason=field(data.reason,'outcome reason',3000);
    if(decision==='hide'&&post.hidden)throw fault(409,'This discussion already has an active decision.');
    transaction(()=>{
     if(decision==='hide')run('UPDATE community_posts SET hidden=1 WHERE id=?',post.id);
     run('UPDATE community_reports SET actor=?,decision=?,outcome=? WHERE id=?',user.id,decision,reason,report.id);
    });
   }else if(operation==='appeal'){
    if(post.author!==user.id)throw fault(403,'Only the affected writer can appeal.');
    if(report.decision!=='hide'||!post.hidden||report.appeal)throw fault(409,'This decision cannot be appealed.');
    run('UPDATE community_reports SET appeal=? WHERE id=?',field(data.reason,'appeal reason',3000),report.id);
   }else{
    if(!staff||report.actor===user.id||post.author===user.id||report.reporter===user.id)throw fault(403,'A different independent moderator must review the appeal.');
    if(!report.appeal||report.verdict)throw fault(409,'This appeal is unavailable.');
    const verdict=choice(data.decision,['upheld','granted'],'appeal outcome'),reason=field(data.reason,'appeal response',3000);
    transaction(()=>{
     if(verdict==='granted')run('UPDATE community_posts SET hidden=0 WHERE id=?',post.id);
     run('UPDATE community_reports SET verdict=?,appeal_actor=?,response=? WHERE id=?',verdict,user.id,reason,report.id);
    });
   }
  }else throw fault(404,'Unknown community operation.');
  return {ok:true};
 }
 async function handle(operation,request,user,body){
  if(operation==='community'){
   if(request.method==='GET')return summary(user);
   if(request.method!=='POST')throw fault(405,'Method not allowed.');
   const data=await body(request),id=randomUUID(),kind=choice(data.kind,['Guild','Group'],'space type');
   const title=field(data.title,'title',120),description=field(data.description??'','description',1500,true),tags=field(data.tags??'','interests',200,true);
   const end=kind==='Group'?field(data.end??'','end date',10,true):'';
   if(end&&!/^\d{4}-\d\d-\d\d$/.test(end))throw fault(400,'Choose a valid reminder date.');
   const policy=choice(data.policy,['Invite only','Request to join','Open'],'joining policy');
   run('INSERT INTO community_spaces(id,owner,kind,title,description,tags,policy,end_date) VALUES (?,?,?,?,?,?,?,?)',id,user.id,kind,title,description,tags,policy,end);
   return {id};
  }
  const match=operation.match(/^community\/(forum|[a-f0-9-]{36})(?:\/([a-z-]+))?$/);
  if(!match)throw fault(404,'Community unavailable.');
  const space=get('SELECT * FROM community_spaces WHERE id=?',match[1]);
  if(!space)throw fault(404,'Community unavailable.');
  if(!match[2]&&request.method==='GET')return {...detail(space,user),canReport:space.id!==forumId||forumModerated()};
  if(match[2]&&request.method==='POST')return update(space,user,match[2],await body(request));
  throw fault(405,'Method not allowed.');
 }
 return handle;
}

module.exports={createSharedCommunity};
