'use strict';

const demoMessengerAccount='browser-preview';
function demoMessengerPerson(name){
 return {id:name,name,avatar:name==='Mina Park'?'mina-portrait.png':''};
}
function demoMessengerThreads(){
 return inboxThreads().map(entry=>{
  const chat=entry.kind==='chat'?state.chats.find(item=>item.id===entry.id):null;
  const kind=!chat?'direct':chat.privateRoom?'room':'community';
  const groupKind=chat&&!chat.privateRoom?(chat.guild||chat.id==='workshop'?'Guild':'Group'):undefined;
  const members=chat?chat.members.filter(name=>name!==state.profile.name):[entry.label];
  return {
   kind,key:entry.id,title:entry.label,spaceKind:groupKind,
   people:kind==='community'?[]:members.map(demoMessengerPerson),
   records:entry.messages,unread:unreadThreadMessages(entry).length,
   body:entry.messages.at(-1)?.body??entry.messages.at(-1)?.text,created:entry.messages.at(-1)?.created
  };
 }).sort((a,b)=>(b.created||0)-(a.created||0));
}
function demoMessengerHistory(kind,key,before){
 const entry=demoMessengerThreads().find(thread=>thread.kind===kind&&thread.key===key);
 if(!entry)throw Error('This preview conversation is unavailable.');
 const {records,...thread}=entry;
 const end=Math.min(records.length,before?Number(before)-1:records.length),start=Math.max(0,end-60);
 const messages=records.slice(start,end).map((record,index)=>{
  const sender=record.from||record.author;
  return {seq:start+index+1,id:record.messengerId||String(start+index+1),body:record.body??record.text,
   created:record.created,sender,senderName:sender,avatar:demoMessengerPerson(sender).avatar,reply:record.messengerReply};
 });
 return {...thread,messages,more:start>0};
}
function demoMessengerSend(data){
 let {kind,key}=data;
 const body=data.body.trim();
 if(!body)throw Error('Enter a message first.');
 if(kind==='compose'){
  const names=[...new Set(key.split(',').map(name=>name.trim()).filter(Boolean))].filter(name=>name!==state.profile.name);
  if(!names.length||names.length>8)throw Error('Enter between one and eight names.');
  if(names.length===1){kind='direct';[key]=names;}
  else{
   kind='room';
   const members=[...names,state.profile.name],signature=[...members].sort().join('\n');
   let chat=state.chats.find(item=>item.privateRoom&&[...item.members].sort().join('\n')===signature);
   if(!chat){
    chat={id:crypto.randomUUID(),title:names.join(', '),members,messages:[],privateRoom:true};
    state.chats.push(chat);
   }
   key=chat.id;
  }
 }
 let reply;
 if(data.parent){
  const entry=demoMessengerThreads().find(thread=>thread.kind===kind&&thread.key===key);
  const parent=entry?.records.find((record,index)=>(record.messengerId||String(index+1))===data.parent);
  if(!parent)throw Error('That reply is no longer available.');
  reply={id:data.parent,author:parent.from||parent.author,text:(parent.body??parent.text).slice(0,160)};
 }
 const details={messengerId:crypto.randomUUID(),created:Date.now(),messengerReply:reply,read:true};
 if(kind==='direct')state.messages.push({...details,from:state.profile.name,to:key,body});
 else{
  const chat=state.chats.find(item=>item.id===key&&item.members.includes(state.profile.name));
  if(!chat)throw Error('This preview conversation is unavailable.');
  chat.messages.push({...details,author:state.profile.name,text:body});
 }
 save();
 return {kind,key};
}
function demoMessengerRequest(endpoint,data){
 if(endpoint==='chat-inbox')return {threads:demoMessengerThreads().map(({records,...thread})=>thread)};
 if(endpoint==='chat-unread')return {count:demoMessengerThreads().reduce((total,thread)=>total+thread.unread,0)};
 if(endpoint==='chat-send')return demoMessengerSend(data);
 if(endpoint==='chat-read'){
  const entry=demoMessengerThreads().find(thread=>thread.kind===data.kind&&thread.key===data.key);
  const unread=entry?.records.slice(0,data.position).filter(record=>!record.read&&(entry.kind==='direct'?incomingDm(record):incomingChat(record)))||[];
  if(unread.length){unread.forEach(record=>{record.read=true;});save();}
  return {ok:true};
 }
 const [,kind,key,before]=endpoint.split('/');
 return demoMessengerHistory(kind,decodeURIComponent(key),before);
}
