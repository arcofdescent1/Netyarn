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
 const [health,session,catalog,projects,writers,facets,home]=await Promise.all([
  get('/api/'+environment+'/health').then(response=>response.json()),
  get('/api/shared/session').then(response=>response.json()),
  get('/api/shared/discover').then(response=>response.json()),
  get('/api/shared/discovery/catalog').then(response=>response.json()),
  get('/api/shared/discovery/catalog?mode=writers').then(response=>response.json()),
  get('/api/shared/discovery/facets').then(response=>response.json()),
  get('/').then(response=>response.text()),
  get('/api/shared/discovery/library',401),
  get('/api/shared/community',401),
  get('/api/shared/community/forum',401),
  get('/api/shared/community-notifications',401),
  get('/api/shared/activity-notices',401),
  get('/api/shared/chat-inbox',401),
  get('/api/shared/chat-unread',401),
  get('/api/shared/email-preferences',401),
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
 assert.ok(Array.isArray(projects.items)&&Number.isSafeInteger(projects.total));
 assert.ok(Array.isArray(writers.items)&&Number.isSafeInteger(writers.total));
 assert.ok(facets.facets&&typeof facets.facets==='object');
 assert.match(home,/shared-discovery\.js/);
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
