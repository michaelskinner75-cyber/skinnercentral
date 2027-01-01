'use strict';
const API='cardGames/battleships';
const playerId=sessionStorage.getItem('skinnersRoomPlayerId')||crypto.randomUUID();
sessionStorage.setItem('skinnersRoomPlayerId',playerId);
const $=id=>document.getElementById(id);
const fleet=[4,3,3,2,2],size=8,shipNames=['Battleship','Cruiser 1','Cruiser 2','Patrol 1','Patrol 2'];
const clean=s=>(s||'Captain').trim().replace(/[<>]/g,'').slice(0,18)||'Captain';
const coord=i=>String.fromCharCode(65+Math.floor(i/size))+(i%size+1);
const wide=()=>window.matchMedia('(min-width:780px)').matches;
let mode='',room='',state={},poll=null,myKey='',botBusy=false,selectedShip=0,target=null,activeBoard='enemy',notice='',noticeTimer=null,lastPhase='';
let writes=Promise.resolve(),pendingWrites=0,writeGeneration=0,pollBusy=false,actionBusy=false,setupBusy=false;
const mine=()=>state.players?.[myKey],enemyKey=()=>myKey==='p1'?'p2':'p1',opponent=()=>state.players?.[enemyKey()];
async function requestRoom(code,method='GET',data){
 const response=await RoomStore.fetch(`${API}/${code}.json`,method==='GET'?undefined:{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 if(!response.ok)throw Error('Room connection failed. Please try again.');return response.json()
}
const getRoom=c=>requestRoom(c);
function write(method,data){
 const code=room,snapshot=structuredClone(data);pendingWrites++;writeGeneration++;
 const task=writes.then(()=>requestRoom(code,method,snapshot));writes=task.catch(()=>{});return task.finally(()=>pendingWrites--)
}
const putRoom=data=>write('PUT',data),patch=data=>write('PATCH',data);
function candidateCells(start,len,horizontal){
 if(!Number.isInteger(start)||start<0||start>=size*size||len<1)return null;
 const r=Math.floor(start/size),c=start%size;
 if(horizontal&&c+len>size||!horizontal&&r+len>size)return null;
 return Array.from({length:len},(_,i)=>horizontal?start+i:start+i*size)
}
function randomBoard(){
 const ships=[];
 for(const len of fleet){
  let cells,horizontal;
  do{horizontal=Math.random()<.5;const r=Math.floor(Math.random()*(horizontal?size:size-len+1));const c=Math.floor(Math.random()*(horizontal?size-len+1:size));cells=candidateCells(r*size+c,len,horizontal)}
  while(!cells||ships.some(s=>s.cells.some(x=>cells.includes(x))));
  ships.push({cells,hits:[],horizontal})
 }
 return{ships,shots:[]}
}
function sunk(ship){return ship.cells.every(c=>ship.hits.includes(c))}
function allSunk(board){return board.ships.every(sunk)}
function remaining(board){return board.ships.filter(s=>!sunk(s)).length}
function fire(board,index){
 if(!Number.isInteger(index)||index<0||index>=size*size||board.shots.includes(index))return null;
 board.shots.push(index);const ship=board.ships.find(s=>s.cells.includes(index));
 if(ship&&!ship.hits.includes(index))ship.hits.push(index);
 return{hit:!!ship,sunk:ship?sunk(ship):false,shipIndex:ship?board.ships.indexOf(ship):-1}
}
function placementPlayer(name,id=playerId){return{id,name,board:randomBoard(),ready:false}}
function initial(players){return{phase:'placement',turn:'p1',players,winner:'',lastEvent:'',lastShots:{}}}
function resetUI(){selectedShip=0;target=null;activeBoard='enemy';notice='';lastPhase='';clearInterval(poll)}
function showGame(){$('setup').classList.add('hidden');$('game').classList.remove('hidden')}
async function reserve(){for(let i=0;i<30;i++){const c=RoomStore.roomCode();if(!await getRoom(c))return c}throw Error('Could not create a room.')}
function setSetupBusy(on,text=''){setupBusy=on;for(const id of ['single','create','join'])$(id).disabled=on;$('setupStatus').textContent=text}
function startSingle(){
 if(setupBusy)return;resetUI();mode='single';room='SOLO';myKey='p1';
 state=initial({p1:placementPlayer(clean($('name').value)),p2:{...placementPlayer('Admiral Bot','bot'),ready:true}});
 showGame();render()
}
async function createMulti(){
 if(setupBusy)return;setSetupBusy(true,'Creating room…');
 try{resetUI();mode='multi';room=await reserve();myKey='p1';state=initial({p1:placementPlayer(clean($('name').value))});
 await putRoom(state);showGame();render();startPolling()}
 catch(e){$('setupStatus').textContent=e.message}
 finally{setupBusy=false;for(const id of ['single','create','join'])$(id).disabled=false}
}
async function joinMulti(){
 if(setupBusy)return;setSetupBusy(true,'Joining room…');
 try{const code=$('codeInput').value.trim().toUpperCase();if(!/^[A-HJ-NP-Z2-9]{6}$/.test(code))throw Error('Enter a valid six-character code.');
 const current=await getRoom(code);if(!current)throw Error('Room not found.');if(current.players?.p2)throw Error('This battle is full.');
 resetUI();room=code;mode='multi';myKey='p2';current.players.p2=placementPlayer(clean($('name').value));state=current;
 await patch({'players/p2':current.players.p2});showGame();render();startPolling()}
 catch(e){$('setupStatus').textContent=e.message}
 finally{setupBusy=false;for(const id of ['single','create','join'])$(id).disabled=false}
}
function startPolling(){
 clearInterval(poll);
 const read=async()=>{
  if(pollBusy||pendingWrites||actionBusy||document.hidden)return;
  pollBusy=true;const gen=writeGeneration;
  try{
   const data=await getRoom(room);
   if(!data||pendingWrites||actionBusy||gen!==writeGeneration)return;
   const before=JSON.stringify(state);state=data;
   if(myKey==='p1')await beginBattleIfReady();
   if(before!==JSON.stringify(state)||notice==='Reconnecting…'){notice='';render()}
  }catch{notice='Reconnecting…';render()}
  finally{pollBusy=false}
 };
 read();poll=setInterval(read,1500)
}
function message(text){notice=text;clearTimeout(noticeTimer);render();noticeTimer=setTimeout(()=>{notice='';render()},2500)}
function shipAt(board,i){return board.ships.findIndex(s=>s.cells.includes(i))}
function canPlace(cells,board,shipIndex){return !!cells&&!board.ships.some((s,i)=>i!==shipIndex&&s.cells.some(c=>cells.includes(c)))}
function canEdit(){return state.phase==='placement'&&mine()&&!mine().ready&&!actionBusy}
async function savePlacement(){
 if(mode==='multi')try{await patch({[`players/${myKey}/board`]:mine().board})}catch{message('Could not save that position. Reconnecting…')}
}
function selectShip(i){if(!canEdit()||!mine().board.ships[i])return;selectedShip=i;notice='';render()}
function moveSelected(start){
 if(!canEdit())return;
 const ship=mine().board.ships[selectedShip],cells=candidateCells(start,ship.cells.length,ship.horizontal);
 if(!cells)return message('Not enough space at '+coord(start)+'. Try another square.');
 if(!canPlace(cells,mine().board,selectedShip))return message('Ships cannot overlap. Choose a clear square.');
 ship.cells=cells;ship.hits=[];notice='';savePlacement();render()
}
function rotateSelected(){
 if(!canEdit())return;
 const board=mine().board,ship=board.ships[selectedShip],horizontal=!ship.horizontal,anchor=ship.cells[0];
 const ar=Math.floor(anchor/size),ac=anchor%size;
 const candidates=Array.from({length:size*size},(_,i)=>i).sort((a,b)=>(Math.abs(Math.floor(a/size)-ar)+Math.abs(a%size-ac))-(Math.abs(Math.floor(b/size)-ar)+Math.abs(b%size-ac)));
 const start=candidates.find(i=>canPlace(candidateCells(i,ship.cells.length,horizontal),board,selectedShip));
 if(start===undefined)return message('No space to rotate this ship. Move or shuffle the fleet.');
 ship.cells=candidateCells(start,ship.cells.length,horizontal);ship.horizontal=horizontal;ship.hits=[];notice='';savePlacement();render()
}
function randomise(){if(!canEdit())return;mine().board=randomBoard();selectedShip=0;notice='';savePlacement();render()}
async function beginBattleIfReady(){
 const ps=Object.values(state.players||{});
 if(myKey!=='p1'||state.phase!=='placement'||ps.length!==2||!ps.every(p=>p.ready))return;
 await patch({phase:'playing',turn:'p1',lastEvent:'Both fleets are ready. Battle stations!'});
 state.phase='playing';state.turn='p1';state.lastEvent='Both fleets are ready. Battle stations!'
}
async function readyFleet(){
 if(!canEdit()||actionBusy)return;actionBusy=true;
 const me=mine();me.ready=true;notice='';render();
 try{
  if(mode==='single'){state.phase='playing';state.turn='p1';state.lastEvent='Battle started. Select an enemy square!';render();return}
  await writes;await patch({[`players/${myKey}/ready`]:true});state=await getRoom(room);
  if(myKey==='p1')await beginBattleIfReady()
 }catch{if(mine())mine().ready=false;message('Could not ready your fleet. Please try again.')}
 finally{actionBusy=false;render()}
}
function buildBoard(id,board,view,editable,canTarget){
 const el=$(id);el.replaceChildren();el.classList.toggle('targeting',canTarget);el.classList.toggle('placement',editable);
 for(let i=0;i<size*size;i++){
  const b=document.createElement('button');b.className='cell';b.type='button';
  const shot=board.shots.includes(i),shipIndex=shipAt(board,i),ship=shipIndex>=0?board.ships[shipIndex]:null,dead=ship&&sunk(ship),visibleShip=view==='own'||dead;
  const isTarget=view==='enemy'&&i===target&&canTarget;
  if(visibleShip&&ship){b.classList.add('ship');if(!ship.horizontal)b.classList.add('vertical')}
  if(editable&&shipIndex===selectedShip)b.classList.add('selected');
  if(shot)b.classList.add('shot',ship?'hit':'miss');
  if(dead)b.classList.add('sunk');
  if(isTarget)b.classList.add('target');
  if(state.lastShot?.target===(view==='own'?myKey:enemyKey())&&state.lastShot.index===i)b.classList.add('last-shot');
  let label=coord(i);if(shot)label+=dead?', sunk':ship?', hit':', miss';else if(visibleShip&&ship)label+=', '+shipNames[shipIndex];if(isTarget)label+=', selected target';b.setAttribute('aria-label',label);
  if(editable)b.onclick=()=>{if(shipIndex>=0)selectShip(shipIndex);else moveSelected(i)};
  else if(canTarget&&!shot){b.setAttribute('aria-pressed',String(isTarget));b.onclick=()=>{target=i;notice='';render()}}
  else b.disabled=true;
  el.appendChild(b)
 }
}
function fleetStatus(board){
 const el=$('fleetStatus');el.replaceChildren();
 board.ships.forEach((ship,i)=>{const b=document.createElement('button');b.type='button';b.className='fleet-chip'+(selectedShip===i?' selected':'');b.setAttribute('aria-pressed',String(selectedShip===i));b.innerHTML=`<strong>${shipNames[i]}</strong>${ship.cells.length} squares`;b.onclick=()=>selectShip(i);el.appendChild(b)})
}
function turnAfterShot(actor,result){return result.hit?actor:actor==='p1'?'p2':'p1'}
function recordShot(actor,key,index,result){
 const shot={actor,target:key,index,hit:result.hit,sunk:result.sunk,shipIndex:result.shipIndex};
 state.lastShot=shot;state.lastShots=state.lastShots||{};state.lastShots[actor]=shot;
 const name=state.players[actor]?.name||'Captain',where=coord(index);
 state.lastEvent=result.sunk?name+' sank '+shipNames[result.shipIndex]+' at '+where+'!':name+' fired at '+where+': '+(result.hit?'HIT!':'MISS.');
 return shot
}
function drawShotCard(prefix,actor){
 const shot=state.lastShots?.[actor]||(state.lastShot?.actor===actor?state.lastShot:null),card=$(prefix+'ShotCard');
 card.classList.toggle('is-hit',!!shot?.hit&&!shot?.sunk);card.classList.toggle('is-sunk',!!shot?.sunk);card.classList.toggle('is-miss',!!shot&&!shot.hit);
 $(prefix+'ShotResult').textContent=!shot?'—':shot.sunk?'🚢 SUNK!':shot.hit?'💥 HIT!':'○ MISS';
 $(prefix+'ShotDetail').textContent=!shot?'No shots yet':coord(shot.index)+(shot.sunk?' · '+(shipNames[shot.shipIndex]||'Ship'):'')
}
function drawFleetSummary(id,board){
 const el=$(id);el.replaceChildren();
 board.ships.forEach((ship,i)=>{const dead=sunk(ship),chip=document.createElement('div');chip.className='ship-status'+(dead?' destroyed':'');const title=document.createElement('strong');title.textContent=shipNames[i];const value=document.createElement('span');value.textContent=dead?'✕ SUNK':ship.cells.length+' squares';chip.append(title,value);el.appendChild(chip)})
}
async function shoot(index){
 if(actionBusy||state.phase!=='playing'||state.turn!==myKey||!Number.isInteger(index))return;
 actionBusy=true;
 try{
  const key=enemyKey(),enemy=structuredClone(opponent().board),result=fire(enemy,index);if(!result)return;
  state.players[key].board=enemy;recordShot(myKey,key,index,result);target=null;notice='';
  if(allSunk(enemy)){state.phase='finished';state.winner=myKey}else state.turn=turnAfterShot(myKey,result);
  if(mode==='multi')await patch({phase:state.phase,turn:state.turn,winner:state.winner||'',lastEvent:state.lastEvent,lastShot:state.lastShot,[`lastShots/${myKey}`]:state.lastShot,[`players/${key}/board`]:enemy});
  render();if(mode==='single'&&state.phase==='playing'&&state.turn==='p2')setTimeout(botTurn,1200)
 }catch{message('Could not fire. Reconnecting…')}
 finally{actionBusy=false;render()}
}
function botTurn(){
 if(botBusy||state.turn!=='p2'||state.phase!=='playing')return;botBusy=true;
 const board=state.players.p1.board,choices=[];for(let i=0;i<size*size;i++)if(!board.shots.includes(i))choices.push(i);
 const index=choices[Math.floor(Math.random()*choices.length)],result=fire(board,index);if(!result){botBusy=false;return}
 recordShot('p2','p1',index,result);
 if(allSunk(board)){state.phase='finished';state.winner='p2'}else state.turn=turnAfterShot('p2',result);botBusy=false;render();if(state.phase==='playing'&&state.turn==='p2')setTimeout(botTurn,1200)
}
function chooseBoard(view){activeBoard=view;render()}
function render(){
 const me=mine(),enemy=opponent();if(!me)return;
 const placing=state.phase==='placement',finished=state.phase==='finished',playing=state.phase==='playing',editable=placing&&!me.ready&&!actionBusy;
 if(lastPhase!==state.phase){lastPhase=state.phase;if(playing){activeBoard='enemy';target=null}}
 const myTurn=playing&&state.turn===myKey;
 if(!myTurn||!enemy||enemy.board.shots.includes(target))target=null;
 $('hudRoom').textContent=mode==='single'?'SOLO':room;$('copyCode').classList.toggle('hidden',mode!=='multi');
 $('phaseLabel').textContent=placing?'FLEET SETUP':finished?'RESULT':'BATTLE STATUS';
 const bonus=playing&&state.lastShot?.actor===state.turn&&state.lastShot?.hit;
 $('turnText').textContent=placing?(me.ready?'Fleet ready':'Arrange your fleet'):finished?'Battle finished':myTurn?'YOUR TURN':(enemy?.name||'Opponent')+'’s TURN';
 $('turnIcon').textContent=placing?'⚓':finished?'🏆':myTurn?'🎯':'⏳';
 $('turnDetail').textContent=placing?(me.ready?'Waiting for the other fleet':'Ready whenever you are'):finished?'All ships sunk':myTurn?(bonus?'HIT! You earned another shot.':'Select a target and fire.'):(bonus?'They scored a hit and get another shot.':'Waiting for their shot.');
 $('shotHistory').classList.toggle('hidden',placing);
 if(!placing){drawShotCard('my',myKey);drawShotCard('their',enemyKey())}

 const hud=$('turnText').closest('.hud');hud.classList.toggle('my-turn',myTurn);hud.classList.toggle('wait-turn',playing&&!myTurn);
 $('placementControls').classList.toggle('hidden',!editable);$('readyPanel').classList.toggle('hidden',!editable);
 $('readyShips').disabled=!editable;
 $('boardTabs').classList.toggle('hidden',placing||!enemy);$('boardTabs').classList.toggle('wide-hide',!placing&&!!enemy);
 $('boards').classList.toggle('combat',!placing&&!!enemy);
 $('attackTab').classList.toggle('selected',activeBoard==='enemy');$('defendTab').classList.toggle('selected',activeBoard==='own');
 $('attackTab').setAttribute('aria-pressed',String(activeBoard==='enemy'));$('defendTab').setAttribute('aria-pressed',String(activeBoard==='own'));
 $('ownCard').classList.toggle('hidden',!placing&&!!enemy&&activeBoard==='enemy'&&!wide());$('enemyCard').classList.toggle('hidden',placing||!enemy||(activeBoard==='own'&&!wide()));
 $('ownTitle').textContent='Your fleet';$('ownShipsLeft').textContent=remaining(me.board)+' afloat · '+(fleet.length-remaining(me.board))+' sunk';$('ownCount').textContent=remaining(me.board);$('ownFleetSummary').classList.toggle('hidden',placing);if(!placing)drawFleetSummary('ownFleetSummary',me.board)
 buildBoard('ownBoard',me.board,'own',editable,false);if(editable)fleetStatus(me.board);
 if(enemy){$('enemyTitle').textContent=enemy.name;$('enemyShipsLeft').textContent=remaining(enemy.board)+' afloat · '+(fleet.length-remaining(enemy.board))+' sunk';if(!placing)drawFleetSummary('enemyFleetSummary',enemy.board);$('enemyCount').textContent=remaining(enemy.board);if(!placing)buildBoard('enemyBoard',enemy.board,'enemy',false,myTurn&&!actionBusy)}
 $('firePanel').classList.toggle('hidden',!playing);
 const button=$('fireButton'),onAttack=activeBoard==='enemy'||wide();button.disabled=!myTurn||target===null||actionBusy||!onAttack;
 button.textContent=target!==null&&myTurn&&onAttack?'FIRE '+coord(target):'FIRE';$('fireLabel').textContent=myTurn?'TARGET':'PLEASE WAIT';$('selectedTarget').textContent=!myTurn?(enemy?.name||'Opponent')+' is firing':!onAttack?'Open Attack tab':target===null?'Choose a square':coord(target);
 $('fireHelp').textContent=myTurn?(onAttack?'Tap an enemy square, then press FIRE. A hit earns another shot.':'See your ships and incoming hits here.'):'You can inspect either board while waiting.';
 const msg=$('message');
 let base;
 if(placing){base=me.ready?(enemy?'Fleet ready. Waiting for the other captain…':'Share your room code with a friend. Waiting to join…'):mode==='multi'&&!enemy?'Share your room code or arrange your fleet.':'Select a ship to move it, or press Ready to play.'}
 else base=bonus?(myTurn?'Keep firing – a hit gives you another shot!':'Opponent scored a hit. They fire again.'):(myTurn?'Choose your next target.':'Watch your fleet while you wait.');
 msg.textContent=notice||base;msg.classList.toggle('error',!!notice);msg.classList.toggle('hit-alert',!notice&&!!state.lastShot?.hit);msg.classList.toggle('sunk-alert',false);$('enemyCard').classList.toggle('active-attack',myTurn);$('ownCard').classList.toggle('active-defend',playing&&!myTurn);
 $('winner').classList.toggle('hidden',!finished);
 if(finished){const won=state.winner===myKey;$('winnerTitle').textContent=won?'Victory!':'Fleet destroyed';$('winnerText').textContent=won?'You sank every enemy ship.':(enemy?.name||'The opponent')+' won the battle.'}
}
$('codeInput').oninput=e=>e.target.value=e.target.value.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g,'').slice(0,6);
$('single').onclick=startSingle;$('create').onclick=createMulti;$('join').onclick=joinMulti;
$('rotateShip').onclick=rotateSelected;$('randomiseShips').onclick=randomise;$('readyShips').onclick=readyFleet;
$('attackTab').onclick=()=>chooseBoard('enemy');$('defendTab').onclick=()=>chooseBoard('own');$('fireButton').onclick=()=>shoot(target);
$('copyCode').onclick=async()=>{try{await navigator.clipboard.writeText(room);message('Room code copied: '+room)}catch{message('Room code: '+room)}};
$('playAgain').onclick=()=>location.reload();
window.matchMedia('(min-width:780px)').addEventListener('change',()=>{if(mine())render()});
