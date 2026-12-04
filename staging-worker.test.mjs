import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

for(const environment of ['staging','production'])test(environment+' registration, invitation scope, verified claim, and password recovery',async t=>{
 const production=environment==='production';
 const base='https://'+environment+'.example.test';
 const workerSource=await readFile(new URL('./cloudflare/staging.mjs',import.meta.url),'utf8');
 const mf=new Miniflare(convertV4MiniflareOptions({
  compatibilityDate:'2026-12-04',
  modules:[
   {type:'ESModule',path:'fixture.mjs',contents:`import {createStagingWorker} from './staging.mjs';
    export default createStagingWorker(async(env,message)=>{
     await env.DB.prepare('INSERT INTO test_mail (email, subject, body) VALUES (?,?,?)')
      .bind(message.to,message.subject,message.text).run();
    });`},
   {type:'ESModule',path:'staging.mjs',contents:workerSource}
  ],
  bindings:{NETYARN_ENV:environment,CANONICAL_ORIGIN:base,STAGING_SIGNUP_CODE:'disposable-staging-code',CODE_SECRET:'disposable-hmac-secret',
   RESEND_API_KEY:'injected-test-transport',RESEND_FROM:'test@example.test'},
  d1Databases:{DB:'isolated-'+environment+'-test'}
 }));
 t.after(()=>mf.dispose());
 const db=await mf.getD1Database('DB');
 const migration=await readFile(new URL('./cloudflare/migrations/0001_staging.sql',import.meta.url),'utf8');
 await db.batch(migration.trim().split(';').map(sql=>sql.trim()).filter(Boolean).map(sql=>db.prepare(sql)));
 await db.prepare('CREATE TABLE test_mail(email TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL)').run();
 async function latest(email){
  return (await db.prepare('SELECT body FROM test_mail WHERE email=? ORDER BY rowid DESC LIMIT 1').bind(email).first()).body;
 }
 function client(){
  let cookie='';
  return async(operation,data,status=200,origin=base)=>{
   const response=await mf.dispatchFetch(base+'/api/shared/'+operation,{method:data===undefined?'GET':'POST',
    headers:{Cookie:cookie,...(data===undefined?{}:{Origin:origin,'Content-Type':'application/json'})},
    body:data===undefined?undefined:JSON.stringify(data)});
   const next=response.headers.get('Set-Cookie');
   if(next){
    assert.match(next,/; HttpOnly; Secure; SameSite=Strict;/);
    assert.ok(next.startsWith('__Host-netyarn_'+environment+'='));
    cookie=next.split(';')[0];
   }
   const payload=await response.json();
   assert.equal(response.status,status,operation+' '+JSON.stringify(payload));
   return payload;
  };
 }
 const owner=client(),reader=client(),visitor=client(),relogin=client();
 const password='staging-password-for-test';
 const create=(handle,email,extra={})=>({handle,email,name:handle+' pen name',realName:'Private '+handle,password,...extra});
 const seed={title:'Private staging draft',start:'seed',audience:'Invite only',kind:'Branching story',seedTitle:'Opening',seed:'Private test manuscript.'};
 if(production)await visitor('register',create('denied',''),400);
 else await visitor('register',create('denied','denied@example.test'),403);
 const signup=await owner('register',create('owner','owner@example.test',production?{}:{stagingCode:'disposable-staging-code'}));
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
 const {id}=await owner('projects',seed,201);
 await visitor('project/'+id,undefined,401);
 assert.deepEqual((await visitor('discover')).projects,[]);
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
});
