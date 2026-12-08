import {addSurfaceRelief} from './surface-relief.js';
import {finishScales} from './scale-surface.js';
import {addFelinePigment} from './feline-coat.js';
import * as THREE from "three";
import { getTexture } from "./assets.js";

const GEAR_COLOR = {wood:0x927554,stone:0x96948e,copper:0xcb895c,bronze:0xb49a68,
  iron:0xa0a6ad,silver:0xd7dbe1,steel:0xc1cbd1,mithril:0xc4e8ef,paper:0xd8cba0};
const NONMETAL = new Set(["wood","stone","paper"]);

// Call only on material-owned GLB clones. Cached source models stay pristine.
export function finishHandheld(root, slot) {
  root.traverse(o => {
    for(const m of (Array.isArray(o.material)?o.material:[o.material])) {
      if(!m?.isMeshStandardMaterial)continue;
      m.envMapIntensity=.45;
      if(m.name.startsWith("fp_wood")) {
        m.map=getTexture("pbr_wood");m.normalMap=getTexture("pbr_wood",1,1,"normal");
        m.roughnessMap=getTexture("pbr_wood",1,1,"roughness");m.normalScale.set(.25,.25);
        m.color.setHex(0xb8a48c);m.roughness=.92;m.metalness=0;
      } else if(m.name.startsWith("fp_metal")) {
        const nonmetal=NONMETAL.has(slot.material);
        // Shield fittings stay iron; a wooden blade stays wood-colored.
        const material=slot.kind==="shield"&&nonmetal?"iron":slot.material;
        const plain=NONMETAL.has(material);
        m.color.setHex(GEAR_COLOR[material] ?? 0xa0a6ad);
        m.metalness=plain ? .03 : .62;m.roughness=plain ? .82 : .4;
        if(!plain){
          m.envMapIntensity=.65;
          m.map=getTexture("tex_fp_metal");
          // The source atlas is painted as dark iron. Preserve its wear while
          // letting silver/steel/mithril retain their actual material color.
          const base=m.color.clone();
          m.onBeforeCompile=shader=>{
            shader.uniforms.gearBase={value:base};
            shader.fragmentShader='uniform vec3 gearBase;\n'+shader.fragmentShader;
            shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',
              '#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, gearBase, 0.42);');
            shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',
              '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= 0.6;\nreflectedLight.directSpecular *= 0.6;');
          };
          m.customProgramCacheKey=()=>"worn-gear-color";
          m.normalMap=getTexture("tex_fp_metal",1,1,"normal");m.normalScale.set(.12,.12);
          m.roughnessMap=getTexture("tex_fp_metal",1,1,"roughness");
        }
        if(material==="wood"){
          m.map=getTexture("pbr_wood");m.normalMap=getTexture("pbr_wood",1,1,"normal");
          m.normalScale.set(.2,.2);m.roughnessMap=getTexture("pbr_wood",1,1,"roughness");
        }
      }
    }
  });
}

export function finishProp(root, kind) {
  const wood=["crate","barrel","table","chair","lectern","bookshelf"].includes(kind);
  root.traverse(o => {
    for(const m of (Array.isArray(o.material)?o.material:[o.material])){
      if(!m?.isMeshStandardMaterial)continue;
      m.envMapIntensity=.3;
      if(m.name.startsWith("workshop_wood")){
        m.map=getTexture("pbr_wood");m.normalMap=getTexture("pbr_wood",1,1,"normal");
        m.roughnessMap=getTexture("pbr_wood",1,1,"roughness");m.normalScale.set(.35,.35);
        m.color.setHex(0xffffff);m.roughness=.92;m.metalness=0;
      }else if(wood && !m.name.startsWith("workshop_")){
        m.normalMap=getTexture("pbr_wood",1,1,"normal");m.normalScale.set(.25,.25);
        m.roughnessMap=getTexture("pbr_wood",1,1,"roughness");m.roughness=.9;
      }
      if(m.name.startsWith("workshop_stone")){
        m.map=getTexture("pbr_masonry");m.normalMap=getTexture("pbr_masonry",1,1,"normal");
        m.normalScale.set(.3,.3);m.color.setHex(0xffffff);m.roughness=.96;
      }
      if(m.name.startsWith('workshop_iron')){
        m.roughness=.8;m.envMapIntensity=.18;
        m.onBeforeCompile=shader=>{
          shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',
            '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= 0.22;\nreflectedLight.directSpecular *= 0.06;');
        };m.customProgramCacheKey=()=>"oxidized-workshop-iron";
      }
      if(kind==="brazier" && m.name.startsWith("prop_mat")){m.metalness=.55;m.roughness=.6;}
      if(kind==="brazier" && m.name.startsWith("coal_mat")){m.emissive.setHex(0xff581c);m.emissiveIntensity=1.4;}
    }
  });
}

export function finishCreature(root){
  root.traverse(o=>{
    for(const m of (Array.isArray(o.material)?o.material:[o.material])){
      if(!m?.isMeshStandardMaterial)continue;
      if(m.name.startsWith('character_')){
        const skin=m.name.startsWith('character_skin'),metal=m.name.startsWith('character_metal'),cloth=m.name.startsWith('character_cloth'),leather=m.name.startsWith('character_leather');
        m.color.setHex(0xffffff);
        m.roughness=metal?.48:skin?.76:m.name.startsWith('character_eye')?.28:.95;if(cloth)m.side=THREE.DoubleSide;m.envMapIntensity=metal?.4:.2;
        if(metal){m.normalMap=getTexture('tex_fp_metal',2,2,'normal');m.normalScale.set(.13,.13);m.roughnessMap=getTexture('tex_fp_metal',2,2,'roughness');}
        if(skin){m.normalMap=getTexture('tex_workshop_skin',7,7,'normal');m.normalScale.set(.11,.11);}
        m.onBeforeCompile=shader=>{
          if(cloth||leather){
            shader.vertexShader='varying vec3 clothPosition;\n'+shader.vertexShader;shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nclothPosition=position;');
            shader.fragmentShader='varying vec3 clothPosition;\n'+shader.fragmentShader;shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
float weaveAA=1.-smoothstep(1.,3.,max(fwidth(clothPosition.x)*920.,fwidth(clothPosition.z)*880.));
float weave=sin(clothPosition.x*920.)*sin(clothPosition.z*880.)*weaveAA;
float worn=sin(clothPosition.z*37.+sin(clothPosition.x*29.))*sin(clothPosition.y*41.+clothPosition.x*19.);
diffuseColor.rgb*=.92+weave*.045+worn*${leather?'.10':'.055'};`);
            addSurfaceRelief(shader,leather?'weave*.00025+worn*.0005':'weave*.00018');
            shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp('+ (leather?'.79+worn*.10':'.95+weave*.035')+',.65,1.);');
          }
          shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>','#include <lights_fragment_end>\nreflectedLight.directDiffuse *= '+(skin?'.6':'.65')+';');
        };m.customProgramCacheKey=()=>cloth?'crew-woven-relief':leather?'crew-worn-leather':skin?'crew-skin':'crew-fittings';
      }else if(m.name.startsWith('canid_')){
        const species=m.name.split('_')[1],desat=species==='fox'?0:species==='wolf'?1:.87;
        const tint=species==='wolf'?new THREE.Vector3(1.08,1.10,1.12):species==='dog'?new THREE.Vector3(1.2,.94,.65):species==='jackal'?new THREE.Vector3(1.18,1.08,.83):new THREE.Vector3(1,1,1);
        m.color.setHex(0xffffff);m.roughness=.95;m.envMapIntensity=.16;
        m.coatDetailMap=getTexture('tex_fur_detail');m.coatAtlasMap=getTexture('tex_canid_coat');
        m.coatAtlasMap.flipY=false;
        m.onBeforeCompile=shader=>{
          shader.uniforms.coatDetail={value:m.coatDetailMap};shader.uniforms.coatAtlas={value:m.coatAtlasMap};shader.uniforms.coatDesat={value:desat};shader.uniforms.coatTint={value:tint};
          shader.vertexShader='varying vec3 coatPosition;varying vec3 coatNormal;\n'+shader.vertexShader;
          shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncoatPosition=position;coatNormal=normal;');
          shader.fragmentShader='uniform sampler2D coatDetail;uniform sampler2D coatAtlas;uniform float coatDesat;uniform vec3 coatTint;varying vec3 coatPosition;varying vec3 coatNormal;\n'+shader.fragmentShader;
          shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`vec4 cp=texture2D(map,vMapUv);float cl=dot(cp.rgb,vec3(.2126,.7152,.0722));vec3 ca=texture2D(coatAtlas,vMapUv).rgb;float painted=clamp(dot(ca,vec3(.2126,.7152,.0722))/max(.04,cl),.5,1.75);vec3 pigment=mix(cp.rgb,vec3(cl),coatDesat)*coatTint*painted;vec3 cw=pow(abs(normalize(coatNormal)),vec3(4.));cw/=max(.001,cw.x+cw.y+cw.z);vec3 cf=coatPosition*1.5;vec3 grain=texture2D(coatDetail,cf.yz).rgb*cw.x+texture2D(coatDetail,cf.xz).rgb*cw.y+texture2D(coatDetail,cf.xy).rgb*cw.z;diffuseColor.rgb*=pigment*clamp(sqrt(max(dot(grain,vec3(.2126,.7152,.0722)),0.)/.12),.65,1.5);`);
          addSurfaceRelief(shader,'(sqrt(max(dot(ca,vec3(.333)),0.))*.0006+sqrt(max(dot(grain,vec3(.333)),0.))*.0015)');
          if(m.userData.canidFaceRevision){
            shader.fragmentShader=shader.fragmentShader.replace('vec3 pigment=mix(cp.rgb,vec3(cl),coatDesat)*coatTint*painted;',
              'vec3 pigment=mix(cp.rgb,vec3(cl),coatDesat)*coatTint*painted*mix(1.,.78,smoothstep(.35,.8,cl));');
          }
          shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>','#include <lights_fragment_end>\nreflectedLight.directDiffuse *= .7;');
        };m.customProgramCacheKey=()=>"artist-canid-metric-coat-"+species+(m.userData.canidFaceRevision?'-face-v1':'');
      }else if(m.name.startsWith('creature_fur')){
        m.map=getTexture('tex_fur_detail');m.normalMap=null;
        m.roughness=.92;m.envMapIntensity=.15;
        m.onBeforeCompile=shader=>{
          addFelinePigment(shader,m);
          shader.vertexShader='varying vec3 furPosition;varying vec3 furNormal;\n'+shader.vertexShader;
          shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nfurPosition=position;furNormal=normal;');
          shader.fragmentShader='varying vec3 furPosition;varying vec3 furNormal;\n'+shader.fragmentShader;
          shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`vec3 fw=pow(abs(normalize(furNormal)),vec3(4.));fw/=max(.001,fw.x+fw.y+fw.z);vec3 fp=furPosition*${(m.userData.rodentCoat||m.userData.batCoat||m.userData.horseCoat)?'6.0':'1.5'};vec3 ft=texture2D(map,fp.yz).rgb*fw.x+texture2D(map,fp.xz).rgb*fw.y+texture2D(map,fp.xy).rgb*fw.z;float furLuma=dot(ft,vec3(.2126,.7152,.0722));float furCoat=clamp(sqrt(max(furLuma,0.)/.12),.55,1.65);diffuseColor.rgb *= furCoat;`);
          addSurfaceRelief(shader,'sqrt(max(furLuma,0.))*'+((m.userData.rodentCoat||m.userData.batCoat||m.userData.horseCoat)?'.00045':'.002'));
          shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=clamp(.98-furCoat*.075,.83,.96);');
          shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',
            '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= 0.65;');
        };m.customProgramCacheKey=()=>"anatomical-metric-fur-relief"+(m.userData.felineDims?'-feline-v3-'+m.name:m.userData.rodentCoat?'-rodent-v1':m.userData.batCoat?'-bat-v1':m.userData.horseCoat?'-horse-v1':'');
      }else if(m.name.startsWith('creature_anatomical_scale') || m.name.startsWith('creature_scale')){
        finishScales(m,m.name.startsWith('creature_scale_gecko')?450:m.userData.serpentSkin?170:85,m.name.startsWith('creature_scale_gecko')?.00015:m.userData.serpentSkin?.00045:.0012);
      }else if(m.name.startsWith('creature_anatomical_amphibian')){
        m.envMapIntensity=.32;m.roughness=.43;
        m.onBeforeCompile=shader=>{
          shader.vertexShader='varying vec3 moistSkinPosition;\n'+shader.vertexShader;
          shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nmoistSkinPosition=position;');
          shader.fragmentShader='varying vec3 moistSkinPosition;\n'+shader.fragmentShader;
          shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
float moistAA=1.-smoothstep(.4,1.,max(length(dFdx(moistSkinPosition)),length(dFdy(moistSkinPosition)))*630.);
float moistGrain=sin(moistSkinPosition.x*630.)*sin(moistSkinPosition.y*570.+moistSkinPosition.z*410.)*moistAA;
diffuseColor.rgb*=.95+moistGrain*.025;`);
          addSurfaceRelief(shader,'moistGrain*.00008');
          shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>','#include <lights_fragment_end>\nreflectedLight.directDiffuse *= .65;');
        };m.customProgramCacheKey=()=> 'moist-amphibian-skin';
      }else if(m.userData.packedCreatureSkin||m.userData.packedCreatureDetail||m.userData.spiderSkin||m.userData.spiderDetail||m.userData.scorpionSkin||m.userData.scorpionDetail||m.userData.antSkin||m.userData.antDetail||m.userData.beetleSkin||m.userData.beetleDetail||m.userData.centipedeSkin||m.userData.centipedeDetail){
        m.envMapIntensity=.30;
        m.onBeforeCompile=shader=>{
          shader.vertexShader='varying vec3 spiderSkinPosition;varying float spiderRoughness;\n'+shader.vertexShader;
          shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nspiderSkinPosition=position;spiderRoughness=uv.x;');
          shader.fragmentShader='varying vec3 spiderSkinPosition;varying float spiderRoughness;\n'+shader.fragmentShader;
          shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=clamp(spiderRoughness,.18,.98);');
          shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>','#include <lights_fragment_end>\nreflectedLight.directDiffuse *= .62;');
          if(m.userData.packedCreatureSkin||m.userData.spiderSkin||m.userData.scorpionSkin||m.userData.antSkin||m.userData.beetleSkin||m.userData.centipedeSkin){
            shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
float spiderGrainAA=1.-smoothstep(.35,1.,max(length(dFdx(spiderSkinPosition)),length(dFdy(spiderSkinPosition)))*240.);
float spiderGrain=sin(spiderSkinPosition.x*240.+spiderSkinPosition.z*110.)*sin(spiderSkinPosition.y*205.)*spiderGrainAA;
diffuseColor.rgb*=1.+spiderGrain*.035;`);
            addSurfaceRelief(shader,'spiderGrain*.00008');
          }
        };m.customProgramCacheKey=()=>(m.userData.packedCreatureSkin||m.userData.spiderSkin||m.userData.scorpionSkin||m.userData.antSkin||m.userData.beetleSkin||m.userData.centipedeSkin)?'arthropod-cuticle-grain-v1':'arthropod-packed-features-v1';
      }else if(m.name.startsWith('creature_anatomical_mammal_detail')){
        // Authored detail UV.x holds roughness, keeping wet eyes/nose and matte
        // ear cups/whiskers in the same material batch without another texture.
        m.envMapIntensity=.32;
        m.onBeforeCompile=shader=>{
          shader.vertexShader='varying float mammalRoughness;\n'+shader.vertexShader;
          shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nmammalRoughness=uv.x;');
          shader.fragmentShader='varying float mammalRoughness;\n'+shader.fragmentShader;
          shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=clamp(mammalRoughness,.22,.98);');
          shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>','#include <lights_fragment_end>\nreflectedLight.directDiffuse *= .65;');
          if(m.userData.canidFaceDetail)shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>','#include <lights_fragment_end>\nreflectedLight.directSpecular *= .55;');
          if(m.userData.rodentSkin){
            // Tail arc position is packed into UV.y; other skin stays at 1 after export.
            shader.vertexShader='varying float rodentTail;\n'+shader.vertexShader;
            shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nrodentTail=-uv.y-1.;');
            shader.fragmentShader='varying float rodentTail;\n'+shader.fragmentShader;
            shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
float rodentRingAA=1.-smoothstep(.35,1.,fwidth(rodentTail)*88.);
float rodentRing=sin(rodentTail*552.92)*rodentRingAA*step(-.01,rodentTail);
diffuseColor.rgb*=1.-rodentRing*.075;`);
            addSurfaceRelief(shader,'rodentRing*.00005');
            shader.fragmentShader=shader.fragmentShader.replace('roughnessFactor=clamp(mammalRoughness,.22,.98);','roughnessFactor=clamp(mammalRoughness+rodentRing*.035,.22,.98);');
          }
          if(m.userData.batMembrane){
            shader.vertexShader='varying vec3 batSkinPosition;varying float batWingSkin;\n'+shader.vertexShader;
            shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nbatSkinPosition=position;batWingSkin=step(2.,uv.y);');
            shader.fragmentShader='varying vec3 batSkinPosition;varying float batWingSkin;\n'+shader.fragmentShader;
            shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
float batSkinAA=1.-smoothstep(.35,1.,max(length(dFdx(batSkinPosition)),length(dFdy(batSkinPosition)))*220.);
float batSkinFold=sin(batSkinPosition.x*220.+sin(batSkinPosition.z*125.)*.6)*sin(batSkinPosition.z*180.+batSkinPosition.y*140.)*batSkinAA*batWingSkin;
diffuseColor.rgb*=1.+batSkinFold*.045;`);
            addSurfaceRelief(shader,'batSkinFold*.00012');
            shader.fragmentShader=shader.fragmentShader.replace('roughnessFactor=clamp(mammalRoughness,.22,.98);','roughnessFactor=clamp(mammalRoughness+batSkinFold*.035,.22,.98);');
          }
        };m.customProgramCacheKey=()=> 'mammal-detail-roughness-v1'+(m.userData.rodentSkin?'-rodent-rings':m.userData.canidFaceDetail?'-canid-glare':m.userData.batMembrane?'-bat-skin':'');
      }else if(m.name.startsWith('creature_anatomical_')){
        m.envMapIntensity=.24;
        if(m.name.includes('_eye'))m.roughness=.23;
        m.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>','#include <lights_fragment_end>\nreflectedLight.directDiffuse *= .65;');};
        m.customProgramCacheKey=()=>"anatomical-surface";
      }else if(m.name.startsWith('creature_chitin')||m.name.startsWith('creature_scale')||m.name.startsWith('creature_membrane')){
        if(m.name.startsWith('creature_membrane'))m.side=THREE.DoubleSide;
        m.envMapIntensity=.35;m.roughness=m.name.startsWith('creature_chitin')?.38:.78;
        m.onBeforeCompile=shader=>{shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>','#include <lights_fragment_end>\nreflectedLight.directDiffuse *= .55;');};m.customProgramCacheKey=()=>"organic-carapace";
      }else if(m.name.startsWith('creature_detail')){
        m.roughness=.75;m.envMapIntensity=.1;
        m.onBeforeCompile=shader=>{
          shader.fragmentShader=shader.fragmentShader.replace('#include <lights_fragment_end>',
            '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= 0.25;\nreflectedLight.directSpecular *= 0.05;');
        };m.customProgramCacheKey=()=>"dark-creature-features";
      }
    }
  });
}
