import {activityStatement} from './activity.mjs';
const fault=(status,message)=>Object.assign(new Error(message),{status});
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const supportActions=['resolve','reopen'];
const reportActions=['dismiss','hide','restore','reopen'];

export async function isSiteAdmin(db,user){
 return Boolean(user?.email_verified&&await db.get('SELECT 1 FROM site_admins WHERE account=?',user.id));
}
export async function claimSiteAdminEnrollment(db,user){
 if(!user.email_verified||!user.email)return;
 const now=Date.now();
 if(!await db.get('SELECT 1 FROM site_admin_enrollments WHERE handle=? AND email=? AND expires>?',user.handle,user.email,now))return;
 await db.batch([
  db.stmt(`INSERT OR IGNORE INTO site_admins(account,granted)
   SELECT a.id,? FROM accounts a JOIN site_admin_enrollments e ON e.handle=a.handle AND e.email=a.email
   WHERE a.id=? AND a.email_verified=1 AND e.expires>?`,now,user.id,now),
  db.stmt(`DELETE FROM site_admin_enrollments WHERE expires>? AND EXISTS(
   SELECT 1 FROM accounts a JOIN site_admins s ON s.account=a.id
   WHERE a.id=? AND a.handle=site_admin_enrollments.handle AND a.email=site_admin_enrollments.email AND a.email_verified=1)`,now,user.id)
 ]);
}

function reasonText(value,max){
 if(typeof value!=='string'||!value.trim()||value.trim().length>max)
  throw fault(400,'Enter a reason of up to '+max+' characters.');
 return value.trim();
}

export async function submitSiteReport(db,{project,role,user,data,limit}){
 if(!user.email_verified&&role==='visitor')throw fault(403,'Verify your email before reporting this page.');
 const kind=data.kind||'page';
 if(!['page','image','critique'].includes(kind)||!uuid.test(data.page)||
  (kind==='critique'&&!uuid.test(data.critique)))throw fault(400,'Choose valid content to report.');
 const reason=reasonText(data.reason,2000);
 const staff=['owner','steward'].includes(role);
 const page=await db.get(`SELECT p.author,p.metadata,
  EXISTS(SELECT 1 FROM site_hidden_images WHERE page=p.id) AS image_hidden
  FROM site_visible_pages p WHERE p.id=? AND p.project=? AND (p.status='published' OR p.author=? OR ?=1)`,
  data.page,project.id,user.id,Number(staff));
 if(!page)throw fault(404,'This page is unavailable.');
 if(kind==='image'&&(!JSON.parse(page.metadata).image||page.image_hidden))throw fault(404,'This illustration is unavailable.');
 const critique=kind==='critique'?await db.get('SELECT author FROM site_visible_critiques WHERE id=? AND project=? AND page=?',data.critique,project.id,data.page):null;
 if(kind==='critique'&&!critique)throw fault(404,'This critique is unavailable.');
 if((critique||page).author===user.id)throw fault(400,'You can report contributions from other members.');
 await limit();
 const reference=crypto.randomUUID();
 await db.run('INSERT INTO site_reports VALUES (?,?,?,?,?,?,?,?)',reference,user.id,project.id,data.page,
  critique?data.critique:null,kind,reason,Date.now());
 return {reference};
}

const latest=`SELECT decision FROM site_admin_events e WHERE e.category=items.category AND e.item=items.id ORDER BY e.created DESC,e.rowid DESC LIMIT 1`;
const queue=`WITH items AS (
 SELECT 'support' AS category,s.id,s.topic AS kind,s.email AS sender,NULL AS project,s.received
 FROM support_requests s
 UNION ALL
 SELECT 'report',r.id,r.kind,a.handle,p.title,r.received FROM site_reports r
 JOIN accounts a ON a.id=r.reporter JOIN projects p ON p.id=r.project
 UNION ALL
 SELECT 'report',r.id,'message',a.handle,NULL,r.received FROM site_message_reports r JOIN accounts a ON a.id=r.reporter
 ), inbox AS (
 SELECT items.*,COALESCE((${latest}),'reopen') AS decision FROM items
 )`;
const reportItem=`SELECT r.*,p.title AS project_title,b.title AS page_title,b.body AS page_body,b.metadata,
 c.body AS critique_body,a.name AS author_name,a.handle AS author_handle,s.handle AS sender,
 CASE r.kind
  WHEN 'page' THEN EXISTS(SELECT 1 FROM site_hidden_pages WHERE page=r.page)
  WHEN 'image' THEN EXISTS(SELECT 1 FROM site_hidden_images WHERE page=r.page)
  ELSE EXISTS(SELECT 1 FROM site_hidden_critiques WHERE critique=r.critique)
 END AS hidden
 FROM site_reports r JOIN projects p ON p.id=r.project JOIN pages b ON b.id=r.page
 LEFT JOIN project_critiques c ON c.id=r.critique JOIN accounts a ON a.id=COALESCE(c.author,b.author)
 JOIN accounts s ON s.id=r.reporter WHERE r.id=?`;

const messageItem=`SELECT r.*,'message' kind,s.handle AS sender,a.name AS author_name,a.handle AS author_handle,
 COALESCE(m.body,c.body) AS page_body,'{}' AS metadata,EXISTS(SELECT 1 FROM site_hidden_messages WHERE message=r.message) AS hidden
 FROM site_message_reports r JOIN accounts s ON s.id=r.reporter
 LEFT JOIN inbox_messages m ON r.thread_kind<>'community' AND m.id=r.message
 LEFT JOIN community_chat c ON r.thread_kind='community' AND c.id=r.message
 JOIN accounts a ON a.id=COALESCE(m.author,c.author) WHERE r.id=?`;
export async function siteAdminInbox(db,{category,id,filter,admin,data}){
 if(!await isSiteAdmin(db,admin))throw fault(403,'Admin access is required.');
 if(!category){
  const items=await db.all(`${queue} SELECT * FROM inbox
   WHERE (?='all' OR category=?) AND (?='all' OR (decision='reopen')=(?='open'))
   ORDER BY received DESC,id DESC LIMIT 100`,filter.category,filter.category,filter.state,filter.state);
  const counts=await db.all(`${queue} SELECT category,COUNT(*) AS count FROM inbox WHERE decision='reopen' GROUP BY category`);
  return {items,counts};
 }
 if(!['support','report'].includes(category)||!uuid.test(id))throw fault(404,'This item is unavailable.');
 const item=await db.get(category==='support'?'SELECT id,topic AS kind,email AS sender,url,message,received FROM support_requests WHERE id=?':reportItem,id)||(category==='report'?await db.get(messageItem,id):null);
 if(!item)throw fault(404,'This item is unavailable.');
 const events=await db.all(`SELECT e.id,e.decision,e.reason,e.created,a.handle FROM site_admin_events e
  LEFT JOIN accounts a ON a.id=e.admin WHERE e.category=? AND e.item=? ORDER BY e.created DESC,e.rowid DESC LIMIT 100`,category,id);
 const current=events[0]?.decision||'reopen';
 if(!data){
  if(category==='report'){
   const {metadata,page_body,critique_body,...context}=item;
   return {item:{...context,body:item.kind==='critique'?critique_body:page_body,
    image:item.kind==='image'?JSON.parse(metadata).image||'':'',decision:current},events};
  }
  return {item:{...item,decision:current},events};
 }
 if((events[0]?.id||'')!==data.lastEvent)throw fault(409,'Another decision was recorded. Reopen this item before acting.');
 const action=data.decision;
 if(!(category==='support'?supportActions:reportActions).includes(action)||
  (action==='reopen'?current==='reopen':action==='restore'?!item.hidden:current!=='reopen')||
  (action==='hide'&&item.hidden))throw fault(400,'That decision is unavailable for this item.');
 const note=reasonText(data.reason,2000),event=crypto.randomUUID(),now=Date.now();
 const changes=[db.stmt(`INSERT INTO site_admin_events (id,category,item,admin,decision,reason,created)
  SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM site_admins s JOIN accounts a ON a.id=s.account WHERE s.account=? AND a.email_verified=1)
  AND COALESCE((SELECT id FROM site_admin_events WHERE category=? AND item=? ORDER BY created DESC,rowid DESC LIMIT 1),'')=?`,
  event,category,id,admin.id,action,note,now,admin.id,category,id,data.lastEvent)];
 if(action==='hide'||action==='restore'){
  const [table,column,target]=item.kind==='critique'?['site_hidden_critiques','critique',item.critique]:
   item.kind==='message'?['site_hidden_messages','message',item.message]:[item.kind==='page'?'site_hidden_pages':'site_hidden_images','page',item.page];
  changes.push(action==='hide'?db.stmt(`INSERT OR IGNORE INTO ${table}(${column}) SELECT ? WHERE EXISTS (SELECT 1 FROM site_admin_events WHERE id=?)`,target,event):
   db.stmt(`DELETE FROM ${table} WHERE ${column}=? AND EXISTS (SELECT 1 FROM site_admin_events WHERE id=?)`,target,event));
 }
 if(category==='report')changes.push(activityStatement(db,{kind:'site-outcome',actor:admin.id,scope:item.project||'',target:id,detail:event,
  sql:`SELECT reporter AS account FROM ${item.kind==='message'?'site_message_reports':'site_reports'} WHERE id=? AND EXISTS (SELECT 1 FROM site_admin_events WHERE id=?)`,args:[id,event]}));
 const [recorded]=await db.batch(changes);
 if(!recorded.meta.changes)throw fault(409,'The decision or your admin access changed. Reload this item.');
 return {saved:true};
}
