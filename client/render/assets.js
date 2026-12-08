// client/render/assets.js — shared asset caches: texture + GLB loading with
// procedural fallbacks. NEVER throws, NEVER fails the frame: missing art resolves
// to a flat school/neutral color (ART-MANIFEST fallback rule, guide §3.3).
// School hues (manifest §2): ballista #9AA1AB, viscus #2FA3C7, miasma #8FD6B4,
// plasma #FF7A29, pneuma #B48CFF, vita #7FD75A. Neutral fallback #8a8578.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {FOES} from '../../sim/foes.js';
import {foeSizeScale} from '../../sim/foe-size.js';

export const SCHOOL_HUE = {
  ballista: 0x9aa1ab, viscus: 0x2fa3c7, miasma: 0x8fd6b4,
  plasma: 0xff7a29, pneuma: 0xb48cff, vita: 0x7fd75a,
};
export const NEUTRAL = 0x8a8578;

const texCache = new Map();
const texLoader = new THREE.TextureLoader();
const imageCache = new Map();
const glbCache = new Map();
const glbLoader = new GLTFLoader();

const PBR_SETS = { pbr_masonry: "Bricks089_1K-PNG", pbr_paving: "PavingStones138_1K-PNG" };
const WOOD_CHANNELS = { color: "diff", normal: "nor_gl", roughness: "rough", ao: "ao" };
const PBR_CHANNELS = { color:"Color", normal:"NormalGL", roughness:"Roughness", ao:"AmbientOcclusion" };

// texName like "tex_wall_masonry" (no extension) → art/tex/<name>.png, tiled.
// Returns a THREE.Texture synchronously (flat fallback first, real art upgrades
// in place). The fallback canvas is fixed at 256×256 (legacy) or 1024×1024 (PBR), and the loaded
// image is drawn INTO that same canvas: the texture object never changes size.
// (Replacing .image with a bigger image tripped ANGLE robust validation —
// "glTexSubImage2D: Offset overflows texture dimensions" — and the upload was
// silently dropped, leaving flat fallback colors on every surface. Same-size
// pixel updates always take the safe upload path.)
let maxAniso = 1;
export function setMaxAnisotropy(n) {
  maxAniso = Math.max(1, n | 0);
  for (const t of texCache.values()) { t.anisotropy = maxAniso; t.needsUpdate = true; }
}

// One canvas + one GPU source per texture NAME; each (name, repeat) pair is a
// clone sharing that source, so rooms of different sizes no longer each upload
// their own 256² copy (review 2026-10-05 P4).
const texBase = new Map(); // texName -> { proto, clones:Set }
export function getTexture(texName, repeatX = 1, repeatY = 1, channel = "color") {
  const key = texName + `|${repeatX}x${repeatY}|${channel}`;
  if (texCache.has(key)) return texCache.get(key);
  const baseKey = `${texName}|${channel}`;
  let base = texBase.get(baseKey);
  if (!base) {
    const supplied = PBR_SETS[texName] || (texName === "pbr_wood" ? "wood" : null);
    const size = supplied || ["tex_fur_detail","tex_canid_coat"].includes(texName) ? 1024 : 256;
    const hex = channel === "normal" ? 0x8080ff : channel === "ao" ? 0xffffff : channel === "roughness" ? 0xe6e6e6 : hexForTexName(texName);
    const cv = document.createElement("canvas");
    cv.width = cv.height = size;
    const g2 = cv.getContext("2d");
    g2.fillStyle = "#" + hex.toString(16).padStart(6, "0");
    g2.fillRect(0, 0, size, size);
    const proto = new THREE.CanvasTexture(cv); // never rendered itself; clones share its source
    proto.colorSpace = channel === "color" ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    proto.wrapS = proto.wrapT = THREE.RepeatWrapping;
    base = { proto, clones: new Set() };
    texBase.set(baseKey, base);
    const imageKey = supplied ? baseKey : texName;
    const url = supplied === "wood" ? `art/pbr/dark_wooden_planks_${WOOD_CHANNELS[channel]}_1k.png`
      : supplied ? `art/pbr/${supplied}_${PBR_CHANNELS[channel]}.png` : `art/tex/${texName}.png`;
    if (!imageCache.has(imageKey)) imageCache.set(imageKey, new Promise(resolve => {
      texLoader.load(url, real => { const img = real.image; real.dispose(); resolve(img); }, undefined, () => resolve(null));
    }));
    imageCache.get(imageKey).then(img => {
      if (!img) return;
      g2.drawImage(img, 0, 0, size, size); // upload dimensions never change
      if (!supplied && channel !== "color") {
        const pixels = g2.getImageData(0, 0, size, size);
        pixels.data.set(surfacePixels(pixels.data, size, size, channel));
        g2.putImageData(pixels, 0, 0);
      }
      base.loaded = true;
      for (const t of base.clones) t.needsUpdate = true;
    });
  }
  const tex = base.proto.clone();
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso; // raised to GPU max at boot (grazing angles stay crisp)
  tex.userData.sharedAsset = true;
  tex.userData.texName = texName;
  tex.userData.baseKey = baseKey;
  if (base.loaded) tex.needsUpdate = true;
  base.clones.add(tex);
  texCache.set(key, tex);
  return tex;
}

// Derived material data stays local and shares the same tiling as its color art.
// Wrap the gradient at the edges so normal maps preserve seamless textures.
export function surfacePixels(rgba, w, h, channel) {
  const height = new Float32Array(w * h);
  for (let i = 0; i < height.length; i++) {
    height[i] = (rgba[i * 4] * .2126 + rgba[i * 4 + 1] * .7152 + rgba[i * 4 + 2] * .0722) / 255;
  }
  const output = new Uint8ClampedArray(rgba.length);
  const sample = (x, y) => height[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (channel === "normal") {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * 2.5;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * 2.5;
      const length = Math.hypot(dx, dy, 1);
      output[i] = (1 - dx / length) * 127.5;
      output[i + 1] = (1 + dy / length) * 127.5;
      output[i + 2] = (1 + 1 / length) * 127.5;
    } else {
      // Dark mortar remains matte; lighter worn faces catch a little light.
      output[i] = output[i + 1] = output[i + 2] = 248 - height[y * w + x] * 48;
    }
    output[i + 3] = 255;
  }
  return output;
}

function hexForTexName(name) {
  if (!name) return NEUTRAL;
  const lower = name.toLowerCase();
  for (const [school, hex] of Object.entries(SCHOOL_HUE)) {
    if (lower.includes(school)) return mixHex(NEUTRAL, hex, 0.2);
  }
  if (lower.includes("tech") || lower.includes("elec")) return 0x3a4a52;
  if (lower.includes("moss") || lower.includes("vita")) return 0x5a7a4a;
  return NEUTRAL;
}

function mixHex(a, b, t) {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  const r = Math.round(ar + (br - ar) * t), g = Math.round(ag + (bg - ag) * t), bl = Math.round(ab + (bb - ab) * t);
  return (r << 16) | (g << 8) | bl;
}

// meshName like "mesh_foe_rat" (no extension) → art/mesh/<name>.glb.
// Async: resolves {group, clips} or null when missing (caller uses fallback).
export function getMesh(meshName) {
  if (glbCache.has(meshName)) return glbCache.get(meshName);
  const p = new Promise((resolve) => {
    glbLoader.load(
      `art/mesh/${meshName}.glb?v=mammals-20261014-75`,
      (glb) => {
        glb.scene.traverse(o => {
          if (o.geometry) o.geometry.userData.sharedAsset = true;
          for (const m of (Array.isArray(o.material) ? o.material : [o.material])) if (m) m.userData.sharedAsset = true;
          for (const m of (Array.isArray(o.material) ? o.material : [o.material])) if (m) for (const v of Object.values(m)) if (v?.isTexture) v.userData.sharedAsset = true;
        });
        const clips = {};
        for (const c of glb.animations ?? []) clips[c.name] = c;
        resolve({ group: glb.scene, clips });
      },
      undefined,
      () => resolve(null) // missing mesh → caller builds the procedural fallback
    );
  });
  glbCache.set(meshName, p);
  return p;
}

// iconName like "ui_wpn_sword1h_iron" → art/ui/<name>.png (HTMLImage, for HUD <img>).
const iconCache = new Map();
export function getIconUrl(iconName) {
  if (!iconName) return null;
  if (iconCache.has(iconName)) return iconCache.get(iconName);
  const url = `art/ui/${iconName}.png`;
  // probe once; on error remember null so the HUD draws the text fallback
  const probe = new Image();
  const rec = { url, ok: true };
  probe.onerror = () => { rec.ok = false; };
  probe.src = url;
  iconCache.set(iconName, rec);
  return rec;
}

// Foe fallback colors by category (guide §4.6).
export const FOE_CAT_COLOR = {
  rodent: 0x7a6a55, canine: 0x8a7a60, feline: 0x8f835f, insect: 0x6f6f4f,
  bat: 0x5f5f6f, bird: 0x5f5f6f, reptile: 0x6f7f5f,
  hoofed: 0x7f7f7a, ape: 0x6f5f4f, humanoid: 0x5a5466, robot: 0x6a7078,
};

const BIG = { // owner 2026-10-05: "shrink the really big ones, horses for example"
  horse: 0.55, tiger: 0.8, jaguar: 0.8, crocodile: 0.7,
  ape: 0.9, giantbeetle: 0.85, wolf: 0.9,
};

// kind like "rat_giant" → {base: "rat", scale, tint} per manifest §5 variant map.
// Naming convention from sim/foes.js: base, base_giant, base_baby, base_queen, etc.
export function foeVariant(kind) {
  if (kind.startsWith("crew_")) { // Tower crew: one mesh, size by rank (sim/foes.js scale column)
    const CREW = { brute: 1.15, warden: 1.05, reaver: 1.1, hierophant: 1.05, marshal: 1.1, juggernaut: 1.3, archon: 1.1, overseer: 1.15 };
    return { base: "crew", scale: CREW[kind.slice(5)] ?? 1, tint: 0xffffff };
  }
  if (kind.startsWith("bot_")) { // Tower robots: meters already, shrink the big ones to fit corridors
    const BOT = { hexapod: 0.8, insect: 0.7, mainmodel: 0.85, zruz: 0.8, mechf432: 0.8, spider: 0.7 };
    return { base: kind, scale: BOT[kind.slice(4)] ?? 1, tint: 0xffffff };
  }
  const parts = kind.split("_");
  const base = parts[0] === "beetle" ? "giantbeetle" : parts[0];
  const suffix = parts.slice(1).join("_");
  let scale = 1, tint = 0xffffff;
  if (suffix.includes("giant")) scale = kind.startsWith("spider") ? 2.2 : 1.8;
  if (suffix.includes("queen")) { scale = 1.6; tint = 0xd4af37; }
  if (suffix.includes("baby") || suffix.includes("kitten")) scale = 0.6;
  if (suffix.includes("little") || suffix.includes("pony")) scale = 0.7;
  if (suffix.includes("large") || suffix.includes("warhorse")) scale = suffix.includes("warhorse") ? 1.2 : 1.5;
  if (suffix.includes("panther")) tint = 0x1a1a22;
  if (suffix.includes("vampire")) tint = 0x3a3a4a;
  if (suffix.includes("fire")) tint = 0xff6a29;
  if (suffix.includes("winter") || suffix.includes("lynx")) tint = 0xdce8f0;
  if (suffix.includes("dingo")) tint = 0xd8c090;
  if (suffix.includes("rabid") || suffix.includes("mangy")) tint = 0x8a7a5a;
  if (suffix.includes("soldier")) tint = 0x4a3a2a;
  if (suffix.includes("moccasin") || suffix.includes("viper")) tint = 0x4a5a3a;
  if (suffix.includes("python")) scale = 1.8;
  if (suffix.includes("cobra")) tint = 0x5a4a3a;
  if (suffix.includes("chameleon")) tint = 0x6ab86a;
  return { base: FOES[kind]?.mesh??base, scale: (FOES[kind]?foeSizeScale(kind):scale) * (BIG[base] ?? 1), tint };
}

export default { getTexture, getMesh, getIconUrl, SCHOOL_HUE, NEUTRAL, FOE_CAT_COLOR, foeVariant };

export function pruneTextureCache(scene) {
  const used = new Set();
  scene.traverse(o => { for (const m of (Array.isArray(o.material) ? o.material : [o.material])) if (m) for (const v of Object.values(m)) if (v?.isTexture) used.add(v); });
  for (const [key, t] of texCache) if (!used.has(t)) { t.dispose(); texCache.delete(key); texBase.get(t.userData.baseKey)?.clones.delete(t); }
}
