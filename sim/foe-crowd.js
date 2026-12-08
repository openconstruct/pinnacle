import {FOES} from './foes.js';
import {BAL} from '../balance.js';
import {foeSizeScale,smallFoeBody} from './foe-size.js';

// Ground-space body clearance, rather than the full span of wings/tails/legs.
// Large variants still fit a one-cell doorway, but take a complete lane.
const BODY_RADIUS={rodent:.20,bat:.29,bird:.29,reptile:.26,canine:.34,feline:.31,insect:.28,hoofed:.42,ape:.37,humanoid:.34,robot:.39};
const BODY_LENGTH={canine:.55,feline:.49,hoofed:.78,reptile:.34};
export function foeBodyRadius(f){
 const d=FOES[f.kind],base=smallFoeBody(f.kind)?.radius??BODY_RADIUS[d?.cat]??.3;
 return Math.min(.46,Math.max(.16,base*foeSizeScale(f.kind)));
}
const living=f=>!f.dead&&!f.gone&&f.hp>0;
export function foeBodyGap(a,b,dx=b.x-a.x,dz=b.z-a.z){
 const length=Math.hypot(dx,dz)||1;dx/=length;dz/=length;
 const extent=f=>{
  const def=FOES[f.kind],r=foeBodyRadius(f);
  const along=(smallFoeBody(f.kind)?.length??(def?.mesh==='crocodile'?.75:BODY_LENGTH[def?.cat]??r))*foeSizeScale(f.kind);
  const forward=dx*Math.sin(f.yaw??0)+dz*Math.cos(f.yaw??0);
  return Math.sqrt(r*r*(1-forward*forward)+Math.max(r,Math.min(1,along))**2*forward*forward);
 };
 return extent(a)+extent(b)+.06;
}
export function playerFoeGap(f,p,x=p.x,z=p.z){return foeBodyGap(f,p,x-f.x,z-f.z)-.3+BAL.movement.radius+.08;}
export function playerFoeBlock(floor,p,x,z){
 for(const f of floor?.foes??[]){
  if(!living(f))continue;const gap=playerFoeGap(f,p,x,z),next=Math.hypot(x-f.x,z-f.z),current=Math.hypot(p.x-f.x,p.z-f.z);
  if(next<gap-1e-5&&next<=current+1e-5)return true;
 }return false;
}
const CELL=3; // larger than the longest pair of body half-lengths
const key=(x,z)=>Math.floor(x/CELL)+','+Math.floor(z/CELL);
export class FoeCrowd {
 constructor(foes){this.cells=new Map();this.keys=new Map();for(const f of foes)if(living(f))this.update(f);}
 update(f){
  const old=this.keys.get(f),next=living(f)?key(f.x,f.z):null;if(old===next)return;
  if(old){const set=this.cells.get(old);set.delete(f);if(!set.size)this.cells.delete(old);}
  this.keys.delete(f);if(next){if(!this.cells.has(next))this.cells.set(next,new Set());this.cells.get(next).add(f);this.keys.set(f,next);}
 }
 *near(x,z){const cx=Math.floor(x/CELL),cz=Math.floor(z/CELL);for(let dx=-1;dx<=1;dx++)for(let dz=-1;dz<=1;dz++)for(const o of this.cells.get((cx+dx)+','+(cz+dz))??[])if(living(o))yield o;}
 blocks(f,x,z){
  for(const o of this.near(x,z)){
   if(o===f)continue;const gap=foeBodyGap(f,o,o.x-x,o.z-z);
   const next=Math.hypot(x-o.x,z-o.z),current=Math.hypot(f.x-o.x,f.z-o.z);
   // Old saves/knockback may begin overlapped: allow escape, never deepen it.
   if(next<gap-1e-5 && next<Math.max(gap,current)-1e-5 && next<=current+1e-5)return true;
  }return false;
 }
 // Only bodies ahead of the attacker block a melee lane. This prevents a
 // back row of foes from striking through the front row.
 blocksLane(f,target){
  const dx=target.x-f.x,dz=target.z-f.z,length=Math.hypot(dx,dz);if(!length)return false;
  for(const o of this.near(f.x,f.z)){
   if(o===f)continue;const t=((o.x-f.x)*dx+(o.z-f.z)*dz)/(length*length);
   if(t<=0||t>=1)continue;
   if(Math.hypot(o.x-f.x-dx*t,o.z-f.z-dz*t)<foeBodyRadius(o)*.9)return true;
  }return false;
 }
 settle(world){
  // Bounded relaxation repairs exact stacks deterministically without RNG,
  // teleporting through walls, or allowing dead bodies to block a live foe.
  for(let pass=0;pass<3;pass++)for(const f of [...this.keys.keys()]){
   if(!f.statuses?.some(s=>s.id==='rooted'||s.id==='stunned'))for(const p of world._alive??[]){
    let dx=f.x-p.x,dz=f.z-p.z,d=Math.hypot(dx,dz),gap=playerFoeGap(f,p);
    if(d>=gap-.001)continue;
    if(d<1e-6){const a=f.id*2.399963;dx=Math.sin(a);dz=Math.cos(a);}else{dx/=d;dz/=d;}
    const push=Math.min(.1,gap-d),nx=f.x+dx*push,nz=f.z+dz*push;
    if(!world.foeWallBlock(f,nx,f.z)&&!world.bulwarkBlocks(nx,f.z))f.x=nx;
    if(!world.foeWallBlock(f,f.x,nz)&&!world.bulwarkBlocks(f.x,nz))f.z=nz;
    this.update(f);
   }
   for(const o of [...this.near(f.x,f.z)]){
    if(o===f||o.id<=f.id)continue;
    let dx=o.x-f.x,dz=o.z-f.z,d=Math.hypot(dx,dz),gap=foeBodyGap(f,o,dx,dz);
    if(d>=gap-.001)continue;
    if(d<1e-6){const a=(f.id*2.399963+o.id*.754877);dx=Math.sin(a);dz=Math.cos(a);d=1;}
    else{dx/=d;dz/=d;}
    const push=Math.min(.10,(gap-Math.hypot(o.x-f.x,o.z-f.z))*.51);
    for(const [entity,sign] of [[f,-1],[o,1]]){
     if(entity.statuses?.some(s=>s.id==='rooted'||s.id==='stunned'))continue;
     const nx=entity.x+dx*push*sign,nz=entity.z+dz*push*sign;
     if(!world.foeWallBlock(entity,nx,entity.z)&&!world.foePlayerBlock(entity,nx,entity.z)&&!world.bulwarkBlocks(nx,entity.z))entity.x=nx;
     if(!world.foeWallBlock(entity,entity.x,nz)&&!world.foePlayerBlock(entity,entity.x,nz)&&!world.bulwarkBlocks(entity.x,nz))entity.z=nz;
     this.update(entity);
    }
   }
  }
 }
}
