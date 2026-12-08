import * as THREE from "three";
import { surfaceMaterial } from "./materials.js";
import { SCHOOL_HUE } from "./assets.js";
import { box, mergeParts } from "./details.js";

// Compact, readable silhouettes replace identical floating gems. The item
// snapshot alone determines kind/color; pickup range and stats are unchanged.
export function buildLoot(item) {
  const root=new THREE.Group();
  const wood=surfaceMaterial("tex_floor_plank",1,1,{color:0xa38b6d,relief:.35});
  const metal=new THREE.MeshStandardMaterial({color:item.material==="wood"?0x796044:0xa7adb5,roughness:.45,metalness:item.material==="wood" ? .05 : .65});
  const school=SCHOOL_HUE[item.school] ?? 0xc5b997;
  const accent=new THREE.MeshStandardMaterial({color:school,roughness:.4,metalness:.3,emissive:school,emissiveIntensity:.12});
  const add=(geo,mat,x=0,y=0,z=0)=>{const mesh=new THREE.Mesh(geo,mat);mesh.position.set(x,y,z);root.add(mesh);return mesh;};
  switch(item.kind){
    case "scroll": {
      const paper=new THREE.MeshStandardMaterial({color:0xd7c39a,roughness:1});
      const roll=add(new THREE.CylinderGeometry(.055,.055,.32,10),paper);roll.rotation.z=Math.PI/2;
      const band=add(new THREE.CylinderGeometry(.06,.06,.035,10),accent);band.rotation.z=Math.PI/2;break;
    }
    case "spellbook": {
      const paper=new THREE.MeshStandardMaterial({color:0xcbb88f,roughness:1});
      root.add(box(.25,.055,.31,paper));
      const covers=mergeParts([box(.27,.018,.33,wood,0,.04,0),box(.27,.018,.33,wood,0,-.04,0),box(.025,.1,.33,wood,-.13,0,0)],wood);
      root.add(covers,box(.04,.025,.12,accent,.1,.05,0));root.rotation.z=.12;break;
    }
    case "jewelry": {const ring=add(new THREE.TorusGeometry(.09,.021,6,16),metal);ring.rotation.x=.35;add(new THREE.OctahedronGeometry(.045),accent,0,.1,0);break;}
    case "food": {
      if(item.size==="ration" || String(item.icon??'').includes('ration')) {
        const wrap=add(new THREE.DodecahedronGeometry(.14,0),new THREE.MeshStandardMaterial({color:0xa18f64,roughness:1}));wrap.scale.set(1.2,.65,.85);
        root.add(box(.04,.19,.25,wood));
      } else {
        const meat=add(new THREE.CapsuleGeometry(.085,.13,3,8),new THREE.MeshStandardMaterial({color:0x8d4536,roughness:.8}));meat.rotation.z=-.8;
        const bone=add(new THREE.CylinderGeometry(.025,.025,.27,6),new THREE.MeshStandardMaterial({color:0xd8c9a4,roughness:.85}),.06,-.045,0);bone.rotation.z=-.8;
      }break;
    }
    case "wand": {const stem=add(new THREE.CylinderGeometry(.025,.019,.35,6),wood);stem.rotation.z=-.45;add(new THREE.IcosahedronGeometry(.04),accent,.08,.18,0);break;}
    case "shield": {const shield=add(new THREE.CylinderGeometry(.15,.15,.03,12),wood);shield.rotation.x=Math.PI/2;add(new THREE.SphereGeometry(.05,8,6),metal,0,0,.025);break;}
    case "armor": {const plate=add(new THREE.SphereGeometry(.14,10,8),metal);plate.scale.set(1.15,1.25,.45);root.add(box(.32,.04,.08,metal,0,.12,0));break;}
    case "weapon": {
      root.add(box(.04,.14,.035,wood,0,-.18,0));
      if(String(item.type??'').includes('axe')){root.add(box(.035,.36,.035,wood,0,.02,0));root.add(box(.18,.12,.035,metal,.055,.15,0));}
      else if(item.type==="mace"){root.add(box(.025,.32,.025,wood,0,.03,0));add(new THREE.DodecahedronGeometry(.085),metal,0,.2,0);}
      else if(String(item.type??'').includes('bow')){const arc=add(new THREE.TorusGeometry(.16,.018,5,12,Math.PI),wood);arc.rotation.z=-Math.PI/2;root.add(box(.005,.32,.005,metal,.0,0,0));}
      else{root.add(box(.12,.025,.045,metal,0,-.1,0));root.add(box(.048,.27,.016,metal,0,.045,0));add(new THREE.ConeGeometry(.029,.08,4),metal,0,.22,0);}
      root.rotation.z=-.45;break;
    }
    default: add(new THREE.OctahedronGeometry(.15),accent);
  }
  // Materials prepared for another kind are discarded immediately.
  const used=new Set();root.traverse(o=>{if(o.material)used.add(o.material);});
  for(const mat of [wood,metal,accent])if(!used.has(mat))mat.dispose();
  root.traverse(o=>{if(o.isMesh){o.castShadow=true;o.receiveShadow=true;}});
  return root;
}
