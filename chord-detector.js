(function(root){'use strict';
 const NOTES=['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
 const mod=n=>((n%12)+12)%12;
 const normalise=a=>{const s=a.reduce((x,y)=>x+y,0);return s>0?a.map(v=>v/s):a.slice()};
 const templates=[
  {suffix:'',notes:[0,4,7],mandatory:[0,4,7],extra:null},
  {suffix:'m',notes:[0,3,7],mandatory:[0,3,7],extra:null},
  {suffix:'7',notes:[0,4,7,10],mandatory:[0,4,7],extra:10},
  {suffix:'maj7',notes:[0,4,7,11],mandatory:[0,4,7],extra:11},
  {suffix:'m7',notes:[0,3,7,10],mandatory:[0,3,7],extra:10},
  {suffix:'sus2',notes:[0,2,7],mandatory:[0,2,7],extra:null},
  {suffix:'sus4',notes:[0,5,7],mandatory:[0,5,7],extra:null},
  {suffix:'dim',notes:[0,3,6],mandatory:[0,3,6],extra:null}
 ];
 function extract(db,sampleRate,fftSize){
  const chroma=Array(12).fill(0),bass=Array(12).fill(0),peaks=[],step=sampleRate/fftSize;
  const lo=Math.max(2,Math.ceil(55/step)),hi=Math.min(db.length-2,Math.floor(2400/step));
  let max=-Infinity;for(let i=lo;i<=hi;i++)if(db[i]>max)max=db[i];
  if(!Number.isFinite(max)||max< -89)return {chroma,bass,peaks:0};
  const cutoff=Math.max(-97,max-43);
  for(let i=lo;i<=hi;i++){
   const a=db[i-1],b=db[i],c=db[i+1];
   if(b<cutoff||b<=a||b<c||!Number.isFinite(a+c))continue;
   const denom=a-2*b+c,delta=denom?Math.max(-.5,Math.min(.5,.5*(a-c)/denom)):0;
   const freq=(i+delta)*step,level=b-.25*(a-c)*delta;
   const midi=69+12*Math.log2(freq/440),nearest=Math.round(midi),detune=Math.abs(midi-nearest);
   if(detune>.48)continue;
   const amp=Math.pow(10,(level-max)/20);
   peaks.push({freq,pc:mod(nearest),amp,level,detune});
  }
  // Suppress upper partials of a lower-frequency peak, especially thirds/fifths
  // in the overtone series. Avoid treating guitar timbre as separate notes.
  for(let i=0;i<peaks.length;i++){
   const p=peaks[i];let harmonic=1;
   for(let j=0;j<i;j++){
    const q=peaks[j],ratio=p.freq/q.freq,k=Math.round(ratio);
    if(k<2||k>8||q.amp<p.amp*.34)continue;
    if(Math.abs(1200*Math.log2(ratio/k))<32){
     const typical=q.amp/Math.pow(k,1.25);const factor=p.pc===q.pc?.7:p.amp<=typical*1.9?.23:Math.max(.58,1-typical/p.amp);harmonic=Math.min(harmonic,factor);if(harmonic===.23)break;
    }
   }
   const w=Math.pow(p.amp,.82)*harmonic*Math.min(1,Math.sqrt(520/p.freq))*(1-.55*p.detune);
   chroma[p.pc]+=w;
   if(p.freq<330)bass[p.pc]+=w*Math.pow(140/p.freq,.45);
  }
  return {chroma:normalise(chroma),bass:normalise(bass),peaks:peaks.length};
 }
 function classify(chroma,bass=Array(12).fill(0),types='all'){
  if(!chroma||chroma.length!==12)return null;
  const c=normalise(Array.from(chroma,v=>Math.max(0,Number(v)||0))),b=normalise(Array.from(bass,v=>Math.max(0,Number(v)||0)));
  const peak=Math.max(...c),strong=c.filter(v=>v>=Math.max(.035,peak*.14)).length;
  if(peak<=0||strong<3)return null;
  const candidates=[];
  for(let r=0;r<12;r++)for(const t of templates){
   if(types==='basic'&&!['','m'].includes(t.suffix))continue;
   const pcs=t.notes.map(n=>mod(r+n)),mandatory=t.mandatory.map(n=>c[mod(r+n)]);
   const total=pcs.reduce((s,n)=>s+c[n],0),min=Math.min(...mandatory),balance=Math.min(1,min/(peak*.6));
   if(min<Math.max(.018,peak*.09))continue;
   if(t.extra!==null){const seventh=c[mod(r+t.extra)];if(seventh<Math.max(.09,peak*.31))continue;}
   // Penalise extra complexity; require real support for each note.
   const extraPenalty=t.extra===null?0:.077;
   const specialPenalty=['sus2','sus4','dim'].includes(t.suffix)?.035:0;
   const score=.76*total+.16*balance+.08*b[r]-extraPenalty-specialPenalty;
   candidates.push({root:NOTES[r],suffix:t.suffix,name:NOTES[r]+t.suffix,score,support:total,balance});
  }
  candidates.sort((a,b)=>b.score-a.score);
  if(!candidates.length)return null;
  const top=candidates[0],second=candidates.find(x=>x.name!==top.name),margin=top.score-(second?.score||0);
  if(top.support<.54||top.score<.49||top.balance<.22)return null;
  const confidence=top.support>.78&&margin>.055&&top.balance>.48?'High':top.support>.64&&margin>.022?'Medium':'Low';
  return {...top,margin,confidence,alternatives:candidates.slice(1,3).map(x=>x.name)};
 }
 class Stabilizer{
  constructor(){this.reset()}
  reset(){this.chroma=Array(12).fill(0);this.bass=Array(12).fill(0);this.current=null;this.pending=null;this.count=0;this.empty=0;this.last=null}
  frame(data,types='all'){
   if(!data||data.peaks<3){
    this.empty++;this.pending=null;this.count=0;if(this.empty>=3){this.current=null;this.chroma.fill(0);this.bass.fill(0)}return {current:this.current,changed:false,uncertain:true};
   }
   this.chroma=this.chroma.map((v,i)=>v*.35+data.chroma[i]*.65);this.bass=this.bass.map((v,i)=>v*.35+data.bass[i]*.65);
   const candidate=classify(this.chroma,this.bass,types);
   if(!candidate||candidate.confidence==='Low'){
    this.empty++;this.pending=null;this.count=0;if(this.empty>=5)this.current=null;return {current:this.current,changed:false,uncertain:true,candidate};
   }
   this.empty=0;
   if(this.current?.name===candidate.name){this.current=candidate;this.pending=null;this.count=0;return {current:this.current,changed:false,uncertain:false}}
   if(this.pending===candidate.name)this.count++;else{this.pending=candidate.name;this.count=1}
   if(this.count>=2){const changed=this.last!==candidate.name;this.current=candidate;this.last=candidate.name;this.pending=null;this.count=0;return {current:this.current,changed,uncertain:false}}
   return {current:this.current,changed:false,uncertain:true,candidate};
  }
 }
 const api={NOTES,extract,classify,Stabilizer};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ChordDetector=api;
})(typeof window!=='undefined'?window:globalThis);
