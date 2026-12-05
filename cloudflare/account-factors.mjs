const encoder=new TextEncoder();
const fault=(status,message)=>Object.assign(new Error(message),{status});
const hex=bytes=>Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
const bytes=value=>Uint8Array.from(value.match(/../g),byte=>parseInt(byte,16));
const random=size=>crypto.getRandomValues(new Uint8Array(size));
const hash=async value=>hex(await crypto.subtle.digest('SHA-256',encoder.encode(value)));
const base32=value=>{
 let next=0,bits=0,output='';
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
 for(const byte of value){
  next=(next<<8)|byte;bits+=8;
  while(bits>=5){bits-=5;output+=alphabet[(next>>>bits)&31];}
 }
 return bits?output+alphabet[(next<<(5-bits))&31]:output;
};

async function encryptionKey(env){
 if(!env.CODE_SECRET)throw fault(503,'Account security is temporarily unavailable.');
 return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',encoder.encode('netyarn-totp-v1:'+env.CODE_SECRET)),
  'AES-GCM',false,['encrypt','decrypt']);
}
async function encrypt(env,value,account){
 const iv=random(12),encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(account)},await encryptionKey(env),value);
 return hex(iv)+':'+hex(encrypted);
}
async function decrypt(env,value,account){
 const [iv,encrypted]=value.split(':').map(bytes);
 return crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:encoder.encode(account)},await encryptionKey(env),encrypted);
}
async function validStep(secret,code,last){
 const key=await crypto.subtle.importKey('raw',secret,{name:'HMAC',hash:'SHA-1'},false,['sign']);
 const current=Math.floor(Date.now()/30000);
 for(const step of [current,current-1,current+1]){
  if(step<=last)continue;
  const moving=new DataView(new ArrayBuffer(8));moving.setBigUint64(0,BigInt(step));
  const signature=new DataView(await crypto.subtle.sign('HMAC',key,moving));
  const offset=signature.getUint8(19)&15;
  const value=String((signature.getUint32(offset)&0x7fffffff)%1000000).padStart(6,'0');
  if(crypto.subtle.timingSafeEqual(encoder.encode(value),encoder.encode(code)))return step;
 }
 return null;
}
export const readFactor=(db,user)=>db.get('SELECT secret,last_step FROM account_factors WHERE account=?',user.id);
export async function factorChallenge(db,user,purpose,secret){
 const token=hex(random(24));
 await db.run(`INSERT INTO factor_challenges(id,account,purpose,secret,password_hash,expires) VALUES (?,?,?,?,?,?)
  ON CONFLICT(account,purpose) DO UPDATE SET id=excluded.id,secret=excluded.secret,password_hash=excluded.password_hash,
   expires=excluded.expires,attempts=0,claim=NULL`,await hash(token),user.id,purpose,secret,user.password_hash,Date.now()+600000);
 return {id:token,method:'totp'};
}
export async function startFactor(db,env,user,purpose,data){
 const factor=await readFactor(db,user);
 if(purpose==='disable'){
  if(!factor)throw fault(409,'Two-factor verification is already off.');
  return factorChallenge(db,user,purpose,factor.secret);
 }
 if(factor)throw fault(409,'Turn off your current method before changing it.');
 if(data.method!=='totp')throw fault(400,'Choose an authenticator app.');
 const secret=random(20),key=base32(secret);
 const challenge=await factorChallenge(db,user,purpose,await encrypt(env,secret,user.id));
 return {...challenge,key,uri:'otpauth://totp/Netyarn:'+encodeURIComponent(user.handle)+'?secret='+key+'&issuer=Netyarn'};
}
export async function finishFactor(db,env,purpose,data,user,session){
 if(typeof data.challenge!=='string'||!/^([a-f0-9]{48})$/.test(data.challenge))throw fault(400,'Start verification again.');
 const challenge=await hash(data.challenge),code=typeof data.code==='string'?data.code.trim().toLowerCase():'';
 const row=await db.get(`UPDATE factor_challenges SET attempts=attempts+1 WHERE id=? AND purpose=?
  AND expires>? AND attempts<5 AND claim IS NULL AND (? IS NULL OR account=?) RETURNING *`,
  challenge,purpose,Date.now(),user?.id||null,user?.id||null);
 if(!row)throw fault(400,'That code is incorrect or expired.');
 const account=await db.get('SELECT * FROM accounts WHERE id=? AND password_hash=?',row.account,row.password_hash);
 if(!account)throw fault(400,'Start verification again.');
 const factor=await readFactor(db,account);
 if(purpose==='enable'?factor:!factor||row.secret!==factor.secret)throw fault(400,'Start verification again.');
 const step=/^\d{6}$/.test(code)?await validStep(await decrypt(env,row.secret,row.account),code,factor?.last_step??-1):null;
 const recovery=purpose!=='enable'&&/^[a-f0-9]{16}$/.test(code)?await hash(code):'';
 if(step===null&&!(recovery&&await db.get('SELECT 1 FROM factor_recovery WHERE account=? AND proof=?',row.account,recovery)))
  throw fault(400,'That code is incorrect or has already been used.');
 const claim=hex(random(12)),hasClaim='EXISTS (SELECT 1 FROM factor_challenges WHERE id=? AND claim=?)';
 const proofGuard=purpose==='enable'?'NOT EXISTS (SELECT 1 FROM account_factors WHERE account=?)':step===null?
  'EXISTS (SELECT 1 FROM factor_recovery WHERE account=? AND proof=?)':
  'EXISTS (SELECT 1 FROM account_factors WHERE account=? AND secret=? AND last_step<?)';
 const guardArgs=purpose==='enable'?[row.account]:step===null?[row.account,recovery]:[row.account,row.secret,step];
 const statements=[db.stmt(`UPDATE factor_challenges SET claim=? WHERE id=? AND claim IS NULL AND expires>?
  AND EXISTS (SELECT 1 FROM accounts WHERE id=? AND password_hash=?) AND ${proofGuard}`,
  claim,challenge,Date.now(),row.account,row.password_hash,...guardArgs)];
 const codes=purpose==='enable'?Array.from({length:8},()=>hex(random(8))):[];
 if(codes.length){
  statements.push(db.stmt(`INSERT INTO account_factors SELECT ?,?,? WHERE ${hasClaim}`,row.account,row.secret,step,challenge,claim));
  for(const code of codes)statements.push(db.stmt(`INSERT INTO factor_recovery SELECT ?,? WHERE ${hasClaim}`,row.account,await hash(code),challenge,claim));
 }else if(purpose==='disable'){
  statements.push(db.stmt(`DELETE FROM account_factors WHERE account=? AND ${hasClaim}`,row.account,challenge,claim),
   db.stmt(`DELETE FROM factor_recovery WHERE account=? AND ${hasClaim}`,row.account,challenge,claim));
 }else if(step===null)statements.push(db.stmt(`DELETE FROM factor_recovery WHERE account=? AND proof=? AND ${hasClaim}`,row.account,recovery,challenge,claim));
 else statements.push(db.stmt(`UPDATE account_factors SET last_step=? WHERE account=? AND ${hasClaim}`,step,row.account,challenge,claim));
 if(purpose!=='login')statements.push(
  db.stmt(`DELETE FROM sessions WHERE account=? AND proof<>? AND ${hasClaim}`,row.account,session||'',challenge,claim),
  db.stmt(`DELETE FROM factor_challenges WHERE account=? AND id<>? AND ${hasClaim}`,row.account,challenge,challenge,claim)
 );
 statements.push(db.stmt('DELETE FROM factor_challenges WHERE id=? AND claim=?',challenge,claim));
 const [claimed]=await db.batch(statements);
 if(!claimed.meta.changes)throw fault(400,'That code has already been used.');
 return {account,codes};
}
