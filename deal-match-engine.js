/* Shared-box, two-player, three-game match. Only the host holds the secret values. */
(function (root) {
  'use strict';
  const amounts=[1,10,50,100,500,1000,5000,10000,25000,50000,75000,100000,300000,500000,1000000,1500000,2000000,3500000,5000000,7500000,10000000,25000000];
  const waves=[5,3,3,3,3,2,1];
  function cleanName(value,fallback){return String(value||'').trim().slice(0,24)||fallback}
  function shuffled(rng){let a=amounts.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
  function active(s){return s.players.map((p,i)=>p.winnings===null?i:-1).filter(i=>i>=0)}
  function available(s){return s.values.map((_,i)=>i+1).filter(n=>n!==s.box&&!Object.hasOwn(s.opened,n))}
  function remaining(s){return s.values.filter((_,i)=>!Object.hasOwn(s.opened,i+1))}
  function startGame(s,rng){
    s.game++;s.values=shuffled(rng);s.box=1+Math.floor(rng()*22);s.opened={};s.wave=0;s.turn=(s.game-1)%2;
    s.phase='opening';s.toOpen=waves[0];s.offer=null;s.boxValue=null;s.pause=null;s.roundAck=null;s.lastOpened=null;
    s.players.forEach(p=>{p.winnings=null;p.decision=null});
    s.message='The game randomly selected shared Box '+s.box+'.';
  }
  function create(names,rng=Math.random,pauseEnabled=true){
    const s={game:0,pauseEnabled:!!pauseEnabled,players:names.map((name,i)=>({name:cleanName(name,'Player '+(i+1)),total:0,history:[],winnings:null,decision:null})),revision:0};
    startGame(s,rng);return s;
  }
  function finish(s){
    if(s.phase==='gameEnd'||s.phase==='matchEnd')return;
    s.boxValue=s.values[s.box-1];
    for(const p of s.players){if(p.winnings===null)p.winnings=s.boxValue;p.history.push(p.winnings);p.total+=p.winnings}
    s.phase=s.game===3?'matchEnd':'gameEnd';s.message='Shared Box '+s.box+' revealed.';s.toOpen=0;s.pause=null;s.roundAck=s.pauseEnabled?[false,false]:null;
  }
  function banker(s,rng){
    const remainingValues=remaining(s);const avg=remainingValues.reduce((a,b)=>a+b,0)/remainingValues.length;
    // Same offer for both players, rounded to whole pounds where appropriate.
    const raw=avg*Math.min(.98,.55+s.wave*.06+rng()*.08);
    const unit=avg>=100000?10000:avg>=10000?1000:avg>=100?100:1;
    s.offer=Math.max(1,Math.round(raw/unit)*unit);
    s.phase='offer';s.players.forEach(p=>{if(p.winnings===null)p.decision=null});s.message='The Banker is calling both players.';
  }
  function resolveOffer(s,rng){
    if(s.players.some(p=>p.winnings===null&&p.decision===null)){s.phase='offer';s.message='Waiting for the other decision.'}
    else if(active(s).length===0||available(s).length<=1){finish(s)}
    else{
      s.wave++;s.toOpen=Math.min(waves[Math.min(s.wave,waves.length-1)],available(s).length-1);
      s.phase='opening';s.offer=null;const act=active(s);if(!act.includes(s.turn))s.turn=act[0];
      s.players.forEach(p=>{if(p.winnings===null)p.decision=null});s.message='No Deal! Opening continues.';
    }
  }
  function apply(s,actor,a,rng=Math.random){
    if(!a||!Number.isInteger(actor)||actor<0||actor>1||a.game!==s.game||a.wave!==s.wave)return false;
    if(a.type==='open'){
      if(s.phase!=='opening'||s.turn!==actor||s.players[actor].winnings!==null||!Number.isInteger(a.box)||!available(s).includes(a.box))return false;
      s.opened[a.box]=s.values[a.box-1];
      s.lastOpened={box:a.box,value:s.opened[a.box],player:actor};
      s.message=s.players[actor].name+' opened Box '+a.box+'.';s.toOpen--;
      const act=active(s);s.turn=act.includes(1-actor)?1-actor:actor;
      if(s.toOpen===0||available(s).length<=1)banker(s,rng);
    }else if(a.type==='decision'){
      if(s.phase!=='offer'||s.players[actor].winnings!==null||s.players[actor].decision!==null||!['deal','no-deal'].includes(a.choice))return false;
      const p=s.players[actor];p.decision=a.choice;if(a.choice==='deal')p.winnings=s.offer;
      if(a.choice==='deal'&&s.pauseEnabled){
        s.phase='dealPause';s.pause={player:actor,amount:s.offer,acks:[false,false]};
        s.message=p.name+' accepted the deal!';
      }else resolveOffer(s,rng);
    }else if(a.type==='ackDeal'){
      if(s.phase!=='dealPause'||!s.pause||s.pause.acks[actor])return false;
      s.pause.acks[actor]=true;
      if(s.pause.acks.every(Boolean)){s.pause=null;resolveOffer(s,rng)}
    }else if(a.type==='ackResult'){
      if(!['gameEnd','matchEnd'].includes(s.phase)||!Array.isArray(s.roundAck)||s.roundAck[actor])return false;
      s.roundAck[actor]=true;
    }else if(a.type==='next'){
      if(actor!==0||s.phase!=='gameEnd'||s.game>=3||(s.pauseEnabled&&!s.roundAck?.every(Boolean)))return false;startGame(s,rng);
    }else if(a.type==='rematch'){
      if(actor!==0||s.phase!=='matchEnd'||(s.pauseEnabled&&!s.roundAck?.every(Boolean)))return false;let fresh=create(s.players.map(p=>p.name),rng,!!s.pauseEnabled);const rev=s.revision;Object.keys(s).forEach(k=>delete s[k]);Object.assign(s,fresh,{revision:rev});
    }else return false;
    s.revision++;return true;
  }
  function snapshot(s){
    return {game:s.game,wave:s.wave,phase:s.phase,pauseEnabled:!!s.pauseEnabled,pause:s.pause?{player:s.pause.player,amount:s.pause.amount,acks:s.pause.acks.slice()}:null,roundAck:s.roundAck?.slice()||null,turn:s.turn,box:s.box,opened:{...s.opened},toOpen:s.toOpen,offer:s.offer,boxValue:s.boxValue,players:s.players.map(p=>({...p,history:p.history.slice()})),revision:s.revision,message:s.message,lastOpened:s.lastOpened&&s.lastOpened.box in s.opened?{...s.lastOpened}:null};
  }
  function money(pence){return pence<100?pence+'p':new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP',minimumFractionDigits:pence%100?2:0,maximumFractionDigits:2}).format(pence/100)}
  const api={amounts,create,apply,snapshot,money};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.DealMatch=api;
})(typeof window!=='undefined'?window:globalThis);
