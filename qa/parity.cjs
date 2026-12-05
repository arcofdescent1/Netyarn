'use strict';

const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {readdirSync,readFileSync,writeFileSync}=require('node:fs');
const {join}=require('node:path');

const root=join(__dirname,'..');
const snapshot='qa/parity-surface.json';
const read=file=>readFileSync(join(root,file),'utf8').replace(/\r\n/g,'\n');
const owned=JSON.parse(read('qa/parity-modules.json'));
const workflowLines=read('PARITY.md').split('\n').filter(line=>/^\| [WA]\d{2} \|/.test(line));
const expectedIds=['W','A'].flatMap((prefix,index)=>Array.from({length:index?21:40},(_,i)=>prefix+String(i+1).padStart(2,'0')));
const actualIds=workflowLines.map(line=>line.split('|')[1].trim());
assert.deepEqual(actualIds,expectedIds,'Every original and added workflow must have one complete row.');
const states=new Set(['Available','Partial','Missing']);
const releaseStatus={staging:{},production:{}};
for(const line of workflowLines){
 const columns=line.slice(1,-1).split('|').map(value=>value.trim());
 assert.equal(columns.length,6,'Wrong column count for '+columns[0]);
 assert.ok(columns.slice(1,4).every(value=>value.length>=20),columns[0]+' needs behavior, state changes, and acceptance.');
 assert.ok(['Browser','Local','Simulated','Hosted','Cross-environment'].includes(columns[4]),columns[0]+' needs a reference environment.');
 const deployments=columns[5].split(' / ');
 assert.equal(deployments.length,2,columns[0]+' needs both deployment statuses.');
 deployments.forEach((status,index)=>{
  const normalized=status[0]?.toUpperCase()+status.slice(1);
  assert.ok(states.has(normalized),columns[0]+' has an invalid status.');
  releaseStatus[index?'production':'staging'][columns[0]]=normalized;
 });
}

function directory(path,pattern){
 return readdirSync(join(root,path),{withFileTypes:true})
  .filter(entry=>entry.isFile()&&pattern.test(entry.name)).map(entry=>path+'/'+entry.name);
}
const files=[
 ...directory('dist',/\.(?:html|js|css)$/).filter(file=>file!=='dist/qrcode-generator.js'),
 ...directory('cloudflare',/\.mjs$/),
 ...directory('cloudflare/migrations',/\.sql$/),
 ...readdirSync(root,{withFileTypes:true}).filter(entry=>entry.isFile()&&
  (/\.(?:cjs|py)$/.test(entry.name)&&!entry.name.endsWith('.test.cjs')||/^wrangler(?:\..+)?\.jsonc$/.test(entry.name))).map(entry=>entry.name)
].sort();
assert.deepEqual(Object.keys(owned).sort(),files,'Map added or removed first-party modules to workflow IDs.');

const matches=(source,pattern,index=1)=>[...source.matchAll(pattern)].map(match=>match[index]);
const sorted=values=>[...new Set(values)].sort();
const tracked=new Set();
const modules=Object.fromEntries(files.map(file=>{
 const source=read(file),workflows=owned[file].split(',');
 for(const id of workflows){
  assert.ok(expectedIds.includes(id),file+' refers to unknown workflow '+id);
  tracked.add(id);
 }
 const controls=sorted([
  ...matches(source,/(?:data-action|data-shared-form|data-shared-auth)=["']([a-z][\w-]*)["']/g),
  ...matches(source,/\b(?:(?:dyn)?action|editorialButton|commerceButton)\(\s*['"]([a-z][\w-]*)['"]/gi),
  ...matches(source,/\bhandlers\.([\w-]+)\s*=/g),
  ...matches(source,/\bhandlers\[['"]([\w-]+)['"]\]\s*=/g)
 ]);
 const screens=sorted([
  ...matches(source,/\bviews\.([\w-]+)\s*=/g),
  ...matches(source,/(?:href=["']|\bgo\(['"]|\bopen\(['"])(#[\w/-]+)/g),
  ...matches(source,/\bsection\s*===\s*['"]([\w-]+)['"]/g)
 ]);
 const api=sorted([
  ...matches(source,/\b(?:operation|action|route|pathname)\s*===\s*['"]([/\w-]+)['"]/g),
  ...matches(source,/\bsharedRequest\(\s*['"]([/\w-]+)['"]/g),
  ...matches(source,/['"]\/?(api\/[\w/-]+)['"]/g)
 ]);
 const handlers=sorted(matches(source,/(?:\.addEventListener\(\s*['"]([\w-]+)['"]|\b\.on([a-z]+)\s*=)/g,0)
  .map(hook=>hook.match(/[\w-]+(?=['"]$)/)?.[0]||hook.match(/\.on([a-z]+)\s*=$/)?.[1]).filter(Boolean));
 const resources=sorted(matches(source,/\bCREATE\s+(?:TABLE|VIEW)\s+(?:IF NOT EXISTS\s+)?([\w_]+)/gi));
 const catalogEntries=sorted([...source.matchAll(/\[\s*['"]([a-z][\w-]*)['"]\s*,\s*['"]([A-Z][^'"\n]{1,90})['"]/g)]
  .map(([,id,label])=>id+' · '+label));
 const fields=sorted([
  ...matches(source,/\bname=["']([a-zA-Z][\w-]*)["']/g),
  ...matches(source,/\b(?:input|area|list|communityForm|authForm)\(\s*['"][^'"\n]+['"],\s*['"]([\w-]+)['"]/g)
 ]);
 return [file,{workflows,sha256:createHash('sha256').update(source).digest('hex'),screens,controls,fields,catalogEntries,api,handlers,resources}];
}));
assert.deepEqual([...tracked].sort(),[...expectedIds].sort(),'Every workflow needs a source owner.');
const generated=JSON.stringify({format:1,workflows:actualIds.length,releaseStatus,modules},null,2)+'\n';
if(process.argv.includes('--update'))writeFileSync(join(root,snapshot),generated);
else assert.equal(generated===read(snapshot),true,'Surface changed. Review the affected workflow rows and run npm run parity:update.');
const sum=key=>Object.values(modules).reduce((count,module)=>count+module[key].length,0);
console.log('Parity inventory verified: '+actualIds.length+' workflows across '+files.length+
 ' modules, '+sum('screens')+' screen references, '+sum('controls')+' control references, '+sum('api')+' API references.');
for(const [environment,workflows] of Object.entries(releaseStatus)){
 const counts=Object.values(workflows);
 console.log(environment+': '+[...states].map(state=>counts.filter(value=>value===state).length+' '+state.toLowerCase()).join(', ')+'.');
}
