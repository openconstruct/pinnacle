import * as THREE from "three";
import { disposeObject } from "./dispose.js";

// A dim, prefiltered interior reflection keeps metal legible between lamps.
// Generated once per renderer; it is not a skybox and adds no per-frame lights.
export function setupEnvironment(renderer, scene) {
  const room = new THREE.Scene();
  const shell = new THREE.Mesh(new THREE.BoxGeometry(10,6,10),
    new THREE.MeshBasicMaterial({color:0x303b48,side:THREE.BackSide}));
  room.add(shell);
  const panel = (x,y,z,w,h,color,target) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w,h),
      new THREE.MeshBasicMaterial({color:new THREE.Color().setRGB(...color),side:THREE.DoubleSide}));
    mesh.position.set(x,y,z);mesh.lookAt(...target);room.add(mesh);
  };
  panel(0,2.9,0,5,2,[.12,.16,.21],[0,0,0]);
  panel(-4.9,0,1,1.2,2,[.42,.27,.13],[0,0,0]);
  panel(4.9,.5,-2,.9,2,[.22,.3,.4],[0,0,0]);
  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(room,0,.1,30);
  generator.dispose();disposeObject(room);
  scene.environment = target.texture;
  return target;
}
