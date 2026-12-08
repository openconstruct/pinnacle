// Authoritative snapshots plus buffered entity motion and local movement prediction.
import { BAL } from '../../balance.js';
import { stepMovement, movementIntent } from '../../sim/movement.js';
// socket + welcome: an already-joined connection handed over by client/net/lobby.js
export function createRemoteAdapter({url,password,name,race,spend,color,socket,welcome}) {
  let ws = socket ?? new WebSocket(url), snapSubs=[], evSubs=[], musicSubs=[];
  const tracks={players:new Map(),foes:new Map()};
  let you=0, latest=null, plan=null, floor=null, predicted=null, pending=null, closed=false, seq=0, lastMusic=null;
  const tokenKey='pinnacle-session:'+url;
  const storedToken=()=>{try{return localStorage.getItem(tokenKey);}catch{return null;}};
  const emit=e=>{for(const cb of evSubs) cb(e);};
  const send=m=>{if(!closed && ws.readyState===1) ws.send(JSON.stringify(m));};
  const setPlan=p=>{plan=p; floor={w:p.w,h:p.h,wallSet:new Set(p.walls.map(c=>c.join(','))),doorMap:new Map(p.doors.map(d=>[`${d.x},${d.z}`,d]))};emit({t:'floorplan',plan:p});};
  const remember=(kind,entities,now)=>{const map=tracks[kind],ids=new Set();for(const p of entities??[]){ids.add(p.id);const q=map.get(p.id)??[];q.push({...p,at:now+100});if(q.length>6)q.shift();map.set(p.id,q);}for(const id of map.keys())if(!ids.has(id))map.delete(id);};
  const reconcile=p=>{
    if(!p)return;
    const target={...p,x:p.pos[0],y:p.pos[1],z:p.pos[2],ch:{...p,attrs:p.attrs??latest?.you?.attrs},statuses:(p.buffs??latest?.you?.buffs??[]).map(b=>({...b,dur:b.t})),moveIntent:movementIntent(pending?.move??lastCommand.move),vy:p.vy??0};
    if(!predicted || Math.hypot(predicted.x-target.x,predicted.z-target.z)>2 || predicted.state!==target.state) predicted=target;
    else {const pos={x:predicted.x,y:predicted.y,z:predicted.z,yaw:predicted.yaw,pitch:predicted.pitch};predicted={...predicted,...target,...pos};predicted.target=target;}
  };
  let retries=0, retryTimer=null, wasLost=false;
  const pass=()=>{try{return password??sessionStorage.getItem('pinnacle-party-pass')??'';}catch{return password??'';}};
  function attach(){
  if(!socket)ws.onopen=()=>send({t:'hello',mode:'rejoin',password,name,race,spend,color,token:storedToken()});
  ws.onmessage=msg=>{
    let j;try{j=JSON.parse(msg.data);}catch{return;}
    if(j.t==='welcome'){
      retries=0;if(wasLost){wasLost=false;emit({t:'netstate',state:'back'});}
      you=j.you;try{localStorage.setItem(tokenKey,j.token);}catch{}
      latest=j.snap;if(j.plan)setPlan(j.plan);reconcile(latest?.you);for(const cb of snapSubs)cb(latest);
    }else if(j.t==='snap'){
      const prev=latest;latest=j.s;if(!latest)return;
      if(!latest.map && prev?.map && prev.floor===latest.floor)latest.map=prev.map; // server omits an unchanged map
      for(const d of latest.doors??[]){const old=floor?.doorMap.get(`${d.x},${d.z}`);if(old)old.open=d.open;}
      reconcile(latest.you);for(const cb of snapSubs)cb(latest);
    }else if(j.t==='delta' && latest && j.d.floor===latest.floor){
      const now=performance.now();remember('players',j.d.players,now);remember('foes',j.d.foes,now);
      const me=j.d.players.find(p=>p.id===you);if(me){latest={...latest,you:{...latest.you,...me}};reconcile(latest.you);}
      const patches=(list,patch)=>{const m=new Map(patch.map(p=>[p.id,p]));return list.map(p=>({...p,...m.get(p.id)}));};
      latest={...latest,tick:j.d.tick,players:patches(latest.players,j.d.players),foes:patches(latest.foes,j.d.foes),projectiles:j.d.projectiles};
      for(const cb of snapSubs)cb(latest);
    }else if(j.t==='event'){
      if(j.e.t==='floorplan'){tracks.players.clear();tracks.foes.clear();predicted=null;setPlan(j.e.plan);}
      else emit(j.e);
    }else if(j.t==='music'){lastMusic=j;for(const cb of musicSubs)cb(j);}
    else if(j.t==='reject'){if(wasLost&&j.why==='alreadyjoined'){try{ws.close();}catch{}return;} // old socket not reaped yet: retry
      emit({t:'connectionerror',msg:'Server rejected: '+j.why});close();}
    else if(j.t==='bye')emit({t:'log',msg:'Run ended: '+j.why});
  };
  ws.onerror=()=>{if(!latest)emit({t:'connectionerror',msg:'Unable to connect to the server.'});else lost();};
  ws.onclose=()=>{if(closed)return;lost();};
  }
  // Dropped connection: keep the run on screen, say so, and quietly rejoin with the saved token.
  function lost(){
    if(closed||retryTimer)return;
    if(!wasLost){wasLost=true;emit({t:'netstate',state:'lost'});}
    if(retries>=40){emit({t:'connectionerror',msg:'Lost the server. Go back to the title and use Join / Rejoin.'});close();return;}
    retries++;
    retryTimer=setTimeout(()=>{
      retryTimer=null;if(closed)return;
      let sock;try{sock=new WebSocket(url);}catch{lost();return;}
      ws=sock;attach();
      ws.onopen=()=>send({t:'hello',mode:'rejoin',password:pass(),name,race,spend,color,token:storedToken()});
    },Math.min(3000,500*retries));
  }
  attach();
  const timers=[setInterval(()=>send({t:'ping'}),5000),setInterval(()=>{if(pending){send({t:'input',cmd:pending});pending=null;}},50)];
  let lastCommand={};
  const sample=(map,p,now)=>{
    const q=map.get(p.id);if(!q?.length)return p;
    while(q.length>1 && q[1].at<=now)q.shift();
    if(q.length===1)return {...p,...q[0]};
    const [a,b]=q,t=Math.max(0,Math.min(1,(now-a.at)/(b.at-a.at)));
    const angle=Math.atan2(Math.sin(b.yaw-a.yaw),Math.cos(b.yaw-a.yaw));
    return {...p,...b,pos:b.pos.map((v,i)=>a.pos[i]+(v-a.pos[i])*t),yaw:a.yaw+angle*t};
  };
  function close(){if(closed)return;closed=true;predicted=null;pending=null;for(const t of timers)clearInterval(t);snapSubs.length=evSubs.length=musicSubs.length=0;tracks.players.clear();tracks.foes.clear();try{ws.close();}catch{}}
  if(welcome)ws.onmessage({data:JSON.stringify(welcome)}); // lobby already received it (after all state is declared)
  return {mode:'remote',get localId(){return you;},
    command(cmd){
      if(closed)return;lastCommand={...lastCommand,...cmd};
      const {hand,sel,cycle,jump,interact,assign,bind,trade,spend,drop,destroy,read,...motion}=cmd;
      if(cmd.move || cmd.look)pending={...(pending??{}),...motion,seq:++seq};
      const action={hand,sel,cycle,jump,interact,assign,bind,trade,spend,drop,destroy,read};
      if(Object.values(action).some(Boolean)){send({t:'input',cmd:{...motion,...action,seq:++seq}});pending=null;}
      if(predicted){predicted.moveIntent=movementIntent(cmd.move??lastCommand.move);if(cmd.look){predicted.yaw=cmd.look.yaw;predicted.pitch=cmd.look.pitch;}predicted.crouch=!!cmd.crouch;if(cmd.jump && predicted.y<=.01)predicted.vy=BAL.movement.jumpVel;}
    },
    renderSnapshot(dt){
      if(!latest)return null;
      let me=latest.you;
      if(predicted && floor){
        floor.foes=(latest.foes??[]).map(f=>({...f,x:f.pos[0],z:f.pos[2]}));
        stepMovement(predicted,floor,Math.min(dt,.1));
        if(predicted.target){predicted.target.moveIntent=predicted.moveIntent;predicted.target.yaw=predicted.yaw;predicted.target.crouch=predicted.crouch;stepMovement(predicted.target,floor,Math.min(dt,.1));const k=1-Math.pow(.9,dt*60);for(const a of ['x','y','z'])predicted[a]+=(predicted.target[a]-predicted[a])*k;}
        me={...me,pos:[predicted.x,predicted.y,predicted.z],yaw:predicted.yaw,pitch:predicted.pitch};
      }
      const now=performance.now();return {...latest,you:me,players:latest.players.map(p=>sample(tracks.players,p,now)),foes:latest.foes.map(p=>sample(tracks.foes,p,now))};
    },
    onSnapshot(cb){snapSubs.push(cb);if(latest)cb(latest);},onEvent(cb){evSubs.push(cb);if(plan)cb({t:'floorplan',plan});},onMusic(cb){musicSubs.push(cb);if(lastMusic)cb(lastMusic);},
    reportMusicEnd(file,startAt){send({t:'musicEnd',file,startAt});},save(){throw new Error('remote: server owns persistence');},close};
}
export default createRemoteAdapter;
