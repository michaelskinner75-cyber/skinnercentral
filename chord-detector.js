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
  if(!Number.isFinite(max)||max< -101)return {chroma,bass,peaks:0};
  const cutoff=Math.max(-112,max-48);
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
  let totalPower=0;for(let i=lo;i<=hi;i++)if(Number.isFinite(db[i]))totalPower+=Math.pow(10,(db[i]-max)/10);
  const tonalPower=peaks.map(p=>p.amp*p.amp).sort((a,b)=>b-a).slice(0,10).reduce((sum,v)=>sum+v,0);
  const tonality=totalPower>0?Math.min(1,tonalPower/totalPower):0;
  return {chroma:normalise(chroma),bass:normalise(bass),peaks:peaks.length,tonality};
 }
 function classify(chroma,bass=Array(12).fill(0),types='all',relaxed=false){
  if(!chroma||chroma.length!==12)return null;
  const c=normalise(Array.from(chroma,v=>Math.max(0,Number(v)||0))),b=normalise(Array.from(bass,v=>Math.max(0,Number(v)||0)));
  const peak=Math.max(...c),strong=c.filter(v=>v>=Math.max(.035,peak*.14)).length;
  if(peak<=0||strong<(relaxed?2:3))return null;
  const candidates=[];
  for(let r=0;r<12;r++)for(const t of templates){
   if(types==='basic'&&!['','m'].includes(t.suffix))continue;
   const pcs=t.notes.map(n=>mod(r+n)),mandatory=t.mandatory.map(n=>c[mod(r+n)]);
   const total=pcs.reduce((s,n)=>s+c[n],0),min=Math.min(...mandatory),balance=Math.min(1,min/(peak*.6));
   if(min<Math.max(relaxed?.008:.018,peak*(relaxed?.04:.09)))continue;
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
  if(top.support<(relaxed?.33:.54)||top.score<(relaxed?.31:.49)||top.balance<(relaxed?.08:.22))return null;
  const confidence=relaxed?'Low':top.support>.78&&margin>.055&&top.balance>.48?'High':top.support>.64&&margin>.022?'Medium':'Low';
  return {...top,margin,confidence,alternatives:candidates.slice(1,3).map(x=>x.name)};
 }
 // Direct FFT fallback for browsers whose AnalyserNode time-domain works
 // but frequency data is unexpectedly quiet. Nothing is recorded or uploaded.
 const plans=new Map();
 function spectrumFromWave(wave){
  const n=wave.length;if(!n||(n&(n-1)))return null;let plan=plans.get(n);
  if(!plan){const bits=Math.log2(n),rev=new Uint32Array(n),win=new Float32Array(n),cos=new Float32Array(n/2),sin=new Float32Array(n/2);let sum=0;
   for(let i=0;i<n;i++){let j=i,v=0;for(let k=0;k<bits;k++){v=(v<<1)|(j&1);j>>>=1}rev[i]=v;win[i]=.42-.5*Math.cos(2*Math.PI*i/(n-1))+.08*Math.cos(4*Math.PI*i/(n-1));sum+=win[i]}
   for(let i=0;i<n/2;i++){cos[i]=Math.cos(-2*Math.PI*i/n);sin[i]=Math.sin(-2*Math.PI*i/n)}plan={rev,win,cos,sin,sum};plans.set(n,plan)}
  const re=new Float32Array(n),im=new Float32Array(n);
  for(let i=0;i<n;i++)re[plan.rev[i]]=wave[i]*plan.win[i];
  for(let width=2;width<=n;width*=2){const half=width/2,step=n/width;for(let a=0;a<n;a+=width)for(let j=0;j<half;j++){const k=j*step,i=a+j,l=i+half,tr=plan.cos[k]*re[l]-plan.sin[k]*im[l],ti=plan.sin[k]*re[l]+plan.cos[k]*im[l];re[l]=re[i]-tr;im[l]=im[i]-ti;re[i]+=tr;im[i]+=ti}}
  const db=new Float32Array(n/2);for(let i=0;i<db.length;i++)db[i]=20*Math.log10(Math.max(1e-8,2*Math.hypot(re[i],im[i])/plan.sum));return db;
 }
 class Stabilizer{
  constructor(){this.reset()}
  reset(){this.chroma=Array(12).fill(0);this.bass=Array(12).fill(0);this.current=null;this.pending=null;this.count=0;this.empty=0;this.last=null}
  frame(data,types='all',sensitive=true){
   if(!data||data.peaks<3||(data.tonality!==undefined&&data.tonality<.045)){
    this.empty++;this.pending=null;this.count=0;if(this.empty>=3){this.current=null;this.chroma.fill(0);this.bass.fill(0)}return {current:this.current,changed:false,uncertain:true};
   }
   this.chroma=this.chroma.map((v,i)=>v*.3+data.chroma[i]*.7);this.bass=this.bass.map((v,i)=>v*.3+data.bass[i]*.7);
   let candidate=classify(this.chroma,this.bass,types);
   if(sensitive&&(!candidate||candidate.confidence==='Low')){
    const rough=classify(this.chroma,this.bass,'basic',true);if(!candidate||rough&&rough.score>candidate.score-.08)candidate=rough||candidate;
   }
   if(!candidate||(!sensitive&&candidate.confidence==='Low')){
    this.empty++;this.pending=null;this.count=0;if(this.empty>=5)this.current=null;return {current:this.current,changed:false,uncertain:true,candidate};
   }
   this.empty=0;
   if(this.current?.name===candidate.name){this.current=candidate;this.pending=null;this.count=0;return {current:this.current,changed:false,uncertain:candidate.confidence==='Low'}}
   if(this.pending===candidate.name)this.count++;else{this.pending=candidate.name;this.count=1}
   const needed=candidate.confidence==='Low'?3:2;
   if(this.count>=needed){const changed=this.last!==candidate.name;this.current=candidate;this.last=candidate.name;this.pending=null;this.count=0;return {current:this.current,changed,uncertain:candidate.confidence==='Low',candidate}}
   return {current:this.current,changed:false,uncertain:true,candidate};
  }
 }
 const api={NOTES,extract,classify,spectrumFromWave,Stabilizer};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ChordDetector=api;
})(typeof window!=='undefined'?window:globalThis);
