(()=>{'use strict';
const $=id=>document.getElementById(id),names=['E','A','D','G','B','e'],openMidi=[40,45,50,55,59,64],pitch=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
const chords={C:{f:[-1,3,2,0,1,0],desc:'C major · Start from the A string.'},G:{f:[3,2,0,0,0,3],desc:'G major · Play all six strings.'},D:{f:[-1,-1,0,2,3,2],desc:'D major · Start from the D string.'},A:{f:[-1,0,2,2,2,0],desc:'A major · Start from the A string.'},E:{f:[0,2,2,1,0,0],desc:'E major · Play all six strings.'},Am:{f:[-1,0,2,2,1,0],desc:'A minor · Start from the A string.'},Em:{f:[0,2,2,0,0,0],desc:'E minor · Play all six strings.'},Dm:{f:[-1,-1,0,2,3,1],desc:'D minor · Start from the D string.'},A7:{f:[-1,0,2,0,2,0],desc:'A dominant seventh.'},E7:{f:[0,2,0,1,0,0],desc:'E dominant seventh.'},F:{f:[1,3,3,2,1,1],desc:'F major · First-fret barre.'},Bm:{f:[-1,2,4,4,3,2],desc:'B minor · Second-fret barre.'},B:{f:[-1,2,4,4,4,2],desc:'B major · Second-fret barre.'},Cm:{f:[-1,3,5,5,4,3],desc:'C minor · Third-fret barre.'},'F♯m':{f:[2,4,4,2,2,2],desc:'F sharp minor · Second-fret barre.'},Gm:{f:[3,5,5,3,3,3],desc:'G minor · Third-fret barre.'},B7:{f:[-1,2,1,2,0,2],desc:'B dominant seventh.'},C7:{f:[-1,3,2,3,1,0],desc:'C dominant seventh.'},D7:{f:[-1,-1,0,2,1,2],desc:'D dominant seventh.'},G7:{f:[3,2,0,0,0,1],desc:'G dominant seventh.'}};
let frets=[0,0,0,0,0,0],startFret=1,mode='play',selectedChord='C',jamChord='G',capoFret=0,freeFrets=[0,0,0,0,0,0],freeStart=1,ctx=null,master=null,metroTimer=null,beatIndex=0,nextTick=0,lastTick=0;
let exercise='chord',targetIndex=0,correct=0,attempts=0,solved=false,revealed=false,rhythmIndex=0;
const practiceChords=['Em','A','D','G','C','Am','E','Dm','A7','E7','F','Bm'],practiceNotes=['G','C','A','D','B','F','E','C♯','G♯','F♯'],rhythm=['down','down','up','up','down','up'];
const label=(m)=>pitch[m%12],fullNote=m=>label(m)+(Math.floor(m/12)-1),hz=m=>440*Math.pow(2,(m-69)/12),shape=arr=>arr.map(f=>f<0?'X':f).join(' · ');
function audioContext(){
 if(!ctx){const AC=window.AudioContext||window.webkitAudioContext;if(!AC){$('soundBadge').textContent='Audio unsupported';return null}ctx=new AC();master=ctx.createGain();master.gain.value=Number($('volume').value)/100*.65;const compressor=ctx.createDynamicsCompressor();compressor.threshold.value=-16;compressor.ratio.value=5;master.connect(compressor);compressor.connect(ctx.destination)}
 if(ctx.state==='suspended')ctx.resume().catch(()=>{});$('soundBadge').textContent='Sound enabled';return ctx;
}
const noteBuffers=new Map();
function bufferFor(midi,tone){
 const key=midi+'-'+tone;if(noteBuffers.has(key))return noteBuffers.get(key);
 const sr=ctx.sampleRate,f=hz(midi),period=Math.max(2,Math.round(sr/f)),duration=tone==='nylon'?1.35:tone==='electric'?2.55:2.15;
 const n=Math.floor(sr*duration),b=ctx.createBuffer(1,n,sr),d=b.getChannelData(0),ring=new Float32Array(period);
 for(let i=0;i<period;i++)ring[i]=(Math.random()*2-1)*.78;
 let prev=0;const decay=tone==='nylon'?.992:tone==='electric'?.998:.996,smooth=tone==='nylon'?.68:tone==='electric'?.35:.52;
 for(let i=0;i<n;i++){const k=i%period,v=ring[k],w=ring[(k+1)%period];ring[k]=decay*(smooth*v+(1-smooth)*w);prev=prev*.16+v*.84;d[i]=(tone==='electric'?Math.tanh(prev*1.6)*.7:prev)*Math.min(1,i/20)*Math.pow(1-i/n,2)}
 noteBuffers.set(key,b);return b;
}
function sound(midi,offset=0,vel=.9){
 if(!audioContext())return;const src=ctx.createBufferSource(),gain=ctx.createGain(),filter=ctx.createBiquadFilter(),tone=$('tone').value;
 src.buffer=bufferFor(midi,tone);filter.type='lowpass';filter.frequency.value=tone==='nylon'?2700:tone==='electric'?4800:6500;gain.gain.value=vel*.32;src.connect(filter);filter.connect(gain);gain.connect(master);src.start(ctx.currentTime+offset);
}
function strumFeedback(i,f){
 const el=$('strumPad').children[i];if(el){el.classList.add('hit');setTimeout(()=>el.classList.remove('hit'),250)}
 const match=$('fretboard').querySelector('[data-string="'+i+'"][data-fret="'+f+'"]');if(match){match.classList.add('flash');setTimeout(()=>match.classList.remove('flash'),230)}
}
function stringMidi(i){return openMidi[i]+frets[i]+(mode==='jam'?capoFret:0)}
function playString(i,offset=0,report=true){const f=frets[i];if(f<0)return false;sound(stringMidi(i),offset);if(offset)window.setTimeout(()=>strumFeedback(i,f),offset*1000);else strumFeedback(i,f);if(report)$('playedNote').textContent=names[i]+' string · '+fullNote(stringMidi(i));return true}
function renderBoard(){
 const board=$('fretboard');board.replaceChildren();let cell=(tag,cls,value)=>{let x=document.createElement(tag);x.className=cls;x.textContent=value;return x};
 board.append(cell('div','fret-head','Open'));
 for(let f=startFret;f<startFret+6;f++)board.append(cell('div','fret-head',f+([3,5,7,9,12,15,17].includes(f)?' •':'')));
 for(let i=0;i<6;i++){
  const lab=cell('button','stringlabel '+(frets[i]===0?'open':frets[i]<0?'muted':''),names[i]);lab.type='button';lab.dataset.string=i;lab.dataset.fret=String(frets[i]<=0?frets[i]:0);
  let small=cell('small','',frets[i]<0?'X':frets[i]===0?'0':'Open');lab.append(small);lab.setAttribute('aria-label',names[i]+' string '+(frets[i]<0?'muted, open string':frets[i]===0?'open, mute string':'fretted, open string'));lab.addEventListener('click',()=>{frets[i]=frets[i]===0?-1:0;renderInstrument();if(frets[i]===0){playString(i);noteCheck(i,0)}});board.append(lab);
  for(let f=startFret;f<startFret+6;f++){let b=cell('button','fret'+(frets[i]===f?' selected':''),'');b.type='button';b.dataset.string=i;b.dataset.fret=f;b.style.setProperty('--thickness',(3.5-i*.45)+'px');b.setAttribute('aria-label',names[i]+' string fret '+f+' '+fullNote(openMidi[i]+f));b.setAttribute('aria-pressed',String(frets[i]===f));b.append(cell('span','note',label(openMidi[i]+f)));b.addEventListener('click',()=>{frets[i]=f;renderInstrument();playString(i);noteCheck(i,f)});board.append(b)}
 }
 document.querySelectorAll('[data-start]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.start===startFret)));
}
function renderPad(){
 const pad=$('strumPad');if(!pad.children.length){for(let i=0;i<6;i++){const b=document.createElement('button');b.type='button';b.className='strum-string';b.dataset.string=i;b.style.setProperty('--thickness',(5-i*.65)+'px');let n=document.createElement('span'),wire=document.createElement('span'),label=document.createElement('span');n.className='string-name';wire.className='wire';label.className='pad-note';b.append(n,wire,label);b.addEventListener('click',e=>{if(e.detail===0){playString(i);noteCheck(i,frets[i])}});pad.append(b)}}
 [...pad.children].forEach((el,i)=>{el.classList.toggle('muted',frets[i]<0);el.firstChild.textContent=names[i];el.lastChild.textContent=frets[i]<0?'Mute':fullNote(stringMidi(i));el.setAttribute('aria-label','Pluck '+names[i]+' string '+el.lastChild.textContent)});
}
function renderInstrument(){renderBoard();renderPad()}
function loadChord(name){selectedChord=name;frets=chords[name].f.slice();startFret=1;renderInstrument();$('chordShape').textContent=shape(frets);$('chordInfo').textContent=chords[name].desc;document.querySelectorAll('[data-chord]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.chord===name)))}
function strum(direction,practice=true){audioContext();const seq=direction==='down'?[0,1,2,3,4,5]:[5,4,3,2,1,0];let n=0;for(let i of seq)if(playString(i,n*.038,false))n++;$('playedNote').textContent=(direction==='down'?'↓ Downstroke':'↑ Upstroke')+' · '+n+' strings';if(practice)rhythmCheck(direction)}
let gesture=null;
function stringAt(e){const rows=[...$('strumPad').children];for(let i=0;i<rows.length;i++){const r=rows[i].getBoundingClientRect();if(e.clientY<r.bottom)return i}return 5}
$('strumPad').addEventListener('pointerdown',e=>{if(e.button!==0&&e.pointerType==='mouse')return;if(gesture)return;e.preventDefault();audioContext();let i=stringAt(e);gesture={pointer:e.pointerId,first:i,last:i,moved:false};$('strumPad').setPointerCapture?.(e.pointerId);playString(i);noteCheck(i,frets[i])});
$('strumPad').addEventListener('pointermove',e=>{if(!gesture||gesture.pointer!==e.pointerId)return;let i=stringAt(e),last=gesture.last;if(i===last)return;let dir=i>last?1:-1;for(let s=last+dir;s!==i+dir;s+=dir)playString(s,0,false);gesture.last=i;gesture.moved=true});
function endGesture(e){if(!gesture||gesture.pointer!==e.pointerId)return;const g=gesture;gesture=null;if(g.moved&&Math.abs(g.last-g.first)>=2){const dir=g.last>g.first?'down':'up';$('playedNote').textContent=dir==='down'?'↓ Downstroke':'↑ Upstroke';rhythmCheck(dir)}}
$('strumPad').addEventListener('pointerup',endGesture);$('strumPad').addEventListener('pointercancel',()=>{gesture=null});
function feedback(s,kind=''){$('practiceFeedback').textContent=s;$('practiceFeedback').className='feedback '+kind}
function score(){ $('practiceScore').textContent=correct+' / '+attempts }
function resetChallenge(resetScore=false){
 if(resetScore){correct=attempts=0;targetIndex=0;score()}solved=false;revealed=false;rhythmIndex=0;feedback('');$('checkPractice').hidden=exercise!=='chord';$('practiceHint').hidden=exercise==='rhythm';
 if(exercise==='chord'){$('challengeTitle').textContent='Make the chord';$('targetLabel').textContent='Target chord';$('practiceTarget').textContent=practiceChords[targetIndex%practiceChords.length];$('practiceGuide').textContent='Select each required fret. Tap open strings to mute them (X). Check your shape.';frets=Array(6).fill(0);startFret=1;renderInstrument()}
 if(exercise==='note'){$('challengeTitle').textContent='Find the note';$('targetLabel').textContent='Tap any string/fret that makes';$('practiceTarget').textContent=practiceNotes[targetIndex%practiceNotes.length];$('practiceGuide').textContent='Find the target note on the fretboard. Every octave counts.';frets=Array(6).fill(0);startFret=1;renderInstrument()}
 if(exercise==='rhythm'){$('challengeTitle').textContent='Follow the strumming pattern';$('targetLabel').textContent='Next stroke';$('practiceTarget').textContent='↓ Down';$('practiceGuide').textContent='↓  ↓  ↑  ↑  ↓  ↑  • follow the arrows, using the strum buttons or swiping the strings. Try the metronome too.';frets=chords.Em.f.slice();startFret=1;renderInstrument()}
}
function noteCheck(i,f){if(mode!=='practice'||exercise!=='note'||solved||f<0)return;attempts++;let n=label(openMidi[i]+f);if(n===practiceNotes[targetIndex%practiceNotes.length]){if(!revealed)correct++;solved=true;feedback('Correct! '+fullNote(openMidi[i]+f)+' — tap Next.','ok')}else feedback('That was '+n+'. Try again.','bad');score()}
function checkShape(){if(mode!=='practice'||exercise!=='chord'||solved)return;attempts++;const f=chords[practiceChords[targetIndex%practiceChords.length]].f,match=f.filter((v,i)=>v===frets[i]).length;if(match===6){if(!revealed)correct++;solved=true;feedback('Perfect shape! Strum it, then tap Next.','ok')}else feedback(match+'/6 strings correct. Keep trying!','bad');score()}
function rhythmCheck(direction){if(mode!=='practice'||exercise!=='rhythm'||solved)return;attempts++;let target=rhythm[rhythmIndex];if(direction!==target){feedback('Try '+(target==='down'?'↓ Down':'↑ Up')+' next.','bad');score();return}correct++;rhythmIndex++;if(rhythmIndex===rhythm.length){solved=true;feedback('Pattern complete! Great work.','ok');$('practiceTarget').textContent='Complete ✓'}else{$('practiceTarget').textContent=rhythm[rhythmIndex]==='down'?'↓ Down':'↑ Up';feedback('Correct! '+rhythmIndex+'/'+rhythm.length+' strokes','ok')}score()}
function soundingChord(){const parts=jamChord.match(/^([A-G]♯?)(.*)$/);return pitch[(pitch.indexOf(parts[1])+capoFret)%12]+parts[2]}
function updateCapo(){$('capoValue').textContent=capoFret?'Fret '+capoFret:'Off (0)';$('capoSounding').textContent=soundingChord();renderPad()}
function chooseJam(name){if(!chords[name])return;jamChord=name;frets=chords[name].f.slice();$('jamActive').textContent=name;document.querySelectorAll('[data-jam-chord]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.jamChord===name)));updateCapo();$('playedNote').textContent=soundingChord()+' chord selected'}
function showMode(next){if(mode==='play'){freeFrets=frets.slice();freeStart=startFret}mode=next;document.body.classList.toggle('jam-mode',mode==='jam');document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-selected',String(b.dataset.mode===mode)));$('playIntro').hidden=mode!=='play';$('chordsPanel').hidden=mode!=='chords';$('practicePanel').hidden=mode!=='practice';$('jamPanel').hidden=mode!=='jam';$('capoPanel').hidden=mode!=='jam';$('fretboardPanel').hidden=mode==='jam';$('listenerPanel').hidden=mode!=='listen';$('instrumentGrid').hidden=mode==='listen';$('metroPanel').hidden=mode==='listen';if(mode==='listen')stopMetro();window.dispatchEvent(new CustomEvent('guitar-mode',{detail:mode}));if(mode==='play'){frets=freeFrets.slice();startFret=freeStart;renderInstrument()}if(mode==='jam')chooseJam(jamChord);if(mode==='chords')loadChord(selectedChord);if(mode==='practice')resetChallenge(true)}
const cowboy=['G','C','D','A','E','Am','Em','Dm'];
const extraGroups=[['Major & minor',['F','B','Bm','Cm','F♯m','Gm']],['Seventh',['A7','B7','C7','D7','E7','G7']]];
function jamButton(name){let b=document.createElement('button');b.type='button';b.dataset.jamChord=name;b.textContent=name;b.setAttribute('aria-pressed',String(name===jamChord));b.setAttribute('aria-label',name+' chord');b.addEventListener('pointerdown',e=>{if(e.pointerType!=='mouse'||e.button===0)chooseJam(name)});b.addEventListener('click',()=>chooseJam(name));return b}
const cowboyGrid=document.createElement('div');cowboyGrid.className='jam-group jam-cowboy';cowboy.forEach(name=>cowboyGrid.append(jamButton(name)));$('jamChords').append(cowboyGrid);
for(const [label,group] of extraGroups){const row=document.createElement('div');row.className='jam-group';const heading=document.createElement('span');heading.className='jam-group-label';heading.textContent=label;row.append(heading);group.forEach(name=>row.append(jamButton(name)));$('jamExtraChords').append(row)}
function metTick(accent,time){const o=ctx.createOscillator(),g=ctx.createGain();o.type='sine';o.frequency.value=accent?1120:750;g.gain.setValueAtTime(.001,time);g.gain.exponentialRampToValueAtTime(.15,time+.003);g.gain.exponentialRampToValueAtTime(.001,time+.055);o.connect(g);g.connect(master);o.start(time);o.stop(time+.06)}
function scheduleMetro(){if(!ctx||ctx.state!=='running')return;const interval=60/Number($('bpm').value);if(nextTick<ctx.currentTime-.4)nextTick=ctx.currentTime+.03;while(nextTick<ctx.currentTime+.12){let t=nextTick,beat=beatIndex;metTick(beat===0,t);setTimeout(()=>{if(metroTimer!==null){document.querySelectorAll('.beat').forEach((b,i)=>b.classList.toggle('on',i===beat));lastTick=performance.now()}},Math.max(0,(t-ctx.currentTime)*1000));beatIndex=(beatIndex+1)%4;nextTick+=interval}}
function stopMetro(){if(metroTimer!==null){clearInterval(metroTimer);metroTimer=null}$('toggleMetro').textContent='▶ Start';document.querySelectorAll('.beat').forEach(b=>b.classList.remove('on'))}
$('toggleMetro').addEventListener('click',()=>{if(metroTimer!==null){stopMetro();return}if(!audioContext())return;beatIndex=0;nextTick=ctx.currentTime+.08;metroTimer=setInterval(scheduleMetro,25);$('toggleMetro').textContent='■ Stop';scheduleMetro()});
$('bpm').addEventListener('input',()=>{$('bpmValue').textContent=$('bpm').value;if(metroTimer!==null&&ctx){nextTick=ctx.currentTime+.08;beatIndex=0}});
$('volume').addEventListener('input',()=>{if(master)master.gain.value=Number($('volume').value)/100*.65});
$('capo').addEventListener('input',()=>{capoFret=Math.max(0,Math.min(12,+$('capo').value));updateCapo();$('playedNote').textContent='Capo '+(capoFret?'fret '+capoFret:'off')+' · '+soundingChord()});
document.querySelectorAll('[data-mode]').forEach(b=>b.addEventListener('click',()=>showMode(b.dataset.mode)));
document.querySelectorAll('[data-start]').forEach(b=>b.addEventListener('click',()=>{startFret=+b.dataset.start;renderBoard()}));
$('clearFrets').addEventListener('click',()=>{frets=Array(6).fill(0);renderInstrument();$('playedNote').textContent='All strings open'});
Object.keys(chords).forEach(name=>{const b=document.createElement('button');b.type='button';b.dataset.chord=name;b.textContent=name;b.setAttribute('aria-pressed','false');b.addEventListener('click',()=>loadChord(name));$('chordButtons').append(b)});
$('hearChord').addEventListener('click',()=>{loadChord(selectedChord);strum('down',false)});
$('strumDown').addEventListener('click',()=>strum('down'));$('strumUp').addEventListener('click',()=>strum('up'));
$('exercise').addEventListener('change',()=>{exercise=$('exercise').value;resetChallenge(true)});
$('checkPractice').addEventListener('click',checkShape);$('nextPractice').addEventListener('click',()=>{targetIndex++;resetChallenge()});
$('practiceHint').addEventListener('click',()=>{revealed=true;if(exercise==='chord'){let name=practiceChords[targetIndex%practiceChords.length];$('practiceGuide').textContent='Hint: low E to high E: '+shape(chords[name].f)+' (X = mute).'}else if(exercise==='note'){const n=practiceNotes[targetIndex%practiceNotes.length];const options=[];for(let i=0;i<6;i++)for(let f=0;f<=6;f++)if(label(openMidi[i]+f)===n)options.push(names[i]+' string fret '+f);$('practiceGuide').textContent='Hint: '+options.slice(0,3).join(' or ')+'.'}});
document.addEventListener('keydown',e=>{if(/INPUT|SELECT|BUTTON/.test(document.activeElement?.tagName||''))return;const k=Number(e.key);if(k>=1&&k<=6)playString(k-1);else if(e.key==='ArrowDown'){e.preventDefault();strum('down')}else if(e.key==='ArrowUp'){e.preventDefault();strum('up')}});
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopMetro()});renderInstrument();
})();
