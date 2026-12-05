'use strict';

const assert=require('node:assert/strict');

const sites=[
 ['staging','https://netyarn-staging.dseppi.workers.dev'],
 ['production','https://www.netyarn.com']
];

async function testSite(environment,origin){
 async function get(path,status=200){
  const response=await fetch(origin+path,{signal:AbortSignal.timeout(12000),redirect:'error'});
  assert.equal(response.status,status,environment+' '+path);
  return response;
 }
 const [health,session,catalog]=await Promise.all([
  get('/api/'+environment+'/health').then(response=>response.json()),
  get('/api/shared/session').then(response=>response.json()),
  get('/api/shared/discover').then(response=>response.json()),
  get('/api/shared/admin',401),
  get('/api/shared/projects',401)
 ]);
 assert.equal(health.environment,environment);
 assert.equal(health.database,true);
 assert.equal(health.emailConfigured,true);
 assert.equal(session.environment,environment);
 assert.equal(session.account,null);
 assert.equal(session.studioAi,true);
 assert.notEqual(session.siteAdmin,true);
 assert.ok(Array.isArray(catalog.projects));
 console.log(environment+': database and email configuration, AI binding, public discovery, and guest access gates verified.');
}

Promise.allSettled(sites.map(site=>testSite(...site))).then(results=>{
 for(const [index,result] of results.entries()){
  if(result.status==='rejected'){
   process.exitCode=1;
   console.error(sites[index][0]+': '+result.reason.message);
  }
 }
});
