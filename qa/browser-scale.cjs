'use strict';

const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {discoveryCorpus,continuityCorpus,browserSeed}=require('./scale-corpus.cjs');

const origin='http://127.0.0.1:4189';
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function wait(check,label){
 for(let i=0;i<150;i++){
  const value=await check();
  if(value)return value;
  await pause(100);
 }
 throw Error('Timed out waiting for '+label);
}

async function main(){
 const profile=await fs.mkdtemp(path.join(os.tmpdir(),'netyarn-scale-'));
 const browser=spawn(process.env.NETYARN_QA_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe',[
  '--headless','--disable-gpu','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'
 ],{windowsHide:true,stdio:'ignore'});
 let socket,launchError;
 browser.once('error',error=>{launchError=error;});
 try{
  const port=await wait(async()=>{
   if(launchError)throw launchError;
   return (await fs.readFile(path.join(profile,'DevToolsActivePort'),'utf8').catch(()=>'' )).split(/\r?\n/)[0];
  },'Chrome');
  const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  socket=new WebSocket(targets.find(target=>target.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
  const pending=new Map(),errors=[];
  let sequence=0;
  socket.onmessage=event=>{
   const packet=JSON.parse(event.data), request=pending.get(packet.id);
   if(request){pending.delete(packet.id);packet.error?request.reject(Error(packet.error.message)):request.resolve(packet.result);}
   if(packet.method==='Runtime.exceptionThrown')errors.push(packet.params.exceptionDetails.exception?.description||packet.params.exceptionDetails.text);
  };
  const cdp=(method,params={})=>new Promise((resolve,reject)=>{
   const id=++sequence;
   pending.set(id,{resolve,reject});
   socket.send(JSON.stringify({id,method,params}));
  });
  const ev=async expression=>{
   const result=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
   if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
   return result.result.value;
  };
  const selector=(query)=>'document.querySelector('+JSON.stringify(query)+')';
  const element=query=>wait(()=>ev('!!'+selector(query)),query);
  const goto=async (hash,query)=>{await ev('location.hash='+JSON.stringify(hash));await element(query);};
  const click=async query=>{await element(query);await ev(selector(query)+'.click()');};
  const search=async (query,text)=>ev(`(()=>{
   const field=${selector(query)};
   field.value=${JSON.stringify(text)};field.dispatchEvent(new Event('input',{bubbles:true}));
   return document.querySelector('#view [role=status]')?.textContent;
  })()`);
  const measure=async(workload)=>ev(`(async()=>{
   const times=[];
   for(let i=0;i<7;i++){
    await new Promise(requestAnimationFrame);
    const start=performance.now();
    ${workload}
    document.querySelector('#view').getBoundingClientRect();
    times.push(performance.now()-start);
   }
   return Math.round(times.sort((a,b)=>a-b)[3]*10)/10;
  })()`);
  await cdp('Runtime.enable');
  await cdp('Page.navigate',{url:origin+'/#explore'});
  await element('#explore-query');
  const data=discoveryCorpus();
  await ev(browserSeed(data));
  const projectMs=await measure('render()');
  assert.equal(await ev('document.querySelectorAll(".explore-card").length'),24);
  await click('[data-action=explore-page][data-id="1"]');
  assert.match(await ev(selector('.discovery-pager')+'.textContent'),/Showing 25–48/);
  assert.equal(await ev('document.activeElement.tagName'),'H2');
  assert.equal(await search('#explore-query','Field Notes 359'),'1 project');
  assert.match(await ev(selector('.explore-result-grid')+'.textContent'),/Field Notes 359/);
  assert.equal(await search('#explore-query','Confidential saffron astrolabe'),'0 projects');
  assert.equal(await search('#explore-query','tidal archives'),'30 projects');
  await ev(`(()=>{const field=document.querySelector('[data-explore-filter=warning]');field.value='Peril';field.dispatchEvent(new Event('change',{bubbles:true}));})()`);
  assert.equal(await ev(selector('#explore-results [role=status]')+'.textContent'),'24 projects');
  await click('[data-action=explore-mode][data-id=writers]');
  await search('#explore-query','');
  const writerMs=await measure('render()');
  assert.equal(await search('#explore-query','Workshop Writer 143'),'1 writer');
  await click('[data-action=explore-follow-writer]');
  await click('[data-action=explore-following]');
  assert.equal(await ev(selector('#explore-results [role=status]')+'.textContent'),'1 writer');
  assert.match(await ev(selector('[data-action=explore-follow-writer]')+'.getAttribute("aria-label")'),/Unfollow Workshop Writer 143/);

  await goto('#forum','#forum-feed-query');
  const forumMs=await measure('render()');
  assert.equal(await ev('document.querySelectorAll(".forum-feed-card").length'),24);
  await click('[data-action=forum-page][data-id="1"]');
  assert.match(await ev(selector('.discovery-pager')+'.textContent'),/Showing 25–48/);
  await search('#forum-feed-query','saffron astrolabe');
  assert.equal(await ev('document.querySelectorAll(".forum-feed-card").length'),1);
  const hits=await ev(selector('.forum-feed-card h3')+'.textContent');
  assert.match(hits,/Workshop 719/);
  await search('#forum-feed-query','locked rooms');
  const forumSearchMs=await measure('forumRefreshResults()');
  assert.equal(await ev(selector('.forum-result-count')+'.textContent'),'60 discussions');
  console.log(JSON.stringify({projects:data.projects.length-1,writers:144,topics:data.discussions.length,projectRenderMs:projectMs,writerRenderMs:writerMs,forumRenderMs:forumMs,forumFilteredMs:forumSearchMs}));

  await cdp('Accessibility.enable');
  await goto('#explore','#explore-query');
  for(const width of [320,390]){
   await cdp('Emulation.setDeviceMetricsOverride',{mobile:true,width,height:844,deviceScaleFactor:2});
   assert.equal(await ev('document.documentElement.scrollWidth <= innerWidth'),true);
   const {nodes}=await cdp('Accessibility.getFullAXTree');
   const exposed=(role,name)=>nodes.some(node=>!node.ignored&&node.role?.value===role&&node.name?.value===name);
   assert(exposed('searchbox','Search writers'));
   assert(exposed('button','Unfollow Workshop Writer 143'));
   assert(exposed('region','Search results'));
   await ev('document.querySelector("#explore-query").focus()');
   for(const type of ['keyDown','keyUp'])await cdp('Input.dispatchKeyEvent',{type,key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
   assert.equal(await ev('document.activeElement.dataset.action'),'explore-mode');
  }
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  const tapPoint=await ev(`(()=>{
   const button=document.querySelector('[data-action=explore-mode][data-id=projects]');
   button.scrollIntoView({block:'center'});
   const bounds=button.getBoundingClientRect();
   return {x:Math.round(bounds.x+bounds.width/2),y:Math.round(bounds.y+bounds.height/2)};
  })()`);
  await cdp('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[tapPoint]});
  await cdp('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await wait(()=>ev('exploreMode==="projects"'),'emulated touch selection');
  await cdp('Emulation.setTouchEmulationEnabled',{enabled:false});
  await cdp('Emulation.clearDeviceMetricsOverride');
  console.log('320/390 px fit, emulated touch, keyboard tab sequence, named search and follow controls, and accessibility results region verified.');

  if(!process.argv.includes('--skip-ai')){
   const {pages,facts}=continuityCorpus();
   await goto('#tree','#map-viewport');
   await ev(`(()=>{
    const project=freshProject({name:'The Night Ledger',pitch:'Continuity QA',genre:'Mystery',age:'Adult',format:'Branching story',seed:'Fixture'});
    project.pages=${JSON.stringify(pages)};
    state.projects['project-scale-continuity']=project;
    switchProject('project-scale-continuity');
    studioOpen('continue',121);
    state.studioPrefs.model='qwen3:4b';
    aiSession().tool='continuity';
    setStudioTab('assistant');
   })()`);
   const outcomes=[];
   for(const fact of facts){
    const result=await ev(`(async()=>{
     document.querySelector('#studio-body').value=${JSON.stringify(fact.draft)};
     document.querySelector('#netyarn-ai-brief').value=${JSON.stringify(fact.question)};
     document.querySelector('#netyarn-ai-project').checked=true;
     await runNetyarnAi();
     return {text:studioResult?.text||'',sources:studioResult?.sources?.map(source=>source.title)||[]};
    })()`);
    assert(result.sources.includes(fact.label),JSON.stringify(result));
    assert(!result.sources.includes('Alternate ending'),JSON.stringify(result));
    outcomes.push({case:fact.label,expectedCorrection:fact.expected.test(result.text)&&!fact.rejected?.test(result.text),sources:result.sources,response:result.text});
   }
   console.log(JSON.stringify({model:'qwen3:4b',branchPages:121,continuity:outcomes},null,2));
   if(process.argv.includes('--strict-ai'))assert(outcomes.every(item=>item.expectedCorrection),'Continuity rubric did not pass every case.');
  }
  const audioFlag=process.argv.indexOf('--audio');
  if(audioFlag!==-1){
   const recording=path.resolve(process.argv[audioFlag+1]);
   await fs.access(recording);
   await goto('#tree','#map-viewport');
   await ev('if(!studioDialog.open)studioOpen("continue",active().id);setStudioTab("transcripts");');
   await element('#speech-file');
   await cdp('DOM.enable');
   const {root}=await cdp('DOM.getDocument');
   const {nodeId}=await cdp('DOM.querySelector',{nodeId:root.nodeId,selector:'#speech-file'});
   await cdp('DOM.setFileInputFiles',{nodeId,files:[recording]});
   const transcript=await wait(()=>ev(`(()=>{
    const entry=selectedTranscript();
    return entry&&{duration:entry.duration,segments:entry.segments.length,text:entry.segments.map(segment=>segment.text).join(' ')};
   })()`),'real-audio transcript');
   assert(transcript.duration>=10&&transcript.segments>=2&&transcript.text.length>50);
   console.log(JSON.stringify({realAudioSeconds:transcript.duration,segments:transcript.segments}));
  }
  assert.deepEqual(errors,[]);
 }finally{
  socket?.close();
  if(browser.pid){
   const closed=new Promise(resolve=>browser.once('close',resolve));
   browser.kill();await Promise.race([closed,pause(2000)]);
  }
  if(path.dirname(profile)===path.resolve(os.tmpdir())&&path.basename(profile).startsWith('netyarn-scale-')){
   await fs.rm(profile,{recursive:true,force:true,maxRetries:3,retryDelay:200}).catch(error=>console.warn('Temporary profile cleanup:',error.message));
  }
 }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
