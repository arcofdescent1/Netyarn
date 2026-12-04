'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {spawn} = require('node:child_process');
const {randomUUID} = require('node:crypto');
const {speechApi} = require('./speech-local.cjs');
const {createSharedApi} = require('./shared-api.cjs');
const {createNarrationApi} = require('./narration-local.cjs');

const host = '127.0.0.1';
const port = 4189;
const origin = 'http://' + host + ':' + port;
const ollama = 'http://' + host + ':11434';
const dist = path.join(__dirname, 'dist');
const authOutbox = path.join(__dirname,'.netyarn-data','auth-outbox');
async function deliverLocalAccountMail(message){
  await fs.promises.mkdir(authOutbox,{recursive:true,mode:0o700});
  await fs.promises.writeFile(path.join(authOutbox,Date.now()+'-'+randomUUID()+'.json'),
    JSON.stringify(message,null,2),{flag:'wx',mode:0o600});
}
const assetDir = path.join(__dirname,'.manuscript-assets');
const python = path.resolve(path.dirname(process.execPath),'..','..','python','python.exe');
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml','.txt':'text/plain; charset=utf-8'};
const feedbackFormat = {
  type:'object',
  properties:{feedback:{type:'string'}},
  required:['feedback'],
  additionalProperties:false
};
const editorialFormat={
  type:'object',properties:{findings:{type:'array',maxItems:8,items:{
    type:'object',properties:{quote:{type:'string'},source:{type:'string'},sourceQuote:{type:'string'},note:{type:'string'},replacement:{type:'string'}},
    required:['quote','source','sourceQuote','note','replacement'],additionalProperties:false
  }}},required:['findings'],additionalProperties:false
};
const alternativesFormat={
  type:'object',properties:{alternatives:{type:'array',minItems:1,maxItems:5,items:{type:'string'}}},
  required:['alternatives'],additionalProperties:false
};
const baseModels = new Set(['qwen3:0.6b','qwen3:1.7b','qwen3:4b','qwen3:8b','qwen3:14b','qwen3:30b','qwen3:32b','qwen3:235b']);
const isBaseModel = name => baseModels.has(name);
const isLocal = model => !model.remote_host && !model.remote_model;
const httpError = (status, message) => Object.assign(new Error(message), {status});

function sendJson(response, status, body) {
  response.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  response.end(JSON.stringify(body));
}

async function requestBytes(request, limit=180000) {
  if(Number(request.headers['content-length'])>limit)throw httpError(413, 'The file is too large for this local import.');
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw httpError(413, 'The request exceeds the supported size.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function requestBody(request) {
  const bytes=await requestBytes(request);
  try {return JSON.parse(bytes.toString('utf8'));}
  catch {throw httpError(400, 'Invalid request body.');}
}

function convertManuscript(action,kind,bytes,signal) {
  return new Promise((resolve,reject)=>{
    const child=spawn(python,[path.join(__dirname,'manuscript_exchange.py'),action,kind],{
      windowsHide:true,signal:AbortSignal.any([signal,AbortSignal.timeout(90000)])
    });
    const output=[], errors=[];
    let size=0;
    child.stdout.on('data',chunk=>{
      size+=chunk.length;
      if(size>90*1024*1024)child.kill();
      else output.push(chunk);
    });
    child.stderr.on('data',chunk=>{if(errors.length<4)errors.push(chunk);});
    child.on('error',()=>reject(httpError(503,'The local manuscript converter could not run.')));
    child.stdin.on('error',()=>{});
    child.on('close',code=>{
      if(code===0)resolve(Buffer.concat(output));
      else reject(httpError(422,code===2?Buffer.concat(errors).toString('utf8').slice(0,300):'The local converter could not finish this manuscript.'));
    });
    child.stdin.end(bytes);
  });
}

async function exchangeApi(request,response,route){
  const parts=route.match(/^\/api\/manuscript\/(import|export)\/(docx|epub)$/);
  if(!parts||request.method!=='POST')throw httpError(404,'Unknown manuscript operation.');
  if(request.headers.origin!==origin||request.headers['sec-fetch-site']==='cross-site')throw httpError(403,'Use the Netyarn local address.');
  const [,op,kind]=parts, abort=new AbortController();
  response.once('close',()=>abort.abort());
  const bytes=await requestBytes(request,(op==='import'?45:32)*1024*1024);
  const output=await convertManuscript(op,kind,bytes,abort.signal);
  const type=op==='import'?'application/json; charset=utf-8':kind==='docx'?
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'application/epub+zip';
  response.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});
  response.end(output);
}
async function researchApi(request,response,route){
  if(request.method!=='POST'||!['/api/research/web','/api/research/pdf'].includes(route))throw httpError(404,'Unknown research operation.');
  if(request.headers.origin!==origin||request.headers['sec-fetch-site']==='cross-site')throw httpError(403,'Use the Netyarn local address.');
  const abort=new AbortController();
  response.once('close',()=>abort.abort());
  if(route.endsWith('/pdf')){
    const data=await requestBytes(request,12*1024*1024);
    const result=await convertManuscript('research','pdf',data,abort.signal);
    response.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    return response.end(result);
  }
  const body=await requestBody(request);
  if(typeof body?.query!=='string'||!body.query.trim()||body.query.length>200)throw httpError(400,'Enter a public research query of up to 200 characters.');
  const query=new URL('https://en.wikipedia.org/w/rest.php/v1/search/page');
  query.search=new URLSearchParams({q:body.query.trim(),limit:'5'}).toString();
  let upstream;
  try{
    upstream=await fetch(query,{headers:{'User-Agent':'NetyarnLocalResearch/1.0 (local editorial lookup; Wikipedia snippets only)'},
      redirect:'error',signal:AbortSignal.any([abort.signal,AbortSignal.timeout(10000)])});
  }catch{throw httpError(502,'Wikipedia could not be reached from this computer. Local research notes and PDFs still work.');}
  if(!upstream.ok)throw httpError(502,'Wikipedia search is unavailable right now.');
  const data=await upstream.json();
  sendJson(response,200,{sources:(data.pages||[]).slice(0,5).map(p=>({
    title:String(p.title||'Wikipedia').slice(0,160),
    url:'https://en.wikipedia.org/wiki/'+encodeURIComponent(String(p.key||p.title||'').replace(/ /g,'_')),
    text:String(p.excerpt||p.description||'').replace(/<[^>]*>/g,'').slice(0,700)
  }))});
}

async function installedModels(signal) {
  let response;
  try {response = await fetch(ollama + '/api/tags', {signal:AbortSignal.any([signal,AbortSignal.timeout(5000)])});}
  catch {throw httpError(503, 'Ollama is not responding on this computer.');}
  if (!response.ok) throw httpError(503, 'Ollama could not list its installed models.');
  const data = await response.json();
  return (data.models || []).filter(m => isLocal(m) && isBaseModel(m.name)).map(m => m.name);
}

function verifyChat(body) {
  if (!isBaseModel(body?.model)) throw httpError(400, 'Choose an installed local Qwen3 base model.');
  if (!Array.isArray(body.messages) || body.messages.length !== 2 ||
      body.messages[0]?.role !== 'system' || body.messages[1]?.role !== 'user' ||
      body.messages.some(m => typeof m.content !== 'string' || !m.content.trim() || m.content.length > 32000)) {
    throw httpError(400, 'The writing request needs valid instructions and a passage.');
  }
  return body.messages.map(({role,content}) => ({role,content}));
}

async function localApi(request, response, route) {
  const abort = new AbortController();
  response.once('close', () => abort.abort());
  if (route === '/api/qwen/status' && request.method === 'GET') {
    return sendJson(response, 200, {models:await installedModels(abort.signal)});
  }
  if (route !== '/api/qwen/chat' || request.method !== 'POST') throw httpError(404, 'Unknown local API route.');
  if (request.headers.origin !== origin || request.headers['sec-fetch-site'] === 'cross-site') {
    throw httpError(403, 'Open the Writing Studio from the Netyarn local address.');
  }
  if (!request.headers['content-type']?.toLowerCase().startsWith('application/json')) {
    throw httpError(415, 'The local API accepts JSON only.');
  }
  const body = await requestBody(request), messages = verifyChat(body);
  const editorial=body.format==='findings',alternatives=body.format==='alternatives';
  const models = await installedModels(abort.signal);
  if (!models.includes(body.model)) throw httpError(409, 'The selected local Qwen model is not installed.');
  let upstream;
  try {
    upstream = await fetch(ollama + '/api/chat', {
      method:'POST', headers:{'Content-Type':'application/json'},
      signal:AbortSignal.any([abort.signal,AbortSignal.timeout(240000)]),
      body:JSON.stringify({
        model:body.model,
        messages:[
          {...messages[0],content:messages[0].content+(editorial||alternatives?'':' Return JSON with one field, "feedback", containing only the final editorial response or replacement text.')},
          {...messages[1],content:messages[1].content+'\n/no_think'}
        ],
        stream:false,think:false,format:editorial?editorialFormat:alternatives?alternativesFormat:feedbackFormat,options:{num_ctx:12288,num_predict:editorial?1800:alternatives?240:720}
      })
    });
  } catch {
    throw httpError(502, 'Ollama did not complete the request. Try a shorter selection.');
  }
  const result = await upstream.json();
  if (!upstream.ok) throw httpError(502, result.error || 'Ollama could not generate a response.');
  let output;
  try {output=JSON.parse(result.message?.content); }
  catch {throw httpError(502, 'Qwen did not return a complete editorial response. Try a shorter selection.');}
  if(editorial){
    if(!Array.isArray(output?.findings))throw httpError(502,'The local model did not return structured findings.');
    return sendJson(response,200,{findings:output.findings});
  }
  if(alternatives){
    if(!Array.isArray(output?.alternatives))throw httpError(502,'The local model did not return word alternatives.');
    return sendJson(response,200,{alternatives:output.alternatives});
  }
  const feedback=output?.feedback;
  if (typeof feedback !== 'string' || !feedback.trim()) throw httpError(502, 'The local model returned no editorial response.');
  sendJson(response, 200, {message:{content:feedback}});
}

let sharedApi;
const narrationApi=createNarrationApi({root:path.join(__dirname,'.netyarn-data','narration'),origin,python,requestBytes,sendJson,convertManuscript});
const server = http.createServer(async (request,response) => {
  response.setHeader('X-Content-Type-Options','nosniff');
  if (request.headers.host !== host + ':' + port) return sendJson(response,400,{error:'Use the Netyarn loopback address.'});
  const route = new URL(request.url,origin).pathname;
  try {
    if (route.startsWith('/api/shared/')) {
      sharedApi??=createSharedApi({filename:path.join(__dirname,'.netyarn-data','shared.sqlite'),origin,requestBytes,sendJson,deliver:deliverLocalAccountMail});
      return await sharedApi.handle(request,response,route);
    }
    if (route.startsWith('/api/manuscript/')) return await exchangeApi(request,response,route);
    if (route==='/api/narration'||route.startsWith('/api/narration/')) return await narrationApi(request,response,route);
    if (route.startsWith('/api/research/')) return await researchApi(request,response,route);
    if (route.startsWith('/api/speech/')) return await speechApi({request,response,route,origin,requestBytes,sendJson});
    if (route.startsWith('/api/')) return await localApi(request,response,route);
    if (!['GET','HEAD'].includes(request.method)) return sendJson(response,405,{error:'Method not allowed.'});
    const asset=route.match(/^\/manuscript-assets\/([a-f0-9]{64}\.(png|jpg|gif))$/);
    if(asset){
      const data=await fs.promises.readFile(path.join(assetDir,asset[1]));
      response.writeHead(200,{'Content-Type':'image/'+(asset[2]==='jpg'?'jpeg':asset[2]),'Cache-Control':'private, max-age=86400'});
      return response.end(request.method==='HEAD'?undefined:data);
    }
    const name = route === '/' ? 'index.html' : decodeURIComponent(route.slice(1));
    if (!/^[a-z0-9][a-z0-9.-]*$/i.test(name) || !Object.hasOwn(types,path.extname(name))) {
      return sendJson(response,404,{error:'File not found.'});
    }
    const body = await fs.promises.readFile(path.join(dist,name));
    response.writeHead(200,{'Content-Type':types[path.extname(name)],'Cache-Control':'no-cache'});
    response.end(request.method === 'HEAD' ? undefined : body);
  } catch(error) {
    if (!response.destroyed && !response.headersSent) {
      const status = error.status || (error.code === 'ENOENT' ? 404 : 500);
      sendJson(response,status,{error:error.status ? error.message : status === 404 ? 'File not found.' : 'Local request failed.'});
    }
  }
});
server.listen(port,host,() => console.log('Netyarn Writing Studio: '+origin+'/'));
