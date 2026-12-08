import * as THREE from "three";
import { mergeParts } from "./details.js";
import { surfaceMaterial } from "./materials.js";

// Local coordinates: x spans the leaf, y is height, z is thickness. Everything
// pivots about the original hinge; the snapshot still owns the open state.
export function buildDoor(d) {
  const pivot = new THREE.Group(), leaf = new THREE.Group();
  pivot.add(leaf);leaf.position.set(d.axis === "x" ? 0 : .5,1.2,d.axis === "x" ? .5 : 0);
  if (d.axis === "x") leaf.rotation.y = -Math.PI/2;
  const metal = ["copper","bronze","iron","mithril"].includes(d.material);
  const wood = d.material === "wood";
  const mat = surfaceMaterial(wood && d.style === "plank" ? "tex_floor_plank" : `tex_door_${d.material}_${d.style}`,
    1,1,{relief:.5,roughness:metal ? .64 : .9,metalness:metal ? .55 : .025,color:wood?0xa69b83:0xffffff});
  const body = new THREE.Mesh(new THREE.BoxGeometry(1,2.4,.12),mat);leaf.add(body);
  const iron = new THREE.MeshStandardMaterial({color:metal&&d.material==="mithril"?0xadc5cd:0x474a4b,metalness:.7,roughness:.5});
  for (const side of [-1,1]) {
    for (const y of [-.77,.72]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(.94,.075,.027),iron);
      strap.position.set(0,y,side*.073);leaf.add(strap);
      for (const x of [-.39,.39]) {
        const rivet = new THREE.Mesh(new THREE.SphereGeometry(.019,6,4),iron);
        rivet.scale.z=.6;rivet.position.set(x,y,side*.092);leaf.add(rivet);
      }
    }
    const plate = new THREE.Mesh(new THREE.BoxGeometry(.12,.19,.025),iron);
    plate.position.set(.32,-.1,side*.076);leaf.add(plate);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.055,.009,5,12),iron);
    ring.position.set(.32,-.145,side*.099);leaf.add(ring);
  }
  // All hardware shares one draw call per leaf, including the reverse side.
  const hardware=leaf.children.slice(1);
  const merged=mergeParts(hardware,iron);
  for (const piece of hardware) leaf.remove(piece);
  leaf.add(merged);
  if (wood && d.style === "plank") {
    const uv=body.geometry.attributes.uv;
    for(let i=0;i<uv.count;i++){const u=uv.getX(i);uv.setXY(i,uv.getY(i),1-u);}
  }
  pivot.position.set(d.x+(d.axis==="x" ? .5 : 0),0,d.z+(d.axis==="x"?0:.5));
  return pivot;
}
