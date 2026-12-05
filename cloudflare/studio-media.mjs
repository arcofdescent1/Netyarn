const fault=(status,message)=>Object.assign(new Error(message),{status});
const decode=new TextDecoder();

async function boundedBinary(request,type,limit){
 if(request.headers.get('Content-Type')?.split(';')[0]!==type)throw fault(415,'Choose a supported file type.');
 const reader=request.body?.getReader();
 if(!reader)throw fault(400,'Choose a file.');
 const chunks=[];
 let length=0;
 try{
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   length+=value.length;
   if(length>limit){await reader.cancel();throw fault(413,'This file exceeds the supported size limit.');}
   chunks.push(value);
  }
 }finally{reader.releaseLock();}
 const bytes=new Uint8Array(length);
 let start=0;
 for(const chunk of chunks){bytes.set(chunk,start);start+=chunk.length;}
 return bytes;
}
const header=(bytes,start,end)=>decode.decode(bytes.subarray(start,end));
function waveDuration(bytes){
 if(bytes.length<=44||header(bytes,0,4)!=='RIFF'||header(bytes,8,16)!=='WAVEfmt '||header(bytes,36,40)!=='data')
  throw fault(400,'Send valid mono PCM audio.');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(view.getUint32(4,true)!==bytes.length-8||view.getUint32(16,true)!==16||view.getUint16(20,true)!==1||
    view.getUint16(22,true)!==1||view.getUint32(24,true)!==16000||view.getUint16(34,true)!==16||
    view.getUint32(40,true)!==bytes.length-44||(bytes.length-44)%2)
  throw fault(400,'Send valid 16 kHz mono PCM audio.');
 return (bytes.length-44)/32000;
}
function asBase64(bytes){
 const chunks=[];
 for(let i=0;i<bytes.length;i+=24576)chunks.push(btoa(String.fromCharCode(...bytes.subarray(i,i+24576))));
 return chunks.join('');
}
function seconds(value){return value.split(':').reduce((sum,part)=>60*sum+Number(part),0);}
function transcriptRows(out,duration){
 const rows=Array.isArray(out?.segments)?out.segments:[];
 const cues=typeof out?.vtt==='string'?out.vtt.split(/\r?\n\r?\n/).flatMap(cue=>{
  const match=cue.match(/^([\d:.]+) --> ([\d:.]+)[^\n]*\n([\s\S]+)$/m);
  return match?[{start:seconds(match[1]),end:seconds(match[2]),text:match[3]}]:[];
 }):[];
 const segments=(rows.length?rows:cues).flatMap(row=>{
  const start=Number(row.start),end=Math.min(duration,Number(row.end)),text=typeof row.text==='string'?row.text.trim().slice(0,12000):'';
  return Number.isFinite(start)&&Number.isFinite(end)&&start>=0&&end>start&&text?[{start,end,text}]:[];
 });
 if(!segments.length&&typeof out?.text==='string'&&out.text.trim()){
  segments.push({start:0,end:duration,text:out.text.trim().slice(0,12000)});
 }
 return segments;
}
export async function studioTranscribe(env,request,limit){
 if(!env.AI)throw fault(503,'Transcription is temporarily unavailable.');
 const bytes=await boundedBinary(request,'audio/wav',960044),duration=waveDuration(bytes);
 if(duration>30)throw fault(413,'Send audio in clips of 30 seconds or less.');
 await limit();
 let result;
 try{
  result=await env.AI.run('@cf/openai/whisper-large-v3-turbo',{audio:asBase64(bytes),task:'transcribe',vad_filter:true,condition_on_previous_text:false});
 }catch(error){
  if(error.status===429||/quota|usage limit|rate limit|neurons/i.test(error.message||''))throw fault(429,'Transcription reached its usage limit. Keep your recording and try again later.');
  throw fault(503,'Transcription is temporarily unavailable. Keep your recording and try again.');
 }
 if(!result||typeof result.text!=='string'&&!Array.isArray(result.segments)&&typeof result.vtt!=='string')throw fault(502,'The transcription service returned an unreadable result.');
 return {segments:transcriptRows(result,duration)};
}
export async function studioPdf(env,request,limit){
 if(typeof env.AI?.toMarkdown!=='function')throw fault(503,'PDF extraction is temporarily unavailable.');
 const bytes=await boundedBinary(request,'application/pdf',5*1024*1024);
 if(header(bytes,0,5)!=='%PDF-')throw fault(400,'Choose a readable PDF.');
 await limit();
 let outcome;
 try{
  [outcome]=await env.AI.toMarkdown([{name:'research.pdf',blob:new Blob([bytes],{type:'application/pdf'})}]);
 }catch(error){
  if(error.status===429||/quota|usage limit|rate limit|neurons/i.test(error.message||''))throw fault(429,'PDF extraction reached its usage limit. Try again later.');
  throw fault(503,'PDF extraction is temporarily unavailable. Your draft is still open.');
 }
 if(outcome?.format==='error'||typeof outcome?.data!=='string'||!outcome.data.trim())
  throw fault(422,'No readable text was found. Try an unlocked, text-based PDF or paste an excerpt.');
 const raw=outcome.data.trim(),text=raw.slice(0,40000);
 const sections=[];
 for(let start=0;start<text.length;){
  let end=Math.min(start+12000,text.length);
  if(end<text.length){const line=text.lastIndexOf('\n',end);if(line>start+1000)end=line;}
  sections.push({text:text.slice(start,end)});start=end;
 }
 return {pages:sections,truncated:raw.length>text.length};
}
const strip=value=>String(value||'').replace(/<[^>]*>/g,'').replace(/&(?:amp|lt|gt|quot|nbsp|#39);/g,
 entity=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&nbsp;':' ','&#39;':"'"}[entity])).trim();
export async function studioSearch(data){
 const query=typeof data.query==='string'?data.query.trim():'';
 if(!query||query.length>200)throw fault(400,'Enter a public research query of up to 200 characters.');
 const origin='https://en.wikipedia.org',options={signal:AbortSignal.timeout(8000),redirect:'error',
  headers:{Accept:'application/json','User-Agent':'NetyarnResearch/1.0 (https://netyarn.com/#info/help)'}};
 const action=new URL('/w/api.php',origin);
 action.search=new URLSearchParams({action:'query',list:'search',srsearch:query,srlimit:'6',srnamespace:'0',srprop:'snippet',format:'json',formatversion:'2'});
 const rest=new URL('/w/rest.php/v1/search/page',origin);
 rest.search=new URLSearchParams({q:query,limit:'6'});
 for(const url of [action,rest]){
  try{
   const response=await fetch(url,options);
   if(!response.ok)continue;
   const result=await response.json(),rows=result.query?.search||result.pages;
   if(!Array.isArray(rows))continue;
   const sources=rows.slice(0,6).flatMap(row=>{
    const title=strip(row.title).slice(0,255),text=strip(row.snippet||row.excerpt).slice(0,1500),page=row.pageid||row.id;
    return Number.isSafeInteger(page)&&title&&text?[{title,text,url:origin+'/?curid='+page}]:[];
   });
   return {sources};
  }catch{continue;}
 }
 throw fault(503,'Wikipedia research is temporarily unavailable. Your private notes are still open.');
}
