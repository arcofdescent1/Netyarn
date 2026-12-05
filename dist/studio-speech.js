'use strict';

const speechRate=16000, dictationSeconds=5, recordingSeconds=30*60;
studioTabs.push(['transcripts','Transcripts','mic']);
state.privateTranscripts??={};
let speechCapture=null, dictation=null, transcriptJob=null, speechStarting=false;
let speechSerial=Promise.resolve();
function speechStudioControls(){
 return '<button class="button speech-mic" type="button" data-action="speech-toggle" aria-pressed="false" title="Dictate into the manuscript">'+
  iconLabel('mic','Dictate')+'</button><span id="speech-status" class="speech-status" role="status"></span>'+
  '<button class="button" id="speech-pending" type="button" data-action="speech-insert-pending" hidden>Insert dictated text</button>';
}
function speechProjectKey(){return studioSession?.projectKey;}
function clockText(seconds){
 const total=Math.max(0,Math.floor(seconds||0));
 return String(Math.floor(total/60)).padStart(2,'0')+':'+String(total%60).padStart(2,'0');
}
function timestampText(seconds){
 const milliseconds=Math.max(0,Math.round((seconds||0)*1000));
 const fraction=String(milliseconds%1000).padStart(3,'0').replace(/0+$/,'');
 return clockText(Math.floor(milliseconds/1000))+(fraction?'.'+fraction:'');
}
function parseTimestamp(text){
 const match=text.trim().match(/^(\d{1,2}):([0-5]\d)(\.\d{1,3})?$/);
 return match?Number(match[1])*60+Number(match[2])+Number(match[3]||0):NaN;
}
function speechCaptureError(error){
 if(['NotAllowedError','PermissionDeniedError','SecurityError'].includes(error.name))
  return 'Microphone access is blocked. Allow it in your browser’s site settings, then try again. You can also upload a recording in Transcripts.';
 if(['NotFoundError','NotReadableError','AbortError'].includes(error.name))
  return 'The microphone is unavailable. Check that it is connected and free, then try again or upload a recording.';
 return error.message;
}
function refreshSpeechStatus(message){
 const button=studioGet('.speech-mic'),status=studioGet('#speech-status'),pending=studioGet('#speech-pending');
 const hearing=speechCapture?.mode==='dictation'&&!speechCapture.stopping;
 if(button){
  button.innerHTML=iconLabel('mic',hearing?'Pause dictation':dictation?'Resume dictation':'Dictate');
  button.setAttribute('aria-pressed',String(hearing));
  button.title=hearing?'Pause microphone':dictation?'Resume microphone':'Dictate into the manuscript';
 }
 if(status)status.textContent=message??(hearing?'Listening…':speechCapture?.mode==='recording'?'Recording for private notes…':dictation?'Paused':'');
 if(pending)pending.hidden=!dictation?.pending?.length;
 if(studioTab==='transcripts')refreshTranscriptControls();
}
function pcmFrame(samples,rate){
 const ratio=rate/speechRate, count=Math.floor(samples.length/ratio);
 const pcm=new Int16Array(count);
 let power=0;
 for(let n=0;n<count;n++){
  const from=Math.floor(n*ratio),end=Math.min(samples.length,Math.max(from+1,Math.floor((n+1)*ratio)));
  let sample=0;
  for(let i=from;i<end;i++)sample+=samples[i];
  sample=Math.max(-1,Math.min(1,sample/(end-from)));
  power+=sample*sample;
  pcm[n]=sample<0?sample*32768:sample*32767;
 }
 return {pcm,power};
}
function wavFromPcm(frames,samples){
 const bytes=new ArrayBuffer(44+samples*2), out=new DataView(bytes);
 const word=(offset,text)=>{for(let i=0;i<text.length;i++)out.setUint8(offset+i,text.charCodeAt(i));};
 word(0,'RIFF');out.setUint32(4,36+samples*2,true);word(8,'WAVE');word(12,'fmt ');
 out.setUint32(16,16,true);out.setUint16(20,1,true);out.setUint16(22,1,true);
 out.setUint32(24,speechRate,true);out.setUint32(28,speechRate*2,true);
 out.setUint16(32,2,true);out.setUint16(34,16,true);word(36,'data');out.setUint32(40,samples*2,true);
 let offset=44;
 for(const frame of frames)for(const value of frame){out.setInt16(offset,value,true);offset+=2;}
 return bytes;
}
const hostedSpeech=()=>Boolean(studioSession?.shared&&sharedStaging);
const speechEndpoint=()=>hostedSpeech()?'/api/shared/project/'+studioSession.shared.project.id+'/studio-speech':'/api/speech';
async function ensureSpeech(){
 if(!hasLocalBridge()&&!hostedSpeech())throw Error('Open a shared project in Writing Studio to use transcription.');
 const response=await fetch(speechEndpoint()+(hostedSpeech()?'':'/status')), outcome=await response.json();
 if(!response.ok||!outcome.ready)throw Error(outcome.error||'Transcription is temporarily unavailable.');
}
function transcribePcm(frames,count,signal){
 if(!count)return Promise.resolve([]);
 const endpoint=speechEndpoint()+(hostedSpeech()?'':'/transcribe');
 const job=async()=>{
  if(signal?.aborted)throw new DOMException('Canceled','AbortError');
  const response=await fetch(endpoint,{
   method:'POST',headers:{'Content-Type':'audio/wav'},body:wavFromPcm(frames,count),signal
  });
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'Transcription failed.');
  return result.segments;
 };
 const next=speechSerial.then(job,job);
 speechSerial=next.catch(()=>{});
 return next;
}
function continuityCaret(){
 if(!studioRichActive){
  if(studioPreviewOpen)switchStudioPreview('write');
  return studioGet('#studio-body').selectionEnd;
 }
 const rich=studioGet('#studio-rich-body'),sel=window.getSelection?.();
 let anchor=null;
 if(sel?.rangeCount&&rich.contains(sel.getRangeAt(0).endContainer)){
  const range=sel.getRangeAt(0).cloneRange();
  range.selectNodeContents(rich);range.setEnd(sel.getRangeAt(0).endContainer,sel.getRangeAt(0).endOffset);
  const prefix=document.createElement('div');prefix.append(range.cloneContents());
  const serialized=richDocumentText(prefix), full=studioGet('#studio-body').value;
  anchor=0;while(anchor<serialized.length&&serialized[anchor]===full[anchor])anchor++;
 }
 switchStudioPreview('write');
 const box=studioGet('#studio-body'),at=anchor??box.value.length;
 box.setSelectionRange(at,at);
 return at;
}
function speechInsert(text,at,background=false){
 const box=studioGet('#studio-body');
 const left=box.value.slice(0,at),right=box.value.slice(at);
 const before=left&&!/\s$/.test(left)?' ':'';
 const after=right&&!/^\s|^[.,!?;:]/.test(right)?' ':'';
 const insertion=before+text+after;
 if(background&&document.activeElement!==box){
  box.setRangeText(insertion,at,at,'preserve');
  persistStudio();
 }else studioTextChange(box,insertion,at,at,'end');
 return at+before.length+text.length+after.length;
}
function receiveDictation(session,parts){
 if(dictation!==session||studioSession!==session.studio)return;
 const text=parts.map(s=>s.text).join(' ').trim();
 if(!text)return;
 const box=studioGet('#studio-body');
 if(box.value!==session.base||studioPreviewOpen||studioRichActive||session.pending.length){
  session.pending.push(text);refreshSpeechStatus('Dictated text ready to insert.');return;
 }
 session.at=speechInsert(text,session.at,true);session.base=box.value;
 refreshSpeechStatus();
}
function flushDictation(capture){
 const {frames,count,power}=capture;
 capture.frames=[];capture.count=0;capture.power=0;
 if(count<speechRate/2||Math.sqrt(power/count)<.005)return;
 const session=capture.owner;
 session.pendingJobs++;
 refreshSpeechStatus('Transcribing…');
 const work=transcribePcm(frames,count,session.abort.signal).then(rows=>{
  receiveDictation(session,rows);
  if(!rows.length&&dictation===session)refreshSpeechStatus();
 }).catch(error=>{
  if(session.abort.signal.aborted||studioSession!==session.studio)return;
  const old=session.studio.recordingRecovery;
  const previous=old?.kind==='dictation'?old.pcm:null;
  const pcm=new Int16Array((previous?.length||0)+count);
  if(previous)pcm.set(previous);
  let offset=previous?.length||0;
  for(const frame of frames){pcm.set(frame,offset);offset+=frame.length;}
  session.studio.recordingRecovery={kind:'dictation',title:'Interrupted dictation',pcm,segments:[],position:0};
  if(speechCapture?.mode==='dictation'&&!speechCapture.stopping)void pauseDictation('Dictation paused. The audio is in Transcripts for retry or download.');
  refreshSpeechStatus(error.message+' Recover the audio in Transcripts.');
 }).finally(()=>{
  session.pendingJobs--;
 });
 session.latest=work;
}
function acceptSpeechFrame(capture,frame){
 if(speechCapture!==capture)return;
 const output=pcmFrame(frame,capture.context.sampleRate);
 if(!output.pcm.length)return;
 capture.frames.push(output.pcm);
 capture.count+=output.pcm.length;capture.power+=output.power;
 if(capture.mode==='dictation'&&!capture.stopping&&capture.count>=dictationSeconds*speechRate){
  if(capture.owner.pendingJobs>=3)void pauseDictation('Dictation paused while transcription catches up.');
  else flushDictation(capture);
 }
 if(capture.mode==='recording'&&!capture.stopping&&capture.count>=recordingSeconds*speechRate)finishRecording();
}
async function startSpeechCapture(mode,owner){
 if(speechCapture||speechStarting)throw Error('Pause the current microphone session first.');
 if(!navigator.mediaDevices?.getUserMedia||!window.AudioContext||!window.AudioWorkletNode)throw Error('Use a browser with microphone and audio-worklet support.');
 speechStarting=true;
 let stream,context;
 try{
  await ensureSpeech();
  stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true},video:false});
  if(!studioDialog.open||studioSession!==owner.studio)throw Error('The writing session is no longer open.');
  context=new AudioContext({sampleRate:speechRate});
  await context.audioWorklet.addModule('/speech-worklet.js');
  const source=context.createMediaStreamSource(stream);
  const node=new AudioWorkletNode(context,'netyarn-frame-buffer',{numberOfInputs:1,numberOfOutputs:1,channelCount:1,channelCountMode:'explicit',outputChannelCount:[1]});
  const mute=context.createGain();mute.gain.value=0;
  const capture={mode,owner,stream,context,source,node,mute,frames:[],count:0,power:0,started:Date.now(),stopping:false};
  node.port.onmessage=event=>{
   if(event.data.flushed)capture.flushDone?.();
   else if(event.data.samples)acceptSpeechFrame(capture,event.data.samples);
  };
  speechCapture=capture;
  const interrupt=()=>{
   if(speechCapture!==capture||capture.stopping)return;
   if(mode==='dictation')void pauseDictation('Microphone interrupted · dictation paused.');
   else void finishRecording('Microphone interrupted · transcribing the captured audio.');
  };
  for(const track of stream.getAudioTracks()){
   track.addEventListener('ended',interrupt,{once:true});
   track.addEventListener('mute',()=>{capture.interruptionTimer=setTimeout(interrupt,1500);});
   track.addEventListener('unmute',()=>clearTimeout(capture.interruptionTimer));
  }
  context.addEventListener('statechange',()=>{if(context.state==='interrupted')interrupt();});
  source.connect(node);node.connect(mute);mute.connect(context.destination);
  await context.resume();
  refreshSpeechStatus();
  return capture;
 }catch(error){
  if(speechCapture?.stream===stream)speechCapture=null;
  stream?.getTracks().forEach(track=>track.stop());
  if(context)await context.close().catch(()=>{});
  throw error;
 }finally{speechStarting=false;refreshTranscriptControls();}
}
async function stopSpeechCapture(){
 const capture=speechCapture;
 if(!capture||capture.stopping)return null;
 capture.stopping=true;
 clearTimeout(capture.interruptionTimer);
 capture.source.disconnect();
 await new Promise(resolve=>{
  const timer=setTimeout(resolve,300);
  capture.flushDone=()=>{clearTimeout(timer);resolve();};
  capture.node.port.postMessage('flush');
 });
 capture.stream.getTracks().forEach(track=>track.stop());
 capture.node.disconnect();capture.mute.disconnect();
 await capture.context.close().catch(()=>{});
 if(speechCapture===capture)speechCapture=null;
 return capture;
}
async function pauseDictation(message){
 const capture=await stopSpeechCapture();
 if(!capture)return;
 flushDictation(capture);
 refreshSpeechStatus(message||(dictation?.pendingJobs?'Paused · transcribing…':'Paused'));
}
async function toggleDictation(){
 if(!studioSession||speechStarting)return;
 if(transcriptJob)return notify('Wait for the recording to finish transcribing before dictating.');
 if(speechCapture?.mode==='recording')return notify('Stop the workshop recording before dictating.');
 if(speechCapture?.mode==='dictation'){
  return pauseDictation();
 }
 const isNew=!dictation||dictation.studio!==studioSession;
 if(isNew){
  const at=continuityCaret();
  dictation={studio:studioSession,at,base:studioGet('#studio-body').value,pending:[],abort:new AbortController(),pendingJobs:0};
 }else if(!dictation.pending.length&&!dictation.pendingJobs){
  dictation.at=continuityCaret();dictation.base=studioGet('#studio-body').value;
 }
 const session=dictation;
 try{await startSpeechCapture('dictation',session);}
 catch(error){
  if(isNew&&dictation===session&&!session.pendingJobs)dictation=null;
  if(studioSession===session.studio)refreshSpeechStatus(speechCaptureError(error));
 }
}
function insertPendingSpeech(){
 if(!dictation?.pending.length)return;
 const at=continuityCaret();
 dictation.at=speechInsert(dictation.pending.join(' '),at);dictation.pending=[];
 dictation.base=studioGet('#studio-body').value;refreshSpeechStatus();
}
function transcriptList(){
 if(studioSession?.shared)return studioSession.draft.transcripts;
 return state.privateTranscripts[speechProjectKey()]||[];
}
function persistTranscriptEdit(){
 if(studioSession.shared)scheduleStudioSave();
 else save();
}
function selectedTranscript(){
 const list=transcriptList();
 return list.find(entry=>entry.id===studioSession.transcriptId)||list[0];
}
function transcriptStudioPane(){
 const entries=transcriptList(), current=selectedTranscript();
 return '<section class="speech-transcripts"><h3>Private transcripts</h3>'+
  '<p class="muted">Record a workshop or upload a voice memo. '+(hostedSpeech()?'Audio is sent to Cloudflare for transcription. Netyarn saves the transcript in your account.':'Audio is processed locally.')+' Add speaker names as you review.</p>'+
  '<div class="speech-actions"><button type="button" class="button" id="speech-record" data-action="speech-record">'+iconLabel('mic','Record')+'</button>'+
  '<label class="button speech-upload">'+iconLabel('upload','Upload audio')+'<input id="speech-file" type="file" accept="audio/*,.m4a,.wav,.mp3,.ogg,.webm"></label>'+
  '<button type="button" class="button" id="speech-cancel" data-action="speech-cancel" hidden>Cancel</button></div>'+
  '<p id="transcript-status" class="muted" role="status"></p>'+
  '<div class="actions" id="speech-recovery"'+(studioSession.recordingRecovery?'':' hidden')+'>'+
   '<button type="button" class="button" data-action="speech-retry">Retry transcription</button>'+
   '<button type="button" class="button" data-action="speech-download">Download recording</button></div>'+
  (current?'<label>Recording<select id="speech-transcript-picker">'+entries.map(entry=>'<option value="'+esc(entry.id)+'"'+(entry===current?' selected':'')+'>'+esc(entry.title)+'</option>').join('')+'</select></label>'+
   '<label>Transcript title<input id="speech-transcript-title" value="'+esc(current.title)+'" maxlength="120"></label>'+
   '<p class="muted">Check the segments you want to insert, save, or share.</p>'+
   '<div class="speech-actions" role="group" aria-label="Selected transcript segments"><button type="button" class="button" data-action="speech-transcript-insert">Insert selected</button>'+
   '<button type="button" class="button" data-action="speech-transcript-notes">Save in draft notes</button>'+
   '<button type="button" class="button" data-action="speech-transcript-share">'+
   (typeof sharedAccount!=='undefined'&&sharedAccount?'Share selected with a group':'Add selected to a local group')+'</button></div>'+
   '<div class="speech-segments">'+current.segments.map((row,i)=>'<fieldset><legend><label><input type="checkbox" data-segment="'+i+'" data-field="selected"'+(row.selected?' checked':'')+'> Include segment '+(i+1)+'</label></legend>'+
    '<div class="speech-time-fields">'+['start','end'].map(field=>'<label>'+field[0].toUpperCase()+field.slice(1)+' (mm:ss)<input type="text" value="'+timestampText(row[field])+'" data-segment="'+i+'" data-field="'+field+'" maxlength="9"></label>').join('')+'</div>'+
    '<label>Speaker<input value="'+esc(row.speaker)+'" placeholder="Add a speaker name" data-segment="'+i+'" data-field="speaker"></label>'+
    '<label>Transcript<textarea rows="3" data-segment="'+i+'" data-field="text">'+esc(row.text)+'</textarea></label></fieldset>').join('')+'</div>':'')+'</section>';
}
let transcriptMessage='';
function refreshTranscriptControls(message){
 if(message!==undefined)transcriptMessage=message;
 const record=studioGet('#speech-record'),file=studioGet('#speech-file'),cancel=studioGet('#speech-cancel'),status=studioGet('#transcript-status');
 const recording=speechCapture?.mode==='recording';
 if(record){
  const label=recording?'Stop & transcribe':'Record';
  if(record.dataset.label!==label){record.innerHTML=iconLabel('mic',label);record.dataset.label=label;}
  record.disabled=!!transcriptJob||speechCapture?.mode==='dictation'||speechStarting;
  record.setAttribute('aria-pressed',String(recording));
 }
 if(file)file.disabled=!!transcriptJob||!!speechCapture||speechStarting;
 if(cancel)cancel.hidden=!transcriptJob;
 const recovery=studioGet('#speech-recovery');
 if(recovery)recovery.hidden=!studioSession?.recordingRecovery||Boolean(transcriptJob);
 if(status)status.textContent=recording?'Recording '+clockText((Date.now()-speechCapture.started)/1000):transcriptMessage;
}
async function decodeRecording(file){
 if(file.size>64*1024*1024)throw Error('Choose an audio file under 64 MB.');
 const context=new AudioContext({sampleRate:speechRate});
 try{
  const audio=await context.decodeAudioData(await file.arrayBuffer());
  if(audio.duration>recordingSeconds)throw Error('Choose a recording of 30 minutes or less.');
  const frame=new Float32Array(audio.length);
  for(let n=0;n<audio.numberOfChannels;n++){
   const channel=audio.getChannelData(n);
   for(let i=0;i<frame.length;i++)frame[i]+=channel[i]/audio.numberOfChannels;
  }
  return pcmFrame(frame,audio.sampleRate).pcm;
 }catch(error){
  if(error.name==='EncodingError')throw Error('This audio format could not be read. Try a WAV or MP3 file.');
  throw error;
 }finally{await context.close().catch(()=>{});}
}
async function reviewRecording(title,read){
 if(!studioSession||transcriptJob)return;
 const job={studio:studioSession,abort:new AbortController()};
 transcriptJob=job;refreshTranscriptControls('Preparing audio…');
 try{
  const recovery=job.studio.recordingRecovery?.title===title&&!read?job.studio.recordingRecovery:
   {title,pcm:await read(),segments:[],position:0};
  job.studio.recordingRecovery=recovery;
  await ensureSpeech();
  const {pcm,segments}=recovery,block=speechRate*(hostedSpeech()?30:110);
  for(let start=recovery.position;start<pcm.length;start+=block){
   refreshTranscriptControls('Transcribing · '+clockText(start/speechRate)+' of '+clockText(pcm.length/speechRate));
   const chunk=pcm.subarray(start,start+block),offset=start/speechRate;
   const rows=await transcribePcm([chunk],chunk.length,job.abort.signal);
   for(const row of rows){
    const startTime=row.start+offset,endTime=Math.min(pcm.length/speechRate,row.end+offset);
    if(Number.isFinite(startTime)&&Number.isFinite(endTime)&&endTime>=startTime)segments.push({...row,start:startTime,end:endTime,speaker:'',selected:false});
   }
   recovery.position=start+chunk.length;
  }
  if(job.abort.signal.aborted||studioSession!==job.studio)return;
  if(!segments.length)throw Error('No speech was found in this recording.');
  const entry={id:crypto.randomUUID(),title,segments,duration:pcm.length/speechRate};
  if(job.studio.shared){
   const transcripts=[entry,...transcriptList()];
   if(transcripts.length>20||JSON.stringify(transcripts).length>100000)throw Error('This recording would exceed the shared draft’s transcript storage limit.');
   job.studio.draft.transcripts=transcripts;
   transcriptMessage=await persistSharedStudio()?'Private transcript saved to your account.':'Transcript is open. Save the draft to keep it.';
  }else{
   (state.privateTranscripts[job.studio.projectKey]??=[]).unshift(entry);
   save();transcriptMessage='Transcript ready for review.';
  }
  if(studioSession!==job.studio)return;
  job.studio.recordingRecovery=null;
  job.studio.transcriptId=entry.id;
  if(studioTab==='transcripts')drawInspector();
 }catch(error){
  if(studioSession===job.studio)refreshTranscriptControls(job.abort.signal.aborted?'Transcription canceled.':error.message);
 }finally{
  if(transcriptJob===job)transcriptJob=null;
  refreshTranscriptControls();
 }
}
let speechTimer;
async function finishRecording(message){
 if(speechCapture?.mode!=='recording'||speechCapture.stopping)return;
 clearInterval(speechTimer);
 const capture=await stopSpeechCapture();
 if(!capture||capture.owner.studio!==studioSession)return;
 refreshSpeechStatus(message);
 if(!capture.count)return refreshTranscriptControls(message?'Microphone interrupted before any audio was captured. Reconnect it or upload a recording.':'No audio was captured.');
 await reviewRecording((message?'Interrupted recording · ':'Workshop · ')+new Date().toLocaleString(),()=>{
  const pcm=new Int16Array(capture.count);
  let offset=0;
  for(const frame of capture.frames){pcm.set(frame,offset);offset+=frame.length;}
  return pcm;
 });
}
async function toggleRecording(){
 if(speechCapture?.mode==='recording')return finishRecording();
 if(!studioSession||transcriptJob||speechStarting)return;
 try{
  await startSpeechCapture('recording',{studio:studioSession});
  refreshTranscriptControls();
  speechTimer=setInterval(refreshTranscriptControls,500);
 }catch(error){refreshTranscriptControls(speechCaptureError(error));}
}
function transcriptExcerpt(withTimes=true){
 const rows=selectedTranscript()?.segments.filter(row=>row.selected&&row.text.trim())||[];
 if(!rows.length){notify('Select at least one segment with text.');return '';}
 return rows.map(row=>(withTimes?'['+timestampText(row.start)+'–'+timestampText(row.end)+'] ':'')+(row.speaker.trim()?row.speaker.trim()+': ':'')+row.text.trim()).join('\n\n');
}
async function shareSpeechExcerpt(){
 const text=transcriptExcerpt(),title=selectedTranscript()?.title;
 if(!text)return;
 if(typeof sharedAccount!=='undefined'&&sharedAccount){
  const session=studioSession;
  let groups;
  try{
   const {spaces}=await sharedRequest('community');
   groups=spaces.filter(group=>['Group','Guild'].includes(group.kind)&&group.member&&!group.archived);
  }catch(error){return notify(error.message);}
  if(studioSession!==session||!studioDialog.open)return;
  if(!groups.length)return notify('Join an active group in Shared Workshop to share this excerpt.');
  modal('Share transcript excerpt',
   '<label>Group<select name="group" required><option value="">Select a group</option>'+
   groups.map(group=>'<option value="'+esc(group.id)+'">'+esc(group.title)+'</option>').join('')+'</select></label>'+
   '<div class="speech-share-preview">'+esc(text)+'</div>','Post excerpt',async form=>{
    const group=groups.find(item=>item.id===form.get('group'));
    if(!group)throw Error('Choose a group you belong to.');
    await sharedRequest('community/'+group.id+'/post',{title:('Transcript excerpt · '+title).slice(0,180),body:text});
    notify('Excerpt posted to '+group.title+'.');
   });
  return;
 }
 const groups=state.spaces.filter(group=>group.kind==='Group'&&group.membership&&!group.archived);
 if(!groups.length)return notify('Join an active group to share a transcript excerpt.');
 modal('Share transcript excerpt',
  '<label>Group<select name="group" required><option value="">Select a group</option>'+groups.map(group=>'<option value="'+esc(group.id)+'">'+esc(group.name)+'</option>').join('')+'</select></label>'+
  '<div class="speech-share-preview">'+esc(text)+'</div>','Share excerpt',form=>{
   const group=state.spaces.find(item=>item.id===form.get('group')&&item.kind==='Group'&&item.membership&&!item.archived);
   if(!group)throw Error('Choose an active group you belong to.');
   (group.transcriptShares??=[]).unshift({title,text,author:state.profile.name,at:Date.now()});
   notify('Excerpt added to '+group.name+' on this device.');
  });
}
function groupTranscriptCards(space){
 if(!space.membership||space.kind!=='Group'||!space.transcriptShares?.length)return '';
 return '<section class="speech-group"><h3>Shared transcript excerpts</h3>'+space.transcriptShares.map(entry=>
  '<details><summary>'+esc(entry.title)+' · '+esc(entry.author)+'</summary><p class="speech-share-preview">'+esc(entry.text)+'</p></details>').join('')+'</section>';
}
Object.assign(handlers,{
 'speech-toggle':toggleDictation,
 'speech-insert-pending':insertPendingSpeech,
 'speech-record':toggleRecording,
 'speech-cancel':()=>{transcriptJob?.abort.abort();},
 'speech-retry':()=>{const pending=studioSession?.recordingRecovery;if(pending)void reviewRecording(pending.title);},
 'speech-discard-recovery':()=>{
  if(studioSession)studioSession.recordingRecovery=null;
  if(dialog.open)dialog.close();
  notify('Recording cleared. You can close Studio now.');
 },
 'speech-download':()=>{
  const pending=studioSession?.recordingRecovery;
  if(!pending)return;
  const url=URL.createObjectURL(new Blob([wavFromPcm([pending.pcm],pending.pcm.length)],{type:'audio/wav'}));
  const link=document.createElement('a');link.href=url;link.download='netyarn-recording.wav';link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
 },
 'speech-transcript-insert':()=>{
  const text=transcriptExcerpt(false);
  if(text)speechInsert(text,continuityCaret());
 },
 'speech-transcript-notes':()=>{
  const text=transcriptExcerpt();
  if(!text)return;
  studioSession.draft.notes=[studioSession.draft.notes,selectedTranscript().title+'\n'+text].filter(Boolean).join('\n\n');
  persistStudio();notify('Excerpt saved in private draft notes.');
 },
 'speech-transcript-share':shareSpeechExcerpt
});
studioDialog.addEventListener('input',event=>{
 if(!studioSession)return;
 const {target}=event, current=selectedTranscript();
 if(!current)return;
 if(target.id==='speech-transcript-title'){
  current.title=target.value;
  studioGet('#speech-transcript-picker').selectedOptions[0].textContent=current.title;
 }else if(target.dataset.segment!==undefined){
  const row=current.segments[Number(target.dataset.segment)],field=target.dataset.field;
  if(!row||!['speaker','text','selected'].includes(field))return;
  row[field]=field==='selected'?target.checked:target.value;
 }else return;
 persistTranscriptEdit();
});
studioDialog.addEventListener('change',event=>{
 if(!studioSession)return;
 const {target}=event;
 const field=target.dataset.field;
 if(field==='start'||field==='end'){
  const current=selectedTranscript(),row=current?.segments[Number(target.dataset.segment)];
  if(!row)return;
  const time=parseTimestamp(target.value);
  const limit=current.duration??Math.max(...current.segments.map(segment=>segment.end));
  if(!Number.isFinite(time)||time>limit||(field==='start'?time>=row.end:time<=row.start)){
   target.value=timestampText(row[field]);
   refreshTranscriptControls('Enter a timestamp within the recording, with start before end. Use mm:ss or mm:ss.sss.');
   return;
  }
  row[field]=time;
  target.value=timestampText(time);
  persistTranscriptEdit();refreshTranscriptControls('Timestamp updated.');
 }
 if(target.id==='speech-transcript-picker'){
  studioSession.transcriptId=target.value;drawInspector();
 }
 if(target.id==='speech-file'&&target.files.length){
  const file=target.files[0];target.value='';
  reviewRecording(file.name,()=>decodeRecording(file));
 }
});
function speechMayClose(){
 if(speechCapture?.mode==='recording'){notify('Stop the recording to review it before closing the Studio.');return false;}
 if(speechCapture?.mode==='dictation'){toggleDictation();notify('Dictation paused. Review the last dictated text before closing.');return false;}
 if(dictation?.pendingJobs||dictation?.pending.length){notify('Wait for dictation to finish and insert any pending text before closing.');return false;}
 if(transcriptJob){notify('Wait for transcription to finish or cancel it before closing.');return false;}
 if(studioSession?.recordingRecovery){
  modal('Keep this recording','<p>The audio is still in this Studio tab. Download a copy or return to Transcripts before closing.</p>'+
   '<div class="actions">'+action('speech-download','Download recording')+action('speech-discard-recovery','Discard recording')+'</div>',
   'Keep working',()=>{setStudioTab('transcripts');});
  return false;
 }
 return true;
}
handlers['studio-close']=()=>{
 if(!speechMayClose())return;
 if(studioSession?.shared)return closeSharedStudio();
 if(studioMayCloseWithRecovery())studioDialog.close();
};
studioDialog.addEventListener('cancel',event=>{
 if(studioSession?.shared){event.preventDefault();if(speechMayClose())void closeSharedStudio();}
 else if(!speechMayClose()||!studioMayCloseWithRecovery())event.preventDefault();
});
studioDialog.addEventListener('close',()=>{
 clearInterval(speechTimer);
 dictation?.abort.abort();dictation=null;
 transcriptJob?.abort.abort();
 if(speechCapture)stopSpeechCapture();
 transcriptMessage='';
});
