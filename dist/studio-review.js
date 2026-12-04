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
