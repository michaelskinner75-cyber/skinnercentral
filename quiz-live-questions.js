(function(root){
'use strict';
const API='https://the-trivia-api.com/v2/questions';
const HISTORY='skinners-quiz-online-history-v1';
const query={
 general:{categories:'general_knowledge'},
 movies:{categories:'film_and_tv'},
 pub:{categories:'sport_and_leisure,food_and_drink,history,geography,science,society_and_culture,general_knowledge'},
 disney:{tags:'org:disney'},
 logos:{tags:'org:brands'},
 lines:{tags:'topic:film-quotes'},
 lyrics:{categories:'music'}
};
const normal=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function loadHistory(){try{const h=JSON.parse(root.localStorage.getItem(HISTORY)||'[]');return Array.isArray(h)?h.filter(v=>typeof v==='string'):[]}catch{return[]}}
function oldHistory(){
 try{
  const h=JSON.parse(root.localStorage.getItem('skinners-pub-quiz-history-v1')||'{}');
  return Object.values(h).flatMap(v=>Array.isArray(v)?v.map(id=>normal(String(id).split('|').slice(1).join('|'))):[]);
 }catch{return[]}
}
const distinctLatest=items=>[...new Set(items.slice().reverse())].reverse();
let memory=distinctLatest([...oldHistory(),...loadHistory()]);
function remember(items){
 const combined=[...loadHistory(),...memory,...items.map(x=>normal(x.q))];
 memory=distinctLatest(combined).slice(-8000);
 try{root.localStorage.setItem(HISTORY,JSON.stringify(memory))}catch{}
}
function plain(s){return typeof s==='string'&&s.trim().length>0&&s.length<=600}
function safeMusicQuestion(q){
 // Keep this category to textual song-title trivia; do not pull lyric excerpts.
 return /\b(song title|title of (?:the|a|this) song|which song|what song|which single|what single|name (?:of )?(?:the|this) song)\b/i.test(q)
  && !/\b(lyrics?|chorus|verse|line|words|singing|sang the words|begins|starts|opens|contains|phrase)\b/i.test(q);
}
function validCategory(k,row){
 if(!row||row.type!=='text_choice')return false;
 if(query[k]?.tags && !row.tags?.includes(query[k].tags))return false;
 if(query[k]?.categories && !query[k].categories.split(',').includes(row.category))return false;
 if(k==='lyrics' && !safeMusicQuestion(row.question?.text||''))return false;
 if(k==='logos' && !/\b(logo|emblem|symbol|mascot|badge|brand|trademark|slogan|company|manufacturer)\b/i.test(row.question?.text||''))return false;
 return true;
}
async function remote(k,needed){
 if(!query[k])return [];
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);
 try{
  const url=new URL(API);
  for(const [key,val] of Object.entries(query[k]))url.searchParams.set(key,val);
  url.searchParams.set('types','text_choice');
  url.searchParams.set('limit',String(Math.min(50,Math.max(15,needed*4))));
  const r=await root.fetch(url.toString(),{signal:controller.signal,cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
  if(!r.ok)return [];
  const items=await r.json();
  if(!Array.isArray(items))return [];
  return items.filter(row=>validCategory(k,row)).flatMap(row=>{
   const q=row.question?.text, correct=row.correctAnswer, wrong=row.incorrectAnswers;
   if(!plain(q)||!plain(correct)||!Array.isArray(wrong)||wrong.length!==3||!wrong.every(plain))return [];
   const choices=[correct,...wrong].map(v=>v.trim());
   if(new Set(choices.map(normal)).size!==4)return [];
   const answers=root.QuizQuestions.shuffle(choices);
   return [{q:q.trim(),answers,correct:answers.indexOf(correct.trim()),image:'',source:'online'}];
  });
 }catch{return []}finally{clearTimeout(timer)}
}
function pricePuzzles(n){
 const products=['a jumper','a kettle','a pair of trainers','a coat','a microwave','a backpack','a toaster','a table lamp','a pair of jeans','a new game','a set of pans','a winter jacket','a toolbox','a football','a shirt','a pair of boots','a rug','a suitcase'];
 const percent=[10,15,20,25,30,40,50],out=[];
 for(let i=0;i<n*3;i++){
  const item=products[Math.floor(Math.random()*products.length)],cost=(Math.floor(Math.random()*45)+6)*2,off=percent[Math.floor(Math.random()*percent.length)];
  const amount=Math.round(cost*100*(100-off)/100),format=p=>'£'+(p/100).toFixed(2);
  const values=[amount,Math.round(cost*100-(cost*off/2)),Math.round(cost*100+cost*off),Math.round(cost*100)];
  if(new Set(values).size!==4)continue;
  const answers=root.QuizQuestions.shuffle(values.map(format));
  out.push({q:'In this shop, '+item+' is £'+cost+' with '+off+'% off. What is the sale price?',answers,correct:answers.indexOf(format(amount)),image:'',source:'generated'});
 }
 return out;
}
async function pick(n,keys,labels){
 const selected=[...new Set(keys)].filter(k=>root.QuizQuestions.banks[k]?.length);
 if(!selected.length||!Number.isInteger(n)||n<1)throw Error('Choose at least one category.');
 const schedule=[];
 while(schedule.length<n)for(const k of root.QuizQuestions.shuffle(selected)){if(schedule.length===n)break;schedule.push(k)}
 const counts=Object.fromEntries(selected.map(k=>[k,schedule.filter(v=>v===k).length]));
 const online=await Promise.all(selected.map(k=>remote(k,counts[k])));
 const queues={}, localQueues={}, history=distinctLatest([...memory,...loadHistory()]),recent=new Set(history),rank=new Map(history.map((q,i)=>[q,i])),used=new Set(),records=[];
 for(let i=0;i<selected.length;i++){
  const key=selected[i], pool=online[i];
  if(key==='price')pool.push(...pricePuzzles(counts[key]));
  const checked=new Set();
  queues[key]=pool.filter(x=>{const id=normal(x.q);if(!id||recent.has(id)||checked.has(id))return false;checked.add(id);return true});
  const bank=root.QuizQuestions.banks[key];
  localQueues[key]=root.QuizQuestions.shuffle(bank.filter(q=>!recent.has(normal(q.q)))).concat(bank.filter(q=>recent.has(normal(q.q))).sort((a,b)=>rank.get(normal(a.q))-rank.get(normal(b.q))));
 }
 for(const key of schedule){
  let item;
  while(queues[key].length&&!item){const q=queues[key].shift();if(!used.has(normal(q.q)))item=q;}
  if(!item){
   // Fresh local questions first, then least recently played; never repeat within the game.
   let q;
   while(localQueues[key].length&&!q){
    const candidate=localQueues[key].shift();
    if(!used.has(normal(candidate.q)))q=candidate;
   }
   if(!q)throw Error('Not enough unique questions.');
   const answers=root.QuizQuestions.shuffle(q.answers);
   item={q:q.q,answers,correct:answers.indexOf(q.answers[q.correct]),image:q.image||'',source:'local'};
  }
  used.add(normal(item.q));records.push({...item,category:labels[key]?.label||key});
 }
 remember(records);
 return records;
}
root.QuizLiveQuestions={pick,remote,pricePuzzles};
})(globalThis);
