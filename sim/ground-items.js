import {wallBlock} from './movement.js';

// Leave room for the complete rotating loot silhouette, not just its origin.
export const LOOT_CLEARANCE=.45;
export function groundItemFits(floor,x,z){
  for(const [dx,dz] of [[0,0],[-1,0],[1,0],[0,-1],[0,1],[-.707,-.707],[.707,-.707],[-.707,.707],[.707,.707]])
    if(wallBlock(floor,x+dx*LOOT_CLEARANCE,z+dz*LOOT_CLEARANCE))return false;
  return Number.isFinite(x)&&Number.isFinite(z);
}
function reachable(floor,a,b){
  const length=Math.hypot(b.x-a.x,b.z-a.z),steps=Math.ceil(length/.15);
  for(let i=1;i<=steps;i++){
    const x=a.x+(b.x-a.x)*i/steps,z=a.z+(b.z-a.z)*i/steps;
    // A thin path footprint also rejects diagonal passage through two wall
    // cells that meet at a corner. A center-only ray could slip between them.
    for(const [dx,dz] of [[0,0],[-.08,0],[.08,0],[0,-.08],[0,.08]])if(wallBlock(floor,x+dx,z+dz))return false;
  }
  return true;
}
export function safeGroundPosition(floor,x,z,origin=null){
  const validOrigin=origin&&!wallBlock(floor,origin.x,origin.z);
  const accept=(px,pz)=>groundItemFits(floor,px,pz)&&(!validOrigin||reachable(floor,origin,{x:px,z:pz}));
  if(accept(x,z))return {x,z};
  if(validOrigin&&accept(origin.x,origin.z))return {x:origin.x,z:origin.z};
  const cx=Math.floor(Number.isFinite(x)?x:floor.plan.spawn[0]),cz=Math.floor(Number.isFinite(z)?z:floor.plan.spawn[1]);
  // Existing saves can contain deeply embedded drops. Search nearest cells in
  // stable order without consuming RNG or changing ownership/item identity.
  for(let r=0;r<=Math.max(floor.w,floor.h);r++){
    const candidates=[];
    for(let dx=-r;dx<=r;dx++)for(let dz=-r;dz<=r;dz++)if(Math.max(Math.abs(dx),Math.abs(dz))===r)
      candidates.push({x:cx+dx+.5,z:cz+dz+.5});
    candidates.sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z));
    const result=candidates.find(p=>accept(p.x,p.z));if(result)return result;
  }
  return {x:floor.plan.spawn[0]+.5,z:floor.plan.spawn[1]+.5};
}
