import {FOES} from './foes.js';

// Shared by the renderer and combat/crowd simulation. These deliberately larger
// dungeon animals need readable bodies; wings, tails and antennae are not bodies.
const SMALL = {
  rat: {scale:1.5, radius:.13, length:.26, hit:.25},
  newt: {scale:2.5, radius:.08, length:.16, hit:.11},
  gecko: {scale:2.4, radius:.10, length:.18, hit:.13},
  centipede: {scale:1.8, radius:.12, length:.25, hit:.18},
  bat: {scale:1.4, radius:.17, hit:.17},
  raven: {scale:1.6, radius:.15, hit:.18},
  bee: {scale:1.35, radius:.18, hit:.21},
};
const MIN_VARIANT = {cat_kitten:.85, dog_little:.85};
export function foeSizeScale(kind) {
  const def=FOES[kind];
  return Math.max(MIN_VARIANT[kind]??0,def?.scale??1)*(SMALL[def?.mesh]?.scale??1);
}
export function smallFoeBody(kind) {return SMALL[FOES[kind]?.mesh];}
export function foeProjectileRadius(kind) {
  const body=smallFoeBody(kind),hit=body?.hit??(kind==='cat_kitten'?.5:kind==='dog_little'?.6:null);
  return hit===null?.7:Math.min(.7,Math.max(.26,hit*foeSizeScale(kind)+.06));
}
export function smallFoeProjectileContact(f,fromX,fromZ,toX,toZ) {
  const dx=toX-fromX,dz=toZ-fromZ,length=dx*dx+dz*dz;
  const t=length?Math.max(0,Math.min(1,((f.x-fromX)*dx+(f.z-fromZ)*dz)/length)):0;
  return Math.hypot(f.x-fromX-dx*t,f.z-fromZ-dz*t)<foeProjectileRadius(f.kind);
}
