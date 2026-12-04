'use strict';

const exchangeOrigin='http://127.0.0.1:4189';
const exchangeAvailable=()=>location.origin===exchangeOrigin;
function exchangeNotice(){
 return '<p>Open the <a href="'+exchangeOrigin+'/#tree">local Netyarn Studio</a> to convert manuscripts on this computer.</p>';
}
function importManuscriptDialog(){
 if(dialog.open)dialog.close();
 if(!exchangeAvailable())return modal('Import manuscript',exchangeNotice(),'Done',()=>{});
 modal('Import a manuscript','<label>Word or EPUB file<input name="book" type="file" accept=".docx,.epub,application/epub+zip,application/vnd.openxmlformats-officedocument.wordprocessingml.document" required></label>'+
  '<p class="muted">Up to 45 MB. Netyarn will preview the chapters before creating a personal project.</p>','Read manuscript',async f=>{
   const file=f.get('book'), ext=file?.name.split('.').at(-1)?.toLowerCase();
   if(!['docx','epub'].includes(ext)||!file.size)throw Error('Choose a DOCX or EPUB manuscript.');
   if(file.size>45*1024*1024)throw Error('Choose a manuscript under 45 MB.');
   notify('Reading '+file.name+'…');
   const res=await fetch('/api/manuscript/import/'+ext,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});
   const book=await res.json();
   if(!res.ok)throw Error(book.error||'The manuscript could not be read.');
   if(!book.chapters?.length)throw Error('No readable chapters were found.');
   setTimeout(()=>reviewManuscript(book,file.name),0);
 });
}
function reviewManuscript(book,filename){
 const inferred=book.title||filename.replace(/\.(docx|epub)$/i,'');
 modal('Review imported chapters',input('Project title','title',inferred)+textfield('Manuscript byline','byline',book.author||state.profile.name)+
  '<p>'+book.chapters.length+' '+(book.chapters.length===1?'chapter':'chapters')+' will open in a new Personal project.</p>'+
  '<ol class="exchange-chapter-list">'+book.chapters.map(p=>'<li>'+esc(p.title)+'</li>').join('')+'</ol>'+
  (book.warnings?.length?'<div class="note"><strong>Conversion notes</strong><ul>'+book.warnings.map(w=>'<li>'+esc(w)+'</li>').join('')+'</ul></div>':''),
  'Create personal project',async f=>{
   const title=f.get('title').trim();
   if(!title)throw Error('Enter a project title.');
   const key='project-'+Date.now(),author=state.profile.name,byline=f.get('byline').trim();
   const next=freshProject({name:title,pitch:'',genre:'Literary Fiction',age:'Adult',format:'Novel',seed:''},{audience:'Personal',scope:'Project owner'});
   Object.assign(next,{manuscriptByline:byline,pages:book.chapters.map((chapter,index)=>({
    id:index+1,p:index,t:chapter.title,body:chapter.body,markup:'manuscript',a:author,rightsOwner:byline||author,
    tag:index?'Open':'Seed page',teaser:'',editionPermission:'Yes',audioPermission:'No',extendPermission:'Yes'
   }))});
   if(studioDialog.open&&!(await persistStudio()))throw Error('Save the open draft before switching projects.');
   try{localStorage.setItem('net-yarn-v1',JSON.stringify({...state,projects:{...state.projects,[key]:next,[state.projectKey]:projectRecord()}}));}
   catch{throw Error('This browser does not have enough space for the manuscript text. Try importing a smaller volume.');}
   state.projects[key]=next;
   if(studioDialog.open)studioDialog.close();
   switchProject(key);
   notify('Manuscript imported as a personal project.');
 });
}
function editionExchangeButtons(index){
 return action('edition-docx',iconLabel('file-check','DOCX'),'button',index)+action('edition-epub',iconLabel('book-open','EPUB'),'button',index);
}
function exchangeChapter(pageData){
 const p=pageData;
 const image=p.image&&!p.imageHidden?'<figure><img src="'+esc(p.image)+'" alt="'+esc(p.alt)+'">'+
  (p.illustrator?'<figcaption>Illustration by '+esc(p.illustrator)+'</figcaption>':'')+'</figure>':'';
 return {title:p.t,credit:[p.rightsOwner||p.a,p.illustrator?'Illustration by '+p.illustrator:'',p.ai&&p.ai!=='No generative AI'?p.ai:''].filter(Boolean).join(' · '),
  html:(p.subtitle?'<p><em>'+esc(p.subtitle)+'</em></p>':'')+image+
   (p.markup==='manuscript'?manuscriptHtml(p.body,'chapter-'+p.id):'<p>'+esc(p.body).replace(/\r?\n/g,'<br>')+'</p>')};
}
const exchangeRequests=new Set();
async function exportManuscript(kind,edition,key){
 if(!exchangeAvailable())return modal('Export '+kind.toUpperCase(),exchangeNotice(),'Done',()=>{});
 if(exchangeRequests.has(key))return;
 exchangeRequests.add(key);
 notify('Building '+kind.toUpperCase()+'…');
 try{
  const payload={title:edition.title,author:edition.byline||[...new Set(edition.path.map(p=>p.rightsOwner||p.a).filter(Boolean))].join(', '),chapters:edition.path.map(exchangeChapter)};
  const res=await fetch('/api/manuscript/export/'+kind,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  if(!res.ok)throw Error((await res.json()).error||'The manuscript could not be exported.');
  const blob=await res.blob(), file=URL.createObjectURL(blob), link=document.createElement('a');
  link.href=file;link.download=manuscriptSlug(edition.title).slice(0,100)+(edition.version?'-v'+edition.version:'')+'.'+kind;
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(file),4000);
  notify(kind.toUpperCase()+' downloaded.');
 }catch(e){notify(e.message);}
 finally{exchangeRequests.delete(key);}
}
function studioExchangeButtons(){
 return action('studio-exchange-docx','Download DOCX')+action('studio-exchange-epub','Download EPUB')+
  (studioSession?.shared?'':action('import-manuscript','Import DOCX or EPUB as project'));
}
function exportStudioManuscript(kind){
 syncStudioDraft();
 const d=studioSession.draft,title=d.title.trim()||'Untitled page',p=studioSession.shared?null:page(studioSession.id);
 return exportManuscript(kind,{title,byline:studioSession.shared?sharedAccount.name:state.manuscriptByline||state.profile.name,path:[{
  ...(studioSession.mode==='continue'?{}:p),id:studioSession.id,t:title,body:d.body,subtitle:d.subtitle,
  image:d.image??p?.image,alt:d.alt??p?.alt,markup:'manuscript'
 }]},'studio:'+studioSession.key+':'+kind);
}
Object.assign(handlers,{
 'import-manuscript':importManuscriptDialog,
 'edition-docx':id=>{const edition=state.editions[id];if(edition)return exportManuscript('docx',edition,state.projectKey+id+':docx');},
 'edition-epub':id=>{const edition=state.editions[id];if(edition)return exportManuscript('epub',edition,state.projectKey+id+':epub');},
 'studio-exchange-docx':()=>exportStudioManuscript('docx'),
 'studio-exchange-epub':()=>exportStudioManuscript('epub')
});
const homeWithSpaces=views.home;
views.home=()=>'<div class="actions exchange-home">'+action('import-manuscript',iconLabel('book-open','Import DOCX or EPUB'),'button primary')+'</div>'+homeWithSpaces();
render();
