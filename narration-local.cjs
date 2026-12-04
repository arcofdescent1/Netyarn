'use strict';

const fs=require('node:fs/promises');
const {createReadStream}=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {spawn}=require('node:child_process');
const {createInterface}=require('node:readline');
const {pipeline}=require('node:stream/promises');

function createNarrationApi({root,origin,python,requestBytes,sendJson,convertManuscript,
 source=process.env.NETYARN_NARRABIND_ROOT||path.resolve(__dirname,'..','..','NNUE Windows Voice epub to m4b Apple Audiobook format')}){
 const active=new Map();
 const engineEnv=()=>({...process.env,PYTHONIOENCODING:'utf-8',
  PYTHONPATH:[path.join(source,'src'),path.join(source,'.runtime-deps'),process.env.PYTHONPATH].filter(Boolean).join(path.delimiter)});
 async function preflight(){
  try{await fs.access(path.join(source,'src','lumabook','cli.py'));}
  catch{return {ready:false,message:'The local Narrabind engine could not be found.'};}
  const probe=[
   'from lumabook.pipeline import runtime_python,kokoro_model_dir,find_ffmpeg',
   'p=runtime_python()',
   'assert p.is_file(), "Install the local Narrabind narration runtime."',
   'm=kokoro_model_dir(p)',
   'assert all((m/f).is_file() for f in ("config.json","kokoro-v1_0.pth","voices/af_heart.pt")), "Install the Kokoro model and Narrabind default voice."',
   'find_ffmpeg("ffmpeg"); find_ffmpeg("ffprobe")'
  ].join('\n');
  return new Promise(resolve=>{
   const child=spawn(python,['-c',probe],{cwd:source,windowsHide:true,env:engineEnv(),stdio:['ignore','ignore','pipe'],
    signal:AbortSignal.timeout(5000)});
   let diagnostics='';
   child.stderr.on('data',chunk=>{if(diagnostics.length<4000)diagnostics+=chunk;});
   child.once('error',()=>resolve({ready:false,message:'The local Narrabind runtime check could not finish.'}));
   child.once('close',code=>resolve(code===0?{ready:true}:{
    ready:false,message:diagnostics.match(/AssertionError: ([^\r\n]+)/)?.[1]||
     (/FFmpeg/i.test(diagnostics)?'Install FFmpeg and FFprobe for Narrabind.':'Check the local Narrabind runtime installation.')
   }));
  });
 }
 const save=(dir,job)=>fs.writeFile(path.join(dir,'job.tmp'),JSON.stringify(job))
  .then(()=>fs.rename(path.join(dir,'job.tmp'),path.join(dir,'job.json')));
 const publicJob=({id,status,progress,stage,error})=>({id,status,progress,stage,error});
 async function run(dir,job,payload){
  try{
   if(payload){
    const epub=await convertManuscript('export','epub',Buffer.from(JSON.stringify(payload)),new AbortController().signal);
    await fs.writeFile(path.join(dir,'edition.tmp'),epub);
    await fs.rename(path.join(dir,'edition.tmp'),path.join(dir,'edition.epub'));
   }
   const child=spawn(python,['-m','lumabook.cli','create',path.join(dir,'edition.epub'),
    path.join(dir,'edition.m4b'),'--device','cpu','--no-sha256','--work-dir',path.join(dir,'work')],{
    cwd:source,windowsHide:true,stdio:['ignore','pipe','ignore'],env:engineEnv()
   });
   let engineError,completed=false;
   const output=createInterface({input:child.stdout});
   output.on('line',line=>{
    try{
     const event=JSON.parse(line);
     if(event.event==='progress'&&Number.isFinite(event.progress)){
      job.progress=Math.max(0,Math.min(0.99,event.progress));job.stage=String(event.stage||'Narrating');
     }
     if(event.event==='failed')engineError=event.error?.code==='runtime_missing'?
      'Install or repair the Narrabind narration runtime, then retry. Your edition has been saved.':event.error?.message;
     if(event.event==='completed')completed=true;
    }catch{}
   });
   const timer=setTimeout(()=>child.kill(),12*60*60*1000);
   try{
    const code=await new Promise((resolve,reject)=>{child.once('close',resolve);child.once('error',reject);});
    if(code!==0||!completed)throw Error(engineError||'Narrabind stopped before completing the audiobook. Check the local Narrabind installation and retry.');
    if(!(await fs.stat(path.join(dir,'edition.m4b'))).size)throw Error('Narrabind returned an empty audiobook.');
    Object.assign(job,{status:'complete',progress:1,stage:'Audiobook ready'});
   }finally{clearTimeout(timer);}
  }catch(error){
   Object.assign(job,{status:'failed',stage:'Audiobook paused',error:error.status||!error.code?error.message:'The local audiobook job could not finish. Check the installation and available disk space, then retry.'});
  }finally{
   try{await save(dir,job);}finally{active.delete(job.id);}
  }
 }
 function start(dir,job,payload){
  active.set(job.id,job);
  void run(dir,job,payload).catch(console.error);
 }
 return async function(request,response,route){
  if(request.headers['sec-fetch-site']==='cross-site'||(request.method==='POST'&&request.headers.origin!==origin))
   return sendJson(response,403,{error:'Use the Netyarn local address.'});
  if(route==='/api/narration/status'&&request.method==='GET')return sendJson(response,200,await preflight());
  if(route==='/api/narration'&&request.method==='POST'){
   let payload;
   try{payload=JSON.parse(await requestBytes(request,32*1024*1024));}
   catch(error){if(error.status)throw error;return sendJson(response,400,{error:'Invalid audiobook edition.'});}
   if(typeof payload?.title!=='string'||!payload.title.trim()||!Array.isArray(payload.chapters)||!payload.chapters.length||
      payload.chapters.some(chapter=>typeof chapter?.title!=='string'||typeof chapter?.html!=='string'))
    return sendJson(response,400,{error:'Choose a valid edition with chapters.'});
   if(payload.chapters.some(chapter=>chapter.narrationAllowed!==true))
    return sendJson(response,422,{error:'Each chapter needs explicit audiobook permission.'});
   const readiness=await preflight();
   if(!readiness.ready)return sendJson(response,503,{error:readiness.message});
   const id=randomUUID(),dir=path.join(root,id);
   const job={id,status:'running',progress:0,stage:'Preparing the chaptered edition'};
   await fs.mkdir(dir,{recursive:true});
   await fs.writeFile(path.join(dir,'edition.json'),JSON.stringify(payload));
   await save(dir,job);
   start(dir,job,payload);
   return sendJson(response,202,publicJob(job));
  }
  const match=route.match(/^\/api\/narration\/([a-f\d-]{36})(?:\/(retry|download))?$/);
  if(!match)return sendJson(response,404,{error:'Audiobook job not found.'});
  const [,id,action]=match,dir=path.join(root,id);
  let job=active.get(id)||JSON.parse(await fs.readFile(path.join(dir,'job.json'),'utf8'));
  if(!active.has(id)&&job.status==='running')job={...job,status:'failed',stage:'Audiobook interrupted',error:'The local server restarted. Retry to resume from the saved edition.'};
  if(request.method==='GET'&&!action)return sendJson(response,200,publicJob(job));
  if(request.method==='POST'&&action==='retry'){
   if(job.status!=='failed'||active.has(id))return sendJson(response,409,{error:'Only an interrupted or failed job can be retried.'});
   const readiness=await preflight();
   if(!readiness.ready)return sendJson(response,503,{error:readiness.message});
   if(active.has(id))return sendJson(response,409,{error:'This job is already running.'});
   job={...job,status:'running',progress:0,stage:'Restoring the saved edition',error:undefined};
   active.set(id,job);
   try{
    const payload=await fs.access(path.join(dir,'edition.epub')).then(()=>undefined,async()=>JSON.parse(await fs.readFile(path.join(dir,'edition.json'),'utf8')));
    await save(dir,job);
    start(dir,job,payload);
   }catch(error){active.delete(id);throw error;}
   return sendJson(response,202,publicJob(job));
  }
  if(request.method==='GET'&&action==='download'&&job.status==='complete'){
   const file=path.join(dir,'edition.m4b');
   const {size}=await fs.stat(file);
   response.writeHead(200,{'Content-Type':'audio/mp4','Content-Length':size,'Content-Disposition':'attachment; filename="edition.m4b"','Cache-Control':'no-store'});
   return pipeline(createReadStream(file),response);
  }
  return sendJson(response,409,{error:'The audiobook is not ready for this action.'});
 };
}

module.exports={createNarrationApi};
