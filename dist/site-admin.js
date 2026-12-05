'use strict';

const adminDecisionLabels={resolve:'Mark resolved',reopen:'Reopen',dismiss:'Dismiss report',hide:'Hide reported content',restore:'Restore reported content'};
const adminKindLabels={message:'Chat message',page:'Story page',image:'Illustration',critique:'Critique',account:'Account help',privacy:'Privacy',safety:'Safety',copyright:'Copyright',accessibility:'Accessibility',feedback:'Feedback'};
const adminFilter={category:'all',state:'open'};
const adminDate=timestamp=>new Date(timestamp).toLocaleString();
const adminHref=(category,id)=>'#shared/admin'+(id?'/'+category+'/'+id:'');
function adminQueueView({items,counts}){
 const count=category=>counts.find(item=>item.category===category)?.count||0;
 const tabs=[['all','All requests',count('support')+count('report')],['report','Moderation',count('report')],['support','Support',count('support')]];
 return sharedShell('Admin inbox','Review member reports and support requests.', 
  '<div class="admin-toolbar"><nav aria-label="Admin inbox categories">'+tabs.map(([id,label,total])=>
   '<button type="button" class="button" data-action="admin-category" data-id="'+id+'" aria-pressed="'+(id===adminFilter.category)+'">'+
   iconLabel(id==='report'?'flag':id==='support'?'message-square':'mail',label)+' <span class="pill">'+total+'</span></button>').join('')+
  '</nav><label>Show <select id="admin-state">'+['open','closed','all'].map(state=>'<option value="'+state+'"'+(state===adminFilter.state?' selected':'')+'>'+esc(state==='all'?'All statuses':state==='open'?'Open':'Closed')+'</option>').join('')+
  '</select></label></div><section class="panel admin-messages" aria-label="Admin messages">'+
  (items.length?items.map(item=>'<a class="admin-message" href="'+adminHref(item.category,item.id)+'">'+lucideIcon(item.category==='report'?'flag':'message-square')+
   '<span><strong>'+esc(adminKindLabels[item.kind])+(item.project?' · '+esc(item.project):'')+'</strong><small>'+esc(item.category==='report'?'@'+item.sender:item.sender)+'</small></span>'+
   '<span class="admin-message-meta"><small>'+esc(adminDate(item.received))+'</small><span class="pill">'+(item.decision==='reopen'?'Open':'Closed')+'</span></span></a>').join(''):
   '<p class="muted">No '+esc(adminFilter.state==='all'?'matching':adminFilter.state)+' requests.</p>')+'</section>');
}
function adminItemView(category,{item,events}){
 const support=category==='support',open=item.decision==='reopen';
 const decisions=support?(open?['resolve']:['reopen']):
  [...(open?['dismiss',...(!item.hidden?['hide']:[])]:['reopen']),...(item.hidden?['restore']:[])];
 const allowedUrl=/^https?:\/\//i.test(item.url||'');
 const allowedImage=/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/i.test(item.image||'');
 return sharedShell(adminKindLabels[item.kind]||'Admin request','',
  sharedAction(adminHref(),'Back to admin inbox','chevron-left')+
  '<div class="admin-item"><article class="panel"><p class="report-meta">'+(open?'Open':'Closed')+' · '+esc(adminDate(item.received))+'</p>'+
  '<h2>'+esc(support?'Message from '+item.sender:item.kind==='message'?'Reported chat message':item.project_title+' · '+item.page_title)+'</h2>'+
  '<p class="admin-message-body">'+esc(support?item.message:item.reason)+'</p>'+
  (allowedUrl?'<p><a href="'+esc(item.url)+'" rel="noopener noreferrer" target="_blank">'+iconLabel('external-link','Open reported link')+'</a></p>':'')+
  (!support?'<details><summary>Review reported content</summary><p class="muted">By '+esc(item.author_name)+' (@'+esc(item.author_handle)+') · Reported by @'+esc(item.sender)+'</p>'+
   (allowedImage?'<img class="attachment" src="'+esc(item.image)+'" alt="Reported illustration">':'')+
   '<div class="admin-message-body">'+esc(item.body)+'</div></details>':'<a class="button" href="mailto:'+esc(encodeURIComponent(item.sender))+'">'+iconLabel('mail','Reply by email')+'</a>')+
  '<p><small>Reference '+esc(item.id)+'</small></p></article>'+
  '<aside class="panel"><h2>Decision</h2>'+
  '<form data-shared-form="site-admin-decision" data-category="'+esc(category)+'" data-case-id="'+esc(item.id)+'">'+
  '<input type="hidden" name="lastEvent" value="'+esc(events[0]?.id||'')+'">'+
  '<label>Action<select name="decision">'+decisions.map(action=>'<option value="'+action+'">'+esc(adminDecisionLabels[action])+'</option>').join('')+'</select></label>'+
  '<label>Reason or resolution note<textarea name="reason" required maxlength="2000"></textarea></label>'+
  sharedButton('Record decision','shield-check')+'</form><h3>History</h3>'+
  (events.length?events.map(event=>'<div class="row"><strong>'+esc(adminDecisionLabels[event.decision])+'</strong><p class="admin-message-body">'+esc(event.reason)+'</p>'+
   '<small>'+esc(event.handle?'@'+event.handle+' · ':'')+esc(adminDate(event.created))+'</small></div>').join(''):'<p class="muted">No decisions recorded.</p>')+
  '</aside></div>');
}
async function renderSiteAdmin(view,current,category,id){
 const query=new URLSearchParams(adminFilter);
 const result=await sharedRequest('admin'+(category?'/'+encodeURIComponent(category)+'/'+encodeURIComponent(id):'?'+query));
 if(current!==sharedRenderId)return;
 view.innerHTML=category?adminItemView(category,result):adminQueueView(result);
}
function hostedSiteReport(project,page,critique){
 if(!sharedStaging)return '';
 if(!sharedAccount)return sharedAction('#info/help/safety','Report a concern','flag','button');
 if((critique||page).author===sharedAccount.id)return '';
 const label=critique?'Report critique':'Report content';
 return '<details class="site-report"><summary>'+iconLabel('flag',label)+'</summary>'+
  '<form data-shared-form="site-report" data-project="'+esc(project.id)+'" data-page="'+esc(page.id)+'">'+
  (critique?'<input type="hidden" name="critique" value="'+esc(critique.id)+'"><input type="hidden" name="kind" value="critique">':
   list('Content','kind',page.image?['Page','Illustration']:['Page']))+
  '<label>Reason<textarea name="reason" required maxlength="2000"></textarea></label>'+sharedButton('Send report','flag')+
  '<p role="status" data-site-report-result></p></form></details>';
}
handlers['admin-category']=category=>{adminFilter.category=category;render();};
document.addEventListener('change',event=>{
 if(event.target.id==='admin-state'){adminFilter.state=event.target.value;render();}
});
