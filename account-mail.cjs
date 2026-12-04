'use strict';

const {randomBytes}=require('node:crypto');
const categories=['feedback','replies','published','review','invites'];
const week=7*24*60*60*1000;

function createAccountMail({db,get,all,run,transaction,digest,uuid,fault,origin,deliver,throttle,accessFor}){
 db.exec(`
 CREATE TABLE IF NOT EXISTS email_project_invites(token TEXT PRIMARY KEY,id TEXT NOT NULL UNIQUE,project TEXT NOT NULL REFERENCES projects(id),
  sender TEXT NOT NULL REFERENCES accounts(id),email TEXT NOT NULL,role TEXT NOT NULL,expires INTEGER NOT NULL,accepted TEXT REFERENCES accounts(id));
 CREATE TABLE IF NOT EXISTS email_preferences(account TEXT NOT NULL REFERENCES accounts(id),scope TEXT NOT NULL,event TEXT NOT NULL,
  enabled INTEGER NOT NULL,PRIMARY KEY(account,scope,event));
 CREATE TABLE IF NOT EXISTS email_notification_jobs(id TEXT PRIMARY KEY,account TEXT NOT NULL REFERENCES accounts(id),project TEXT NOT NULL,
  event TEXT NOT NULL,subject TEXT NOT NULL,link TEXT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,due INTEGER NOT NULL);
 `);
 const address=value=>{
  const email=typeof value==='string'?value.trim().toLowerCase():'';
  if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fault(400,'Enter a valid email address.');
  return email;
 };
 const verifiedEmail=id=>get('SELECT email FROM account_security WHERE account=? AND email_verified=1',id)?.email;
 function inviteProject(project){
  return project&&!project.space_id&&['Public','Invite only'].includes(project.audience);
 }
 function invitations(project){
  return all('SELECT id,email,role,expires FROM email_project_invites WHERE project=? AND accepted IS NULL AND expires>? ORDER BY expires DESC',project,Date.now());
 }
 async function sendInvite(user,data,project){
  const email=address(data.email);
  throttle('email-invites:'+user.id,8);
  throttle('email-invites-recipient:'+email,4);
  let link=origin+'/#shared',token=null,id=null;
  let subject=user.name+' invited you to Netyarn';
  let body='Create a free account to join Netyarn, or explore public stories as a guest.';
  if(project){
   if(!inviteProject(project))throw fault(409,'Email invitations are available for public and invite-only projects.');
   if(!['reader','reviewer','contributor','steward'].includes(data.role))throw fault(400,'Choose a project role.');
   const raw=randomBytes(32).toString('hex');
   token=digest(raw);id=uuid();
   run('INSERT INTO email_project_invites(token,id,project,sender,email,role,expires) VALUES(?,?,?,?,?,?,?)',token,id,project.id,user.id,email,data.role,Date.now()+week);
   link=origin+'/#shared/join/'+raw;
   subject=user.name+' invited you to a Netyarn project';
   body='Open the invitation to review the project and role. Sign in and verify this email address to accept within seven days.';
  }else if(data.readLink){
   link=origin+'/'+data.readLink;
   subject=user.name+' shared a Netyarn story';
   body='Open the story to read this page as a guest. You can create a free account whenever you want to join in.';
  }
  try{await deliver({channel:'email',purpose:project?'project-invitation':data.readLink?'story-invitation':'netyarn-invitation',to:email,subject,body,link,id:id||uuid()});}
  catch{
   if(token)run('DELETE FROM email_project_invites WHERE token=?',token);
   throw fault(503,'The invitation couldn’t be delivered. Try again shortly.');
  }
  return {ok:true};
 }
 function withdraw(project,id){
  run('DELETE FROM email_project_invites WHERE project=? AND id=? AND accepted IS NULL',project,id);
 }
 function invalidate(project){run('DELETE FROM email_project_invites WHERE project=? AND accepted IS NULL',project);}
 function join(raw,user,accept){
  const token=digest(raw);
  const row=get(`SELECT i.*,p.title,p.audience,p.space_id,a.name senderName FROM email_project_invites i
   JOIN projects p ON p.id=i.project JOIN accounts a ON a.id=i.sender WHERE i.token=? AND i.expires>? AND p.owner=i.sender`,token,Date.now());
  if(!row||!inviteProject(row)||(row.accepted&&row.accepted!==user?.id))throw fault(404,'This invitation has expired or is unavailable.');
  const emailMatches=Boolean(user&&verifiedEmail(user.id)?.toLowerCase()===row.email);
  if(accept){
   if(!emailMatches)throw fault(403,'Verify the email address that received this invitation before accepting.');
   transaction(()=>{
    if(!row.accepted){
     run('INSERT OR IGNORE INTO members(project,account,role) VALUES(?,?,?)',row.project,user.id,row.role);
     run('UPDATE email_project_invites SET accepted=? WHERE token=?',user.id,token);
     run('DELETE FROM email_project_invites WHERE project=? AND email=? AND accepted IS NULL',row.project,row.email);
    }
   });
   return {project:row.project};
  }
  return {title:emailMatches||row.accepted===user?.id?row.title:null,role:row.role,sender:row.senderName,emailMatches,accepted:row.accepted===user?.id,
   emailHint:row.email.replace(/^(.).*(@.*)$/,'$1•••$2')};
 }
 function preferences(user,scope){
  return {verified:Boolean(verifiedEmail(user.id)),events:Object.fromEntries(all('SELECT event,enabled FROM email_preferences WHERE account=? AND scope=?',user.id,scope).map(row=>[row.event,Boolean(row.enabled)]))};
 }
 function savePreferences(user,scope,data){
  transaction(()=>{
   for(const event of scope?categories:[...categories,'paused']){
    if(scope&&event==='invites')continue;
    const value=data[event];
    if(scope&&value==='inherit'){run('DELETE FROM email_preferences WHERE account=? AND scope=? AND event=?',user.id,scope,event);continue;}
    if(typeof value!=='boolean')throw fault(400,'Choose a delivery preference for each event.');
    run('INSERT INTO email_preferences VALUES (?,?,?,?) ON CONFLICT(account,scope,event) DO UPDATE SET enabled=excluded.enabled',user.id,scope,event,Number(value));
   }
  });
  return preferences(user,scope);
 }
 function enabled(account,scope,event){
  if(get("SELECT 1 FROM email_preferences WHERE account=? AND scope='' AND event='paused' AND enabled=1",account))return false;
  return Boolean(get('SELECT enabled FROM email_preferences WHERE account=? AND event=? AND scope IN (?,?) ORDER BY length(scope) DESC LIMIT 1',account,event,scope,'')?.enabled);
 }
 function queue(event,project,recipients,actor,section){
  for(const account of new Set(recipients)){
   if(!account||account===actor||!enabled(account,project.id,event)||!verifiedEmail(account))continue;
   const subject={feedback:'New feedback on your writing',replies:'A reply to your feedback',published:'A new story page was published',review:'A page is ready for review',invites:'You have a project invitation'}[event];
   const link=origin+'/#shared'+(section?'/project/'+project.id+'/'+section:'');
   run('INSERT INTO email_notification_jobs(id,account,project,event,subject,link,due) VALUES(?,?,?,?,?,?,?)',uuid(),account,project.id,event,subject,link,Date.now());
  }
 }
 let running=false,closed=false;
 async function flush(){
  if(running||closed)return;
  running=true;
  try{
   for(const job of all('SELECT * FROM email_notification_jobs WHERE due<=? ORDER BY due LIMIT 50',Date.now())){
    if(closed)break;
    const email=verifiedEmail(job.account);
    let allowed=false;
    if(job.event==='invites')allowed=Boolean(get('SELECT 1 FROM invitations WHERE recipient=? AND project=?',job.account,job.project));
    else{
     try{
      const access=accessFor(job.project,{id:job.account});
      allowed=job.event==='review'?access.staff:access.member||Boolean(get('SELECT 1 FROM project_follows WHERE account=? AND project=?',job.account,job.project));
     }catch{/* Project access was withdrawn. */}
    }
    if(!email||!allowed||!enabled(job.account,job.project,job.event)){
     run('DELETE FROM email_notification_jobs WHERE id=?',job.id);continue;
    }
    try{
     await deliver({id:job.id,channel:'email',purpose:job.event,to:email,subject:job.subject,link:job.link,
      body:'Open Netyarn to see the activity. Manage email delivery in Account under Email notifications.',settingsLink:origin+'/#shared/profile'});
     if(!closed)run('DELETE FROM email_notification_jobs WHERE id=?',job.id);
    }catch{
     if(!closed)run('UPDATE email_notification_jobs SET attempts=attempts+1,due=? WHERE id=?',
      Date.now()+Math.min(86400000,30000*2**Math.min(job.attempts,12)),job.id);
    }
   }
  }finally{running=false;}
 }
 const timer=setInterval(()=>void flush().catch(()=>{}),15000);
 timer.unref();
 return {sendInvite,invitations,withdraw,invalidate,join,preferences,savePreferences,queue,flush,close(){closed=true;clearInterval(timer);}};
}

module.exports={createAccountMail};
