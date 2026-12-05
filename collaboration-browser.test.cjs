'use strict';

const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const fs=require('node:fs/promises');
const http=require('node:http');
const os=require('node:os');
const path=require('node:path');
const {randomUUID,randomBytes,pbkdf2Sync}=require('node:crypto');
const {createSharedApi}=require('./shared-api.cjs');
const {totp}=require('./account-security.cjs');
const liveAi=process.argv.includes('--live-ai');
const hostedAi=process.argv.includes('--hosted-ai');
const hostedEditorial=process.argv.includes('--hosted-editorial');
const hostedDiscovery=process.argv.includes('--hosted-discovery');
const hostedCommunity=process.argv.includes('--hosted-community');
const hostedInbox=process.argv.includes('--hosted-inbox');
const hostedPhase4Outage=process.argv.includes('--hosted-phase4-outage');
const hostedPhase4=hostedPhase4Outage||process.argv.includes('--hosted-phase4');
const productionDiscovery=process.argv.includes('--production-discovery');
const hostedStudio=hostedDiscovery||hostedAi||hostedEditorial||process.argv.includes('--hosted-studio');
const hostedFooter=process.argv.includes('--hosted-footer');
const hostedAdmin=process.argv.includes('--hosted-admin');
const hostedSignupLayout=process.argv.includes('--hosted-signup-layout');
const localBridge='http://127.0.0.1:4189';

const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check,label,attempts=160){
 for(let i=0;i<attempts;i++){
  const value=await check();
  if(value)return value;
  await sleep(75);
 }
 throw Error('Timed out waiting for '+label);
}

async function main(){
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'netyarn-collaboration-'));
 let api,browser,socket,origin;
 const deliveries=[];
 const sendJson=(res,status,data)=>{
  res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});
  res.end(JSON.stringify(data));
 };
 const server=http.createServer(async(req,res)=>{
  try{
   const route=new URL(req.url,origin).pathname;
   if(route.startsWith('/api/shared/'))return await api.handle(req,res,route);
   if(!liveAi&&route==='/api/qwen/chat'){
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const data=JSON.parse(Buffer.concat(chunks));
    if(data.format==='alternatives'){
     const context=JSON.parse(data.messages[1].content);
     assert.equal(context.word,'lantern');
     return sendJson(res,200,{alternatives:['lamp','beacon']});
    }
    if(data.messages[0].content.includes('one quick creative warm-up prompt')){
     const context=JSON.parse(data.messages[1].content);
     assert.equal(context.draftExcerpt,'She lifted the lamp into the fog.');
     assert.deepEqual(context.branch,[{title:'A public seed',excerpt:'A map lay open on the desk.'}]);
     return sendJson(res,200,{message:{content:'Write two sounds the lamp makes as the fog closes in. Let one sound hint at what the open map left out.'}});
    }
    if(data.messages[0].content.includes('clear, friendly chat message')){
     assert.equal(data.messages[1].content,'ask if Tuesday works');
     return sendJson(res,200,{message:{content:'Would Tuesday work for you?'}});
    }
    if(data.format!=='findings'){
     assert.match(data.messages[0].content,/friendly group chat message/);
     const brief=JSON.parse(data.messages[1].content);
     assert.equal(brief.project,'Linked reading draft');
     assert.equal(brief.request,'Feedback on the opening.');
     return sendJson(res,200,{message:{content:'Would anyone read the opening of Linked reading draft?'}});
    }
    const sources=JSON.parse(data.messages[1].content);
    const draft=sources.find(source=>source.ref==='DRAFT').text;
    const result=[];
    if(data.messages[0].content.includes('Check spelling')&&draft.includes('teh'))result.push({
     quote:'teh',source:'',sourceQuote:'',note:'Correct the spelling of the article.',replacement:'the'
    });
    if(data.messages[0].content.includes('Check grammar')&&draft.includes('She walk into'))result.push({
     quote:'She walk into',source:'',sourceQuote:'',note:'Match the verb to its subject.',replacement:'She walks into'
    });
    if(data.messages[0].content.includes('Check continuity')){
     assert.equal(sources.length,2);
     assert.equal(sources[1].text,'A map lay open on the desk.');
     result.push(
      {quote:'the map was sealed in the vault',source:'DRAFT',sourceQuote:'A map lay open on the desk.',note:'Check where the map was last seen.',replacement:''},
      {quote:'the map was sealed in the vault',source:'P1',sourceQuote:'The map was already burning.',note:'Unsupported fixture.',replacement:''}
     );
    }
    return sendJson(res,200,{findings:result});
   }
   if(liveAi&&['/api/qwen/status','/api/qwen/chat'].includes(route)){
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const response=await fetch(localBridge+route,{method:req.method,headers:{'Origin':localBridge,'Content-Type':'application/json'},
     body:req.method==='POST'?Buffer.concat(chunks):undefined});
    return sendJson(res,response.status,await response.json());
   }
   const name=route==='/'?'index.html':route.slice(1);
   if(!/^[a-z0-9][a-z0-9.-]*$/i.test(name))return sendJson(res,404,{error:'Not found'});
   let file=await fs.readFile(path.join(__dirname,'dist',name));
   if(name==='writing-studio.js')file=file.toString('utf8').replace(localBridge,origin);
   const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml'};
   res.writeHead(200,{'Content-Type':mime[path.extname(name)]||'application/octet-stream'});res.end(file);
  }catch(error){
   if(!res.headersSent)sendJson(res,error.status||(error.code==='ENOENT'?404:500),{error:error.message});
   if(!error.status&&error.code!=='ENOENT')console.error(error);
  }
 });
 try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  origin='http://127.0.0.1:'+server.address().port;
  api=createSharedApi({filename:':memory:',origin,sendJson,deliver:async message=>deliveries.push(message),async requestBytes(req){
   const chunks=[];for await(const chunk of req)chunks.push(chunk);return Buffer.concat(chunks);
  }});
  if(hostedPhase4||hostedInbox||hostedCommunity||hostedStudio||hostedFooter||hostedAdmin||hostedSignupLayout)origin='https://netyarn-staging.dseppi.workers.dev';
  if(productionDiscovery)origin='https://www.netyarn.com';
  const chromeArgs=['--headless','--disable-gpu','--no-first-run','--remote-debugging-port=0','--user-data-dir='+temp];
  if(hostedPhase4)chromeArgs.push('--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+path.join(__dirname,'.netyarn-data','voice-pilot','mic.wav'));
  browser=spawn(process.env.NETYARN_QA_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',
   [...chromeArgs,'about:blank'],{windowsHide:true,stdio:['ignore','ignore','pipe']});
  let chromeStderr='';
  browser.stderr.on('data',chunk=>{chromeStderr=(chromeStderr+chunk).slice(-2000);});
  let launchError;
  browser.once('error',error=>{launchError=error;});
  const [,endpoint]=await until(async()=>{
   if(browser.exitCode!==null)throw Error('Chrome exited before opening its debugging port: '+chromeStderr);
   if(launchError)throw launchError;
   const file=await fs.readFile(path.join(temp,'DevToolsActivePort'),'utf8').catch(()=>null);
   if(!file)return false;
   const [port,url]=file.trim().split(/\r?\n/);
   return [port,'ws://127.0.0.1:'+port+url];
  },'Chrome debugging port');
  socket=new WebSocket(endpoint);
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  const pending=new Map(),errors=[];
  let counter=0;
  socket.onmessage=event=>{
   const packet=JSON.parse(event.data);
   if(packet.id&&pending.has(packet.id)){
    const {resolve,reject}=pending.get(packet.id);pending.delete(packet.id);
    if(packet.error)reject(Error(packet.error.message));else resolve(packet.result);
   }
   if(packet.method==='Runtime.exceptionThrown')errors.push(packet.params.exceptionDetails.exception?.description||packet.params.exceptionDetails.text);
  };
  const send=(method,params={},sessionId)=>new Promise((resolve,reject)=>{
   const id=++counter;pending.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params,sessionId}));
  });
  async function client(){
   const {browserContextId}=await send('Target.createBrowserContext',{disposeOnDetach:true});
   const {targetId}=await send('Target.createTarget',{url:'about:blank',browserContextId});
   const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
   await send('Page.enable',{},sessionId);await send('Runtime.enable',{},sessionId);
   const evaluate=async expression=>{
    const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
    return result.result.value;
   };
   const waitFor=selector=>until(()=>evaluate('!!document.querySelector('+JSON.stringify(selector)+')'),selector);
   const text=label=>until(()=>evaluate('document.querySelector("#view")?.innerText.includes('+JSON.stringify(label)+')'),label);
   const open=async hash=>{
    await send('Page.navigate',{url:origin+'/'+hash},sessionId);
    await until(()=>evaluate('location.hash==='+JSON.stringify(hash)),hash);
   };
   const click=async selector=>{await waitFor(selector);await evaluate('document.querySelector('+JSON.stringify(selector)+').click()');};
   async function form(kind,fields,button='button[type=submit]',index=0){
    const selector='form[data-shared-form="'+kind+'"]';
    await waitFor(selector);
    await evaluate(`(()=>{
     const form=document.querySelectorAll(${JSON.stringify(selector)})[${index}];
     if(!form)throw Error('Form unavailable');
     if(form.closest('details'))form.closest('details').open=true;
     for(const [name,value] of Object.entries(${JSON.stringify(fields)})){
      const field=form.elements[name];
      if(field.type==='checkbox'){field.checked=Boolean(value);continue;}
      if(field.type==='radio'){[...field].find(item=>item.value===value).click();continue;}
      if(field instanceof RadioNodeList){[...field].find(item=>item.value===value).click();continue;}
      field.value=value;
      if(field.name==='audience')field.dispatchEvent(new Event('change',{bubbles:true}));
     }
     const confirmation=form.querySelector('[data-password-confirmation]');
     if(confirmation){confirmation.value=form.elements.password.value;confirmation.dispatchEvent(new Event('input',{bubbles:true}));}
     const submit=form.querySelector(${JSON.stringify(button)});
     form.requestSubmit(submit);
    })()`);
   }
   async function register(handle,name){
    await open('#shared');await click('#account-auth[open] [data-shared-auth=register]');
    await waitFor('form[data-shared-form=register] [name=realName]');
    const preview=await evaluate(`(()=>{
     const form=document.querySelector('form[data-shared-form=register]');
     form.elements.realName.value=${JSON.stringify('Private '+handle)};
     form.elements.handle.value=${JSON.stringify(handle)};
     form.elements.name.value=${JSON.stringify(name)};
     form.elements.name.dispatchEvent(new Event('input',{bubbles:true}));
     return form.querySelector('.shared-identity-preview span').textContent;
    })()`);
    assert.equal(preview,name+' · @'+handle);
    const password=randomUUID();
   await form('register',{handle,name,password,realName:'Private '+handle});
    await text('New project');
   return password;
   }
   async function reload(){
    const previous=await evaluate('performance.timeOrigin');
    await send('Page.reload',{},sessionId);
    await until(()=>evaluate('performance.timeOrigin!=='+previous+'&&document.readyState==="complete"').catch(()=>false),'fresh navigation');
   }
   const viewport=(width,height)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false},sessionId);
   const microphone=setting=>send('Browser.setPermission',{permission:{name:'microphone'},origin,setting,browserContextId});
   return {evaluate,open,click,form,register,text,waitFor,reload,viewport,microphone};
  }

  if(hostedPhase4||hostedInbox||hostedCommunity){
   const [owner,writer,reporter,moderator]=await Promise.all(Array.from({length:4},()=>client()));
   const fixture={prefix:'phase2-'+randomUUID().slice(0,8),spaces:[],projects:[]};
   const accounts=[owner,writer,reporter,moderator];
   const labels=['Owner','Writer','Reporter','Moderator'];
   const password=randomUUID();
   await fs.writeFile(path.join(__dirname,'.netyarn-data','hosted-community-fixture.json'),JSON.stringify(fixture));
   const fixtureSql=path.join(temp,'phase2-staging.sql');
   await fs.writeFile(fixtureSql,labels.map((label,i)=>{
    const salt=randomBytes(16).toString('hex'),hash=pbkdf2Sync(password,salt,100000,32,'sha256').toString('hex'),handle=fixture.prefix+'-'+i;
    return `INSERT INTO accounts(id,handle,name,real_name,salt,password_hash,email,email_verified)
     VALUES ('${randomUUID()}','${handle}','Phase 2 QA ${label}','Disposable staging fixture','${salt}','${hash}','${handle}@example.invalid',1);`;
   }).join('\n')+`\nINSERT INTO forum_moderators(account,granted_by) SELECT m.id,o.id FROM accounts m,accounts o
    WHERE m.handle='${fixture.prefix}-3' AND o.handle='${fixture.prefix}-0';`);
   await new Promise((resolve,reject)=>{
    const proc=spawn(process.execPath,['node_modules/wrangler/bin/wrangler.js','d1','execute','netyarn-staging','--remote',
     '--config','wrangler.staging.jsonc','--yes','--file',fixtureSql],{cwd:__dirname,stdio:['ignore','ignore','pipe']});
    let errors='';
    proc.stderr.on('data',chunk=>errors+=chunk);
    proc.once('error',reject);
    proc.once('close',code=>code===0?resolve():reject(Error('Could not provision the staging accounts. '+errors.replace(/[a-f0-9]{32,}/g,'[redacted]').slice(-1200))));
   });
   for(const [i,browser] of accounts.entries()){
    await browser.open('#shared');
    await browser.form('login',{handle:fixture.prefix+'-'+i,password});
    await browser.text('New project');
   }
   const call=(browser,route,data)=>browser.evaluate(`sharedRequest(${JSON.stringify(route)},${JSON.stringify(data)})`);
   const status=async(browser,path)=>browser.evaluate(`fetch('/api/shared/'+${JSON.stringify(path)},{cache:'no-store'}).then(r=>r.status)`);
   if(hostedPhase4){
    const room=(await call(owner,'community',{kind:'Group',title:'Studio QA '+fixture.prefix,policy:'Invite only'})).id;
    fixture.spaces.push(room);
    await call(owner,'community/'+room+'/invite',{handle:fixture.prefix+'-1',role:'member'});
    const invite=(await call(writer,'community')).invitations.find(item=>item.space===room);
    await call(writer,'community/'+room+'/offer',{id:invite.id,decision:'accept'});
    const project=(await call(owner,'projects',{start:'seed',kind:'Branching story',title:'Studio parity '+fixture.prefix,
     audience:'Group',spaceId:room,seedTitle:'Opening',seed:'The alder gate rattled. Fog covered the path.'})).id;
    fixture.projects.push(project);
    await fs.writeFile(path.join(__dirname,'.netyarn-data','hosted-community-fixture.json'),JSON.stringify(fixture));
    const base='project/'+project;
    const page=(await call(writer,base)).project.pages[0].id;
    await writer.open('#shared/'+base+'/story/'+page+'/review');
    await writer.form('critique',{body:'Keep this image grounded in the scene.',anchorQuote:'The alder gate rattled.'});
    await writer.text('Keep this image grounded in the scene.');
    await writer.click('[data-action=propose-shared-edits]');
    await writer.waitFor('#dialog textarea[name=quote1]');
    await writer.evaluate(`(()=>{const form=document.querySelector('#dialog form');form.elements.quote1.value='The alder gate rattled.';
     form.elements.replacement1.value='The alder gate creaked.';form.elements.quote2.value='Fog covered the path.';
     form.elements.replacement2.value='Fog rose from the path.';form.elements.note.value='Separate changes for the author.';form.requestSubmit();})()`);
    await until(async()=> (await call(owner,base)).project.suggestions.length===1,'suggested edits received');
    await owner.click('#shared-bell');
    await owner.click('#shared-bell-panel [href*="/revision-note/"]');
    await owner.waitFor('#writing-studio[open]');
    await owner.waitFor('#studio-inspector .studio-tracked');
    const suggestion=(await call(owner,base)).project.suggestions[0].id;
    await owner.click('[data-action=shared-edit-choice][data-id="'+suggestion+':0:accept"]');
    await owner.click('[data-action=shared-edit-choice][data-id="'+suggestion+':1:reject"]');
    assert.equal(await owner.evaluate('document.querySelector("#studio-body").value'),'The alder gate creaked. Fog covered the path.');
    await owner.click('[data-action=studio-tab][data-id=assistant]');
    await owner.click('[data-action=netyarn-ai-pane][data-id=research]');
    await owner.click('[data-action=netyarn-ai-note]');
    await owner.evaluate(`(()=>{const form=document.querySelector('#dialog form');form.elements.title.value='Gate reference';
     form.elements.text.value='Alder grows near wet ground.';form.requestSubmit();})()`);
    await until(()=>owner.evaluate('!document.querySelector("#dialog").open&&document.querySelector("#studio-inspector").innerText.includes("Gate reference")'),'saved research note');
    const pdfText='Research notes for Netyarn. A Fresnel lens focuses the beam.';
    const pdfStream='BT /F1 12 Tf 50 742 Td ('+pdfText+') Tj ET';
    const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
     '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
     '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+pdfStream.length+' >>\nstream\n'+pdfStream+'\nendstream'];
    let pdf='%PDF-1.4\n';const offsets=[0];
    objects.forEach((object,i)=>{offsets.push(pdf.length);pdf+=(i+1)+' 0 obj\n'+object+'\nendobj\n';});
    const xref=pdf.length;
    pdf+='xref\n0 6\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+
     'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
    const assetUpload=(name,input,mime,value)=>owner.evaluate(`(()=>{
     const target=document.querySelector(${JSON.stringify(input)}), bytes=Uint8Array.from(atob(${JSON.stringify(value)}),c=>c.charCodeAt(0));
     const transfer=new DataTransfer();transfer.items.add(new File([bytes],${JSON.stringify(name)},{type:${JSON.stringify(mime)}}));
     target.files=transfer.files;target.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await owner.click('[data-action=netyarn-ai-pdf]');
    await assetUpload('studio-reference.pdf','#dialog input[type=file]','application/pdf',Buffer.from(pdf).toString('base64'));
    await owner.click('#dialog #submit');
    await until(()=>owner.evaluate('!document.querySelector("#dialog").open&&document.querySelector("#studio-inspector").innerText.includes("studio-reference.pdf")'),'hosted PDF extraction',400);
    await owner.evaluate('document.querySelector("#netyarn-web-query").value="Fresnel lens"');
    await owner.click('[data-action=netyarn-ai-search]');
    try{
     await until(()=>owner.evaluate('[...document.querySelectorAll("#studio-inspector a")].some(a=>a.href.startsWith("https://en.wikipedia.org/"))'),'hosted Wikipedia search',300);
    }catch(error){throw Error(error.message+' '+await owner.evaluate('document.querySelector("#studio-inspector .note")?.textContent||""'));}
    await owner.click('[data-action=studio-tab][data-id=transcripts]');
    const sample=await fs.readFile(path.join(__dirname,'.netyarn-data','voice-pilot','mic.wav'));
    await assetUpload('studio-microphone.wav','#speech-file','audio/wav',sample.toString('base64'));
    if(hostedPhase4Outage){
     await until(()=>owner.evaluate('document.querySelector("#transcript-status").textContent.includes("usage limit")'),'cloud speech usage limit',300);
     assert.ok(await owner.evaluate('studioSession.recordingRecovery.pcm.length>0&&!document.querySelector("#speech-recovery").hidden'));
     await owner.click('[data-action=studio-save]');
     await until(()=>owner.evaluate('studioSession.saveState==="Saved to your account"'),'draft saves during transcription outage');
     await owner.click('[data-action=studio-close]');
     await owner.click('[data-action=speech-discard-recovery]');
     await owner.evaluate(`(()=>{studioSession.draft.transcripts=[{id:crypto.randomUUID(),title:'QA recovery fixture',duration:2,
      segments:[{start:0,end:1,text:'Please keep this selected sentence.',speaker:'',selected:false},
       {start:1,end:2,text:'This sentence remains private.',speaker:'',selected:false}]}];drawInspector();})()`);
    }else{
     try{await until(()=>owner.evaluate('!!document.querySelector(".speech-segments [data-field=text]")'),'hosted voice transcript',300);}
     catch(error){throw Error(error.message+' '+await owner.evaluate('document.querySelector("#transcript-status")?.textContent||""'));}
    }
    await owner.evaluate(`(()=>{const form=document.querySelector('.speech-segments'),speaker=form.querySelector('[data-field=speaker]'),
     selected=form.querySelector('[data-field=selected]');speaker.value='Workshop reader';speaker.dispatchEvent(new Event('input',{bubbles:true}));
     selected.click();})()`);
    await owner.click('[data-action=speech-transcript-share]');
    await owner.waitFor('#dialog select[name=group]');
    await owner.evaluate(`document.querySelector('#dialog select[name=group]').value=${JSON.stringify(room)}`);
    await owner.click('#dialog #submit');
    await until(async()=> (await call(writer,'community/'+room)).posts.some(post=>post.body.includes('Workshop reader:')),'authorized transcript excerpt delivery');
    const authorDraft=(await call(owner,base)).project.drafts[0].id;
    await owner.click('[data-action=studio-tab][data-id=versions]');
    await owner.click('[data-action=shared-studio-snapshot]');
    await owner.evaluate('document.querySelector("#dialog input[name=label]").value="Phase 4 full checkpoint"');
    await owner.click('#dialog #submit');
    await until(async()=> (await call(owner,base)).project.drafts.find(d=>d.id===authorDraft)?.checkpoints.length===1,'server checkpoint');
    await owner.click('[data-action=studio-submit]');
    await owner.click('#dialog #submit');
    await owner.waitFor('[data-shared-map]');
    await until(async()=> (await call(writer,base)).project.pages[0].version===2,'published page revision');
    const detail=(await call(writer,base)).project;
    assert.equal(detail.pages[0].body,'The alder gate creaked. Fog covered the path.');
    assert.deepEqual(detail.suggestions[0].edits.map(edit=>edit.decision),['accept','reject']);
    assert.equal(detail.critiques[0].anchor.quote,'The alder gate rattled.');
    assert.equal(await status(reporter,base),404);
    await writer.open('#shared/'+base+'/draft/'+page);
    await writer.waitFor('#writing-studio[open]');
    await writer.microphone('denied');
    await writer.click('[data-action=speech-toggle]');
    await until(()=>writer.evaluate('document.querySelector("#speech-status").textContent.includes("access is blocked")'),'microphone denial and recovery');
    await writer.microphone('granted');
    await writer.evaluate(`(()=>{const get=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
     navigator.mediaDevices.getUserMedia=async(...args)=>(window.qaStream=await get(...args));})()`);
    await writer.click('[data-action=speech-toggle]');
    await until(()=>writer.evaluate('document.querySelector("[data-action=speech-toggle]").getAttribute("aria-pressed")==="true"'),'microphone listening');
    if(hostedPhase4Outage){
     await until(()=>writer.evaluate('studioSession.recordingRecovery?.pcm.length>0'),'raw dictation recovery',420);
     await writer.evaluate(`(()=>{const box=document.querySelector('#studio-body');box.value='Typed during the provider outage.';
      box.dispatchEvent(new Event('input',{bubbles:true}));})()`);
     await until(async()=> (await call(writer,base)).project.drafts.some(draft=>draft.body==='Typed during the provider outage.'),
      'manuscript autosave while voice service is limited');
    }else{
     const dictated=await until(()=>writer.evaluate('document.querySelector("#studio-body").value.trim()'),'hosted live dictation',650);
     assert.match(dictated,/solemn|oath|forebears|sworn|world|poverty|mortal|century/i);
     await writer.evaluate('qaStream.getAudioTracks()[0].dispatchEvent(new Event("ended"))');
    }
    await until(()=>writer.evaluate('qaStream.getAudioTracks()[0].readyState==="ended"'),'interruption stops microphone');
    console.log(hostedPhase4Outage?
     'Live staging verified tracked edits, original critique evidence, PDF and web research, account checkpoints, excerpt sharing with a fixture, microphone denial, recoverable audio and autosave during the real provider outage. Successful live transcription remains unverified.':
     'Live staging verified anchored critique, partial tracked edits, PDF and web research, Whisper upload and excerpt sharing, account checkpoints, and live microphone recovery.');
    return;
   }
   if(hostedInbox){
    await owner.waitFor('#header-inbox:not([hidden])');
    await owner.click('#header-inbox');
    try{await owner.click('#shared-quick-inbox [aria-label="Open full Inbox"]');}
    catch(error){throw Error(error.message+' '+JSON.stringify(await owner.evaluate(`({route:location.hash,auth:document.querySelector('#account-auth').open,open:document.querySelector('#shared-quick-inbox').matches(':popover-open'),envelope:document.querySelector('#header-inbox').outerHTML,body:document.querySelector('#shared-quick-inbox').innerText})`)));}
    await owner.click('a[href="#shared/inbox/compose/new"]');
    await owner.form('message',{to:'@'+fixture.prefix+'-1',body:'Direct delivery across two accounts.'});
    await owner.text('Direct delivery across two accounts.');
    await writer.reload();
    await until(()=>writer.evaluate('document.querySelector("#header-inbox").getAttribute("aria-label")==="Inbox, 1 unread"'),'persisted envelope badge');
    await writer.click('#header-inbox');
    await writer.click('#shared-quick-inbox [data-peek-thread^="direct/"]');
    await until(()=>writer.evaluate('document.querySelector("#shared-quick-inbox").textContent.includes("Direct delivery across two accounts.")'),'quick inbox delivery');
    await writer.click('#shared-quick-inbox [data-chat-reply]');
    await writer.evaluate(`(()=>{const form=document.querySelector('#shared-quick-inbox [data-shared-form=message]');
      form.elements.body.value='A reply with its original quotation.';form.requestSubmit();})()`);
    await until(async()=> (await call(owner,'chat-thread/direct/'+fixture.prefix+'-1')).messages.length===2,'threaded reply delivery');
    await writer.reload();
    await until(()=>writer.evaluate('document.querySelector("#header-inbox").getAttribute("aria-label")==="Inbox"'),'persisted read marker');
    await owner.open('#shared/inbox/compose/new');
    await owner.form('message',{to:fixture.prefix+'-1, '+fixture.prefix+'-2',body:'A private conversation with three writers.'});
    await owner.text('A private conversation with three writers.');
    const room=(await call(reporter,'chat-inbox')).threads.find(item=>item.kind==='room');
    assert.ok(room);
    assert.equal(await status(moderator,'chat-thread/room/'+room.key),404);
    assert.equal(room.unread,1);
    for(const kind of ['Group','Guild']){
     const space=(await call(owner,'community',{kind,title:kind+' chat '+fixture.prefix,policy:'Invite only'})).id;
     fixture.spaces.push(space);
     await call(owner,'community/'+space+'/invite',{handle:fixture.prefix+'-1',role:'member'});
     const invite=(await call(writer,'community')).invitations.find(item=>item.space===space);
     await call(writer,'community/'+space+'/offer',{id:invite.id,decision:'accept'});
     await call(owner,'chat-send',{kind:'community',key:space,body:kind+' private chat message.',request:randomUUID()});
     const chat=(await call(writer,'chat-inbox')).threads.find(item=>item.key===space);
     assert.equal(chat.unread,1);
     assert.equal(await status(reporter,'chat-thread/community/'+space),404);
     await writer.open('#shared/inbox/community/'+space);
     await writer.text(kind+' private chat message.');
     await until(async()=> (await call(writer,'chat-inbox')).threads.find(item=>item.key===space)?.unread===0,'community chat read marker');
    }
    await fs.writeFile(path.join(__dirname,'.netyarn-data','hosted-community-fixture.json'),JSON.stringify(fixture));
    await call(writer,'bridge-preferences',{open:true,suggestions:true});
    await call(owner,'connections',{action:'request',handle:fixture.prefix+'-1'});
    await writer.click('#shared-bell');
    await writer.click('#shared-bell-panel [href^="#shared/connections/"]');
    await writer.waitFor('[data-shared-form=connection] [name=action][value=accept]');
    const connection=(await call(writer,'connections')).connections.find(item=>item.direction==='incoming');
    assert.ok(await writer.evaluate(`document.activeElement.id===${JSON.stringify('connection-'+connection.id)}`));
    await call(writer,'connections',{action:'accept',id:connection.id});
    const group=fixture.spaces[0];
    const project=(await call(owner,'projects',{start:'seed',kind:'Branching story',title:'Private Inbox QA '+fixture.prefix,audience:'Group',spaceId:group,seedTitle:'Opening',seed:'First paragraph.'})).id;
    fixture.projects.push(project);
    await fs.writeFile(path.join(__dirname,'.netyarn-data','hosted-community-fixture.json'),JSON.stringify(fixture));
    const page=(await call(writer,'project/'+project)).project.pages[0].id;
    const critique=await call(writer,'project/'+project+'/critique',{page,body:'The opening has a clean point of view.'});
    await owner.click('#shared-bell');
    await owner.click('#shared-bell-panel [href*="critique~'+critique.id+'"]');
    await owner.text('The opening has a clean point of view.');
    await until(()=>owner.evaluate(`document.activeElement.id===${JSON.stringify('shared-critique-'+critique.id)}`),'exact critique alert');
    await owner.reload();await owner.text('The opening has a clean point of view.');
    assert.equal((await call(owner,'activity-notices')).items.find(item=>item.href.endsWith(critique.id)).seen,1);
    await call(owner,'project/'+project+'/critique',{page,parent:critique.id,body:'Thanks for the close read.'});
    await writer.click('#shared-bell');
    await writer.click('#shared-bell-panel [href*="critique~"]');
    await writer.text('Thanks for the close read.');
    await writer.open('#shared/profile');
    await writer.form('email-preferences',{feedback:true,replies:true,paused:true});
    await until(async()=> (await call(writer,'email-preferences')).events.paused,'hosted email preferences persisted');
    await writer.reload();
    await writer.waitFor('form[data-shared-form=email-preferences] input[name=paused]:checked');
    await call(owner,'community/'+group+'/member',{handle:fixture.prefix+'-1',role:'none'});
    assert.equal(await status(writer,'chat-thread/community/'+group),404);
    assert.equal(await status(writer,'project/'+project),404);
    assert.ok(!(await call(writer,'activity-notices')).items.some(item=>item.href.includes(project)));
    console.log('Live staging verified direct and multi-person delivery, group and guild chats, unread counts after reload, mutual Connect, exact critique and reply links, email preferences, and revoked access.');
    return;
   }
   await owner.click('#main-navigation a[href="#shared/community"]');
   await owner.click('a[href="#shared/community/new"]');
   await owner.form('community-create',{kind:'Group',title:'Private workshop '+fixture.prefix,description:'Staging QA',policy:'Invite only'});
   await owner.text('Manage members');
   const space=await owner.evaluate('location.hash.split("/").at(-1)'),route='community/'+space;
   fixture.spaces.push(space);
   await fs.writeFile(path.join(__dirname,'.netyarn-data','hosted-community-fixture.json'),JSON.stringify(fixture));
   await writer.open('#shared/'+route);
   await writer.text('Community unavailable');
   for(let i=1;i<=3;i++){
    await owner.form('community-invite',{handle:fixture.prefix+'-'+i,role:i===3?'moderator':'member'});
    await until(async()=> (await call(accounts[i],'community')).invitations.some(item=>item.space===space),'invitation delivery');
    await accounts[i].open('#shared/community');
    await accounts[i].form('community-offer',{},'button[value=accept]');
    await accounts[i].text('Discussions');
   }
   await writer.form('community-post',{title:'Scene critique',body:'Does the ending make sense?'});
   await reporter.reload();
   await reporter.text('Scene critique');
   const top=(await call(reporter,route)).posts[0].id;
   await reporter.form('community-post',{body:'The final line lands well.'},'button[type=submit]',1);
   await writer.reload();await writer.text('The final line lands well.');
   await writer.click('#shared-bell');
   await writer.click('[data-community-notice]');
   await until(()=>writer.evaluate('document.activeElement?.id.startsWith("community-post-")'),'reply notification focus');
   const reply=(await call(writer,route)).posts.find(post=>post.parent===top);
   await call(writer,route+'/post',{parent:reply.id,body:'Thanks, I revised the opening too.'});
   await reporter.form('community-report',{reason:'Review the content of the opening post.'});
   await moderator.reload();await moderator.text('Awaiting review');
   await moderator.form('community-moderate',{decision:'hide',reason:'Clarify source acknowledgments.'});
   await writer.reload();await writer.text('Clarify source acknowledgments.');
   await writer.form('community-appeal',{reason:'The draft now credits the source.'});
   await owner.reload();await owner.text('The draft now credits the source.');
   await owner.form('community-verdict',{decision:'granted',reason:'Acknowledgments are now clear.'});
   await reporter.reload();await reporter.text('Acknowledgments are now clear.');
   assert.ok((await call(reporter,route)).posts.some(post=>post.id===top));
   await owner.open('#shared/new');
   await owner.form('project',{start:'seed',title:'Private branch '+fixture.prefix,kind:'Branching story',audience:'Group',spaceId:space,seedTitle:'A private opening',seed:'A note for members only.'});
   await owner.waitFor('[data-shared-map]');
   const project=await owner.evaluate('location.hash.split("/")[2]');
   fixture.projects.push(project);
   await fs.writeFile(path.join(__dirname,'.netyarn-data','hosted-community-fixture.json'),JSON.stringify(fixture));
   const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ioAAAAASUVORK5CYII=';
   const cover='discovery/media/project/'+project+'/cover';
   await call(owner,cover,{image,alt:'A private workshop cover'});
   assert.equal(await status(writer,cover),200);
   await owner.open('#shared/'+route);
   await owner.waitFor('form[data-shared-form="community-member"]');
   const memberIndex=await owner.evaluate(`[...document.querySelectorAll('form[data-shared-form="community-member"]')]
    .findIndex(form=>form.elements.handle.value===${JSON.stringify(fixture.prefix+'-1')})`);
   assert.ok(memberIndex>=0);
   await owner.form('community-member',{role:'moderator'},'button[type=submit]',memberIndex);
   await until(async()=> (await call(writer,route)).permissions.staff,'role change');
   await owner.form('community-member',{role:'none'},'button[type=submit]',memberIndex);
   await until(async()=>await status(writer,'project/'+project)===404,'revoked project direct link');
   assert.equal(await status(writer,cover),404);
   assert.equal(await status(writer,route),404);
   assert.ok(!(await call(writer,'discovery/library')).projects.some(item=>item.id===project));
   assert.equal((await call(writer,'discovery/catalog?q='+fixture.prefix)).total,0);
   assert.ok(!(await call(writer,'community-notifications')).items.some(item=>item.space===space));
   await owner.form('community-invite',{handle:fixture.prefix+'-1',role:'member'});
   await until(async()=> (await call(writer,'community')).invitations.some(item=>item.space===space),'reinvitation delivery');
   await writer.open('#shared/community');
   await writer.form('community-offer',{},'button[value=accept]');
   await writer.text('Discussions');
   assert.equal(await status(writer,cover),200);
   const shared=(await call(writer,'project/'+project)).project;
   const continuation=await call(writer,'project/'+project+'/draft',{parent:shared.pages[0].id,title:'A continuation',body:'The key opened the gate.'});
   assert.ok(continuation.id);
   await owner.open('#shared/community/new');
   await owner.form('community-create',{kind:'Guild',title:'Continuity guild '+fixture.prefix,policy:'Request to join'});
   await owner.text('Manage members');
   const guild=await owner.evaluate('location.hash.split("/").at(-1)');
   fixture.spaces.push(guild);
   await fs.writeFile(path.join(__dirname,'.netyarn-data','hosted-community-fixture.json'),JSON.stringify(fixture));
   await moderator.open('#shared/community/'+guild);
   await moderator.form('community-join',{});
   await moderator.text('Your request is pending.');
   await owner.reload();
   await owner.form('community-offer',{},'button[value=accept]');
   await until(async()=> (await call(moderator,'community/'+guild)).permissions.member,'guild request approval');
   await moderator.reload();await moderator.text('Discussions');
   await writer.click('#main-navigation a[href="#shared/community/forum"]');
   const forumTitle='Forum continuity test '+fixture.prefix;
   await writer.form('community-post',{title:forumTitle,body:'A second pair of eyes on chronology.'});
   await writer.text(forumTitle);
   await moderator.open('#shared/community/forum');
   await moderator.text(forumTitle);
   const forumPost=(await call(moderator,'community/forum')).posts.find(post=>post.title===forumTitle);
   await call(moderator,'community/forum/pin',{post:forumPost.id,pin:'Critique request'});
   await call(reporter,'community/forum/vote',{post:forumPost.id,vote:1,active:1});
   await moderator.reload();
   await until(()=>moderator.evaluate(`document.querySelector("#community-post-${forumPost.id}")?.innerText.includes("Critique request")`),'forum pin');
   await writer.open('#shared/profile');
   await writer.click('[data-shared-auth=factor-start]');
   await writer.form('auth-factor-start',{password});
   await writer.waitFor('.auth-qr svg');
   const key=await writer.evaluate('document.querySelector(".auth-key").textContent');
   const bits=[...key].map(char=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(char).toString(2).padStart(5,'0')).join('');
   const hex=Buffer.from(bits.match(/.{8}/g).map(byte=>parseInt(byte,2))).toString('hex');
   await writer.form('auth-factor-confirm',{code:totp(hex,Math.floor(Date.now()/30000))});
   await writer.waitFor('.auth-recovery-codes code');
   const code=await writer.evaluate('document.querySelector(".auth-recovery-codes code").textContent');
   const recovery=await client();
   await recovery.open('#shared');
   await recovery.form('login',{handle:fixture.prefix+'-1',password});
   await recovery.form('auth-login-code',{code});
   await recovery.text('New project');
   const replay=await client();
   await replay.open('#shared');
   await replay.form('login',{handle:fixture.prefix+'-1',password});
   await replay.form('auth-login-code',{code});
   await until(()=>replay.evaluate('document.querySelector("#account-auth [role=alert]")?.textContent.includes("already been used")'),'one-time recovery rejection');
   console.log('Live staging verified group invites, threaded replies, moderation and appeal, role changes, revocation and rejoin, and authenticator recovery with independent accounts.');
   return;
  }
  if(productionDiscovery){
   const guest=await client();
   await guest.open('#shared/home');
   await guest.waitFor('.home-project-art img');
   await guest.click('#main-navigation a[href="#shared/explore"]');
   await guest.form('discovery-search',{query:'no-match-'+randomUUID()});
   await guest.text('No projects match this view.');
   await guest.click('[data-action=shared-discovery-mode][data-id=writers]');
   await guest.text('No writers match this view.');
   await guest.click('#main-navigation a[href="#shared/workshop"]');
   await guest.text('Your project library');
   await guest.viewport(375,740);
   await guest.click('#site-footer a[href="#info/privacy"]');
   await guest.text('Privacy notice');
   assert.ok(await guest.evaluate('document.documentElement.scrollWidth <= innerWidth'));
   console.log('Production guest navigation, Home artwork, Explore search modes, Workshop sign-in gate, and mobile Privacy notice verified.');
   return;
  }
  if(hostedSignupLayout){
   const guest=await client();
   await guest.open('#shared');
   await guest.click('#account-auth [data-shared-auth=register]');
   await guest.waitFor('.auth-policy-check');
   for(const width of [1000,375]){
    await guest.viewport(width,820);
    const geometry=await guest.evaluate(`(()=>{
     const label=document.querySelector('.auth-policy-check'),input=label.querySelector('input'),text=label.querySelector('span');
     const box=input.getBoundingClientRect(),line=text.getBoundingClientRect();
     return {height:box.height,offset:Math.abs(box.top+box.height/2-(line.top+parseFloat(getComputedStyle(text).lineHeight)/2))};
    })()`);
    assert.ok(geometry.height<22&&geometry.offset<=2,JSON.stringify({width,...geometry}));
   }
   console.log('Signup checkbox aligns with the first line of the consent text on desktop and mobile.');
   return;
  }
  if(hostedAdmin){
   const admin=await client(),member=await client();
   await admin.open('#shared');
   await admin.click('#account-auth [data-shared-auth=register]');
   await admin.waitFor('[data-password-confirmation]');
   assert.deepEqual(await admin.evaluate(`(()=>{
    const form=document.querySelector('#account-auth form'),password=form.elements.password,repeat=form.querySelector('[data-password-confirmation]');
    password.value='short';repeat.value='mismatch';repeat.dispatchEvent(new Event('input',{bubbles:true}));
    const failed=[password.checkValidity(),repeat.checkValidity(),form.querySelector('#auth-password-match').textContent];
    password.value='A long test password';repeat.value=password.value;repeat.dispatchEvent(new Event('input',{bubbles:true}));
    return [failed,password.checkValidity(),repeat.checkValidity(),form.querySelector('#auth-password-match').textContent,new FormData(form).has('passwordConfirmation')];
   })()`),[[false,false,'Passwords do not match.'],true,true,'Passwords match.',false]);
   await admin.click('#account-auth [data-shared-auth=login]');
   await admin.form('login',{handle:process.env.NETYARN_QA_ADMIN_HANDLE,password:process.env.NETYARN_QA_ADMIN_PASSWORD});
   await admin.click('#main-navigation a[href="#shared/admin"]');
   await admin.waitFor('a[href="#shared/admin/support/'+process.env.NETYARN_QA_CASE+'"]');
   await admin.click('a[href="#shared/admin/support/'+process.env.NETYARN_QA_CASE+'"]');
   await admin.text('Disposable admin queue browser fixture');
   await admin.form('site-admin-decision',{decision:'resolve',reason:'Browser verification complete.'});
   await admin.text('Browser verification complete.');
   await member.open('#shared');
   await member.form('login',{handle:process.env.NETYARN_QA_MEMBER_HANDLE,password:process.env.NETYARN_QA_ADMIN_PASSWORD});
   await member.text('New project');
   assert.equal(await member.evaluate(`Boolean(document.querySelector('#main-navigation a[href="#shared/admin"]'))`),false);
   await member.open('#shared/admin/support/'+process.env.NETYARN_QA_CASE);
   await member.text('Admin access is required.');
   console.log('Staging verified password checks, private admin navigation, support resolution and history, and direct-link denial for a regular member.');
   return;
  }
  if(hostedFooter){
   const guest=await client();
   await guest.viewport(1440,1000);
   await guest.open('#shared/explore');
   await guest.text('The Lighthouse Letters');
   await guest.waitFor('#site-footer nav');
   const desktop=await guest.evaluate(`(()=>{
    const footer=document.querySelector('#site-footer'),bounds=footer.getBoundingClientRect();
    return {height:bounds.height,offset:Math.abs(innerHeight-bounds.bottom),
     missing:[...footer.querySelectorAll('nav a')].filter(link=>!link.querySelector('svg.ui-icon')).map(link=>link.textContent)};
   })()`);
   assert.ok(desktop.height<240,JSON.stringify(desktop));
   assert.ok(desktop.offset<=1,JSON.stringify(desktop));
   assert.deepEqual(desktop.missing,[]);
   await guest.viewport(375,740);
   await guest.click('#site-footer a[href="#info/privacy"]');
   await guest.waitFor('#view .site-info-document h1');
   assert.equal(await guest.evaluate('document.querySelector("#view h1").textContent'),'Privacy notice');
   assert.equal(await guest.evaluate('document.documentElement.scrollWidth <= innerWidth'),true);
   assert.ok(await guest.evaluate(`(()=>{
    const footer=document.querySelector('#site-footer').getBoundingClientRect();
    const article=document.querySelector('.site-info-document').getBoundingClientRect();
    return article.bottom<=footer.top&&footer.bottom>innerHeight;
   })()`),'The mobile footer follows the full policy article.');
   await guest.click('#view a[href="#info/help/privacy"]');
   await guest.waitFor('#site-support-form');
   assert.equal(await guest.evaluate('document.querySelector("#site-support-form select").value'),'privacy');
   const status=await guest.evaluate(`(()=>{
    const form=document.querySelector('#site-support-form');
    form.elements.email.value='footer-qa@example.invalid';
    form.elements.message.value='Disposable footer browser verification request.';
    form.requestSubmit();
    return document.querySelector('#account-auth').open;
   })()`);
   assert.equal(status,false);
   const reference=await until(()=>guest.evaluate('document.querySelector("[data-support-result]").textContent.match(/[a-f0-9-]{36}/)?.[0]'),'private support receipt');
   await guest.click('#site-footer a[href="#info/status"]');
   await guest.text('Website and account database responding.');
   console.log('Desktop footer is '+Math.round(desktop.height)+'px tall, bottom-aligned, and has an icon for every link. Mobile policy, support, and live status verified. Test reference '+reference);
   return;
  }
  if(hostedStudio){
   const owner=await client(),second=await client(),outsider=await client();
   const stagingCode=(await fs.readFile(path.join(__dirname,'.netyarn-data','staging-signup-code.txt'),'utf8')).trim();
   const fixture={owner:'studio-smoke-'+randomUUID().slice(0,8),outsider:'studio-smoke-'+randomUUID().slice(0,8)};
   await fs.writeFile(path.join(__dirname,'.netyarn-data','hosted-studio-fixture.json'),JSON.stringify(fixture));
   const password=randomUUID();
   async function registerFixture(browser,handle){
    await browser.open('#shared');
    await browser.click('#account-auth[open] [data-shared-auth=register]');
    await browser.form('register',{handle,name:'Hosted Studio QA',realName:'Disposable staging fixture',password,stagingCode,termsVersion:true});
    await browser.text('New project');
   }
   await registerFixture(owner,fixture.owner);
   await registerFixture(outsider,fixture.outsider);
   await owner.open('#shared/new');
   await owner.form('project',{start:'blank',title:'Hosted Studio QA project',audience:'Invite only'});
   await owner.waitFor('#writing-studio[open]');
   const edit=async(browser,title,body)=>browser.evaluate(`(()=>{
    const title=document.querySelector('#studio-title'),body=document.querySelector('#studio-body');
    title.value=${JSON.stringify(title)};body.value=${JSON.stringify(body)};
    title.dispatchEvent(new Event('input',{bubbles:true}));body.dispatchEvent(new Event('input',{bubbles:true}));
   })()`);
   const saved=browser=>until(()=>browser.evaluate('document.querySelector("#studio-save-state").textContent==="Saved to your account"'),'hosted autosave');
   await edit(owner,'Opening','A **lantern** shines on the pier.');
   await saved(owner);
   const isolatedRoute=await owner.evaluate('location.hash');
   const mapRoute=isolatedRoute.split('/').slice(0,3).join('/')+'/story';
   await owner.click('[data-action=studio-tab][data-id=versions]');
   await owner.click('[data-action=shared-studio-snapshot]');
   await owner.evaluate('document.querySelector("#dialog input[name=label]").value="Hosted checkpoint"');
   await owner.click('#dialog #submit');
   await owner.waitFor('[data-action=shared-studio-restore]');
   await second.open('#shared');
   await second.form('login',{handle:fixture.owner,password});
   await second.text('New project');
   await second.open(isolatedRoute);
   await second.waitFor('#writing-studio[open]');
   assert.equal(await second.evaluate('document.querySelector("#studio-body").value'),'A **lantern** shines on the pier.');
   await outsider.open(isolatedRoute);
   await outsider.text('Project unavailable');
   assert.equal(await outsider.evaluate('document.querySelector("#writing-studio").open'),false);
   await edit(owner,'Opening','A different first page.');
   await saved(owner);
   await owner.click('[data-action=shared-studio-restore]');
   await owner.click('#dialog #submit');
   await until(()=>owner.evaluate('document.querySelector("#studio-body").value==="A **lantern** shines on the pier."'),'hosted checkpoint restore');
   await owner.click('[data-action=studio-submit]');
   await owner.click('#dialog #submit');
   await owner.waitFor('[data-shared-map]');
   await owner.viewport(450,680);
   await owner.click('[data-action=shared-map-fullscreen]');
   await owner.evaluate(`(()=>{
    applyMapZoom(2);
    const viewport=document.querySelector('[data-shared-map]');viewport.scrollLeft=22;viewport.scrollTop=65;
   })()`);
   await owner.click('[data-action=shared-map-panel][data-id=continue]');
   const position=()=>owner.evaluate(`(()=>{
    const viewport=document.querySelector('[data-shared-map]');return {
    page:viewport.dataset.selected,x:viewport.scrollLeft,y:viewport.scrollTop,
    zoom:document.querySelector('#map-stage').dataset.zoom,full:document.body.classList.contains('map-fullscreen')};
   })()`);
   const before=await position();
   await owner.click('#page-detail a[href*="/draft/"]');
   await owner.waitFor('#writing-studio[open]');
   await edit(owner,'The second page','Mara has owned a silver compass since childhood. The **light** leads them inland.');
   await saved(owner);
   await owner.click('[data-action=studio-close]');
   await owner.waitFor('[data-shared-map]');
   assert.equal(await owner.evaluate('location.hash'),mapRoute);
   assert.deepEqual(await position(),before);
   await owner.click('#page-detail a[href*="/draft/"]');
   await owner.waitFor('#writing-studio[open]');
   await owner.click('[data-action=studio-submit]');
   await owner.click('#dialog #submit');
   await owner.waitFor('[data-shared-map]');
   await owner.click('[data-action=shared-map-panel][data-id=review]');
   await owner.form('review',{decision:'published',note:''});
   await until(()=>owner.evaluate('document.querySelectorAll(".visual-node").length===2'),'hosted branch published');
   if(hostedDiscovery){
    const guest=await client();
    const route=mapRoute.split('/').slice(0,3).join('/');
    const id=route.split('/').at(-1);
    const child=await owner.evaluate('[...document.querySelectorAll(".map-page")].find(page=>page.textContent==="The second page").dataset.id');
    await owner.click('[data-action=shared-map-select][data-id="'+child+'"]');
    await owner.evaluate(`(()=>{applyMapZoom(2);const map=document.querySelector('[data-shared-map]');map.scrollLeft=22;map.scrollTop=65;})()`);
    const savedMap=await position();
    await owner.open('#shared/workshop');
    await owner.text('Resume story map');
    await owner.reload();
    await owner.click('a[href="'+mapRoute+'"]');
    await owner.waitFor('[data-shared-map]');
    assert.deepEqual(await position(),savedMap);
    await second.viewport(450,680);
    await second.open('#shared/workshop');
    await second.waitFor('[data-discovery-resume]');
    assert.equal(await second.evaluate('JSON.parse(document.querySelector("[data-discovery-resume]").dataset.discoveryResume).position.selected'),savedMap.page);
    await second.click('[data-discovery-resume]');
    await second.waitFor('[data-shared-map]');
    assert.deepEqual(await second.evaluate(`(()=>{const map=document.querySelector('[data-shared-map]');
     return {page:map.dataset.selected,x:map.scrollLeft,y:map.scrollTop,zoom:document.querySelector('#map-stage').dataset.zoom,
      full:document.body.classList.contains('map-fullscreen')};})()`),savedMap);
    await owner.open(route+'/discovery');
    await owner.form('discovery-project',{genre:'Mystery',tags:'Lighthouse '+fixture.owner,feedback:true});
    await guest.open('#shared/explore');
    await guest.form('discovery-search',{query:fixture.owner});
    await guest.text('No projects match this view.');
    await owner.evaluate(`sharedRequest('project/'+${JSON.stringify(id)}+'/settings',{audience:'Public'})`);
    try{
     await guest.form('discovery-search',{query:fixture.owner});
     await guest.text('Hosted Studio QA project');
     await guest.viewport(375,740);
     assert.ok(await guest.evaluate('document.documentElement.scrollWidth <= innerWidth'));
     await owner.open('#shared/me');
     await owner.form('discovery-profile',{bio:'Writing about harbor mysteries.',genre:'Mystery',role:'Writer'});
     await owner.text('Writing about harbor mysteries.');
     await outsider.open('#shared/author/'+fixture.owner);
     await outsider.text('Writing about harbor mysteries.');
     await outsider.click('[data-action=shared-discovery-toggle][data-id^="follow-author:"]');
     await outsider.waitFor('[data-action=shared-discovery-toggle][aria-pressed=true]');
     await outsider.reload();
     await outsider.waitFor('[data-action=shared-discovery-toggle][aria-pressed=true]');
     await outsider.open('#shared/explore');
     await outsider.form('discovery-search',{query:fixture.owner});
     await outsider.click('[data-action=shared-discovery-toggle][data-id^="follow-project:"]');
     await outsider.waitFor('[data-followed=true]');
    }finally{
     await owner.evaluate(`sharedRequest('project/'+${JSON.stringify(id)}+'/settings',{audience:'Invite only'})`);
    }
    console.log('Live staging browser verified exact Workshop Resume after reload, guest search and mobile layout, private discovery, public profiles, and persisted follows.');
   }
   console.log('Live staging browser verified same-project autosave, independent sign-in, private access, checkpoint restore, fullscreen map position, and branch publication.');
   if(hostedAi){
    const child=await owner.evaluate('[...document.querySelectorAll(".map-page")].find(page=>page.textContent==="The second page").dataset.id');
    await owner.click('[data-action=shared-map-select][data-id="'+child+'"]');
    await owner.click('[data-action=shared-map-panel][data-id=continue]');
    await owner.click('#page-detail a[href*="/draft/"]');
    await owner.waitFor('#writing-studio[open]');
    await edit(owner,'Into the harbor','Mara opened her silver compass.');
    await owner.click('[data-action=studio-tab][data-id=assistant]');
    await owner.evaluate(`(()=>{
     const select=document.querySelector('#netyarn-ai-tool');
     select.value='continue';select.dispatchEvent(new Event('change',{bubbles:true}));
     const brief=document.querySelector('#netyarn-ai-brief');
     brief.value='Write one new sentence mentioning the silver compass in the current draft and the lantern from the opening branch page. Mention both objects by name.';
     brief.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
    await owner.click('[data-action=studio-qwen]');
    const text=await until(()=>owner.evaluate(`(()=>{
     if(studioResult?.label?.includes('couldn’t complete'))throw Error(studioResult.text);
     return studioResult?.generated&&studioResult.text;
    })()`),'live hosted Qwen suggestion',900);
    assert.match(text,/compass/i);
    assert.match(text,/lantern/i);
    assert.deepEqual(await owner.evaluate('studioResult.sources.map(source=>source.title)'),['Opening','The second page']);
    assert.equal(await owner.evaluate('document.querySelector("#studio-body").value'),'Mara opened her silver compass.');
    await owner.click('[data-action=netyarn-ai-apply]');
    await until(()=>owner.evaluate('JSON.parse(studioSession.shared.saved).aiInserted'),'hosted AI insertion autosaved');
    console.log('Live staging Qwen used the current draft and published branch, returned an editable suggestion, and saved disclosure after insertion.');
   }
   if(hostedEditorial){
    const earlierPassage='Mara was born on Bell Island, and her birth record names Bell Island as her birthplace.';
    const laterPassage='Jon lost his left hand at sea and wears a wooden prosthesis on his left wrist.';
    const draftBody='Mara was born in the city of Flint. Jon has both of his natural hands and has never lost either one.';
    const projectRoute=isolatedRoute.split('/').slice(0,3).join('/');
    const longDraft=await owner.evaluate(`(async()=>{
     const base='/api/shared/project/'+${JSON.stringify(projectRoute.split('/').at(-1))};
     async function post(action,input){
      const response=await fetch(base+'/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
      const data=await response.json();
      if(!response.ok)throw Error(action+': '+data.error);
      return data;
     }
     async function publish(parent,title,body){
      const draft=await post('draft',{parent,title,body});
      const {page}=await post('submit',{id:draft.id,version:draft.version});
      await post('review',{page,version:1,decision:'published'});
      return page;
     }
     const {project}=await fetch(base).then(response=>response.json());
     const start=project.pages.find(page=>page.title==='The second page');
     await publish(start.id,'Alternate branch','Mara was born in Larkspur. Her passport names Larkspur as her birthplace.');
     let parent=start.id;
     let bytes=0;
     for(let i=1;i<=16;i++){
      const scene=Array.from({length:152},(_,index)=>'A visitor noted the tide at marker '+(i*1000+index)+' and drew a line in the harbor log.');
      if(i===2)scene.splice(76,0,'The registrar opened the ledger. '+${JSON.stringify(earlierPassage)}+' She closed the ledger and set it aside.');
      if(i===16)scene.splice(76,0,'The doctor folded the record. '+${JSON.stringify(laterPassage)}+' She returned it to the cabinet.');
      bytes+=new TextEncoder().encode(scene.join('\\n')).length;
      parent=await publish(parent,'Harbor page '+i,scene.join('\\n'));
     }
     return {draft:await post('draft',{parent,title:'Across the pier',body:${JSON.stringify(draftBody)}}),bytes};
    })()`);
    assert.ok(longDraft.bytes>180000,longDraft.bytes);
    await owner.open(projectRoute+'/edit-draft/'+longDraft.draft.id);
    await owner.waitFor('#writing-studio[open]');
    async function check(area,mode){
     await owner.click(area+' [data-action=editorial-run][data-id='+mode+']');
     return until(()=>owner.evaluate(`(()=>{
      const {request,reports}=studioSession.editorial,report=reports[${JSON.stringify(mode)}];
      if(!request&&report.message)throw Error(report.message);
      return !request&&report.generated&&report.findings;
     })()`),'hosted '+mode,3200);
    }
    await owner.click('[data-action=studio-tab][data-id=checks]');
    assert.deepEqual(await owner.evaluate('Object.keys(studioSession.editorial.reports)'),[]);
    await owner.click('#writing-studio [data-action=editorial-run][data-id=continuity]');
    const progress=await until(()=>owner.evaluate(`(()=>{
     const report=studioSession.editorial.reports.continuity;
     if(!studioSession.editorial.request&&report.message)throw Error(report.message);
     const bar=document.querySelector('#writing-studio [data-editorial-progress] progress');
     return bar?.value===1&&{value:bar.value,total:bar.max};
    })()`),'first batch progress',1600);
    assert.ok(progress.total>=3);
    await owner.click('#writing-studio [data-action=editorial-cancel]');
    await until(()=>owner.evaluate('!studioSession.editorial.request'),'continuity cancellation');
    assert.match(await owner.evaluate('studioSession.editorial.reports.continuity.message'),/Check canceled\. 1 of \d+ batches checked/);
    assert.ok(await owner.evaluate('studioSession.editorial.reports.continuity.findings.some(finding=>finding.evidence?.title==="Harbor page 2 · Revision 1")'));
    const checkpoint=await owner.evaluate(`(()=>{
     const report=studioSession.editorial.reports.continuity;
     return {id:report.checkpointId,completed:report.progress.completed,source:report.findings.find(finding=>finding.evidence?.title==='Harbor page 2 · Revision 1').evidence};
    })()`);
    assert.ok(checkpoint.id);
    const resumeButton='#writing-studio [data-action=editorial-run][data-id=continuity]';
    async function recover(){
     await owner.reload();
     await owner.waitFor('#writing-studio[open]');
     await owner.click('[data-action=studio-tab][data-id=checks]');
     await until(()=>owner.evaluate('document.querySelector('+JSON.stringify(resumeButton)+')?.textContent==="Resume continuity"'),'restored continuity checkpoint');
     const restored=await owner.evaluate(`(()=>{
      const report=studioSession.editorial.reports.continuity;
      return {id:report.checkpointId,completed:report.progress.completed,source:report.findings.find(finding=>finding.evidence?.title==='Harbor page 2 · Revision 1').evidence};
     })()`);
     assert.deepEqual(restored,checkpoint);
    }
    await recover();
    await owner.click(resumeButton);
    await until(()=>owner.evaluate(`(()=>{
     const {request,reports}=studioSession.editorial,report=reports.continuity;
     if(!request&&report.message)throw Error(report.message);
     return request&&report.checkpointId===${JSON.stringify(checkpoint.id)}&&report.progress.completed===1;
    })()`),'resume starts with previously completed batch');
    await recover();
    console.log('Live staging restored the same checkpoint and exact first passage after cancellation and a refresh while the resumed check was active.');
    await owner.click('[data-action=studio-submit]');
    await owner.waitFor('#dialog[open] [data-editorial-results]');
    assert.equal(await owner.evaluate('studioSession.editorial.request'),null);
    const continuity=await check('#dialog','continuity');
    assert.equal(await owner.evaluate('studioSession.editorial.reports.continuity.checkpointId'),checkpoint.id);
    assert.deepEqual(await owner.evaluate('studioSession.editorial.reports.continuity.progress'),{completed:progress.total,total:progress.total});
    const conflict=continuity.find(item=>/born in the city of Flint/.test(item.quote)&&
     /Bell Island/.test(item.evidence?.quote)&&item.evidence.title==='Harbor page 2 · Revision 1');
    assert.ok(conflict,JSON.stringify(continuity));
    assert.ok(earlierPassage.includes(conflict.evidence.quote));
    assert.deepEqual(conflict.evidence,checkpoint.source);
    assert.ok(continuity.some(item=>item.evidence?.title==='Harbor page 16 · Revision 1'&&
     /Jon/.test(item.quote)&&laterPassage.includes(item.evidence.quote)),JSON.stringify(continuity));
    assert.ok(continuity.every(item=>!item.evidence?.quote.includes('Larkspur')));
    assert.match(await owner.evaluate('document.querySelector("#dialog [data-editorial-results]").textContent'),/all 18 published pages/);
    const source='#dialog .studio-finding-source';
    const sourceSelector=await owner.evaluate(`[...document.querySelectorAll(${JSON.stringify(source)})].findIndex(node=>node.textContent.includes('Harbor page 2'))+1`);
    const exactSource='#dialog .studio-finding:nth-of-type('+sourceSelector+') .studio-finding-source';
    const beforeSource=await owner.evaluate('location.hash');
    await owner.click(exactSource+' summary');
    assert.equal(await owner.evaluate(`document.querySelector(${JSON.stringify(exactSource+'[open] mark')}).textContent`),conflict.evidence.quote);
    assert.equal(await owner.evaluate('location.hash'),beforeSource);
    assert.equal(await owner.evaluate('document.querySelector("#writing-studio").open'),true);
    assert.equal(await owner.evaluate('document.querySelector("#dialog").open'),true);
    assert.equal(await owner.evaluate('document.querySelector("#studio-body").value'),draftBody);
    console.log('Live staging resumed '+longDraft.bytes+' branch bytes across '+progress.total+
     ' batches and showed exact passages from the saved and resumed batches without leaving Studio.');
   }
   return;
  }
  const owner=await client(),writer=await client(),steward=await client();
  await owner.open('#home');
  await owner.click('#site-footer a[href="#info/ai"]');
  await owner.text('NetyarnAI & disclosure');
  await owner.open('#guilds');
  assert.equal(await owner.evaluate(`Boolean(document.querySelector('#main-navigation a[href="#guilds"] svg circle[cy="11"]'))`),true);
  assert.notEqual(await owner.evaluate('lucideShapes["shield-user"]'),await owner.evaluate('lucideShapes["shield-check"]'));
  await owner.click('[data-action=new-group]');
  await owner.waitFor('#dialog input[name=end]');
  assert.match(await owner.evaluate('document.querySelector("#community-end-help").textContent'),/stays open after this date/);
  await owner.evaluate(`(()=>{
   const form=document.querySelector('#dialog form');
   form.elements.name.value='Past reminder QA group';
   form.elements.end.value='2000-01-01';
   form.requestSubmit();
  })()`);
  await owner.text('Past reminder QA group');
  await owner.text('End-date reminder 2000-01-01');
  assert.equal(await owner.evaluate('!!document.querySelector("#view [data-action=community-post]")'),true);
  await owner.click('#view [data-action=space-archive]');
  await owner.click('#dialog #submit');
  await owner.text('Reopen group');
  assert.equal(await owner.evaluate('!!document.querySelector("#view [data-action=community-post]")'),false);
  console.log('A past group reminder leaves discussion open until its owner archives the group.');
  await owner.open('#inbox');
  await owner.waitFor('.messenger-layout .messenger-rail-heading h1');
  await owner.text('Ada Rowan');
  await owner.text('Wednesday Workshop');
  assert.equal(await owner.evaluate('location.hash'),'#inbox');
  assert.equal(await owner.evaluate('document.querySelector("#view").innerText.includes("Open Shared Inbox")'),false);
  await owner.click('[data-chat-filter=guild]');
  await owner.click('a[href="#inbox/community/workshop"]');
  await owner.text('Guild member chat');
  await owner.form('message',{body:'A guild reply from the preview Inbox.'});
  await owner.text('A guild reply from the preview Inbox.');
  await owner.reload();
  await owner.text('A guild reply from the preview Inbox.');
  await owner.open('#tree');
  await owner.click('#header-inbox');
  await owner.click('[data-peek-thread="community/workshop"]');
  await until(()=>owner.evaluate('document.querySelector("#shared-quick-inbox").innerText.includes("A guild reply from the preview Inbox.")'),'signed-out unified Inbox handoff');
  await owner.click('#shared-quick-inbox a[aria-label="Open full Inbox"]');
  await owner.text('A guild reply from the preview Inbox.');
  console.log('The signed-out #inbox route now uses the unified layout and local preview conversations.');
  const [,writerPassword]=await Promise.all([owner.register('qa-owner','QA Owner'),writer.register('qa-writer','QA Writer'),steward.register('qa-steward','QA Steward')]);
  await owner.open('#shared/new');
  await owner.form('project',{start:'seed',title:'Disposable critique workshop',audience:'Invite only',kind:'Branching story',seedTitle:'The opening page',seed:'A witness enters the room.'});
  await owner.text('The opening page');
  const projectHash=await owner.evaluate('location.hash.split("/").slice(0,3).join("/")');
  const mapRoute=projectHash+'/story';
  const route=section=>projectHash+'/'+(section==='story'?'list':section);
  const refresh=async (account,section,content)=>{await account.open(route(section));await account.reload();await account.text(content);};

  await writer.open(route('story'));await writer.text('Project unavailable.');
  await owner.open(route('access'));
  await owner.form('invite',{handle:'qa-writer',role:'contributor'});await owner.text('@qa-writer · contributor · Pending');
  await writer.reload();await writer.text('Project unavailable.');
  await writer.open('#shared');await writer.text('QA Owner · @qa-owner invited you as contributor.');
  await writer.form('invitation',{},'button[value=accept]');await writer.text('The opening page');
  await writer.open(route('story'));
  await owner.form('invite',{handle:'qa-steward',role:'steward'});await owner.text('@qa-steward · steward · Pending');
  await steward.reload();await steward.text('QA Owner · @qa-owner invited you as steward.');
  await steward.form('invitation',{},'button[value=accept]');await steward.text('The opening page');
  console.log('Independent invitation delivery, pre-acceptance privacy, and acceptance verified.');

  await writer.form('critique',{body:'Could the witness arrive earlier?'});
  await writer.text('Could the witness arrive earlier?');
  await refresh(owner,'story','Could the witness arrive earlier?');
  await owner.form('critique',{body:'I will move the entrance one paragraph earlier.'},'button[type=submit]',0);
  await owner.text('I will move the entrance one paragraph earlier.');
  await refresh(writer,'story','I will move the entrance one paragraph earlier.');
  await writer.form('critique',{body:'That timing makes the clue clearer.'},'button[type=submit]',1);
  await writer.text('That timing makes the clue clearer.');
  await refresh(owner,'story','That timing makes the clue clearer.');
  assert.equal(await owner.evaluate('document.querySelectorAll(".shared-critique")[2].style.getPropertyValue("--critique-depth")'),'2');
  console.log('Critique, reply, and reply-to-reply delivered across accounts.');

  const opening=await writer.evaluate('document.querySelector("[data-shared-form=critique]").dataset.page');
  await writer.open(route('report')+'/'+opening);await writer.form('report',{reason:'Check the opening for a missing note'});
  await writer.text('Check the opening for a missing note');
  await refresh(steward,'moderation','Check the opening for a missing note');
  await steward.form('moderate',{action:'dismiss',reason:'The opening already includes sufficient context.'});
  await steward.text('The opening already includes sufficient context.');
  await refresh(writer,'moderation','The opening already includes sufficient context.');

  await writer.open(route('draft')+'/'+opening);
  await writer.waitFor('#writing-studio[open]');
  assert.match(await writer.evaluate('assistantContext()'),/The opening page/);
  assert.doesNotMatch(await writer.evaluate('assistantContext()'),/The Lighthouse Letters/);
  await writer.click('[data-action=studio-preview-switch][data-id=write]');
  await writer.evaluate(`(()=>{
   const body=document.querySelector('#studio-body'),title=document.querySelector('#studio-title');
   title.value='The witness returns';
   title.dispatchEvent(new Event('input',{bubbles:true}));
   body.value='The witness returns with a new clue.';
   body.setSelectionRange(4,11);
  })()`);
  await writer.click('[data-action=studio-format][data-id=bold]');
  await writer.evaluate(`(async()=>{
   const input=document.querySelector('#shared-studio-illustration');
   const canvas=document.createElement('canvas');
   canvas.width=20;canvas.height=20;
   canvas.getContext('2d').fillRect(0,0,20,20);
   const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
   const transfer=new DataTransfer();
   transfer.items.add(new File([png],'qa-illustration.png',{type:'image/png'}));
   input.files=transfer.files;
   input.dispatchEvent(new Event('change',{bubbles:true}));
  })()`);
  await writer.waitFor('#studio-inspector img.attachment');
  await writer.evaluate(`(()=>{
   const alt=document.querySelector('[name="shared-studio-alt"]');
   alt.value='A black square test illustration';alt.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  await writer.click('[data-action=studio-preview-switch][data-id=preview]');
  assert.equal(await writer.evaluate('document.querySelector("#studio-preview strong").textContent'),'witness');
  await until(()=>writer.evaluate('document.querySelector("#studio-save-state").textContent==="Saved to your account"'),'account autosave');
  const studioRoute=await writer.evaluate('location.hash');
  assert.match(studioRoute,/edit-draft\//);
  assert.equal(await writer.evaluate('Object.keys(state.studioDrafts).some(key=>key.startsWith(studioSession.projectKey))'),false);
  assert.equal(await writer.evaluate('Object.keys(JSON.parse(localStorage.getItem("net-yarn-v1")||"{}").studioDrafts||{}).some(key=>key.startsWith(studioSession.projectKey))'),false);
  await writer.click('[data-action=studio-tab][data-id=versions]');
  await writer.click('[data-action=shared-studio-snapshot]');
  await writer.evaluate('document.querySelector("#dialog input[name=label]").value="QA checkpoint"');
  await writer.click('#dialog #submit');
  await writer.waitFor('[data-action=shared-studio-restore]');

  const otherWriter=await client();
  await otherWriter.open('#shared');await otherWriter.form('login',{handle:'qa-writer',password:writerPassword});
  await otherWriter.text('New project');
  await otherWriter.open(studioRoute);await otherWriter.waitFor('#writing-studio[open]');
  assert.match(await otherWriter.evaluate('document.querySelector("#studio-body").value'),/\*\*witness\*\*/);
  const editBody=async(account,value)=>{
   await account.click('[data-action=studio-preview-switch][data-id=write]');
   await account.evaluate(`(()=>{
    const body=document.querySelector('#studio-body');
    body.value=${JSON.stringify(value)};
    body.dispatchEvent(new Event('input',{bubbles:true}));
   })()`);
  };
  await editBody(writer,'Server version after the checkpoint.');
  await until(()=>writer.evaluate('document.querySelector("#studio-save-state").textContent==="Saved to your account"'),'first tab autosave');
  await editBody(otherWriter,'Conflicting text from a second tab.');
  await otherWriter.waitFor('#shared-studio-conflict:not([hidden])');
  await otherWriter.click('#shared-studio-conflict');
  await otherWriter.click('[data-action=shared-studio-use-latest]');
  assert.equal(await otherWriter.evaluate('document.querySelector("#studio-body").value'),'Server version after the checkpoint.');
  await otherWriter.click('[data-action=studio-close]');
  await writer.click('[data-action=shared-studio-restore]');
  await writer.click('#dialog #submit');
  await until(()=>writer.evaluate('document.querySelector("#studio-save-state").textContent==="Checkpoint restored to your account"'),'restored checkpoint');
  assert.match(await writer.evaluate('document.querySelector("#studio-body").value'),/\*\*witness\*\*/);
  assert.equal(await writer.evaluate('studioSession.shared.checkpoints.length'),2);
  if(liveAi){
   await writer.click('[data-action=studio-tab][data-id=assistant]');
   await writer.evaluate(`(()=>{
    const tool=document.querySelector('#netyarn-ai-tool');
    tool.value='continuity';tool.dispatchEvent(new Event('change',{bubbles:true}));
    document.querySelector('#netyarn-ai-brief').value='What does the witness do in the published opening page? Cite the story context.';
   })()`);
   await writer.click('[data-action=studio-qwen]');
   const text=await until(()=>writer.evaluate('studioResult?.generated&&studioResult.text'),'local Qwen feedback for shared draft',800);
   assert.match(text,/witness/i);
   await until(()=>writer.evaluate('JSON.parse(studioSession.shared.saved).aiUsed===true'),'shared AI disclosure saved');
   console.log('Live Qwen ran in the shared Studio and persisted its disclosure.');
  }
  await writer.click('[data-action=studio-submit]');
  assert.equal(await writer.evaluate(`document.querySelector('dialog[open] .shared-identity-preview span')?.textContent`),'QA Writer · @qa-writer');
  await writer.click('#dialog #submit');
  await writer.text('The witness returns');
  console.log('Full Studio autosave, branch context, account-only drafts, conflict recovery, and shared checkpoints verified.');
  await owner.open(mapRoute);
  await owner.click('[data-action=shared-map-panel][data-id=review]');
  await owner.waitFor('[data-shared-map]');
  assert.equal(await owner.evaluate('document.querySelectorAll(".visual-node").length'),1);
  await owner.form('review',{decision:'published',note:''});
  await until(()=>owner.evaluate('document.querySelectorAll(".visual-node").length===2'),'published continuation on map');
  await writer.open(mapRoute);
  await writer.waitFor('[data-shared-map]');
  const child=await writer.evaluate('[...document.querySelectorAll(".map-page")].find(button=>button.textContent==="The witness returns").dataset.id');
  await writer.click('[data-action=shared-map-select][data-id="'+child+'"]');
  await writer.click('[data-action=shared-map-panel][data-id=review]');
  await writer.form('rate',{stars:'4'});
  await writer.text('4 out of 5');
  await writer.viewport(450,680);
  await writer.click('[data-action=shared-map-fullscreen]');
  assert.equal(await writer.evaluate(`!!document.querySelector('[data-shared-story-map] [popovertarget="shared-quick-inbox"]')`),false);
  await writer.evaluate(`(()=>{
   applyMapZoom(2);
   const viewport=document.querySelector('[data-shared-map]');
   viewport.scrollLeft=30;viewport.scrollTop=90;
  })()`);
  await writer.click('[data-action=shared-map-panel][data-id=continue]');
  const mapPosition=account=>account.evaluate(`(()=>{
   const viewport=document.querySelector('[data-shared-map]');
   return {selected:viewport.dataset.selected,x:viewport.scrollLeft,y:viewport.scrollTop,
    zoom:document.querySelector('#map-stage').dataset.zoom,fullscreen:document.body.classList.contains('map-fullscreen')};
  })()`);
  const beforeStudio=await mapPosition(writer);
  assert.equal(beforeStudio.selected,child);
  assert(beforeStudio.x>0&&beforeStudio.y>0&&beforeStudio.fullscreen);
  await writer.click('#page-detail a[href*="/draft/"]');
  await writer.waitFor('#writing-studio[open]');
  assert.match(await writer.evaluate('assistantContext()'),/The witness returns/);
  await editBody(writer,'This continuation remains a saved draft.');
  await until(()=>writer.evaluate('document.querySelector("#studio-save-state").textContent==="Saved to your account"'),'map-launched draft autosave');
  await writer.click('[data-action=studio-close]');
  await writer.waitFor('[data-shared-map]');
  assert.equal(await writer.evaluate('location.hash'),mapRoute);
  assert.deepEqual(await mapPosition(writer),beforeStudio);
  await writer.reload();
  await writer.waitFor('[data-shared-map]');
  assert.deepEqual(await mapPosition(writer),beforeStudio);
  console.log('Shared Map page selection, review approval, ratings, Studio draft, and exact zoom/pan restoration verified.');
  await refresh(owner,'story','The witness returns');
  await owner.waitFor('.shared-story-page a[href*="/report/"]');
  assert.equal(await owner.evaluate('document.querySelector(".shared-story-page .manuscript-rendered strong").textContent'),'witness');
  assert.equal(await owner.evaluate('document.querySelector(".shared-story-page img").alt'),'A black square test illustration');
  if(liveAi)await owner.text('AI disclosure · AI-assisted drafting');
  const reportLink=await owner.evaluate('[...document.querySelectorAll(".shared-story-page")].find(card=>card.innerText.includes("The witness returns")).querySelector("a[href*=report]").hash');
  await owner.open(reportLink);await owner.form('report',{reason:'The continuation needs a moderation review.'});
  await owner.text('Another moderator must resolve this report.');
  await refresh(steward,'moderation','The continuation needs a moderation review.');
  await steward.form('moderate',{action:'hide',reason:'Temporarily hidden pending clarification.'});
  await steward.text('Temporarily hidden pending clarification.');
  await refresh(writer,'moderation','Temporarily hidden pending clarification.');
  await writer.form('appeal',{reason:'The new clue comes from the seed. Please restore the continuation.'});
  await writer.text('Appeal pending');
  await refresh(steward,'moderation','Appeal pending');
  assert.equal(await steward.evaluate('!!document.querySelector("[data-shared-form=appeal-decision]")'),false);
  await refresh(owner,'moderation','Please restore the continuation.');
  await owner.form('appeal-decision',{decision:'granted',reason:'Clarification accepted. The continuation is restored.'});
  await owner.text('Appeal granted');
  await refresh(writer,'moderation','Clarification accepted. The continuation is restored.');
  await refresh(writer,'story','The witness returns');
  console.log('Reports from both roles, moderator separation, appeal handoff, and restoration verified.');

  await owner.open(route('editions'));await owner.text('Still needs approval');
  await owner.open(route('story'));await owner.form('edition-permission',{decision:'grant',credit:'pen'});
  await owner.text('Edition rights · Granted');
  await writer.open(route('editions'));await writer.text('Your edition credits');
  await writer.form('edition-permission',{decision:'grant',credit:'pen'});
  await writer.text('Edition rights · Granted');
  await owner.open(route('editions'));
  await owner.waitFor('form[data-shared-form=assemble-edition] select option:nth-child(2)');
  const lastPage=await owner.evaluate('document.querySelector("form[data-shared-form=assemble-edition] select").options[1].value');
  await owner.form('assemble-edition',{title:'Verified path edition',page:lastPage});
  await owner.waitFor('[data-shared-edition][data-format=pdf]');
  assert.equal(await owner.evaluate(`document.querySelector('.shared-identity-preview span')?.textContent`),'QA Owner, QA Writer');
  assert.equal(await owner.evaluate("document.body.innerText.includes('Private qa-writer')"),false);
  await owner.text('2 credited pages');
  await owner.evaluate("window.print=()=>{window.testPrintedCredits=document.querySelector('.edition-print-sheet header p:last-child').textContent;}");
  await owner.click('[data-shared-edition][data-format=pdf]');
  await until(()=>owner.evaluate('window.testPrintedCredits'), 'printed edition credits');
  assert.equal(await owner.evaluate('window.testPrintedCredits'),'Contributors: QA Owner, QA Writer');
  const firstEdition=await owner.evaluate("document.querySelector('[data-shared-edition]').dataset.sharedEdition");
  const seedPage=await owner.evaluate('document.querySelector("form[data-shared-form=assemble-edition] select[name=page]").options[0].value');
  await owner.form('assemble-edition',{title:'Verified path edition',page:seedPage,previous:firstEdition,changeNote:'Updated the edition notes.'});
  await owner.text('Updated the edition notes.');
  assert.equal(await owner.evaluate(`document.querySelectorAll('[aria-label="Version history"] [data-format=pdf]').length`),2);
  await owner.click('[data-edition-compare] summary');
  await owner.text('Page removed');
  await writer.form('edition-permission',{decision:'revoke'},'button[type=submit]',1);
  await writer.text('Edition rights · Approval required');
  await owner.reload();await owner.text('Export unavailable. Create a new version');
  await owner.click('[data-edition-compare] summary');
  await owner.text('Approval needed from QA Writer · @qa-writer');
  await owner.text('Approved by QA Owner · @qa-owner');
  await owner.text('Not yet notified');
  await owner.click('[data-edition-bulk]');
  await owner.text('1 request sent.');
  await owner.text('Reminder available');
  assert.equal(await owner.evaluate('document.querySelector("[data-edition-bulk]").disabled'),true);
  await writer.click('#shared-bell');
  await writer.waitFor('#shared-bell-panel [data-credit-notice]');
  const requested=await writer.evaluate("document.querySelector('[data-credit-notice]').hash");
  assert.match(requested,new RegExp('/credit/'+lastPage+'/[0-9]+$'));
  await writer.click('#shared-bell-panel [data-credit-notice]');
  await writer.text('Edition credit · Revision');
  await writer.waitFor('select[name=credit] option[data-byline="QA Writer"]');
  await owner.evaluate(`(()=>{const field=document.querySelector('form[data-shared-form=assemble-edition] [name=page]');field.value=${JSON.stringify(lastPage)};field.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  await owner.text('Save version and request approvals');
  await owner.form('assemble-edition',{title:'Waiting path edition',page:lastPage});
  await owner.text('Waiting for contributor approvals.');
  const waitingVersion=await owner.evaluate('location.hash');
  assert.match(waitingVersion,/\/editions\/[a-f0-9-]+$/);
  assert.equal(await owner.evaluate('!!document.querySelector("[data-format=pdf]")'),false);
  await writer.form('edition-permission',{decision:'grant',credit:'pen'});
  await writer.text('Approved credit for revision');
  await owner.click('#shared-bell');
  await owner.waitFor('#shared-bell-panel [data-ready-notice]');
  assert.equal(await owner.evaluate('document.querySelector("[data-ready-notice]").hash'),waitingVersion);
  await owner.click('#shared-bell-panel [data-ready-notice]');
  await owner.text('Ready to export');
  await owner.waitFor('[data-format=pdf]');
  await owner.evaluate("window.print=()=>{window.readyPrint=document.querySelector('.edition-print-sheet h1').textContent;}");
  await owner.click('[data-format=pdf]');
  await until(()=>owner.evaluate('window.readyPrint==="Waiting path edition"'),'ready version print');
  await owner.click('.edition-reader-preview summary');
  await owner.text('A witness enters the room.');
  await owner.form('publish-edition',{audience:'project'});
  await owner.waitFor('[data-edition-share]');
  const readerLink=await owner.evaluate('new URL(document.querySelector("[data-edition-share]").value).hash');
  assert.equal(readerLink,waitingVersion.replace(/^#shared\/project\/[^/]+\/editions\//,'#shared/edition/'));
  await writer.open(readerLink);
  await writer.text('Waiting path edition');
  await writer.text('A witness enters the room.');
  assert.equal(await writer.evaluate('!!document.querySelector("[data-shared-edition],[data-shared-form=publish-edition]")'),false);
  console.log('Shared edition assembly, revision-specific authorization, and revocation verified.');

  await owner.open('#shared/inbox');
  await owner.form('message',{to:'qa-writer',body:'Private workshop follow-up'});
  await owner.text('Private workshop follow-up');
  await writer.open('#shared/inbox');
  await writer.waitFor('a[aria-label="QA Owner @qa-owner · 1 unread"]');
  await writer.click('a[href="#shared/inbox/qa-owner"]');
  await writer.text('Private workshop follow-up');
  await writer.form('message',{body:'Thanks, I can see your private note.'});
  await writer.text('Thanks, I can see your private note.');
  await owner.reload();await owner.text('Thanks, I can see your private note.');
  await steward.open('#shared/inbox');await steward.text('New message');
  assert.equal(await steward.evaluate('!!document.querySelector("a[href=\\"#shared/inbox/qa-owner\\"],a[href=\\"#shared/inbox/qa-writer\\"]")'),false);
  await owner.open(route('story'));await owner.text('The opening page');
  await owner.click('[popovertarget=shared-quick-inbox]');
  await owner.click('[data-peek-thread="direct/qa-writer"]');
  await owner.form('message',{body:'Reply sent from the project Quick Inbox.'});
  await until(()=>owner.evaluate('document.querySelector("#shared-quick-inbox").textContent.includes("Reply sent from the project Quick Inbox.")'),'quick reply display');
  assert.equal(await owner.evaluate('location.hash'),route('story'));
  await writer.reload();await writer.text('Reply sent from the project Quick Inbox.');
  assert.deepEqual(errors,[]);
  console.log('Private Inbox delivery, unread state, anchored Quick Inbox reply, and third-account isolation verified.');
  await owner.viewport(530,760);
  await owner.open(mapRoute);await owner.waitFor('[data-shared-story-map]');
  await owner.evaluate(`(()=>{
   applyMapZoom(2,undefined,false);
   const viewport=document.querySelector('[data-shared-map]');
   viewport.scrollLeft=45;viewport.scrollTop=75;saveMapPosition(viewport);
  })()`);
  const beforeInbox=await mapPosition(owner);
  assert.ok(beforeInbox.x>0&&beforeInbox.y>0);
  await owner.click('#header-inbox');
  await owner.click('#shared-quick-inbox a[aria-label="Open full Inbox"]');
  await owner.text('Back to story map');
  await owner.click('a[href="'+mapRoute+'"]');await owner.waitFor('[data-shared-story-map]');
  assert.deepEqual(await mapPosition(owner),beforeInbox);
  await owner.viewport(1280,860);
  await owner.open('#shared/profile');await owner.waitFor('[data-shared-form=chat-avatar]');
  await owner.evaluate(`(async()=>{
   const canvas=document.createElement('canvas');canvas.width=24;canvas.height=24;
   const context=canvas.getContext('2d');context.fillStyle='#256353';context.fillRect(0,0,24,24);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
   const files=new DataTransfer();files.items.add(new File([blob],'avatar.png',{type:'image/png'}));
   document.querySelector('[name=photo]').files=files.files;
  })()`);
  await owner.form('chat-avatar',{});
  await owner.waitFor('img.messenger-avatar');
  await owner.open('#shared/inbox');
  await owner.form('message',{to:'qa-writer, @qa-steward',body:'Private workshop room'});
  await owner.text('Private workshop room');
  const roomHash=await owner.evaluate('location.hash');
  assert.match(roomHash,/inbox\/room\//);
  await writer.open(roomHash);await writer.text('Private workshop room');
  assert.equal(await writer.evaluate('getComputedStyle(document.querySelector(".messenger-rail")).display'), 'none');
  assert.ok(await writer.evaluate('!!document.querySelector(".messenger-mobile-back").getClientRects().length'));
  await writer.waitFor('.messenger-message img.messenger-avatar');
  await writer.click('[data-chat-reply]');
  if(!liveAi){
   await writer.evaluate(`(()=>{
    const box=document.querySelector('.messenger-composer textarea');box.value='ask if Tuesday works';
    box.dispatchEvent(new Event('input',{bubbles:true}));
   })()`);
   await writer.click('[data-chat-ai]');
   await writer.text('Would Tuesday work for you?');
   await owner.reload();
   assert.equal(await owner.evaluate('document.querySelector("#view").innerText.includes("Would Tuesday work for you?")'),false);
   await writer.click('[data-chat-use-ai]');
   await writer.form('message',{body:'Would Tuesday work for everyone?'});
   await writer.text('Would Tuesday work for everyone?');
   assert.equal(await writer.evaluate('document.querySelector(".messenger-message.mine blockquote").textContent.includes("Private workshop room")'),true);
  }

  await owner.open('#shared/community/new');
  await owner.form('community-create',{kind:'Group',title:'Account-backed reading circle',description:'A private place for reading notes.',tags:'Mystery',policy:'Invite only',end:'2000-01-01'});
  await owner.text('Account-backed reading circle');
  const group=await owner.evaluate('location.hash');
  await writer.open(group);await writer.text('Community unavailable.');
  await owner.form('community-invite',{handle:'qa-writer',role:'member'});
  await owner.text('Invitation pending');
  await writer.open('#shared/community');await writer.text('Invited as member.');
  await writer.form('community-offer',{},'button[value=accept]');
  await writer.text('A private place for reading notes.');
  await owner.form('community-rules',{rules:'Discuss the manuscript with kindness.'});
  await owner.text('Discuss the manuscript with kindness.');
  await writer.form('community-chat',{body:'I will bring notes to tomorrow’s reading.'});
  await writer.text('I will bring notes to tomorrow’s reading.');
  await owner.reload();await owner.text('I will bring notes to tomorrow’s reading.');
  await writer.form('community-post',{title:'Chapter swap',body:'Please review the opening hook.'});
  await writer.text('Please review the opening hook.');
  await owner.reload();await owner.text('Please review the opening hook.');
  await owner.form('community-post',{body:'The first line raises a clear question.'},'button[type=submit]',1);
  await owner.text('The first line raises a clear question.');
  await writer.reload();await writer.text('The first line raises a clear question.');
  await steward.open(group);await steward.text('Community unavailable.');
  await owner.open('#shared/new');
  await owner.form('project',{start:'seed',title:'Linked reading draft',audience:'Group',spaceId:group.split('/').at(-1),
   kind:'Branching story',seedTitle:'A private group seed',seed:'Members can read this manuscript.'});
  await owner.text('A private group seed');
  const linkedProject=await owner.evaluate('location.hash');
  await writer.reload();await writer.text('Linked reading draft');
  await writer.open(linkedProject);await writer.text('A private group seed');
  await steward.open(linkedProject);await steward.text('Project unavailable.');
  if(!liveAi){
   const outreach=linkedProject.replace(/\/story$/,'/outreach');
   await owner.open(outreach);
   await owner.waitFor('[data-draft-outreach]');
   await owner.evaluate(`(()=>{
    const form=document.querySelector('[data-shared-form=outreach]');
    form.elements.space.value=${JSON.stringify(group.split('/').at(-1))};
    form.elements.brief.value='Feedback on the opening.';
   })()`);
   await owner.click('[data-draft-outreach]');
   await owner.text('Draft ready.');
   await writer.open(group);await writer.text('Member chat');
   assert.equal(await writer.evaluate('document.querySelector("#view").innerText.includes("Would anyone read the opening")'),false);
   await owner.form('outreach',{message:'Could you look at the opening before Friday?'});
   await owner.text('Could you look at the opening before Friday?');
   await writer.reload();await writer.text('Could you look at the opening before Friday?');
   assert.equal(await writer.evaluate('!!document.querySelector(".chat-bubble a[href=\\"'+linkedProject+'\\"]")'),true);
  }
  await writer.open(group);
  await writer.click('a[href*="/inbox/community/"]');
  await writer.text('Group member chat');
  await writer.form('message',{body:'Posted from the unified Inbox.'});
  await writer.text('Posted from the unified Inbox.');
  await owner.open(mapRoute);await owner.waitFor('[data-shared-story-map]');
  const groupKey=group.split('/').at(-1);
  await owner.click('#header-inbox');
  const groupRow='[data-peek-thread="community/'+groupKey+'"]';
  await owner.waitFor(groupRow+' .messenger-unread');
  await owner.waitFor(groupRow+' .messenger-avatar');
  await owner.click(groupRow);
  await owner.form('message',{body:'Group reply from Quick Inbox.'});
  await until(()=>owner.evaluate('document.querySelector("#shared-quick-inbox").innerText.includes("Group reply from Quick Inbox.")'),'group reply in peek');
  assert.equal(await owner.evaluate('location.hash'),mapRoute);
  await owner.click('#shared-quick-inbox a[aria-label="Open full Inbox"]');
  await owner.text('Group reply from Quick Inbox.');
  await owner.open(group);await owner.reload();
  await owner.text('Posted from the unified Inbox.');
  await owner.form('community-archive',{});
  await owner.text('Reopen group');
  await writer.open(group);await writer.reload();await writer.text('Archived');
  assert.equal(await writer.evaluate('!!document.querySelector("[data-shared-form=community-post]")'),false);
  await writer.open(linkedProject);await writer.text('Writing and discussions are read-only.');
  assert.equal(await writer.evaluate(`!!document.querySelector('.shared-story a[href*="/draft/"]')`),false);
  console.log('Shared group invitation, rules, chat, private posts, nested reply, outsider isolation, and archive verified.');
  await owner.open('#shared/community/new');
  await owner.form('community-create',{kind:'Guild',title:'Inbox verification guild',description:'A private guild for a messaging check.',tags:'Fantasy',policy:'Invite only'});
  await owner.text('Inbox verification guild');
  const guildChatKey=(await owner.evaluate('location.hash')).split('/').at(-1);
  await owner.click('#header-inbox');
  await owner.click('#shared-quick-inbox [data-chat-filter=guild]');
  await owner.click('[data-peek-thread="community/'+guildChatKey+'"]');
  await owner.form('message',{body:'Guild reply from Quick Inbox.'});
  await until(()=>owner.evaluate('document.querySelector("#shared-quick-inbox").innerText.includes("Guild reply from Quick Inbox.")'),'guild reply in peek');
  await owner.click('[data-peek-close]');
  console.log('Unified Quick Inbox direct, group and guild replies and exact map return verified.');

  await owner.open('#shared/community/forum');
  await owner.form('community-post',{title:'Forum craft discussion',body:'How do you track branching clues?'});
  await writer.open('#shared/community/forum');await writer.text('Forum craft discussion');
  await writer.form('community-vote',{});
  await owner.reload();await owner.text('1 vote');
  console.log('Shared Forum publication and votes verified across accounts.');
  const sampleReader=await client();
  await sampleReader.open('#shared/explore');
  await sampleReader.click('a[href="#shared/read/sample"]');
  await sampleReader.click('a[href="#shared/read/sample/reply"]');
  await sampleReader.text('Mara wrote three words');
  await sampleReader.open('#shared/explore');
  await sampleReader.click('.public-reading-resume a');
  await sampleReader.text('Mara wrote three words');
  await owner.open('#shared/new');
  await owner.form('project',{start:'seed',title:'Discoverable mystery',audience:'Public',kind:'Branching story',
   seedTitle:'A public seed',seed:'A map lay open on the desk.',genre:'Mystery, mystery',trope:'Locked room'});
  await owner.text('A public seed');
  const publicProjectId=await owner.evaluate('location.hash.split("/")[2]');
  const publicBranch=await owner.evaluate(`(async()=>{
   const route='project/'+${JSON.stringify(publicProjectId)};
   const {project}=await sharedRequest(route);
   const parent=project.pages.find(page=>!page.parent).id;
   const draft=await sharedRequest(route+'/draft',{parent,title:'Behind the locked door',body:'There was a second map.'});
   await sharedRequest(route+'/submit',{id:draft.id,version:draft.version});
   const branch=(await sharedRequest(route)).project.pages.find(page=>page.title==='Behind the locked door');
   await sharedRequest(route+'/review',{page:branch.id,version:branch.version,decision:'published'});
   return branch.id;
  })()`);
  const reader=await client(),reviewGuest=await client();
  await reader.open('#shared/explore');await reader.text('Discoverable mystery');
  assert.equal(await reader.evaluate('document.querySelector("#view").innerText.includes("Disposable critique workshop")'),false);
  await reader.click('[data-discovery-kind=story] a[href^="#shared/read/"]');
  await reader.text('A map lay open on the desk.');
  const chapterHash='#shared/read/'+publicProjectId+'/'+publicBranch;
  await reader.click('a[href="'+chapterHash+'"]');await reader.text('There was a second map.');
  await reader.reload();await reader.text('There was a second map.');
  await reader.open('#shared/explore');
  await reader.click('.public-reading-resume a');
  await reader.text('There was a second map.');
  await reader.click('a[href="'+chapterHash+'/follow"]');
  await reader.click('[data-shared-auth=register]');
  await reader.form('register',{handle:'qa-guest-follow',name:'Guest Follower',password:randomUUID(),realName:'Private Guest Follower'});
  await reader.waitFor('[data-shared-form=reader-follow]');
  assert.equal(await reader.evaluate('location.hash'),chapterHash+'/follow');
  await reader.form('reader-follow',{});
  await until(()=>reader.evaluate('location.hash==='+JSON.stringify(chapterHash)),'return after following');
  await reader.text('There was a second map.');
  assert.equal(await reader.evaluate('location.hash'),chapterHash);
  await reader.open('#shared/explore');await reader.waitFor('[data-followed=true]');

  await reviewGuest.open(chapterHash+'/feedback');
  await reviewGuest.text('You’ll return to Behind the locked door.');
  await reviewGuest.click('[data-shared-auth=register]');
  await reviewGuest.form('register',{handle:'qa-guest-feedback',name:'Guest Reviewer',password:randomUUID(),realName:'Private Guest Reviewer'});
  await reviewGuest.waitFor('[data-shared-form=reader-feedback] textarea');
  assert.equal(await reviewGuest.evaluate('location.hash'),chapterHash+'/feedback');
  await reviewGuest.form('reader-feedback',{body:'The second map makes this branch intriguing.'});
  await reviewGuest.waitFor('.public-reader-feedback summary');
  await reviewGuest.click('.public-reader-feedback summary');
  await reviewGuest.text('The second map makes this branch intriguing.');
  assert.equal(await reviewGuest.evaluate('location.hash'),chapterHash);
  console.log('Guest discovery, branch resume, and exact sign-up returns for following and feedback verified.');
  await writer.open('#shared/profile');
  await writer.form('profile-tags',{genre:'Mystery',role:'Reader, Editor',specialty:'Continuity'});
  await writer.text('continuity');
  await writer.open('#shared/explore');await writer.text('Discoverable mystery');
  await writer.text('locked room');
  assert.equal(await writer.evaluate('document.querySelector("#view").innerText.includes("Disposable critique workshop")'),false);
  await writer.click('[data-action=shared-discovery-mode][data-id=writers]');
  await writer.text('QA Owner');
  const followOwner='a[href="#shared/author/qa-owner"]';
  await writer.click(followOwner);
  await writer.click('[data-action=shared-discovery-toggle]');
  await writer.waitFor('[data-action=shared-discovery-toggle][aria-pressed=true]');
  await writer.reload();
  await writer.waitFor('[data-action=shared-discovery-toggle][aria-pressed=true]');
  await owner.open('#shared/profile');await owner.text('Open local Studio');
  await owner.form('profile-tags',{genre:'Mystery'});
  await owner.text('mystery');
  await owner.click('[data-shared-form=bridge-preferences] [name=open]');
  await owner.click('[data-shared-form=bridge-preferences] button[type=submit]');
  await until(()=>owner.evaluate(`sharedRequest('profile').then(data=>data.bridges.open===1)`),'connection opt-in');
  await writer.open('#shared/home');
  await writer.text('Suggested for you');
  await writer.text('Discoverable mystery');
  await writer.text('QA Owner · @qa-owner');
  await writer.click('[data-shared-form=connection] button');
  await owner.click('#shared-bell');
  await owner.waitFor('#shared-bell-panel [data-connection-notice]');
  await owner.click('#shared-bell-panel [data-connection-notice]');
  await owner.text('Requests for you');
  await owner.text('QA Writer · @qa-writer');
  await owner.click('form:has([name=action][value=accept]) button');
  await owner.waitFor('form:has([name=action][value=remove])');
  await writer.open('#shared/connections');
  await writer.waitFor('form:has([name=action][value=remove])');
  await writer.open('#shared/home');await writer.text('Discoverable mystery');
  await writer.click('[data-shared-form=dismiss-suggestion] button');
  await writer.text('Suggestions appear when');
  await writer.reload();await writer.text('Suggestions appear when');
  await owner.open('#shared/profile');await owner.text('Open local Studio');
  await owner.click('a[href="#workshop"]');await owner.text('Local Workshop');
  await owner.open('#shared');await owner.text('Discoverable mystery');
  console.log('Public discovery, persisted author following, and local Studio navigation verified.');
  if(!liveAi){
   const projectId=await owner.evaluate(`(async()=>{
    const {projects}=await sharedRequest('projects');
    return projects.find(project=>project.title==='Discoverable mystery').id;
   })()`);
   const seedId=await owner.evaluate(`(async()=>{
    const {project}=await sharedRequest('project/'+${JSON.stringify(projectId)});
    return project.pages.find(page=>!page.parent).id;
   })()`);
   await owner.open('#shared/project/'+projectId+'/draft/'+seedId);
   await owner.waitFor('#writing-studio[open]');
   await owner.evaluate(`(()=>{
    const title=document.querySelector('#studio-title'),body=document.querySelector('#studio-body');
    title.value='Editorial verification';
    body.value='<b>Once</b> She walk into teh room, though the map was sealed in the vault.';
    body.setSelectionRange(0,0);
    body.dispatchEvent(new Event('input',{bubbles:true}));
   })()`);
   const studioWait=label=>until(()=>owner.evaluate('document.querySelector("#studio-inspector").innerText.includes('+JSON.stringify(label)+')'),label);
   const reviewWait=label=>until(()=>owner.evaluate('document.querySelector("#fields").innerText.includes('+JSON.stringify(label)+')'),label);
   await owner.click('[data-action=studio-tab][data-id=checks]');
   await owner.click('#studio-inspector [data-action=editorial-run][data-id=spelling]');
   await studioWait('Correct the spelling');
   assert.equal(await owner.evaluate('!!document.querySelector("#studio-inspector blockquote b")'),false);
   await owner.click('#studio-inspector [data-action=editorial-accept]');
   assert.match(await owner.evaluate('document.querySelector("#studio-body").value'),/into the room/);
   await owner.click('[data-action=studio-submit]');
   await owner.click('#fields [data-action=editorial-run][data-id=continuity]');
   await reviewWait('A public seed · Revision 1');
   await owner.click('#fields .studio-finding-source summary');
   await reviewWait('A map lay open on the desk.');
   assert.equal(await owner.evaluate('document.querySelector("#fields").innerText.includes("Unsupported fixture.")'),false);
   await owner.click('#fields [data-action=editorial-dismiss]');
   await reviewWait('All findings reviewed.');
   await owner.click('#fields [data-action=editorial-run][data-id=grammar]');
   await reviewWait('Match the verb to its subject.');
   await owner.click('#fields [data-action=editorial-accept]');
   await reviewWait('AI-generated text will be declared');
   await owner.click('#dialog #submit');
   await until(()=>owner.evaluate('!document.querySelector("#writing-studio").open'),'editorial submission');
   const saved=await owner.evaluate(`(async()=>{
    const {project}=await sharedRequest('project/'+${JSON.stringify(projectId)});
    return project.pages.find(page=>page.title==='Editorial verification');
   })()`);
   assert.match(saved.body,/She walks into the room/);
   assert.match(saved.body,/the map was sealed in the vault/);
   assert.equal(saved.aiInserted,true);
   console.log('Editorial evidence, accept and dismiss, and review submission verified.');
   await owner.open('#shared/project/'+projectId+'/draft/'+seedId);
   await owner.waitFor('#writing-studio[open]');
   await owner.click('[data-action=studio-preview-switch][data-id=write]');
   await owner.evaluate(`(()=>{
    const body=document.querySelector('#studio-body');
    body.value='She lifted the lantern into the fog.';
    body.setSelectionRange(15,22);
    body.dispatchEvent(new Event('input',{bubbles:true}));
    document.hasFocus=()=>true;
   })()`);
   const agePause=()=>owner.evaluate('studioSession.lightbulb.lastActivity=Date.now()-studioPauseMs-1;updateStudioLightbulb()');
   const lit=()=>owner.evaluate('document.querySelector("#studio-bulb").classList.contains("studio-bulb-lit")');
   await owner.click('[data-action=studio-focus]');
   await agePause();
   assert.equal(await lit(),false);
   await owner.click('[data-action=studio-focus]');
   await agePause();
   assert.equal(await lit(),true);
   await owner.click('#studio-bulb');
   await owner.click('[data-bulb-action=suggest]');
   await owner.waitFor('[data-bulb-action=preview]');
   await owner.click('[data-bulb-action=preview][data-option="0"]');
   assert.match(await owner.evaluate('document.querySelector("#studio-bulb-panel blockquote").innerText'),/lifted the lamp into/);
   await owner.click('[data-bulb-action=replace]');
   assert.equal(await owner.evaluate('document.querySelector("#studio-body").value'),'She lifted the lamp into the fog.');
   await agePause();
   assert.equal(await lit(),false);
   await owner.click('#studio-bulb');
   await owner.click('[data-bulb-action=tab][data-tool=warmup]');
   await owner.evaluate(`(()=>{
    const pad=document.querySelector('[data-bulb-scratch]');pad.value='A bell rings under water.';
    pad.dispatchEvent(new Event('input',{bubbles:true}));
   })()`);
   await owner.evaluate(`(()=>{const picker=document.querySelector('[data-bulb-quick-prompt]');picker.value='2';picker.dispatchEvent(new Event('change',{bubbles:true}));})()`);
   assert.match(await owner.evaluate('document.querySelector(".studio-warmup-prompt").innerText'),/dialogue/);
   await owner.click('[data-bulb-action=tailor]');
   await until(()=>owner.evaluate('document.querySelector(".studio-warmup-prompt").innerText.includes("what the open map left out")'),'scene-aware warm-up');
   await owner.click('[data-bulb-action=keep-prompt]');
   await until(()=>owner.evaluate('studioSession.draft.scraps.some(text=>text.includes("what the open map left out"))'),'scene prompt saved to Scraps');
   assert.equal(await owner.evaluate(`document.querySelector('[data-bulb-scratch]').value`),'A bell rings under water.');
   await owner.click('[data-bulb-action=keep]');
   await until(()=>owner.evaluate('studioSession.draft.scraps.includes("A bell rings under water.")'),'warm-up scrap saved');
   assert.equal(await owner.evaluate('document.querySelector("#studio-body").value'),'She lifted the lamp into the fog.');
   await owner.click('[data-bulb-action=close]');
   await owner.click('[data-action=studio-rich]');
   await owner.evaluate(`(()=>{
    const body=document.querySelector('#studio-rich-body'),node=body.querySelector('p').firstChild;
    const caret=node.textContent.indexOf('lamp')+4;
    window.getSelection().collapse(node,caret);
   })()`);
   await owner.click('#studio-bulb');
   await owner.evaluate(`(()=>{
    const pad=document.querySelector('[data-bulb-scratch]');
    pad.value='Keep this line.\\n toward the bell';
    pad.dispatchEvent(new Event('input',{bubbles:true}));
    pad.setSelectionRange(pad.value.indexOf(' toward'),pad.value.length);
   })()`);
   await owner.click('[data-bulb-action=preview-scratch]');
   await owner.waitFor('[data-bulb-action=insert-scratch]');
   assert.equal(await owner.evaluate('document.querySelector("[data-bulb-insert-preview] blockquote").textContent'),
    'She lifted the lamp toward the bell into the fog.');
   assert.equal(await owner.evaluate('document.querySelector("#studio-body").value'),'She lifted the lamp into the fog.');
   await owner.click('[data-bulb-action=cancel-insert]');
   assert.equal(await owner.evaluate(`(()=>{
    const pad=document.querySelector('[data-bulb-scratch]');
    return pad.value.slice(pad.selectionStart,pad.selectionEnd);
   })()`),' toward the bell');
   await owner.click('[data-bulb-action=preview-scratch]');
   await owner.click('[data-bulb-action=insert-scratch]');
   await until(()=>owner.evaluate('studioSession?.saveState==="Saved to your account"'),'warm-up insertion autosave');
   assert.equal(await owner.evaluate('document.querySelector("#studio-body").value'),'She lifted the lamp toward the bell into the fog.');
   assert.ok(await owner.evaluate('studioSession.draft.scraps.includes("Keep this line.\\n")'));
   await owner.click('#studio-bulb');
   await owner.waitFor('[data-bulb-action=tab][data-tool=break]');
   await owner.click('[data-bulb-action=tab][data-tool=break]');
   await owner.click('[data-bulb-action=start-break]');
   await owner.click('[data-bulb-action=close]');
   assert.match(await owner.evaluate('document.querySelector("[data-bulb-clock]").textContent'),/^[45]:[0-5][0-9]$/);
   await owner.evaluate('studioSession.lightbulb.breakUntil=Date.now()-1;updateStudioLightbulb()');
   assert.equal(await owner.evaluate('document.querySelector("#studio-bulb").title.includes("Break complete")'),true);
   await owner.click('#studio-bulb');
   await owner.click('[data-bulb-hints]');
   assert.equal(await owner.evaluate('JSON.parse(localStorage.getItem("net-yarn-v1")).studioPrefs.creativeHints'),false);
   await owner.click('[data-bulb-action=dismiss]');
   assert.equal(await owner.evaluate('document.querySelector("#studio-bulb-panel").matches(":popover-open")'),false);
   console.log('Studio pause cue, contextual word replacement, scene-aware warm-up, insertion with remaining scraps, and quiet break timer verified.');
  }
  const securityUser=await client(),signIn=await client(),authenticatorSignIn=await client();
  const credentials={handle:'qa-security',password:randomUUID()};
  await securityUser.viewport(390,720);
  await securityUser.open('#shared');
  await securityUser.click('#account-auth[open] [data-shared-auth=register]');
  await securityUser.form('register',{...credentials,realName:'Private Security',name:'Security Writer',email:'writer@example.test'});
  await securityUser.text('New project');
  await securityUser.open('#shared/profile');
  await securityUser.click('[data-shared-auth=email-start]');
  await securityUser.form('auth-email-start',{password:credentials.password});
  await securityUser.waitFor('[data-shared-form=auth-email-confirm]');
  assert.equal(deliveries.at(-1).to,'writer@example.test');
  await securityUser.form('auth-email-confirm',{code:deliveries.at(-1).code});
  await securityUser.text('writer@example.test · Verified');
  await securityUser.click('[data-shared-auth=factor-start]');
  await securityUser.form('auth-factor-start',{method:'sms',phone:'+12025550123',password:credentials.password});
  await securityUser.waitFor('[data-shared-form=auth-factor-confirm]');
  assert.equal(deliveries.at(-1).channel,'sms');
  await securityUser.form('auth-factor-confirm',{code:deliveries.at(-1).code});
  await securityUser.waitFor('.auth-recovery-codes li');
  assert.equal(await securityUser.evaluate('document.querySelectorAll(".auth-recovery-codes li").length'),8);
  await securityUser.click('#account-auth [data-auth-close]');
  await signIn.open(chapterHash+'/follow');
  await signIn.click('[data-reader-action] [data-shared-auth=login]');
  await signIn.form('login',credentials);
  await signIn.waitFor('[data-shared-form=auth-login-code]');
  assert.equal(await signIn.evaluate('sharedAccount'),null);
  const smsCode=deliveries.at(-1).code;
  await signIn.form('auth-login-code',{code:smsCode==='123456'?'654321':'123456'});
  await until(()=>signIn.evaluate('document.querySelector(".auth-error")?.textContent.includes("incorrect")'),'invalid verification code');
  await signIn.form('auth-login-code',{code:smsCode});
  await signIn.waitFor('[data-shared-form=reader-follow]');
  assert.equal(await signIn.evaluate('location.hash'),chapterHash+'/follow');
  await securityUser.click('[data-shared-auth=disable-start]');
  await securityUser.form('auth-disable-start',{password:credentials.password});
  await securityUser.waitFor('[data-shared-form=auth-disable-confirm]');
  await securityUser.form('auth-disable-confirm',{code:deliveries.at(-1).code});
  await securityUser.click('[data-shared-auth=factor-start]');
  await securityUser.form('auth-factor-start',{method:'totp',password:credentials.password});
  await securityUser.waitFor('.auth-qr svg');
  const secret=await securityUser.evaluate('authModalState.key');
  const bytes=Buffer.from(secret.match(/.{8}/g).flatMap(group=>{
   const bits=group.split('').map(letter=>'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(letter).toString(2).padStart(5,'0')).join('');
   return bits.match(/.{8}/g).map(byte=>parseInt(byte,2));
  })).toString('hex');
  await securityUser.form('auth-factor-confirm',{code:totp(bytes,Math.floor(Date.now()/30000))});
  await securityUser.waitFor('.auth-recovery-codes li');
  const recovery=await securityUser.evaluate('document.querySelector(".auth-recovery-codes code").textContent');
  await authenticatorSignIn.open('#shared');
  await authenticatorSignIn.click('#account-auth [data-shared-auth=forgot]');
  await authenticatorSignIn.form('auth-forgot',{handle:credentials.handle});
  await authenticatorSignIn.waitFor('[data-shared-form=auth-reset]');
  assert.equal(deliveries.at(-1).purpose,'reset');
  const newPassword=randomUUID();
  await authenticatorSignIn.form('auth-reset',{handle:credentials.handle,code:deliveries.at(-1).code,password:newPassword});
  await authenticatorSignIn.waitFor('.auth-notice');
  assert.equal(await securityUser.evaluate('fetch("/api/shared/session").then(r=>r.json()).then(v=>v.account)'),null);
  await authenticatorSignIn.form('login',{...credentials,password:newPassword});
  await authenticatorSignIn.waitFor('[data-shared-form=auth-login-code]');
  assert.equal(await authenticatorSignIn.evaluate('authModalState.method'),'totp');
  await authenticatorSignIn.form('auth-login-code',{code:totp(bytes,Math.floor(Date.now()/30000)+1)});
  await authenticatorSignIn.text('New project');
  await authenticatorSignIn.open('#shared/profile');
  await authenticatorSignIn.form('logout',{});
  await until(()=>authenticatorSignIn.evaluate('sharedAccount===null&&location.hash==="#home"'),'signed out');
  await authenticatorSignIn.open('#shared');
  await authenticatorSignIn.form('login',{...credentials,password:newPassword});
  await authenticatorSignIn.waitFor('[data-shared-form=auth-login-code]');
  await authenticatorSignIn.form('auth-login-code',{code:recovery});
  await authenticatorSignIn.text('New project');
  console.log('Sign-up, verified recovery email, SMS challenge, TOTP setup QR, one-time recovery code, password reset, and exact branch return verified.');
  const invited=await client();
  await owner.open(route('access'));
  await owner.form('project-email-invite',{email:'invitee@example.test',role:'reviewer'});
  await owner.text('invitee@example.test');
  const invitation=new URL(deliveries.findLast(mail=>mail.purpose==='project-invitation').link).hash;
  await invited.open(invitation);
  await invited.text('You’re invited to a Netyarn project');
  assert.equal(await invited.evaluate('document.querySelector("#view").innerText.includes("Disposable critique workshop")'),false);
  await invited.click('[data-shared-auth=register]');
  const invitePassword=randomUUID();
  await invited.form('register',{handle:'qa-email-guest',name:'Email Reviewer',realName:'Private Email Guest',email:'invitee@example.test',password:invitePassword});
  await invited.text('Verify the address');
  await invited.click('[data-shared-auth=email-start]');
  await invited.form('auth-email-start',{email:'invitee@example.test',password:invitePassword});
  await invited.waitFor('[data-shared-form=auth-email-confirm]');
  await invited.form('auth-email-confirm',{code:deliveries.at(-1).code});
  await invited.form('accept-email-invitation',{});
  await invited.waitFor('[data-shared-map]');
  await invited.open('#shared/profile');
  await invited.click('input[name=published]');
  await invited.click('input[name=replies]');
  await invited.form('email-preferences',{});
  await until(()=>invited.evaluate('sharedRequest("email-preferences").then(v=>v.events.published&&v.events.replies)'),'saved email preferences');
  await invited.open(route('email'));
  await invited.form('email-preferences',{published:'false',feedback:'inherit',replies:'inherit',review:'inherit'});
  const critiqueId=await invited.evaluate(`(async()=>{
   await sharedRequest(${JSON.stringify('project/'+projectHash.split('/')[2]+'/critique')},{page:${JSON.stringify(seedPage)},body:'An email reply fixture.'});
   const {project}=await sharedRequest(${JSON.stringify('project/'+projectHash.split('/')[2])});
   return project.critiques.find(comment=>comment.body==='An email reply fixture.').id;
  })()`);
  await owner.evaluate(`sharedRequest(${JSON.stringify('project/'+projectHash.split('/')[2]+'/critique')},{page:${JSON.stringify(seedPage)},parent:${JSON.stringify(critiqueId)},body:'A reply for the email inbox.'})`);
  await until(()=>deliveries.some(mail=>mail.purpose==='replies'&&mail.to==='invitee@example.test'),'feedback reply email');
  const replyEmail=deliveries.findLast(mail=>mail.purpose==='replies');
  await invited.open(new URL(replyEmail.link).hash);
  await invited.text('A reply for the email inbox.');
  const publishFixture=title=>owner.evaluate(`(async()=>{
   const route=${JSON.stringify('project/'+projectHash.split('/')[2])},title=${JSON.stringify(title)};
   const draft=await sharedRequest(route+'/draft',{parent:${JSON.stringify(seedPage)},title,body:'A page for notification testing.'});
   await sharedRequest(route+'/submit',{id:draft.id,version:draft.version});
   const page=(await sharedRequest(route)).project.pages.find(item=>item.title===title);
   await sharedRequest(route+'/review',{page:page.id,version:page.version,decision:'published'});
   return page.id;
  })()`);
  await publishFixture('Muted project update');
  assert.equal(deliveries.some(mail=>mail.purpose==='published'&&mail.to==='invitee@example.test'),false);
  await invited.open(route('email'));
  await invited.form('email-preferences',{published:'inherit',feedback:'inherit',replies:'inherit',review:'inherit'});
  await until(()=>invited.evaluate(`sharedRequest(${JSON.stringify('project/'+projectHash.split('/')[2])}).then(v=>v.project.emailPreferences.events.published===undefined)`),'project override cleared');
  const deliveredPage=await publishFixture('Inherited project update');
  await until(()=>deliveries.some(mail=>mail.purpose==='published'&&mail.to==='invitee@example.test'&&mail.link.endsWith(deliveredPage)),'published page email');
  await owner.open(chapterHash);
  await owner.click('.public-email-share summary');
  await owner.form('email-invite',{email:'reader@example.test'});
  await until(()=>deliveries.some(mail=>mail.purpose==='story-invitation'&&new URL(mail.link).hash===chapterHash),'guest reader link');
  console.log('Guest email invitation, verified project access, email preferences, critique reply alert, and exact public story sharing verified.');
 }finally{
  socket?.close();
  if(browser?.pid){
   const closed=new Promise(resolve=>browser.once('close',resolve));
   browser.kill();await Promise.race([closed,sleep(2000)]);
  }
  await new Promise(resolve=>server.close(resolve));
  api?.close();
  if(path.dirname(temp)===path.resolve(os.tmpdir())&&path.basename(temp).startsWith('netyarn-collaboration-')){
   await fs.rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:200}).catch(error=>console.warn('Temporary browser profile cleanup:',error.message));
  }
 }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
