import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Low-contrast damp and sediment decals, batched in one draw. Stable per cell,
// independent of the simulation's RNG, and omitted in the technology floors.
export function buildWeathering(plan,occupied){
  if(plan.wallTex==='tex_wall_tech')return null;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d'),pixels=ctx.createImageData(128,128);
  for(let y=0;y<128;y++)for(let x=0;x<128;x++){
    const u=x/127,v=y/127,edge=Math.pow(Math.max(0,Math.sin(u*Math.PI)),.7);
    const mottled=.6+.22*Math.sin(x*.19+y*.08)+.15*Math.sin(x*.71-y*.29);
    const alpha=edge*Math.pow(1-v,1.4)*mottled*.28;
    const i=(y*128+x)*4;pixels.data[i]=25;pixels.data[i+1]=29;pixels.data[i+2]=21;pixels.data[i+3]=Math.max(0,alpha*255);
  }ctx.putImageData(pixels,0,0);
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
  const mat=new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
  const planes=[];
  for(const [x,z] of plan.walls||[])for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const nx=x+dx,nz=z+dz;if(nx<0||nz<0||nx>=plan.w||nz>=plan.h||occupied.has(nx+','+nz))continue;
    const hash=(x*73856093^z*19349663^dx*11^dz*37)>>>0;if(hash%4)continue;
    const height=.35+(hash%31)/35;const geo=new THREE.PlaneGeometry(1,height);
    geo.rotateY(Math.atan2(dx,dz));geo.translate(x+.5+dx*.502,height/2,z+.5+dz*.502);planes.push(geo);
  }
  if(!planes.length){texture.dispose();mat.dispose();return null;}
  const geometry=mergeGeometries(planes,false);for(const geo of planes)geo.dispose();
  const mesh=new THREE.Mesh(geometry,mat);mesh.renderOrder=1;mesh.userData.noAO=true;return mesh;
}
