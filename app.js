import { initializeApp, roomCode as generateRoomCode } from './room-database.js?v=20261231-rooms3';
import { getDatabase, ref, get, set, update, onValue, onDisconnect, remove, push, serverTimestamp } from './room-database.js?v=20261231-rooms3';

const roomConfig={projectId:'skinners-bar-bingo'};
const db=getDatabase(initializeApp(roomConfig));
const $=id=>document.getElementById(id),views=['homeView','lobbyView','gameView'];
let startBusy=false,ballBusy=false,submittedCalls=0,claimsBusy=false;
const pendingMarks=new Map();
const state={isHost:false,roomCode:'',roomRef:null,unsubscribe:null,claimUnsub:null,myId:localStorage.getItem('skinnersPlayerId')||crypto.randomUUID(),myName:'',players:[],tickets:{},called:[],deck:[],phase:'home',roundId:null,autoTimer:null,sound:true,audioCtx:null,audioReady:false,lastSpokenNumber:null,marks:{},mode:'classic',cardCount:1,actions:[],wins:{},noticeId:null,partyId:null,finishedId:null,prompted:new Set(),pendingClaim:null};
localStorage.setItem('skinnersPlayerId',state.myId);
const showView=id=>views.forEach(v=>$(v).classList.toggle('active',v===id));
function toast(t){$('toast').textContent=t;$('toast').classList.remove('hidden');setTimeout(()=>$('toast').classList.add('hidden'),2300);}
const cleanName=v=>(v||'Player').trim().replace(/[<>]/g,'').slice(0,18)||'Player';
const roomPath=c=>ref(db,`rooms/${c}`),playerPath=(c,id)=>ref(db,`rooms/${c}/players/${id}`);
const shuffled=a=>[...a].sort(()=>Math.random()-.5),code=()=>generateRoomCode();
const esc=s=>String(s).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));

function makeTicket(){const ranges=[[1,9],[10,19],[20,29],[30,39],[40,49],[50,59],[60,69],[70,79],[80,90]];for(let a=0;a<250;a++){const g=Array.from({length:3},()=>Array(9).fill(0)),cc=Array(9).fill(1);let rem=6;while(rem){const c=Math.floor(Math.random()*9);if(cc[c]<3){cc[c]++;rem--;}}const rs=[0,0,0];for(let c=0;c<9;c++){const rows=shuffled([0,1,2]).slice(0,cc[c]);rows.forEach(r=>rs[r]++);const nums=shuffled(Array.from({length:ranges[c][1]-ranges[c][0]+1},(_,i)=>ranges[c][0]+i)).slice(0,cc[c]).sort((x,y)=>x-y);rows.sort((x,y)=>x-y).forEach((r,i)=>g[r][c]=nums[i]);}if(rs.every(n=>n===5))return g;}return[[1,0,23,0,41,56,0,72,88],[0,12,28,34,0,59,63,0,90],[7,19,0,38,49,0,68,77,0]];}
function playerIsComputer(id){return !!state.players.find(p=>p.id===id)?.computer;}
function isMarked(id,cardIndex,n){return playerIsComputer(id)?state.called.includes(n):!!state.marks?.[id]?.[cardIndex]?.[n];}
function completedRows(card,id,cardIndex){return card.map((row,i)=>({i,done:row.filter(Boolean).every(n=>isMarked(id,cardIndex,n))})).filter(x=>x.done).map(x=>x.i);}
function isHouse(card,id,cardIndex){return card.flat().filter(Boolean).every(n=>isMarked(id,cardIndex,n));}
function cardProgress(card,id,cardIndex){const rowLeft=card.map(row=>row.filter(Boolean).filter(n=>!isMarked(id,cardIndex,n)).length).sort((a,b)=>a-b);return{lineLeft:rowLeft[0]??5,twoLinesLeft:(rowLeft[0]??5)+(rowLeft[1]??5),houseLeft:card.flat().filter(Boolean).filter(n=>!isMarked(id,cardIndex,n)).length};}
function playerProgress(id){const cards=state.tickets[id]||[];if(!cards.length)return{lineLeft:5,twoLinesLeft:10,houseLeft:15};return cards.map((card,index)=>cardProgress(card,id,index)).reduce((b,p)=>({lineLeft:Math.min(b.lineLeft,p.lineLeft),twoLinesLeft:Math.min(b.twoLinesLeft,p.twoLinesLeft),houseLeft:Math.min(b.houseLeft,p.houseLeft)}),{lineLeft:99,twoLinesLeft:99,houseLeft:99});}
function availableClaims(id){const cards=state.tickets[id]||[],prior=state.wins[id]||[];let line=false,two=false,house=false;cards.forEach((card,index)=>{const rows=completedRows(card,id,index).length;line ||= rows>=1;two ||= rows>=2;house ||= isHouse(card,id,index);});return[{type:'line',ready:line},{type:'two-lines',ready:two},{type:'full-house',ready:house}].filter(x=>x.ready&&!prior.includes(x.type));}

function normaliseRoom(room={}){const previousPhase=state.phase,previousRound=state.roundId;const incoming=Array.isArray(room.called)?room.called:[],newest=incoming.at(-1);state.players=Object.entries(room.players||{}).map(([id,p])=>({id,...p}));state.tickets=room.tickets||{};state.called=incoming;state.deck=Array.isArray(room.deck)?room.deck:[];state.phase=room.phase||'lobby';state.roundId=room.roundId||null;state.mode=room.mode||'classic';state.cardCount=Math.min(6,Math.max(1,Number(room.cardCount)||1));state.actions=Array.isArray(room.actions)?room.actions:[];state.wins=room.wins||{};state.marks=room.marks||{};
 if(state.phase==='playing'&&(previousPhase!=='playing'||state.roundId!==previousRound)){submittedCalls=0;pendingMarks.clear();state.prompted.clear();state.pendingClaim=null;$('claimModal').classList.add('hidden');}
 for(const [key,mark] of pendingMarks){if(isMarked(state.myId,mark.cardIndex,mark.n)===mark.target)pendingMarks.delete(key);}
 if(room.announcement)$('announcement').textContent=room.announcement;
 if(room.notice?.id&&room.notice.id!==state.noticeId){state.noticeId=room.notice.id;if(!room.notice.target||room.notice.target===state.myId)showModal(room.notice.title,room.notice.message,room.notice.emoji||'🎉');}
 if(room.partyEvent?.id&&room.partyEvent.id!==state.partyId){state.partyId=room.partyEvent.id;showParty(room.partyEvent.number,room.partyEvent.action);}
 if(room.finished?.id&&room.finished.id!==state.finishedId){state.finishedId=room.finished.id;stopAuto();showModal('Congratulations!',`${room.finished.winnerName} has won the Full House and the game is now finished!`,'🏆');}
 if(state.phase==='playing'&&newest&&newest!==state.lastSpokenNumber){state.lastSpokenNumber=newest;speak(newest);tone();}
 if(!newest)state.lastSpokenNumber=null;showView(state.phase==='lobby'?'lobbyView':'gameView');render();
 document.dispatchEvent(new CustomEvent('bingo:room',{detail:{room,code:state.roomCode}}));
 if(state.phase==='playing'){promptHumanClaim();if(state.isHost)processClaims(room.claims||{});} }

function listenToRoom(){state.unsubscribe?.();state.roomRef=roomPath(state.roomCode);state.unsubscribe=onValue(state.roomRef,s=>{if(!s.exists()){showModal('Room closed','This room is no longer available.','📡');return;}normaliseRoom(s.val());},()=>showModal('Connection problem','The room service could not read this room.','⚠️'));}
async function reserveRoom(){for(let i=0;i<20;i++){const c=code(),snap=await get(roomPath(c));if(!snap.exists())return c;}throw Error('Could not create a unique room code');}

async function createGame(){state.myName=cleanName($('hostName').value||'Michael');state.mode=$('gameMode').value;state.cardCount=Math.min(6,Math.max(1,Number($('cardCount').value)||1));if(state.mode==='party'&&!$('adultConfirm').checked){$('createStatus').textContent='Please confirm the responsible-play notice first.';return;}state.actions=$('partyActions').value.split('\n').map(x=>x.trim()).filter(Boolean);$('confirmCreateBtn').disabled=true;$('createStatus').textContent='Creating online room…';try{state.roomCode=await reserveRoom();state.isHost=true;const players={[state.myId]:{name:state.myName,creator:true,connected:true,lastSeen:Date.now(),computer:false}};if($('opponentMode').value==='computer'){const names=['Bingo Bot','Lucky Lucy','Number Nigel','Dabber Dan','Full House Fiona'];const count=Math.min(5,Math.max(1,Number($('computerCount').value)||1));for(let i=0;i<count;i++)players[`cpu-${i+1}`]={name:names[i],creator:false,connected:true,computer:true,lastSeen:Date.now()};}await set(roomPath(state.roomCode),{createdAt:Date.now(),hostId:state.myId,phase:'lobby',mode:state.mode,cardCount:state.cardCount,actions:state.actions,called:[],deck:[],tickets:{},marks:{},wins:{},players});await onDisconnect(playerPath(state.roomCode,state.myId)).update({connected:false,lastSeen:serverTimestamp()});listenToRoom();}catch(e){console.error(e);$('confirmCreateBtn').disabled=false;$('createStatus').textContent='Could not create the room. Please check your connection and try again.';}}
async function joinGame(){const n=cleanName($('joinName').value),c=$('roomCodeInput').value.trim().toUpperCase();if(!/^[A-HJ-NP-Z2-9]{6}$/.test(c)){$('joinStatus').textContent='Enter the six-character room code.';return;}$('joinGameBtn').disabled=true;$('joinStatus').textContent='Joining online room…';try{const snap=await get(roomPath(c));if(!snap.exists())throw Error('Room not found');const room=snap.val();
 if(room.phase!=='lobby'&&!room.players?.[state.myId])throw Error('This game has already started. Join the next game instead.');
 if(!room.players?.[state.myId]&&Object.values(room.players||{}).filter(p=>p.connected).length>=6)throw Error('This room is full.');
 state.myName=n;state.roomCode=c;state.isHost=room.hostId===state.myId;await update(roomPath(c),{[`players/${state.myId}`]:{name:n,creator:state.isHost,connected:true,lastSeen:Date.now(),computer:false}});await onDisconnect(playerPath(c,state.myId)).update({connected:false,lastSeen:serverTimestamp()});listenToRoom();}catch(e){console.error(e);$('joinStatus').textContent=e.message||'Room not found or the connection failed.';$('joinGameBtn').disabled=false;}}
async function startGame(force=false){
 if(!state.isHost||startBusy||(!force&&state.phase==='playing'))return;
 startBusy=true;
 try{
   stopAuto();state.lastSpokenNumber=null;state.marks={};state.prompted.clear();submittedCalls=0;
   const tickets={};
   state.players.filter(p=>p.connected).forEach(p=>tickets[p.id]=Array.from({length:state.cardCount},makeTicket));
   await update(state.roomRef,{phase:'playing',roundId:crypto.randomUUID(),tickets,marks:{},called:[],deck:shuffled(Array.from({length:90},(_,i)=>i+1)),wins:{},notice:null,partyEvent:null,finished:null,claims:null,startCountdownAt:null,rematchReady:null,announcement:'Eyes down! The game is starting.'});
 }catch(e){toast('Could not start the game. Please try again.');document.dispatchEvent(new Event('bingo:start-failed'));}
 finally{startBusy=false;}
}
async function callNext(){
 if(!state.isHost||state.phase!=='playing'||!state.deck.length||ballBusy||state.called.length<submittedCalls)return;
 ballBusy=true;
 try{
   const deck=[...state.deck],n=deck.pop(),called=[...state.called,n],updates={deck,called,announcement:callPhrase(n)};
   if(state.mode==='party'&&state.actions.length&&n%5===0)updates.partyEvent={id:`${Date.now()}-${n}`,number:n,action:state.actions[(n/5-1)%state.actions.length]};
   await update(state.roomRef,updates);submittedCalls=called.length;
   if(called.length===90)stopAuto();
 }catch(e){toast('Connection interrupted — trying again on the next call.');}
 finally{ballBusy=false;}
}
function callPhrase(n){const nick={1:'Kelly’s eye',2:'One little duck',3:'Cup of tea',7:'Lucky seven',11:'Legs eleven',22:'Two little ducks',33:'All the threes',44:'Droopy drawers',55:'Snakes alive',66:'Clickety click',77:'Sunset strip',88:'Two fat ladies',90:'Top of the shop'};return nick[n]?`${nick[n]} — ${n}`:`Number ${n}`;}
async function unlockAudio(showMessage=false){try{if(!state.audioCtx)state.audioCtx=new (window.AudioContext||window.webkitAudioContext)();if(state.audioCtx.state==='suspended')await state.audioCtx.resume();const o=state.audioCtx.createOscillator(),g=state.audioCtx.createGain();g.gain.value=.00001;o.connect(g).connect(state.audioCtx.destination);o.start();o.stop(state.audioCtx.currentTime+.02);if('speechSynthesis'in window){speechSynthesis.cancel();const u=new SpeechSynthesisUtterance('ready');u.volume=0;speechSynthesis.speak(u);}state.audioReady=true;if(showMessage)toast('Sound ready');}catch{if(showMessage)toast('Sound could not start');}}
function speak(n){if(!state.sound||!state.audioReady||!('speechSynthesis'in window))return;const u=new SpeechSynthesisUtterance(callPhrase(n));u.rate=.88;u.volume=1;speechSynthesis.cancel();speechSynthesis.speak(u);}
function tone(){if(!state.sound||!state.audioReady||!state.audioCtx)return;try{const o=state.audioCtx.createOscillator(),g=state.audioCtx.createGain();o.frequency.value=660;g.gain.setValueAtTime(.05,state.audioCtx.currentTime);g.gain.exponentialRampToValueAtTime(.001,state.audioCtx.currentTime+.16);o.connect(g).connect(state.audioCtx.destination);o.start();o.stop(state.audioCtx.currentTime+.16);}catch{}}
function showParty(n,a){$('partyChallengeText').textContent=`Number ${n}: ${a}`;$('partyAlert').classList.remove('hidden');setTimeout(()=>$('partyAlert').classList.add('hidden'),9000);showModal('Party number!',`${n} — ${a}. Alcohol is optional; anyone may skip or use a soft drink.`,'🥳');}
function toggleAuto(){if(state.phase!=='playing')return;if(state.autoTimer)stopAuto();else{callNext();state.autoTimer=setInterval(callNext,+$('speedSelect').value);$('autoCallBtn').textContent='Pause Auto';}}
function stopAuto(){clearInterval(state.autoTimer);state.autoTimer=null;if($('autoCallBtn'))$('autoCallBtn').textContent='Start Auto';}
async function toggleMark(cardIndex,n){
 if(state.phase!=='playing')return;
 if(!state.called.includes(n)){toast('That number has not been called yet');return;}
 const key=`${cardIndex}/${n}`;
 if(pendingMarks.has(key))return;
 const target=!isMarked(state.myId,cardIndex,n),mark={cardIndex,n,target};pendingMarks.set(key,mark);
 const markRef=ref(db,`rooms/${state.roomCode}/marks/${state.myId}/${cardIndex}/${n}`);
 try{
  if(target)await set(markRef,true);else await remove(markRef);
  if(isMarked(state.myId,cardIndex,n)===target)pendingMarks.delete(key);
  else setTimeout(()=>{if(pendingMarks.get(key)===mark)pendingMarks.delete(key);},3000);
 }catch(e){pendingMarks.delete(key);toast('Could not mark that number. Tap again.');}
}

function promptHumanClaim(){if(state.pendingClaim||!state.tickets[state.myId])return;const next=availableClaims(state.myId).find(x=>!state.prompted.has(x.type));if(!next)return;state.prompted.add(next.type);state.pendingClaim=next.type;const labels={line:['You have a line!','One complete line is ready to claim.','🎉'],'two-lines':['You have two lines!','Two complete lines are ready to claim.','✨'],'full-house':['FULL HOUSE!','Your complete card is ready to claim.','🏆']};const [title,msg,emoji]=labels[next.type];$('claimTitle').textContent=title;$('claimMessage').textContent=msg;$('claimEmoji').textContent=emoji;$('claimModal').classList.remove('hidden');}
async function claim(type){if(state.phase!=='playing')return;await push(ref(db,`rooms/${state.roomCode}/claims`),{playerId:state.myId,type,createdAt:Date.now()});}
async function validateClaim(id,type){if(state.phase!=='playing')return;const cards=state.tickets[id]||[],p=state.players.find(x=>x.id===id);if(!cards.length||!p)return;const prior=state.wins[id]||[];if(prior.includes(type))return;let valid=false;cards.forEach((card,index)=>{const rows=completedRows(card,id,index).length;if((type==='line'&&rows>=1)||(type==='two-lines'&&rows>=2)||(type==='full-house'&&isHouse(card,id,index)))valid=true;});if(!valid){await publishNotice(id,'Not quite yet','The required numbers have not all been marked on a card yet.','🙈');return;}const label=type==='line'?'a line':type==='two-lines'?'two lines':'FULL HOUSE',nextWins=[...prior,type],msg=`${p.name} has claimed ${label}!`,payload={[`wins/${id}`]:nextWins,notice:{id:`${Date.now()}-${id}`,target:null,title:type==='full-house'?'Congratulations!':'We have a winner!',message:msg,emoji:'🏆'}};if(type==='full-house'){stopAuto();payload.phase='finished';payload.finished={id:`${Date.now()}-${id}`,winnerId:id,winnerName:p.name,finishedAt:Date.now()};payload.announcement=`Congratulations ${p.name} — Full House!`;payload.deck=[];}await update(state.roomRef,payload);state.wins[id]=nextWins;if(type==='full-house')state.phase='finished';}
async function processComputerClaims(){for(const p of state.players.filter(x=>x.computer)){const claims=availableClaims(p.id);for(const c of claims)await validateClaim(p.id,c.type);if(state.phase!=='playing')break;}}
async function publishNotice(target,title,message,emoji){await set(ref(db,`rooms/${state.roomCode}/notice`),{id:`${Date.now()}-${target}`,target,title,message,emoji});}
let queuedClaims=null;
async function processClaims(claims){
 queuedClaims=claims;
 if(claimsBusy)return;
 claimsBusy=true;
 try{
  while(queuedClaims!==null&&state.phase==='playing'){
   const current=queuedClaims;queuedClaims=null;
   for(const [key,c] of Object.entries(current)){
    if(!c||!['line','two-lines','full-house'].includes(c.type))continue;
    await validateClaim(c.playerId,c.type);
    await remove(ref(db,`rooms/${state.roomCode}/claims/${key}`));
   }
   if(state.phase==='playing')await processComputerClaims();
  }
 }catch(e){console.warn('Bingo claim update interrupted');}
 finally{claimsBusy=false;}
}

function renderProgress(){const list=state.players.map(p=>({p,progress:playerProgress(p.id)})).sort((a,b)=>a.progress.lineLeft-b.progress.lineLeft||a.progress.houseLeft-b.progress.houseLeft);$('closestSummary').textContent=state.called.length?`${list[0]?.p.name||'Player'} is closest`:'Waiting for numbers';$('progressLeaderboard').innerHTML=list.map((x,i)=>`<div class="progress-row ${i===0?'leader':''}"><div class="progress-rank">${i+1}</div><div class="progress-name"><strong>${x.p.computer?'🤖 ':''}${esc(x.p.name||'Player')}</strong><span>Closest card</span></div><div class="progress-stats"><b>${x.progress.lineLeft} to line</b><span>${x.progress.twoLinesLeft} to 2 lines · ${x.progress.houseLeft} to house</span></div></div>`).join('');}
function render(){const online=state.players.filter(p=>p.connected),finished=state.phase==='finished';$('roomCodeDisplay').textContent=state.roomCode||'------';$('gameRoomCode').textContent=state.roomCode||'------';$('playerCount').textContent=`${online.length} player${online.length===1?'':'s'}`;$('modeBadge').textContent=state.mode==='party'?'🥳 Drinking & Dares Bingo':'🎱 Classic Bingo';$('cardsBadge').textContent=`${state.cardCount} card${state.cardCount===1?'':'s'} each`;$('gameModeLabel').textContent=state.mode==='party'?'Party':'Classic';$('playerList').innerHTML=state.players.map(p=>`<div class="player-item"><div class="player-avatar">${p.computer?'🤖':esc(p.name?.[0]?.toUpperCase()||'P')}</div><b>${esc(p.name||'Player')}</b>${p.creator?'<span class="creator-badge">CREATOR</span>':''}${!p.connected?'<span class="creator-badge">OFFLINE</span>':''}</div>`).join('');$('startGameBtn').classList.toggle('hidden',state.phase!=='lobby');$('waitingMessage').classList.toggle('hidden',state.isHost);$('hostControls').classList.toggle('hidden',!state.isHost);$('playerNameDisplay').textContent=state.myName;const current=state.called.at(-1);$('currentBall').textContent=current??'—';$('calledCount').textContent=`${state.called.length} / 90`;$('finishedBanner').classList.toggle('hidden',!finished);$('finishedText').textContent=finished?'Full House claimed — this game has finished':'Game finished';$('nextBallBtn').disabled=finished;$('autoCallBtn').disabled=finished;$('announcement').textContent=finished?'Congratulations — Full House!':($('announcement').textContent||'Eyes down!');renderProgress();renderTickets();renderBalls();renderBoard();}
function renderTickets(){const cards=state.tickets[state.myId]||[],container=$('ticketsContainer');container.innerHTML='';cards.forEach((ticket,index)=>{const rows=completedRows(ticket,state.myId,index),house=isHouse(ticket,state.myId,index),progress=cardProgress(ticket,state.myId,index),panel=document.createElement('section');panel.className=`glass ticket-panel ${house?'full-house-ready':rows.length>=2?'two-lines-ready':rows.length===1?'line-ready':''}`;panel.innerHTML=`<div class="panel-heading ticket-heading"><div><div class="eyebrow">Bingo card</div><h2>Card ${index+1}</h2></div><div class="progress-pill">${house?'FULL HOUSE':rows.length===2?'2 LINES':rows.length===1?'LINE':`${progress.houseLeft} left`}</div></div><div class="ticket-grid"></div><p class="ticket-help">Tap a number when it is called to mark it.</p>`;container.appendChild(panel);const grid=panel.querySelector('.ticket-grid');ticket.forEach((row,rowIndex)=>row.forEach(n=>{const c=document.createElement('button');c.type='button';c.className='ticket-cell';if(!n){c.classList.add('blank');c.disabled=true;}else{c.innerHTML=`<span>${n}</span>`;if(isMarked(state.myId,index,n))c.classList.add('called');if(rows.includes(rowIndex))c.classList.add('winning-row');c.addEventListener('click',()=>toggleMark(index,n));}grid.appendChild(c);}));});}
function renderBalls(){$('recentBalls').innerHTML=[...state.called].reverse().slice(0,12).map(n=>`<div class="mini-ball">${n}</div>`).join('')||'<span class="status-text">No numbers called yet</span>';}
function renderBoard(){$('numberBoard').innerHTML=Array.from({length:90},(_,i)=>`<div class="board-number ${state.called.includes(i+1)?'called':''}">${i+1}</div>`).join('');}
function showModal(t,m,e){$('modalTitle').textContent=t;$('modalMessage').textContent=m;$('modalEmoji').textContent=e;$('modal').classList.remove('hidden');}
async function leave(){stopAuto();state.unsubscribe?.();state.claimUnsub?.();if(state.roomCode)await update(playerPath(state.roomCode,state.myId),{connected:false,lastSeen:Date.now()}).catch(()=>{});location.reload();}
onValue(ref(db,'.info/connected'),snap=>{if(snap.val()&&state.roomCode)update(playerPath(state.roomCode,state.myId),{connected:true,lastSeen:Date.now()}).catch(()=>{});});

document.addEventListener('pointerdown',()=>{if(!state.audioReady)unlockAudio(false);},{once:true});
$('createGameBtn').onclick=async()=>{await unlockAudio(false);$('createPanel').classList.toggle('hidden');$('joinPanel').classList.add('hidden');};
$('showJoinBtn').onclick=async()=>{await unlockAudio(false);$('joinPanel').classList.toggle('hidden');$('createPanel').classList.add('hidden');};
$('opponentMode').onchange=()=>$('computerSetup').classList.toggle('hidden',$('opponentMode').value!=='computer');
$('gameMode').onchange=()=>$('partySetup').classList.toggle('hidden',$('gameMode').value!=='party');
$('confirmCreateBtn').onclick=async()=>{await unlockAudio(false);await createGame();};
$('joinGameBtn').onclick=async()=>{await unlockAudio(false);await joinGame();};
$('startGameBtn').onclick=async()=>{await unlockAudio(false);await startGame();};
$('copyCodeBtn').onclick=async()=>{await navigator.clipboard?.writeText(state.roomCode);toast('Room code copied');};
$('leaveLobbyBtn').onclick=leave;$('nextBallBtn').onclick=callNext;$('autoCallBtn').onclick=toggleAuto;
$('speedSelect').onchange=()=>{if(state.autoTimer){stopAuto();toggleAuto();}};
$('newRoundBtn').onclick=async()=>{await unlockAudio(false);await startGame(true);};
$('toggleBoardBtn').onclick=()=>{const h=$('numberBoard').classList.toggle('hidden');$('toggleBoardBtn').textContent=h?'Show board':'Hide board';};
$('modalCloseBtn').onclick=()=>$('modal').classList.add('hidden');
$('claimNowBtn').onclick=async()=>{const type=state.pendingClaim;state.pendingClaim=null;$('claimModal').classList.add('hidden');if(type)await claim(type);};
$('claimLaterBtn').onclick=()=>{state.pendingClaim=null;$('claimModal').classList.add('hidden');};
$('soundBtn').onclick=async()=>{state.sound=!state.sound;$('soundBtn').textContent=state.sound?'🔊':'🔇';if(state.sound)await unlockAudio(true);else toast('Sound off');};
$('roomCodeInput').oninput=e=>e.target.value=e.target.value.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g,'').slice(0,6);
renderBoard();