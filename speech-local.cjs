'use strict';

const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {spawn}=require('node:child_process');

const runtime=path.join(__dirname,'.speech-runtime');
const model=path.join(runtime,'ggml-base.en.bin');
const maxBytes=120*16000*2+44;
const fail=(status,message)=>Object.assign(new Error(message),{status});
let active=false;

async function runtimeExecutable(){
  for(const dir of ['Release','bin','']){
    const exe=path.join(runtime,dir,'whisper-cli.exe');
    try{await fs.access(exe);await fs.access(model);return exe;}catch{}
  }
  return null;
}

function verifyWav(data){
  if(data.length<46||data.length%2||data.toString('ascii',0,4)!=='RIFF'||
     data.toString('ascii',8,16)!=='WAVEfmt '||data.toString('ascii',36,40)!=='data'||
     data.readUInt32LE(4)!==data.length-8||data.readUInt32LE(16)!==16||
     data.readUInt16LE(20)!==1||data.readUInt16LE(22)!==1||
     data.readUInt32LE(24)!==16000||data.readUInt32LE(28)!==32000||
     data.readUInt16LE(32)!==2||data.readUInt16LE(34)!==16||
     data.readUInt32LE(40)!==data.length-44){
    throw fail(415,'Speech recognition needs 16 kHz mono PCM audio.');
  }
}

function runWhisper(exe,input,output,signal){
  return new Promise((resolve,reject)=>{
    const process=spawn(exe,['-m',model,'-f',input,'-l','en','-oj','-of',output,'-ng','-np','-t','4'],{
      cwd:path.dirname(exe),windowsHide:true,stdio:'ignore',signal:AbortSignal.any([signal,AbortSignal.timeout(180000)])
    });
    let interrupted=false;
    process.on('error',()=>{interrupted=true;});
    process.on('close',code=>{
      if(interrupted)reject(fail(503,'Whisper could not start or the recognition request was interrupted.'));
      else if(code===0)resolve();
      else reject(fail(422,'Whisper could not transcribe this audio.'));
    });
  });
}

async function speechApi({request,response,route,origin,requestBytes,sendJson}){
  const exe=await runtimeExecutable();
  if(route==='/api/speech/status'&&request.method==='GET'){
    return sendJson(response,200,{ready:Boolean(exe),language:'English',engine:'Local Whisper'});
  }
  if(route!=='/api/speech/transcribe'||request.method!=='POST')throw fail(404,'Unknown speech operation.');
  if(request.headers.origin!==origin||request.headers['sec-fetch-site']==='cross-site')throw fail(403,'Open the local Netyarn Studio to transcribe audio.');
  if(!exe)throw fail(503,'The local Whisper runtime or its model is missing.');
  if(!request.headers['content-type']?.startsWith('audio/wav'))throw fail(415,'Upload STT audio as WAV.');
  if(active)throw fail(409,'Another speech request is running. Try again shortly.');
  active=true;
  let dir;
  const abort=new AbortController();
  response.once('close',()=>abort.abort());
  try{
    const bytes=await requestBytes(request,maxBytes);
    verifyWav(bytes);
    dir=await fs.mkdtemp(path.join(os.tmpdir(),'netyarn-speech-'));
    const input=path.join(dir,'input.wav'), output=path.join(dir,'transcript');
    await fs.writeFile(input,bytes);
    await runWhisper(exe,input,output,abort.signal);
    const result=JSON.parse(await fs.readFile(output+'.json','utf8'));
    const rows=(result.transcription||[]).map(s=>({
      start:Number(s.offsets?.from||0)/1000,
      end:Number(s.offsets?.to||0)/1000,
      text:String(s.text||'').trim()
    })).filter(s=>s.text&&!/^\[.*\]$/.test(s.text));
    sendJson(response,200,{segments:rows});
  }finally{
    active=false;
    if(dir){
      await Promise.allSettled([fs.unlink(path.join(dir,'input.wav')),fs.unlink(path.join(dir,'transcript.json'))]);
      await fs.rmdir(dir).catch(()=>{});
    }
  }
}
module.exports={speechApi};
