import * as THREE from "three";
import { surfaceMaterial } from "./materials.js";
import { box, mergeParts } from "./details.js";

export function buildChest() {
  const root=new THREE.Group();
  const wood=surfaceMaterial("tex_floor_plank",1,1,{color:0x9c8162,relief:.5});
  const brass=new THREE.MeshStandardMaterial({color:0xab8b50,roughness:.48,metalness:.72,
    emissive:0x6a4a10,emissiveIntensity:.12});
  const body=[box(.8,.075,.5,wood,0,.038,0),box(.055,.4,.5,wood,-.373,.25,0),box(.055,.4,.5,wood,.373,.25,0),
    box(.69,.4,.055,wood,0,.25,-.223),box(.69,.4,.055,wood,0,.25,.223)];
  root.add(mergeParts(body,wood));
  const hardware=[];
  for(const x of [-.25,.25]) {
    hardware.push(box(.045,.4,.016,brass,x,.25,.257),box(.045,.4,.016,brass,x,.25,-.257));
    for(const y of [.09,.35]) {
      const rivet=new THREE.Mesh(new THREE.SphereGeometry(.013,6,4),brass);
      rivet.position.set(x,y,.267);hardware.push(rivet);
    }
  }
  for(const x of [-.38,.38]) for(const z of [-.23,.23]) hardware.push(box(.06,.12,.06,brass,x,.06,z));
  hardware.push(box(.095,.14,.022,brass,0,.38,.265));
  root.add(mergeParts(hardware,brass));
  const lid=new THREE.Group();lid.position.set(0,.45,-.25);root.add(lid);
  lid.add(box(.8,.12,.5,wood,0,.06,.25));
  const lidParts=[];
  for(const x of [-.25,.25])lidParts.push(box(.045,.015,.51,brass,x,.127,.25),box(.045,.13,.018,brass,x,.06,.509));
  lidParts.push(box(.09,.07,.02,brass,0,.015,.512));
  lid.add(mergeParts(lidParts,brass));
  root.userData={lid,brass};return root;
}
