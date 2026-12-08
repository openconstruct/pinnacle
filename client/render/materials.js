import {finishWeatheredStone} from './stone-weathering.js';
import * as THREE from "three";
import { getTexture } from "./assets.js";

// Local CC0 PBR sets upgrade neutral stone and timber; authored school/era art stays distinct.
// Texture sources and their GPU maps are shared across room materials.
export function surfaceMaterial(name, repeatX = 1, repeatY = 1, extra = {}) {
  const { relief = .45, ...properties } = extra;
  const replacement = name === "tex_wall_masonry" ? "pbr_masonry"
    : name === "tex_floor_plank" ? "pbr_wood"
    : ["tex_floor_roughstone", "tex_floor_cobble", "tex_stairs"].includes(name) ? "pbr_paving" : name;
  const pbr = replacement.startsWith("pbr_");
  const material = new THREE.MeshStandardMaterial({
    map: getTexture(replacement, repeatX, repeatY),
    normalMap: getTexture(replacement, repeatX, repeatY, "normal"),
    normalScale: new THREE.Vector2(relief, relief),
    roughnessMap: getTexture(replacement, repeatX, repeatY, "roughness"),
    aoMap: pbr ? getTexture(replacement, repeatX, repeatY, "ao") : null,
    aoMapIntensity: .85,
    roughness: .96,
    metalness: .025,
    ...properties,
  });
  if(replacement==='pbr_masonry'||replacement==='pbr_paving')finishWeatheredStone(material,replacement==='pbr_paving');
  return material;
}
