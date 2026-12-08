import {bakeSurfaceUV} from './surface-batching.js';
import * as THREE from 'three';

const cellSize=16;
const MAPS=['map','normalMap','roughnessMap','metalnessMap','aoMap','emissiveMap'];
function finishKey(m){return [m.type,m.color?.getHex(),m.emissive?.getHex(),m.emissiveIntensity,m.roughness,m.metalness,m.side,m.vertexColors,m.normalScale?.toArray().join(','),m.aoMapIntensity,m.envMapIntensity,m.opacity,m.alphaTest,m.flatShading,m.customProgramCacheKey(),...MAPS.map(k=>m[k]?.uuid??'')].join('|');}
function dynamic(o,root){for(let p=o;p&&p!==root;p=p.parent)if(p.userData.dynamicScene)return true;return false;}

// Static surfaces share small spatial batches. Huge floor-wide instance bounds
// used to submit every stone pier for each camera and lantern shadow, even when
// nearly all of those stones were outside the view.
export function batchStaticWorld(root){
  root.updateMatrixWorld(true);const inverseRoot=root.matrixWorld.clone().invert(),sources=[],instances=[],buckets=new Map(),mats=new Set(),oldGeometry=new Set(),finishes=new Map();
  root.traverse(o=>{if(!o.isMesh||o.isSkinnedMesh||dynamic(o,root)||Array.isArray(o.material)||!o.material?.isMeshStandardMaterial||o.material.transparent||o.morphTargetInfluences?.length)return;if(o.isInstancedMesh)instances.push(o);else sources.push(o);});
  for(const o of sources){
    const geometry=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone();geometry.applyMatrix4(inverseRoot.clone().multiply(o.matrixWorld));
    const p=geometry.attributes.position,n=geometry.attributes.normal,uv=geometry.attributes.uv,c=geometry.attributes.color;
    if(!p||!n){geometry.dispose();continue;}
    let material=bakeSurfaceUV(o.material,geometry);const finish=finishKey(material);
    if(material!==o.material){if(finishes.has(finish)){material.dispose();material=finishes.get(finish);}else finishes.set(finish,material);}
    const key=finish+'|'+o.castShadow+'|'+o.receiveShadow+'|'+o.renderOrder;
    for(let i=0;i<p.count;i+=3){
      const x=(p.getX(i)+p.getX(i+1)+p.getX(i+2))/3,z=(p.getZ(i)+p.getZ(i+1)+p.getZ(i+2))/3;
      const id=Math.floor(x/cellSize)+','+Math.floor(z/cellSize)+'|'+key;
      let b=buckets.get(id);if(!b){b={material,p:[],n:[],uv:[],c:[],cast:o.castShadow,receive:o.receiveShadow};buckets.set(id,b);}
      for(let j=i;j<i+3;j++){b.p.push(p.getX(j),p.getY(j),p.getZ(j));b.n.push(n.getX(j),n.getY(j),n.getZ(j));b.uv.push(uv?.getX(j)??0,uv?.getY(j)??0);b.c.push(c?.getX(j)??1,c?.getY(j)??1,c?.getZ(j)??1);}
    }
    geometry.dispose();mats.add(o.material);oldGeometry.add(o.geometry);o.removeFromParent();
  }
  for(const b of buckets.values()){
    const geometry=new THREE.BufferGeometry();for(const [name,a,size] of [['position',b.p,3],['normal',b.n,3],['uv',b.uv,2],['color',b.c,3]])geometry.setAttribute(name,new THREE.Float32BufferAttribute(a,size));geometry.computeBoundingSphere();
    const mesh=new THREE.Mesh(geometry,b.material);mesh.castShadow=b.cast;mesh.receiveShadow=b.receive;mesh.userData.staticBatch=true;root.add(mesh);
  }
  for(const o of instances){
    const chunks=new Map(),matrix=new THREE.Matrix4(),color=new THREE.Color();
    for(let i=0;i<o.count;i++){o.getMatrixAt(i,matrix);const e=matrix.elements,key=Math.floor(e[12]/cellSize)+','+Math.floor(e[14]/cellSize);let chunk=chunks.get(key);if(!chunk){chunk=[];chunks.set(key,chunk);}chunk.push(i);}
    if(chunks.size<=1)continue;
    for(const ids of chunks.values()){
      const mesh=new THREE.InstancedMesh(o.geometry,o.material,ids.length);mesh.matrix.copy(o.matrix);mesh.matrixAutoUpdate=false;mesh.castShadow=o.castShadow;mesh.receiveShadow=o.receiveShadow;
      ids.forEach((id,i)=>{o.getMatrixAt(id,matrix);mesh.setMatrixAt(i,matrix);if(o.instanceColor){o.getColorAt(id,color);mesh.setColorAt(i,color);}});mesh.computeBoundingBox();mesh.computeBoundingSphere();o.parent.add(mesh);
    }
    o.removeFromParent();o.dispose();
  }
  // GLB wrappers that lost all their static children need not be traversed by
  // the beauty, shadow and AO scene walks every frame. Keep live light/fire
  // and moving-door groups intact.
  const wrappers=[];root.traverse(o=>{if(o!==root&&o.isGroup)wrappers.push(o);});
  for(const o of wrappers.reverse())if(!o.children.length&&!o.userData.dynamicScene)o.removeFromParent();
  const retained=new Set();root.traverse(o=>{for(const m of (Array.isArray(o.material)?o.material:[o.material]))if(m)retained.add(m);});
  for(const m of mats)if(!retained.has(m)&&!m.userData?.sharedAsset)m.dispose();
  for(const g of oldGeometry)if(!g.userData?.sharedAsset)g.dispose();
  return {batches:buckets.size,instances:instances.length};
}
