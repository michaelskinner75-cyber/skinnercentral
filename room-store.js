(()=>{'use strict';
 const endpoint='https://skinners-game-rooms.michaelskinner75.chatgpt.site/store';
 const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
 const namespaces=['cardGames/battleships','cardGames/pokerPro','cardGames/blackjack','quizRooms','quizRoomsFast','quizRoomsV3','reactionRooms','rooms'];
 const sessions=new Map(), joining=new Map();
 const roomCode=()=>Array.from(crypto.getRandomValues(new Uint8Array(6)),b=>alphabet[b%alphabet.length]).join('');
 function split(path){
  const p=String(path).replace(/\.json$/,'').replace(/^\/+|\/+$/g,'');
  const game=namespaces.find(n=>p.startsWith(n+'/'));
  if(!game)throw Error('Unknown game room');
  const [code,...parts]=p.slice(game.length+1).split('/');
  if(!/^[A-HJ-NP-Z2-9]{6}$/.test(code))throw Error('Enter a valid six-character room code.');
  return {path:p,root:game+'/'+code,parts};
 }
 function getSession(root){
  if(sessions.has(root))return sessions.get(root);
  try{const v=sessionStorage.getItem('skinner-rooms3:'+root);if(v)sessions.set(root,v);return v||null}catch{return null}
 }
 function setSession(root,s){if(!s)return;sessions.set(root,s);try{sessionStorage.setItem('skinner-rooms3:'+root,s)}catch{}}
 function clearSession(root){sessions.delete(root);try{sessionStorage.removeItem('skinner-rooms3:'+root)}catch{}}
 function wrapped(value,status=200){return new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json'}})}
 async function storeFetch(path,options={}){
  let p;try{p=split(path)}catch(e){return wrapped({error:e.message},400)}
  const method=(options.method||'GET').toUpperCase();
  let data;try{if(options.body!=null)data=typeof options.body==='string'?JSON.parse(options.body):options.body}catch{return wrapped({error:'Invalid room data'},400)}
  async function request(){
   const session=getSession(p.root);let timer,controller;
   if(!options.keepalive){controller=new AbortController();timer=setTimeout(()=>controller.abort(),15000)}
   try{
    const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:p.path,method,data,session}),cache:'no-store',...(controller?{signal:controller.signal}:{}),...(options.keepalive?{keepalive:true}:{})});
    let json;try{json=await r.json()}catch{return wrapped({error:'Room service temporarily unavailable'},r.ok?503:r.status)}
    if(!r.ok){if(r.status===403&&method==='GET')clearSession(p.root);return wrapped(json,r.status)}
    if(json.session)setSession(p.root,json.session);
    if(method==='DELETE'&&!p.parts.length)clearSession(p.root);
    if(method==='GET'&&json.value===null&&!p.parts.length)clearSession(p.root);
    return wrapped(json.value===undefined?null:json.value);
   }finally{clearTimeout(timer)}
  }
  // Coalesce initial read/token issuance per room to avoid duplicate guest sessions.
  if(method==='GET'&&!p.parts.length&&!getSession(p.root)){
   const active=joining.get(p.root);
   if(active){const r=await active;return r.clone()}
   const pending=request();joining.set(p.root,pending);
   try{const r=await pending;return r.clone()}finally{joining.delete(p.root)}
  }
  return request();
 }
 window.RoomStore={fetch:storeFetch,roomCode,split};
})();
