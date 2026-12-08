import * as THREE from 'three';
import {getTexture} from './assets.js';
const MAPS=['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap'];

// Cached surface sets use identical transforms for all their channels. Bake
// those transforms once so room dimensions no longer split otherwise equal finishes.
export function bakeSurfaceUV(material,geometry) {
 const map=material.map,uv=geometry.attributes.uv;
 if(!map?.userData.baseKey||!uv)return material;
 map.updateMatrix();
 for(const key of MAPS){const t=material[key];if(!t)continue;t.updateMatrix();if(!t.userData.baseKey||t.channel!==0||!t.matrix.equals(map.matrix))return material;}
 const point=new THREE.Vector2();for(let i=0;i<uv.count;i++){point.fromBufferAttribute(uv,i).applyMatrix3(map.matrix);uv.setXY(i,point.x,point.y);}
 const copy=material.clone();copy.userData={...copy.userData,sharedAsset:false};copy.onBeforeCompile=material.onBeforeCompile;copy.customProgramCacheKey=material.customProgramCacheKey;
 for(const key of MAPS){const t=material[key];if(!t)continue;const [name,channel]=t.userData.baseKey.split('|');copy[key]=getTexture(name,1,1,channel);}
 return copy;
}
