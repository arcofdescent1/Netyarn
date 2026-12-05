const fault=(status,message)=>Object.assign(new Error(message),{status});
const uuid=()=>crypto.randomUUID();
const categories=['feedback','replies','published','review','invites'];
const eventFor={critique:'feedback','critique-reply':'replies',published:'published','review-request':'review','review-decision':'review','space-invite':'invites'};
const labels={
 critique:'New critique','critique-reply':'Reply to your critique',published:'New page on a story you follow',
 'review-request':'A page is ready for review','review-decision':'Review decision recorded','space-invite':'Community invitation',
 'connection-request':'Connection request','connection-accepted':'Connection accepted','site-outcome':'Platform report outcome',
 'mention':'You were mentioned','edit-proposal':'Suggested manuscript edit','edit-decision':'Suggested edit decision'
};
const projectKinds=['critique','critique-reply','published','review-request','review-decision'];
export const activityStatement=(db,{kind,actor,scope,target,detail='',sql,args=[]})=>db.stmt(`INSERT INTO activity_notices
 (id,recipient,actor,kind,scope,target,detail,created,mail_due)
 SELECT ?||'-'||account,account,?,?,?,?,?,?,? FROM (${sql}) WHERE account<>? GROUP BY account`,
 uuid(),actor,kind,scope,target,detail,Date.now(),eventFor[kind]?Date.now():null,...args,actor);
export const peopleMentioned=text=>[...new Set([...text.matchAll(/(?:^|[^\w@.])@([\da-z][\da-z_-]{2,29})(?![\da-z_-])/gi)].map(match=>match[1].toLowerCase()))].slice(0,10);

const projectVisible=`(EXISTS(SELECT 1 FROM hosted_project_roles r WHERE r.project=n.scope AND r.account=n.recipient)
 OR (n.kind='published' AND EXISTS(SELECT 1 FROM projects p JOIN project_follows f ON f.project=p.id AND f.account=n.recipient
  JOIN site_visible_pages root ON root.project=p.id AND root.parent IS NULL AND root.status='published' WHERE p.id=n.scope AND p.audience='Public')))`;
const valid=`CASE WHEN n.kind IN ('critique','critique-reply','published','review-request','review-decision') THEN ${projectVisible}
 AND EXISTS(SELECT 1 FROM site_visible_pages p WHERE p.project=n.scope AND p.id=n.target
 AND (CASE n.kind
 WHEN 'published' THEN p.status='published'
 WHEN 'review-request' THEN p.status='pending' AND EXISTS(SELECT 1 FROM hosted_project_roles r WHERE r.project=n.scope AND r.account=n.recipient AND r.role IN ('owner','steward'))
 WHEN 'critique' THEN EXISTS(SELECT 1 FROM site_visible_critiques c WHERE c.id=n.detail AND c.project=p.project AND c.page=p.id)
 WHEN 'critique-reply' THEN EXISTS(SELECT 1 FROM site_visible_critiques c WHERE c.id=n.detail AND c.project=p.project AND c.page=p.id)
 ELSE p.author=n.recipient AND EXISTS(SELECT 1 FROM hosted_review_events e WHERE e.id=n.detail AND e.page=p.id) END))
 WHEN n.kind IN ('edit-proposal','edit-decision') THEN ${projectVisible}
 AND EXISTS(SELECT 1 FROM studio_suggestions s JOIN site_visible_pages p ON p.id=s.page WHERE s.id=n.detail AND s.page=n.target
  AND s.project=n.scope AND p.status='published' AND n.recipient=CASE n.kind WHEN 'edit-proposal' THEN p.author ELSE s.author END)
 WHEN n.kind='site-outcome' THEN EXISTS(SELECT 1 FROM site_admin_events e WHERE e.item=n.target AND e.id=n.detail AND e.category='report'
 AND (EXISTS(SELECT 1 FROM site_reports r WHERE r.id=e.item AND r.reporter=n.recipient)
 OR EXISTS(SELECT 1 FROM site_message_reports r WHERE r.id=e.item AND r.reporter=n.recipient)))
 WHEN n.kind='space-invite' THEN EXISTS(SELECT 1 FROM community_offers o JOIN community_spaces s ON s.id=o.space
 WHERE o.id=n.target AND o.account=n.recipient AND s.archived=0 AND o.kind='invitation')
 WHEN n.kind='mention' THEN EXISTS(SELECT 1 FROM hosted_visible_community_posts p JOIN community_spaces s ON s.id=p.space WHERE p.id=n.target AND p.space=n.scope
 AND (s.kind='Forum' OR s.owner=n.recipient OR EXISTS(SELECT 1 FROM community_members m WHERE m.space=s.id AND m.account=n.recipient)))
 WHEN n.kind IN ('connection-request','connection-accepted') THEN EXISTS(SELECT 1 FROM hosted_connections c WHERE c.id=n.target
 AND (c.low=n.recipient OR c.high=n.recipient) AND c.status=CASE n.kind WHEN 'connection-request' THEN 'pending' ELSE 'accepted' END)
 ELSE 0 END`;
function linkFor(row){
 if(row.kind==='connection-request'||row.kind==='connection-accepted')return 'connections/'+row.target;
 if(row.kind==='site-outcome')return 'report-outcome/'+row.target+'/'+row.detail;
 if(row.kind==='space-invite')return 'community/'+row.scope+'/invitation';
 if(row.kind==='mention')return 'community/'+row.scope+'/reply/'+row.target;
 const base='project/'+row.scope+'/story/'+row.target;
 if(row.kind==='edit-proposal')return 'project/'+row.scope+'/revision-note/'+row.target+'/'+row.detail;
 if(row.kind==='edit-decision')return base+'/suggestion~'+row.detail;
 return row.kind==='critique'||row.kind==='critique-reply'?base+'/critique~'+row.detail:
  row.kind==='review-decision'?'project/'+row.scope+'/review/'+row.target+'/review-decision~'+row.detail:
  row.kind==='review-request'?'project/'+row.scope+'/review/'+row.target+'/'+row.kind:base;
}
const compact=row=>({id:row.id,kind:row.kind,title:labels[row.kind],name:row.name||'',href:'#shared/'+linkFor(row),created:row.created,seen:row.seen,count:row.count||1});
export async function activities(db,user,method,data){
 if(method==='POST'){
  if(typeof data.id!=='string'||data.id.length>100)throw fault(400,'Choose a notification.');
  await db.run(`UPDATE activity_notices AS n SET seen=1 WHERE n.recipient=? AND (`+
   `n.id=? OR (n.kind='published' AND EXISTS(SELECT 1 FROM activity_notices picked WHERE picked.id=? AND picked.recipient=n.recipient
    AND picked.kind=n.kind AND picked.scope=n.scope AND n.rowid<=picked.rowid)))`,user.id,data.id,data.id);
  return {ok:true};
 }
 const rows=await db.all(`WITH eligible AS (
  SELECT n.*,n.rowid AS sequence,a.name,CASE WHEN n.kind='published' THEN n.scope||':'||n.seen ELSE n.id END AS bundle
  FROM activity_notices n LEFT JOIN accounts a ON a.id=n.actor WHERE n.recipient=? AND ${valid}
 ), ranked AS (
  SELECT *,ROW_NUMBER() OVER (PARTITION BY bundle ORDER BY sequence DESC) AS newest,
   COUNT(*) OVER (PARTITION BY bundle) AS count FROM eligible
 ) SELECT *,SUM(CASE WHEN seen=0 THEN 1 ELSE 0 END) OVER () AS unreadTotal
 FROM ranked WHERE newest=1 ORDER BY created DESC,sequence DESC LIMIT 80`,user.id);
 return {items:rows.map(compact),unread:rows[0]?.unreadTotal||0};
}
export async function reviewOutcome(db,user,project,page,event){
 const result=await db.get(`SELECT e.decision,e.note,e.version,e.created,p.title,p.status
  FROM hosted_review_events e JOIN site_visible_pages p ON p.id=e.page WHERE e.project=? AND e.page=? AND e.id=? AND p.author=?
  AND EXISTS(SELECT 1 FROM hosted_project_roles r WHERE r.project=e.project AND r.account=?)`,project,page,event,user.id,user.id);
 if(!result)throw fault(404,'Review outcome unavailable.');
 return result;
}
export async function reportOutcome(db,user,report,event){
 const entry=await db.get(`SELECT e.decision,e.reason,e.created FROM site_admin_events e WHERE e.item=? AND e.id=? AND e.category='report'
  AND (EXISTS(SELECT 1 FROM site_reports r WHERE r.id=e.item AND r.reporter=?)
   OR EXISTS(SELECT 1 FROM site_message_reports r WHERE r.id=e.item AND r.reporter=?))`,report,event,user.id,user.id);
 if(!entry)throw fault(404,'Report outcome unavailable.');
 return entry;
}
export async function preferences(db,user,scope,method,data){
 const keys=scope?categories.filter(key=>key!=='invites'):[...categories,'paused'];
 if(method==='POST'){
  if(keys.some(key=>typeof data[key]!=='boolean'&&!(scope&&data[key]==='inherit')))throw fault(400,'Choose a delivery preference for each event.');
  await db.batch(keys.map(key=>data[key]==='inherit'?
   db.stmt('DELETE FROM hosted_email_preferences WHERE account=? AND scope=? AND event=?',user.id,scope,key):
   db.stmt(`INSERT INTO hosted_email_preferences VALUES (?,?,?,?) ON CONFLICT(account,scope,event) DO UPDATE SET enabled=excluded.enabled`,
    user.id,scope,key,Number(data[key]))));
 }
 const events=await db.all('SELECT event,enabled FROM hosted_email_preferences WHERE account=? AND scope=?',user.id,scope);
 return {verified:Boolean(user.email_verified),events:Object.fromEntries(events.map(row=>[row.event,Boolean(row.enabled)]))};
}
export async function deliverActivities(db,env,deliver){
 if(!env.RESEND_API_KEY||!env.RESEND_FROM)return;
 const now=Date.now();
 const pending=await db.all("SELECT id FROM activity_notices WHERE mail_due<=? ORDER BY mail_due LIMIT 35",now);
 for(const {id} of pending){
  const claim=await db.get(`UPDATE activity_notices SET mail_due=?,attempts=attempts+1 WHERE id=? AND mail_due<=? RETURNING *`,now+600000,id,now);
  if(!claim)continue;
  const event=eventFor[claim.kind],scope=projectKinds.includes(claim.kind)?claim.scope:'',target=await db.get(`SELECT a.email
   FROM activity_notices n JOIN accounts a ON a.id=n.recipient WHERE n.id=? AND a.email_verified=1 AND a.email IS NOT NULL AND ${valid}
   AND NOT EXISTS(SELECT 1 FROM hosted_email_preferences p WHERE p.account=a.id AND p.scope='' AND p.event='paused' AND p.enabled=1)
   AND COALESCE((SELECT enabled FROM hosted_email_preferences p WHERE p.account=a.id AND p.event=? AND p.scope IN ('',?) ORDER BY length(p.scope) DESC LIMIT 1),0)=1`,
   id,event||'',scope);
  if(!target){await db.run('UPDATE activity_notices SET mail_due=NULL WHERE id=?',id);continue;}
  try{
   await deliver(env,{id:'activity-'+id,to:target.email,subject:labels[claim.kind]+' · Netyarn',
    text:'Open Netyarn to see this activity:\n'+env.CANONICAL_ORIGIN+'/#shared/'+linkFor(claim)+
    '\n\nManage email delivery: '+env.CANONICAL_ORIGIN+'/#shared/profile'});
   await db.run('UPDATE activity_notices SET mail_due=NULL WHERE id=?',id);
  }catch{
   await db.run('UPDATE activity_notices SET mail_due=? WHERE id=?',now+Math.min(86400000,60000*2**Math.min(claim.attempts,10)),id);
  }
 }
}
export async function hostedConnect(db,user,operation,method,data){
 const account=user.id;
 if(operation==='bridge-preferences'){
  if(method==='POST'){
   if(typeof data.open!=='boolean'||typeof data.suggestions!=='boolean')throw fault(400,'Choose your connection preferences.');
   await db.run(`INSERT INTO hosted_connection_preferences VALUES (?,?,?) ON CONFLICT(account)
    DO UPDATE SET open=excluded.open,suggestions=excluded.suggestions`,account,Number(data.open),Number(data.suggestions));
  }
  return await db.get('SELECT open,suggestions FROM hosted_connection_preferences WHERE account=?',account)||{open:0,suggestions:1};
 }
 if(operation==='dismiss-suggestion'&&method==='POST'){
  if(!['project','person'].includes(data.kind)||typeof data.target!=='string'||data.target.length!==36)throw fault(400,'Choose a suggestion.');
  await db.run('INSERT OR IGNORE INTO hosted_discovery_dismissals VALUES (?,?,?)',account,data.kind,data.target);
  return {ok:true};
 }
 if(operation==='home-suggestions'&&method==='GET'){
  const setting=await hostedConnect(db,user,'bridge-preferences','GET');
  if(!setting.suggestions)return {enabled:false,projects:[],people:[]};
  const cte=`WITH mine AS (SELECT DISTINCT j.value FROM discovery_profiles d,json_each(d.metadata) f,json_each(CASE WHEN f.type='array' THEN f.value ELSE '[]' END) j
   WHERE d.account=? AND f.key IN ('genre','interest','specialty') AND f.type='array')`;
  const [projects,people]=await Promise.all([
   db.all(cte+` SELECT p.id,p.title,p.kind,p.summary,GROUP_CONCAT(DISTINCT mine.value) AS matching
    FROM projects p JOIN discovery_projects d ON d.project=p.id JOIN json_each(d.metadata) f ON f.type='array' AND f.key IN ('genre','tags')
     JOIN json_each(CASE WHEN f.type='array' THEN f.value ELSE '[]' END) j JOIN mine ON mine.value=j.value
    WHERE p.audience='Public' AND p.owner<>? AND EXISTS(SELECT 1 FROM site_visible_pages WHERE project=p.id AND parent IS NULL AND status='published')
    AND NOT EXISTS(SELECT 1 FROM hosted_discovery_dismissals x WHERE x.account=? AND x.kind='project' AND x.target=p.id)
    GROUP BY p.id ORDER BY COUNT(DISTINCT mine.value) DESC,p.created DESC LIMIT 2`,account,account,account),
   db.all(cte+` SELECT a.id,a.name,a.handle,GROUP_CONCAT(DISTINCT mine.value) AS matching
    FROM accounts a JOIN hosted_connection_preferences b ON b.account=a.id AND b.open=1 JOIN discovery_profiles d ON d.account=a.id
    JOIN json_each(d.metadata) f ON f.type='array' AND f.key IN ('genre','interest','specialty')
    JOIN json_each(CASE WHEN f.type='array' THEN f.value ELSE '[]' END) j JOIN mine ON mine.value=j.value WHERE a.id<>? AND NOT EXISTS(
     SELECT 1 FROM hosted_connections c WHERE c.low=MIN(a.id,?) AND c.high=MAX(a.id,?))
     AND NOT EXISTS(SELECT 1 FROM hosted_discovery_dismissals x WHERE x.account=? AND x.kind='person' AND x.target=a.id)
    GROUP BY a.id ORDER BY COUNT(DISTINCT mine.value) DESC,a.handle LIMIT 1`,account,account,account,account,account)
  ]);
  const format=rows=>rows.map(({matching,...row})=>({...row,matches:matching.split(',')}));
  return {enabled:true,projects:format(projects),people:format(people)};
 }
 if(operation!=='connections')throw fault(405,'Method not allowed.');
 if(method==='GET'){
  const connections=await db.all(`SELECT c.id,c.status,CASE WHEN c.requester=? THEN 'outgoing' ELSE 'incoming' END AS direction,a.name,a.handle
   FROM hosted_connections c JOIN accounts a ON a.id=CASE WHEN c.low=? THEN c.high ELSE c.low END
   WHERE (c.low=? OR c.high=?) AND c.status<>'declined' ORDER BY a.handle`,account,account,account,account);
  return {connections};
 }
 const action=data.action;
 if(action==='request'){
  const handle=String(data.handle||'').trim().replace(/^@/,'').toLowerCase();
  const other=await db.get(`SELECT a.id FROM accounts a JOIN hosted_connection_preferences p ON p.account=a.id AND p.open=1
   WHERE a.handle=? AND a.id<>?`,handle,account);
  if(!other)throw fault(404,'This member is unavailable for connections.');
  const [low,high]=[account,other.id].sort(),id=uuid();
  const [inserted]=await db.batch([
   db.stmt(`INSERT OR IGNORE INTO hosted_connections VALUES (?,?,?,?,'pending')`,id,low,high,account),
   activityStatement(db,{kind:'connection-request',actor:account,scope:'',target:id,
    sql:'SELECT ? AS account WHERE EXISTS (SELECT 1 FROM hosted_connections WHERE id=?)',args:[other.id,id]})
  ]);
  return {sent:Boolean(inserted.meta.changes)};
 }
 const current=await db.get('SELECT * FROM hosted_connections WHERE id=? AND (low=? OR high=?)',String(data.id||''),account,account);
 if(!current)throw fault(404,'Connection unavailable.');
 const requester=current.requester===account;
 let result;
 if(action==='remove'&&current.status==='accepted'||action==='cancel'&&current.status==='pending'&&requester)
  result=await db.run('DELETE FROM hosted_connections WHERE id=? AND status=?',current.id,current.status);
 else if(!requester&&current.status==='pending'&&['accept','decline'].includes(action)){
  const steps=[db.stmt("UPDATE hosted_connections SET status=? WHERE id=? AND status='pending' AND requester<>?",
   action==='accept'?'accepted':'declined',current.id,account)];
  if(action==='accept')steps.push(activityStatement(db,{kind:'connection-accepted',actor:account,scope:'',target:current.id,
   sql:'SELECT ? AS account WHERE changes()=1',args:[current.requester]}));
  [result]=await db.batch(steps);
 }else throw fault(409,'This action is unavailable for this connection.');
 if(!result.meta.changes)throw fault(409,'This connection changed. Reload to continue.');
 return {ok:true};
}
