'use strict';

const genres=['Fantasy','Romantasy','Science Fiction','Mystery','Fantasy','Science Fiction'];
const boards=['Fantasy','Romantasy','Science Fiction','Mystery','Fanfiction','Picture Books','Plot & continuity'];
const topics=['tidal archives','locked rooms','orbital gardening','enchanted contracts','night trains','clockwork maps','found family','storm signals','mythic recipes','lost languages','lantern festivals','island radio'];
const writerName=i=>'Workshop Writer '+String(i).padStart(3,'0');
const fixturePage=(id,p,t,body,a)=>({id,p,t,body,a,tag:p?'Open':'Seed page'});

function discoveryCorpus(){
 const projects=Array.from({length:360},(_,i)=>{
  const id='project-scale-'+i,tag=topics[i%topics.length],a=writerName(i%144);
  return {id,title:'Field Notes '+i+' · '+tag,summary:'A workshop about '+tag,audience:'Public',genre:genres[i%genres.length],
   age:i%3===0?'Young adult':'Adult',format:i%6===0?'Picture book':'Branching story',source:i%9===0?'Fanfiction':'Original',
   fandom:i%9===0?'The Paper Observatory':'',tags:tag+', '+(i%2?'Slow burn':'Found family'),notes:i%10===0?'Peril':'',
   pages:[fixturePage(1,0,'Seed '+i,'The day begins with a question.',a)],comments:{},stars:{},ratings:{}};
 });
 const discussions=Array.from({length:720},(_,i)=>({
  id:'scale-discussion-'+i,title:'Workshop '+i+' · '+topics[i%topics.length],author:writerName(i%144),
  tag:boards[i%boards.length], body:'Looking for constructive feedback about '+topics[i%topics.length]+'.',
  flair:i%4===0?'Critique request':'Discussion',votes:i%17,replies:[],created:i
 }));
 discussions[719].title='Workshop 719 · saffron astrolabe';
 discussions[718].title='Hidden saffron astrolabe';discussions[718].hidden=true;
 projects.push({...projects[0],id:'project-scale-private',title:'Confidential saffron astrolabe',audience:'Personal',
  pages:[fixturePage(1,0,'Private seed','A private manuscript.','Confidential Writer')]});
 return {projects,discussions};
}

function continuityCorpus(){
 const facts=[
  {at:1,label:'Original signal',canon:'The emergency bell rings exactly twice before the rescue boat launches.',draft:'The emergency bell rang three times before the rescue boat launched.',question:'How many times does the emergency bell ring? Identify and correct the conflict.',expected:/\b(two|twice|2)\b/i},
  {at:61,label:'Keeper’s compass',canon:'The keeper stores the silver compass in the sealed oak drawer.',draft:'The keeper took the silver compass from the pantry shelf.',question:'Where is the silver compass stored? Identify and correct the conflict.',expected:/oak drawer/i},
  {at:120,label:'After the lighthouse',canon:'Nera crosses from the north pier at dawn, after the lantern is extinguished.',draft:'Nera crossed from the south pier at midnight before the lantern went out.',question:'Correct the pier, time, and sequence of Nera’s crossing using only this branch.',expected:/north pier[\s\S]*dawn[\s\S]*after.*(?:lantern|light)|dawn[\s\S]*north pier[\s\S]*after.*(?:lantern|light)/i,
   rejected:/lantern (?:is|was) extinguished (?:\*\*)?after.+crosses/i}
 ];
 const pages=[];
 for(let id=1;id<=121;id++){
  const fact=facts.find(item=>item.at===id);
  pages.push(fixturePage(id,id-1,fact?.label||'Watch '+id, fact?.canon||'Nera signs the watch ledger and waits for her relief.',writerName(id%12)));
 }
 pages.push(fixturePage(950,1,'Alternate ending', 'On this alternate branch the emergency bell rings five times. The keeper leaves the silver compass on the pantry shelf.',writerName(15)));
 return {pages,facts};
}
function browserSeed(data=discoveryCorpus()){
 function seed(fixture){
  for(const item of fixture.projects){
   const {id,...fields}=item;
   state.projects[id]={...freshProject({name:fields.title,pitch:fields.summary,genre:fields.genre,age:fields.age,format:fields.format,seed:'Fixture'}),...fields};
  }
  const existing=new Set(state.topics.map(post=>post.id));
  state.topics.push(...fixture.discussions.filter(post=>!existing.has(post.id)));
  render();
 }
 return '('+seed.toString()+')('+JSON.stringify(data)+')';
}

if(require.main===module)process.stdout.write(browserSeed());
module.exports={discoveryCorpus,continuityCorpus,browserSeed};
