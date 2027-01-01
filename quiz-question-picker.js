(function(root){
  'use strict';
  const HISTORY_KEY = 'skinners-pub-quiz-history-v1';
  const shuffle = items => {
    const result = items.slice();
    for(let i=result.length-1; i>0; i--){
      const j=Math.floor(Math.random()*(i+1));
      [result[i],result[j]]=[result[j],result[i]];
    }
    return result;
  };
  const banks = Object.fromEntries(Object.entries(root.QuizQuestionData).map(([key, text])=>[
    key, text.trim().split('\n').map(line=>{
      const [q, ...answers] = line.split('|');
      if(answers.length!==4 || new Set(answers).size!==4) throw new Error('Invalid question: '+q);
      return {id:key+'|'+q, q, answers, correct:0, image:''};
    })
  ]));
  let memory={};
  function history(){
    try {const saved=JSON.parse(root.localStorage.getItem(HISTORY_KEY)||'{}'); if(saved&&typeof saved==='object'&&!Array.isArray(saved))return saved;}catch(e){}
    return memory;
  }
  function save(h){memory=h;try{root.localStorage.setItem(HISTORY_KEY, JSON.stringify(h));}catch(e){}}
  function pick(n, keys, labels){
    const chosen=[...new Set(keys)].filter(k=>banks[k]?.length);
    if(!Number.isInteger(n)||n<1||!chosen.length)throw Error('Choose at least one category.');
    if(n>chosen.reduce((sum,k)=>sum+banks[k].length,0))throw Error('Not enough unique questions.');
    const h=history(), queues={}, output=[];
    for(const key of chosen){
      const bank=banks[key], ids=new Set(bank.map(q=>q.id));
      const previous=[...new Set(Array.isArray(h[key])?h[key]:[])].filter(id=>ids.has(id));
      const oldSet=new Set(previous);
      const byId=new Map(bank.map(q=>[q.id,q]));
      // Fresh questions first; only after exhausting the unused pool, reuse least recently seen.
      queues[key]=shuffle(bank.filter(q=>!oldSet.has(q.id))).concat(previous.map(id=>byId.get(id)));
      h[key]=previous;
    }
    // Round robin across shuffled selected categories: all selected categories represented where count permits.
    while(output.length<n){
      for(const key of shuffle(chosen)){
        if(output.length===n)break;
        const item=queues[key].shift();
        if(!item)continue;
        h[key]=h[key].filter(id=>id!==item.id);
        h[key].push(item.id);
        const answers=shuffle(item.answers);
        output.push({q:item.q,answers,correct:answers.indexOf(item.answers[item.correct]),image:item.image,category:labels[key]?.label||key});
      }
    }
    save(h);
    return output;
  }
  root.QuizQuestions={pick,banks,shuffle};
})(globalThis);
