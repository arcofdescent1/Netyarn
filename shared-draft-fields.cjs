'use strict';
const fault=(status,message)=>Object.assign(new Error(message),{status});
function draftText(value,label,max){
 if(typeof value!=='string'||value.length>max)throw fault(400,'Enter a valid '+label+'.');
 return value;
}
function field(value,label,max){
 if(typeof value!=='string'||value.length>max||!value.trim())throw fault(400,'Enter a valid '+label+'.');
 return value.trim();
}
function draftMetadata(data,existing){
 const previous=existing?JSON.parse(existing.metadata):{};
 const metadata={};
 for(const [key,limit] of [['subtitle',180],['teaser',1200],['notes',20000],['alt',300],['stage',30],['aiVoiceSample',6000],['aiBible',16000]]){
  if(Object.hasOwn(data,key))metadata[key]=draftText(data[key],key,limit);
  else if(Object.hasOwn(previous,key))metadata[key]=previous[key];
 }
 for(const key of ['aiUsed','aiInserted']){
  if(Object.hasOwn(data,key)){
   if(typeof data[key]!=='boolean')throw fault(400,'Invalid AI disclosure.');
   metadata[key]=data[key];
  }else if(Object.hasOwn(previous,key))metadata[key]=previous[key];
 }
 if(Object.hasOwn(data,'reviewDecisions')){
  if(!Array.isArray(data.reviewDecisions)||data.reviewDecisions.length>64)throw fault(400,'A draft can stage up to 64 edit decisions.');
  const keys=new Set();
  metadata.reviewDecisions=data.reviewDecisions.map(record=>{
   const id=record?.id,index=record?.index,decision=record?.decision,key=id+':'+index;
   if(typeof id!=='string'||!(/^[a-f0-9-]{36}$/).test(id)||!Number.isInteger(index)||index<0||index>7||
    !['accept','reject'].includes(decision)||keys.has(key))throw fault(400,'An edit decision is invalid.');
   keys.add(key);
   return {id,index,decision};
  });
 }else if(previous.reviewDecisions)metadata.reviewDecisions=previous.reviewDecisions;
 if(Object.hasOwn(data,'scraps')){
  if(!Array.isArray(data.scraps)||data.scraps.length>100||
   data.scraps.some(text=>typeof text!=='string')||data.scraps.join('').length>60000)
   throw fault(400,'The draft can keep up to 100 scraps and 60,000 characters of cut text.');
  metadata.scraps=data.scraps;
 }else if(previous.scraps)metadata.scraps=previous.scraps;
 if(Object.hasOwn(data,'aiResearch')){
  if(!Array.isArray(data.aiResearch)||data.aiResearch.length>20||JSON.stringify(data.aiResearch).length>60000)
   throw fault(400,'Shared draft research is limited to 20 items and 60,000 characters.');
  metadata.aiResearch=data.aiResearch.map(note=>{
   if(!note||!Array.isArray(note.pages)||note.pages.length>100)throw fault(400,'Invalid research note.');
   return {title:field(note.title,'research title',255),pages:note.pages.map(page=>({
    text:draftText(page?.text,'research excerpt',20000),...(Number.isSafeInteger(page?.page)&&page.page>0?{page:page.page}:{})
   }))};
  });
 }else if(previous.aiResearch)metadata.aiResearch=previous.aiResearch;
 if(Object.hasOwn(data,'transcripts')){
  if(!Array.isArray(data.transcripts)||data.transcripts.length>20||JSON.stringify(data.transcripts).length>100000)
   throw fault(400,'This shared draft can store up to 20 transcripts and 100,000 characters.');
  metadata.transcripts=data.transcripts.map(entry=>{
   if(!entry||!Number.isFinite(entry.duration)||entry.duration<0||entry.duration>1800||!Array.isArray(entry.segments))
    throw fault(400,'Invalid transcript.');
   return {id:field(entry.id,'transcript identifier',36),title:draftText(entry.title,'transcript title',255),duration:entry.duration,
    segments:entry.segments.map(segment=>{
     if(!segment||!Number.isFinite(segment.start)||!Number.isFinite(segment.end)||
      segment.start<0||segment.end<segment.start||segment.end>entry.duration)
      throw fault(400,'Invalid transcript timestamp.');
     return {start:segment.start,end:segment.end,speaker:draftText(segment.speaker,'speaker name',150),
      text:draftText(segment.text,'transcript segment',12000),selected:segment.selected===true};
    })};
  });
 }else if(previous.transcripts)metadata.transcripts=previous.transcripts;
 if(Object.hasOwn(data,'image')){
  metadata.image='';
  if(data.image!==''){
   const match=typeof data.image==='string'&&data.image.length<=328000&&
    data.image.match(/^data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
   if(!match)throw fault(400,'Choose a PNG, JPEG, GIF, or WebP illustration under 240 KB.');
   let bytes;
   try{bytes=atob(match[2]);}catch{throw fault(400,'The illustration format or size is invalid.');}
   const valid={png:bytes.startsWith('\x89PNG\r\n\x1a\n'),jpeg:bytes.startsWith('\xff\xd8\xff'),
    gif:/^GIF8[79]a$/.test(bytes),webp:bytes.startsWith('RIFF')&&bytes.slice(8,12)==='WEBP'};
   if(bytes.length>240*1024||!valid[match[1]])throw fault(400,'The illustration format or size is invalid.');
   metadata.image=data.image;
  }
 }else if(previous.image)metadata.image=previous.image;
 return metadata;
}

module.exports={draftMetadata,draftText};
