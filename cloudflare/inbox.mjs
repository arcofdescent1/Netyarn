const fault=(status,message)=>Object.assign(new Error(message),{status});
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const peopleSql=`a.id,a.name,a.handle,CASE WHEN image.id IS NOT NULL AND (d.listed=1 OR EXISTS(
 SELECT 1 FROM projects p JOIN site_visible_pages seed ON seed.project=p.id AND seed.parent IS NULL AND seed.status='published'
 JOIN site_visible_pages written ON written.project=p.id AND written.status='published'
 WHERE p.audience='Public' AND (p.owner=a.id OR written.author=a.id)))
 THEN '/api/shared/discovery/media/profile/'||a.id||'/avatar' END AS avatar`;
const peopleJoins=`JOIN accounts a ON a.id=member.account LEFT JOIN discovery_profiles d ON d.account=a.id
 LEFT JOIN discovery_media image ON image.entity='profile' AND image.id=a.id AND image.slot='avatar'`;
const contact=async(db,handle)=>db.get(`SELECT ${peopleSql} FROM accounts a
 LEFT JOIN discovery_profiles d ON d.account=a.id
 LEFT JOIN discovery_media image ON image.entity='profile' AND image.id=a.id AND image.slot='avatar' WHERE a.handle=?`,handle);
const communityAccess=`(s.owner=? OR EXISTS(SELECT 1 FROM community_members m WHERE m.space=s.id AND m.account=?))`;
const signature=async input=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(input)))),
 byte=>byte.toString(16).padStart(2,'0')).join('');

export function hostedInbox(db,user){
 const account=user.id;
 const people=thread=>db.all(`SELECT ${peopleSql} FROM inbox_members member ${peopleJoins}
  WHERE member.thread=? AND member.account<>? ORDER BY a.handle`,thread,account);
 const publicThread=async(thread,kind)=>{
  const members=await people(thread);
  return {kind,key:kind==='direct'?members[0].handle:thread,title:members.map(member=>member.name).join(', '),people:members,
   id:thread,table:'inbox_messages',foreign:'thread',archived:false};
 };
 async function resolve(kind,key,allowEmpty=false){
  if(kind==='community'){
   const space=await db.get(`SELECT s.id,s.kind,s.title,s.archived FROM community_spaces s WHERE s.id=? AND s.kind IN ('Group','Guild') AND ${communityAccess}`,
    key,account,account);
   if(!space)throw fault(404,'Conversation unavailable.');
   return {kind,key,id:key,title:space.title,spaceKind:space.kind,archived:Boolean(space.archived),people:[],table:'community_chat',foreign:'space'};
  }
  if(kind==='room'){
   const permitted=await db.get(`SELECT t.id FROM inbox_threads t JOIN inbox_members m ON m.thread=t.id
    WHERE t.id=? AND t.kind='room' AND m.account=?`,key,account);
   if(!permitted)throw fault(404,'Conversation unavailable.');
   return publicThread(key,kind);
  }
  if(kind!=='direct')throw fault(404,'Conversation unavailable.');
  const other=await contact(db,key);
  if(!other||other.id===account)throw fault(404,'Conversation unavailable.');
  const memberKey=[other.id,account].sort().join(',');
  const existing=await db.get("SELECT id FROM inbox_threads WHERE member_key=? AND kind='direct'",memberKey);
  if(!existing&&!allowEmpty)throw fault(404,'Conversation unavailable.');
  return {kind,key,id:existing?.id,memberKey,title:other.name,people:[other],archived:false,table:'inbox_messages',foreign:'thread'};
 }
 async function history(kind,key,before){
  const thread=await resolve(kind,key,true);
  const {table,foreign,id,memberKey,...view}=thread;
  if(!id)return {...view,messages:[],more:false};
  const rows=await db.all(`SELECT m.rowid seq,m.id,m.body,m.created,m.author sender,a.name senderName,a.handle senderHandle,
   CASE WHEN image.id IS NOT NULL AND (d.listed=1 OR a.id=?) THEN '/api/shared/discovery/media/profile/'||a.id||'/avatar' END AS avatar,
   q.id replyId,q.body replyBody,qa.name replyAuthor
   FROM ${table} m JOIN accounts a ON a.id=m.author LEFT JOIN discovery_profiles d ON d.account=a.id
   LEFT JOIN discovery_media image ON image.entity='profile' AND image.id=a.id AND image.slot='avatar'
   LEFT JOIN ${table} q ON q.id=m.reply AND q.${foreign}=m.${foreign} AND NOT EXISTS(SELECT 1 FROM site_hidden_messages h WHERE h.message=q.id)
   LEFT JOIN accounts qa ON qa.id=q.author
   WHERE m.${foreign}=? AND m.rowid<? AND NOT EXISTS(SELECT 1 FROM site_hidden_messages h WHERE h.message=m.id) ORDER BY m.rowid DESC LIMIT 61`,account,id,before||Number.MAX_SAFE_INTEGER);
  return {...view,more:rows.length>60,messages:rows.slice(0,60).reverse().map(({replyId,replyBody,replyAuthor,...message})=>
   ({...message,...(replyId?{reply:{id:replyId,author:replyAuthor,text:replyBody.slice(0,160)}}:{})}))};
 }
 async function unread(){
  const result=await db.get(`SELECT
   (SELECT COUNT(*) FROM inbox_messages m JOIN inbox_members member ON member.thread=m.thread AND member.account=?
    LEFT JOIN inbox_positions p ON p.account=member.account AND p.kind='private' AND p.thread=m.thread
    WHERE m.author<>? AND m.rowid>COALESCE(p.position,0) AND NOT EXISTS(SELECT 1 FROM site_hidden_messages h WHERE h.message=m.id))+
   (SELECT COUNT(*) FROM community_chat c JOIN community_spaces s ON s.id=c.space
    LEFT JOIN inbox_positions p ON p.account=? AND p.kind='community' AND p.thread=c.space
    WHERE c.author<>? AND c.rowid>COALESCE(p.position,0) AND ${communityAccess} AND NOT EXISTS(SELECT 1 FROM site_hidden_messages h WHERE h.message=c.id)) AS count`,account,account,account,account,account,account);
  const avatar=await db.get("SELECT 1 AS present FROM discovery_media WHERE entity='profile' AND id=? AND slot='avatar'",account);
  return {count:result.count,avatar:avatar?'/api/shared/discovery/media/profile/'+account+'/avatar':''};
 }
 async function list(){
  const rows=await db.all(`SELECT t.id,t.kind,NULL title,NULL spaceKind,m.body,m.created,
   (SELECT COUNT(*) FROM inbox_messages x WHERE x.thread=t.id AND x.author<>? AND x.rowid>COALESCE(p.position,0) AND NOT EXISTS(SELECT 1 FROM site_hidden_messages h WHERE h.message=x.id)) unread
   FROM inbox_members member JOIN inbox_threads t ON t.id=member.thread
   LEFT JOIN inbox_positions p ON p.account=member.account AND p.kind='private' AND p.thread=t.id
   JOIN inbox_messages m ON m.rowid=(SELECT MAX(rowid) FROM inbox_messages x WHERE thread=t.id AND NOT EXISTS(SELECT 1 FROM site_hidden_messages h WHERE h.message=x.id))
   WHERE member.account=?
   UNION ALL
   SELECT s.id,'community',s.title,s.kind,c.body,c.created,
   (SELECT COUNT(*) FROM community_chat x WHERE x.space=s.id AND x.author<>? AND x.rowid>COALESCE(p.position,0) AND NOT EXISTS(SELECT 1 FROM site_hidden_messages h WHERE h.message=x.id))
   FROM community_spaces s LEFT JOIN inbox_positions p ON p.account=? AND p.kind='community' AND p.thread=s.id
   LEFT JOIN community_chat c ON c.rowid=(SELECT MAX(rowid) FROM community_chat x WHERE space=s.id AND NOT EXISTS(SELECT 1 FROM site_hidden_messages h WHERE h.message=x.id))
   WHERE s.kind IN ('Group','Guild') AND ${communityAccess}
   ORDER BY 5 DESC,1`,account,account,account,account,account,account);
  const privateRows=rows.filter(row=>row.kind!=='community');
  const participants=privateRows.length?await db.all(`SELECT member.thread,${peopleSql}
   FROM inbox_members member JOIN inbox_members mine ON mine.thread=member.thread AND mine.account=? ${peopleJoins}
   WHERE member.account<>? ORDER BY a.handle`,account,account):[];
  const grouped=Map.groupBy(participants,member=>member.thread);
  return {threads:rows.map(({id,...row})=>{
   const members=(grouped.get(id)||[]).map(({thread,...person})=>person);
   return {...row,key:row.kind==='direct'?members[0].handle:id,people:members,title:row.title||members.map(person=>person.name).join(', ')};
  })};
 }
 async function send(data){
  const {kind,request}=data,key=typeof data.key==='string'?data.key.trim():'',body=typeof data.body==='string'?data.body.trim():'',parent=data.parent||null;
  if(!['compose','direct','room','community'].includes(kind)||!uuid.test(request||'')||!body||body.length>5000||key.length>270||parent&&!uuid.test(parent))
   throw fault(400,'Enter a valid conversation and message.');
  const fingerprint=await signature([kind,key,body,parent]);
  const previous=await db.get('SELECT * FROM inbox_receipts WHERE account=? AND request=?',account,request);
  if(previous){
   if(previous.fingerprint!==fingerprint)throw fault(409,'That request already sent another message.');
   await resolve(previous.kind,previous.thread);
   return {kind:previous.kind,key:previous.thread,id:previous.message};
  }
  let thread,setup=[];
  if(kind==='compose'||kind==='direct'){
   const handles=[...new Set(key.split(',').map(value=>value.trim().replace(/^@/,'').toLowerCase()).filter(Boolean))];
   if(!handles.length||handles.length>(kind==='direct'?1:8)||handles.some(handle=>!/^[a-z0-9][a-z0-9_-]{2,29}$/.test(handle)))
    throw fault(400,'Enter up to eight valid recipient handles.');
   const recipients=await db.all(`SELECT id,handle FROM accounts WHERE handle IN (${handles.map(()=>'?').join(',')})`,...handles);
   if(recipients.length!==handles.length||recipients.some(person=>person.id===account))throw fault(404,'One of the recipients is unavailable.');
   const members=[account,...recipients.map(person=>person.id)].sort(),memberKey=members.join(',');
   const type=members.length===2?'direct':'room';
   const existing=await db.get('SELECT id FROM inbox_threads WHERE member_key=?',memberKey);
   const id=existing?.id||crypto.randomUUID();
   const threadKey=type==='direct'?recipients[0].handle:id;
   if(!existing){
    setup=[db.stmt('INSERT OR IGNORE INTO inbox_threads VALUES (?,?,?)',id,memberKey,type),
     ...members.map(member=>db.stmt('INSERT OR IGNORE INTO inbox_members SELECT id,? FROM inbox_threads WHERE member_key=?',member,memberKey))];
   }
   thread={id,key:threadKey,kind:type,table:'inbox_messages',foreign:'thread',memberKey};
  }else thread=await resolve(kind,key);
  if(thread.archived)throw fault(409,'This chat is archived and read-only.');
  if(parent&&!await db.get(`SELECT 1 FROM ${thread.table} WHERE id=? AND ${thread.foreign}=? AND NOT EXISTS(SELECT 1 FROM site_hidden_messages WHERE message=?)`,parent,thread.id,parent))
   throw fault(404,'The reply target is unavailable in this conversation.');
  const message=crypto.randomUUID(),now=Date.now();
  const reference=thread.memberKey?'(SELECT id FROM inbox_threads WHERE member_key=?)':'?';
  const binding=thread.memberKey||thread.id;
  const keySql=thread.kind==='room'&&thread.memberKey?reference:'?';
  const recipientKey=thread.kind==='room'&&thread.memberKey?binding:thread.key;
  const allowed=thread.kind==='community'?`EXISTS(SELECT 1 FROM community_spaces s WHERE s.id=? AND s.archived=0 AND ${communityAccess})`:
   `EXISTS(SELECT 1 FROM inbox_members WHERE thread=${reference} AND account=?)`;
  const eligible=thread.kind==='community'?[thread.id,account,account]:[binding,account];
  await db.batch([...setup,
   db.stmt(`INSERT OR IGNORE INTO inbox_receipts SELECT ?,?,?,?,${keySql},? WHERE ${allowed}`,account,request,fingerprint,thread.kind,recipientKey,message,...eligible),
   db.stmt(`INSERT INTO ${thread.table}(id,${thread.foreign},author,body,created,reply)
    SELECT ?,${reference},?,?,?,? FROM inbox_receipts WHERE account=? AND request=? AND message=?`,
    message,binding,account,body,now,parent,account,request,message)]);
  const receipt=await db.get('SELECT * FROM inbox_receipts WHERE account=? AND request=?',account,request);
  if(!receipt)throw fault(404,'Conversation unavailable.');
  if(receipt.fingerprint!==fingerprint)throw fault(409,'That request already sent another message.');
  return {kind:receipt.kind,key:receipt.thread,id:receipt.message};
 }
 async function read({kind,key,position}){
  if(!Number.isSafeInteger(position)||position<1)throw fault(400,'Choose a valid message position.');
  const thread=await resolve(kind,key);
  await db.run(`INSERT INTO inbox_positions SELECT ?,?,?,COALESCE(MAX(rowid),0) FROM ${thread.table}
   WHERE ${thread.foreign}=? AND rowid<=? ON CONFLICT(account,kind,thread) DO UPDATE SET position=MAX(position,excluded.position)`,
   account,kind==='community'?'community':'private',thread.id,thread.id,position);
  return {ok:true};
 }
 async function report({kind,key,message,reason}){
  if(typeof reason!=='string'||!reason.trim()||reason.length>2000||!uuid.test(message||''))throw fault(400,'Enter a reason for reporting this message.');
  const thread=await resolve(kind,key),target=await db.get(`SELECT id FROM ${thread.table} WHERE id=? AND ${thread.foreign}=? AND author<>?
   AND NOT EXISTS(SELECT 1 FROM site_hidden_messages WHERE message=?)`,message,thread.id,account,message);
  if(!target)throw fault(404,'Message unavailable.');
  const reference=crypto.randomUUID();
  const result=await db.run(`INSERT OR IGNORE INTO site_message_reports VALUES(?,?,?,?,?,?)`,reference,account,thread.kind,message,reason.trim(),Date.now());
  if(!result.meta.changes)throw fault(409,'You already reported this message.');
  return {reference};
 }
 return {list,history,unread,send,read,report};
}
