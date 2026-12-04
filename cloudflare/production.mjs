const headers={
 'Cache-Control':'no-store',
 'X-Robots-Tag':'noindex',
 'X-Content-Type-Options':'nosniff',
 'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"
};
const page=`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Netyarn</title>
<style>body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#f6f5f0;color:#202b25;font:1.05rem/1.6 system-ui,sans-serif}
main{margin:1rem;padding:clamp(1.5rem,6vw,4rem);max-width:35rem;background:#fffefa;border:1px solid #dce3da;border-radius:1.25rem}
h1{font:700 clamp(3rem,9vw,5rem)/1 Georgia,serif;margin:0 0 1.5rem;color:#245b47}p{margin:0}</style>
</head><body><main><h1>Netyarn</h1><p>The writing workshop is getting ready for its first members.</p></main></body></html>`;

export default {
 async fetch(request,env){
  const {pathname}=new URL(request.url);
  if(pathname==='/api/production/health'&&request.method==='GET'){
   try{
    await env.DB.prepare('SELECT id FROM accounts LIMIT 1').first();
    return Response.json({environment:'production',launch:'closed',database:true},{headers});
   }catch{
    return Response.json({environment:'production',launch:'closed',database:false},{status:503,headers});
   }
  }
  if(pathname==='/'&&['GET','HEAD'].includes(request.method)){
   return new Response(request.method==='HEAD'?null:page,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
  }
  if(pathname.startsWith('/api/'))return Response.json({error:'Netyarn production accounts are not open yet.'},{status:503,headers});
  return new Response('Page unavailable',{status:404,headers});
 }
};
