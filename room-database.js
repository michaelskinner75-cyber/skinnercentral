import './room-store.js?v=20261231-rooms3';
const store=window.RoomStore, apps=[];
export const roomCode=store.roomCode;
export function initializeApp(options={},name='[DEFAULT]'){const prior=apps.find(x=>x.name===name);if(prior)return prior;const app={options,name};apps.push(app);return app}
export function getApps(){return [...apps]}
export function getApp(name='[DEFAULT]'){return apps.find(x=>x.name===name)||apps[0]||initializeApp({},name)}
export function getDatabase(app){return {app:app||getApp()}}
export function ref(db,path=''){return {db,path:String(path).replace(/^\/+|\/+$/g,'')}}
export function serverTimestamp(){return Date.now()}
const split=store.split;
const at=(value,parts)=>parts.reduce((x,k)=>x&&typeof x==='object'&&Object.hasOwn(x,k)?x[k]:null,value)??null;
const snapshot=(value,path)=>({val:()=>value==null?null:structuredClone(value),exists:()=>value!==null&&value!==undefined,key:path.split('/').at(-1)});
async function req(r,method,data,keepalive=false){
 const res=await store.fetch(r.path,{method,...(data!==undefined?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{}),...(keepalive?{keepalive:true}:{})});
 const value=await res.json();if(!res.ok)throw Error(value?.error||'Room service unavailable');return value;
}
export async function get(r){if(r.path==='.info/connected')return snapshot(navigator.onLine,r.path);return snapshot(await req(r,'GET'),r.path)}
export async function set(r,data){return req(r,'PUT',data)}
export async function update(r,data){return req(r,'PATCH',data)}
export async function remove(r){return req(r,'DELETE')}
export async function push(r,data){const key=crypto.randomUUID(),child=ref(r.db,r.path+'/'+key);if(data!==undefined)await set(child,data);return {...child,key}}
const groups=new Map();
function createGroup(root){
 let timer,active=true,busy=false,failures=0;
 const group={listeners:new Set(),close(){active=false;clearTimeout(timer)},run};
 async function run(){
  if(!active||busy)return;busy=true;
  try{
   const value=await req(ref(null,root),'GET');failures=0;
   for(const l of [...group.listeners]){
    const child=at(value,l.parts),sig=JSON.stringify(child);
    if(sig!==l.previous){l.previous=sig;try{const p=l.callback(snapshot(child,l.r.path));Promise.resolve(p).catch(console.error)}catch(e){console.error(e)}}
   }
  }catch(e){if(++failures===3)for(const l of group.listeners)if(l.error)l.error(e)}
  finally{busy=false;if(active)timer=setTimeout(run,900)}
 }
 return group;
}
export function onValue(r,callback,error){
 if(r.path==='.info/connected'){
  const notify=()=>callback(snapshot(navigator.onLine,r.path));
  queueMicrotask(notify);window.addEventListener('online',notify);window.addEventListener('offline',notify);
  return ()=>{window.removeEventListener('online',notify);window.removeEventListener('offline',notify)};
 }
 let p;try{p=split(r.path)}catch(e){queueMicrotask(()=>error?.(e));return ()=>{}}
 let group=groups.get(p.root);
 if(!group){group=createGroup(p.root);groups.set(p.root,group);queueMicrotask(group.run)}
 const l={r,callback,error,parts:p.parts,previous:Symbol()};group.listeners.add(l);
 return ()=>{group.listeners.delete(l);if(!group.listeners.size){group.close();groups.delete(p.root)}};
}
const disconnects=new Map();
export function onDisconnect(r){return {async update(data){disconnects.set(r.path,{r,method:'PATCH',data})},async set(data){disconnects.set(r.path,{r,method:'PUT',data})},async remove(){disconnects.set(r.path,{r,method:'DELETE'})},async cancel(){disconnects.delete(r.path)}}}
window.addEventListener('pagehide',()=>{for(const d of disconnects.values())req(d.r,d.method,d.data,true).catch(()=>{})});
