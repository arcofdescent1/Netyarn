'use strict';

const studioDialog=$('#writing-studio');
const studioTabs=[['context','Story context','git-branch'],['feedback','Critique','message-square'],['checks','Editing checks','check'],['assistant','NetyarnAI','sparkles'],['versions','Versions','book-copy']];
state.studioDrafts??={};
state.studioPrefs??={goal:0,size:19,model:'qwen3:4b'};
let studioSession=null, studioTab='context', studioFocus=false, studioPreviewOpen=false, studioTimer;
let studioFindings=[],studioResult=null,studioRequest=null,studioConnection='';
const studioGet=selector=>studioDialog.querySelector(selector);
const studioProject=()=>studioSession?.projectKey===state.projectKey;
const studioDraftKey=(mode,id)=>state.projectKey+':'+mode+':'+id;
const studioWords=text=>(text.trim().match(/[\p{L}\p{N}]+(?:[’'-][\p{L}\p{N}]+)*/gu)||[]).length;
function studioEditButton(p){
 return p.a===state.profile.name?dynAction('studio-edit','Edit this page',p.id,'button primary'):'';
}
function studioOpen(mode,id){
 const p=page(id)||active();
 if(mode==='continue'&&!canProceed(p))return notify('This page is closed to new continuations.');
 if(mode==='edit'&&p.a!==state.profile.name)return notify('The author can edit this page.');
 if(mode==='revise'&&(p.a!==state.profile.name||!page(p.p)||!canProceed(page(p.p))))return notify('This draft is unavailable for revision.');
 const key=studioDraftKey(mode,p.id), parent=mode==='continue'?p:page(p.p);
 const fallback=mode==='continue'?(state.drafts[p.id]||{}):p;
 const draft=state.studioDrafts[key]||{title:p.tag==='Draft seed'?'':fallback.t||'',body:fallback.body||'',subtitle:fallback.subtitle||'',teaser:fallback.teaser||'',baseRevision:p.revision||1,versions:[],aiUsed:false};
 studioSession={projectKey:state.projectKey,mode,id:p.id,parentId:parent?.id,key,shareContext:true,draft:{...draft,versions:[...(draft.versions||[])]},trigger:document.activeElement};
 launchStudio();
}
function launchStudio(){
 studioTab='context';studioFocus=false;studioPreviewOpen=false;studioResult=null;studioFindings=[];
 drawStudio();
 studioDialog.showModal();
 mountStudioLightbulb();
 if(typeof openStudioRich==='function'&&richCompatible(studioSession.draft.body)&&!state.studioPrefs.typewriter)openStudioRich();
 else studioGet('#studio-body')?.focus();
}
function studioTitle(){return studioSession.shared?.project.title||state.title;}
function studioPath(){
 const s=studioSession;
 return s.shared?s.shared.path:trail(page(s.parentId)||page(s.id));
}
function drawStudio(){
 const s=studioSession;
 const firstPage=s.shared?s.shared.starter:page(s.id).tag==='Draft seed';
 const modeTitle=firstPage?'First-page draft':{continue:'Continuation draft',edit:'Page revision',revise:'Submission revision'}[s.mode];
 const route=studioPath();
 studioDialog.classList.toggle('studio-focus',studioFocus);
 studioDialog.innerHTML='<header class="studio-top"><div class="studio-brand">'+lucideIcon('book-open')+'<div><h2 id="studio-heading">Writing Studio</h2><small>'+esc(studioTitle())+'</small></div></div>'+
  '<div class="actions">'+action('studio-focus',iconLabel(studioFocus?'minimize':'maximize',studioFocus?'Exit focus':'Focus mode'))+
  action('studio-save',iconLabel('save','Save draft'))+action('studio-submit',iconLabel('check',firstPage?'Review first page':s.mode==='edit'?'Review revision':'Review submission'),'button primary')+
  '<button type="button" class="button studio-recovery-shortcut" data-action="studio-recovery-download"'+(s.storageFull?'':' hidden')+'>'+iconLabel('save','Download recovery copy')+'</button>'+
  (s.shared?'<button type="button" class="button" id="shared-studio-conflict" data-action="shared-studio-conflict" hidden>Review save conflict</button>':'')+
  '<button class="button studio-close" data-action="studio-close" title="Return to story map" aria-label="Close writing studio">'+lucideIcon('x')+'</button></div></header>'+
  '<nav class="studio-route" aria-label="Writing path">'+lucideIcon('git-branch')+route.map(x=>dynAction('studio-reference-page',x.t,x.id,'studio-crumb')).join(lucideIcon('chevron-right'))+
  lucideIcon('chevron-right')+'<strong>This draft</strong></nav>'+
  '<div class="studio-layout"><aside class="studio-sidebar studio-library"><div class="studio-section-heading"><h3>Story desk</h3></div>'+
  (!s.shared&&state.projectKey==='lighthouse'&&!state.coverHidden?'<div class="studio-library-cover"><img src="cover.png" alt=""></div>':'')+
  '<div class="studio-library-scroll"><section class="studio-path"><h4>Along this branch</h4><ol>'+
  route.map((x,i)=>'<li><button class="studio-path-page" data-action="studio-reference-page" data-id="'+x.id+'">'+
   lucideIcon(i?'book-open':'git-fork')+'<span><strong>'+esc(x.t)+'</strong><small>'+esc(i?x.a:'Story seed')+'</small></span></button></li>').join('')+
  '<li class="studio-path-current">'+lucideIcon('pencil')+'<span><strong id="studio-current-title">'+esc(s.draft.title.trim()||'Untitled page')+'</strong><small>'+modeTitle+'</small></span></li></ol></section>'+
  '<section class="studio-goal"><div><h4>Word goal</h4>'+action('studio-preferences',iconLabel('sliders-horizontal','Set goal'),'button')+'</div><progress id="studio-progress" aria-label="Word goal progress" hidden></progress><p id="studio-goal-summary"></p></section></div></aside>'+
  '<section class="studio-paper"><div class="studio-edit-bar" aria-label="Manuscript actions"><div class="studio-view-switch">'+
  '<button type="button" data-action="studio-preview-switch" data-id="write" aria-pressed="true">'+iconLabel('pencil','Markdown')+'</button>'+
  '<button type="button" data-action="studio-rich" aria-pressed="false">'+iconLabel('file-pen-line','Rich text')+'</button>'+
  '<button type="button" data-action="studio-preview-switch" data-id="preview" aria-pressed="false">'+iconLabel('book-open','Preview')+'</button></div>'+
  '<div class="studio-edit-actions">'+action('studio-find',iconLabel('search','Find & replace'))+action('studio-scene-break',iconLabel('asterisk','Scene break'))+
  (typeof speechStudioControls==='function'?speechStudioControls():'')+'</div></div>'+
  (typeof studioFormatBar==='function'?studioFormatBar():'')+
  '<div class="studio-manuscript"><div class="studio-inputs"><label class="studio-visually-hidden" for="studio-title">Page title</label><input id="studio-title" autocomplete="off" placeholder="Untitled page" maxlength="180" value="'+esc(s.draft.title)+'">'+
  '<label class="studio-visually-hidden" for="studio-body">Manuscript</label><textarea id="studio-body" spellcheck="true" style="font-size:'+Number(state.studioPrefs.size)+'px" placeholder="Write the next line…">'+esc(s.draft.body)+'</textarea></div>'+
  '<article id="studio-preview" class="studio-reading-preview" hidden></article>'+
  '<div class="studio-rich-surface" hidden><label class="studio-visually-hidden" for="studio-rich-title">Page title</label><input id="studio-rich-title" maxlength="180" placeholder="Untitled page">'+
  '<div id="studio-rich-body" class="manuscript-rendered" role="textbox" aria-label="Rich text manuscript" aria-multiline="true" contenteditable="true" spellcheck="true"></div></div></div>'+
  '<div class="studio-footer"><span id="studio-count"></span><span id="studio-chars"></span><span id="studio-read-time"></span><span id="studio-save-state" role="status"></span>'+
  studioLightbulbMarkup()+action('studio-preferences',iconLabel('sliders-horizontal','Writing settings'))+'</div></section>'+
  '<aside class="studio-sidebar studio-inspector-panel"><div class="studio-section-heading"><h3>Inspector</h3></div><nav class="studio-tabs" aria-label="Writing tools">'+studioTabs.map(([key,label,icon])=>
   '<button data-action="studio-tab" data-id="'+key+'" aria-pressed="'+(studioTab===key)+'" title="'+esc(label)+'">'+iconLabel(icon,esc(label))+'</button>').join('')+'</nav><div id="studio-inspector"></div></aside></div>';
 studioGet('#studio-body').addEventListener('input',scheduleStudioSave);
 studioGet('#studio-title').addEventListener('input',scheduleStudioSave);
 if(typeof bindStudioFormatting==='function')bindStudioFormatting();
 drawInspector();updateStudioFooter();
}
function syncStudioDraft(){
 if(!studioSession)return;
 const title=studioGet('#studio-title'), body=studioGet('#studio-body');
 if(title&&body){
  studioSession.draft.title=title.value;
  studioSession.draft.body=body.value;
 }
}
function updateStudioFooter(){
 const count=studioWords(studioSession.draft.body), goal=Number(state.studioPrefs.goal)||0;
 studioGet('#studio-count').textContent=count+' '+(count===1?'word':'words');
 studioGet('#studio-chars').textContent=studioSession.draft.body.length+' characters';
 studioGet('#studio-read-time').textContent=count?Math.max(1,Math.ceil(count/220))+' min read':'';
 studioGet('#studio-current-title').textContent=studioSession.draft.title.trim()||'Untitled page';
 const progress=studioGet('#studio-progress');
 progress.hidden=!goal;progress.max=goal||1;progress.value=Math.min(count,goal);
 studioGet('#studio-goal-summary').textContent=goal?count+' of '+goal+' words':'Set a target for this draft.';
 studioGet('#studio-save-state').textContent=studioSession.saveState||'Local draft';
 const recovery=studioGet('.studio-recovery-shortcut');
 if(recovery)recovery.hidden=!studioSession.storageFull;
 if(typeof refreshStudioOutline==='function')refreshStudioOutline();
}
function persistStudio(){
 clearTimeout(studioTimer);
 if(!studioSession)return;
 if(studioSession.shared)return persistSharedStudio();
 syncStudioDraft();
 const data=structuredClone(studioSession.draft);
 const next={...state.studioDrafts,[studioSession.key]:data};
 try {localStorage.setItem('net-yarn-v1',JSON.stringify({...state,studioDrafts:next}));}
 catch {studioSession.storageFull=true;studioSession.saveState='Storage full · download a recovery copy';updateStudioFooter();return false;}
 state.studioDrafts=next;
 studioSession.storageFull=false;
 studioSession.saveState='Saved on this device';
 updateStudioFooter();
 return true;
}
function scheduleStudioSave(){
 resetStudioPause();
 syncStudioDraft();
 clearTimeout(studioTimer);
 if(studioSession.shared?.conflict){
  sharedStudioStatus(studioSession,'Another version was saved · review conflict');
  return;
 }
 studioSession.saveState='Saving…';updateStudioFooter();
 studioTimer=setTimeout(persistStudio,420);
}
function studioContext(){
 if(studioSession.shared)return sharedStudioContext();
 const s=studioSession,p=page(s.parentId)||page(s.id);
 const last=p.body.trim().split(/\n\s*\n/).at(-1)||'';
 return '<div class="studio-scene-card"><small>'+esc(s.mode==='continue'?'PREVIOUS PAGE':'PATH REFERENCE')+'</small><h3>'+esc(p.t)+'</h3><blockquote>'+esc(last.slice(-410))+'</blockquote>'+
  action('studio-reference-page',iconLabel('book-open','Read the page'),'button',p.id)+'</div>'+branchContext(p,false)+
  '<div class="studio-assist-card"><div>'+lucideIcon('sparkles')+'<strong>NetyarnAI</strong></div><p>Explore what could happen next, check this branch’s continuity, or revise a passage.</p>'+
  action('studio-tab','Open NetyarnAI','button','assistant')+'</div>'+
  '<details class="studio-reference"><summary>'+lucideIcon('pencil')+' Private draft notes</summary><label>Notes<textarea id="studio-notes" rows="4" placeholder="Questions, reminders, or a line to use later">'+esc(s.draft.notes||'')+'</textarea></label></details>';
}
function studioFeedback(){
 if(studioSession.shared)return sharedStudioFeedback();
 const s=studioSession, pageToReview=page(s.mode==='continue'?s.parentId:s.id);
 return '<h3>Critique on '+esc(pageToReview.t)+'</h3>'+
  '<p class="muted">Read the feedback alongside your draft.</p>'+
  (pageToReview.revisionNote?'<p class="note">'+esc(pageToReview.revisionNote)+'</p>':'')+
  (comments(pageToReview)||'<p class="muted">No critiques yet.</p>')+
  (typeof studioTrackedChanges==='function'?studioTrackedChanges(pageToReview):'');
}
function studioChecks(text){
 const findings=[];
 const typos={teh:'the',recieve:'receive',seperate:'separate',definately:'definitely',occured:'occurred',writting:'writing',thier:'their'};
 for(const match of text.matchAll(/\b[a-z]+\b/gi)){
  const fix=typos[match[0].toLowerCase()];
  if(fix)findings.push({at:match.index,source:match[0],replacement:/^[A-Z]/.test(match[0])?fix[0].toUpperCase()+fix.slice(1):fix,note:'Possible spelling error'});
 }
 for(const match of text.matchAll(/\b([a-z]+) +\1\b/gi)){
  findings.push({at:match.index,source:match[0],replacement:match[1],note:'Repeated word'});
 }
 for(const match of text.matchAll(/[^.!?\n]+[.!?]?/g)){
  if(studioWords(match[0])>=38)findings.push({at:match.index,source:match[0],note:'Long sentence. Check whether the rhythm works here.'});
 }
 return findings.sort((a,b)=>a.at-b.at).slice(0,24);
}
function renderStudioChecks(){
 return editorialControls()+'<details class="studio-reference"'+(studioFindings.length?' open':'')+'><summary>Quick copy check</summary><p class="muted">Browser spellcheck is on. This basic check runs without the model.</p>'+
  action('studio-run-checks',iconLabel('check','Run copy check'),'button primary')+
  studioFindings.map((f,i)=>'<div class="studio-finding"><strong>'+esc(f.note)+'</strong><p>'+esc(f.source.trim())+'</p><div class="actions">'+
  dynAction('studio-reveal-check','Find in draft',i)+(f.replacement?dynAction('studio-apply-check','Use “'+f.replacement+'”',i):'')+'</div></div>').join('')+'</details>';
}
function studioVersions(){
 if(studioSession.shared)return sharedStudioVersions();
 const versions=studioSession.draft.versions;
 return '<h3>Draft versions</h3><p class="muted">Save a checkpoint of the manuscript, details, and private notes.</p>'+
  '<div class="actions">'+action('studio-snapshot',iconLabel('save','Save snapshot'),'button primary')+
  action('studio-recovery-download','Download recovery copy')+action('studio-recovery-import','Restore from file')+'</div>'+
  '<p class="muted">Recovery files include private notes. Store them somewhere you trust.</p>'+
  (versions.length?versions.map((v,i)=>'<div class="row"><strong>'+esc(v.label)+'</strong><p class="muted">'+studioWords(checkpointFields(v).body||'')+' words</p>'+
  '<div class="actions">'+dynAction('studio-compare','Compare',i)+dynAction('studio-restore','Restore copy',i)+'</div></div>').reverse().join(''):'<p class="muted">No snapshots yet.</p>');
}
function drawInspector(){
 const area=studioGet('#studio-inspector');
 if(!area)return;
 area.innerHTML={context:studioContext,feedback:studioFeedback,checks:renderStudioChecks,assistant:renderStudioAssistant,versions:studioVersions,
  outline:()=>studioOutlineView(),scraps:()=>studioScrapsView(),transcripts:()=>transcriptStudioPane()}[studioTab]();
 const notes=studioGet('#studio-notes');
 notes?.addEventListener('input',()=>{studioSession.draft.notes=notes.value;scheduleStudioSave();});
 if(studioSession.shared)bindSharedStudioDetails(area);
 if(typeof bindNetyarnControls==='function')bindNetyarnControls();
 if(studioTab==='transcripts'&&typeof refreshTranscriptControls==='function')refreshTranscriptControls();
 if(studioTab==='checks')refreshEditorialChecks();
}
function setStudioTab(key){
 if(studioTab==='assistant'&&typeof syncAiForm==='function')syncAiForm();
 studioTab=key;
 studioDialog.querySelectorAll('.studio-tabs button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.id===key)));
 drawInspector();
}
function switchStudioPreview(mode){
 resetStudioPause();
 if(typeof finishStudioRich==='function')finishStudioRich();
 syncStudioDraft();
 const preview=studioGet('#studio-preview');
 studioPreviewOpen=mode==='preview';
 studioGet('.studio-inputs').hidden=studioPreviewOpen;
 preview.hidden=!studioPreviewOpen;
 const formatBar=studioGet('.studio-format-bar');
 if(formatBar)formatBar.hidden=studioPreviewOpen;
 studioDialog.querySelectorAll('[data-action="studio-preview-switch"]').forEach(button=>
  button.setAttribute('aria-pressed',String(button.dataset.id===mode)));
 if(studioPreviewOpen){
  preview.innerHTML='<h1>'+esc(studioSession.draft.title.trim()||'Untitled page')+'</h1>'+
   (studioSession.draft.subtitle?'<p class="manuscript-subtitle">'+esc(studioSession.draft.subtitle)+'</p>':'')+
   (studioSession.draft.body.trim()?'<div class="manuscript-rendered">'+manuscriptHtml(studioSession.draft.body,'studio-preview')+'</div>':'<p class="muted">Your manuscript preview will appear here once you start writing.</p>')+
   (studioSession.draft.image?'<img class="attachment" src="'+esc(studioSession.draft.image)+'" alt="'+esc(studioSession.draft.alt||'')+'">':'');
  preview.tabIndex=0;preview.focus({preventScroll:true});
 }else studioGet('#studio-body').focus({preventScroll:true});
}
function showStudioReference(id){
 const p=studioPath().find(item=>String(item.id)===String(id));
 if(!p)return;
 setStudioTab('context');
 const inspector=studioGet('#studio-inspector');
 inspector.innerHTML='<div class="studio-reference-reading">'+action('studio-tab',iconLabel('chevron-left','Back to context'),'button','context')+
  '<h3>'+esc(p.t)+'</h3><p class="muted">By '+(studioSession.shared?esc(p.a):authorLink(p.a))+'</p>'+renderedManuscript(p,'studio-reference')+'</div>';
 inspector.scrollTop=0;
}
function studioSceneBreak(){
 if(studioPreviewOpen||(typeof studioRichActive!=='undefined'&&studioRichActive))switchStudioPreview('write');
 const box=studioGet('#studio-body'), at=box.selectionEnd;
 const prefix=box.value.slice(0,at),suffix=box.value.slice(at);
 box.setRangeText((prefix&&!prefix.endsWith('\n\n')?'\n\n':'')+'* * *'+(suffix.startsWith('\n\n')?'':'\n\n'),at,at,'end');
 persistStudio();box.focus();
}
function studioFind(){
 if(studioPreviewOpen||(typeof studioRichActive!=='undefined'&&studioRichActive))switchStudioPreview('write');
 const box=studioGet('#studio-body'), from=box.selectionEnd, selected=box.value.slice(box.selectionStart,from);
 modal('Find & replace',input('Find','query',selected.includes('\n')?'':selected)+textfield('Replace with','replacement')+
  list('Action','operation',['Find next','Replace next match']),'Apply',f=>{
   const query=f.get('query');
   if(!query)throw Error('Enter text to find.');
   const text=box.value.toLowerCase(), needle=query.toLowerCase(), forward=text.indexOf(needle,from), at=forward<0?text.indexOf(needle):forward;
   if(at<0)throw Error('No matching text in this draft.');
   if(f.get('operation')==='Replace next match'){
    box.setRangeText(f.get('replacement'),at,at+query.length,'select');
    persistStudio();
   }else box.setSelectionRange(at,at+query.length);
   requestAnimationFrame(()=>box.focus({preventScroll:true}));
  });
}
const localStudioOrigin='http://127.0.0.1:4189';
const qwenApi='/api/qwen';
const hasLocalBridge=()=>location.origin===localStudioOrigin;
function studioSelection(){
 const box=studioGet('#studio-body');
 if(typeof studioRichActive!=='undefined'&&studioRichActive)return {start:0,end:0,selected:'',body:box.value};
 return {start:box.selectionStart,end:box.selectionEnd,selected:box.value.slice(box.selectionStart,box.selectionEnd),body:box.value};
}
function assistantContext(){
 if(studioSession.shared)return sharedStudioAiContext();
 const parent=page(studioSession.parentId)||page(studioSession.id);
 const chain=trail(parent);
 const ancestors=[...new Map([chain[0],...chain.slice(-3)].map(p=>[p.id,p])).values()];
 const notes=contextFacts(parent).map(x=>x.title+': '+x.facts.slice(0,500));
 const projectNotes=state.continuityFacts?.[state.projectKey];
 const rules=state.branchBriefs[refKey(parent.id)];
 return [
  'Project: '+state.title+' | '+state.genre+' | intended readers: '+state.age,
  state.summary?'Premise: '+state.summary.slice(0,500):'',
  'Current path, seed first: '+chain.map(p=>p.t).join(' → ').slice(0,900),
  rules?.prompt?'Steward’s prompt: '+rules.prompt.slice(0,500):'',
  rules?.rules?'Character and viewpoint boundaries: '+rules.rules.slice(0,500):'',
  projectNotes?'Project continuity notes: '+projectNotes.slice(0,700):'',
  notes.length?'Facts on this path: '+notes.join('\n').slice(0,1100):'',
  'Prior scene excerpts, from this path only:',
  ...ancestors.filter(p=>studioSession.mode==='continue'||p.id!==studioSession.id).map(p=>
   p.t+' (revision '+(p.revision||1)+'): '+(p.body.length>620?p.body.slice(0,230)+' … '+p.body.slice(-380):p.body))
 ].filter(Boolean).join('\n');
}
async function checkLocalQwen(){
 if(!hasLocalBridge())return;
 const output=studioGet('#studio-connection');
 const show=message=>{studioConnection=message;const label=studioGet('#studio-connection');if(label)label.textContent=message;};
 if(output)show('Checking…');
 try{
  const response=await fetch(qwenApi+'/status');
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'The local runtime is unavailable.');
  show(result.models.includes(state.studioPrefs.model)?'Ready · '+state.studioPrefs.model:
   'Installed: '+(result.models.join(', ')||'no local Qwen3 base models')+'. Select the model in Writing settings.');
 }catch(error){show(error.message);}
}
function showStudioResult(label,text){
 studioResult={label,text};
 if(studioTab==='assistant')drawInspector();
}
function useCopyCheck(index,apply){
 if(typeof studioRichActive!=='undefined'&&studioRichActive)switchStudioPreview('write');
 const f=studioFindings[Number(index)],box=studioGet('#studio-body');
 if(!f||box.value.slice(f.at,f.at+f.source.length)!==f.source)return notify('Run the copy check again for the current draft.');
 if(apply&&f.replacement){box.setRangeText(f.replacement,f.at,f.at+f.source.length,'select');persistStudio();studioFindings=studioChecks(box.value);drawInspector();}
 else box.setSelectionRange(f.at,f.at+f.source.length);
 box.focus();
}
function studioPreferences(){
 modal('Writing settings',list('Manuscript text size','size',['17','19','21','23'],String(state.studioPrefs.size))+
  list('Page tone','tone',['Match profile','Paper','Sepia','Dark'],state.studioPrefs.tone||'Match profile')+
  list('Manuscript font','font',['Georgia','System sans','Monospace'],state.studioPrefs.font||'Georgia')+
  list('Line spacing','spacing',['Compact','Comfortable','Open'],state.studioPrefs.spacing||'Comfortable')+
  list('Page width','width',['Narrow','Standard','Wide'],state.studioPrefs.width||'Standard')+
 '<label>Word goal (optional)<input name="goal" type="number" min="0" max="100000" value="'+Number(state.studioPrefs.goal||0)+'"></label>'+
 '<label><input type="checkbox" name="creativeHints"'+(state.studioPrefs.creativeHints!==false?' checked':'')+'> Light up the Studio bulb after a long pause</label>'+
 input('Installed Ollama model tag','model',state.studioPrefs.model)+
  '<p class="muted">Use an installed local Qwen3 base tag, such as qwen3:4b. The local studio relays requests to Ollama on this device.</p>','Save settings',f=>{
  const model=f.get('model').trim(),size=Number(f.get('size')),goal=Number(f.get('goal'));
  if(!/^qwen3:(?:0\.6b|1\.7b|4b|8b|14b|30b|32b|235b)$/.test(model))throw Error('Enter an installed local Qwen3 base tag, such as qwen3:4b.');
  state.studioPrefs={...state.studioPrefs,model,size:[17,19,21,23].includes(size)?size:19,goal:Number.isFinite(goal)?Math.max(0,Math.min(100000,Math.floor(goal))):0,
   tone:f.get('tone'),font:f.get('font'),spacing:f.get('spacing'),width:f.get('width')};
  setStudioCreativeHints(f.has('creativeHints'));
  studioGet('#studio-body').style.fontSize=state.studioPrefs.size+'px';updateStudioFooter();
  if(typeof applyStudioAppearance==='function')applyStudioAppearance();
  if(studioTab==='assistant')drawInspector();
 });
}
function studioSubmit(){
 if(studioSession.shared)return submitSharedStudio();
 const s=studioSession,p=page(s.id);
 if(!studioProject()||!p)return notify('The original project is unavailable.');
 syncStudioDraft();
 const title=s.draft.title.trim(),body=s.draft.body.trim();
 if(!title||!body)return notify('Add a title and some text first.');
 const edit=s.mode==='edit', revise=s.mode==='revise', firstPage=edit&&p.tag==='Draft seed';
 if(edit&&(p.a!==state.profile.name||(p.revision||1)!==s.draft.baseRevision))return notify('The published page changed. Open its current revision before applying edits.');
 const source=edit||revise?p:(state.drafts[p.id]||{});
 const terms={...source};
 if(s.draft.aiInserted){
  terms.ai=source.ai==='Contains AI-generated artwork'||source.ai==='Contains AI-generated text and artwork'?'Contains AI-generated text and artwork':'Contains AI-generated text';
  terms.aiDetails=[source.aiDetails,'NetyarnAI suggestion used in this revision.'].filter(Boolean).join(' ');
 }else if(s.draft.aiUsed&&(!source.ai||source.ai==='No generative AI')){
  terms.ai='AI-assisted editing or brainstorming';terms.aiDetails='NetyarnAI feedback used while drafting.';
 }
 const metadata=textfield('Subtitle','subtitle',s.draft.subtitle??source.subtitle)+input('Spoiler-light teaser','teaser',s.draft.teaser??source.teaser??'',false)+list('Feedback focus','focus',focusAreas,source.focus)+
  draftUpload+textfield('Illustration description','alt',source.alt)+textfield('Illustrator credit','illustrator',source.illustrator)+
  area('Narration notes','narration',source.narration,false)+contributionTerms(terms);
 modal(firstPage?'Review your first page':edit?'Review this revision':'Review your submission','<p><strong>'+esc(title)+'</strong> · '+studioWords(body)+' words</p>'+editorialControls()+metadata,
  firstPage?'Publish first page':edit?'Save page revision':'Submit for review',async f=>{
   if(!studioProject())throw Error('Return to the original project before saving.');
   syncStudioDraft();
   const currentBody=s.draft.body.trim();
   if(!currentBody)throw Error('Add some text before submitting.');
   const parent=page(s.parentId);
   if(!edit&&!canProceed(parent))throw Error('This branch is closed to new submissions.');
   if(edit&&(p.a!==state.profile.name||(p.revision||1)!==s.draft.baseRevision))throw Error('This page has a newer revision. Reopen it before saving.');
   const file=await optionalPhoto(f.get('image')), imageFile=file||source.image;
   const update=Object.fromEntries([...f].filter(([k])=>k!=='image'));
   if(imageFile&&!update.alt.trim())throw Error('Add a description for the illustration.');
   validateContribution(update,Boolean(imageFile));
   if(s.draft.aiInserted&&!['Contains AI-generated text','Contains AI-generated text and artwork'].includes(update.ai))throw Error('Declare the NetyarnAI-generated text included in this draft.');
   if(s.draft.aiUsed&&update.ai==='No generative AI')throw Error('Declare the NetyarnAI assistance used in this draft.');
   if(edit&&(p.revision||1)!==s.draft.baseRevision)throw Error('This page changed while you were reviewing it.');
   const decisions=edit&&typeof resolveStudioDecisions==='function'?resolveStudioDecisions(p,s.draft):[];
   Object.assign(update,{t:title,body:currentBody,markup:'manuscript',image:imageFile,teaser:update.teaser.trim()||'Continue with '+title+'.'});
   if(edit||revise){
    if(!firstPage)(p.history??=[]).push({revision:p.revision||1,body:p.body});
    Object.assign(p,update,{revision:firstPage?1:(p.revision||1)+1});
    if(firstPage)p.tag='Seed page';
    if(revise)p.tag='In review';
    if(decisions.length)publishStudioDecisions(p,decisions);
   }else state.pages.push({...update,id:Date.now(),p:p.id,a:state.profile.name,tag:'In review'});
   if(!edit&&!revise)delete state.drafts[p.id];
   delete state.studioDrafts[s.key];
   clearTimeout(studioTimer);
   stopStudioLightbulb(s);s.editorial?.request?.abort();
   studioSession=null;studioDialog.close();
   if(!edit&&typeof isMapWorkspace==='function'&&isMapWorkspace())mapPanelMode='review';
   notify(firstPage?'First page published.':edit?'Revised page saved.':'Page submitted for review.');
  });
 refreshEditorialChecks();
}
Object.assign(handlers,{
 contribute:id=>studioOpen('continue',id),
 'edit-submission':id=>studioOpen('revise',id),
 'studio-edit':id=>studioOpen('edit',id),
 'studio-close':()=>{if(studioMayCloseWithRecovery())studioDialog.close();},
 'studio-focus':()=>{
  studioFocus=!studioFocus;studioDialog.classList.toggle('studio-focus',studioFocus);resetStudioPause();
  const button=studioGet('[data-action="studio-focus"]');
  button.innerHTML=iconLabel(studioFocus?'minimize':'maximize',studioFocus?'Exit focus':'Focus mode');
  studioGet('#studio-body')?.focus();
 },
 'studio-save':persistStudio,'studio-tab':setStudioTab,'studio-preferences':studioPreferences,'studio-submit':studioSubmit,
 'studio-preview-switch':switchStudioPreview,'studio-reference-page':showStudioReference,
 'studio-find':studioFind,'studio-scene-break':studioSceneBreak,
 'studio-check-qwen':checkLocalQwen,
 'studio-cancel-qwen':()=>{studioRequest?.abort();studioRequest=null;showStudioResult('Request canceled','The draft is unchanged.');},
 'studio-run-checks':()=>{syncStudioDraft();studioFindings=studioChecks(studioSession.draft.body);drawInspector();if(!studioFindings.length)notify('No issues found by the local copy check.');},
 'studio-reveal-check':i=>useCopyCheck(i,false),'studio-apply-check':i=>useCopyCheck(i,true),
 'studio-snapshot':()=>{
  syncStudioDraft();
  modal('Save a draft snapshot',input('Snapshot name','label','Draft '+(studioSession.draft.versions.length+1)),'Save snapshot',f=>{
   const d=studioSession.draft;
   d.versions.push(namedDraftCheckpoint(f.get('label'),d));
   persistStudio();setStudioTab('versions');
  });
 },
 'studio-restore':i=>{
  const version=studioSession.draft.versions[Number(i)];
  if(!version)return;
  const s=studioSession;syncStudioDraft();
  const checkpoint=namedDraftCheckpoint('Before restore · '+(s.draft.versions.length+1),s.draft);
  const next=restoreCheckpoint(s.draft,version);
  next.versions=[...s.draft.versions,checkpoint];
  if(replaceStudioDraft(next))notify(version.checkpoint?'Full checkpoint restored.':'Older checkpoint restored with its recorded fields.');
 }
});
studioDialog.addEventListener('keydown',event=>{
 if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){event.preventDefault();persistStudio();}
 if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='f'){event.preventDefault();studioFind();}
});
studioDialog.addEventListener('close',()=>{
 if(studioRequest){studioRequest.abort();studioRequest=null;}
 if(!studioSession)return;
 const session=studioSession,trigger=session.trigger;
 session.editorial?.request?.abort();
 stopStudioLightbulb(session);
 if(!studioSession.shared&&!studioSession.discardUnsaved)persistStudio();
 studioSession=null;
 if(session.shared)finishSharedStudio(session);
 if(trigger?.isConnected)trigger.focus({preventScroll:true});
});
render();
