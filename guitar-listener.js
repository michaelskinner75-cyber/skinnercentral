(()=>{'use strict';
 const $=id=>document.getElementById(id),D=window.ChordDetector;
 if(!D||!$('listenerPanel'))return;
 let ctx=null,stream=null,source=null,analyser=null,muted=null,timer=null,generation=0,started=0,running=false,pending=false,history=[],lastLevel=0;
 const stable=new D.Stabilizer();
 const status=(message,kind='')=>{$('listenStatus').textContent=message;$('listenStatus').dataset.kind=kind};
 const fmt=s=>String(Math.floor(s/60)).padStart(2,'0')+':'+String(Math.floor(s%60)).padStart(2,'0');
 function updateButtons(){
  $('startListen').disabled=running||pending;
  $('stopListen').disabled=!running&&!pending;
  $('listenIndicator').classList.toggle('on',running);
  $('listenIndicator').textContent=running?'● Live mic':pending?'Connecting…':'Mic off';
 }
 function drawHistory(){
  const list=$('chordHistory');list.replaceChildren();
  if(!history.length){const p=document.createElement('p');p.className='hint';p.textContent='Detected chord changes will appear here.';list.append(p);$('copyChords').disabled=true;$('clearChords').disabled=true;return}
  $('copyChords').disabled=false;$('clearChords').disabled=false;
  for(const h of history.slice(-30).reverse()){
   const row=document.createElement('div');row.className='detected-row';
   const time=document.createElement('span');time.className='detected-time';time.textContent=fmt(h.at);
   const name=document.createElement('strong');name.textContent=h.name;
   const conf=document.createElement('span');conf.textContent=h.confidence+' match';conf.className='detected-confidence';
   row.append(time,name,conf);list.append(row)
  }
 }
 function display(chord,uncertain=false){
  $('liveChord').textContent=chord?.name||'—';
  $('liveChord').classList.toggle('uncertain',uncertain);
  $('chordConfidence').textContent=chord?uncertain?'Listening for a clearer chord…':chord.confidence+' match':'No clear chord yet';
  $('chordConfidence').dataset.quality=chord&&!uncertain?chord.confidence.toLowerCase():'none';
  $('chordInfoLive').textContent=chord?uncertain?'Last stable estimate; waiting for the next chord.':'Estimated from the harmonic notes in the sound.':'Play music or a clean chord near your microphone.';
 }
 function drawLevel(db){
  // Smooth the meter without storing audio.
  let scaled=Math.max(0,Math.min(1,(db+65)/45));lastLevel=lastLevel*.25+scaled*.75;
  $('inputMeterFill').style.width=Math.round(lastLevel*100)+'%';
  $('inputLevel').textContent=db < -58?'Quiet':db> -8?'Too loud':db> -40?'Good signal':'Low signal';
 }
 function stop(reason='Microphone stopped. Your last chord estimates are below.'){
  generation++;pending=false;running=false;
  if(timer!==null)clearInterval(timer);timer=null;
  if(stream){for(const track of stream.getTracks())track.stop();stream=null}
  try{source?.disconnect();analyser?.disconnect();muted?.disconnect()}catch{}source=analyser=muted=null;
  if(ctx){const old=ctx;ctx=null;old.close().catch(()=>{})}
  stable.reset();lastLevel=0;$('inputMeterFill').style.width='0%';$('inputLevel').textContent='Mic off';updateButtons();
  if(reason){status(reason);$('chordInfoLive').textContent=history.length?'Last detected chord shown. Start again for a new session.':'Tap Start listening to begin.';$('liveChord').classList.remove('uncertain');$('chordConfidence').textContent=history.length?'Session ended':'Ready'}
 }
 function process(spec,wave){
  if(!running||!ctx||!analyser)return;
  analyser.getFloatTimeDomainData(wave);let power=0;for(let i=0;i<wave.length;i++)power+=wave[i]*wave[i];let db=20*Math.log10(Math.max(1e-9,Math.sqrt(power/wave.length)));
  drawLevel(db);
  let spectral=null;
  if(db> -62){analyser.getFloatFrequencyData(spec);spectral=D.extract(spec,ctx.sampleRate,analyser.fftSize)}
  const result=stable.frame(spectral,$('detectMode').value);
  display(result.current,result.uncertain);
  if(result.changed&&result.current){
   history.push({name:result.current.name,confidence:result.current.confidence,at:Math.max(0,(performance.now()-started)/1000)});
   if(history.length>150)history.shift();drawHistory();
  }
  if(db< -58)status('Listening… move closer to the music or raise its volume.');
  else if(result.current&&!result.uncertain)status('Live chord estimate • updates as the harmony changes.','live');
  else status('Listening… looking for a stable chord.','live');
 }
 async function start(){
  if(running||pending)return;
  if(!navigator.mediaDevices?.getUserMedia){status('Microphone access is unavailable. Open Guitar Practice in a browser over HTTPS.','error');return}
  const AC=window.AudioContext||window.webkitAudioContext;
  if(!AC){status('This browser does not support microphone analysis.','error');return}
  const current=++generation;pending=true;updateButtons();status('Allow microphone access when your phone asks.');
  let localCtx=null,localStream=null;
  try{
   // Create and resume during the button gesture for iOS Safari.
   localCtx=new AC();ctx=localCtx;const resume=localCtx.resume().catch(()=>{});
   localStream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:false,noiseSuppression:false,autoGainControl:false},video:false});
   if(current!==generation||$('listenerPanel').hidden){localStream.getTracks().forEach(t=>t.stop());if(localCtx.state!=='closed')localCtx.close().catch(()=>{});return}
   stream=localStream;await resume;
   if(localCtx.state==='suspended')await localCtx.resume();
   if(current!==generation)return;
   source=localCtx.createMediaStreamSource(stream);
   analyser=localCtx.createAnalyser();analyser.fftSize=16384;analyser.smoothingTimeConstant=.10;analyser.minDecibels=-105;analyser.maxDecibels=-10;
   muted=localCtx.createGain();muted.gain.value=0;source.connect(analyser);analyser.connect(muted);muted.connect(localCtx.destination);
   const spec=new Float32Array(analyser.frequencyBinCount),wave=new Float32Array(analyser.fftSize);
   history=[];drawHistory();stable.reset();display(null);started=performance.now();running=true;pending=false;updateButtons();status('Listening to the music nearby…','live');
   for(const track of stream.getAudioTracks())track.addEventListener('ended',()=>{if(current===generation)stop('Microphone was disconnected. Tap Start listening to retry.')},{once:true});
   timer=setInterval(()=>process(spec,wave),155);
  }catch(e){
   if(current!==generation){localStream?.getTracks().forEach(t=>t.stop());if(localCtx&&localCtx.state!=='closed')localCtx.close().catch(()=>{});return}
   stop('');
   const reason=e.name==='NotAllowedError'?'Microphone permission was denied. Allow access in your browser settings and try again.':e.name==='NotFoundError'?'No microphone was detected.':e.name==='NotReadableError'?'The microphone is in use or unavailable. Close other microphone apps and retry.':'Could not start audio analysis. Try reopening Guitar Practice.';
   status(reason,'error');
  }
 }
 $('startListen').addEventListener('click',start);
 $('stopListen').addEventListener('click',()=>stop());
 $('detectMode').addEventListener('change',()=>{stable.reset();display(null)});
 $('clearChords').addEventListener('click',()=>{history=[];drawHistory()});
 $('copyChords').addEventListener('click',async()=>{
  if(!history.length)return;const value=history.map(h=>fmt(h.at)+'  '+h.name).join('\n');
  try{await navigator.clipboard.writeText(value);status('Chord estimates copied.')}catch{status('Copy is unavailable in this browser. You can read the recent chord list.','error')}
 });
 window.addEventListener('guitar-mode',e=>{if(e.detail!=='listen'&&(running||pending))stop()});
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&(running||pending))stop('Microphone paused when you left the app. Tap Start listening to resume.')});
 window.addEventListener('pagehide',()=>{if(running||pending)stop('')});
 drawHistory();updateButtons();
})();
