'use strict';

const manuscriptCommands=[
 ['h1','Heading 1','H1','Ctrl+Alt+1'],['h2','Heading 2','H2','Ctrl+Alt+2'],
 ['h3','Heading 3','H3','Ctrl+Alt+3'],['h4','Heading 4','H4','Ctrl+Alt+4'],
 ['bold','Bold','B','Ctrl+B'],['italic','Italic','I','Ctrl+I'],['underline','Underline','U','Ctrl+U'],
 ['bullets','Bulleted list','list','Ctrl+Shift+8'],['numbered','Numbered list','1.','Ctrl+Shift+7'],
 ['quote','Block quote','“','Ctrl+Shift+.'],['checklist','Checklist','check','Ctrl+Shift+9'],
 ['strike','Strikethrough','S',''],['highlight','Highlight','H',''],['pullquote','Pull quote','“”',''],
 ['link','Insert link','↗','Ctrl+K'],['code','Inline code','<>',''],['codeblock','Code block','{}',''],
 ['sup','Superscript','x²',''],['sub','Subscript','x₂',''],['table','Table','|||',''],
 ['footnote','Footnote','[1]',''],['divider','Section break','asterisk','']
];
const compactCommands=['bold','italic','underline','bullets','numbered','quote'];
const toolbarIcons=new Set(['list','check','asterisk']);
studioTabs.push(['outline','Outline','list'],['scraps','Scraps','file-pen-line']);
let typewriterFrame=0;
function studioFormatButton(key){
 const [,name,glyph,shortcut]=manuscriptCommands.find(c=>c[0]===key);
 const label=name+(shortcut?' ('+shortcut+')':'');
 return '<button class="studio-format-button format-'+key+'" type="button" data-action="studio-format" data-id="'+key+'" title="'+esc(label)+'" aria-label="'+esc(label)+'">'+
  (toolbarIcons.has(glyph)?lucideIcon(glyph):esc(glyph))+'</button>';
}
function studioFormatBar(){
 return '<div class="studio-format-bar" role="group" aria-label="Manuscript formatting">'+
  '<label class="studio-format-style"><span class="studio-visually-hidden">Paragraph style</span><select id="studio-block-style"><option value="">Paragraph style</option>'+
   manuscriptCommands.slice(0,4).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('')+
  '<option value="paragraph">Plain paragraph</option></select></label>'+
  '<div class="studio-format-group">'+compactCommands.map(studioFormatButton).join('')+'</div>'+
  '<details class="studio-command-menu"><summary>'+lucideIcon('list')+' More</summary><div class="studio-command-list">'+
  manuscriptCommands.filter(([key])=>!compactCommands.includes(key)).map(([key,label,_,shortcut])=>
   '<button type="button" data-action="studio-format" data-id="'+key+'">'+esc(label)+(shortcut?'<small>'+esc(shortcut)+'</small>':'')+'</button>').join('')+
  '</div></details><div class="studio-format-utilities">'+
  '<button type="button" class="studio-format-button" data-action="studio-typewriter" aria-pressed="'+Boolean(state.studioPrefs.typewriter)+'" title="Typewriter mode" aria-label="Typewriter mode">'+lucideIcon('locate')+'</button>'+
  '<button type="button" class="studio-format-button" data-action="studio-files" title="Draft details, import, and export" aria-label="Draft details, import, and export">'+lucideIcon('file-check')+'</button>'+
  '</div></div>';
}
function manuscriptEditor(){
 if(studioPreviewOpen||studioRichActive)switchStudioPreview('write');
 return studioGet('#studio-body');
}
function studioTextChange(box,text,start,end,selection='end'){
 box.setRangeText(text,start,end,selection);
 persistStudio();
 box.focus({preventScroll:true});
 scheduleTypewriter();
}
function manuscriptWrap(box,marker,placeholder){
 const start=box.selectionStart,end=box.selectionEnd;
 const selected=box.value.slice(start,end);
 if(end>start&&box.value.slice(Math.max(0,start-marker.length),start)===marker&&box.value.slice(end,end+marker.length)===marker){
  studioTextChange(box,selected,start-marker.length,end+marker.length,'select');
  return;
 }
 const text=selected||placeholder;
 studioTextChange(box,marker+text+marker,start,end);
 box.setSelectionRange(start+marker.length,start+marker.length+text.length);
}
function manuscriptBlock(box,key){
 const text=box.value, start=text.slice(0,box.selectionStart).lastIndexOf('\n')+1;
 const last=box.selectionEnd>box.selectionStart&&text[box.selectionEnd-1]==='\n'?box.selectionEnd-1:box.selectionEnd;
 const next=text.indexOf('\n',last), end=next<0?text.length:next;
 const lines=text.slice(start,end).split('\n'), placeholders={quote:'Quoted passage',pullquote:'Pull quote',checklist:'Task'};
 const prefix=/^\s{0,3}(?:#{1,4}\s+|>!?\s*|(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?)/;
 const values=lines.map(line=>line.replace(prefix,''));
 let n=0;
 const decorated=values.map((value,index)=>{
  if(!value.trim()&&values.length>1)return value;
  if(key==='paragraph')return value;
  if(/^h[1-4]$/.test(key))return '#'.repeat(Number(key[1]))+' '+(value||'Heading');
  if(key==='bullets')return '- '+(value||'List item');
  if(key==='numbered')return (++n)+'. '+(value||'List item');
  if(key==='checklist'){
   const checked=lines[index].match(/^\s*[-*+]\s+\[([ xX])\]/);
   return '- ['+(checked&&checked[1]===' '?'x':' ')+'] '+(value||placeholders.checklist);
  }
  return (key==='pullquote'?'>! ':'> ')+(value||placeholders[key]);
 }).join('\n');
 studioTextChange(box,decorated,start,end,'select');
 if(!lines[0].trim()&&values.length===1&&key!=='paragraph'){
  const markerLength=decorated.lastIndexOf(' ')+1;
  box.setSelectionRange(start+markerLength,start+decorated.length);
 }
}
function studioLink(){
 const box=manuscriptEditor(),start=box.selectionStart,end=box.selectionEnd,original=box.value;
 modal('Insert link',input('Link text','label',original.slice(start,end))+input('Web address or heading anchor','url','https://'),'Insert link',f=>{
  const address=f.get('url').trim();
  if(!/^(?:https?:\/\/|mailto:)[^\s)]+$/i.test(address)&&!/^#[\w-]+$/.test(address))throw Error('Enter an HTTP, HTTPS, mailto, or heading link.');
  if(box.value!==original)throw Error('The draft changed. Select the text again.');
  studioTextChange(box,'['+f.get('label').replace(/[\[\]\r\n]/g,'')+']('+address+')',start,end);
 });
}
function formatManuscript(key){
 const menu=studioGet('.studio-command-menu');
 if(menu)menu.open=false;
 if(tryRichFormat(key))return;
 const box=manuscriptEditor();
 if(key==='link')return studioLink();
 if(key==='divider')return studioSceneBreak();
 const inline={bold:['**','bold text'],italic:['*','italic text'],underline:['++','underlined text'],strike:['~~','struck text'],
  highlight:['==','highlighted text'],code:['`','code'],sup:['^','2'],sub:['~','2']};
 if(Object.hasOwn(inline,key))return manuscriptWrap(box,...inline[key]);
 if(['h1','h2','h3','h4','bullets','numbered','quote','pullquote','checklist','paragraph'].includes(key))return manuscriptBlock(box,key);
 const start=box.selectionStart,end=box.selectionEnd;
 if(key==='footnote'){
  const used=new Set([...box.value.matchAll(/\[\^([\w-]+)\]:/g)].map(x=>x[1]));
  let n=1;while(used.has(String(n)))n++;
  const rest=box.value.slice(0,end)+'[^'+n+']'+box.value.slice(end);
  studioTextChange(box,rest+'\n\n[^'+n+']: Footnote text',0,box.value.length);
 }else if(key==='codeblock')studioTextChange(box,'\n\n```\n'+box.value.slice(start,end)+'\n```\n\n',start,end);
 else if(key==='table')studioTextChange(box,'\n\n| Column | Details |\n| --- | --- |\n| Item | Description |\n\n',start,end);
}
function bindStudioFormatting(){
 const select=studioGet('#studio-block-style'),box=studioGet('#studio-body');
 select.addEventListener('change',()=>{
  const choice=select.value;
  select.value='';
  if(choice)formatManuscript(choice);
 });
 studioDialog.classList.toggle('studio-typewriter',Boolean(state.studioPrefs.typewriter)); applyStudioAppearance();bindRichSurface();
 for(const event of ['input','keyup','click'])box.addEventListener(event,scheduleTypewriter);
 box.addEventListener('keydown',event=>{
  if(event.isComposing)return;
  const command=event.ctrlKey||event.metaKey;
  const key=event.key.toLowerCase();
  if(command){
   let format;
   if(event.altKey&&/^[1-4]$/.test(key))format='h'+key;
   else if(event.shiftKey)format={Digit7:'numbered',Digit8:'bullets',Digit9:'checklist',Period:'quote'}[event.code];
   else if(!event.altKey)format={b:'bold',i:'italic',u:'underline',k:'link'}[key];
   if(format){event.preventDefault();formatManuscript(format);}
   return;
  }
  if(key==='enter'&&box.selectionStart===box.selectionEnd){
   const start=box.value.slice(0,box.selectionStart).lastIndexOf('\n')+1;
   const line=box.value.slice(start,box.selectionStart);
   const ai=line.match(/^\s*\/ai(?:\s+(.*))?$/i);
   if(ai&&typeof openNetyarnCommand==='function'){
    event.preventDefault();
    box.setRangeText('',start,box.selectionStart,'end');persistStudio();openNetyarnCommand(ai[1]||'');
   }else if(line.trim()==='/'){
    event.preventDefault();box.setRangeText('',start,box.selectionStart,'end');persistStudio();
    const menu=studioGet('.studio-command-menu');menu.open=true;menu.querySelector('button')?.focus();
   }
  }
 });
}
function scheduleTypewriter(){
 if(!state.studioPrefs.typewriter||studioPreviewOpen||studioRichActive)return;
 cancelAnimationFrame(typewriterFrame);
 typewriterFrame=requestAnimationFrame(()=>{
  if(!studioSession||!studioDialog.open||!state.studioPrefs.typewriter)return;
  const box=studioGet('#studio-body');
  if(!box||!box.clientWidth||document.activeElement!==box)return;
  const style=getComputedStyle(box), mirror=document.createElement('div'), cursor=document.createElement('span');
  Object.assign(mirror.style,{position:'fixed',top:'0',left:'0',visibility:'hidden',pointerEvents:'none',whiteSpace:'pre-wrap',
   overflowWrap:'break-word',boxSizing:'border-box',width:box.clientWidth+'px',font:style.font,lineHeight:style.lineHeight,
   padding:style.padding,letterSpacing:style.letterSpacing,tabSize:style.tabSize});
  mirror.textContent=box.value.slice(0,box.selectionEnd);cursor.textContent='\u200b';mirror.append(cursor);document.body.append(mirror);
  box.scrollTop=cursor.offsetTop-box.clientHeight/2+(parseFloat(style.lineHeight)||24)/2;
  mirror.remove();
 });
}
function studioOutlineView(){
 const outline=manuscriptHeadings(studioGet('#studio-body').value);
 return '<h3>Manuscript outline</h3><p class="muted">Jump to a heading or move a section with its subheadings.</p><div id="studio-outline-items">'+
  studioOutlineItems(outline)+'</div>';
}
function studioOutlineItems(items){
 return items.map((h,i)=>'<div class="studio-outline-item" style="--outline-level:'+h.level+'">'+
  dynAction('studio-outline-jump',h.text,i)+(siblingSection(items,i,-1)>=0?action('studio-outline-move',lucideIcon('arrow-up')+'<span class="studio-visually-hidden">Move section up</span>','button',i+':-1'):'')+
  (siblingSection(items,i,1)>=0?action('studio-outline-move',lucideIcon('arrow-down')+'<span class="studio-visually-hidden">Move section down</span>','button',i+':1'):'')+'</div>').join('')||
  '<p class="muted">Add a heading to create an outline entry.</p>';
}
function refreshStudioOutline(){
 if(studioTab!=='outline')return;
 const list=studioGet('#studio-outline-items');
 if(list)list.innerHTML=studioOutlineItems(manuscriptHeadings(studioSession.draft.body));
}
function siblingSection(items,index,dir){
 const item=items[index];
 if(!item)return -1;
 for(let i=index+dir;i>=0&&i<items.length;i+=dir){
  if(items[i].level<item.level)return -1;
  if(items[i].level===item.level)return i;
 }
 return -1;
}
function moveStudioSection(index,dir){
 const box=manuscriptEditor(), text=box.value, items=manuscriptHeadings(text);
 const sibling=siblingSection(items,index,dir);
 if(sibling<0)return;
 const earlier=Math.min(index,sibling),later=Math.max(index,sibling),level=items[earlier].level;
 const end=items.slice(later+1).find(x=>x.level<=level)?.at??text.length;
 const left=text.slice(items[earlier].at,items[later].at),right=text.slice(items[later].at,end);
 const separator=left.match(/\n+$/)?.[0]||'\n';
 const tail=right.match(/\n+$/)?.[0]||'';
 studioTextChange(box,right.replace(/\n+$/,'')+separator+left.replace(/\n+$/,'')+tail,items[earlier].at,end,'select');
}
function studioScrapsView(){
 return '<h3>Scraps</h3><p class="muted">Keep cut passages beside this draft.</p>'+
  action('studio-cut-scrap',iconLabel('file-pen-line','Move selection to scraps'))+
  (studioSession.draft.scraps||[]).map((text,i)=>'<article class="studio-finding"><p>'+esc(text.slice(0,200))+'</p>'+
   dynAction('studio-reinsert-scrap','Restore at cursor',i)+'</article>').join('');
}
function cutStudioScrap(){
 const box=manuscriptEditor(),start=box.selectionStart,end=box.selectionEnd;
 if(start===end)return notify('Select the text you want to move.');
 (studioSession.draft.scraps??=[]).push(box.value.slice(start,end));
 studioTextChange(box,'',start,end);
 drawInspector();
}
function restoreStudioScrap(index){
 const scraps=studioSession.draft.scraps||[],text=scraps[index],box=manuscriptEditor();
 if(text===undefined)return;
 scraps.splice(index,1);
 studioTextChange(box,text,box.selectionEnd,box.selectionEnd,'select');
 drawInspector();
}
function applyStudioAppearance(){
 const prefs=state.studioPrefs;
 studioDialog.dataset.tone=({'Paper':'paper','Sepia':'sepia','Dark':'dark'}[prefs.tone]||'profile');
 studioDialog.style.setProperty('--studio-text-size',Number(prefs.size||19)+'px');
 studioDialog.style.setProperty('--manuscript-font',{'System sans':'system-ui, sans-serif','Monospace':'ui-monospace, monospace'}[prefs.font]||'Georgia, serif');
 studioDialog.style.setProperty('--manuscript-line',{'Compact':'1.5','Open':'2.05'}[prefs.spacing]||'1.8');
 studioDialog.style.setProperty('--manuscript-width',{'Narrow':'610px','Wide':'960px'}[prefs.width]||'780px');
}
function studioDetails(){
 syncStudioDraft();const d=studioSession.draft;
 modal('Draft details',textfield('Subtitle','subtitle',d.subtitle)+textfield('Short synopsis or teaser','teaser',d.teaser)+
  list('Draft stage','stage',['First draft','Revising','Ready for review'],d.stage||'First draft')+
  '<div class="actions">'+action('studio-import','Import text or Markdown')+action('studio-export-md','Download Markdown')+
  action('studio-export-html','Download HTML')+action('studio-export-pdf','Print or save PDF')+(typeof studioExchangeButtons==='function'?studioExchangeButtons():'')+'</div>',
  'Save details',f=>{
   Object.assign(d,Object.fromEntries(f));persistStudio();
   if(studioPreviewOpen)switchStudioPreview('preview');
  });
}
function importDraftText(){
 if(dialog.open)dialog.close();
 modal('Import into this draft','<label>Text or Markdown file<input type="file" name="file" accept=".txt,.md,.markdown,text/plain,text/markdown" required></label>'+
  list('Import method','method',['Append to draft','Replace with a snapshot']),'Import file',async f=>{
   const file=f.get('file'), box=manuscriptEditor();
   if(!file?.size||file.size>750000||!/\.(txt|md|markdown)$/i.test(file.name))throw Error('Choose a .txt or .md file under 750 KB.');
   const loaded=await file.text();
   if(loaded.includes('\0'))throw Error('This file does not appear to be plain text.');
   const replace=f.get('method')==='Replace with a snapshot';
   const text=loaded.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
   if(replace){
    syncStudioDraft();const d=studioSession.draft;
    if(studioSession.shared)await saveSharedStudio(studioSession,{label:'Before import'});
    else d.versions.push(namedDraftCheckpoint('Before import',d));
   }
   if(replace)studioTextChange(box,text,0,box.value.length);
   else studioTextChange(box,(box.value?'\n\n':'')+text,box.value.length,box.value.length);
  });
}
function downloadManuscript(type){
 syncStudioDraft();const d=studioSession.draft,title=d.title.trim()||'Untitled page';
 const safeName=manuscriptSlug(title).slice(0,100);
 const html='<!doctype html><html lang="en"><meta charset="utf-8"><title>'+esc(title)+'</title>'+
  '<style>body{max-width:48rem;margin:3rem auto;padding:0 1.2rem;font:18px/1.65 Georgia,serif;color:#202b25}h1,h2,h3,h4{line-height:1.2}blockquote{border-left:2px solid #56836c;margin-left:0;padding-left:1rem}hr{border:0;border-top:1px solid #aac0b1;margin:2rem auto;width:24%}table{border-collapse:collapse}td,th{padding:.35rem;border:1px solid #ccd8d0}pre{overflow:auto;background:#f2f5ef;padding:1rem}.manuscript-pullquote{font-size:1.3em}.manuscript-task{list-style:none}</style>'+
  '<article><h1>'+esc(title)+'</h1>'+(d.subtitle?'<p>'+esc(d.subtitle)+'</p>':'')+manuscriptHtml(d.body)+'</article></html>';
 const content=type==='html'?html:'# '+title.replace(/[\r\n]/g,' ')+(d.subtitle?'\n\n'+d.subtitle:'')+'\n\n'+d.body;
 const uri=URL.createObjectURL(new Blob([content],{type:type==='html'?'text/html;charset=utf-8':'text/markdown;charset=utf-8'}));
 const link=document.createElement('a');
 link.href=uri;link.download=safeName+(type==='html'?'.html':'.md');document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(uri),1000);
}
function printStudioDraft(){
 syncStudioDraft();const d=studioSession.draft;
 const paper=document.createElement('article');
 paper.className='studio-print-sheet print-only';
 paper.innerHTML='<h1>'+esc(d.title.trim()||'Untitled page')+'</h1>'+(d.subtitle?'<p class="manuscript-subtitle">'+esc(d.subtitle)+'</p>':'')+
  '<div class="manuscript-rendered">'+manuscriptHtml(d.body,'draft-print')+'</div>';
 document.body.append(paper);
 if(dialog.open)dialog.close();
 try {window.print();}finally{paper.remove();}
}
Object.assign(handlers,{
 'studio-format':formatManuscript,
 'studio-typewriter':()=>{
  if(studioRichActive)switchStudioPreview('write');
  state.studioPrefs.typewriter=!state.studioPrefs.typewriter;
  studioDialog.classList.toggle('studio-typewriter',state.studioPrefs.typewriter);
  studioGet('[data-action="studio-typewriter"]').setAttribute('aria-pressed',String(state.studioPrefs.typewriter));
  persistStudio();studioGet('#studio-body').focus();scheduleTypewriter();
 },
 'studio-outline-jump':i=>{
  const box=manuscriptEditor(),h=manuscriptHeadings(box.value)[Number(i)];
  if(h){box.focus();box.setSelectionRange(h.at,h.at+h.length);scheduleTypewriter();}
 },
 'studio-outline-move':id=>{const [i,d]=id.split(':').map(Number);moveStudioSection(i,d);},
 'studio-cut-scrap':cutStudioScrap,'studio-reinsert-scrap':i=>restoreStudioScrap(Number(i)),
 'studio-files':studioDetails,'studio-import':importDraftText,'studio-export-md':()=>downloadManuscript('md'),
 'studio-export-html':()=>downloadManuscript('html'),'studio-export-pdf':printStudioDraft
});

let studioRichActive=false;
const richCommands={bold:'bold',italic:'italic',underline:'underline',strike:'strikeThrough',bullets:'insertUnorderedList',numbered:'insertOrderedList'};
function richCompatible(text){
 return !/^[ \t]*(?:```|>!|\[\^[^\]]+\]:|[-*+] \[[ xX]\]|(?:\*\s*\*\s*\*|---+|___+)\s*$)|`|==|\^\w+\^|~\w+~|\[[^\]]+\]\(|^\s*\|.*\|/m.test(text);
}
function richTextLiteral(text){
 return text.replace(/[\\*`_~^+#[\]]/g,'\\$&').replace(/\u00a0/g,' ');
}
function richInlineText(node){
 if(node.nodeType===3)return richTextLiteral(node.nodeValue);
 if(node.nodeType!==1)return '';
 const tag=node.tagName.toLowerCase(), content=[...node.childNodes].map(richInlineText).join('');
 const wrap=(begin,end=begin)=>content.trim()?content.replace(/\S(?:[\s\S]*\S)?/,x=>begin+x+end):content;
 if(tag==='br')return '\n';
 if(tag==='i'||tag==='em')return wrap('*');
 if(tag==='b'||tag==='strong')return wrap('**');
 if(tag==='u')return wrap('++');
 if(tag==='s'||tag==='del'||tag==='strike')return wrap('~~');
 return content;
}
function richDocumentText(root){
 const lines=[];
 let inline='';
 const flush=()=>{if(inline.trim())lines.push(inline.trimEnd());inline='';};
 for(const node of root.childNodes){
  const tag=node.nodeType===1?node.tagName.toLowerCase():'';
  if(!/^(p|div|h[1-4]|blockquote|ul|ol)$/.test(tag)){inline+=richInlineText(node);continue;}
  flush();
  if(tag==='ul'||tag==='ol'){
   const items=[...node.children].filter(x=>x.tagName==='LI').map((x,i)=>
    (tag==='ul'?'- ':(i+1)+'. ')+richInlineText(x).trim());
   lines.push(items.join('\n'));
  }else{
   const text=richInlineText(node).trimEnd();
   if(/^h[1-4]$/.test(tag))lines.push('#'.repeat(Number(tag[1]))+' '+text);
   else if(tag==='blockquote')lines.push(text.split('\n').map(s=>'> '+s).join('\n'));
   else lines.push(text);
  }
 }
 flush();
 return lines.join('\n\n');
}
function saveRichInput(){
 const box=studioGet('#studio-rich-body');
 studioGet('#studio-body').value=richDocumentText(box);
 studioGet('#studio-title').value=studioGet('#studio-rich-title').value;
 scheduleStudioSave();
}
function openStudioRich(){
 if(studioRichActive)return;
 syncStudioDraft();
 if(!richCompatible(studioSession.draft.body)){
  return notify('This draft uses markup outside rich-text mode. Continue in Markdown or Preview to keep all formatting.');
 }
 switchStudioPreview('write');
 studioRichActive=true;
 studioGet('.studio-rich-surface').hidden=false;
 studioGet('.studio-inputs').hidden=true;
 studioGet('#studio-rich-title').value=studioSession.draft.title;
 studioGet('#studio-rich-body').innerHTML=manuscriptHtml(studioSession.draft.body,'studio-rich');
 studioGet('[data-action="studio-rich"]').setAttribute('aria-pressed','true');
 studioGet('[data-id="write"]').setAttribute('aria-pressed','false');
 studioGet('#studio-rich-body').focus();
}
function finishStudioRich(){
 if(!studioRichActive)return;
 studioRichActive=false;
 studioGet('.studio-rich-surface').hidden=true;
 studioGet('[data-action="studio-rich"]').setAttribute('aria-pressed','false');
}
function tryRichFormat(key){
 if(!studioRichActive)return false;
 if(Object.hasOwn(richCommands,key)||/^h[1-4]$/.test(key)||key==='quote'||key==='paragraph'){
  studioGet('#studio-rich-body').focus();
  if(Object.hasOwn(richCommands,key))document.execCommand(richCommands[key],false,null);
  else document.execCommand('formatBlock',false,key==='quote'?'blockquote':key==='paragraph'?'p':key);
  saveRichInput();
  return true;
 }
 switchStudioPreview('write');
 return false;
}
function bindRichSurface(){
 studioRichActive=false;
 const body=studioGet('#studio-rich-body'),title=studioGet('#studio-rich-title');
 body.addEventListener('input',saveRichInput);
 title.addEventListener('input',()=>{
  studioGet('#studio-title').value=title.value;scheduleStudioSave();
 });
 body.addEventListener('paste',ev=>{
  ev.preventDefault();
  document.execCommand('insertText',false,ev.clipboardData.getData('text/plain'));
 });
 body.addEventListener('drop',ev=>ev.preventDefault());
 body.addEventListener('keydown',event=>{
  if(event.isComposing||!(event.ctrlKey||event.metaKey))return;
  const key=event.key.toLowerCase();
  const format=event.altKey&&/^[1-4]$/.test(key)?'h'+key:event.shiftKey?{Digit7:'numbered',Digit8:'bullets',Period:'quote'}[event.code]:{b:'bold',i:'italic',u:'underline'}[key];
  if(format){event.preventDefault();tryRichFormat(format);}
 });
 studioGet('.studio-format-bar').addEventListener('mousedown',ev=>{
  if(studioRichActive&&ev.target.closest('[data-action="studio-format"]'))ev.preventDefault();
 });
}
handlers['studio-rich']=openStudioRich;
handlers['studio-compare']=index=>{
 const version=studioSession.draft.versions[Number(index)];
 compareStudioVersion(version);
};
function compareStudioVersion(version){
 if(!version)return;
 syncStudioDraft();
 const fields=checkpointFields(version),current=studioSession.draft;
 const before=fields.body||'', after=current.body;
 let start=0,end=0;
 while(start<Math.min(before.length,after.length)&&before[start]===after[start])start++;
 while(end<Math.min(before.length,after.length)-start&&before[before.length-1-end]===after[after.length-1-end])end++;
 const marked=(text,tag)=>esc(text.slice(0,start))+(text.length-end>start?'<'+tag+'>'+esc(text.slice(start,text.length-end))+'</'+tag+'>':'')+esc(text.slice(text.length-end));
 const metadata=[['title','Title'],['subtitle','Subtitle'],['teaser','Teaser'],['notes','Private notes'],['stage','Draft stage']].filter(([key])=>
  (version.checkpoint||Object.hasOwn(fields,key))&&(fields[key]||'')!==(current[key]||'')).map(([key,label])=>
  '<details class="row"><summary>'+label+' changed</summary><div class="studio-version-compare"><pre>'+esc(fields[key]||'')+'</pre><pre>'+esc(current[key]||'')+'</pre></div></details>').join('');
 modal('Compare draft versions',(before===after?'<p class="muted">The manuscript text matches this snapshot.</p>':'')+
  '<div class="studio-version-compare"><section><strong>'+esc(version.label)+'</strong><pre>'+marked(before,'del')+'</pre></section>'+
  '<section><strong>Current draft</strong><pre>'+marked(after,'ins')+'</pre></section></div>'+metadata,'Done',()=>{});
}
