import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Bake small, static pieces into one mesh. Only geometry is disposed here:
// their common material remains owned by the merged mesh.
export function mergeParts(parts, material) {
  const baked = parts.map(part => {
    part.updateMatrix();
    return part.geometry.clone().applyMatrix4(part.matrix);
  });
  const geometry = mergeGeometries(baked,false);
  for (const g of baked) g.dispose();
  for (const part of parts) part.geometry.dispose();
  return new THREE.Mesh(geometry,material);
}
export function box(w,h,d,material,x=0,y=0,z=0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);
  mesh.position.set(x,y,z);return mesh;
}
