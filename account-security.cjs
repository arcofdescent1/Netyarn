'use strict';

const {createHmac,randomBytes,randomInt,timingSafeEqual}=require('node:crypto');
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const lifetime=10*60*1000;

function base32(bytes){
 let value=0,bits=0,result='';
 for(const byte of bytes){
  value=(value<<8)|byte;
  bits+=8;
  while(bits>=5){bits-=5;result+=alphabet[(value>>>bits)&31];}
 }
 if(bits)result+=alphabet[(value<<(5-bits))&31];
 return result;
}

function totp(secret,step){
 const moving=Buffer.alloc(8);
 moving.writeBigUInt64BE(BigInt(step));
 const hash=createHmac('sha1',Buffer.from(secret,'hex')).update(moving).digest();
 return String((hash.readUInt32BE(hash.at(-1)&15)&0x7fffffff)%1000000).padStart(6,'0');
}

function createAccountSecurity({db,get,run,transaction,derive,digest,fault,throttle,issueSession,publicAccount,handleOf,deliver}){
 db.exec(`
 CREATE TABLE IF NOT EXISTS account_security(account TEXT PRIMARY KEY REFERENCES accounts(id),email TEXT,email_verified INTEGER NOT NULL DEFAULT 0,
  method TEXT, factor TEXT, last_step INTEGER NOT NULL DEFAULT -1);
 CREATE TABLE IF NOT EXISTS auth_challenges(id TEXT PRIMARY KEY, account TEXT NOT NULL REFERENCES accounts(id), purpose TEXT NOT NULL,
  target TEXT, proof TEXT, expires INTEGER NOT NULL, failures INTEGER NOT NULL DEFAULT 0);
 CREATE INDEX IF NOT EXISTS auth_challenges_account ON auth_challenges(account,purpose);
 CREATE TABLE IF NOT EXISTS auth_recovery_codes(account TEXT NOT NULL REFERENCES accounts(id), proof TEXT NOT NULL, PRIMARY KEY(account,proof));
 `);
 const pepper=randomBytes(32);
 const proof=(id,code)=>createHmac('sha256',pepper).update(id+':'+code).digest('hex');
 const getSecurity=id=>get('SELECT * FROM account_security WHERE account=?',id);
 const validEmail=value=>typeof value==='string'&&value.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
 const exact=(a,b)=>timingSafeEqual(Buffer.from(a),Buffer.from(b));
 const mask=value=>value?.replace(/^(.).*(@.*)$/,'$1•••$2')||'';
 function registerEmail(id,value){
  if(!value)return;
  const email=typeof value==='string'?value.trim():'';
  if(!validEmail(email))throw fault(400,'Enter a valid email address.');
  run('INSERT INTO account_security(account,email) VALUES (?,?)',id,email);
 }
 async function currentPassword(user,password){
  if(typeof password!=='string'||password.length<12||password.length>200||
   !timingSafeEqual(await derive(password,user.salt,64),Buffer.from(user.secret,'hex')))throw fault(401,'The current password is incorrect.');
 }
 function challenge(user,purpose,target,code){
  const id=randomBytes(24).toString('hex'), key=digest(id);
  run('DELETE FROM auth_challenges WHERE expires<=? OR (account=? AND purpose=?)',Date.now(),user.id,purpose);
  run('INSERT INTO auth_challenges(id,account,purpose,target,proof,expires) VALUES(?,?,?,?,?,?)',
   key,user.id,purpose,target||null,code?proof(key,code):null,Date.now()+lifetime);
  return id;
 }
 async function sendCode(user,purpose,channel,target){
  const code=String(randomInt(1000000)).padStart(6,'0');
  const id=challenge(user,purpose,target,code);
  try{await deliver({channel,to:target,purpose,code});}
  catch{run('DELETE FROM auth_challenges WHERE id=?',digest(id));throw fault(503,'The code could not be delivered. Try again shortly.');}
  return id;
 }
 function lookup(id,purpose,account){
  const row=typeof id==='string'&&/^[a-f0-9]{48}$/.test(id)&&get(
   'SELECT * FROM auth_challenges WHERE id=? AND purpose=? AND expires>? AND failures<5',digest(id),purpose,Date.now());
  if(!row||(account&&row.account!==account))throw fault(400,'This code has expired. Start again to get a new one.');
  return row;
 }
 function codeOf(value){
  return typeof value==='string'&&value.length<=40?value.replace(/[\s-]/g,'').toLowerCase():'';
 }
 function verify(row,value,security){
  const code=codeOf(value);
  const step=Math.floor(Date.now()/30000);
  let matched;
  if(row.proof&&/^\d{6}$/.test(code)&&exact(row.proof,proof(row.id,code)))matched={};
  if(!row.proof&&/^\d{6}$/.test(code)){
   const secret=row.purpose==='enable-totp'?row.target:security?.method==='totp'?security.factor:null;
   const last=row.purpose==='enable-totp'?-1:security?.last_step;
   const verified=[step-1,step,step+1].find(candidate=>candidate>last&&secret&&exact(totp(secret,candidate),code));
   if(verified!==undefined)matched={step:verified};
  }
  if(['login','disable'].includes(row.purpose)&&/^[a-f0-9]{16}$/.test(code)){
   const recovery=digest(code);
   if(get('SELECT 1 FROM auth_recovery_codes WHERE account=? AND proof=?',row.account,recovery))matched={recovery};
  }
  if(!matched){
   run('UPDATE auth_challenges SET failures=failures+1 WHERE id=?',row.id);
   throw fault(400,'The code is incorrect or has already been used.');
  }
  return matched;
 }
 function consume(row,matched){
  if(!run('DELETE FROM auth_challenges WHERE id=? AND expires>? AND failures<5',row.id,Date.now()).changes)throw fault(400,'This code has expired. Start again.');
  if(matched.step!==undefined&&row.purpose!=='enable-totp'){
   if(!run('UPDATE account_security SET last_step=? WHERE account=? AND last_step<?',matched.step,row.account,matched.step).changes)throw fault(400,'That code has already been used.');
  }
  if(matched.recovery&&!run('DELETE FROM auth_recovery_codes WHERE account=? AND proof=?',row.account,matched.recovery).changes)throw fault(400,'That recovery code has already been used.');
 }
 async function beginLogin(user){
  const security=getSecurity(user.id);
  if(!security?.method)return null;
  return beginFactorCheck(user,security,'login');
 }
 async function beginFactorCheck(user,security,purpose){
  if(security.method==='sms'){
   try{return {id:await sendCode(user,purpose,'sms',security.factor),method:'sms'};}
   catch(error){if(error.status!==503)throw error;return {id:challenge(user,purpose),method:'sms',deliveryFailed:true};}
  }
  return {id:challenge(user,purpose),method:security.method};
 }
 async function dispatch(operation,data,request,response,user){
  if(operation==='auth-login-code'){
   throttle('auth-code:'+request.socket.remoteAddress,60);
   const row=lookup(data.challenge,'login'),credential=getSecurity(row.account);
   if(!credential?.method)throw fault(400,'Start sign-in again.');
   const matched=verify(row,data.code,credential);
   transaction(()=>consume(row,matched));
   issueSession(request,response,row.account);
   return {account:publicAccount(get('SELECT * FROM accounts WHERE id=?',row.account))};
  }
  if(operation==='auth-forgot'){
   throttle('auth-forgot:'+request.socket.remoteAddress,12);
   const handle=handleOf(data.handle);
   throttle('auth-forgot-handle:'+handle,4);
   const record=get('SELECT a.id,s.email FROM accounts a JOIN account_security s ON s.account=a.id WHERE a.handle=? AND s.email_verified=1',handle);
   if(record){try{await sendCode(record,'reset','email',record.email);}catch{/* Keep the response independent of account existence. */}}
   return {ok:true};
  }
  if(operation==='auth-reset'){
   throttle('auth-reset:'+request.socket.remoteAddress,30);
   const handle=handleOf(data.handle);
   throttle('auth-reset-handle:'+handle,12);
   const account=get('SELECT id FROM accounts WHERE handle=?',handle);
   const row=account&&get("SELECT * FROM auth_challenges WHERE account=? AND purpose='reset' AND expires>? AND failures<5",account.id,Date.now());
   if(!row)throw fault(400,'That reset code is invalid or expired.');
   if(typeof data.password!=='string'||data.password.length<12||data.password.length>200)throw fault(400,'Use a password of 12–200 characters.');
   const matched=verify(row,data.code),salt=randomBytes(16).toString('hex');
   const secret=(await derive(data.password,salt,64)).toString('hex');
   transaction(()=>{
    consume(row,matched);
    run('UPDATE accounts SET salt=?,secret=? WHERE id=?',salt,secret,row.account);
    run('DELETE FROM sessions WHERE account=?',row.account);
    run('DELETE FROM auth_challenges WHERE account=?',row.account);
   });
   return {ok:true};
  }
  if(!user)throw fault(401,'Sign in to manage account security.');
  if(operation==='auth-security'){
   const credential=getSecurity(user.id);
   return {email:credential?.email||'',verified:Boolean(credential?.email_verified),method:credential?.method||'',phone:credential?.method==='sms'?'••• '+credential.factor.slice(-4):''};
  }
  throttle('auth-security:'+user.id,45);
  const credential=getSecurity(user.id);
  if(operation==='auth-email-start'){
   await currentPassword(user,data.password);
   const email=typeof data.email==='string'?data.email.trim():'';
   if(!validEmail(email))throw fault(400,'Enter a valid email address.');
   return {id:await sendCode(user,'email','email',email),destination:mask(email)};
  }
  if(operation==='auth-factor-start'){
   await currentPassword(user,data.password);
   if(credential?.method)throw fault(409,'Turn off your current method before changing it.');
   if(data.method==='totp'){
    const secret=randomBytes(20);
    const id=challenge(user,'enable-totp',secret.toString('hex'));
    const key=base32(secret);
    return {id,key,method:'totp',uri:'otpauth://totp/Netyarn:'+encodeURIComponent(user.handle)+'?secret='+key+'&issuer=Netyarn'};
   }
   if(data.method!=='sms'||typeof data.phone!=='string'||!/^\+[1-9]\d{7,14}$/.test(data.phone))throw fault(400,'Enter a mobile number including the country code, such as +12025550123.');
   return {id:await sendCode(user,'enable-sms','sms',data.phone),method:'sms'};
  }
  if(operation==='auth-disable-start'){
   await currentPassword(user,data.password);
   if(!credential?.method)throw fault(409,'Two-factor verification is already off.');
   return beginFactorCheck(user,credential,'disable');
  }
  const purpose=operation==='auth-email-confirm'?'email':operation==='auth-disable-confirm'?'disable':
   operation==='auth-factor-confirm'?(data.method==='totp'?'enable-totp':'enable-sms'):null;
  if(!purpose)throw fault(404,'Unknown account security action.');
  const row=lookup(data.challenge,purpose,user.id);
  const matched=verify(row,data.code,credential);
  return transaction(()=>{
   consume(row,matched);
   if(purpose==='email'){
    run('INSERT INTO account_security(account,email,email_verified) VALUES(?,?,1) ON CONFLICT(account) DO UPDATE SET email=excluded.email,email_verified=1',user.id,row.target);
    run("DELETE FROM auth_challenges WHERE account=? AND purpose='reset'",user.id);
    return {ok:true};
   }
   run("DELETE FROM auth_challenges WHERE account=? AND purpose IN ('login','disable','enable-totp','enable-sms')",user.id);
   run('DELETE FROM auth_recovery_codes WHERE account=?',user.id);
   if(purpose==='disable'){
    run('UPDATE account_security SET method=NULL,factor=NULL,last_step=-1 WHERE account=?',user.id);
    return {ok:true};
   }
   if(getSecurity(user.id)?.method)throw fault(409,'Two-factor verification is already on.');
   run('INSERT INTO account_security(account,method,factor,last_step) VALUES(?,?,?,?) ON CONFLICT(account) DO UPDATE SET method=excluded.method,factor=excluded.factor,last_step=excluded.last_step',
    user.id,purpose==='enable-totp'?'totp':'sms',row.target,matched.step??-1);
   run('DELETE FROM sessions WHERE account=?',user.id);
   const codes=Array.from({length:8},()=>randomBytes(8).toString('hex'));
   for(const code of codes)run('INSERT INTO auth_recovery_codes VALUES (?,?)',user.id,digest(code));
   return {codes:codes.map(code=>code.match(/.{4}/g).join('-')),refreshSession:true};
  });
 }
 return {dispatch,registerEmail,beginLogin};
}

module.exports={createAccountSecurity,totp};
