import {buildSpellFocus} from "./magic.js";
import { finishHandheld } from "./finishes.js";
import { removeObject, cloneMaterials } from "./dispose.js";
// client/render/viewmodel.js — first-person hands + weapons (guide P4).
// Primitive fallback weapons per type + pose_* hand shapes; GLB upgrade
// (mesh_fp_<type>, mesh_fp_hand_L/R) swaps in when present. Material tints by
// gear material (wood→mithril). Swing anim on attack, guard pose on block,
// cast flash on cast. Cooldown durations come from the snapshot (sim-owned).

import * as THREE from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { getMesh, getTexture, SCHOOL_HUE } from "./assets.js";

const MAT_TINT = {
  wood: 0x6a4a28, stone: 0x7a7a7a, copper: 0xb87333, bronze: 0x8a6a2a,
  iron: 0x9aa1ab, silver: 0xd8dce2, steel: 0xb8c4d0, mithril: 0x9adfff,
  paper: 0xd8cba0,
};
const SWING_DUR = 0.3;   // seconds, out-and-back (visual only — the sim owns cooldowns)
// Aim law (owner 2026-10-05: "the weapon angle makes combat very hard"): the
// blade points AT THE CROSSHAIR — a slight INWARD cant converges the tip onto
// the aim ray. The old +0.42 outward cant threw the tip to NDC x≈−0.43
// (measured); inward −0.28 pulls it to ≈−0.28 and the direction reads as aim.
const REST_X = -1.39;    // near-level: tip aims where you look (up-slight toward the ray)
const HOLD_ROLL = { L: -0.28, R: 0.28 }; // inward cant toward the centerline

function blade(len, tint) {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.035, len, 0.012),
    new THREE.MeshStandardMaterial({ color: tint, roughness: 0.35, metalness: 0.7 }));
  b.position.y = len / 2;
  g.add(b);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.09, 4),
    b.material);
  tip.position.y = len + 0.045;
  g.add(tip);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.025, 0.03),
    new THREE.MeshStandardMaterial({ color: 0x3a2a18, roughness: 0.8 }));
  guard.position.y = 0.01;
  g.add(guard);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.11, 6),
    new THREE.MeshStandardMaterial({ color: 0x2a1c10, roughness: 0.9 }));
  grip.position.y = -0.05;
  g.add(grip);
  return g;
}

function primitiveWeapon(type, material) {
  const tint = MAT_TINT[material] ?? 0x9aa1ab;
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x4a3420, roughness: 0.9 });
  const metal = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.4, metalness: 0.65 });
  switch (type) {
    case "dagger": g.add(blade(0.22, tint)); break;
    case "sword1h": g.add(blade(0.5, tint)); break;
    case "sword2h": { const b = blade(0.75, tint); b.scale.set(1.4, 1, 1.4); g.add(b); break; }
    case "axe1h": case "axe2h": {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, type === "axe2h" ? 0.7 : 0.5, 6), wood);
      h.position.y = 0.25; g.add(h);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.03), metal);
      head.position.set(0.07, type === "axe2h" ? 0.6 : 0.48, 0); g.add(head);
      break;
    }
    case "mace": {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.45, 6), wood);
      h.position.y = 0.22; g.add(h);
      const ball = new THREE.Mesh(new THREE.DodecahedronGeometry(0.07, 0), metal);
      ball.position.y = 0.48; g.add(ball);
      break;
    }
    case "knuckles": {
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.016, 6, 10), metal);
      band.rotation.x = Math.PI / 2; band.position.y = 0.05; g.add(band);
      break;
    }
    case "spear2h": {
      const h = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.1, 6), wood);
      h.position.y = 0.4; g.add(h);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 6), metal);
      tip.position.y = 1.0; g.add(tip);
      break;
    }
    case "bow": case "longbow": {
      const h = type === "longbow" ? 0.85 : 0.65;
      const arc = new THREE.Mesh(new THREE.TorusGeometry(h / 2, 0.014, 6, 12, Math.PI), wood);
      arc.rotation.z = -Math.PI / 2; arc.position.y = 0.3; g.add(arc);
      const str = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, h, 4),
        new THREE.MeshBasicMaterial({ color: 0xd8cba0 }));
      str.position.y = 0.3; g.add(str);
      break;
    }
    case "crossbow": {
      const stock = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.5), wood);
      stock.position.set(0, 0.3, 0.1); g.add(stock);
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.012, 6, 10, Math.PI), metal);
      arc.position.set(0, 0.3, 0.32); g.add(arc);
      break;
    }
    default: { // wand + unknown: stick + glowing school tip
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.4, 6), wood);
      stick.position.y = 0.2; g.add(stick);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6),
        new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2 }));
      tip.position.y = 0.42; tip.name = "wandtip";
      g.add(tip);
      break;
    }
  }
  return g;
}

function primitiveShield(style, material) {
  const tint = MAT_TINT[material] ?? 0x6a4a28;
  const geo = style === "barred" ? new THREE.BoxGeometry(0.5, 0.6, 0.05)
    : new THREE.CylinderGeometry(0.32, 0.32, 0.05, 14);
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color: tint, roughness: 0.7, metalness: 0.3 }));
  if (style !== "barred") m.rotation.x = Math.PI / 2;
  return m;
}

function makeHand(side) {
  // pose_* shapes: grip (closed mitten), open, cast (fingers up), block (braced)
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xc89878, roughness: 0.8 });
  // The torso orb is close to the fists: retain skin detail under its HDR light
  // while leaving cast-flash emissive feedback intact.
  skin.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace("#include <lights_fragment_end>",
      "#include <lights_fragment_end>\nreflectedLight.directDiffuse *= 0.22;\nreflectedLight.directSpecular *= 0.22;");
  };
  skin.customProgramCacheKey = () => "soft-hand-light";
  const outline=new THREE.Shape();
  outline.moveTo(-.032,-.039);outline.lineTo(.032,-.039);
  outline.lineTo(.032,.039);outline.lineTo(-.032,.039);outline.closePath();
  const palmGeo=new THREE.ExtrudeGeometry(outline,{depth:.034,steps:1,bevelEnabled:true,
    bevelSize:.004,bevelThickness:.004,bevelSegments:2});
  palmGeo.translate(0,0,-.017);
  const palm=new THREE.Mesh(palmGeo,skin);palm.name="palm";g.add(palm);
  const thumb=new THREE.Mesh(new THREE.CapsuleGeometry(.012,.028,3,6),skin);
  thumb.position.set(side==="L" ? .039 : -.039,.004,.014);thumb.rotation.z=side==="L"?-.3:.3;
  thumb.name="thumb";g.add(thumb);
  // Separate rounded knuckles soften the silhouette without changing grip or aim.
  for(let i=0;i<4;i++){
    const finger=new THREE.Mesh(new THREE.CapsuleGeometry(.0085,.016,3,6),skin);
    finger.rotation.x=Math.PI/2;finger.position.set((i-1.5)*.017,.022,.024);g.add(finger);
  }
  const cuff=new THREE.Mesh(new THREE.CylinderGeometry(.037,.035,.032,10),
    new THREE.MeshStandardMaterial({color:0x392e26,roughness:.95}));
  cuff.scale.z=.64;cuff.position.y=-.049;g.add(cuff);
  return g;
}

export class Viewmodel {
  constructor(camera, scene) {
    this.camera = camera;
    this.scene = scene;
    this.hands = {};
    for (const side of ["L", "R"]) {
      const root = new THREE.Group();
      const hand = makeHand(side);
      hand.position.set(0, -0.05, 0);
      root.add(hand);
      const hold = new THREE.Group(); // weapon/shield mount
      hold.position.set(0, 0.02, 0.06);
      root.add(hold);
      root.position.set(side === "L" ? -0.28 : 0.28, -0.27, -0.58);
      root.rotation.set(0.2, side === "L" ? 0.15 : -0.15, 0);
      camera.add(root);
      this.hands[side] = { root, hand, hold, cur: "__none__", swing: 0, gesture: "chop", flash: 0, flashColor:new THREE.Color(), focus:null, spellSchool:null };
      const record=this.hands[side];record.skinMaterial=hand.children[0].material;
      record.poseMeshes=[];
      getMesh("mesh_fp_hand_"+side).then(res=>{
        if(!res)return;
        const sculpt=cloneMaterials(cloneSkinned(res.group));
        sculpt.traverse(o=>{
          if(o.isMesh){o.castShadow=false;o.receiveShadow=true;}
          if(o.morphTargetDictionary)record.poseMeshes.push(o);
          for(const m of (Array.isArray(o.material)?o.material:[o.material])){
            if(!m?.name.startsWith("hand_skin"))continue;
            m.roughness=.82;record.skinMaterial=m;
            m.normalMap=getTexture('tex_workshop_skin',12,12,'normal');m.normalScale.set(.075,.075);
            m.onBeforeCompile=shader=>{
              shader.fragmentShader=shader.fragmentShader.replace("#include <lights_fragment_end>",
                "#include <lights_fragment_end>\nreflectedLight.directDiffuse *= 0.22;\nreflectedLight.directSpecular *= 0.22;");
            };
            m.customProgramCacheKey=()=>"soft-hand-light";
          }
        });
        for(const child of [...hand.children])removeObject(hand,child);
        hand.add(sculpt);
      });
    }
    if (!camera.children.includes(this.hands.L.root)) camera.add(this.hands.L.root, this.hands.R.root);
    if (!this.scene.children.includes(camera)) this.scene.add(camera);
    // light-orb floating behind/below the hands (owner 2026-10-06: hands were
    // blown out by the camera-mounted lantern; the orb lights the scene while
    // reading as its own object). Color = birth school = player identification.
    this.orbColor = new THREE.Color(0xffffff);
    this.orbBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 12, 10),
      new THREE.MeshBasicMaterial({ color: this.orbColor }));
    this.orbLight = new THREE.PointLight(this.orbColor, 5, 11, 2);
    this.orbBall.add(this.orbLight);
    this.orbBall.position.set(0, -0.85, -0.05); // where the body would hang: below the eyes, right at the screen plane
    camera.add(this.orbBall);
    // One forward shadow map grounds nearby architecture and creatures. The
    // original colored orb still identifies the player and fills the near field.
    this.lantern = new THREE.SpotLight(0xffead1, 8, 13, Math.PI * .37, .8, 2);
    this.lantern.position.set(0,-.3,.08);
    this.lantern.target.position.set(0,-.2,-4);
    this.lantern.castShadow = true;
    this.lantern.shadow.mapSize.set(1024,1024);
    this.lantern.shadow.camera.near = .1;
    this.lantern.shadow.camera.far = 13;
    this.lantern.shadow.bias = -.0002;
    this.lantern.shadow.normalBias = .025;
    camera.add(this.lantern, this.lantern.target);
  }

  // title-screen color pick (owner: orb colored for player identification).
  // Stored as a hex NUMBER (0xff3b30) so getHex() comparison stays cheap.
  setOrbColor(hexOrNull) {
    this.overrideColor = hexOrNull == null ? null
      : (typeof hexOrNull === "number" ? hexOrNull : parseInt(String(hexOrNull).replace("#", ""), 16));
  }

  // called by main.js the moment an attack command is sent (immediate feedback)
  swing(hand, gesture) {
    const h = this.hands[hand];
    if (!h) return;
    h.swing = 1; h.gesture = gesture;
  }

  castFlash(hand,school=null) { const h=this.hands[hand]; if(h){h.flash=1;h.flashColor.setHex(SCHOOL_HUE[school??h.spellSchool]??0xffffff);} }

  sync(you, dt) {
    if (!you) return;
    // orb follows the picked color, else birth school (player identification);
    // gentle hover bob around the body position
    const hue = this.overrideColor ?? (you.birth && SCHOOL_HUE[you.birth]) ?? 0xffffff;
    if (this.orbColor.getHex() !== hue) this.orbColor.setHex(hue);
    this.orbLight.color.copy(this.orbColor);
    this.orbBall.position.y = -0.85 + Math.sin(performance.now() / 600) * 0.008;
    for (const side of ["L", "R"]) {
      const h = this.hands[side];
      const slot = you.bars?.[side]?.[0];
      // The authored axe has its cutting edge on +X. Reflect the right-hand
      // mount too, so the mirrored arm/roll carries the edge through the same
      // arc as the left hand. This covers both the GLB and loading fallback;
      // the separately authored right hand keeps its own grip orientation.
      const axe = slot?.kind === "weapon" && (slot.type === "axe1h" || slot.type === "axe2h");
      h.hold.scale.x = side === "R" && axe ? -1 : 1;
      const key = slot ? (slot.kind + ":" + (slot.icon ?? slot.spell ?? "?")) : "empty";
      if (key !== h.cur) {
        h.cur = key;h.focus=null;h.spellSchool=slot?.school??null;
        for (const c of [...h.hold.children]) removeObject(h.hold, c);
        if (!slot) continue;
        let model = null;
        if (slot.kind === "weapon") model = primitiveWeapon(slot.type, slot.material);
        else if (slot.kind === "shield") model = primitiveShield("plank", slot.material);
        else if (slot.kind === "wand") model = primitiveWeapon("wand", slot.material);
        else if (slot.kind === "spell") {
          // School silhouette above the palm, with no extra lights or white orb.
          model=buildSpellFocus(slot.school);h.focus=model;
        } else if (slot.kind === "scroll") {
          model = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.14, 8),
            new THREE.MeshStandardMaterial({ color: 0xd8cba0, roughness: 0.9 }));
          model.rotation.z = Math.PI / 2;
        }
        if (model) {
          h.hold.add(model);
          // GLB upgrade path (manifest mesh_fp_*): swap when present
          const glbName = slot.kind === "weapon" ? "mesh_fp_" + slot.type
            : slot.kind === "shield" ? "mesh_fp_shield_plank"
            : slot.kind === "wand" ? "mesh_fp_wand" : null;
          if (glbName) {
            getMesh(glbName).then((res) => {
              if (!res || h.cur !== key) return;
              for (const c of [...h.hold.children]) removeObject(h.hold, c);
              const m = cloneMaterials(cloneSkinned(res.group));
              finishHandheld(m,slot); // safe for skinned or static rigs
              m.scale.setScalar(0.7);
              // GLB handhelds are authored grip-at-+Z, tip-at-−Z: +90° about X
              // maps −Z→+Y so the TIP points up like the primitives. (Verified
              // broadside: grip sat at +Z, blade ran to −Z. The old −90° held
              // every blade upside-down.) Bows stay as authored (vertical).
              const upright = slot.kind === "wand" ||
                (slot.kind === "weapon" && !["bow", "longbow", "crossbow"].includes(slot.type));
              if (upright) m.rotation.x = Math.PI / 2;
              if (slot.kind === "shield") m.scale.setScalar(0.45); // buckler-scale, not a door
              h.hold.add(m);
            });
          }
          // wand tip + spell wisp tint by school
          const school = slot.school;
          if (school) {
            const hex = { ballista: 0x9aa1ab, viscus: 0x2fa3c7, miasma: 0x8fd6b4, plasma: 0xff7a29, pneuma: 0xb48cff, vita: 0x7fd75a }[school];
            model.traverse((o) => {
              if (o.name === "wandtip" || (o.material && o.material.emissiveIntensity > 2)) {
                const oldMaterial = o.material;
                o.material = oldMaterial.clone();
                oldMaterial.dispose();
                o.material.color.setHex(hex??0xffffff);o.material.emissive.setHex(hex??0xffffff);o.material.emissiveIntensity=.8;
              }
            });
          }
          // enchant glint marker: school-colored rim light on the model
          if ((slot.enchants ?? []).length) {
            const hex = { ballista: 0x9aa1ab, viscus: 0x2fa3c7, miasma: 0x8fd6b4, plasma: 0xff7a29, pneuma: 0xb48cff, vita: 0x7fd75a }[slot.enchants[0].school] ?? 0xffffff;
            const glint = new THREE.PointLight(hex, 2, 1.2);
            glint.position.set(0, 0.2, 0.1);
            model.add(glint);
          }
        }
      }
      // swing animation: BIG snappy strikes, mapped per gesture (owner: bigger).
      // Fixed visual speed — slow weapons swing fast and wait on cooldown.
      const BASE_X = side === "L" ? -0.28 : 0.28;
      const BASE_YAW = side === "L" ? 0.15 : -0.15;
      const BASE_Z = -0.58;
      const HOLD_Z = 0.06; // weapon mount point in the fist
      if (h.swing > 0) {
        h.swing = Math.max(0, h.swing - dt / SWING_DUR);
        const k = Math.sin((1 - h.swing) * Math.PI); // out-and-back
        const g = h.gesture;
        // tip-vector law: the blade's tip must never travel toward +z (the
        // body) or it "goes in when the hand goes out" — measured per gesture,
        // clamped by never rotating past horizontal.
        const base = h.hold.rotation;
        const roll = HOLD_ROLL[side] ?? 0;
        // the ARM travels too (owner: blade pivoted around a glued fist) — root
        // pushes out/forward while the mount slides the blade out of the grip
        // (away from the body: −z is FORWARD in camera space)
        h.hold.position.z = HOLD_Z - 0.15 * k;
        if (g === "chop") { base.x = REST_X - 0.35 * k; base.z = roll; h.root.position.z = BASE_Z - 0.25 * k; h.root.position.x = BASE_X + 0.08 * k; }
        else if (g === "slash") {
          // generic axe/2h slash = forehand on the WIELDING side: tip and fist
          // travel outward together. (The old code used slashL signs for both
          // hands, so a left-held axe lashed its tip back across the body
          // while the fist went out — "looks dumb".)
          const s = side === "L" ? 1 : -1;
          base.z = roll + s * 1.2 * k; base.x = REST_X - 0.25 * k;
          h.root.rotation.y = BASE_YAW - s * 0.35 * k;
          h.root.position.x = BASE_X + (side === "L" ? -0.28 : 0.28) * k;
          h.root.position.z = BASE_Z - 0.12 * k;
        }
        else { base.z = roll; base.x = REST_X - 0.2 * k; h.root.position.z = BASE_Z - 0.45 * k; } // thrust: full arm punch down the aim ray
        if (h.swing === 0) {
          base.x = REST_X; base.z = roll;
          h.root.position.z = BASE_Z; h.root.position.x = BASE_X; h.root.rotation.y = BASE_YAW;
          h.hold.position.z = HOLD_Z;
        }
      } else {
        // ease back to rest (covers tab-switch dt spikes mid-swing)
        h.hold.rotation.x += (REST_X - h.hold.rotation.x) * Math.min(1, dt * 10);
        h.hold.rotation.z += ((HOLD_ROLL[side] ?? 0) - h.hold.rotation.z) * Math.min(1, dt * 10);
        h.hold.position.z += (HOLD_Z - h.hold.position.z) * Math.min(1, dt * 10);
        h.root.rotation.y += (BASE_YAW - h.root.rotation.y) * Math.min(1, dt * 10);
        h.root.position.x += (BASE_X - h.root.position.x) * Math.min(1, dt * 10);
      }
      // hold yaw stays 0 — yawing spins the blade around its own axis (no-op)
      // block pose: off-hand shield rises to guard (RMB held → snapshot.blocking)
      const blocking = side === "R" && you.blocking;
      const casting=slot?.kind==='spell' || h.flash>0;
      const open=!slot || slot.kind==='scroll';
      for(const mesh of h.poseMeshes){
        for(const [pose,target] of [['pose_cast',casting?1:0],['pose_open',!casting&&open?1:0]]){
          const index=mesh.morphTargetDictionary[pose];if(index===undefined)continue;
          mesh.morphTargetInfluences[index]+=(target-mesh.morphTargetInfluences[index])*Math.min(1,dt*12);
        }
      }
      h.root.position.y += ((blocking ? -0.12 : -0.27) - h.root.position.y) * Math.min(1, dt * 10);
      h.root.rotation.x += ((blocking ? -0.15 : 0.2) - h.root.rotation.x) * Math.min(1, dt * 10);
      if(h.focus){const t=performance.now()/1000;h.focus.rotation.y=t*.75;h.focus.scale.setScalar(.22+h.flash*.055);for(const o of h.focus.children)if(o.material.uniforms?.time)o.material.uniforms.time.value=t;}
      // cast flash decay
      if (h.flash > 0) {
        h.flash = Math.max(0, h.flash - dt * 3);
        h.skinMaterial.emissive.copy(h.flashColor).multiplyScalar(h.flash*.25);
      }
    }
  }
}

export default Viewmodel;
