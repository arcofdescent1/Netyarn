'use strict';

function downloadLocalWorkspace(){
 const payload={type:'netyarn-local-workspace',version:1,exportedAt:new Date().toISOString(),state};
 const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
 const link=document.createElement('a');
 link.href=url;link.download='netyarn-local-workspace.json';
 document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function localStorageSettings(){
 if(dialog.open)dialog.close();
 const size=new TextEncoder().encode(JSON.stringify(state)).byteLength;
 modal('Local storage',
  '<p>This browser holds about '+new Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(size/1024)+' KB of Netyarn workspace data.</p>'+
  '<p class="muted">Use Writing Studio’s recovery files to restore an individual draft. This workspace download contains local projects, drafts, and settings. It does not include files held by the local server.</p>'+
  '<div class="actions">'+action('download-local-workspace',iconLabel('save','Download workspace data'))+
  (typeof isSharedLocation==='function'&&!sharedServiceMissing?sharedAction('#shared','Open Shared Workshop','users'):'')+'</div>',
  'Done',()=>{});
 $('#fields a[href="#shared"]')?.addEventListener('click',()=>dialog.close());
}
Object.assign(handlers,{membership:localStorageSettings,'download-local-workspace':downloadLocalWorkspace});
