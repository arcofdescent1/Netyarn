'use strict';

function studioReviewKey(suggestion,index){return suggestion.id+':'+index;}
function studioTrackedChanges(p){
 const s=studioSession, suggestions=pageSuggestions(p), decisions=s.draft.reviewDecisions||[];
 if(!suggestions.length)return '';
 const canReview=s.mode==='edit'&&s.id===p.id&&canDecide(p);
 const statuses=new Map(decisions.map(item=>[studioReviewKey({id:item.id},item.index),item.decision]));
 return '<section class="studio-tracked"><h3>Suggested edits</h3>'+
  (canReview?'<p class="muted">Accepting applies the edit to this draft. Decisions are sent when you save the page revision.</p>':
   '<p class="muted">Open your own page in revision mode to decide these suggestions.</p>')+
  (canReview&&decisions.length?'<button type="button" class="button" data-action="studio-clear-decisions">Clear staged decisions</button>':'')+
  suggestions.map(suggestion=>{
   const pending=suggestion.edits.some((edit,index)=>edit.status==='Pending'&&!statuses.has(studioReviewKey(suggestion,index)));
   const ref=esc(suggestion.id);
   const controls=(index,all=false)=>'<div class="actions">'+
    action('studio-edit-decision',all?'Accept all pending':'Accept','button primary',ref+':'+index+':accept')+
    action('studio-edit-decision',all?'Reject all pending':'Reject','button',ref+':'+index+':reject')+'</div>';
   return '<article class="studio-finding" data-feedback-id="'+ref+'" tabindex="-1"><small>'+authorLink(suggestion.author)+
    ' · Proposed on revision '+esc(suggestion.version||1)+'</small>'+
    (suggestion.note?'<p>'+esc(suggestion.note)+'</p>':'')+
    (suggestion.ai?'<p><small>'+esc(suggestion.ai)+(suggestion.aiDetails?' · '+esc(suggestion.aiDetails):'')+'</small></p>':'')+
    (canReview&&pending&&suggestion.edits.length>1?controls('all',true):'')+
    suggestion.edits.map((edit,index)=>{
     const decision=statuses.get(studioReviewKey(suggestion,index));
     const status=edit.status==='Pending'&&decision?(decision==='accept'?'Accepted in draft':'Rejected in draft'):edit.status;
     return '<div class="tracked-change">'+pill(status)+'<div><del>'+esc(edit.before)+'</del></div>'+
      '<div><ins>'+esc(edit.after||'(remove text)')+'</ins></div>'+
      (canReview&&(!decision||decision==='reject'||edit.after)?action('studio-find-tracked',iconLabel('locate','Show in draft'),'button',ref+':'+index):'')+
      (canReview&&edit.status==='Pending'&&!decision?controls(index):'')+'</div>';
    }).join('')+'</article>';
  }).join('')+'</section>';
}
function resolveStudioDecisions(p,draft){
 return (draft.reviewDecisions||[]).map(record=>{
  const suggestion=pageSuggestions(p).find(item=>item.id===record.id),edit=suggestion?.edits[record.index];
  if(!canDecide(p)||!edit||edit.status!=='Pending'||!['accept','reject'].includes(record.decision)){
   throw Error('A suggestion changed after you staged it. Clear staged decisions and review the latest suggestions.');
  }
  return {suggestion,edit,decision:record.decision};
 });
}
function publishStudioDecisions(p,decisions){
 const bySuggestion=new Map();
 for(const {suggestion,edit,decision} of decisions){
  edit.status=decision==='accept'?'Accepted':'Rejected';
  if(decision==='accept')recordSuggestionAI(p,suggestion);
  if(!bySuggestion.has(suggestion))bySuggestion.set(suggestion,{accept:0,reject:0});
  bySuggestion.get(suggestion)[decision]++;
 }
 if(typeof addWritingNotice!=='function')return;
 for(const [suggestion,counts] of bySuggestion){
  const result=[counts.accept?counts.accept+' accepted':'',counts.reject?counts.reject+' rejected':''].filter(Boolean).join(', ');
  addWritingNotice('edit-decision',p,suggestion.author,'Suggested edits: '+result+'.',suggestion.id);
 }
}
function refreshStudioSuggestion(id){
 const panel=studioGet('#studio-inspector'),scroll=panel.scrollTop;
 drawInspector();
 const next=studioGet('#studio-inspector');
 next.scrollTop=scroll;
 if(id)next.querySelector('[data-feedback-id="'+CSS.escape(id)+'"]')?.focus({preventScroll:true});
}
function stageStudioDecision(value){
 if(!studioProject()||studioSession.mode!=='edit')return;
 const [id,index,decision]=value.split(':'),p=page(studioSession.id);
 if(!p||!canDecide(p)||!['accept','reject'].includes(decision))return;
 if((p.revision||1)!==studioSession.draft.baseRevision)return notify('This page has a newer published revision. Reopen it before deciding suggestions.');
 const suggestion=pageSuggestions(p).find(item=>item.id===id);
 if(!suggestion)return;
 syncStudioDraft();
 const draft=studioSession.draft, prior=draft.reviewDecisions||[];
 const choices=suggestion.edits.map((edit,index)=>({edit,index})).filter(item=>
  item.edit.status==='Pending'&&(index==='all'||Number(index)===item.index)&&!prior.some(record=>record.id===id&&record.index===item.index));
 if(!choices.length)return;
 if(decision==='accept'){
  const matches=trackedEditMatches(draft.body,choices.map(item=>item.edit));
  if(!matches)return notify('The quoted text changed, repeats, or overlaps in this draft. Review the edits individually.');
  const text=withTrackedEdits(draft.body,matches);
  const rich=typeof studioRichActive!=='undefined'&&studioRichActive,preview=studioPreviewOpen;
  studioGet('#studio-body').value=text;
  draft.body=text;
  switchStudioPreview(preview?'preview':'write');
  if(rich&&richCompatible(text))openStudioRich();
 }
 draft.reviewDecisions=[...prior,...choices.map(item=>({id,index:item.index,decision}))];
 const saved=persistStudio();
 refreshStudioSuggestion(id);
 if(saved)notify('Decision staged. Save the page revision to publish it.');
}
function showTrackedPassage(value){
 if(!studioProject()||studioSession.mode!=='edit')return;
 const [id,index]=value.split(':'),p=page(studioSession.id);
 const edit=pageSuggestions(p).find(item=>item.id===id)?.edits[Number(index)];
 if(!edit)return;
 syncStudioDraft();
 const draft=studioSession.draft;
 const accepted=draft.reviewDecisions?.some(item=>item.id===id&&item.index===Number(index)&&item.decision==='accept');
 const quote=accepted?edit.after:edit.before,matches=trackedEditMatches(draft.body,[{before:quote}]);
 if(!quote||!matches)return notify('The passage no longer has a unique match in this draft.');
 switchStudioPreview('write');
 const start=matches[0].start;
 studioGet('#studio-body').setSelectionRange(start,start+quote.length);
}

function currentCritiqueAnchor(p,critique){
 if(typeof critique!=='object'||!critique)return null;
 const candidate=critique.reanchor||critique;
 return candidate.revision===(p.revision||1)&&Array.isArray(candidate.anchor)&&
  p.body.slice(candidate.anchor[0],candidate.anchor[1])===candidate.passage?candidate:null;
}
function critiquePassageControls(p,critique,index){
 if(!critique.passage)return '';
 const ref=p.id+':'+index,link=currentCritiqueAnchor(p,critique);
 const status=link&&critique.reanchor?'Linked to revision '+link.revision:
  !link&&critique.revision!==(p.revision||1)?'On an earlier revision':'';
 return '<div class="critique-passage-controls">'+(status?'<small class="muted">'+esc(status)+'</small>':'')+
  (link&&critique.reanchor&&link.passage!==critique.passage?'<p><mark>'+esc(link.passage)+'</mark></p>':'')+
  '<div class="actions">'+action('critique-original',iconLabel('book-open','View original passage'),'button',ref)+
  (canDecide(p)&&!link&&publishable(p)?action('critique-reanchor',iconLabel('locate','Re-anchor passage'),'button',ref):'')+'</div></div>';
}
function critiqueTargetRef(ref){
 const [id,index]=ref.split(':'),p=page(id);
 const critique=p&&(state.comments[p.id]||[])[Number(index)];
 return critique&&typeof critique==='object'&&critique.passage?{p,critique}:null;
}
function showOriginalCritiquePassage(ref){
 const record=critiqueTargetRef(ref);
 if(!record)return;
 const {p,critique}=record;
 const source=(p.revision||1)===critique.revision?p.body:p.history?.find(item=>item.revision===critique.revision)?.body;
 const anchor=critique.anchor,quote=critique.passage;
 let start=Array.isArray(anchor)&&source?.slice(anchor[0],anchor[1])===quote?anchor[0]:
  source?trackedEditMatches(source,[{before:quote}])?.[0].start:undefined;
 const passage=start!==undefined&&source!==undefined?
  esc(source.slice(Math.max(0,start-180),start))+'<mark>'+esc(quote)+'</mark>'+esc(source.slice(start+quote.length,start+quote.length+180)):
  '<mark>'+esc(quote)+'</mark>';
 modal('Original passage · Revision '+critique.revision,'<p class="muted">'+esc(p.t)+'</p>'+
  '<p class="prose critique-original-passage">'+passage+'</p>'+
  (start===undefined?'<p class="muted">The critique’s original quote is shown here.</p>':''),'Done',()=>{});
}
function reanchorCritiquePassage(ref){
 const record=critiqueTargetRef(ref);
 if(!record||!canDecide(record.p)||!publishable(record.p))return;
 const {p,critique}=record,body=p.body,revision=p.revision||1,projectKey=state.projectKey;
 modal('Re-anchor to revision '+revision,
  '<p class="muted">Select the new passage in the published page below, or paste a unique quote. The original critique and quote stay available.</p>'+
  '<label>Published text<textarea id="critique-anchor-source" rows="8" readonly>'+esc(body)+'</textarea></label>'+
  textfield('Exact quote (optional)','quote'),'Link passage',form=>{
   if(state.projectKey!==projectKey||page(p.id)!==p||!canDecide(p)||!publishable(p)||(p.revision||1)!==revision||p.body!==body){
    throw Error('The page changed. Open the current revision before linking.');
   }
   const source=$('#critique-anchor-source'),quote=(form.get('quote')||'').trim();
   const match=quote?trackedEditMatches(body,[{before:quote}]):null;
   const start=quote?match?.[0].start:source.selectionStart;
   const end=quote&&start!==undefined?start+quote.length:source.selectionEnd;
   if(start===undefined||!body.slice(start,end).trim())throw Error('Select a passage, or enter a quote that appears exactly once.');
   critique.reanchor={revision,passage:body.slice(start,end),anchor:[start,end]};
   if(studioDialog.open&&studioTab==='feedback')refreshStudioSuggestion();
   notify('Passage linked to revision '+revision+'.');
  });
}
Object.assign(handlers,{
 'studio-edit-decision':stageStudioDecision,
 'studio-find-tracked':showTrackedPassage,
 'studio-clear-decisions':()=>{
  if(!studioProject()||studioSession.mode!=='edit')return;
  modal('Clear staged decisions','<p>The draft text stays as it is. Suggestions will go back to pending.</p>','Clear decisions',()=>{
   studioSession.draft.reviewDecisions=[];persistStudio();refreshStudioSuggestion();
  });
 },
 'critique-original':showOriginalCritiquePassage,
 'critique-reanchor':reanchorCritiquePassage
});
render();

function sharedReviewAnchor(critique,page,project){
 const anchor=critique.anchor;
 if(!anchor)return '';
 const latest=critique.reanchor,stale=(latest||anchor).version!==page.version;
 const renderSource=source=>'<blockquote class="prose critique-original-passage">'+esc(source.leading)+'<mark>'+esc(source.quote)+'</mark>'+esc(source.trailing)+'</blockquote>';
 return '<details class="studio-reference"><summary>Original passage · revision '+anchor.version+'</summary>'+renderSource(anchor)+'</details>'+
  (latest?'<details class="studio-reference"><summary>Relinked passage · revision '+latest.version+'</summary>'+renderSource(latest)+'</details>':'')+
  (stale&&!project.archived&&page.author===sharedAccount?.id&&page.status==='published'?
   '<details><summary>Relink this critique</summary><form data-shared-form="reanchor-critique" data-project="'+esc(project.id)+'" data-page="'+esc(page.id)+'">'+
   '<input type="hidden" name="critique" value="'+esc(critique.id)+'"><input type="hidden" name="version" value="'+page.version+'">'+
   '<label>Exact wording on revision '+page.version+'<textarea name="quote" maxlength="4000" required></textarea></label>'+
   sharedButton('Link passage','locate')+'</form></details>':'');
}
function sharedRevisionControls(project,page){
 if(!project.member||project.archived||page.status!=='published'||!['owner','steward','contributor','reviewer'].includes(project.role))return '';
 return '<div class="actions">'+(page.author===sharedAccount?.id?
  dynAction('open-shared-revision','Revise this page',project.id+'/'+page.id,'button'):
  dynAction('propose-shared-edits','Suggest edits',project.id+'/'+page.id,'button'))+'</div>';
}
function sharedSuggestionCards(project,page,studio=false){
 const items=(project.suggestions||[]).filter(item=>item.page===page.id);
 if(!items.length)return '';
 const staged=studio?studioSession.draft.reviewDecisions||[]:[];
 const allowed=studio&&studioSession.shared.editingPublished&&page.author===sharedAccount?.id;
 const pending=(item,edit)=>edit.decision==='pending'&&item.version===page.version&&!staged.some(record=>record.id===item.id&&record.index===edit.ordinal);
 const buttons=(item,index,label)=>'<div class="actions">'+dynAction('shared-edit-choice','Accept'+label,item.id+':'+index+':accept','button primary')+
  dynAction('shared-edit-choice','Reject'+label,item.id+':'+index+':reject','button')+'</div>';
 return '<section class="studio-tracked"><h3>Suggested edits</h3>'+
  (allowed&&staged.length?'<p class="muted">Staged decisions publish with your revision.</p>':'')+
  items.map(item=>'<article class="studio-finding" id="shared-suggestion-'+esc(item.id)+'" tabindex="-1"><small>'+
   sharedIdentity(item.authorName,item.authorHandle)+' · Revision '+item.version+(item.ai?' · AI-assisted':'')+'</small>'+
   (item.note?'<p>'+esc(item.note)+'</p>':'')+
   (item.version!==page.version&&item.edits.some(edit=>edit.decision==='pending')?'<p class="muted">These edits target an earlier revision.</p>':'')+
   (allowed&&item.edits.filter(edit=>pending(item,edit)).length>1?buttons(item,'all',' all pending'):'')+
   item.edits.map(edit=>{
    const choice=staged.find(record=>record.id===item.id&&record.index===edit.ordinal);
    const status=choice?(choice.decision==='accept'?'Acceptance staged':'Rejection staged'):
     edit.decision==='accept'?'Accepted':edit.decision==='reject'?'Rejected':'Pending';
    return '<div class="tracked-change">'+pill(status)+'<div><del>'+esc(edit.quote)+'</del></div><div><ins>'+
     esc(edit.replacement||'(remove text)')+'</ins></div>'+
     (allowed&&pending(item,edit)?buttons(item,edit.ordinal,''):'')+
     (allowed&&choice?dynAction('shared-edit-clear','Clear staged decision',item.id+':'+edit.ordinal,'button'):'')+'</div>';
   }).join('')+'</article>').join('')+'</section>';
}
function sharedStageEdit(value){
 const s=studioSession;
 if(!s?.shared?.editingPublished)return;
 const [id,index,decision]=value.split(':'),page=s.shared.project.pages.find(page=>page.id===s.shared.revisionOf);
 const item=s.shared.project.suggestions.find(item=>item.id===id);
 if(!item||item.version!==page.version)return notify('This suggestion targets an earlier revision.');
 const box=manuscriptEditor(),previous=s.draft.reviewDecisions||[];
 const choices=item.edits.filter(edit=>edit.decision==='pending'&&(index==='all'||edit.ordinal===Number(index))&&
  !previous.some(record=>record.id===id&&record.index===edit.ordinal));
 if(!choices.length)return;
 if(decision==='accept'){
  const changes=choices.map(edit=>{
   const first=box.value.indexOf(edit.quote);
   const unique=first>=0&&box.value.indexOf(edit.quote,first+1)===-1;
   const start=unique?first:box.value.slice(edit.start,edit.end)===edit.quote?edit.start:-1;
   return {start,end:start+edit.quote.length,text:edit.replacement};
  }).sort((a,b)=>b.start-a.start);
  if(changes.some((change,i)=>change.start<0||i&&change.end>changes[i-1].start))
   return notify('The quoted wording changed or overlaps another edit. Review the changes individually.');
  let text=box.value;
  for(const change of changes)text=text.slice(0,change.start)+change.text+text.slice(change.end);
  box.value=text;s.draft.body=text;
 }
 s.draft.reviewDecisions=[...previous,...choices.map(edit=>({id,index:edit.ordinal,decision}))];
 persistStudio();drawInspector();
 document.getElementById('shared-suggestion-'+id)?.focus({preventScroll:true});
}
async function openSharedRevision(ref){
 const [project,page]=ref.split('/');
 try{
  const {id}=await sharedRequest('project/'+project+'/open-revision',{page});
  location.hash=sharedPath(project,'edit-draft')+'/'+id;
 }catch(error){notify(error.message);}
}
async function proposeSharedEdits(ref){
 const [id,pageId]=ref.split('/');
 try{
  const {project}=await sharedRequest('project/'+id);
  const page=project.pages.find(item=>item.id===pageId&&item.status==='published');
  if(!page)return notify('This page is unavailable.');
  const pair=(index,optional)=>'<label>Exact quotation '+index+'<textarea name="quote'+index+'" maxlength="4000"'+(optional?'':' required')+'></textarea></label>'+
   '<label>Proposed replacement '+index+'<textarea name="replacement'+index+'" maxlength="6000"></textarea></label>';
  modal('Suggest edits to revision '+page.version,
   '<details><summary>Read source text</summary><pre class="prose">'+esc(page.body)+'</pre></details>'+
   '<p>Use exact wording from the page. Leave a replacement empty to suggest deleting the quotation.</p>'+pair(1,false)+
   '<details><summary>Add another edit</summary>'+pair(2,true)+'</details>'+
   area('Why you suggest these changes','note','',false)+
   '<label><input type="checkbox" name="ai"> Mark as AI-assisted</label>','Send suggested edits',async form=>{
    const edits=[1,2].flatMap(index=>{
     const quote=form.get('quote'+index);
     return quote?.trim()?[{quote,replacement:form.get('replacement'+index)||'',version:page.version}]:[];
    });
    await sharedRequest('project/'+id+'/suggest-edits',{page:page.id,edits,note:form.get('note'),ai:form.has('ai')});
    notify('Suggested edits sent to the author.');render();
   });
 }catch(error){notify(error.message);}
}
Object.assign(handlers,{
 'open-shared-revision':openSharedRevision,
 'propose-shared-edits':proposeSharedEdits,
 'shared-edit-choice':sharedStageEdit,
 'shared-edit-clear':value=>{
  const [id,index]=value.split(':'),s=studioSession;
  if(!s?.shared?.editingPublished)return;
  modal('Clear staged decision','<p>The manuscript stays as edited. The suggested edit returns to pending.</p>','Clear decision',()=>{
   s.draft.reviewDecisions=(s.draft.reviewDecisions||[]).filter(record=>record.id!==id||record.index!==Number(index));
   persistStudio();drawInspector();
  });
 }
});
