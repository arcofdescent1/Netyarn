'use strict';

const {randomUUID,createHash}=require('node:crypto');

function createSharedMessaging({db,get,all,run,transaction,field,choice,handleOf,fault,communityRole,accessFor,throttle}){
 db.exec(`
 CREATE TABLE IF NOT EXISTS chat_avatars(account TEXT PRIMARY KEY REFERENCES accounts(id),image TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS chat_rooms(id TEXT PRIMARY KEY,member_key TEXT UNIQUE NOT NULL);
 CREATE TABLE IF NOT EXISTS chat_room_members(room TEXT NOT NULL REFERENCES chat_rooms(id),account TEXT NOT NULL REFERENCES accounts(id),PRIMARY KEY(room,account));
 CREATE INDEX IF NOT EXISTS chat_room_members_account ON chat_room_members(account,room);
 CREATE TABLE IF NOT EXISTS chat_room_messages(id TEXT PRIMARY KEY,room TEXT NOT NULL REFERENCES chat_rooms(id),author TEXT NOT NULL REFERENCES accounts(id),body TEXT NOT NULL,created INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS chat_room_messages_room ON chat_room_messages(room);
 CREATE TABLE IF NOT EXISTS chat_read_positions(account TEXT NOT NULL REFERENCES accounts(id),kind TEXT NOT NULL,thread TEXT NOT NULL,position INTEGER NOT NULL,PRIMARY KEY(account,kind,thread));
 CREATE TABLE IF NOT EXISTS chat_message_replies(kind TEXT NOT NULL,message TEXT NOT NULL,parent TEXT NOT NULL,PRIMARY KEY(kind,message));
 CREATE TABLE IF NOT EXISTS chat_send_receipts(account TEXT NOT NULL REFERENCES accounts(id),request TEXT NOT NULL,fingerprint TEXT NOT NULL,kind TEXT NOT NULL,thread TEXT NOT NULL,PRIMARY KEY(account,request));
 CREATE INDEX IF NOT EXISTS messages_conversation ON messages(sender,recipient);
 `);
 const contactsSql='a.id,a.handle,a.name,v.image avatar';
 const contactJoins='ACCOUNTS a LEFT JOIN chat_avatars v ON v.account=a.id';
 function contact(handle){
  return get('SELECT '+contactsSql+' FROM '+contactJoins+' WHERE a.handle=?',handleOf(handle));
 }
 function avatar(user,image){
  if(image===''){run('DELETE FROM chat_avatars WHERE account=?',user.id);return;}
  if(typeof image!=='string'||image.length>20000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image))
   throw fault(400,'Choose a smaller avatar image.');
  run('INSERT INTO chat_avatars VALUES(?,?) ON CONFLICT(account) DO UPDATE SET image=excluded.image',user.id,image);
 }
 function roomMembers(id){
  return all('SELECT '+contactsSql+' FROM '+contactJoins+' JOIN chat_room_members r ON r.account=a.id WHERE r.room=? ORDER BY a.handle',id);
 }
 function resolve(user,kind,key){
  if(kind==='direct'){
   const other=contact(key);
   if(!other||other.id===user.id)throw fault(404,'Conversation unavailable.');
   return {kind,key:other.handle,title:other.name,people:[other],table:'messages',author:'sender',
    where:'((m.sender=? AND m.recipient=?) OR (m.sender=? AND m.recipient=?))',params:[user.id,other.id,other.id,user.id]};
  }
  if(kind==='room'){
   if(!get('SELECT 1 FROM chat_room_members WHERE room=? AND account=?',key,user.id))throw fault(404,'Conversation unavailable.');
   const people=roomMembers(key).filter(member=>member.id!==user.id);
   return {kind,key,title:people.map(member=>member.name).join(', '),people,table:'chat_room_messages',author:'author',where:'m.room=?',params:[key]};
  }
  if(kind==='community'){
   const space=get("SELECT * FROM community_spaces WHERE id=? AND kind IN ('Group','Guild')",key);
   if(!space||!communityRole(space,user.id))throw fault(404,'Conversation unavailable.');
   return {kind,key,title:space.title,spaceKind:space.kind,archived:Boolean(space.archived),people:[],
    table:'community_chat',author:'author',where:'m.space=?',params:[key]};
  }
  throw fault(404,'Conversation unavailable.');
 }
 function threadRows(thread,extra='',values=[]){
  return all(`SELECT m.rowid seq,m.id,m.body,m.created,m.${thread.author} sender,
   a.name senderName,a.handle senderHandle,v.image avatar,r.parent
   ${thread.kind==='community'?',m.project_link':''}
   FROM ${thread.table} m JOIN accounts a ON a.id=m.${thread.author}
   LEFT JOIN chat_avatars v ON v.account=a.id LEFT JOIN chat_message_replies r ON r.kind=? AND r.message=m.id
   WHERE ${thread.where} ${extra}`,thread.kind,...thread.params,...values);
 }
 function history(user,kind,key,before){
  const thread=resolve(user,kind,key);
  const rows=threadRows(thread,'AND m.rowid<? ORDER BY m.rowid DESC LIMIT 61',[before||Number.MAX_SAFE_INTEGER]);
  const more=rows.length===61;
  const messages=rows.slice(0,60).reverse();
  for(const message of messages){
   if(message.parent){
    const [reply]=threadRows(thread,'AND m.id=?',[message.parent]);
    if(reply)message.reply={id:reply.id,author:reply.senderName,text:reply.body.slice(0,160)};
   }
   if(message.project_link){
    try{accessFor(message.project_link,user);}catch(error){if(error.status!==404)throw error;message.project_link=null;}
   }
   delete message.parent;
  }
  const {title,people,spaceKind,archived}=thread;
  return {kind,key:thread.key,title,people,spaceKind,archived,messages,more};
 }
 function unread(user){
  return get(`SELECT
   (SELECT COUNT(*) FROM messages WHERE recipient=? AND read_at IS NULL)+
   (SELECT COUNT(*) FROM chat_room_messages m JOIN chat_room_members member ON member.room=m.room AND member.account=?
    LEFT JOIN chat_read_positions r ON r.account=member.account AND r.kind='room' AND r.thread=m.room
    WHERE m.author<>? AND m.rowid>COALESCE(r.position,0))+
   (SELECT COUNT(*) FROM community_chat m JOIN community_spaces s ON s.id=m.space AND s.kind IN ('Group','Guild')
    LEFT JOIN chat_read_positions r ON r.account=? AND r.kind='community' AND r.thread=m.space
    WHERE m.author<>? AND m.rowid>COALESCE(r.position,0) AND (s.owner=? OR EXISTS(
     SELECT 1 FROM community_members member WHERE member.space=s.id AND member.account=?))) total`,
   user.id,user.id,user.id,user.id,user.id,user.id,user.id).total;
 }
 function list(user){
  const directs=all(`WITH d AS (
   SELECT rowid seq,body,created,CASE WHEN sender=? THEN recipient ELSE sender END contact,
   CASE WHEN recipient=? AND read_at IS NULL THEN 1 ELSE 0 END unread FROM messages WHERE sender=? OR recipient=?
  ), ranked AS (
   SELECT *,ROW_NUMBER() OVER(PARTITION BY contact ORDER BY seq DESC) n,SUM(unread) OVER(PARTITION BY contact) total FROM d
  ) SELECT d.body,d.created,d.total unread,a.id,a.name,a.handle,v.image avatar
   FROM ranked d JOIN accounts a ON a.id=d.contact LEFT JOIN chat_avatars v ON v.account=a.id
   WHERE d.n=1 ORDER BY d.seq DESC LIMIT 250`,user.id,user.id,user.id,user.id)
   .map(({body,created,unread,...person})=>({kind:'direct',key:person.handle,title:person.name,people:[person],body,created,unread}));
  const groups=all(`SELECT s.id,s.title,s.kind FROM community_spaces s WHERE s.kind IN ('Group','Guild')
   AND (s.owner=? OR EXISTS(SELECT 1 FROM community_members c WHERE c.space=s.id AND c.account=?)) ORDER BY s.title`,user.id,user.id);
  const rooms=all('SELECT room id FROM chat_room_members WHERE account=?',user.id);
  const others=[...groups.map(group=>({kind:'community',key:group.id,title:group.title,spaceKind:group.kind,people:[]})),
   ...rooms.map(room=>{
    const people=roomMembers(room.id).filter(member=>member.id!==user.id);
    return {kind:'room',key:room.id,title:people.map(member=>member.name).join(', '),people};
   })];
  for(const item of others){
   const thread=resolve(user,item.kind,item.key);
   const latest=get(`SELECT m.body,m.created FROM ${thread.table} m WHERE ${thread.where} ORDER BY m.rowid DESC LIMIT 1`,...thread.params);
   const seen=get('SELECT position FROM chat_read_positions WHERE account=? AND kind=? AND thread=?',user.id,item.kind,item.key)?.position||0;
   item.unread=get(`SELECT COUNT(*) total FROM ${thread.table} m WHERE ${thread.where} AND m.rowid>? AND m.${thread.author}<>?`,
    ...thread.params,seen,user.id).total;
   Object.assign(item,latest||{});
  }
  return {threads:[...directs,...others].sort((a,b)=>(b.created||0)-(a.created||0)||a.title.localeCompare(b.title))};
 }
 function createRoom(user,handles){
  const ids=[user.id,...handles.map(handle=>{
   const account=contact(handle);
   if(!account||account.id===user.id)throw fault(400,'Use valid handles for the other participants.');
   return account.id;
  })].sort();
  const key=ids.join(',');
  let room=get('SELECT id FROM chat_rooms WHERE member_key=?',key)?.id;
  if(!room){
   room=randomUUID();run('INSERT INTO chat_rooms VALUES(?,?)',room,key);
   for(const account of ids)run('INSERT INTO chat_room_members VALUES(?,?)',room,account);
  }
  return resolve(user,'room',room);
 }
 function send(user,data){
  const kind=choice(data.kind,['compose','direct','room','community'],'conversation type');
  const body=field(data.body,'message',5000),request=field(data.request,'message request',36);
  const key=field(data.key??'','conversation',270,true),parent=field(data.parent??'','reply',36,true);
  const fingerprint=createHash('sha256').update(JSON.stringify([kind,key,body,parent])).digest('hex');
  return transaction(()=>{
   const previous=get('SELECT fingerprint,kind,thread FROM chat_send_receipts WHERE account=? AND request=?',user.id,request);
   if(previous){
    if(previous.fingerprint!==fingerprint)throw fault(409,'This request already sent a different message.');
    resolve(user,previous.kind,previous.thread);
    return {kind:previous.kind,key:previous.thread};
   }
   throttle('chat:'+user.id,100);
   let thread;
   if(kind==='compose'){
    const handles=[...new Set(key.split(',').map(value=>value.trim().replace(/^@/,'').toLowerCase()).filter(Boolean))];
    if(!handles.length||handles.length>8)throw fault(400,'Enter between one and eight recipient handles.');
    thread=handles.length===1?resolve(user,'direct',handles[0]):createRoom(user,handles);
   }else thread=resolve(user,kind,key);
   if(thread.archived)throw fault(409,'This chat is archived and read-only.');
   if(parent&&!get(`SELECT 1 FROM ${thread.table} m WHERE ${thread.where} AND m.id=?`,...thread.params,parent))
    throw fault(404,'The reply target is unavailable in this conversation.');
   const id=randomUUID(),now=Date.now();
   if(thread.kind==='direct')run('INSERT INTO messages(id,sender,recipient,body,created) VALUES(?,?,?,?,?)',id,user.id,thread.people[0].id,body,now);
   else if(thread.kind==='room')run('INSERT INTO chat_room_messages VALUES(?,?,?,?,?)',id,thread.key,user.id,body,now);
   else run('INSERT INTO community_chat(id,space,author,body,created) VALUES(?,?,?,?,?)',id,thread.key,user.id,body,now);
   if(parent)run('INSERT INTO chat_message_replies VALUES(?,?,?)',thread.kind,id,parent);
   run('INSERT INTO chat_send_receipts VALUES(?,?,?,?,?)',user.id,request,fingerprint,thread.kind,thread.key);
   return {kind:thread.kind,key:thread.key};
  });
 }
 function read(user,data){
  const position=data.position;
  if(!Number.isSafeInteger(position)||position<1)throw fault(400,'Choose a message position.');
  const thread=resolve(user,data.kind,field(data.key,'conversation',36));
  const visible=get(`SELECT COALESCE(MAX(m.rowid),0) seq FROM ${thread.table} m WHERE ${thread.where} AND m.rowid<=?`,...thread.params,position).seq;
  if(thread.kind==='direct')run('UPDATE messages SET read_at=? WHERE sender=? AND recipient=? AND rowid<=? AND read_at IS NULL',Date.now(),thread.people[0].id,user.id,visible);
  else run(`INSERT INTO chat_read_positions VALUES(?,?,?,?) ON CONFLICT(account,kind,thread)
   DO UPDATE SET position=MAX(position,excluded.position)`,user.id,thread.kind,thread.key,visible);
 }
 return {list,unread,history,send,read,avatar,avatarFor:user=>get('SELECT image FROM chat_avatars WHERE account=?',user.id)?.image||''};
}

module.exports={createSharedMessaging};
