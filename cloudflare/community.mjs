import {activityStatement,peopleMentioned} from './activity.mjs';
const id=()=>crypto.randomUUID();
const roles=['member','moderator'];
const fault=(status,message)=>Object.assign(new Error(message),{status});
const field=(value,max,label,optional=false)=>{
 if(typeof value!=='string'||value.length>max||(!optional&&!value.trim()))throw fault(400,'Enter a valid '+label+'.');
 return value.trim();
};
const choose=(value,options,label)=>{
 if(!options.includes(value))throw fault(400,'Choose a valid '+label+'.');
 return value;
};
const unseen=(db,space,recipient,kind,target)=>db.stmt(
 'INSERT INTO community_notices(id,space,recipient,kind,target,created) VALUES (?,?,?,?,?,?)',id(),space,recipient,kind,target,Date.now());
const tags=value=>Object.entries(JSON.parse(value||'{}')).flatMap(([facet,values])=>values.map(tag=>({facet,tag})));
const visibleTo=`(s.kind='Forum' OR s.owner=? OR EXISTS(SELECT 1 FROM community_members m WHERE m.space=s.id AND m.account=?))`;
const memberSpace=(db,user,space)=>db.get(`SELECT s.*,m.role,
 EXISTS(SELECT 1 FROM community_offers o WHERE o.space=s.id AND o.account=? AND o.kind='invitation') invited
 FROM community_spaces s LEFT JOIN community_members m ON m.space=s.id AND m.account=? WHERE s.id=?`,user.id,user.id,space);
function permissions(space,user,admin){
 const role=space.owner===user.id?'owner':space.role;
 return {role,member:Boolean(role||space.kind==='Forum'),staff:['owner','moderator'].includes(role)||(space.kind==='Forum'&&admin)};
}
const canSee=(space,access)=>access.member||Boolean(space.invited&&!space.archived)||(!space.archived&&space.policy!=='Invite only');
const publicSpace=({metadata,role,invited,...space})=>({...space,metaTags:tags(metadata)});
async function assertChange(result,message){
 if(!result.meta.changes)throw fault(409,message);
}
export async function hostedCommunity(db,operation,method,user,body,isAdmin,limit){
 const read=method==='GET';
 if(!read&&method!=='POST')throw fault(405,'Method not allowed.');
 const notices=operation==='community-notifications';
 if(notices){
  const permitted=`((n.kind='invite' AND EXISTS(SELECT 1 FROM community_offers o WHERE o.id=n.target AND o.account=n.recipient
     AND o.space=n.space AND o.kind='invitation' AND s.archived=0))
   OR (n.kind<>'invite' AND ${visibleTo} AND (n.kind<>'reply' OR EXISTS(
    SELECT 1 FROM hosted_visible_community_posts p WHERE p.id=n.target AND p.space=n.space))))`;
  if(read){
   const items=await db.all(`SELECT n.id,n.space,n.kind,n.target,n.seen,n.created,s.title,
    SUM(CASE WHEN n.seen=0 AND (n.kind<>'invite' OR NOT EXISTS(
     SELECT 1 FROM activity_notices a WHERE a.recipient=n.recipient AND a.target=n.target AND a.kind='space-invite')) THEN 1 ELSE 0 END) OVER () AS unreadTotal FROM community_notices n
    JOIN community_spaces s ON s.id=n.space WHERE n.recipient=? AND ${permitted} ORDER BY n.created DESC,n.id DESC LIMIT 50`,user.id,user.id,user.id);
   return {items,unread:items[0]?.unreadTotal||0};
  }
  const input=await body();
  await db.run('UPDATE community_notices SET seen=1 WHERE id=? AND recipient=?',field(input.id,36,'notification'),user.id);
  return {ok:true};
 }
 if(operation==='community'){
  if(read){
   const spaces=await db.all(`SELECT s.*,m.role,
    EXISTS(SELECT 1 FROM community_offers o WHERE o.space=s.id AND o.account=? AND o.kind='invitation') invited
    FROM community_spaces s LEFT JOIN community_members m ON m.space=s.id AND m.account=?
    WHERE s.kind='Forum' OR s.owner=? OR m.account IS NOT NULL OR (s.archived=0 AND (s.policy<>'Invite only' OR invited))
    ORDER BY s.kind,s.title`,user.id,user.id,user.id);
   const invitations=await db.all(`SELECT o.id,o.space,o.role,s.title FROM community_offers o JOIN community_spaces s ON s.id=o.space
    WHERE o.account=? AND o.kind='invitation' AND s.archived=0`,user.id);
   return {spaces:spaces.map(space=>({...publicSpace(space),...permissions(space,user,false)})),invitations};
  }
  await limit();
  const data=await body(),space=id(),kind=choose(data.kind,['Guild','Group'],'community type');
  const end=kind==='Group'?field(data.end??'',10,'end date',true):'';
  if(end&&(!/^\d{4}-\d{2}-\d{2}$/.test(end)||!Number.isFinite(Date.parse(end))||new Date(end).toISOString().slice(0,10)!==end))
   throw fault(400,'Choose a valid reminder date.');
  await db.run(`INSERT INTO community_spaces(id,owner,kind,title,description,tags,policy,end_date) VALUES (?,?,?,?,?,?,?,?)`,
   space,user.id,kind,field(data.title,120,'name'),field(data.description??'',1500,'description',true),field(data.tags??'',200,'interests',true),
   choose(data.policy,['Invite only','Request to join','Open'],'joining policy'),end);
  return {id:space};
 }
 const route=/^community\/(forum|[a-f0-9-]{36})(?:\/([a-z-]+))?$/.exec(operation);
 if(!route)throw fault(404,'Community unavailable.');
 const [,key,action]=route,space=await memberSpace(db,user,key);
 if(!space)throw fault(404,'Community unavailable.');
 const forumAdmin=space.kind==='Forum'&&await isAdmin();
 const forumMod=space.kind==='Forum'&&Boolean(await db.get('SELECT 1 FROM forum_moderators WHERE account=?',user.id));
 const access=permissions(space,user,forumAdmin||forumMod),{role,member,staff}=access;
 if(!canSee(space,access))throw fault(404,'Community unavailable.');
 if(read&&!action){
  const mine=await db.get('SELECT id,kind FROM community_offers WHERE space=? AND account=?',key,user.id);
  const result={space:publicSpace(space),permissions:access,mine,posts:[],reports:[],members:[],offers:[],chat:[],projects:[],canReport:member,
   capabilities:{roles:true,downvotes:true,pins:true,forumAdmin}};
  if(forumAdmin)result.moderators=await db.all('SELECT a.handle,a.name FROM forum_moderators m JOIN accounts a ON a.id=m.account ORDER BY a.handle');
  if(!member)return result;
  const [posts,reports,members,offers,chat,projects]=await Promise.all([
   db.all(`SELECT p.*,a.name authorName,a.handle authorHandle,
    COALESCE((SELECT SUM(v.value) FROM community_votes v WHERE v.post=p.id),0) votes,
    COALESCE((SELECT value FROM community_votes WHERE post=p.id AND account=?),0) voted
    FROM hosted_visible_community_posts p JOIN accounts a ON a.id=p.author WHERE p.space=? ORDER BY p.created,p.id`,user.id,key),
   db.all(`SELECT r.*,p.author,p.title,a.name actor_name,a.handle actor_handle,b.name appeal_actor_name,b.handle appeal_actor_handle
    FROM community_reports r JOIN community_posts p ON p.id=r.post LEFT JOIN accounts a ON a.id=r.actor
    LEFT JOIN accounts b ON b.id=r.appeal_actor WHERE r.space=? AND (? OR r.reporter=? OR (r.decision IS NOT NULL AND p.author=?))
    ORDER BY r.rowid DESC`,key,Number(staff),user.id,user.id),
   space.kind==='Forum'?[]:db.all(`SELECT a.name,a.handle,'owner' role FROM accounts a WHERE a.id=?
    UNION ALL SELECT a.name,a.handle,m.role FROM community_members m JOIN accounts a ON a.id=m.account WHERE m.space=?`,space.owner,key),
   staff?db.all('SELECT o.*,a.handle FROM community_offers o JOIN accounts a ON a.id=o.account WHERE o.space=?',key):[],
   space.kind==='Forum'?[]:db.all(`SELECT c.*,a.name authorName,a.handle authorHandle FROM community_chat c
    JOIN accounts a ON a.id=c.author WHERE c.space=? AND NOT EXISTS(SELECT 1 FROM site_hidden_messages h WHERE h.message=c.id) ORDER BY c.created DESC,c.rowid DESC LIMIT 100`,key),
   db.all('SELECT id,title FROM projects WHERE space_id=? ORDER BY created DESC',key)
  ]);
  return {...result,posts,reports:reports.map(report=>staff||report.reporter===user.id?report:{...report,reporter:null,reason:null}),members,offers,chat:chat.reverse(),projects};
 }
 if(!action||read)throw fault(405,'Method not allowed.');
 await limit();
 const data=await body();
 if(space.archived&&!['archive','report','moderate','appeal','verdict'].includes(action))throw fault(409,'This group is archived.');
 if(action==='archive'){
  if(role!=='owner'||space.kind!=='Group')throw fault(403,'Only a group owner can archive or reopen it.');
  await db.run('UPDATE community_spaces SET archived=1-archived WHERE id=?',key);
 }else if(action==='forum-role'){
  if(!forumAdmin)throw fault(403,'Only a site administrator can appoint forum moderators.');
  const account=await db.get('SELECT id FROM accounts WHERE handle=?',field(data.handle,30,'account handle').toLowerCase());
  if(!account)throw fault(404,'Account unavailable.');
  const next=choose(data.role,['moderator','none'],'forum role');
  if(next==='moderator')await db.run('INSERT OR IGNORE INTO forum_moderators VALUES (?,?)',account.id,user.id);
  else await db.run('DELETE FROM forum_moderators WHERE account=?',account.id);
 }else if(action==='rules'){
  if(!staff)throw fault(403,'Only moderators can edit the rules.');
  await db.run('UPDATE community_spaces SET rules=? WHERE id=?',field(data.rules??'',5000,'rules',true),key);
 }else if(action==='metatags'){
  if(!staff||space.kind==='Forum')throw fault(403,'Only community moderators can edit discovery tags.');
  const metadata=Object.fromEntries(['genre','interest','specialty'].map(facet=>[facet,[...new Set(field(data[facet]??'',360,facet,true).toLowerCase().split(',').map(tag=>tag.trim()).filter(Boolean))]]));
  if(Object.values(metadata).some(items=>items.length>8||items.some(tag=>tag.length>40)))throw fault(400,'Use up to eight tags per field with up to 40 characters each.');
  await db.run('UPDATE community_spaces SET metadata=? WHERE id=?',JSON.stringify(metadata),key);
 }else if(action==='invite'||action==='member'){
  if(!staff||space.kind==='Forum')throw fault(403,'Only community moderators can manage members.');
  const account=await db.get('SELECT id FROM accounts WHERE handle=?',field(data.handle,30,'account handle').toLowerCase());
  if(!account||account.id===space.owner)throw fault(404,'Account unavailable.');
  const current=await db.get('SELECT role FROM community_members WHERE space=? AND account=?',key,account.id);
  if(action==='invite'){
   if(current)throw fault(409,'This writer is already a member.');
   const next=choose(data.role,role==='owner'?roles:['member'],'role');
   const offer=await db.get(`INSERT INTO community_offers VALUES(?,?,?,'invitation',?)
    ON CONFLICT(space,account) DO UPDATE SET kind='invitation',role=excluded.role RETURNING id`,id(),key,account.id,next);
   await db.batch([
    db.stmt("DELETE FROM community_notices WHERE space=? AND recipient=? AND kind='invite'",key,account.id),
    unseen(db,key,account.id,'invite',offer.id),
    db.stmt("DELETE FROM activity_notices WHERE scope=? AND target=? AND kind='space-invite'",key,offer.id),
    activityStatement(db,{kind:'space-invite',actor:user.id,scope:key,target:offer.id,
     sql:'SELECT account FROM community_offers WHERE id=? AND space=?',args:[offer.id,key]})
   ]);
  }else{
   if(!current)throw fault(404,'Member unavailable.');
   if(role!=='owner')throw fault(403,'Only the owner can change or remove a member’s role.');
   const next=choose(data.role,[...roles,'none'],'role');
   if(next==='none')await removeMember(db,key,account.id);
   else await db.run('UPDATE community_members SET role=? WHERE space=? AND account=?',next,key,account.id);
  }
 }else if(action==='leave'){
  if(!member||role==='owner'||space.kind==='Forum')throw fault(403,'This membership cannot be left.');
  await removeMember(db,key,user.id);
 }else if(action==='join'){
  if(member||space.policy==='Invite only'||space.invited)throw fault(403,'Membership is unavailable.');
  if(space.policy==='Open')await db.run("INSERT OR IGNORE INTO community_members VALUES (?,?,'member')",key,user.id);
  else await db.run("INSERT OR IGNORE INTO community_offers VALUES (?,?,?,'request','member')",id(),key,user.id);
 }else if(action==='offer'||action==='withdraw'){
  const offer=await db.get('SELECT * FROM community_offers WHERE id=? AND space=?',field(data.id,36,'offer'),key);
  if(!offer||!(action==='withdraw'?staff&&offer.kind==='invitation':offer.kind==='request'?staff:offer.account===user.id))
   throw fault(404,'Invitation or request unavailable.');
  const decision=action==='withdraw'?'decline':choose(data.decision,['accept','decline'],'response');
  const statements=[];
  if(decision==='accept')statements.push(db.stmt(`INSERT OR IGNORE INTO community_members
   SELECT space,account,role FROM community_offers WHERE id=? AND space=?`,offer.id,key));
  statements.push(db.stmt('DELETE FROM community_offers WHERE id=? AND space=?',offer.id,key));
  const results=await db.batch(statements);
  await assertChange(results.at(-1),'This offer was already resolved.');
 }else if(action==='chat'){
  if(!member||space.kind==='Forum')throw fault(403,'Chat is for guild and group members.');
  await db.run('INSERT INTO community_chat(id,space,author,body,created) VALUES (?,?,?,?,?)',id(),key,user.id,field(data.body,5000,'message'),Date.now());
 }else if(action==='post'){
  if(!member)throw fault(403,'Join the community to post.');
  const parent=data.parent?await visiblePost(db,key,data.parent):null, post=id();
  const statements=[db.stmt(`INSERT INTO community_posts(id,space,parent,author,title,body,created) VALUES (?,?,?,?,?,?,?)`,
   post,key,parent?.id||null,user.id,parent?'':field(data.title,180,'title'),field(data.body,12000,'post'),Date.now())];
  if(parent&&parent.author!==user.id)statements.push(unseen(db,key,parent.author,'reply',post));
  const handles=peopleMentioned(data.body);
  if(handles.length)statements.push(activityStatement(db,{kind:'mention',actor:user.id,scope:key,target:post,
   sql:`SELECT a.id AS account FROM accounts a JOIN community_spaces s ON s.id=?
    WHERE a.handle IN (${handles.map(()=>'?').join(',')}) AND (s.kind='Forum' OR s.owner=a.id OR EXISTS(
     SELECT 1 FROM community_members m WHERE m.space=s.id AND m.account=a.id))`,args:[key,...handles]}));
  await db.batch(statements);
  return {id:post};
 }else if(['vote','pin','report'].includes(action)){
  if(!member)throw fault(403,'Join the community to interact with discussions.');
  const post=await visiblePost(db,key,data.post);
  if(action==='vote'){
   const value=choose(Number(data.vote??1),[-1,1],'vote');
   await db.batch([db.stmt(`INSERT INTO community_votes VALUES (?,?,?) ON CONFLICT(post,account)
    DO UPDATE SET value=excluded.value`,post.id,user.id,value),
    ...(Number(data.active)===0?[db.stmt('DELETE FROM community_votes WHERE post=? AND account=?',post.id,user.id)]:[])]);
  }else if(action==='pin'){
   if(!staff||post.parent)throw fault(403,'Only moderators can pin a discussion.');
   await db.run('UPDATE community_posts SET pin=? WHERE id=?',choose(data.pin,['','Announcement','Critique request'],'pin type'),post.id);
  }else{
   if(post.author===user.id)throw fault(403,'You cannot report your own post.');
   const result=await db.run('INSERT OR IGNORE INTO community_reports(id,space,post,reporter,reason) VALUES(?,?,?,?,?)',
    id(),key,post.id,user.id,field(data.reason,3000,'report reason'));
   await assertChange(result,'This discussion already has a pending report from you.');
  }
 }else if(['moderate','appeal','verdict'].includes(action)){
  if(!member)throw fault(403,'Join the community to handle moderation.');
  await moderation(db,key,user,staff,action,data);
 }else throw fault(404,'This community action is unavailable.');
 return {ok:true};
}
async function removeMember(db,space,account){
 if(await db.get('SELECT 1 FROM projects WHERE space_id=? AND owner=? LIMIT 1',space,account))
  throw fault(409,'This member owns a linked project. They must unlink it before their membership can end.');
 await db.batch([
  db.stmt('DELETE FROM members WHERE account=? AND project IN (SELECT id FROM projects WHERE space_id=?)',account,space),
  db.stmt('DELETE FROM community_offers WHERE space=? AND account=?',space,account),
  db.stmt('DELETE FROM community_members WHERE space=? AND account=?',space,account)
 ]);
}
async function visiblePost(db,space,value){
 const result=await db.get('SELECT * FROM hosted_visible_community_posts WHERE space=? AND id=?',space,field(value,36,'discussion'));
 if(!result)throw fault(404,'Discussion unavailable.');
 return result;
}
async function moderation(db,space,user,staff,action,data){
 const report=await db.get(`SELECT r.*,p.author,p.hidden FROM community_reports r JOIN community_posts p ON p.id=r.post
  WHERE r.space=? AND r.id=?`,space,field(data.id,36,'report'));
 if(!report)throw fault(404,'Report unavailable.');
 const reason=field(data.reason,3000,'reason');
 if(action==='appeal'){
  if(report.author!==user.id)throw fault(403,'Only the affected writer can appeal.');
  const result=await db.run("UPDATE community_reports SET appeal=? WHERE id=? AND decision='hide' AND appeal IS NULL AND ?=1",
   reason,report.id,report.hidden);
  return assertChange(result,'This decision cannot be appealed.');
 }
 if(!staff||[report.reporter,report.author,action==='verdict'?report.actor:null].includes(user.id))
  throw fault(403,'An independent moderator must decide this case.');
 const ruling=action==='moderate'?choose(data.decision,['dismiss','hide'],'decision'):choose(data.decision,['upheld','granted'],'appeal outcome');
 const update=action==='moderate'?db.stmt(`UPDATE community_reports SET actor=?,decision=?,outcome=? WHERE id=? AND actor IS NULL
  AND (?<>'hide' OR EXISTS(SELECT 1 FROM community_posts WHERE id=? AND hidden=0))`,user.id,ruling,reason,report.id,ruling,report.post):
  db.stmt('UPDATE community_reports SET appeal_actor=?,verdict=?,response=? WHERE id=? AND appeal IS NOT NULL AND verdict IS NULL',user.id,ruling,reason,report.id);
 const followups=[];
 if(ruling==='hide'||ruling==='granted')followups.push(db.stmt('UPDATE community_posts SET hidden=? WHERE id=? AND changes()=1',Number(ruling==='hide'),report.post));
 const recipient=action==='verdict'?[report.reporter,report.author]:ruling==='hide'?[report.reporter,report.author]:[report.reporter];
 const noticeId=id();
 const [written]=await db.batch([update,...followups,db.stmt(`INSERT INTO community_notices(id,space,recipient,kind,target,created)
  SELECT ?||'-'||a.id,?,a.id,?,?,? FROM accounts a WHERE a.id IN (?,?) AND changes()=1`,
  noticeId,space,action==='verdict'?'appeal':'decision',report.id,Date.now(),recipient[0],recipient[1]||'')]);
 await assertChange(written,'This moderation action is already resolved.');
}
