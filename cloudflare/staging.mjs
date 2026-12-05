import {readFactor,factorChallenge,startFactor,finishFactor} from './account-factors.mjs';
import {hostedCommunity} from './community.mjs';
import {enrichStudioReview,revisionWorkflow} from './studio-review.mjs';
import {studioTranscribe,studioPdf,studioSearch} from './studio-media.mjs';
import {hostedInbox} from './inbox.mjs';
import {activityStatement,activities,deliverActivities,hostedConnect,preferences,reportOutcome,reviewOutcome} from './activity.mjs';
import {hostedQwenModel} from './studio-ai.mjs';
import {hostedProjectStudio} from './shared-studio.mjs';
import {runHostedStudioAi} from './studio-ai.mjs';
import {discoveryRequest,projectDiscoveryMetadata} from './discovery.mjs';
import {claimSiteAdminEnrollment,isSiteAdmin,siteAdminInbox,submitSiteReport} from './site-admin.mjs';
const encoder=new TextEncoder();
const minute=60000;
const roles=['reader','reviewer','contributor','steward'];
const audiences=['Personal','Invite only','Group','Guild','Public'];
const termsVersion='2026-12-04';
const uid=()=>crypto.randomUUID();
const hex=bytes=>Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
const random=length=>hex(crypto.getRandomValues(new Uint8Array(length)).buffer);
const hash=async value=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(value)));
const fault=(status,message)=>Object.assign(new Error(message),{status});
const json=(body,status=200,headers={})=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex','X-Content-Type-Options':'nosniff',...headers}});
const accountView=({id,handle,name})=>({id,handle,name});
const productionMode=env=>env.NETYARN_ENV==='production';
const environmentOf=env=>productionMode(env)?'production':'staging';
const productOf=env=>productionMode(env)?'Netyarn':'Netyarn staging';
function same(a,b){
 const left=encoder.encode(a),right=encoder.encode(b);
 return left.byteLength===right.byteLength&&crypto.subtle.timingSafeEqual(left,right);
}

function field(value,max,label,optional=false){
 if(typeof value!=='string'||value.length>max||(!optional&&!value.trim()))throw fault(400,'Enter a valid '+label+'.');
 return value.trim();
}
function handleOf(value){
 const handle=field(value,30,'handle').toLowerCase();
 if(!/^[a-z0-9][a-z0-9_-]{2,29}$/.test(handle))throw fault(400,'Use 3–30 letters, numbers, hyphens, or underscores for your handle.');
 return handle;
}
function emailOf(value){
 const email=field(value,254,'email address').toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw fault(400,'Enter a valid email address.');
 return email;
}
function choose(value,values,label){
 if(!values.includes(value))throw fault(400,'Choose a valid '+label+'.');
 return value;
}
function passwordOf(value){
 if(typeof value!=='string'||value.length<12||value.length>200)throw fault(400,'Use a password of 12–200 characters.');
 return value;
}
async function passwordHash(password,salt){
 const key=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
 return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:encoder.encode(salt),iterations:100000},key,256));
}
async function proofFor(env,id,code){
 if(!env.CODE_SECRET)throw fault(503,'Account verification is awaiting configuration.');
 const key=await crypto.subtle.importKey('raw',encoder.encode(env.CODE_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return hex(await crypto.subtle.sign('HMAC',key,encoder.encode(id+':'+code)));
}
function sessionCookie(env,value,maxAge){
 return '__Host-netyarn_'+environmentOf(env)+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+maxAge;
}
function cookieOf(env,request){
 const name='__Host-netyarn_'+environmentOf(env)+'=';
 const value=(request.headers.get('Cookie')||'').split(';').map(part=>part.trim()).find(part=>part.startsWith(name))?.slice(name.length);
 return /^[a-f0-9]{64}$/.test(value||'')?value:'';
}
async function sendResend(env,{id,to,subject,text}){
 if(!env.RESEND_API_KEY||!env.RESEND_FROM)throw fault(503,'Email delivery is awaiting Resend configuration.');
 let response;
 try{
  response=await fetch('https://api.resend.com/emails',{
   method:'POST',signal:AbortSignal.timeout(8000),headers:{
    Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'netyarn-'+environmentOf(env)+'/'+id
   },
   body:JSON.stringify({from:env.RESEND_FROM,to:[to],subject,text})
  });
 }catch{throw fault(503,'Email delivery is temporarily unavailable.');}
 if(!response.ok)throw fault(503,'Resend could not deliver this email. Check the sender configuration.');
}

function database(env){
 const stmt=(query,...values)=>env.DB.prepare(query).bind(...values);
 return {
  stmt,
  get:(query,...values)=>stmt(query,...values).first(),
  all:async(query,...values)=>(await stmt(query,...values).all()).results,
  run:(query,...values)=>stmt(query,...values).run(),
  batch:statements=>env.DB.batch(statements)
 };
}
async function notifySupport(env,db,deliver,reference){
 if(!env.SUPPORT_INBOX)return;
 const now=Date.now();
 const pending=await db.get(`UPDATE support_requests SET alert_attempts=alert_attempts+1,alert_next=?
  WHERE id=? AND alert_sent IS NULL AND alert_next<=? RETURNING topic,alert_attempts`,now+10*minute,reference,now);
 if(!pending)return;
 try{
  await deliver(env,{id:'support-'+reference,to:env.SUPPORT_INBOX,subject:'Netyarn support · '+pending.topic,
   text:'A new Netyarn support request is ready for review.\n\nReference: '+reference+
    '\nTopic: '+pending.topic+'\n\nOpen the '+environmentOf(env)+' D1 support_requests table to read and respond to the request.'});
 }catch{
  await db.run('UPDATE support_requests SET alert_next=? WHERE id=? AND alert_sent IS NULL',
   now+Math.min(1440,5*2**Math.min(pending.alert_attempts,9))*minute,reference);
  return;
 }
 await db.run('UPDATE support_requests SET alert_sent=? WHERE id=?',Date.now(),reference);
}
async function boundedJson(request){
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')||''))throw fault(415,'Send JSON.');
 const reader=request.body?.getReader();
 const decoder=new TextDecoder();
 let total=0,text='';
 try{
  if(!reader)throw fault(400,'Send a JSON object.');
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   total+=value.byteLength;
   if(total>900000){await reader.cancel();throw fault(413,'This request is too large.');}
   text+=decoder.decode(value,{stream:true});
  }
  const value=JSON.parse(text+decoder.decode());
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error();
  return value;
 }catch(error){throw error.status?error:fault(400,'Send a valid JSON object.');}
}
async function rate(db,key,limit){
 const name=await hash(key), window=Math.floor(Date.now()/(15*minute));
 const row=await db.get(`INSERT INTO rate_limits VALUES (?,?,1)
  ON CONFLICT(name,window) DO UPDATE SET count=count+1 RETURNING count`,name,window);
 if(row.count>limit)throw fault(429,'Too many attempts. Try again in a few minutes.');
}
async function issueSession(db,env,user,prior,extra={}){
 const raw=random(32), expiry=7*24*60*60;
 const statements=[db.stmt('INSERT INTO sessions SELECT ?,id,? FROM accounts WHERE id=? AND password_hash=?',
  await hash(raw),Date.now()+expiry*1000,user.id,user.password_hash)];
 if(prior)statements.unshift(db.stmt('DELETE FROM sessions WHERE proof=?',prior));
 const results=await db.batch(statements);
 if(!results.at(-1).meta.changes)throw fault(401,'Sign in with your current password.');
 await claimSiteAdminEnrollment(db,user);
 return json({account:accountView(user),siteAdmin:await isSiteAdmin(db,user),...extra},200,{'Set-Cookie':sessionCookie(env,raw,expiry)});
}
async function checkPassword(user,value){
 const actual=await passwordHash(passwordOf(value),user?.salt||'staging-account-timing-salt');
 return Boolean(user&&same(actual,user.password_hash));
}
async function inviteByToken(db,token){
 if(!/^[a-f0-9]{64}$/.test(token||''))return null;
 return db.get(`SELECT i.*,p.title,p.audience,a.name sender_name FROM email_invites i
  JOIN projects p ON p.id=i.project AND p.owner=i.sender JOIN accounts a ON a.id=i.sender
  WHERE i.proof=? AND i.sent=1 AND i.expires>? AND p.audience<>'Personal' AND p.space_id IS NULL`,await hash(token),Date.now());
}
async function codeStart(db,env,deliver,user,purpose,email,signup=false){
 if(!env.RESEND_API_KEY||!env.RESEND_FROM)throw fault(503,'Staging email delivery is awaiting Resend configuration.');
 const id=random(24);
 // Rejection sampling avoids favoring some six-digit codes.
 const number=new Uint32Array(1);
 do{crypto.getRandomValues(number);}while(number[0]>=4294000000);
 const code=String(number[0]%1000000).padStart(6,'0'),expires=Date.now()+10*minute;
 await db.run(`INSERT INTO auth_codes(id,account,purpose,email,proof,expires) VALUES (?,?,?,?,?,?)
  ON CONFLICT(account,purpose) DO UPDATE SET id=excluded.id,email=excluded.email,proof=excluded.proof,expires=excluded.expires,attempts=0,claim=NULL`,
  id,user.id,purpose,email,await proofFor(env,id,code),expires);
 try{
  await deliver(env,{id,to:email,
   subject:purpose==='reset'?'Reset your '+productOf(env)+' password':signup?'Confirm your '+productOf(env)+' signup':'Verify your '+productOf(env)+' email',
   text:'Your '+productOf(env)+' code is '+code+'. It expires in ten minutes. If you did not request it, you can ignore this message.'});
 }catch(error){await db.run('DELETE FROM auth_codes WHERE id=?',id);throw error;}
 return {id,destination:email.replace(/^(.).*(@.*)$/,'$1•••$2')};
}
async function codeCheck(db,env,user,purpose,data){
 const code=field(data.code,6,'verification code');
 if(!/^\d{6}$/.test(code))throw fault(400,'Enter a six-digit code.');
 const row=await db.get(`UPDATE auth_codes SET attempts=attempts+1
  WHERE account=? AND purpose=? AND expires>? AND attempts<5 AND claim IS NULL AND (? IS NULL OR id=?)
  RETURNING *`,user.id,purpose,Date.now(),data.challenge??null,data.challenge??null);
 if(!row||!same(row.proof,await proofFor(env,row.id,code)))throw fault(400,'That code is incorrect or has expired.');
 return row;
}
async function finishCode(db,row,change,values,revoke=false){
 const claim=random(16);
 const statements=[
  db.stmt('UPDATE auth_codes SET claim=? WHERE id=? AND claim IS NULL AND expires>?',claim,row.id,Date.now()),
  db.stmt(change+' AND EXISTS (SELECT 1 FROM auth_codes WHERE id=? AND claim=?)',...values,row.id,claim)
 ];
 if(revoke)statements.push(db.stmt('DELETE FROM sessions WHERE account=? AND EXISTS (SELECT 1 FROM auth_codes WHERE id=? AND claim=?)',row.account,row.id,claim));
 statements.push(db.stmt('DELETE FROM auth_codes WHERE id=? AND claim=?',row.id,claim));
 const [,updated]=await db.batch(statements);
 if(!updated.meta.changes)throw fault(400,'That verification code has expired.');
}

async function publicProject(db,id){
 return db.get(`SELECT p.* FROM projects p WHERE p.id=? AND p.audience='Public' AND
  EXISTS (SELECT 1 FROM site_visible_pages r WHERE r.project=p.id AND r.parent IS NULL AND r.status='published')`,id);
}
async function projectAccess(db,id,user){
 const project=await db.get(`SELECT p.*,r.role AS membership,s.kind AS community_kind,COALESCE(s.archived,0) AS archived
  FROM projects p LEFT JOIN hosted_project_roles r ON r.project=p.id AND r.account=?
  LEFT JOIN community_spaces s ON s.id=p.space_id WHERE p.id=?`,user.id,id);
 if(!project)throw fault(404,'Project unavailable.');
 project.audience=project.community_kind||project.audience;
 const role=project.membership;
 if(!role&&!await publicProject(db,id))throw fault(404,'Project unavailable.');
 return {project,role:role||'visitor',member:Boolean(role)};
}
async function projectPages(db,id,user='',staff=false){
 const rows=await db.all(`SELECT p.*,a.name authorName,a.handle authorHandle,
  EXISTS(SELECT 1 FROM site_hidden_images WHERE page=p.id) AS hide_image,
  (SELECT AVG(stars) FROM project_ratings WHERE page=p.id) rating_average,
  (SELECT COUNT(*) FROM project_ratings WHERE page=p.id) rating_count,
  (SELECT stars FROM project_ratings WHERE page=p.id AND account=?) rating_mine
  FROM site_visible_pages p JOIN accounts a ON a.id=p.author WHERE p.project=?
   AND (p.status='published' OR p.author=? OR ?=1) ORDER BY p.created,p.id`,user,id,user,Number(staff));
 return rows.map(({metadata,hide_image,rating_average,rating_count,rating_mine,...page})=>({...page,...JSON.parse(metadata),
  ...(hide_image?{image:'',alt:''}:{}),
  hidden:0,rating:{average:Math.round((rating_average||0)*10)/10,count:rating_count,mine:rating_mine||0}}));
}
async function publicRead(db,id,selected,user){
 const project=await publicProject(db,id);
 if(!project)throw fault(404,'This public story is unavailable.');
 const pages=await projectPages(db,id), root=pages.find(page=>!page.parent);
 const page=pages.find(page=>page.id===selected)||root;
 if(!page)throw fault(404,'This public story is unavailable.');
 const byId=new Map(pages.map(item=>[item.id,item])),path=[];
 for(let cursor=page;cursor;cursor=byId.get(cursor.parent))path.unshift({id:cursor.id,title:cursor.title});
 return {project:{id:project.id,title:project.title,kind:project.kind,summary:project.summary},
  page,path,children:pages.filter(item=>item.parent===page.id),feedback:[],
  following:Boolean(user&&await db.get('SELECT 1 FROM project_follows WHERE account=? AND project=?',user.id,id)),unavailable:Boolean(selected&&selected!==page.id)};
}
async function availableProjectSpaces(db,user){
 return db.all(`SELECT DISTINCT s.id,s.kind,s.title FROM community_spaces s
  LEFT JOIN community_members m ON m.space=s.id AND m.account=? WHERE s.kind IN ('Group','Guild')
  AND s.archived=0 AND (s.owner=? OR m.account IS NOT NULL) ORDER BY s.title`,user.id,user.id);
}
async function projectAudience(db,user,data){
 const audience=choose(data.audience,audiences,'audience');
 if(!['Group','Guild'].includes(audience))return {audience,space:null};
 const space=(await availableProjectSpaces(db,user)).find(item=>item.id===data.spaceId&&item.kind===audience);
 if(!space)throw fault(404,'Choose a community you belong to.');
 return {audience:'Invite only',space:space.id};
}
async function projectDetail(db,id,user){
 const {project,role,member}=await projectAccess(db,id,user);
 const owner=role==='owner',staff=owner||role==='steward';
 const pages=await projectPages(db,id,member?user.id:'',staff);
 const critiques=await db.all(`SELECT c.*,a.name authorName,a.handle authorHandle FROM site_visible_critiques c
  JOIN accounts a ON a.id=c.author JOIN site_visible_pages p ON p.id=c.page
  WHERE c.project=? AND (p.status='published' OR p.author=? OR ?=1) ORDER BY c.created,c.id`,id,member?user.id:'',Number(staff));
 const drafts=await hostedProjectStudio(db).drafts(id,user.id,member);
 const emailInvitations=owner?await db.all(`SELECT id,email,role,expires FROM email_invites WHERE project=?
  AND sent=1 AND accepted IS NULL AND expires>? ORDER BY expires DESC`,id,Date.now()):[];
 const members=owner?await db.all(`SELECT a.name,a.handle,m.role FROM hosted_project_roles m
  JOIN accounts a ON a.id=m.account WHERE m.project=? AND m.role<>'owner' ORDER BY a.handle`,id):[];
 return {...project,role,member,staff,pages,emailInvitations,members,communities:owner?await availableProjectSpaces(db,user):[],
  drafts,...await enrichStudioReview(db,id,critiques,member,pages),editions:[],invitations:[],reports:[],decisions:[],chat:[],tags:[],emailPreferences:null};
}
async function sendProjectInvite(db,env,deliver,project,user,data){
 if(project.space_id)throw fault(409,'Invite this reader through the linked community.');
 if(project.audience==='Personal')throw fault(409,'Change the audience to Invite only or Public before inviting readers.');
 if(!user.email_verified)throw fault(403,'Verify your own recovery email before sending an invitation.');
 if(!env.RESEND_API_KEY||!env.RESEND_FROM)throw fault(503,'Staging email delivery is awaiting Resend configuration.');
 const email=emailOf(data.email),role=choose(data.role,roles,'project role');
 await rate(db,'invite-sender:'+user.id,8);
 await rate(db,'invite-recipient:'+email,4);
 const id=uid(),token=random(32);
 await db.run('INSERT INTO email_invites(id,proof,project,sender,email,role,expires) VALUES (?,?,?,?,?,?,?)',
  id,await hash(token),project.id,user.id,email,role,Date.now()+7*24*60*minute);
 try{
  await deliver(env,{id,to:email,subject:'You’re invited to a '+productOf(env)+' project',
   text:'Open your invitation within seven days and verify this address before joining.\n\n'+env.CANONICAL_ORIGIN+'/#shared/join/'+token});
 }catch(error){await db.run('DELETE FROM email_invites WHERE id=? AND sent=0',id);throw error;}
 await db.run('UPDATE email_invites SET sent=1 WHERE id=?',id);
 return json({ok:true});
}
async function claimInvite(db,invite,user){
 if(!user?.email_verified||user.email!==invite.email)throw fault(403,'Verify the email address that received this invitation.');
 if(invite.accepted){
  if(invite.accepted!==user.id||!await db.get('SELECT 1 FROM hosted_project_roles WHERE project=? AND account=?',invite.project,user.id))
   throw fault(404,'This invitation is unavailable.');
  return json({project:invite.project});
 }
 // Guard each statement against withdrawal, changed audience, or a concurrent claim.
 const predicate=` FROM email_invites i JOIN projects p ON p.id=i.project
  JOIN accounts a ON a.id=? AND a.email_verified=1 AND a.email=i.email
  WHERE i.id=? AND i.expires>? AND i.sent=1 AND p.audience<>'Personal' AND p.space_id IS NULL`;
 const now=Date.now();
 const [claimed]=await db.batch([
  db.stmt(`UPDATE email_invites SET accepted=? WHERE id=? AND accepted IS NULL
   AND EXISTS (SELECT 1 ${predicate})`,user.id,invite.id,user.id,invite.id,now),
  db.stmt(`INSERT INTO members(project,account,role) SELECT i.project,?,i.role ${predicate}
   AND i.accepted=? AND changes()=1 ON CONFLICT(project,account) DO NOTHING`,user.id,user.id,invite.id,now,user.id)
 ]);
 if(!claimed.meta.changes)throw fault(404,'This invitation is unavailable.');
 return json({project:invite.project});
}
async function stageRequest(request,env,deliver){
 const origin=new URL(request.url).origin;
 const path=new URL(request.url).pathname;
 if(!path.startsWith('/api/'))return env.ASSETS.fetch(request);
 if(path==='/api/staging/health'&&request.method==='GET'){
  await database(env).get('SELECT id FROM accounts LIMIT 1');
  return json({environment:'staging',database:true,signupConfigured:Boolean(env.STAGING_SIGNUP_CODE),
   emailConfigured:Boolean(env.RESEND_API_KEY&&env.RESEND_FROM&&env.CODE_SECRET)});
 }
 if(!path.startsWith('/api/shared/'))throw fault(501,'This integration is unavailable on this site.');
 if(!['GET','POST'].includes(request.method))throw fault(405,'Method unavailable.');
 const post=request.method==='POST';
 if(post&&(request.headers.get('Origin')!==origin||request.headers.get('Sec-Fetch-Site')==='cross-site'))throw fault(403,'Open Netyarn from its own address.');
 const operation=path.slice('/api/shared/'.length);
 const db=database(env);
 const cookie=cookieOf(env,request), prior=cookie?await hash(cookie):null;
 const user=prior?await db.get(`SELECT a.* FROM sessions s JOIN accounts a ON a.id=s.account
  WHERE s.proof=? AND s.expires>?`,prior,Date.now()):null;
 const ip=request.headers.get('CF-Connecting-IP')||'local';
 if(operation.startsWith('discovery/')){
  const unverified=productionMode(env)&&user&&!user.email_verified;
  if(unverified){
   const publicRead=!post&&/^(catalog|facets|author\/|media\/)/.test(operation.slice('discovery/'.length));
   if(!publicRead)throw fault(403,'Confirm your email to open your Workshop or change discovery settings.');
  }
  const member=unverified?null:user;
  const result=await discoveryRequest(db,{method:request.method,path:operation.slice('discovery/'.length),
   query:new URL(request.url).searchParams,user:member,input:post?await boundedJson(request):undefined,pages:'site_visible_pages',hostedRoles:true,
   access:id=>projectAccess(db,id,member),limit:()=>rate(db,'discovery:'+member.id,180),
   atomic:steps=>db.batch(steps.map(([sql,...values])=>db.stmt(sql,...values)))});
  if(result.media)return new Response(result.media.bytes,{headers:{'Content-Type':result.media.type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  return json(result);
 }
 if(operation==='support'&&post){
  const data=await boundedJson(request);
  const topic=choose(data.topic,['account','privacy','safety','copyright','accessibility','feedback'],'support topic');
  const email=emailOf(data.email),message=field(data.message,4000,'message');
  const url=field(data.url??'',1000,'page link',true);
  if(message.length<10)throw fault(400,'Please include at least 10 characters about the issue.');
  if(url){
   let parsed;
   try{parsed=new URL(url);}catch{throw fault(400,'Enter a complete page link.');}
   if(!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password)
    throw fault(400,'Enter a page link that starts with https:// or http://.');
  }
  await rate(db,'support:ip:'+ip,4);
  await rate(db,'support:site',60);
  const reference=uid();
  await db.run('INSERT INTO support_requests (id,topic,email,url,message,received) VALUES (?,?,?,?,?,?)',
   reference,topic,email,url,message,Date.now());
  try{await notifySupport(env,db,deliver,reference);}
  catch(error){console.warn('Support alert is queued',error.name);}
  return json({reference},201);
 }
 if(operation==='session'&&!post)return json({account:user?accountView(user):null,environment:environmentOf(env),studioAi:Boolean(env.AI),siteAdmin:await isSiteAdmin(db,user),
  ...(productionMode(env)?{emailVerified:Boolean(user?.email_verified)}:{})});
 if(operation==='register'&&post){
  const data=await boundedJson(request);
  if(data.termsVersion!==termsVersion)throw fault(400,'Confirm that you are 18 or older and accept the current Terms of use.');
  await rate(db,'register:'+ip,8);
  const production=productionMode(env);
  const email=data.email||production?emailOf(data.email):null;
  if(production){
   if(!env.RESEND_API_KEY||!env.RESEND_FROM||!env.CODE_SECRET)throw fault(503,'Signup email is temporarily unavailable.');
   await rate(db,'register-email:'+email,4);
  }else{
   const invite=await inviteByToken(db,data.invite);
   const approved=typeof data.stagingCode==='string'&&env.STAGING_SIGNUP_CODE&&same(data.stagingCode,env.STAGING_SIGNUP_CODE);
   if(!approved&&(!invite||invite.accepted||!email||email!==invite.email))throw fault(403,'Use the staging sign-up code or register from your project invitation with the invited email.');
  }
  const account={id:uid(),handle:handleOf(data.handle),name:field(data.name,80,'pen name')};
  const salt=random(16),secret=await passwordHash(passwordOf(data.password),salt),name=field(data.realName,160,'real name');
  const [result]=await db.batch([
   db.stmt('INSERT INTO accounts VALUES (?,?,?,?,?,?,?,0) ON CONFLICT(handle) DO NOTHING',
    account.id,account.handle,account.name,name,salt,secret,email),
   db.stmt('INSERT INTO terms_acceptances (account,version,accepted) SELECT id,?,? FROM accounts WHERE id=?',
    termsVersion,Date.now(),account.id)
  ]);
  if(!result.meta.changes)throw fault(409,'That handle is unavailable.');
  let verification;
  if(email&&env.RESEND_API_KEY&&env.RESEND_FROM&&env.CODE_SECRET){
   try{verification=await codeStart(db,env,deliver,account,'email',email,true);}
   catch(error){
    if(error.status!==503)throw error;
    verification={deliveryFailed:true};
   }
  }
  return issueSession(db,env,{...account,password_hash:secret},prior,{...(verification?{verification}:{}),...(production?{emailVerified:false}:{})});
 }
 if(operation==='login'&&post){
  const data=await boundedJson(request),handle=handleOf(data.handle);
  await rate(db,'login-ip:'+ip,45);
  await rate(db,'login-account:'+handle,15);
  const account=await db.get('SELECT * FROM accounts WHERE handle=?',handle);
  if(!await checkPassword(account,data.password))throw fault(401,'The handle or password is incorrect.');
  const factor=await readFactor(db,account);
  if(factor)return json({challenge:await factorChallenge(db,account,'login',factor.secret)});
  return issueSession(db,env,account,prior,productionMode(env)?{emailVerified:Boolean(account.email_verified)}:{});
 }
 if(operation==='auth-login-code'&&post){
  await rate(db,'factor-login:'+ip,45);
  const {account}=await finishFactor(db,env,'login',await boundedJson(request),null,prior);
  return issueSession(db,env,account,prior,{emailVerified:Boolean(account.email_verified)});
 }
 if(operation==='logout'&&post){
  if(prior)await db.run('DELETE FROM sessions WHERE proof=?',prior);
  return json({ok:true},200,{'Set-Cookie':sessionCookie(env,'',0)});
 }
 if(['auth-forgot','auth-reset'].includes(operation)&&post){
  const data=await boundedJson(request),handle=handleOf(data.handle);
  await rate(db,operation+':'+ip,18);
  await rate(db,operation+':'+handle,8);
  const owner=await db.get('SELECT id,email FROM accounts WHERE handle=? AND email_verified=1',handle);
  if(operation==='auth-forgot'){
   if(owner)try{await codeStart(db,env,deliver,owner,'reset',owner.email);}catch(error){if(error.status!==503)throw error;}
   return json({ok:true});
  }
  if(!owner)throw fault(400,'That code is incorrect or has expired.');
  const row=await codeCheck(db,env,owner,'reset',data),salt=random(16);
  await finishCode(db,row,'UPDATE accounts SET salt=?,password_hash=? WHERE id=? AND email=? AND email_verified=1',
   [salt,await passwordHash(passwordOf(data.password),salt),owner.id,row.email],true);
  return json({ok:true});
 }
 const join=/^email-join\/([a-f0-9]{64})$/.exec(operation);
 if(join){
  const invite=await inviteByToken(db,join[1]);
  if(!invite||(invite.accepted&&(invite.accepted!==user?.id||
   !await db.get('SELECT 1 FROM hosted_project_roles WHERE project=? AND account=?',invite.project,user.id))))
   throw fault(404,'This invitation has expired or is unavailable.');
  if(post){
   if(!user)throw fault(401,'Sign in before accepting.');
   return claimInvite(db,invite,user);
  }
  const emailMatches=Boolean(user?.email_verified&&user.email===invite.email);
  return json({title:emailMatches?invite.title:null,role:invite.role,sender:invite.sender_name,emailMatches,
   accepted:invite.accepted===user?.id,emailHint:invite.email.replace(/^(.).*(@.*)$/,'$1•••$2')});
 }
 const read=/^public-story\/([a-f0-9-]{36})(?:\/([a-f0-9-]{36}))?$/.exec(operation);
 if(read&&!post)return json(await publicRead(db,read[1],read[2],user));
 if(operation==='discover'&&!post){
  const projects=await db.all(`SELECT p.id,p.title,p.kind,p.summary,a.name authorName,a.handle FROM projects p
   JOIN accounts a ON a.id=p.owner WHERE p.audience='Public'
   AND EXISTS(SELECT 1 FROM site_visible_pages r WHERE r.project=p.id AND r.parent IS NULL AND r.status='published') ORDER BY p.created DESC LIMIT 100`);
  return json({projects:projects.map(project=>({...project,tags:[],followed:false,storyFollowed:false})),writers:[],authors:[]});
 }
 if(!user)throw fault(401,'Sign in to your Netyarn account.');
 const adminRoute=/^admin(?:\/(support|report)\/([a-f0-9-]+))?$/.exec(operation);
 if(adminRoute){
  const [,category,id]=adminRoute,query=new URL(request.url).searchParams;
  if(post&&!category)throw fault(405,'Choose a request or report.');
  return json(await siteAdminInbox(db,{admin:user,category,id,filter:{
   category:choose(query.get('category')||'all',['all','support','report'],'category'),
   state:choose(query.get('state')||'open',['all','open','closed'],'state')
  },data:post?await boundedJson(request):undefined}));
 }
 if(productionMode(env)&&!user.email_verified&&!['auth-security','auth-email-start','auth-email-confirm','profile'].includes(operation))throw fault(403,'Confirm your email to open the Workshop.');

 if(operation==='auth-security'&&!post)return json({email:user.email||'',verified:Boolean(user.email_verified),
  method:(await readFactor(db,user))?'totp':'',phone:''});
 if(post&&['auth-factor-start','auth-disable-start','auth-factor-confirm','auth-disable-confirm'].includes(operation)){
  await rate(db,'factor-settings:'+user.id,24);
  const data=await boundedJson(request),purpose=operation.includes('disable')?'disable':'enable';
  if(operation.endsWith('-start')){
   if(!await checkPassword(user,data.password))throw fault(401,'The current password is incorrect.');
   return json(await startFactor(db,env,user,purpose,data));
  }
  const {codes}=await finishFactor(db,env,purpose,data,user,prior);
  return json({ok:true,codes});
 }
 if(operation==='auth-email-start'&&post){
  const data=await boundedJson(request);
  await rate(db,'verify-email:'+user.id,6);
  const email=emailOf(data.email);
  await rate(db,'verify-destination:'+email,4);
  if(!await checkPassword(user,data.password))throw fault(401,'The current password is incorrect.');
  return json(await codeStart(db,env,deliver,user,'email',email));
 }
 if(operation==='auth-email-confirm'&&post){
  await rate(db,'verify-code:'+user.id,20);
  const data=await boundedJson(request);
  if(!/^[a-f0-9]{48}$/.test(data.challenge||''))throw fault(400,'Start email verification again.');
  const row=await codeCheck(db,env,user,'email',data);
  await finishCode(db,row,'UPDATE accounts SET email=?,email_verified=1 WHERE id=?',[row.email,user.id]);
  const verified={...user,email:row.email,email_verified:1};
  await claimSiteAdminEnrollment(db,verified);
  return json({ok:true,siteAdmin:await isSiteAdmin(db,verified)});
 }
 if(operation==='profile'&&!post)return json({account:accountView(user),tags:[],avatar:null});
 if(operation==='profile'&&post){
  const data=await boundedJson(request),name=field(data.name,80,'pen name');
  await db.run('UPDATE accounts SET name=? WHERE id=?',name,user.id);
  return json({account:accountView({...user,name})});
 }
 if(operation==='email-preferences')return json(await preferences(db,user,'',request.method,post?await boundedJson(request):null));
 const reviewLink=/^review-outcome\/([a-f0-9-]{36})\/([a-f0-9-]{36})\/([a-f0-9-]{36})$/.exec(operation);
 if(reviewLink&&!post)return json(await reviewOutcome(db,user,...reviewLink.slice(1)));
 const outcome=/^report-outcome\/([a-f0-9-]{36})\/([a-f0-9-]{36})$/.exec(operation);
 if(outcome&&!post)return json(await reportOutcome(db,user,outcome[1],outcome[2]));
 if(operation==='activity-notices')return json(await activities(db,user,request.method,post?await boundedJson(request):null));
 if(['connections','bridge-preferences','dismiss-suggestion','home-suggestions'].includes(operation)){
  if(post)await rate(db,'hosted-connect:'+user.id,45);
  return json(await hostedConnect(db,user,operation,request.method,post?await boundedJson(request):null));
 }
 if(operation.startsWith('chat-')){
  const inbox=hostedInbox(db,user);
  if(operation==='chat-inbox'&&!post)return json(await inbox.list());
  if(operation==='chat-unread'&&!post)return json(await inbox.unread());
  if(operation==='chat-send'&&post){
   await rate(db,'hosted-chat:'+user.id,150);
   return json(await inbox.send(await boundedJson(request)));
  }
  if(operation==='chat-read'&&post)return json(await inbox.read(await boundedJson(request)));
  if(operation==='chat-report'&&post){
   await rate(db,'site-report:'+user.id,8);
   return json(await inbox.report(await boundedJson(request)),201);
  }
  if(operation==='chat-ai'&&post){
   const data=await boundedJson(request),text=field(data.text,5000,'message draft');
   if(!env.AI)throw fault(503,'NetyarnAI is temporarily unavailable.');
   await rate(db,'hosted-chat-ai:'+user.id,6);
   const response=await env.AI.run(hostedQwenModel,{messages:[
    {role:'system',content:'Turn the writer’s brief into one friendly message. Preserve intent and avoid invented details. Return only the draft.'},
    {role:'user',content:text}],max_tokens:600,chat_template_kwargs:{enable_thinking:false}});
   const result=response.choices?.[0]?.message?.content||response.response;
   if(typeof result!=='string'||!result.trim()||result.length>5000)throw fault(502,'NetyarnAI did not return a usable draft.');
   return json({text:result.trim()});
  }
  const thread=/^chat-thread\/(direct|room|community)\/([a-z0-9_-]{3,36})(?:\/(\d{1,16}))?$/.exec(operation);
  if(thread&&!post)return json(await inbox.history(thread[1],thread[2],Number(thread[3])||null));
  throw fault(404,'Conversation unavailable.');
 }
 if(operation==='community'||operation.startsWith('community/')||operation==='community-notifications')
  return json(await hostedCommunity(db,operation,request.method,user,()=>boundedJson(request),
   ()=>isSiteAdmin(db,user),()=>rate(db,'community:'+user.id,180)));
 if(operation==='projects'&&!post){
  const projects=await db.all(`SELECT p.id,p.title,p.summary,p.kind,p.created,COALESCE(s.kind,p.audience) AS audience,r.role
   FROM projects p JOIN hosted_project_roles r ON r.project=p.id AND r.account=?
   LEFT JOIN community_spaces s ON s.id=p.space_id ORDER BY p.created DESC`,user.id);
  return json({projects,invitations:[]});
 }
 if(operation==='projects'&&post){
  const data=await boundedJson(request);
  await rate(db,'new-project:'+user.id,15);
  if(data.start!==undefined)choose(data.start,['blank','seed'],'starting point');
  const id=uid(),now=Date.now(),draftId=data.start==='blank'?uid():null;
  const metadata=projectDiscoveryMetadata(data),scope=await projectAudience(db,user,data);
  await db.batch([
   db.stmt('INSERT INTO projects (id,owner,title,kind,audience,summary,created,space_id) VALUES (?,?,?,?,?,?,?,?)',id,user.id,field(data.title,180,'title'),
    draftId?'Branching story':choose(data.kind,['Branching story','Draft workshop','Picture book'],'format'),scope.audience,
    field(data.summary??'',2000,'summary',true),now,scope.space),
   draftId?db.stmt("INSERT INTO drafts(id,project,owner,title,body,version,updated) VALUES (?,?,?,'','',1,?)",draftId,id,user.id,now):
    db.stmt('INSERT INTO pages(id,project,author,parent,title,body,created) VALUES (?,?,?,NULL,?,?,?)',
     uid(),id,user.id,field(data.seedTitle,180,'seed title'),field(data.seed,60000,'seed'),now),
   db.stmt('INSERT INTO discovery_projects(project,metadata) VALUES (?,?)',id,JSON.stringify(metadata))
  ]);
  return json({id,draftId},201);
 }
 const target=/^project\/([a-f0-9-]{36})(?:\/([a-z-]+))?$/.exec(operation);
 if(target){
  const [,id,action]=target;
  if(post&&action==='site-report'){
   const access=await projectAccess(db,id,user);
   return json(await submitSiteReport(db,{...access,user,data:await boundedJson(request),
    limit:()=>rate(db,'site-report:'+user.id,8)}),201);
  }
  if(['studio-speech','studio-pdf','studio-research'].includes(action)){
   const access=await projectAccess(db,id,user);
   if(access.project.archived||!['owner','steward','contributor','reviewer'].includes(access.role))
    throw fault(403,'This action requires access to Writing Studio.');
   if(action==='studio-speech'&&!post)return json({ready:Boolean(env.AI)});
   if(!post)throw fault(405,'Send a Studio request.');
   if(action==='studio-speech')return json(await studioTranscribe(env,request,async()=>{
    await rate(db,'studio-speech:'+user.id,220);
    await rate(db,'studio-speech:site',700);
   }));
   await rate(db,action+':'+user.id,action==='studio-pdf'?8:20);
   return json(action==='studio-pdf'?await studioPdf(env,request,async()=>{}):await studioSearch(await boundedJson(request)));
  }
  if(post&&action==='studio-ai'){
   const access=await projectAccess(db,id,user);
   const result=await runHostedStudioAi({env,db,...access,user,data:await boundedJson(request),signal:request.signal,limit:async(resuming)=>{
    const scope=resuming?'studio-ai-resume':'studio-ai';
    await rate(db,scope+':user:'+user.id,resuming?6:3);
    await rate(db,scope+':site',resuming?18:8);
   }});
   return result instanceof Response?result:json(result);
  }
  if(!post&&!action)return json({project:await projectDetail(db,id,user)});
  if(action==='email-preferences'){
   const {member}=await projectAccess(db,id,user);
   if(!member&&!await db.get('SELECT 1 FROM project_follows WHERE project=? AND account=?',id,user.id))
    throw fault(404,'Project unavailable.');
   return json(await preferences(db,user,id,request.method,post?await boundedJson(request):null));
  }
  if(post&&['open-revision','publish-revision','suggest-edits','reanchor-critique'].includes(action)){
   const {project,role}=await projectAccess(db,id,user);
   await rate(db,'studio-review:'+user.id,60);
   return json(await revisionWorkflow(db,{project,user,role,operation:action,data:await boundedJson(request),
    pageView:(page,project)=>db.get('SELECT * FROM site_visible_pages WHERE id=? AND project=?',String(page||''),project),
    guard:`EXISTS(SELECT 1 FROM hosted_project_roles r JOIN projects p ON p.id=r.project LEFT JOIN community_spaces s ON s.id=p.space_id
     WHERE r.project=? AND r.account=? AND r.role<>'reader' AND COALESCE(s.archived,0)=0)`,guardValues:[id,user.id],
    notice:({type,page,suggestion,author,snapshot})=>activityStatement(db,{
     kind:type==='proposal'?'edit-proposal':'edit-decision',actor:user.id,scope:id,target:page,detail:suggestion,
     sql:type==='proposal'?'SELECT ? AS account WHERE EXISTS(SELECT 1 FROM studio_suggestions WHERE id=?)':
      'SELECT ? AS account WHERE EXISTS(SELECT 1 FROM studio_page_versions WHERE id=?)',args:[author,snapshot||suggestion]
    })
   }));
  }
  if(post&&['draft','checkpoint','restore-draft','submit','review','critique','rate'].includes(action)){
   const {project,role}=await projectAccess(db,id,user);
   if(project.archived)throw fault(409,'Reopen the linked group before changing this project.');
   return json(await hostedProjectStudio(db).handle(action,project,user,role,await boundedJson(request)));
  }
  if(post&&['email-invite','withdraw-email-invite','settings','member'].includes(action)){
   const {project,role}=await projectAccess(db,id,user);
   if(role!=='owner')throw fault(403,'The project owner manages invitations and audience.');
   const data=await boundedJson(request);
   if(action==='email-invite')return sendProjectInvite(db,env,deliver,project,user,data);
   if(action==='withdraw-email-invite')await db.run('DELETE FROM email_invites WHERE project=? AND id=? AND accepted IS NULL',id,field(data.id,36,'invitation'));
   if(action==='member'){
    const member=await db.get("SELECT a.id FROM accounts a JOIN hosted_project_roles m ON m.account=a.id WHERE m.project=? AND m.role<>'owner' AND a.handle=?",id,handleOf(data.handle));
    if(!member)throw fault(404,'Project member unavailable.');
    const next=choose(data.role,[...roles,'none'],'project role');
    if(next==='none'&&project.space_id)throw fault(409,'Remove access from the linked community’s membership page.');
    if(next==='none')await db.run('DELETE FROM members WHERE project=? AND account=?',id,member.id);
    else await db.run('INSERT INTO members(project,account,role) VALUES(?,?,?) ON CONFLICT(project,account) DO UPDATE SET role=excluded.role',id,member.id,next);
   }
   if(action==='settings'){
    const scope=await projectAudience(db,user,data);
    const [updated]=await db.batch([
     db.stmt(`UPDATE projects SET audience=?,space_id=? WHERE id=? AND (?<>'Personal' OR space_id IS NOT NULL OR
      NOT EXISTS (SELECT 1 FROM members WHERE project=?))`,scope.audience,scope.space,id,scope.audience,id),
     db.stmt('DELETE FROM members WHERE project=? AND changes()=1 AND ? IS NOT ?',id,project.space_id,scope.space),
     db.stmt(`DELETE FROM email_invites WHERE project=? AND accepted IS NULL AND
      EXISTS (SELECT 1 FROM projects WHERE id=? AND (audience='Personal' OR space_id IS NOT NULL))`,id,id)
    ]);
    if(!updated.meta.changes)throw fault(409,'Remove members before changing to Personal.');
   }
   return json({ok:true});
  }
 }
 throw fault(501,'This feature is not available in the hosted Workshop yet.');
}
export function createStagingWorker(deliver=sendResend){
 return {async fetch(request,env){
  try{return await stageRequest(request,env,deliver);}
  catch(error){
   if(!error.status)console.error('Hosted request failed',new URL(request.url).pathname.split('/').slice(0,4).join('/'),error.name);
   return json({error:error.status?error.message:'Netyarn could not complete the request.'},error.status||500);
  }
 }, async scheduled(_event,env){
  const db=database(env), now=Date.now();
  await db.batch([
   db.stmt('DELETE FROM sessions WHERE expires<=?',now),
   db.stmt('DELETE FROM auth_codes WHERE expires<=?',now),
   db.stmt('DELETE FROM factor_challenges WHERE expires<=?',now),
   db.stmt('DELETE FROM email_invites WHERE expires<=?',now),
    db.stmt('DELETE FROM rate_limits WHERE window<?',Math.floor(now/(15*minute))-2),
    db.stmt('DELETE FROM continuity_checks WHERE updated<?',now-30*24*60*minute),
    db.stmt('DELETE FROM site_admin_enrollments WHERE expires<=?',now)
  ]);
  await deliverActivities(db,env,deliver);
  if(env.SUPPORT_INBOX){
   const pending=await db.all('SELECT id FROM support_requests WHERE alert_sent IS NULL AND alert_next<=? ORDER BY alert_next,received LIMIT 5',now);
   for(const {id} of pending)await notifySupport(env,db,deliver,id);
  }
 }};
}
export default createStagingWorker();
