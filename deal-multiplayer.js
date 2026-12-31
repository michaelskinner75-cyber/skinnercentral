(() => {
'use strict';
const E=window.DealMatch, $=id=>document.getElementById(id);
if(!E)return;
const modes=$('dealModes'),solo=$('soloDealView'),online=$('dealOnline'),setup=$('dealRoomSetup'),waiting=$('dealRoomWaiting'),board=$('dealMatchBoard'),error=$('dealRoomStatus');
let peer=null,conn=null,role=null,code='',match=null,view=null,connected=false,pending=false,timeout=null,token=0,peerPromise=null;
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',prefix='skinners-deal-v1-';
function roomCode(){const bytes=crypto.getRandomValues(new Uint8Array(6));return [...bytes].map(n=>alphabet[n%alphabet.length]).join('')}
function text(id,value){$(id).textContent=value}
function show(el,visible){el.hidden=!visible}
function status(s){text('dealRoomStatus',s)}
function clearTimer(){if(timeout){clearTimeout(timeout);timeout=null}}
function shutdown(){
 clearTimer();token++;connected=false;pending=false;
 const c=conn,p=peer;conn=null;peer=null;role=null;view=null;match=null;
 try{c?.close()}catch{}try{p?.destroy()}catch{}
}
function showSetup(message=''){
 shutdown();show(modes,false);show(solo,false);show(online,true);show(setup,true);show(waiting,false);show(board,false);status(message);
 $('dealCreateRoom').disabled=false;$('dealJoinRoom').disabled=false;
}
function fail(message){showSetup(message)}
function gameLost(){clearTimer();connected=false;pending=false;if(view){render();text('dealConnection','Connection lost. Return to menu to start another room.')}else fail('Connection lost before the match started. Please try again.')}
function waitFor(message){
 show(setup,false);show(waiting,true);show(board,false);
 text('dealWaitingMessage',message);text('dealRoomCode',code);show($('dealCopyRoom'),role===0);
}
function name(){return $('dealPlayerName').value.trim().slice(0,24)||(role===0?'Player 1':'Player 2')}
function loadPeer(){
 if(window.Peer)return Promise.resolve();
 if(!peerPromise){peerPromise=new Promise((resolve,reject)=>{let s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js';s.crossOrigin='anonymous';s.integrity='sha384-x0YgkOr/3UOZP2CRDxGW9e0Q+2Qjyr3uJrm4xU32Y7ZCNAo7Cc7bjhrZMi/dwczu';s.onload=()=>window.Peer?resolve():reject(new Error('Room service unavailable'));s.onerror=()=>reject(new Error('Room service failed to load'));document.head.append(s)}).catch(e=>{peerPromise=null;throw e})}
 return peerPromise;
}
function send(payload){if(!conn?.open)return false;try{conn.send(payload);return true}catch{return false}}
function broadcast(){view=E.snapshot(match);render();send({type:'state',state:view})}
function accepted(a,who){if(!match)return;if(E.apply(match,who,a)){broadcast()}else if(who===1)send({type:'state',state:E.snapshot(match)})}
function action(type,data={}){
 if(!connected||!view||pending)return;
 const a={...data,type,game:view.game,wave:view.wave};
 if(role===0)accepted(a,0);else{pending=true;render();if(!send({type:'action',action:a})){gameLost()}}
}
function wireGuest(c,current){
 conn=c;
 c.on('open',()=>{if(current!==token)return;send({type:'hello',name:name()});text('dealWaitingMessage','Connected. Waiting for the host…')});
 c.on('data',packet=>{
  if(current!==token||!packet||typeof packet!=='object')return;
  if(packet.type==='reject'){fail(packet.message||'This room is full');return}
  if(packet.type==='state'&&packet.state&&Array.isArray(packet.state.players)&&packet.state.players.length===2){
   clearTimer();connected=true;pending=false;view=packet.state;render();
  }
 });
 c.on('close',()=>{if(current===token&&conn===c)gameLost()});
 c.on('error',()=>{if(current===token&&conn===c)gameLost()});
}
function wireCandidate(c,current){
 if(current!==token){c.close();return}
 if(conn||match){c.on('open',()=>{c.send({type:'reject',message:'This room already has two players.'});setTimeout(()=>c.close(),300)});return}
 conn=c;let joined=false;
 const handshake=setTimeout(()=>{if(current===token&&!joined&&conn===c){conn=null;c.close();text('dealWaitingMessage','Room created. Waiting for your friend…')}},15000);
 c.on('data',packet=>{
  if(current!==token||conn!==c||!packet||typeof packet!=='object')return;
  if(!joined&&packet.type==='hello'){
   joined=true;clearTimeout(handshake);clearTimer();connected=true;match=E.create([name(),String(packet.name||'Player 2')]);broadcast();return;
  }
  if(joined&&packet.type==='action')accepted(packet.action,1);
 });
 c.on('close',()=>{clearTimeout(handshake);if(current!==token||conn!==c)return;if(joined)gameLost();else conn=null});
 c.on('error',()=>{if(current===token&&conn===c&&joined)gameLost()});
}
async function startRoom(asHost){
 const entered=$('dealJoinCode').value.trim().toUpperCase().replace(/\s/g,'');
 if(!asHost&&!/^[A-HJ-NP-Z2-9]{6}$/.test(entered)){status('Enter the six-character room code.');return}
 shutdown();role=asHost?0:1;code=asHost?roomCode():entered;const current=token;
 waitFor(asHost?'Creating room…':'Connecting to room…');
 timeout=setTimeout(()=>{if(current===token&&!connected)fail('Could not connect to the room. Check your internet connection and try again.')},25000);
 try{
  await loadPeer();if(current!==token)return;
  peer=asHost?new Peer(prefix+code,{debug:0}):new Peer({debug:0});
  peer.on('open',()=>{
   if(current!==token)return;
   if(asHost){clearTimer();text('dealWaitingMessage','Room created. Give your friend the code. Keep this screen open.')}
   else wireGuest(peer.connect(prefix+code,{reliable:true,serialization:'json'}),current);
  });
  if(asHost)peer.on('connection',c=>wireCandidate(c,current));
  peer.on('error',err=>{
   if(current!==token||connected)return;
   const m=err?.type==='peer-unavailable'?'Room not found. Ask the host to check their code and keep the game open.':err?.type==='unavailable-id'?'That room code is in use. Create another room.':'Could not connect to the multiplayer service. Please try again.';
   fail(m);
  });
  peer.on('disconnected',()=>{if(current===token&&!connected){fail('Room service disconnected. Try again.')}});
 }catch(e){if(current===token)fail(e.message||'Multiplayer could not start.')}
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
function render(){
 if(!view)return;
 show(setup,false);show(waiting,false);show(board,true);
 text('dealConnection',connected?'Room '+code+' · Connected to '+view.players[1-role].name:'Connection lost');
 text('dealGameProgress','GAME '+view.game+' OF 3');scores();moneyBoard();
 text('dealSharedBox',view.box);text('dealSharedValue',view.boxValue===null?'Mystery value':E.money(view.boxValue));
 const wrap=$('dealMultiBoxes');wrap.replaceChildren();
 const myTurn=connected&&!pending&&view.phase==='opening'&&view.turn===role;
 text('dealTurn',view.phase==='opening'?myTurn?'Your turn — choose a box':view.players[view.turn].name+' is opening a box':view.phase==='offer'?'The Banker is calling…':view.phase==='matchEnd'?'Match complete':'Game complete');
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
 const finished=['gameEnd','matchEnd'].includes(view.phase);show($('dealRoundResult'),finished);
 if(finished){
  const final=view.phase==='matchEnd',p=view.players;let title=final?p[0].total===p[1].total?'It’s a draw!':(p[0].total>p[1].total?p[0].name:p[1].name)+' wins the match!':'Game '+view.game+' complete';
  text('dealResultTitle',title);text('dealResultMessage','Shared Box '+view.box+' held '+E.money(view.boxValue)+'. '+p.map(x=>x.name+': '+E.money(x.winnings)).join(' · '));
  show($('dealNextGame'),role===0);$('dealNextGame').disabled=!connected; text('dealNextGame',final?'Play another three games':'Start next game');
  text('dealGuestWait',role===1?final?'The host can start a new match.':'Waiting for the host to start the next game.':'');
 }
}
$('dealChooseSolo').addEventListener('click',()=>{show(modes,false);show(solo,true);show(online,false)});
$('dealChooseMultiplayer').addEventListener('click',()=>showSetup());
$('dealBackModes').addEventListener('click',()=>{shutdown();show(online,false);show(solo,false);show(modes,true)});
$('dealCreateRoom').addEventListener('click',()=>startRoom(true));$('dealJoinRoom').addEventListener('click',()=>startRoom(false));
$('dealJoinCode').addEventListener('input',e=>e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,6));
$('dealCopyRoom').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(code);text('dealWaitingMessage','Room code copied. Waiting for your friend…')}catch{text('dealWaitingMessage','Share the displayed room code with your friend.')}});
$('dealCancelWaiting').addEventListener('click',()=>showSetup());
$('dealLeaveMatch').addEventListener('click',()=>{if(!connected||confirm('Leave this match? Progress will be lost for both players.'))showSetup()});
$('dealMultiDeal').addEventListener('click',()=>action('decision',{choice:'deal'}));$('dealMultiNoDeal').addEventListener('click',()=>action('decision',{choice:'no-deal'}));
$('dealNextGame').addEventListener('click',()=>action(view.phase==='matchEnd'?'rematch':'next'));
window.addEventListener('pagehide',shutdown);
})()
