import * as THREE from 'three';
import {surfaceMaterial} from './materials.js';
import {mergeParts,box} from './details.js';

// Beveled dressed stone, with metric UVs. Geometry remains cosmetic and shallow.
export function dressedStone(w,h,d,bevel=.014){
  const s=new THREE.Shape();s.moveTo(-w/2,-h/2);s.lineTo(w/2,-h/2);s.lineTo(w/2,h/2);s.lineTo(-w/2,h/2);s.closePath();
  const geo=new THREE.ExtrudeGeometry(s,{depth:d-2*bevel,steps:1,bevelEnabled:true,bevelSegments:1,bevelSize:bevel,bevelThickness:bevel});
  geo.translate(0,0,-d/2+bevel);geo.clearGroups();
  const pos=geo.attributes.position,normal=geo.attributes.normal,uv=geo.attributes.uv;
  for(let i=0;i<pos.count;i++){
    const axis=Math.abs(normal.getX(i))>.7?0:Math.abs(normal.getY(i))>.7?1:2;
    uv.setXY(i,(axis===0?pos.getZ(i):pos.getX(i))/2.2,(axis===1?pos.getZ(i):pos.getY(i))/1.1);
  }return geo;
}
export function buildStonePortal(d,texture){
  const mat=surfaceMaterial(texture||'tex_wall_masonry',1,1,{color:0xbab4a4,relief:.45});
  const parts=[];
  for(const x of [-.66,.66]){
    for(let i=0;i<6;i++){
      const block=new THREE.Mesh(dressedStone(.18,.39,.32),mat);block.position.set(x,.2+i*.4,0);parts.push(block);
    }
    for(const y of [.09,2.32]){
      const cap=new THREE.Mesh(dressedStone(.27,.15,.36),mat);cap.position.set(x,y,0);parts.push(cap);
    }
  }
  // Eleven individually dressed arch stones. The leaf retains its exact hinge
  // and 2.4 m height; the arch is entirely above it.
  for(let i=0;i<11;i++){
    const a=i*Math.PI/11+.014,b=(i+1)*Math.PI/11-.014;
    const shape=new THREE.Shape();shape.moveTo(Math.cos(a)*.51,Math.sin(a)*.51);
    shape.lineTo(Math.cos(b)*.51,Math.sin(b)*.51);shape.lineTo(Math.cos(b)*.70,Math.sin(b)*.57);shape.lineTo(Math.cos(a)*.70,Math.sin(a)*.57);shape.closePath();
    const geo=new THREE.ExtrudeGeometry(shape,{depth:.29,bevelEnabled:true,bevelSize:.005,bevelThickness:.005,bevelSegments:1,steps:1});geo.translate(0,2.4,-.145);geo.clearGroups();
    const stone=new THREE.Mesh(geo,mat);parts.push(stone);
  }
  const portal=mergeParts(parts,mat);portal.position.set(d.x+.5,0,d.z+.5);
  if(d.axis==='x')portal.rotation.y=Math.PI/2;
  return portal;
}
export function addStonePiers(group,plan,occupied){
  if(plan.wallTex==='tex_wall_tech')return;
  const sites=[];
  for(const [x,z] of plan.walls||[])for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
    const nx=x+dx,nz=z+dz;if(nx<0||nz<0||nx>=plan.w||nz>=plan.h||occupied.has(nx+','+nz))continue;
    if((dx?z:x)%3!==0)continue;
    // Keep door surrounds clear and avoid duplicate ornaments on narrow jambs.
    if((plan.doors||[]).some(d=>Math.hypot(d.x-nx,d.z-nz)<1.6))continue;
    sites.push([x+.5+dx*.53,z+.5+dz*.53,dx?Math.PI/2:0]);
  }
  const mat=surfaceMaterial('tex_wall_masonry',1,1,{color:0xb8b2a3,relief:.35});
  const t=new THREE.Object3D(),color=new THREE.Color();
  for(const [w,h,depth,ys] of [[.36,.47,.14,[.4,.88,1.36,1.84,2.32]],[.52,.18,.20,[.1,2.67]],[.58,.13,.23,[2.84]]]){
    if(!sites.length)continue;
    const mesh=new THREE.InstancedMesh(dressedStone(w,h,depth),mat,sites.length*ys.length);
    let i=0;for(const [x,z,a] of sites)for(const y of ys){t.position.set(x,y,z);t.rotation.set(0,a,0);t.updateMatrix();mesh.setMatrixAt(i,t.matrix);color.setScalar(.86+.1*Math.sin(x*31+z*17+y*3));mesh.setColorAt(i++,color);}
    mesh.instanceMatrix.needsUpdate=true;group.add(mesh);
  }
}
export function buildVault(r,material){
  const acrossX=r.w<=r.h,span=acrossX?r.w:r.h,length=acrossX?r.h:r.w;
  const positions=[],uvs=[],segments=24;
  const p=t=>[t*span,2.35+Math.sin(t*Math.PI)*.65];
  for(let i=0;i<segments;i++){
    const a=p(i/segments),b=p((i+1)/segments);
    const q=[[a[0],a[1],0],[a[0],a[1],length],[b[0],b[1],length],[b[0],b[1],0]];
    for(const j of [0,1,2,0,2,3]){
      const [u,y,v]=q[j];positions.push(r.x+(acrossX?u:v),y,r.z+(acrossX?v:u));uvs.push(u/2.2,v/2.2);
    }
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));geometry.computeVertexNormals();
  material.side=THREE.DoubleSide;return new THREE.Mesh(geometry,material);
}
