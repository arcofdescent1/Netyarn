import workshop from './staging.mjs';

export default {
 async fetch(request,env){
  const {pathname}=new URL(request.url);
  if(pathname==='/api/production/health'&&request.method==='GET'){
   try{
    await env.DB.prepare('SELECT id FROM accounts LIMIT 1').first();
    return Response.json({environment:'production',database:true,
     emailConfigured:Boolean(env.RESEND_API_KEY&&env.RESEND_FROM&&env.CODE_SECRET)},
     {headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
   }catch{
    return Response.json({environment:'production',database:false},{status:503,headers:{'Cache-Control':'no-store'}});
   }
  }
  return workshop.fetch(request,env);
 },
 scheduled(event,env){return workshop.scheduled(event,env);}
};
