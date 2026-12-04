class FrameBuffer extends AudioWorkletProcessor {
 constructor(){
  super();
  this.buffer=new Float32Array(4096);
  this.used=0;
  this.port.onmessage=event=>{
   if(event.data==='flush'){
    this.emit();
    this.port.postMessage({flushed:true});
   }
  };
 }
 emit(){
  if(!this.used)return;
  const samples=this.buffer.slice(0,this.used);
  this.port.postMessage({samples},[samples.buffer]);
  this.used=0;
 }
 process(inputs){
  const source=inputs[0]?.[0];
  if(!source)return true;
  let offset=0;
  while(offset<source.length){
   const n=Math.min(this.buffer.length-this.used,source.length-offset);
   this.buffer.set(source.subarray(offset,offset+n),this.used);
   this.used+=n;
   offset+=n;
   if(this.used===this.buffer.length)this.emit();
  }
  return true;
 }
}
registerProcessor('netyarn-frame-buffer',FrameBuffer);
