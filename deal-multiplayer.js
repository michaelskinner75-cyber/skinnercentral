(() => {
'use strict';
const E=window.DealMatch, $=id=>document.getElementById(id);
if(!E)return;
const modes=$('dealModes'),solo=$('soloDealView'),online=$('dealOnline'),setup=$('dealRoomSetup'),waiting=$('dealRoomWaiting'),board=$('dealMatchBoard'),error=$('dealRoomStatus');
const API='https://skinners-game-rooms.michaelskinner75.chatgpt.site';
let role=null,code='',session='',view=null,connected=false,pending=false,timer=null,generation=0;
function text(id,value){$(id).textContent=value}
function show(el,visible){el.hidden=!visible}
function status(s){text('dealRoomStatus',s)}
function shutdown(){
 if(timer)clearTimeout(timer);timer=null;generation++;connected=false;pending=false;
 role=null;code='';session='';view=null;document.body.classList.remove('deal-paused');
}
async function request(path,body,auth=''){
 const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),12000);
 try{
  const headers={'Content-Type':'application/json'};
  if(auth)body={...body,session:auth};
  const r=await fetch(API+path,{method:'POST',headers,body:JSON.stringify(body),signal:controller.signal,cache:'no-store'});
  let result;try{result=await r.json()}catch{throw new Error('Room service temporarily unavailable.')}
  if(!r.ok){const e=new Error(result.error||'Room service unavailable.');e.status=r.status;throw e}return result;
 }finally{clearTimeout(timeout)}
}
function showSetup(message=''){
 shutdown();sessionStorage.removeItem('skinner-deal-room');show(modes,false);show(solo,false);show(online,true);show(setup,true);show(waiting,false);show(board,false);status(message);
 $('dealCreateRoom').disabled=false;$('dealJoinRoom').disabled=false;
}
function fail(message){showSetup(message)}
function waitFor(message){
 show(setup,false);show(waiting,true);show(board,false);
 text('dealWaitingMessage',message);text('dealRoomCode',code||'…');show($('dealCopyRoom'),role===0&&!!code);
}
function name(){return $('dealPlayerName').value.trim().slice(0,24)||(role===0?'Player 1':'Player 2')}
function saveSession(){try{sessionStorage.setItem('skinner-deal-room',JSON.stringify({role,code,session}))}catch{}}
function absorb(state){
 if(!state)return;
 const changed=!view||state.revision>view.revision;
 if(changed)view=state;
 const wasConnected=connected;connected=true;
 if(changed||!wasConnected)render();
}
function schedule(current,delay=1000){if(current!==generation)return;if(timer)clearTimeout(timer);timer=setTimeout(()=>poll(current),delay)}
async function poll(current){
 if(current!==generation||!session)return;
 try{
  const data=await request('/state',{code},session);
  if(current!==generation)return;
  if(data.state)absorb(data.state);
  else waitFor('Room created. Give your friend the code. Waiting for them to join…');
  schedule(current,view?1000:2000);
 }catch(e){
  if(current!==generation)return;
  if([401,403,404].includes(e.status)){fail(e.message);return}
  connected=false;if(view){render();text('dealConnection','Reconnecting… your progress is saved.')}else waitFor('Reconnecting to the room service…');
  schedule(current,2500);
 }
}
async function action(type,data={}){
 if(!connected||!view||pending)return;
 const current=generation,a={...data,type,game:view.game,wave:view.wave},revision=view.revision;
 pending=true;render();
 try{
  const result=await request('/action',{code,action:a,revision},session);
  if(current!==generation)return;
  absorb(result.state);
 }catch(e){
  if(current!==generation)return;
  if([401,403,404].includes(e.status)){fail(e.message);return}
  connected=false;text('dealConnection','Reconnecting… your progress is saved.');
 }finally{
  if(current===generation){pending=false;render();schedule(current,100)}
 }
}
async function startRoom(asHost){
 const entered=$('dealJoinCode').value.trim().toUpperCase().replace(/\s/g,'');
 if(!asHost&&!/^[A-HJ-NP-Z2-9]{6}$/.test(entered)){status('Enter the six-character room code.');return}
 shutdown();role=asHost?0:1;code=asHost?'':entered;const current=generation;
 waitFor(asHost?'Creating room…':'Joining room…');
 try{
  const r=await request(asHost?'/create':'/join',{name:name(),pauseVersion:2,...(asHost?{}:{code})});
  if(current!==generation)return;
  role=r.role;code=r.code;session=r.token;saveSession();
  if(r.state)absorb(r.state);else waitFor('Room created. Give your friend the code. Waiting for them to join…');
  schedule(current,100);
 }catch(e){if(current===generation)fail(e.message||'Could not connect. Please try again.')}
}
function leave(){
 const c=code,t=session;if(t)request('/leave',{code:c},t).catch(()=>{});
 showSetup();
}
function entry(tag,cls,value){const el=document.createElement(tag);if(cls)el.className=cls;if(value!==undefined)el.textContent=value;return el}
function moneyBoard(){
 const low=$('dealMultiLow'),high=$('dealMultiHigh');low.replaceChildren();high.replaceChildren();
 const gone=new Set(Object.values(view.opened));
 E.amounts.forEach((a,i)=>{(i<11?low:high).append(entry('div','money '+(i<11?'low ':'')+(gone.has(a)?'gone':''),E.money(a)))});
}
function scores(){
 const wrap=$('dealScores');wrap.replaceChildren();
 view.players.forEach((p,i)=>{
  const card=entry('div','deal-score'+(i===role?' mine':''));
  card.append(entry('strong','',p.name+(i===role?' (you)':'')),entry('small','','Total after completed games'),entry('b','',E.money(p.total)));
  let state=p.winnings!==null?'Banked this game: '+E.money(p.winnings):p.decision==='no-deal'?'No Deal':'Still playing';
  if(view.phase==='gameEnd'||view.phase==='matchEnd')state='This game: '+E.money(p.winnings);
  card.append(entry('span','',state));
  const history=entry('div','deal-history');p.history.forEach((a,n)=>history.append(entry('small','','G'+(n+1)+': '+E.money(a))));card.append(history);wrap.append(card);
 });
}
function winner(players,key){return players[0][key]===players[1][key]?null:players[0][key]>players[1][key]?0:1}
function drawReady(id,acks){const el=$(id);el.replaceChildren();view.players.forEach((p,i)=>el.append(entry('span','pause-player'+(acks[i]?' ready':''),(acks[i]?'✓ ':'○ ')+p.name+' · '+(acks[i]?'Ready':'Waiting'))))}
function render(){
 if(!view)return;
 show(setup,false);show(waiting,false);show(board,true);
 text('dealConnection',connected?'Room '+code+' · Connected to '+view.players[1-role].name:'Reconnecting… your progress is saved.');
 text('dealGameProgress','GAME '+view.game+' OF 3');scores();moneyBoard();
 text('dealSharedBox',view.box);text('dealSharedValue',view.boxValue===null?'Mystery value':E.money(view.boxValue));
 const wrap=$('dealMultiBoxes');wrap.replaceChildren();
 const myTurn=connected&&!pending&&view.phase==='opening'&&view.turn===role;
 text('dealTurn',view.phase==='opening'?myTurn?'Your turn — choose a box':view.players[view.turn].name+' is opening a box':view.phase==='offer'?'The Banker is calling…':view.phase==='dealPause'?'DEAL accepted!':view.phase==='matchEnd'?'Match complete':'Game complete');
 text('dealMultiMessage',view.lastOpened&&view.phase==='opening'?'Box '+view.lastOpened.box+' contained '+E.money(view.lastOpened.value):view.message);
 text('dealBoxesLeft',view.phase==='opening'?view.toOpen+' box'+(view.toOpen===1?'':'es')+' until the next offer':'');
 for(let n=1;n<=22;n++){
  if(n===view.box)continue;
  const opened=Object.hasOwn(view.opened,n),b=entry('button','case'+(opened?' opened':''),opened?E.money(view.opened[n]):String(n));
  b.type='button';b.disabled=opened||!myTurn;b.setAttribute('aria-label',opened?'Box '+n+' contained '+E.money(view.opened[n]):'Open box '+n);
  b.addEventListener('click',()=>action('open',{box:n}));wrap.append(b)
 }
 const offer=view.phase==='offer';show($('dealMultiOffer'),offer);
 if(offer){
  text('dealCommonOffer',E.money(view.offer));
  let p=view.players[role];let can=connected&&!pending&&p.winnings===null&&p.decision===null;
  $('dealMultiDeal').disabled=!can;$('dealMultiNoDeal').disabled=!can;
  text('dealOfferStatus',p.winnings!==null?'You banked '+E.money(p.winnings)+'. Waiting for the other player.':p.decision==='no-deal'?'You said NO DEAL. Waiting for the other player.':pending?'Sending your decision…':'Both players receive this same offer. Choose independently.');
 }
 const paused=view.phase==='dealPause'&&!!view.pause;
 show($('dealAcceptedPause'),paused);
 if(paused){
  const pause=view.pause,accepted=view.players[pause.player],other=view.players[1-pause.player];
  text('dealPauseKicker','GAME '+view.game+' · BANKER DECISION');
  text('dealPauseTitle','DEAL!');
  text('dealPausePerson',pause.player===role?'You accepted the Banker’s offer!':accepted.name+' accepted the Banker’s offer!');
  text('dealPauseAmount',E.money(pause.amount));
  text('dealPauseMessage',accepted.name+' has banked this amount.'+(other.winnings===null?' '+other.name+' can still play on.':' Both players have now accepted.'));
  drawReady('dealPausePlayers',pause.acks);
  $('dealContinue').disabled=!connected||pending||pause.acks[role];
  text('dealContinue',pause.acks[role]?'Ready ✓':'Continue');
  text('dealPauseWaiting',!connected?'Reconnecting…':pause.acks[role]?'Waiting for '+view.players[1-role].name+' to continue…':'Both players must continue before play resumes.');
 }
 const finished=['gameEnd','matchEnd'].includes(view.phase);show($('dealRoundResult'),finished);
 if(finished){
  const final=view.phase==='matchEnd',p=view.players,roundWin=winner(p,'winnings'),matchWin=winner(p,'total'),winning=final?matchWin:roundWin;
  text('dealResultKicker',final?'MATCH COMPLETE · 3 OF 3':'GAME '+view.game+' OF 3 · RESULT');
  text('dealResultTitle',winning===null?(final?'Match drawn!':'Game drawn!'):p[winning].name+(final?' wins the match!':' wins Game '+view.game+'!'));
  text('dealResultMessage',final?'Game 3: '+(roundWin===null?'Draw':p[roundWin].name+' won')+' · Shared Box '+view.box+' held '+E.money(view.boxValue):'Shared Box '+view.box+' held '+E.money(view.boxValue)+'.');
  const results=$('dealResultScores');results.replaceChildren();
  p.forEach((player,i)=>{const tile=entry('div','result-score'+(i===winning?' winner':''));tile.append(entry('strong','',player.name+(i===role?' (you)':'')),entry('small','','Game '+view.game),entry('b','',E.money(player.winnings)),entry('small','','Match total'),entry('b','',E.money(player.total)));results.append(tile)});
  text('dealResultLeader',final?(matchWin===null?'Both players finished level.':'🏆 Overall winner: '+p[matchWin].name):matchWin===null?'Match totals are tied.':p[matchWin].name+' leads the match.');
  const gated=Array.isArray(view.roundAck),ready=gated&&view.roundAck.every(Boolean);
  show($('dealResultReady'),gated);if(gated)drawReady('dealResultReady',view.roundAck);
  show($('dealRoundContinue'),gated&&!ready);$('dealRoundContinue').disabled=!connected||pending||!!view.roundAck?.[role];
  text('dealRoundContinue',view.roundAck?.[role]?'Ready ✓':final?'Acknowledge result':'Ready for next game');
  show($('dealNextGame'),role===0&&(!gated||ready));$('dealNextGame').disabled=!connected||pending;
  text('dealNextGame',final?'Start another match':'Start Game '+(view.game+1));
  text('dealGuestWait',!connected?'Reconnecting…':gated&&!ready?(view.roundAck[role]?'Waiting for '+p[1-role].name+' to acknowledge the result.':'Review the result, then tap Ready. Both players must acknowledge.'):(role===1?'Waiting for the host to '+(final?'start a new match.':'start the next game.'):'Both players are ready. Start when you want.'));
 }
 document.body.classList.toggle('deal-paused',paused||finished);

}
$('dealChooseSolo').addEventListener('click',()=>{show(modes,false);show(solo,true);show(online,false)});
$('dealChooseMultiplayer').addEventListener('click',()=>showSetup());
$('dealBackModes').addEventListener('click',()=>{shutdown();show(online,false);show(solo,false);show(modes,true)});
$('dealCreateRoom').addEventListener('click',()=>startRoom(true));$('dealJoinRoom').addEventListener('click',()=>startRoom(false));
$('dealJoinCode').addEventListener('input',e=>e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6));
$('dealCopyRoom').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(code);text('dealWaitingMessage','Room code copied. Waiting for your friend…')}catch{text('dealWaitingMessage','Share the displayed room code with your friend.')}});
$('dealCancelWaiting').addEventListener('click',leave);
$('dealLeaveMatch').addEventListener('click',()=>{if(confirm('Leave this match? Progress will be lost for both players.'))leave()});
$('dealMultiDeal').addEventListener('click',()=>action('decision',{choice:'deal'}));$('dealMultiNoDeal').addEventListener('click',()=>action('decision',{choice:'no-deal'}));
$('dealContinue').addEventListener('click',()=>action('ackDeal'));$('dealRoundContinue').addEventListener('click',()=>action('ackResult'));
$('dealNextGame').addEventListener('click',()=>action(view.phase==='matchEnd'?'rematch':'next'));
try{
 const previous=JSON.parse(sessionStorage.getItem('skinner-deal-room')||'null');
 if(previous&&typeof previous.session==='string'&&typeof previous.code==='string'&&[0,1].includes(previous.role)){
  role=previous.role;code=previous.code;session=previous.session;show(modes,false);show(solo,false);show(online,true);waitFor('Reconnecting to your room…');schedule(generation,100);
 }
}catch{}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&session)schedule(generation,100)});
})()
