'use strict';

const {randomUUID}=require('node:crypto');

function createSharedBridges({db,get,all,run,transaction,field,choice,handleOf,fault,throttle}){
 db.exec(`
 CREATE TABLE IF NOT EXISTS bridge_preferences(account TEXT PRIMARY KEY REFERENCES accounts(id),suggestions INTEGER NOT NULL,open INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS bridge_dismissals(account TEXT NOT NULL REFERENCES accounts(id),kind TEXT NOT NULL,target TEXT NOT NULL,PRIMARY KEY(account,kind,target));
 CREATE TABLE IF NOT EXISTS shared_connections(id TEXT PRIMARY KEY,low TEXT NOT NULL REFERENCES accounts(id),high TEXT NOT NULL REFERENCES accounts(id),
  requester TEXT NOT NULL REFERENCES accounts(id),status TEXT NOT NULL CHECK(status IN ('pending','accepted','declined')),UNIQUE(low,high));
 CREATE INDEX IF NOT EXISTS shared_connections_high ON shared_connections(high);
 CREATE TABLE IF NOT EXISTS connection_notices(id TEXT PRIMARY KEY,connection TEXT NOT NULL REFERENCES shared_connections(id) ON DELETE CASCADE,
  recipient TEXT NOT NULL REFERENCES accounts(id),actor TEXT NOT NULL REFERENCES accounts(id),kind TEXT NOT NULL,created INTEGER NOT NULL,read_at INTEGER);
 CREATE INDEX IF NOT EXISTS connection_notices_recipient ON connection_notices(recipient,created DESC);
 `);
 const preferences=id=>get('SELECT suggestions,open FROM bridge_preferences WHERE account=?',id)||{suggestions:1,open:0};
 function updatePreferences(id,data){
  if(typeof data.suggestions!=='boolean'||typeof data.open!=='boolean')throw fault(400,'Choose your connection and suggestion preferences.');
  run(`INSERT INTO bridge_preferences VALUES(?,?,?) ON CONFLICT(account)
   DO UPDATE SET suggestions=excluded.suggestions,open=excluded.open`,id,Number(data.suggestions),Number(data.open));
 }
 function home(user){
  if(!preferences(user.id).suggestions)return {projects:[],people:[],enabled:false};
  const matches=`WITH mine AS (
   SELECT DISTINCT tag FROM shared_metatags WHERE entity='profile' AND entity_id=? AND facet IN ('genre','interest','specialty')
  )`;
  function withReasons(rows){
   return rows.map(({matches,...item})=>({...item,matches:matches.split(',').sort()}));
  }
  const projects=withReasons(all(matches+`
   SELECT p.id,p.title,p.summary,p.kind,GROUP_CONCAT(DISTINCT t.tag) matches
   FROM mine JOIN shared_metatags t ON t.tag=mine.tag AND t.entity='project' JOIN projects p ON p.id=t.entity_id
   WHERE p.audience='Public' AND p.owner<>? AND EXISTS(SELECT 1 FROM pages s
    WHERE s.project=p.id AND s.parent IS NULL AND s.hidden=0 AND s.status='published')
   AND NOT EXISTS(SELECT 1 FROM bridge_dismissals d WHERE d.account=? AND d.kind='project' AND d.target=p.id)
   GROUP BY p.id ORDER BY COUNT(DISTINCT t.tag) DESC,p.created DESC,p.id LIMIT 2`,user.id,user.id,user.id));
  const people=withReasons(all(matches+`
   SELECT a.id,a.handle,a.name,GROUP_CONCAT(DISTINCT t.tag) matches
   FROM mine JOIN shared_metatags t ON t.tag=mine.tag AND t.entity='profile' AND t.facet IN ('genre','interest','specialty')
   JOIN accounts a ON a.id=t.entity_id JOIN bridge_preferences b ON b.account=a.id AND b.open=1
   WHERE a.id<>? AND NOT EXISTS(SELECT 1 FROM shared_connections c WHERE c.low=MIN(a.id,?) AND c.high=MAX(a.id,?))
   AND NOT EXISTS(SELECT 1 FROM bridge_dismissals d WHERE d.account=? AND d.kind='person' AND d.target=a.id)
   GROUP BY a.id ORDER BY COUNT(DISTINCT t.tag) DESC,a.handle LIMIT 1`,user.id,user.id,user.id,user.id,user.id));
  return {projects,people,enabled:true};
 }
 function dismiss(user,data){
  const kind=choice(data.kind,['project','person'],'suggestion type'),target=field(data.target,'suggestion',36);
  run('INSERT OR IGNORE INTO bridge_dismissals VALUES(?,?,?)',user.id,kind,target);
 }
 function connections(user){
  return all(`SELECT c.id,c.requester,c.status,a.handle,a.name FROM shared_connections c JOIN accounts a
   ON a.id=CASE WHEN c.low=? THEN c.high ELSE c.low END
   WHERE (c.low=? OR c.high=?) AND c.status<>'declined' ORDER BY a.handle`,user.id,user.id,user.id)
   .map(({requester,...item})=>({...item,direction:requester===user.id?'outgoing':'incoming'}));
 }
 function notice(connection,recipient,actor,kind){
  run('INSERT INTO connection_notices(id,connection,recipient,actor,kind,created) VALUES(?,?,?,?,?,?)',
   randomUUID(),connection,recipient,actor,kind,Date.now());
 }
 function updateConnection(user,data){
  const action=choice(data.action,['request','accept','decline','cancel','remove'],'connection action');
  if(action==='request'){
   const other=get('SELECT id FROM accounts WHERE handle=?',handleOf(data.handle));
   if(!other||other.id===user.id||!preferences(other.id).open)throw fault(404,'This member is unavailable for new connections.');
   throttle('connect:'+user.id,20);
   const [low,high]=[user.id,other.id].sort();
   return transaction(()=>{
    const current=get('SELECT * FROM shared_connections WHERE low=? AND high=?',low,high);
    if(current&&current.status!=='declined')return {sent:false};
    if(current?.requester===user.id)throw fault(409,'A new connection request is unavailable.');
    const id=current?.id||randomUUID();
    run(`INSERT INTO shared_connections VALUES(?,?,?,?,'pending')
     ON CONFLICT(low,high) DO UPDATE SET requester=excluded.requester,status='pending'`,id,low,high,user.id);
    notice(id,other.id,user.id,'requested');
    return {sent:true};
   });
  }
  return transaction(()=>{
   const current=get('SELECT * FROM shared_connections WHERE id=? AND (low=? OR high=?)',field(data.id,'connection',36),user.id,user.id);
   if(!current)throw fault(404,'Connection unavailable.');
   const requester=current.requester===user.id;
   if(action==='remove'&&current.status==='accepted'||action==='cancel'&&current.status==='pending'&&requester){
    run('DELETE FROM connection_notices WHERE connection=?',current.id);
    run('DELETE FROM shared_connections WHERE id=?',current.id);
   }else if(!requester&&current.status==='pending'&&['accept','decline'].includes(action)){
    run('UPDATE shared_connections SET status=? WHERE id=?',action==='accept'?'accepted':'declined',current.id);
    run('UPDATE connection_notices SET read_at=COALESCE(read_at,?) WHERE connection=? AND recipient=?',Date.now(),current.id,user.id);
    if(action==='accept')notice(current.id,current.requester,user.id,'accepted');
   }else throw fault(409,'This action is unavailable for the current connection.');
   return {ok:true};
  });
 }
 function notices(user){
  return all(`SELECT n.id,n.connection,n.kind,n.created,n.read_at,a.name,a.handle FROM connection_notices n
   JOIN accounts a ON a.id=n.actor WHERE n.recipient=? ORDER BY n.created DESC LIMIT 100`,user.id);
 }
 function readNotice(user,id){
  run('UPDATE connection_notices SET read_at=COALESCE(read_at,?) WHERE id=? AND recipient=?',Date.now(),field(id,'notice',36),user.id);
 }
 return {preferences,updatePreferences,home,dismiss,connections,updateConnection,notices,readNotice};
}

module.exports={createSharedBridges};
