import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import security from './account-security.cjs';
const {totp}=security;
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

for(const environment of ['staging','production'])test(environment+' registration, invitation scope, verified claim, and password recovery',async t=>{
 const production=environment==='production';
 const base='https://'+environment+'.example.test';
 const workerSource=await readFile(new URL('./cloudflare/staging.mjs',import.meta.url),'utf8');
 const mf=new Miniflare(convertV4MiniflareOptions({
  compatibilityDate:'2026-12-04',
  modules:[
   {type:'ESModule',path:'fixture.mjs',contents:`import {createStagingWorker} from './cloudflare/staging.mjs';
    const worker=createStagingWorker(async(env,message)=>{
     await env.DB.prepare('INSERT INTO test_mail (email, subject, body) VALUES (?,?,?)')
      .bind(message.to,message.subject,message.text).run();
    });
    let interruptedOnce=false;
    export default {async fetch(request,env){
     if(new URL(request.url).pathname==='/test-flush'){
      await worker.scheduled({},env);return new Response('ok');
     }
     return worker.fetch(request,{...env,AI:{async toMarkdown(files){
      if(files.length!==1||files[0].blob.type!=='application/pdf')throw Error('Expected one PDF');
      return [{format:'markdown',data:'A private library excerpt.'}];
     },async run(model,params){
      if(model==='@cf/openai/whisper-large-v3-turbo'){
       if(!params.audio||params.task!=='transcribe')throw Error('Expected WAV audio');
       return {text:'Read this passage.',segments:[{start:0,end:0.8,text:'Read this passage.'}]};
      }
      if(params.messages[0].content.startsWith('Turn the writer'))return {choices:[{message:{content:'A draft for the composer.'}}]};
      await env.DB.prepare('INSERT INTO test_ai(model,params) VALUES (?,?)').bind(model,JSON.stringify(params)).run();
      const input=JSON.parse(params.messages[1].content);
      if(input.currentDraftTitle==='Simulated provider outage')throw Error('Test provider outage');
      if(Array.isArray(input)&&!interruptedOnce&&input.some(item=>item.text.includes('INTERRUPT CONTINUITY BATCH.'))){
       interruptedOnce=true;
       throw Error('Test interruption after the first batch');
      }
      const content=params.response_format?JSON.stringify({findings:[
       {quote:input[0].text,note:'The accounts conflict.',source:'B1',sourceQuote:'Private test manuscript.'},
       {quote:'Invented draft text.',note:'Unsupported.',source:'B1',sourceQuote:'Private test manuscript.'},
       {quote:input[0].text,note:'Unsupported source.',source:'B2',sourceQuote:'Private test manuscript.'}
      ].reverse()}):'A test suggestion.';
      return {choices:[{message:{content},finish_reason:'stop'}]};
     }}});
    }};`},
   {type:'ESModule',path:'cloudflare/staging.mjs',contents:workerSource},
   {type:'ESModule',path:'cloudflare/site-admin.mjs',contents:await readFile(new URL('./cloudflare/site-admin.mjs',import.meta.url),'utf8')},
   {type:'ESModule',path:'cloudflare/inbox.mjs',contents:await readFile(new URL('./cloudflare/inbox.mjs',import.meta.url),'utf8')},
   {type:'ESModule',path:'cloudflare/activity.mjs',contents:await readFile(new URL('./cloudflare/activity.mjs',import.meta.url),'utf8')},
   {type:'ESModule',path:'cloudflare/account-factors.mjs',contents:await readFile(new URL('./cloudflare/account-factors.mjs',import.meta.url),'utf8')},
   {type:'ESModule',path:'cloudflare/community.mjs',contents:await readFile(new URL('./cloudflare/community.mjs',import.meta.url),'utf8')},
   {type:'ESModule',path:'cloudflare/discovery.mjs',contents:await readFile(new URL('./cloudflare/discovery.mjs',import.meta.url),'utf8')},
   {type:'ESModule',path:'cloudflare/shared-studio.mjs',contents:await readFile(new URL('./cloudflare/shared-studio.mjs',import.meta.url),'utf8')},
   {type:'ESModule',path:'cloudflare/studio-review.mjs',contents:await readFile(new URL('./cloudflare/studio-review.mjs',import.meta.url),'utf8')},
   {type:'ESModule',path:'cloudflare/studio-media.mjs',contents:await readFile(new URL('./cloudflare/studio-media.mjs',import.meta.url),'utf8')},
   {type:'ESModule',path:'cloudflare/studio-ai.mjs',contents:await readFile(new URL('./cloudflare/studio-ai.mjs',import.meta.url),'utf8')},
   {type:'CommonJS',path:'shared-draft-fields.cjs',contents:await readFile(new URL('./shared-draft-fields.cjs',import.meta.url),'utf8')}
  ],
  bindings:{NETYARN_ENV:environment,CANONICAL_ORIGIN:base,STAGING_SIGNUP_CODE:'disposable-staging-code',CODE_SECRET:'disposable-hmac-secret',
   RESEND_API_KEY:'injected-test-transport',RESEND_FROM:'test@example.test',SUPPORT_INBOX:'support-owner@example.test'},
  d1Databases:{DB:'isolated-'+environment+'-test'}
 }));
 t.after(()=>mf.dispose());
 const db=await mf.getD1Database('DB');
 for(const file of ['0001_staging.sql','0002_shared_studio.sql','0003_continuity_checkpoints.sql','0004_support_requests.sql','0005_support_alerts.sql','0006_terms_acceptances.sql','0007_site_admin.sql','0008_admin_enrollments.sql','0009_discovery.sql','0010_discovery_resume.sql','0011_hosted_communities.sql','0012_hosted_account_factors.sql','0013_hosted_inbox.sql','0014_review_notification_history.sql','0015_studio_review.sql']){
  if(file==='0011_hosted_communities.sql'){
   await db.batch([
    db.prepare("INSERT INTO accounts(id,handle,name,real_name,salt,password_hash) VALUES ('migration-account','migration-fixture','Existing Writer','Existing Private Name','fixture-salt','fixture-hash')"),
    db.prepare("INSERT INTO projects(id,owner,title,kind,audience,summary,created) VALUES ('migration-project','migration-account','Existing Work','Branching story','Personal','',1)"),
    db.prepare("INSERT INTO drafts(id,project,owner,title,body,version,updated) VALUES ('migration-draft','migration-project','migration-account','Existing Draft','Two pages of existing text.',7,1)"),
    db.prepare("INSERT INTO draft_checkpoints VALUES ('migration-checkpoint','migration-draft','Existing Checkpoint','{}',1)")
   ]);
  }
  const migration=await readFile(new URL('./cloudflare/migrations/'+file,import.meta.url),'utf8');
  await db.batch(migration.trim().split(';').map(sql=>sql.trim()).filter(Boolean).map(sql=>db.prepare(sql)));
 }
 const existing=await db.prepare(`SELECT a.handle,a.password_hash,d.version,d.body,c.label
  FROM accounts a JOIN drafts d ON d.owner=a.id JOIN draft_checkpoints c ON c.draft=d.id WHERE a.id='migration-account'`).first();
 assert.deepEqual(existing,{handle:'migration-fixture',password_hash:'fixture-hash',version:7,body:'Two pages of existing text.',label:'Existing Checkpoint'});
 await db.prepare('CREATE TABLE test_mail(email TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL)').run();
 await db.prepare('CREATE TABLE test_ai(model TEXT NOT NULL, params TEXT NOT NULL)').run();
 async function latest(email){
  return (await db.prepare('SELECT body FROM test_mail WHERE email=? ORDER BY rowid DESC LIMIT 1').bind(email).first()).body;
 }
 function client(){
  let cookie='';
  const request=async(operation,data,status=200,origin=base)=>{
   const response=await mf.dispatchFetch(base+'/api/shared/'+operation,{method:data===undefined?'GET':'POST',
    headers:{Cookie:cookie,...(data===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},
    body:data===undefined?undefined:JSON.stringify(data)});
   const next=response.headers.get('Set-Cookie');
   if(next){
    assert.match(next,/; HttpOnly; Secure; SameSite=Strict;/);
    assert.ok(next.startsWith('__Host-netyarn_'+environment+'='));
    cookie=next.split(';')[0];
   }
   const payload=response.headers.get('Content-Type')?.startsWith('application/x-ndjson')?
    (await response.text()).trim().split('\n').map(line=>JSON.parse(line)):await response.json();
   assert.equal(response.status,status,operation+' '+JSON.stringify(payload));
   return payload;
  };
  request.binary=async(operation,type,bytes,status=200)=>{
   const response=await mf.dispatchFetch(base+'/api/shared/'+operation,{method:'POST',headers:{Cookie:cookie,Origin:base,'Content-Type':type},body:bytes});
   const payload=await response.json();
   assert.equal(response.status,status,operation+' '+JSON.stringify(payload));
   return payload;
  };
  return request;
 }
 const owner=client(),reader=client(),visitor=client(),relogin=client();
 const help={topic:'privacy',email:'guest@example.test',url:base+'/#info/privacy',message:'I would like a copy of my account data.'};
 await visitor('support',help,403,'https://other.example.test');
 await visitor('support',{...help,url:'file:///private'},400);
 const {reference}=await visitor('support',help,201);
 const request=await db.prepare('SELECT topic,email,url,message FROM support_requests WHERE id=?').bind(reference).first();
 assert.deepEqual(request,help);
 const alert=await latest('support-owner@example.test');
 assert.ok(alert.includes(reference));
 assert.ok(!alert.includes(help.email)&&!alert.includes(help.message)&&!alert.includes(help.url));
 assert.ok((await db.prepare('SELECT alert_sent FROM support_requests WHERE id=?').bind(reference).first()).alert_sent);
 await visitor('support',undefined,401);
 const password='staging-password-for-test';
 const create=(handle,email,extra={})=>({handle,email,name:handle+' pen name',realName:'Private '+handle,password,termsVersion:'2026-12-04',...extra});
 const seed={title:'Private staging draft',start:'seed',audience:'Invite only',kind:'Branching story',seedTitle:'Opening',seed:'Private test manuscript.'};
 await visitor('register',create('not-accepted','not-accepted@example.test',{termsVersion:null}),400);
 if(production)await visitor('register',create('denied',''),400);
 else await visitor('register',create('denied','denied@example.test'),403);
 const signup=await owner('register',create('owner','owner@example.test',production?{}:{stagingCode:'disposable-staging-code'}));
 const admin=client();
 const adminSignup=await admin('register',create('qa-admin','qa-admin@example.test',production?{}:{stagingCode:'disposable-staging-code'}));
 await db.prepare('INSERT INTO site_admin_enrollments VALUES (?,?,?)').bind('qa-admin','qa-admin@example.test',Date.now()+60000).run();
 assert.equal((await admin('session')).siteAdmin,false);
 await db.prepare('INSERT INTO site_admin_enrollments VALUES (?,?,?)').bind('owner','wrong-email@example.test',Date.now()+60000).run();
 assert.equal(await db.prepare('SELECT version FROM terms_acceptances WHERE account=?').bind(signup.account.id).first('version'),'2026-12-04');
 assert.match(signup.verification.id,/^[a-f0-9]{48}$/);
 const signupMessage=await db.prepare('SELECT subject FROM test_mail WHERE email=? ORDER BY rowid DESC LIMIT 1').bind('owner@example.test').first();
 assert.equal(signupMessage.subject,production?'Confirm your Netyarn signup':'Confirm your Netyarn staging signup');
 assert.deepEqual(Object.keys((await owner('session')).account).sort(),['handle','id','name']);
 await owner('projects',seed,403,'https://other.example.test');
 if(production)await owner('projects',seed,403);
 async function verify(client,email,pending){
  const challenge=pending||await client('auth-email-start',{email,password});
  const code=(await latest(email)).match(/\b\d{6}\b/)[0];
  await client('auth-email-confirm',{challenge:challenge.id,code});
  await client('auth-email-confirm',{challenge:challenge.id,code},400);
 }
 await verify(owner,'owner@example.test',signup.verification);
 await verify(admin,'qa-admin@example.test',adminSignup.verification);
 assert.equal((await admin('session')).siteAdmin,true);
 assert.equal(await db.prepare('SELECT 1 FROM site_admin_enrollments WHERE handle=?').bind('qa-admin').first(),null);
 assert.equal((await owner('session')).siteAdmin,false);
 await visitor('admin',undefined,401);
 await owner('admin',undefined,403);
 await owner('admin/support/'+reference,undefined,403);
 await owner('admin/support/'+reference,{decision:'resolve',reason:'Unauthorized action',lastEvent:''},403);
 const inbox=await admin('admin');
 assert.ok(inbox.items.some(item=>item.id===reference));
 assert.equal((await admin('admin/support/'+reference)).item.message,help.message);
 await admin('admin/support/'+reference,{decision:'resolve',reason:'Request reviewed and answered.',lastEvent:''});
 assert.equal((await admin('admin/support/'+reference)).events[0].handle,'qa-admin');
 await admin('admin/support/'+reference,{decision:'resolve',reason:'Stale action.',lastEvent:''},409);
 const {id}=await owner('projects',seed,201);
 await visitor('project/'+id,undefined,401);
 assert.deepEqual((await visitor('discover')).projects,[]);
 const discovery='discovery/';
 await owner(discovery+'profile',{bio:'A mystery writer.',genre:'Mystery',role:'Writer',theme:'Journal',listed:true});
 assert.equal((await visitor(discovery+'catalog?mode=writers&q=mystery')).items[0].handle,'owner');
 await owner(discovery+'project/'+id,{genre:'Mystery',tags:'Coastal gothic, Locked room',warnings:'Peril',feedback:true});
 const cover=discovery+'media/project/'+id+'/cover';
 await owner(cover,{alt:'A lighthouse at night',image:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ioAAAAASUVORK5CYII='});
 await visitor(cover,undefined,404);
 const opening=(await owner('project/'+id)).project.pages[0].id;
 const position={selected:opening,zoom:1.5,scroll:{x:22,y:65},fullscreen:true,open:[opening],groups:[]};
 await owner(discovery+'resume',{project:id,position});
 const resume=(await owner(discovery+'library')).resume;
 assert.equal(resume.project,id);
 assert.deepEqual(resume.position,{...position,title:seed.seedTitle});
 await visitor(discovery+'resume',{project:id,position},401);
 assert.deepEqual((await visitor(discovery+'catalog?q=locked')).items,[]);
 assert.equal((await owner(discovery+'library')).projects[0].role,'owner');
 const imported=await owner(discovery+'import',{title:'Imported novel',body:'# Chapter One\n\nAn old house.'});
 assert.equal(await db.prepare('SELECT body FROM drafts WHERE id=? AND project=?').bind(imported.draft,imported.project).first('body'),'# Chapter One\n\nAn old house.');
 await owner('project/'+id+'/email-invite',{email:'reader@example.test',role:'reviewer'});
 const token=(await latest('reader@example.test')).match(/join\/([a-f0-9]{64})/)[1];
 assert.equal((await visitor('email-join/'+token)).title,null);
 if(!production)await visitor('register',create('wrong-email','wrong@example.test',{invite:token}),403);
 const readerSignup=await reader('register',create('reader','reader@example.test',{invite:token}));
 await reader('project/'+id,undefined,production?403:404);
 await reader('email-join/'+token,{},403);
 await verify(reader,'reader@example.test',readerSignup.verification);
 await reader('project/'+id,undefined,404);
 assert.equal((await reader('email-join/'+token)).title,seed.title);
 assert.equal((await reader('email-join/'+token,{})).project,id);
 assert.equal((await reader('project/'+id)).project.role,'reviewer');
 await visitor('email-join/'+token,undefined,404);
 await owner('project/'+id+'/email-invite',{email:'withdraw@example.test',role:'reader'});
 const pending=(await owner('project/'+id)).project.emailInvitations[0];
 const withdrawn=(await latest('withdraw@example.test')).match(/join\/([a-f0-9]{64})/)[1];
 await owner('project/'+id+'/withdraw-email-invite',{id:pending.id});
 await visitor('email-join/'+withdrawn,undefined,404);
 await relogin('auth-forgot',{handle:'reader'});
 const reset=(await latest('reader@example.test')).match(/\b\d{6}\b/)[0];
 await relogin('auth-reset',{handle:'reader',code:reset,password:'replacement-password-value'});
 assert.equal((await reader('session')).account,null);
 await relogin('login',{handle:'reader',password},401);
 await relogin('login',{handle:'reader',password:'replacement-password-value'});
 assert.equal((await relogin('project/'+id)).project.role,'reviewer');
 const room=(await owner('community',{kind:'Group',title:'Private continuity table',description:'Private notes',policy:'Invite only'})).id;
 const guild=(await owner('community',{kind:'Guild',title:'Continuity guild',policy:'Request to join'})).id;
 const community='community/'+room;
 await relogin(community,undefined,404);
 await relogin('community/'+guild+'/join',{});
 const guildRequest=(await owner('community/'+guild)).offers[0];
 await owner('community/'+guild+'/offer',{id:guildRequest.id,decision:'accept'});
 assert.equal((await relogin('community/'+guild)).permissions.member,true);
 await owner(community+'/invite',{handle:'reader',role:'member'});
 const invite=(await relogin('community')).invitations.find(item=>item.space===room);
 const notice=(await relogin('community-notifications')).items.find(item=>item.space===room);
 assert.equal(notice.kind,'invite');
 assert.deepEqual((await relogin(community)).posts,[]);
 await relogin(community+'/offer',{id:invite.id,decision:'accept'});
 await owner(community+'/member',{handle:'reader',role:'moderator'});
 await relogin(community+'/rules',{rules:'Use actionable critique.'});
 const groupProject='project/'+(await owner('projects',{...seed,title:'Only group members see this',audience:'Group',spaceId:room},201)).id;
 const groupId=groupProject.slice(8),groupCover=discovery+'media/project/'+groupId+'/cover';
 await owner(groupCover,{alt:'Private image',image:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ioAAAAASUVORK5CYII='});
 assert.equal((await relogin(groupProject)).project.audience,'Group');
 await owner(groupProject+'/member',{handle:'reader',role:'reader'});
 assert.equal((await relogin(groupProject)).project.role,'reader');
 assert.ok((await relogin(discovery+'library')).projects.some(item=>item.id===groupId));
 await owner(groupProject+'/email-invite',{email:'reader@example.test',role:'reader'},409);
 await visitor('public-story/'+groupId,undefined,404);
 const root=(await relogin(community+'/post',{title:'Review the opening',body:'Can you check the voice?'})).id;
 const reply=(await owner(community+'/post',{parent:root,body:'The voice is clear.'})).id;
 await relogin(community+'/post',{parent:reply,body:'Thank you for reading.'});
 await owner(community+'/pin',{post:root,pin:'Critique request'});
 const send=(client,kind,key,body,parent,request=crypto.randomUUID())=>client('chat-send',{kind,key,body,parent,request});
 const req=crypto.randomUUID(),one=await send(owner,'compose','reader','Read my new draft',undefined,req);
 assert.deepEqual(await send(owner,'compose','reader','Read my new draft',undefined,req),one);
 await owner('chat-send',{kind:'compose',key:'reader',body:'A different request',request:req},409);
 const privateThread=await relogin('chat-thread/direct/owner');
 assert.equal(privateThread.messages.length,1);
 assert.equal((await relogin('chat-unread')).count,1);
 await relogin('chat-read',{kind:'direct',key:'owner',position:privateThread.messages[0].seq});
 assert.equal((await relogin('chat-unread')).count,0);
 const draftMessage=await owner('chat-ai',{text:'Ask the writer for feedback.'});
 assert.equal(draftMessage.text,'A draft for the composer.');
 assert.equal((await relogin('chat-thread/direct/owner')).messages.length,1);
 const directReply=await send(relogin,'direct','owner','I read the opening.',one.id);
 assert.equal((await owner('chat-thread/direct/reader')).messages.at(-1).reply.id,one.id);
 const roomChat=await send(owner,'compose','reader,qa-admin','Three readers in one conversation');
 assert.equal(roomChat.kind,'room');
 assert.equal((await admin('chat-thread/room/'+roomChat.key)).messages[0].id,roomChat.id);
 await visitor('chat-thread/room/'+roomChat.key,undefined,401);
 await admin('chat-send',{kind:'room',key:roomChat.key,body:'Wrong quote',parent:directReply.id,request:crypto.randomUUID()},404);
 await send(owner,'community',room,'Private continuity chat');
 assert.ok((await relogin('chat-inbox')).threads.some(thread=>thread.key===room&&thread.unread===1));
 assert.equal((await relogin('chat-thread/community/'+room)).messages[0].body,'Private continuity chat');
 await relogin('bridge-preferences',{open:true,suggestions:true});
 await owner('connections',{action:'request',handle:'reader'});
 const connection=(await relogin('connections')).connections[0];
 const connectAlert=(await relogin('activity-notices')).items.find(item=>item.kind==='connection-request');
 assert.equal(connectAlert.href,'#shared/connections/'+connection.id);
 await relogin('activity-notices',{id:connectAlert.id});
 assert.equal((await relogin('activity-notices')).items.find(item=>item.id===connectAlert.id).seen,1);
 await relogin('connections',{action:'accept',id:connection.id});
 assert.ok((await owner('activity-notices')).items.some(item=>item.kind==='connection-accepted'));
 const mentioned=(await owner(community+'/post',{title:'Continuity notes',body:'Can @reader check this section?'})).id;
 assert.ok((await relogin('activity-notices')).items.some(item=>item.href.endsWith('/reply/'+mentioned)));
 await relogin(community+'/vote',{post:root,vote:-1,active:1});
 assert.equal((await owner(community)).posts.find(post=>post.id===root).votes,-1);
 assert.equal((await owner(community)).posts.find(post=>post.id===root).pin,'Critique request');
 assert.ok((await relogin('community-notifications')).items.some(item=>item.target===reply));
 assert.equal((await mf.dispatchFetch(base+'/api/shared/'+groupCover)).status,404);
 await owner(community+'/member',{handle:'reader',role:'none'});
 await relogin(community,undefined,404);
 await relogin(groupProject,undefined,404);
 await relogin(groupCover,undefined,404);
 await relogin('chat-thread/community/'+room,undefined,404);
 assert.ok(!(await relogin('chat-inbox')).threads.some(item=>item.key===room));
 assert.ok(!(await relogin('activity-notices')).items.some(item=>item.href.includes(room)));
 assert.ok(!(await relogin(discovery+'library')).projects.some(item=>item.id===groupId));
 assert.equal((await relogin(discovery+'catalog?q=Only+group+members')).total,0);
 assert.ok(!(await relogin('community-notifications')).items.some(item=>item.space===room));
 await owner(community+'/invite',{handle:'reader',role:'member'});
 const again=(await relogin('community')).invitations.find(item=>item.space===room);
 await relogin(community+'/offer',{id:again.id,decision:'accept'});
 assert.equal((await relogin(groupProject)).project.role,'contributor');
 const inheritedProject=(await relogin(groupProject)).project;
 const inherited=await relogin(groupProject+'/draft',{parent:inheritedProject.pages[0].id,title:'Inherited write access',body:'A private continuation.'});
 assert.ok(inherited.id);
 await owner(community+'/archive',{});
 await relogin(community+'/post',{title:'Closed',body:'Archived'},409);
 await owner(community+'/archive',{});
 await owner('project/'+id+'/member',{handle:'reader',role:'none'});
 await relogin('email-join/'+token,undefined,404);
 await relogin('email-join/'+token,{},404);
 await owner('project/'+id+'/email-invite',{email:'reader@example.test',role:'reviewer'});
 const renewed=(await latest('reader@example.test')).match(/join\/([a-f0-9]{64})/)[1];
 await relogin('email-join/'+renewed,{});
 const forum='community/forum';
 await owner(forum+'/forum-role',{handle:'reader',role:'moderator'},403);
 await admin(forum+'/forum-role',{handle:'reader',role:'moderator'});
 const forumPost=(await owner(forum+'/post',{title:'Forum test',body:'A writing thread.'})).id;
 await admin(forum+'/report',{post:forumPost,reason:'Please review.'});
 const forumReport=(await relogin(forum)).reports.find(item=>item.post===forumPost);
 await admin(forum+'/moderate',{id:forumReport.id,decision:'hide',reason:'Own report.'},403);
 await relogin(forum+'/moderate',{id:forumReport.id,decision:'hide',reason:'Needs a sourcing edit.'});
 assert.ok(!(await owner(forum)).posts.some(item=>item.id===forumPost));
 await owner(forum+'/appeal',{id:forumReport.id,reason:'Source added to the draft.'});
 await relogin(forum+'/verdict',{id:forumReport.id,decision:'granted',reason:'Same moderator.'},403);
 const setting=await relogin('auth-factor-start',{password:'replacement-password-value',method:'totp'});
 assert.match(setting.uri,/^otpauth:\/\/totp\//);
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
 let bits='';
 for(const char of setting.key)bits+=alphabet.indexOf(char).toString(2).padStart(5,'0');
 const secret=Buffer.from(bits.match(/.{8}/g).map(byte=>parseInt(byte,2))).toString('hex');
 const {codes}=await relogin('auth-factor-confirm',{challenge:setting.id,code:totp(secret,Math.floor(Date.now()/30000))});
 assert.equal(codes.length,8);
 const locked=client(),attempt=await locked('login',{handle:'reader',password:'replacement-password-value'});
 assert.equal(attempt.challenge.method,'totp');
 assert.equal((await locked('session')).account,null);
 await locked('auth-login-code',{challenge:attempt.challenge.id,code:codes[0]});
 assert.equal((await locked('session')).account.handle,'reader');
 const secondAttempt=await client()('login',{handle:'reader',password:'replacement-password-value'});
 await visitor('auth-login-code',{challenge:secondAttempt.challenge.id,code:codes[0]},400);
 const factor=await relogin('auth-disable-start',{password:'replacement-password-value'});
 await relogin('auth-disable-confirm',{challenge:factor.id,code:codes[1]});
 assert.equal((await locked('session')).account,null);
 const route='project/'+id;
 const {project}=await owner(route);
 const parent=project.pages[0].id;
 await relogin(route+'/draft',{parent,title:'Denied',body:'Reader cannot write'},403);
 await owner(route+'/member',{handle:'reader',role:'contributor'});
 const draft=await relogin(route+'/draft',{parent,title:'Branch',body:'Original body',notes:'Private notes',scraps:['Cut line'],checkpointLabel:'Initial'});
 const aiRequest={draftId:draft.id,task:'continuity',title:'Branch',draft:'Unsaved draft excerpt.',brief:'Check this draft.',includeBranch:true};
 await owner(route+'/studio-ai',aiRequest,404);
 assert.equal((await db.prepare('SELECT COUNT(*) AS count FROM test_ai').first()).count,0);
 const ai=await relogin(route+'/studio-ai',aiRequest);
 assert.equal(ai.message.content,'A test suggestion.');
 assert.deepEqual(ai.sources,[{ref:'B1',title:'Opening',text:'Private test manuscript.'}]);
 await relogin(route+'/studio-ai',{...aiRequest,includeBranch:false});
 const editorial={draftId:draft.id,draft:'Original body',editorialMode:'continuity',stream:true,continuityAction:'start'};
 await owner(route+'/studio-ai',editorial,404);
 const [started,checked,...unexpected]=await relogin(route+'/studio-ai',editorial);
 assert.deepEqual(started,{type:'start',total:1,branchCount:1,checkpoint:{
  id:started.checkpoint.id,completed:0,total:1,branchCount:1,batches:[]
 }});
 assert.equal(checked.type,'batch');
 assert.equal(checked.completed,1);
 assert.deepEqual(unexpected,[]);
 assert.deepEqual(checked.findings,[{quote:editorial.draft,note:'The accounts conflict.',replacement:'',source:'B1',sourceQuote:'Private test manuscript.'}]);
 assert.equal(checked.sources[0].title,'Opening · Revision 1');
 const reload={...editorial,continuityAction:'status'};
 const {checkpoint}=await relogin(route+'/studio-ai',reload);
 assert.equal(checkpoint.id,started.checkpoint.id);
 assert.equal(checkpoint.completed,1);
 assert.deepEqual(checkpoint.batches[0].sources,checked.sources);
 await owner(route+'/studio-ai',reload,404);
 assert.deepEqual(await relogin(route+'/studio-ai',{...reload,draft:'Changed draft'}),{changed:true,checkpoint:null});
 await relogin(route+'/studio-ai',{...reload,draft:'Changed draft',continuityAction:'resume',checkpointId:checkpoint.id},409);
 const resumed=await relogin(route+'/studio-ai',{...reload,continuityAction:'resume',checkpointId:checkpoint.id});
 assert.equal(resumed.length,1);
 assert.deepEqual(resumed[0].checkpoint,checkpoint);
 const calls=(await db.prepare('SELECT model,params FROM test_ai ORDER BY rowid').all()).results;
 assert.equal(calls.length,3);
 const requestWithBranch=JSON.parse(calls[0].params);
 const sent=JSON.parse(requestWithBranch.messages[1].content);
 assert.equal(calls[0].model,'@cf/qwen/qwen3.8-27b');
 assert.equal(requestWithBranch.store,false);
 assert.equal(sent.draftExcerpt,'Unsaved draft excerpt.');
 assert.equal(sent.sources[0].text,'Private test manuscript.');
 assert.doesNotMatch(calls[0].params,/Private notes|Cut line|Original body/);
 assert.equal(JSON.parse(JSON.parse(calls[1].params).messages[1].content).sources,undefined);
 const checkRequest=JSON.parse(calls[2].params);
 assert.equal(checkRequest.response_format.type,'json_object');
 assert.deepEqual(JSON.parse(checkRequest.messages[1].content),[
  {ref:'DRAFT',text:editorial.draft},{ref:'B1',text:'Private test manuscript.'}
 ]);
 assert.equal((await owner(route)).project.drafts.length,0);
 await owner(route+'/checkpoint',{id:draft.id,checkpoint:draft.checkpoints[0].id},404);
 const next={id:draft.id,version:draft.version,title:'Branch',body:'Second version'};
 const saved=await relogin(route+'/draft',next);
 await relogin(route+'/draft',{...next,body:'Stale editor'},409);
 const restored=await relogin(route+'/restore-draft',{id:draft.id,version:saved.version,checkpoint:draft.checkpoints[0].id});
 assert.equal(restored.fields.notes,'Private notes');
 assert.equal(restored.fields.body,'Original body');
 assert.deepEqual(restored.fields.scraps,['Cut line']);
 assert.equal(restored.checkpoints.length,2);
 await owner(route+'/member',{handle:'reader',role:'reader'});
 await relogin(route+'/studio-ai',aiRequest,403);
 await relogin(route+'/draft',{...next,version:restored.version},403);
 await owner(route+'/member',{handle:'reader',role:'contributor'});
 const submitted=await relogin(route+'/submit',{id:draft.id,version:restored.version});
 assert.equal((await owner(route)).project.pages.find(page=>page.id===submitted.page).status,'pending');
 await relogin(route+'/review',{page:submitted.page,version:1,decision:'published'},403);
 await owner(route+'/review',{page:submitted.page,version:1,decision:'published'});
 const verdict=(await relogin('activity-notices')).items.find(item=>item.kind==='review-decision');
 const revisionToken=verdict.href.split('~')[1];
 const reviewPath='review-outcome/'+id+'/'+submitted.page+'/'+revisionToken;
 const exactReview=await relogin(reviewPath);
 assert.equal(exactReview.version,1);
 assert.equal(exactReview.decision,'published');
 await owner(reviewPath,undefined,404);
 const published=(await relogin(route)).project.pages.find(page=>page.id===submitted.page);
 assert.equal(published.body,'Original body');
 await owner(route+'/settings',{audience:'Public'});
 const visible=await visitor(discovery+'catalog?q=locked&genre=mystery&scope=feedback');
 assert.equal(visible.items[0].id,id);
 assert.equal(visible.items[0].coverAlt,'A lighthouse at night');
 assert.equal((await visitor(discovery+'catalog?warnings=peril')).total,0);
 assert.ok((await visitor(discovery+'facets')).facets.genre.some(entry=>entry.value==='mystery'));
 const coverResponse=await mf.dispatchFetch(base+'/api/shared/'+cover);
 assert.equal(coverResponse.headers.get('Content-Type'),'image/png');
 assert.equal(new Uint8Array(await coverResponse.arrayBuffer())[0],137);
 await relogin(discovery+'follow-project',{id,active:true});
 await relogin(discovery+'save-project',{id,active:true});
 await relogin(discovery+'follow-author',{id:signup.account.id,active:true});
 assert.equal((await relogin(discovery+'catalog?following=1&scope=saved')).items[0].id,id);
 assert.equal((await relogin(discovery+'author/owner')).writer.followed,1);
 assert.equal((await visitor(discovery+'author/owner')).works[0].id,id);
 const report=await owner(route+'/site-report',{page:submitted.page,kind:'page',reason:'Please review the published continuation.'},201);
 const reportPath='admin/report/'+report.reference;
 assert.equal((await admin(reportPath)).item.body,'Original body');
 await admin(reportPath,{decision:'hide',reason:'Hidden during the site review.',lastEvent:''});
 assert.ok(!(await owner(route)).project.pages.some(page=>page.id===submitted.page));
 const publicPath='public-story/'+id+'/'+submitted.page;
 assert.equal((await visitor(publicPath)).unavailable,true);
 const event=(await admin(reportPath)).events[0];
 await admin(reportPath,{decision:'restore',reason:'Review completed.',lastEvent:event.id});
 assert.equal((await visitor(publicPath)).page.id,submitted.page);
 assert.equal(published.parent,parent);
 assert.equal(published.notes,undefined);
 const emailOptions={feedback:true,replies:true,published:true,review:true,invites:true,paused:false};
 await owner('email-preferences',emailOptions);
 assert.deepEqual((await owner('email-preferences')).events,emailOptions);
 const pageFeedback=await relogin(route+'/critique',{page:parent,body:'The opening works well.'});
 const critiqueAlert=(await owner('activity-notices')).items.find(item=>item.kind==='critique');
 assert.equal(critiqueAlert.href,'#shared/project/'+id+'/story/'+parent+'/critique~'+pageFeedback.id);
 await mf.dispatchFetch(base+'/test-flush');
 assert.ok((await latest('owner@example.test')).includes(critiqueAlert.href));
 await owner('email-preferences',{...emailOptions,paused:true});
 const more=await relogin(route+'/critique',{page:parent,body:'Keep the final line.'});
 await mf.dispatchFetch(base+'/test-flush');
 assert.ok(!(await latest('owner@example.test')).includes(more.id));
 await relogin(route+'/critique',{page:published.id,body:'Works well.'});
 await relogin(route+'/rate',{page:published.id,stars:5});
 const withReview=(await owner(route)).project;
 assert.equal(withReview.critiques.find(item=>item.page===published.id).body,'Works well.');
 assert.equal(withReview.pages.find(page=>page.id===published.id).rating.average,5);
 for(const title of ['New branch one','New branch two']){
  const branch=await owner(route+'/draft',{parent,title,body:'An alternate path.'});
  const page=await owner(route+'/submit',{id:branch.id,version:branch.version});
  await owner(route+'/review',{page:page.page,version:1,decision:'published'});
 }
 const branchUpdate=(await relogin('activity-notices')).items.find(item=>item.kind==='published'&&!item.seen);
 assert.equal(branchUpdate.count,2);
 await relogin('activity-notices',{id:branchUpdate.id});
 assert.ok(!(await relogin('activity-notices')).items.some(item=>item.kind==='published'&&!item.seen));
 const contactReport=await relogin('chat-report',{kind:'direct',key:'owner',message:one.id,reason:'Please review this message.'},201);
 const contactCase='admin/report/'+contactReport.reference;
 await owner(contactCase,undefined,403);
 assert.equal((await admin(contactCase)).item.body,'Read my new draft');
 await admin(contactCase,{decision:'hide',reason:'This message was hidden.',lastEvent:''});
 const chatAfter=(await relogin('chat-thread/direct/owner')).messages;
 assert.ok(!chatAfter.some(message=>message.id===one.id));
 assert.ok(!chatAfter.find(message=>message.id===directReply.id).reply);
 const reportAlert=(await relogin('activity-notices')).items.find(item=>item.href.includes(contactReport.reference));
 assert.equal((await relogin(reportAlert.href.slice('#shared/'.length))).decision,'hide');
 await owner(reportAlert.href.slice('#shared/'.length),undefined,404);
 const hiddenEvent=(await admin(contactCase)).events[0].id;
 await admin(contactCase,{decision:'restore',reason:'This message was restored.',lastEvent:hiddenEvent});
 assert.ok((await relogin('chat-thread/direct/owner')).messages.some(message=>message.id===one.id));
 const blank=await owner('projects',{start:'blank',title:'A blank project',audience:'Personal'},201);
 const blankDraft=await owner('project/'+blank.id+'/draft',{id:blank.draftId,version:1,title:'First page',body:'An opening.'});
 await owner('project/'+blank.id+'/submit',{id:blank.draftId,version:blankDraft.version});
 assert.equal((await owner('project/'+blank.id)).project.pages[0].status,'published');

 const wave=Buffer.alloc(32044);
 wave.write('RIFF',0);wave.writeUInt32LE(wave.length-8,4);wave.write('WAVEfmt ',8);
 wave.writeUInt32LE(16,16);wave.writeUInt16LE(1,20);wave.writeUInt16LE(1,22);wave.writeUInt32LE(16000,24);
 wave.writeUInt32LE(32000,28);wave.writeUInt16LE(2,32);wave.writeUInt16LE(16,34);wave.write('data',36);wave.writeUInt32LE(wave.length-44,40);
 assert.equal((await owner(route+'/studio-speech')).ready,true);
 assert.deepEqual((await owner.binary(route+'/studio-speech','audio/wav',wave)).segments,[{start:0,end:0.8,text:'Read this passage.'}]);
 await owner.binary(route+'/studio-speech','audio/wav',Buffer.from('not audio'),400);
 await visitor.binary(route+'/studio-speech','audio/wav',wave,401);
 const document=await owner.binary(route+'/studio-pdf','application/pdf',Buffer.from('%PDF-1.4\nFixture\n%%EOF'));
 assert.equal(document.pages[0].text,'A private library excerpt.');
 const firstQuote='Private test manuscript.';
 const anchor=await relogin(route+'/critique',{page:parent,body:'Keep the opening voice.',anchor:{version:1,quote:firstQuote}});
 const proposed=await relogin(route+'/suggest-edits',{page:parent,note:'Try both edits independently.',ai:true,edits:[
  {version:1,quote:'Private test',replacement:'Public working'},{version:1,quote:'manuscript.',replacement:'chapter.'}
 ]});
 await relogin(route+'/open-revision',{page:parent},403);
 const proposalAlert=(await owner('activity-notices')).items.find(item=>item.kind==='edit-proposal');
 assert.equal(proposalAlert.href,'#shared/project/'+id+'/revision-note/'+parent+'/'+proposed.id);
 const rev=await owner(route+'/open-revision',{page:parent});
 const staged=await owner(route+'/draft',{id:rev.id,version:1,title:'Opening',body:'Public working manuscript.',scraps:['A discarded line.'],
  aiResearch:[{title:'Lighthouse research',pages:[{page:2,text:'A fresnel lens focuses the beam.'}]}],aiVoiceSample:'Soft rain tapped the window.',
  reviewDecisions:[{id:proposed.id,index:0,decision:'accept'},{id:proposed.id,index:1,decision:'reject'}],checkpointLabel:'Pending edit stage'});
 const researched=await owner(route+'/studio-ai',{task:'vault',title:'Opening',brief:'What focuses the beam?',draft:'Public working manuscript.',
  draftId:rev.id,includeBranch:false,includeResearch:true,includeVoice:true});
 assert.ok(researched.sources.some(item=>item.title==='Lighthouse research · p. 2'&&item.text.includes('fresnel lens')));
 await owner(route+'/studio-ai',{task:'summary',title:'Simulated provider outage',draft:'A private revision draft.',
  draftId:rev.id,includeBranch:false},503);
 const recovered=await owner(route+'/draft',{id:rev.id,version:staged.version,title:'Opening',body:'Public working manuscript.'});
 const revision=await owner(route+'/publish-revision',{id:rev.id,version:recovered.version});
 assert.equal(revision.version,2);
 const detail=(await relogin(route)).project;
 assert.equal(detail.pages.find(item=>item.id===parent).body,'Public working manuscript.');
 assert.equal(detail.pages.find(item=>item.id===parent).aiInserted,true);
 assert.deepEqual(detail.suggestions.find(item=>item.id===proposed.id).edits.map(edit=>edit.decision),['accept','reject']);
 assert.equal(detail.critiques.find(item=>item.id===anchor.id).anchor.quote,firstQuote);
 await owner(route+'/reanchor-critique',{page:parent,critique:anchor.id,anchor:{version:2,quote:'Public working manuscript.'}});
 assert.equal((await relogin(route)).project.critiques.find(item=>item.id===anchor.id).reanchor.version,2);
 await relogin(route+'/suggest-edits',{page:parent,ai:false,edits:[{version:1,quote:firstQuote,replacement:'old'}]},409);
 const change=(await relogin('activity-notices')).items.find(item=>item.kind==='edit-decision');
 assert.ok(change.href.endsWith('/suggestion~'+proposed.id));
 const longProject=(await owner('projects',{...seed,title:'Long branch continuity proof'},201)).id;
 const longRoute='project/'+longProject;
 let source=(await owner(longRoute)).project.pages[0].id;
 for(let i=0;i<4;i++){
  const page=crypto.randomUUID(),body=(i===1?'INTERRUPT CONTINUITY BATCH. ':'')+'Line of branch context. '.repeat(2150);
  await db.prepare("INSERT INTO pages(id,project,author,parent,title,body,created,status) VALUES (?,?,?,?,?,?,?,'published')")
   .bind(page,longProject,signup.account.id,source,'Long ancestor '+i,body,Date.now()).run();
  source=page;
 }
 const branchDraft=await owner(longRoute+'/draft',{parent:source,title:'Long draft',body:'A passage to review.'});
 const proof={draftId:branchDraft.id,draft:'A passage to review.',editorialMode:'continuity',stream:true};
 const interrupted=await owner(longRoute+'/studio-ai',{...proof,continuityAction:'start'});
 assert.ok(interrupted[0].total>=3);
 assert.equal(interrupted[1].completed,1);
 assert.equal(interrupted[1].sources[0].quote,'Private test manuscript.');
 assert.equal(interrupted.at(-1).type,'error');
 const newSession=client();
 await newSession('login',{handle:'owner',password});
 const reloadCheckpoint=(await newSession(longRoute+'/studio-ai',{...proof,continuityAction:'status'})).checkpoint;
 assert.equal(reloadCheckpoint.completed,1);
 assert.equal(reloadCheckpoint.batches[0].sources[0].quote,'Private test manuscript.');
 const finished=await newSession(longRoute+'/studio-ai',{...proof,continuityAction:'resume',checkpointId:reloadCheckpoint.id});
 assert.equal(finished.at(-1).completed,reloadCheckpoint.total);


});
