import {updateCharacterExpression} from './character-expression.js';
import {applyCharacterIdentity} from './character-identity.js';
import {mountCrewWeapon} from './crew-gear.js';
import {playClip, advanceClips} from './creature-animation.js';
import {foeVisible} from "./visibility.js";
import {buildProjectile,updateProjectile,energyMaterial} from "./magic.js";
import { buildChest } from "./chest.js";
import { buildLoot } from "./loot.js";
import {finishCreature,finishHandheld} from "./finishes.js";
import { disposeObject, removeObject, cloneMaterials } from "./dispose.js";
// client/render/entities.js — snapshot-driven entities (guide P4 + §4.6).
// Foes (GLB when present, else category-colored capsule+sphere fallback with variant
// scale/tint), other players + corpses, traders, graves, visible traps, ground items,
// projectiles, chests, Bulwark walls. Foes are keyed by their stable sim id.

import * as THREE from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { getMesh, FOE_CAT_COLOR, foeVariant, SCHOOL_HUE } from "./assets.js";

// red foe outline REMOVED (owner 2026-10-06: "get rid of the creature glow") —
// visibility now comes from the player's own lantern light (see main.js).
function groundModel(root) {
  root.traverse(o => { if (o.isMesh && !o.material?.transparent) { o.castShadow=true; o.receiveShadow=true; } });
  return root;
}

const FOE_VISUAL = 1.2;
const BOT_YAW = { bot_zruz: Math.PI / 2, bot_insect: -Math.PI / 2 }; // source models whose front is along ±X
const FLIERS = new Set(["bat", "raven", "bee"]);
const FLY_HEIGHT = 1.45; // m — about chest/head height, under the 3 m ceiling // owner 2026-10-05: creatures 20% larger — kept (separate ruling)

const CAT_OF = { // mesh base → category color key (manifest §5 mesh names)
  rat: "rodent", bat: "bat", newt: "reptile", gecko: "reptile", cat: "feline",
  jackal: "canine", fox: "canine", centipede: "insect", dog: "canine", wolf: "canine",
  snake: "reptile", iguana: "reptile", spider: "insect", raven: "bird", horse: "hoofed",
  monkey: "ape", scorpion: "insect", jaguar: "feline", tiger: "feline", cobra: "reptile",
  crocodile: "reptile", ant: "insect", bee: "insect", ape: "ape",
  giantbeetle: "insect",
  crew: "humanoid",
  bot_spherebot: "robot", bot_driod: "robot", bot_chopper: "robot", bot_walkrobot: "robot", bot_scorpion: "robot",
  bot_insect: "robot", bot_hexapod: "robot", bot_mainmodel: "robot", bot_zruz: "robot", bot_spider: "robot", bot_mechf432: "robot",
};

// character bodies (art/mesh/mesh_char_<race>_<robes|pants>.glb): crew + players
const charMesh = (race, garb) => `mesh_char_${["elf", "human", "dwarf"].includes(race) ? race : "human"}_${garb}`;
// gentle multiply toward a hue so the atlas still reads (crew: school color)
function tintBody(root, hue) {
  if (hue == null) return;
  const c = new THREE.Color(0xffffff).lerp(new THREE.Color(hue), 0.45);
  root.traverse((o) => { for (const m of (Array.isArray(o.material) ? o.material : [o.material])) if (m?.color && (!m.name.startsWith("character_") || m.name.startsWith("character_cloth"))) m.color.multiply(c); });
}
// robots: fully metallic PBR materials render black without an environment map — pull them toward matte
function unmetal(root) {
  root.traverse((o) => { for (const m of (Array.isArray(o.material) ? o.material : [o.material])) if (m?.isMeshStandardMaterial) m.metalness = Math.min(m.metalness ?? 0, 0.3); });
}
// skull-and-crossbones marker over a downed teammate: drawn on top of walls so the
// party can find the body (owner 2026-10-05).
let _bonesTex = null;
function bonesTexture() {
  if (_bonesTex) return _bonesTex;
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const x = c.getContext("2d");
  x.lineCap = "round";
  const stroke = (w, col) => { x.lineWidth = w; x.strokeStyle = col; x.fillStyle = col; };
  for (const [w, col] of [[16, "#000"], [9, "#f2ecd8"]]) { // dark outline pass, then bone pass
    stroke(w, col);
    x.beginPath(); x.moveTo(24, 92); x.lineTo(104, 112); x.moveTo(104, 92); x.lineTo(24, 112); x.stroke();
  }
  x.fillStyle = "#000"; x.beginPath(); x.arc(64, 52, 38, 0, 7); x.fill(); x.fillRect(46, 70, 36, 30);
  x.fillStyle = "#f2ecd8"; x.beginPath(); x.arc(64, 52, 33, 0, 7); x.fill(); x.fillRect(50, 70, 28, 24);
  x.fillStyle = "#000";
  x.beginPath(); x.arc(52, 52, 8, 0, 7); x.arc(76, 52, 8, 0, 7); x.fill();
  x.beginPath(); x.moveTo(64, 62); x.lineTo(59, 74); x.lineTo(69, 74); x.fill();
  x.fillRect(55, 84, 3, 10); x.fillRect(63, 84, 3, 10); x.fillRect(71, 84, 3, 10);
  _bonesTex = new THREE.CanvasTexture(c);
  return _bonesTex;
}
const RACE_HEIGHT = { elf: 1.78, human: 1.68, dwarf: 1.29 };
// Tower crew placeholder until the character mesh loads: a robed
// humanoid in its school's colors, red eyes, with a wand or a floating spell
// orb by kit. Front is −Z like the foe GLBs (the group is turned yaw + π).
function fallbackCrew(f) {
  const hue = SCHOOL_HUE[f.school] ?? 0x8a8578;
  const robe = new THREE.Color(hue).multiplyScalar(0.45);
  const g = new THREE.Group();
  const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.5, 3, 6), mat(0x1c1a20));
    leg.position.set(side * 0.11, 0.34, 0); g.add(leg);
  }
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.55, 4, 10), mat(robe));
  body.position.y = 0.95; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), mat(0x9a94a8));
  head.position.y = 1.43; g.add(head);
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff2a1a, emissiveIntensity: 2.5 });
  eyeMat.userData.keepEmissive = true;
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 5), eyeMat);
    eye.position.set(side * 0.05, 1.46, -0.125); g.add(eye);
  }
  const glow = new THREE.MeshStandardMaterial({ color: hue, emissive: hue, emissiveIntensity: 2 });
  glow.userData.keepEmissive = true;
  if (f.kit === "wand") {
    const wand = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.38, 6), mat(0x3a2a18));
    wand.rotation.x = -Math.PI / 2.4; wand.position.set(0.24, 1.0, -0.2); g.add(wand);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), glow);
    tip.position.set(0.24, 1.07, -0.38); g.add(tip);
  } else if (f.kit === "spell") {
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), glow);
    orb.position.set(0.26, 1.2, -0.22); orb.userData.spellOrb = true; g.add(orb);
  } else {
    const club = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.5), mat(0x55504a, { metalness: 0.4 }));
    club.position.set(0.25, 0.95, -0.25); g.add(club);
  }
  g.userData.fallback = true;
  g.userData.upright = true;
  return g;
}

function fallbackFoe(kind) {
  const { base, tint } = foeVariant(kind);
  const color = new THREE.Color(FOE_CAT_COLOR[CAT_OF[base]] ?? 0x777777);
  if (tint !== 0xffffff) color.lerp(new THREE.Color(tint), 0.55);
  const g = new THREE.Group();
  const s = 1; // The enclosing entity group applies the shared species/variant scale once.
  const bodyLen = (base === "snake" || base === "centipede") ? 1.6 * s : 0.9 * s;
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.28 * s, bodyLen * 0.6, 3, 8),
    new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
  body.rotation.z = Math.PI / 2;
  body.position.y = base === "snake" ? 0.25 * s : 0.55 * s;
  g.add(body);
  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.24 * s, 10, 8),
    new THREE.MeshStandardMaterial({ color: color.clone().multiplyScalar(1.1), roughness: 0.9 }));
  head.position.set(bodyLen * 0.55, body.position.y + 0.12 * s, 0);
  g.add(head);
  if (base === "bat" || base === "raven" || base === "bee") {
    const wingMat = new THREE.MeshStandardMaterial({ color: color.clone().multiplyScalar(0.7), roughness: 0.9, side: THREE.DoubleSide });
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.PlaneGeometry(0.7 * s, 0.35 * s), wingMat);
      wing.position.set(0, body.position.y + 0.2, side * 0.4 * s);
      wing.rotation.x = side * 0.5;
      wing.userData.wing = side;
      g.add(wing);
    }
  }
  if (base === "spider" || base === "scorpion" || base === "ant" || base === "centipede" || base === "giantbeetle") {
    const legMat = new THREE.MeshStandardMaterial({ color: color.clone().multiplyScalar(0.6), roughness: 1 });
    for (let i = 0; i < 4; i++) for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03 * s, 0.02 * s, 0.5 * s, 5), legMat);
      leg.position.set((i - 1.5) * 0.25 * s, 0.3 * s, side * 0.3 * s);
      leg.rotation.x = side * 0.7;
      g.add(leg);
    }
  }
  g.userData.fallback = true;
  return g;
}

export class EntityRenderer {
  constructor(scene) {
    this.scene = scene;
    this.foes = new Map();      // snapIndex -> {group, mixer, clips, kind, hp, flash, deadT}
    this.players = new Map();   // id -> group
    this.items = new Map();     // snapIndex -> group
    this.projs = new Map();     // id -> sprite
    this.traps = new Map();     // "x,z" -> group (position-keyed: a revealed trap shifts list indices)
    this.walls = new Map();     // "x,z" -> Bulwark wall mesh
    this.chests = new Map();    // "x,z" -> chest group (snapshots always carried them; never drawn)
    this.trader = null; this.grave = null;
    this.tmpColor = new THREE.Color();
    this.occluders=new Set();this.cameraPosition=null;
  }

  clear() {
    for (const m of [this.foes, this.players, this.items, this.projs, this.traps, this.walls, this.chests]) {
      for (const [, o] of m) { o.mixer?.stopAllAction(); if (o.glb) o.mixer?.uncacheRoot(o.glb); removeObject(this.scene, o.group ?? o); }
      m.clear();
    }
    if (this.trader) { removeObject(this.scene, this.trader); this.trader = null; }
    if (this.grave) { removeObject(this.scene, this.grave); this.grave = null; }
  }

  setOccluders(plan){this.occluders=new Set((plan?.walls??[]).map(p=>p.join(",")));}

  sync(snap, dt, t, cameraPosition=null) {
    this.cameraPosition=cameraPosition;
    if (!snap) return;
    this.syncFoes(snap.foes ?? [], dt, t);
    this.syncPlayers(snap.players ?? [], dt, t);
    this.syncItems(snap.items ?? [], t);
    this.syncProjectiles(snap.projectiles ?? [],dt,t);
    this.syncTraps(snap.traps ?? []);
    this.syncWalls(snap.walls ?? []);
    this.syncChests(snap.containers ?? []);
    this.syncTrader(snap.traders?.[0] ?? null, dt, t);
    this.syncGrave(snap.graves?.[0] ?? null);
  }

  syncFoes(foes, dt, t) {
    const seen = new Set();
    foes.forEach((f, index) => {
      const i = f.id ?? index;
      seen.add(i);
      let rec = this.foes.get(i);
      if (!rec || rec.kind !== f.kind) {
        if (rec) { rec.mixer?.stopAllAction(); if (rec.glb) rec.mixer?.uncacheRoot(rec.glb); removeObject(this.scene, rec.group); }
        const group = new THREE.Group();
        group.position.set(f.pos[0], f.pos[1] ?? 0, f.pos[2]);
        this.scene.add(group);
        rec = { group, kind: f.kind, hp: f.hp, mixer: null, clips: null, flash: 0, deadT: 0, glb: null, seed: Math.random() * 10 };
        this.foes.set(i, rec);
        const { base, scale } = foeVariant(f.kind);
        rec.scale = scale;
        // Tower crew use the character bodies (art 2026-10-05): true size (no 20%
        // foe boost), rank scale only, robes for casters / pants for fighters,
        // school-tinted; they face +Z like all mesh_char_* models.
        const crew = f.kind.startsWith("crew_");
        const bot = f.kind.startsWith("bot_");
        // robot packs keep their source orientation: the rest are assumed -Z like animals (unverified for spider/mainmodel/hexapod)
        rec.faceOffset = crew ? 0 : bot && f.kind in BOT_YAW ? BOT_YAW[f.kind] : Math.PI;
        group.scale.setScalar(crew || f.kind.startsWith("bot_") ? scale : scale * FOE_VISUAL);
        const meshName = crew ? charMesh(f.race, f.kit === "melee" ? "pants" : "robes") : "mesh_foe_" + base;
        getMesh(meshName).then((res) => {
          if (!res || this.foes.get(i) !== rec) return;
          rec.glb = groundModel(cloneMaterials(cloneSkinned(res.group))); // NOT group.clone(): all foe rigs are skinned — plain clone breaks bone bindings and renders nothing
          finishCreature(rec.glb);
          // Bounds must use the cloned rig's bind pose, not stale/identity bone
          // transforms cached while the asynchronous model was being attached.
          rec.glb.updateMatrixWorld(true);
          rec.glb.traverse(o=>{if(o.isSkinnedMesh){o.computeBoundingBox();o.computeBoundingSphere();}});
          const bounds=new THREE.Box3().setFromObject(rec.glb);
          rec.radius=(Math.max(Math.abs(bounds.min.x),Math.abs(bounds.max.x),Math.abs(bounds.min.z),Math.abs(bounds.max.z))+.2)*group.scale.x;
          if (crew) {
            tintBody(rec.glb,SCHOOL_HUE[f.school]);
            applyCharacterIdentity(rec.glb,`${f.kind}:${f.id}:${f.race??'human'}`,f.race);
            const hand=rec.glb.getObjectByName('armRHand');
            if(hand&&f.kit==='spell'){
              const orb=new THREE.Mesh(new THREE.SphereGeometry(.065,16,10),energyMaterial(f.school??'pneuma',true));
              orb.userData.noAO=true;orb.position.set(0,-.11,-.055);hand.add(orb);rec.castOrb=orb;
            }else if(hand){
              const name=f.kit==='melee'?'sword1h':'wand';
              getMesh('mesh_fp_'+name).then(asset=>{
                if(!asset||this.foes.get(i)!==rec)return;
                const held=groundModel(cloneMaterials(asset.group.clone(true)));
                finishHandheld(held,{kind:f.kit==='melee'?'weapon':'wand',material:f.kit==='melee'?'iron':'wood'});
                mountCrewWeapon(held,f.kit==='melee');hand.add(held);
              });
            }
          }
          if (f.kind.startsWith("bot_")) unmetal(rec.glb);
          // strip fallback children, keep group transform
          for (const c of [...group.children]) removeObject(group, c);
          rec.fallback = null;
          group.add(rec.glb);
          rec.mixer = new THREE.AnimationMixer(rec.glb);
          rec.clips = res.clips;
          rec.playing = null;
        });
        const fb = f.kind.startsWith("crew_") ? fallbackCrew(f) : fallbackFoe(f.kind);
        group.add(groundModel(fb));
        rec.fallback = fb;
      }
      // fliers (owner: "bats need to be in the air"): drawn at head height with a
      // bob; they sink to the floor when they die. Purely visual — hits stay 2D.
      const fly = FLIERS.has(foeVariant(f.kind).base) && f.hp > 0
        ? FLY_HEIGHT + Math.sin(t * 2.4 + rec.seed) * 0.12 : 0;
      rec.group.position.set(f.pos[0], (f.pos[1] ?? 0) + fly, f.pos[2]);
      rec.group.rotation.y = (f.yaw ?? 0) + (rec.faceOffset ?? Math.PI); // animal meshes are nose-at-−Z:
      // without the flip every foe presented its TAIL (owner: "all enemies facing backwards")
      if (f.hp < rec.hp) rec.flash = 1; // hit flash on HP decrease (§4.6)
      rec.hp = f.hp;
      if(rec.castOrb)rec.castOrb.material.uniforms.time.value=t;
      rec.flash = Math.max(0, rec.flash - dt * 4);
      const dead = f.hp <= 0;
      // animation state from snapshot anim field
      const want = dead ? "death" : (f.anim || "idle");
      playClip(rec, want);
      advanceClips(rec, dt);
      updateCharacterExpression(rec.glb,t,dead);
      if (!rec.mixer && rec.fallback) {
        // procedural locomotion: walk bob, attack lunge, wing flap
        const bob = want === "walk" ? Math.abs(Math.sin(t * 8 + rec.seed)) * 0.08 : 0;
        rec.fallback.position.y = bob;
        rec.fallback.rotation.y = want === "attack" ? Math.sin(Math.min(1, (t * 3) % 1) * Math.PI) * 0.4 : 0;
        for (const c of rec.fallback.children) {
          if (c.userData.spellOrb) c.position.y = 1.2 + Math.sin(t * 3 + rec.seed) * 0.05;
          if (c.userData.wing) c.rotation.x = c.userData.wing * (0.5 + Math.sin(t * (want === "walk" ? 14 : 4) + rec.seed) * 0.5);
        }
      }
      // hit flash: white overlay via emissive pulse on fallback, scale-pop on GLB
      if (rec.flash > 0 && rec.fallback) {
        rec.fallback.traverse((o) => {
          if (o.material && o.material.emissive && !o.material.userData.keepEmissive) o.material.emissive.setRGB(rec.flash, rec.flash, rec.flash);
        });
      }
      rec.group.visible=foeVisible(this.occluders,this.cameraPosition,f.pos,rec.radius??1.1*(rec.scale??1));
      if (dead) {
        rec.deadT += dt;
        const k = Math.max(0, 1 - rec.deadT); // fade over 1 s (§4.6)
        rec.group.traverse((o) => {
          for (const m of (Array.isArray(o.material) ? o.material : [o.material])) if (m) { m.transparent = true; m.opacity = k; }
        });
        if (rec.deadT > 1.2) rec.group.visible = false;
      }
    });
    for (const [i, rec] of [...this.foes]) {
      if (!seen.has(i)) { rec.mixer?.stopAllAction(); if (rec.glb) rec.mixer?.uncacheRoot(rec.glb); removeObject(this.scene, rec.group); this.foes.delete(i); }
    }
  }

  // Other players: their race's character body (pants), orb overhead in their
  // color, walk/idle from movement, death clip when down (art 2026-10-05).
  syncPlayers(players, dt, t) {
    const seen = new Set();
    for (const p of players) {
      seen.add(p.id);
      let rec = this.players.get(p.id);
      if (!rec || rec.race !== (p.race ?? "human")) {
        if (rec) { rec.mixer?.stopAllAction(); removeObject(this.scene, rec.group); if (rec.mark) removeObject(this.scene, rec.mark); }
        const g = new THREE.Group();
        const fb = new THREE.Group(); // placeholder until the mesh loads
        const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.9, 3, 8),
          new THREE.MeshStandardMaterial({ color: 0x4a5a6a, roughness: 0.8 }));
        body.position.y = 0.75; fb.add(body);
        g.add(fb);
        const race = p.race ?? "human";
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8),
          new THREE.MeshBasicMaterial({ color: 0xffffff }));
        orb.position.y = (RACE_HEIGHT[race] ?? 1.7) + 0.3;
        g.add(orb);
        groundModel(g);
        this.scene.add(g);
        rec = { group: g, fallback: fb, orb, race, mixer: null, clips: null, playing: null, last: null };
        this.players.set(p.id, rec);
        getMesh(charMesh(race, "pants")).then((res) => {
          if (!res || this.players.get(p.id) !== rec) return;
          removeObject(g, fb); rec.fallback = null;
          rec.glb = groundModel(cloneMaterials(cloneSkinned(res.group)));
          finishCreature(rec.glb);
          applyCharacterIdentity(rec.glb,`player:${p.id}:${race}`,race);
          g.add(rec.glb);
          rec.mixer = new THREE.AnimationMixer(rec.glb);
          rec.clips = res.clips;
        });
      }
      const g = rec.group;
      const hue = p.color ?? (p.birth && SCHOOL_HUE[p.birth]) ?? 0xffffff;
      if (rec.orb.material.color.getHex() !== hue) rec.orb.material.color.setHex(hue);
      const moved = rec.last ? Math.hypot(p.pos[0] - rec.last[0], p.pos[2] - rec.last[2]) / Math.max(dt, 1e-3) : 0;
      rec.last = p.pos;
      g.position.set(p.pos[0], p.pos[1] ?? 0, p.pos[2]);
      g.rotation.y = p.yaw ?? 0; // character meshes face +Z = the sim's yaw 0
      if (rec.mixer) {
        playClip(rec, p.state === "dead" ? "death" : moved > 0.4 ? "walk" : "idle");
        advanceClips(rec, dt);
        updateCharacterExpression(rec.glb,t,p.state==="dead");
        g.rotation.x = 0;
      } else if (p.state === "dead") { g.rotation.x = -Math.PI / 2.2; g.position.y = 0.3; }
      else g.rotation.x = 0;
      rec.orb.visible = p.state !== "dead";
      // crossbones: only while the body can still be revived
      const marked = p.state === "dead" && !p.out;
      if (marked && !rec.mark) {
        rec.mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: bonesTexture(), depthTest: false, depthWrite: false, transparent: true }));
        rec.mark.scale.set(0.9, 0.9, 1); rec.mark.renderOrder = 999;
        this.scene.add(rec.mark);
      }
      if (rec.mark) {
        rec.mark.visible = marked;
        rec.mark.position.set(p.pos[0], (p.pos[1] ?? 0) + 1.5 + Math.sin(t * 2.5) * 0.08, p.pos[2]);
      }
    }
    for (const [id, rec] of [...this.players]) {
      if (!seen.has(id)) { rec.mixer?.stopAllAction(); removeObject(this.scene, rec.group); if (rec.mark) removeObject(this.scene, rec.mark); this.players.delete(id); }
    }
  }

  syncItems(items, t) {
    const seen = new Set();
    items.forEach((it, i) => {
      seen.add(i);
      let g = this.items.get(i);
      if (!g || g.userData.itemId !== it.id) {
        if (g) removeObject(this.scene, g);
        g = new THREE.Group();
        g.userData.itemId = it.id;
        const model = buildLoot(it);
        model.position.y = .4;
        g.add(model);
        g.position.set(it.pos[0], 0, it.pos[2]);
        groundModel(g);
        this.scene.add(g);
        this.items.set(i, g);
      }
      g.rotation.y = t * .65;
      g.children[0].position.y = .4 + Math.sin(t * 2 + i) * .045;
    });
    for (const [i, g] of [...this.items]) {
      if (!seen.has(i)) { removeObject(this.scene, g); this.items.delete(i); }
    }
  }

  syncProjectiles(projs,dt=1/60,t=0) {
    const seen=new Set();
    for(const p of projs){
      seen.add(p.id);let visual=this.projs.get(p.id);
      if(!visual||visual.userData.snapshotSchool!==(p.school??null)){
        if(visual)removeObject(this.scene,visual);
        visual=buildProjectile(p);this.scene.add(visual);this.projs.set(p.id,visual);
      }
      updateProjectile(visual,p,dt,t,this.cameraPosition);
    }
    for(const [id,visual] of this.projs)if(!seen.has(id)){removeObject(this.scene,visual);this.projs.delete(id);}
  }

  syncTraps(traps) {
    // keyed by cell, not list index (review #16): when a hidden trap is revealed
    // it joins the list mid-way and shifted every later index, so markers
    // stayed put on the wrong traps and the revealed one got none
    const seen = new Set();
    const MARK = {
      falling_rock: 0x9aa1ab, water_pit: 0x2fa3c7, gas_vent: 0x8fd6b4,
      arc_jet: 0xff7a29, wailing_rune: 0xb48cff, spore_snare: 0x7fd75a,
    };
    for (const tr of traps) {
      const key = tr.pos[0] + "," + tr.pos[2];
      seen.add(key);
      let g = this.traps.get(key);
      if (!g) {
        g = new THREE.Group();
        const color = MARK[tr.kind] ?? 0xff3333;
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.5, 20),
          new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide }));
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.03;
        g.add(ring);
        g.userData.ring = ring;
        if (tr.kind === "water_pit") {
          const hole = new THREE.Mesh(new THREE.CircleGeometry(0.45, 20),
            new THREE.MeshBasicMaterial({ color: 0x0a1a22 }));
          hole.rotation.x = -Math.PI / 2;
          hole.position.y = 0.02;
          g.add(hole);
        }
        g.position.set(tr.pos[0] + 0.5, 0, tr.pos[2] + 0.5); // traps sit on cell centers
        groundModel(g);
        this.scene.add(g);
        this.traps.set(key, g);
      }
      if (g.userData.sprung !== tr.sprung) { // spent traps fade
        g.userData.sprung = tr.sprung;
        g.userData.ring.material.opacity = tr.sprung ? 0.25 : 0.8;
      }
    }
    for (const [key, g] of [...this.traps]) {
      if (!seen.has(key)) { removeObject(this.scene, g); this.traps.delete(key); }
    }
  }

  // Textured chests with hollow bodies and hinged lids. Opened = lid up, dim.
  syncChests(list) {
    const seen = new Set();
    for (const c of list) {
      const key = c.pos[0] + "," + c.pos[2];
      seen.add(key);
      let g = this.chests.get(key);
      if (!g) {
        g = buildChest();
        g.position.set(c.pos[0] + 0.5, 0, c.pos[2] + 0.5);
        g.rotation.y = ((c.pos[0] * 7 + c.pos[2] * 13) % 4) * Math.PI / 2; // stable per cell
        groundModel(g);
        this.scene.add(g);
        this.chests.set(key, g);
      }
      if (g.userData.opened !== c.opened) {
        g.userData.opened = c.opened;
        g.userData.lid.rotation.x = c.opened ? -1.1 : 0;
        g.userData.brass.emissiveIntensity = c.opened ? 0 : .12;
      }
    }
    for (const [key, g] of [...this.chests]) {
      if (!seen.has(key)) { removeObject(this.scene, g); this.chests.delete(key); }
    }
  }

  // Bulwark walls (review #8): the sim had them, the client never drew them
  syncWalls(walls) {
    const seen = new Set();
    for (const w of walls) {
      const key = w.pos[0].toFixed(2) + "," + w.pos[2].toFixed(2);
      seen.add(key);
      let m = this.walls.get(key);
      if (!m) {
        m = new THREE.Mesh(new THREE.BoxGeometry(w.width, 2.2, 0.6),
          new THREE.MeshStandardMaterial({ color: 0x8a8578, roughness: 1, emissive: 0x9aa1ab, emissiveIntensity: 0.08 }));
        m.position.set(w.pos[0], 1.1, w.pos[2]);
        m.rotation.y = w.yaw ?? 0;
        this.scene.add(m);
        this.walls.set(key, m);
      }
    }
    for (const [key, m] of [...this.walls]) {
      if (!seen.has(key)) { removeObject(this.scene, m); this.walls.delete(key); }
    }
  }

  syncTrader(tr, dt, t) {
    if (!tr) { if (this.trader) { removeObject(this.scene, this.trader); this.trader = null; } return; }
    if (!this.trader) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 1.1, 3, 8),
        new THREE.MeshStandardMaterial({ color: tr.race === "elf" ? 0x3a5a4a : 0x5a4a3a, roughness: 0.8 }));
      body.position.y = 1.05;
      g.add(body);
      // Traders use the same articulated, race-correct bodies as the crew,
      // with merchant cloth colors and their own idle mixer.
      {
        getMesh(charMesh(tr.race,'robes')).then((res) => {
          if (!res || this.trader !== g) return;
          for (const c of [...g.children]) if (c.geometry?.type === "CapsuleGeometry") removeObject(g, c);
          const m = groundModel(cloneMaterials(cloneSkinned(res.group)));
          finishCreature(m);applyCharacterIdentity(m,`trader:${tr.id??tr.pos.join(',')}:${tr.race}`,tr.race);tintBody(m,tr.race==='elf'?0x829d78:tr.race==='dwarf'?0xb89364:0xa08b75);
          g.userData.mixer=new THREE.AnimationMixer(m);g.userData.clips=res.clips;
          playClip(g.userData,'idle');
          g.add(m);
        });
      }
      groundModel(g);
      this.scene.add(g);
      this.trader = g;
    }
    this.trader.position.set(tr.pos[0] + 0.5, 0, tr.pos[2] + 0.5);
    this.trader.userData.mixer?.update(dt);
    for(const child of this.trader.children)updateCharacterExpression(child,t);
    if(this.cameraPosition)this.trader.rotation.y=Math.atan2(this.cameraPosition[0]-this.trader.position.x,this.cameraPosition[2]-this.trader.position.z);
  }

  syncGrave(gr) {
    if (!gr) { if (this.grave) { removeObject(this.scene, this.grave); this.grave = null; } return; }
    if (!this.grave) {
      const g = new THREE.Group();
      const stone = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, 0.15),
        new THREE.MeshStandardMaterial({ color: 0x7a7a82, roughness: 0.9 }));
      stone.position.y = 0.4;
      stone.rotation.z = 0.12;
      g.add(stone);
      groundModel(g);
      this.scene.add(g);
      this.grave = g;
      {
        getMesh("mesh_prop_gravestone").then((res) => {
          if (!res || this.grave !== g) return;
          for (const c of [...g.children]) removeObject(g, c);
          g.add(groundModel(cloneSkinned(res.group)));
        });
      }
    }
    this.grave.position.set(gr.pos[0] + 0.5, 0, gr.pos[2] + 0.5); // cell center
  }
}

export default EntityRenderer;
