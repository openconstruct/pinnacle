import {visibleWorldTiles,boundsVisible} from "./world-visibility.js";
import {batchStaticWorld} from "./static-batches.js";
import {buildDressing} from "./dressing.js";
import { finishProp } from "./finishes.js";
import {addStonePiers,buildStonePortal,buildVault} from "./masonry.js";
import {buildWeathering} from "./weathering.js";
import { buildDoor } from "./door.js";
import { buildStairs } from "./stairs.js";
import { wallSurfaceData } from "./architecture.js";
import { createFire, createDust } from "./atmosphere.js";
import { surfaceMaterial } from "./materials.js";
import { disposeObject, removeObject, cloneMaterials } from "./dispose.js";
// client/render/world.js — floorplan → three.js level (guide P3 + §3.3).
// Continuous exposed wall surfaces (1 m grid, 3 m tall), per-room floor/ceiling quads by texture name,
// 18 hinged door variants with modeled iron fittings,
// stairs (gold glow), shafts (teal one-way), props (GLB or primitive fallback),
// lights (hemisphere + ≤24 points, brazier flicker via userData).
// Owns the wall-cell lookup, the minimap painter (§4.5), and theme gels.

import * as THREE from "three";
import { clone as cloneSkinned } from "three/addons/utils/SkeletonUtils.js";
import { getTexture, getMesh, SCHOOL_HUE, NEUTRAL, pruneTextureCache } from "./assets.js";

const WALL_H = 3;
const LOCAL_LIGHT_LIMIT=4;
const isPaving = name => !name || ["tex_floor_roughstone", "tex_floor_cobble"].includes(name);

export class WorldRenderer {
  constructor(scene) {
    this.scene = scene;
    this.group = null;          // current floor group (disposed on rebuild)
    this.wallSet = new Set();   // "x,z" wall cells (client queries: fx placement)
    this.plan = null;
    this.doors = [];            // {mesh, x, z, openT} — proximity-open cosmetic anim
    this.flicker = [];          // point lights with {base, seed} for brazier flicker
    this.theme = null;
    this.fires = [];
    this.dust = null;
    this.localLights=[];this.pendingProps=[];
  }

  clear() {
    if (!this.group) return;
    this.scene.remove(this.group);
    disposeObject(this.group);
    pruneTextureCache(this.scene);
    this.group = null;
    this.doors = []; this.flicker = []; this.fires = []; this.dust = null; this.wallSet = new Set();
    this.localLights=[];this.staticVisibility=[];
  }

  setFloorplan(plan) {
    this.clear();this.pendingProps=[];this.staticVisibility=[];this.visibilityAt=0;
    this.plan = plan;
    this.theme = plan.theme || null;
    const g = new THREE.Group();
    this.group = g;
    this.scene.add(g);

    // Exposed faces share world-space UVs: masonry no longer restarts at each cell.
    const wallMat = surfaceMaterial(plan.wallTex || "tex_wall_masonry", 1, 1, { relief: .85, vertexColors: true });
    const walls = plan.walls || [];
    for (const [x,z] of walls) this.wallSet.add(x + "," + z);
    const data = wallSurfaceData(walls, plan.w, plan.h, WALL_H,
      plan.wallTex === "tex_wall_tech" ? 2 : 2.2, plan.wallTex === "tex_wall_tech" ? 2 : 1.1);
    const wallGeo = new THREE.BufferGeometry();
    for (const [name,values,size] of [["position",data.positions,3],["normal",data.normals,3],["uv",data.uvs,2],["color",data.colors,3]])
      wallGeo.setAttribute(name, new THREE.Float32BufferAttribute(values,size));
    g.add(new THREE.Mesh(wallGeo, wallMat));
    this.addMasonryTrim(g, plan);
    addStonePiers(g,plan,this.wallSet);
    const weathering=buildWeathering(plan,this.wallSet);if(weathering)g.add(weathering);
    // ---- floors + ceilings per room ----
    for (const r of plan.rooms || []) {
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(r.w, r.h),
        surfaceMaterial(r.floorTex || "tex_floor_roughstone", r.w / (isPaving(r.floorTex) ? 1.25 : r.floorTex === "tex_floor_plank" ? 2 : 3), r.h / (isPaving(r.floorTex) ? 2.5 : r.floorTex === "tex_floor_plank" ? 2 : 3), { relief: .7 }));
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(r.x + r.w / 2, 0, r.z + r.h / 2);
      g.add(floor);
      const structural = ["tex_ceil_beams", "tex_ceil_coffered", "tex_ceil_vault", "tex_ceil_truss"].includes(r.ceilTex);
      const ceil = new THREE.Mesh(
        new THREE.PlaneGeometry(r.w, r.h),
        surfaceMaterial(structural ? "tex_ceil_plaster" : r.ceilTex || "tex_ceil_plaster", Math.max(1, Math.round(r.w / 3)), Math.max(1, Math.round(r.h / 3)), { relief: .25 }));
      ceil.rotation.x = Math.PI / 2;
      ceil.position.set(r.x + r.w / 2, WALL_H, r.z + r.h / 2);
      if(r.ceilTex==='tex_ceil_vault'){
        ceil.geometry.dispose();ceil.material.dispose();
        g.add(buildVault(r,surfaceMaterial('tex_wall_masonry',1,1,{color:0xaaa89e,relief:.45})));
      }else g.add(ceil);
      if (r.ceilTex === "tex_ceil_vault") this.addVaultRibs(g,r);
      else if (structural) this.addCeilingBeams(g,r);
    }
    // base slab under everything (corridor tex backup — seals any seams between rooms)
    {
      const slab = new THREE.Mesh(
        new THREE.PlaneGeometry(plan.w, plan.h),
        surfaceMaterial(plan.corridor?.floorTex || "tex_floor_roughstone", plan.w / (isPaving(plan.corridor?.floorTex) ? 1.25 : 3), plan.h / (isPaving(plan.corridor?.floorTex) ? 2.5 : 3), { relief: .7 }));
      slab.rotation.x = -Math.PI / 2;
      slab.position.set(plan.w / 2, -0.02, plan.h / 2);
      g.add(slab);
      const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(plan.w,plan.h),
        surfaceMaterial(plan.corridor?.ceilTex || "tex_ceil_plaster", plan.w / 3, plan.h / 3, { relief: .2, color: 0xaaa99f }));
      ceiling.rotation.x = Math.PI / 2;
      ceiling.position.set(plan.w / 2, WALL_H + .02, plan.h / 2);
      g.add(ceiling);
    }

    // ---- doors: 18 material/style variants, all on the original hinges ----
    for (const d of plan.doors || []) {
      this.addDoorframe(g, d);
      const door = buildDoor(d);door.userData.dynamicScene=true;
      g.add(door);
      this.doors.push({ mesh: door, x: d.x + 0.5, z: d.z + 0.5, gx: d.x, gz: d.z,
        openT: d.open ? 1 : 0, target: d.open ? 1 : 0, simOpen: !!d.open });
      // lintel light marker for mithril (capstone doors read as important)
      if (d.material === "mithril") {
        const glow = new THREE.PointLight(0x9adfff, 6, 6);
        glow.position.set(d.x + 0.5, 2.6, d.z + 0.5);
        g.add(glow);
      }
    }

    // ---- stairs: gold-glow steps (ascent target) ----
    {
      const st = plan.stairs;
      const stairMat = surfaceMaterial("tex_stairs", 1, 1, { emissive: 0xa87818, emissiveIntensity: .16 });
      g.add(buildStairs(st, (x, z) => (plan.walls ?? []).some(([wx, wz]) => wx === x && wz === z), stairMat));
      const glow = new THREE.PointLight(0xf2cb82, 8, 10);
      glow.position.set(st.x + 0.5, 2.2, st.z + 0.5);
      g.add(glow);
      this.stairsPos = [st.x + 0.5, st.z + 0.5];
    }

    // ---- shaft: teal one-way column + railing (rare skip-ahead) ----
    if (plan.shaft) {
      const s = plan.shaft;
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.9, 0.9, WALL_H, 12, 1, true),
        new THREE.MeshStandardMaterial({ map: getTexture("tex_shaft"), roughness: 0.6, metalness: 0.4, emissive: 0x2fa3c7, emissiveIntensity: 0.4, side: THREE.DoubleSide, transparent: true, opacity: 0.9 }));
      col.position.set(s.x + 0.5, WALL_H / 2, s.z + 0.5);
      g.add(col);
      const hum = new THREE.PointLight(0x2fa3c7, 14, 10);
      hum.position.set(s.x + 0.5, 2.4, s.z + 0.5);
      g.add(hum);
      this.flicker.push({ light: hum, base: 14, seed: Math.random() * 10, teal: true });
    }

    // ---- props: GLB when present, else primitive fallback ----
    for (const p of plan.props || []) this.addProp(g, p);

    g.add(buildDressing(plan));

    // ---- lights: hemisphere + plan lights (cap 24 point lights) ----
    if (!this.hemi) {
      this.hemi = new THREE.HemisphereLight(0xabb9c4, 0x37302a, .65);
      this.scene.add(this.hemi);
    }
    const gel = this.theme ? SCHOOL_HUE[this.theme] : null;
    let count = 0;
    for (const L of plan.lights || []) {
      if (count >= 24) break;
      count++;
      const isBrazier = L.kind === "brazier";
      const color = L.kind === "screen" ? 0xc8f4ff : isBrazier ? 0xffb270 : gel ?? 0xffd9a0;
      const pt = new THREE.PointLight(color, isBrazier ? 18 : 10, isBrazier ? 11 : 9);
      pt.position.set(L.x, isBrazier ? 1.45 : 2.4, L.z);
      pt.visible=count<=LOCAL_LIGHT_LIMIT;
      this.localLights.push(pt);
      g.add(pt);
      if (isBrazier || L.kind === "screen") this.flicker.push({ light: pt, base: pt.intensity, seed: Math.random() * 10 });
    }
    // theme gel wash: one dim directional-tint light over the floor
    if (gel) {
      const wash = new THREE.PointLight(gel, 6, Math.max(plan.w, plan.h) * 1.2);
      wash.position.set(plan.w / 2, WALL_H - 0.2, plan.h / 2);
      g.add(wash);
    }
    this.dust = createDust(plan.rooms || []);
    g.add(this.dust.points);
    g.traverse(o => {
      if (o.isMesh && !o.material?.transparent) { o.castShadow = true; o.receiveShadow = true; }
    });
    Promise.allSettled(this.pendingProps).then(()=>{if(this.group!==g)return;batchStaticWorld(g);g.updateMatrixWorld(true);g.traverse(o=>{if(o.userData.staticBatch||o.isInstancedMesh)this.staticVisibility.push({mesh:o,bounds:new THREE.Box3().setFromObject(o)});});});
  }

  addCeilingBeams(g, r) {
    const metal = r.ceilTex === "tex_ceil_truss";
    const mat = surfaceMaterial(metal ? "tex_ceil_rivetmetal" : "tex_floor_plank", 1, 1,
      { color: metal ? 0x8b9296 : 0x796655, relief: .25, metalness: metal ? .35 : .025 });
    const alongX = r.w >= r.h;
    const span = alongX ? r.w : r.h, across = alongX ? r.h : r.w;
    const count = Math.max(1, Math.ceil(across / 2.2));
    const geometry = new THREE.BoxGeometry(alongX ? span : .15, .18, alongX ? .15 : span);
    const beams = new THREE.InstancedMesh(geometry,mat,count);
    const transform = new THREE.Matrix4();
    for (let i=0;i<count;i++) {
      const offset=(i+.5)*across/count;
      transform.makeTranslation(r.x+(alongX ? r.w/2 : offset),WALL_H-.09,r.z+(alongX ? offset : r.h/2));
      beams.setMatrixAt(i,transform);
    }
    beams.instanceMatrix.needsUpdate=true;g.add(beams);
    if(r.ceilTex==='tex_ceil_coffered'){
      const crossCount=Math.max(1,Math.ceil(span/2.2));
      const cross=new THREE.InstancedMesh(new THREE.BoxGeometry(alongX?.12:across,.12,alongX?across:.12),mat,crossCount);
      for(let i=0;i<crossCount;i++){
        const offset=(i+.5)*span/crossCount;
        transform.makeTranslation(r.x+(alongX?offset:r.w/2),WALL_H-.1,r.z+(alongX?r.h/2:offset));cross.setMatrixAt(i,transform);
      }cross.instanceMatrix.needsUpdate=true;g.add(cross);
    }
  }

  addVaultRibs(g, r) {
    const alongX = r.w <= r.h;
    const span = alongX ? r.w : r.h, across = alongX ? r.h : r.w;
    const count = Math.max(1, Math.ceil(across / 2.8)), segments = 12;
    const mat = surfaceMaterial("tex_wall_masonry", .25, .25, { color: 0xa4a196, relief: .5 });
    const ribs = new THREE.InstancedMesh(new THREE.CylinderGeometry(.075,.075,1,6),mat,count*segments);
    const transform = new THREE.Object3D(), up = new THREE.Vector3(0,1,0);
    const point = (t,offset) => new THREE.Vector3(r.x+(alongX ? t*span : offset),
      2.32+Math.sin(t*Math.PI)*.65,r.z+(alongX ? offset : t*span));
    for (let i=0;i<count;i++) for (let j=0;j<segments;j++) {
      const a=point(j/segments,(i+.5)*across/count), b=point((j+1)/segments,(i+.5)*across/count);
      const delta=b.clone().sub(a);
      transform.position.copy(a).add(b).multiplyScalar(.5);
      transform.quaternion.setFromUnitVectors(up,delta.clone().normalize());
      transform.scale.set(1,delta.length(),1);transform.updateMatrix();
      ribs.setMatrixAt(i*segments+j,transform.matrix);
    }
    ribs.instanceMatrix.needsUpdate=true;g.add(ribs);
  }

  // Stone jambs sit beside the original doorway; collision and door state stay sim-owned.
  addDoorframe(g, d) {
    g.add(buildStonePortal(d,this.plan.wallTex));
  }

  // Two instanced trim bands give exposed wall edges depth, with two draw calls.
  // Shallow face relief is cosmetic; the sim still owns the collision grid.
  addMasonryTrim(g, plan) {
    const faces = [];
    for (const [x, z] of plan.walls ?? []) for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = x + dx, nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= plan.w || nz >= plan.h || this.wallSet.has(nx + "," + nz)) continue;
      faces.push([x + .5 + dx * .51, z + .5 + dz * .51, dx ? Math.PI / 2 : 0]);
    }
    if (!faces.length) return;
    const material = surfaceMaterial(plan.wallTex || "tex_wall_masonry", 1, 1, { color: 0x938d7f, relief: .3 });
    const transform = new THREE.Object3D();
    for (const [height, y] of [[.16,.08],[.12,WALL_H - .06]]) {
      const band = new THREE.InstancedMesh(new THREE.BoxGeometry(1, height, .035), material, faces.length);
      for (let i = 0; i < faces.length; i++) {
        const [x, z, angle] = faces[i];
        transform.position.set(x, y, z); transform.rotation.y = angle;
        transform.updateMatrix(); band.setMatrixAt(i, transform.matrix);
      }
      band.instanceMatrix.needsUpdate = true;
      g.add(band);
    }
  }

  addProp(g, p) {
    const originalChildren = new Set(g.children);
    const tryGlb = (name, fallback) => {
      const fallbackChildren = g.children.filter(c => !originalChildren.has(c));
      this.pendingProps.push(getMesh(name).then((res) => {
        if (!res || this.group !== g) return;
        // only attach if this floor is still current (async guard)
        if (!this.plan) return;
        for (const child of fallbackChildren) { removeObject(g, child); }
        this.flicker = this.flicker.filter(f => !fallbackChildren.includes(f.mesh));
        const m = cloneMaterials(cloneSkinned(res.group));
        finishProp(m,p.kind);
        m.position.set(p.x, 0, p.z);
        m.rotation.y = p.rot || 0;
        m.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        g.add(m);
      }));
      fallback();
    };
    const at = (mesh) => { mesh.position.set(p.x, mesh.position.y, p.z); mesh.rotation.y = p.rot || 0; g.add(mesh); return mesh; };
    switch (p.kind) {
      case "brazier": {
        const b = at(new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.25, 0.9, 8),
          new THREE.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.8, metalness: 0.5 })));
        b.position.y = 0.45;
        const coals = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6),
          new THREE.MeshStandardMaterial({ color: 0x662200, emissive: 0xff6a1a, emissiveIntensity: 2.2 }));
        coals.position.set(p.x, 0.95, p.z); g.add(coals);
        this.flicker.push({ light: null, mesh: coals, base: 2.2, seed: Math.random() * 10, emissive: true });
        tryGlb("mesh_prop_brazier", () => {});
        const fire = createFire(p.x,p.z);
        g.add(fire.group); this.fires.push(fire);
        break;
      }
      case "crate": at(new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8),
        new THREE.MeshStandardMaterial({ map: getTexture("tex_floor_plank"), roughness: 0.9 }))).position.y = 0.4;
        tryGlb("mesh_prop_crate", () => {}); break;
      case "barrel": at(new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.9, 10),
        new THREE.MeshStandardMaterial({ color: 0x5a4028, roughness: 0.9 }))).position.y = 0.45;
        tryGlb("mesh_prop_barrel", () => {}); break;
      case "pillar": case "pillar_cracked":
        at(new THREE.Mesh(new THREE.BoxGeometry(0.9, WALL_H, 0.9),
          new THREE.MeshStandardMaterial({ map: getTexture("tex_wall_masonry"), roughness: 0.95 }))).position.y = WALL_H / 2;
        tryGlb(p.kind === "pillar" ? "mesh_prop_pillar" : "mesh_prop_pillar_cracked", () => {}); break;
      case "rubble": case "bonepile": {
        const m = at(new THREE.Mesh(new THREE.DodecahedronGeometry(0.4, 0),
          new THREE.MeshStandardMaterial({ color: p.kind === "bonepile" ? 0xcfc39a : 0x6a655c, roughness: 1 })));
        m.position.y = 0.2; m.scale.y = 0.5;
        tryGlb(p.kind === "rubble" ? "mesh_prop_rubble" : "mesh_prop_bonepile", () => {}); break;
      }
      case "skull": at(new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6),
        new THREE.MeshStandardMaterial({ color: 0xd8cfae, roughness: 0.8 }))).position.y = 0.12;
        tryGlb("mesh_prop_skull", () => {}); break;
      case "gravestone": {
        const m = at(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, 0.15),
          new THREE.MeshStandardMaterial({ color: 0x7a7a82, roughness: 0.9 })));
        m.position.y = 0.4; m.rotation.z = 0.12;
        tryGlb("mesh_prop_gravestone", () => {}); break;
      }
      case "banner": {
        const m = at(new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.6),
          new THREE.MeshStandardMaterial({ color: this.theme ? SCHOOL_HUE[this.theme] : 0x701515, roughness: 0.9, side: THREE.DoubleSide })));
        m.position.y = 1.9; break;
      }
      case "bookshelf": case "lectern": case "table": case "chair":
        at(new THREE.Mesh(new THREE.BoxGeometry(0.9, p.kind === "chair" ? 0.5 : 1.1, 0.6),
          new THREE.MeshStandardMaterial({ color: 0x4a3420, roughness: 0.9 }))).position.y = 0.5;
        tryGlb("mesh_prop_" + p.kind, () => {}); break;
      default: {
        // electronics era + unknowns: GLB first, tech-box fallback
        const isElec = p.kind.startsWith("elec_");
        const meshName = isElec ? "mesh_" + p.kind : "mesh_prop_" + p.kind;
        const fb = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.2, 0.5),
          new THREE.MeshStandardMaterial({
            color: 0x3a4a52, roughness: 0.5, metalness: 0.6,
            emissive: isElec ? 0xc8f4ff : 0x000000, emissiveIntensity: isElec ? 0.7 : 0,
          }));
        fb.position.y = 0.6;
        at(fb);
        tryGlb(meshName, () => {});
        break;
      }
    }
  }

  // sim owns door open state (owner ruling: E opens; some ajar; no locks) —
  // the client just swings the mesh toward whatever the snapshot says.
  syncDoors(snapDoors) {
    if (!snapDoors) return;
    const byCell = new Map(snapDoors.map((d) => [d.x + "," + d.z, d]));
    for (const d of this.doors) {
      const s = byCell.get(d.gx + "," + d.gz);
      if (s) d.simOpen = !!s.open;
    }
  }

  // per-frame: door swing toward sim state + brazier flicker (guide PART 6 formula)
  update(dt, t, playerPos) {
    if(playerPos&&this.staticVisibility?.length&&t-this.visibilityAt>.1){
      this.visibilityAt=t;const mask=visibleWorldTiles(this.plan.walls,this.plan.w,this.plan.h,playerPos);
      for(const {mesh,bounds} of this.staticVisibility)mesh.visible=boundsVisible(bounds,mask);
    }
    // Keep a fixed number of nearby lights active. Far-away braziers remain
    // visibly alight, while their zero-contribution light uniforms stay off GPU.
    if(playerPos && this.localLights.length>LOCAL_LIGHT_LIMIT){
      const nearest=[...this.localLights].sort((a,b)=>
        (a.position.x-playerPos[0])**2+(a.position.z-playerPos[2])**2-
        (b.position.x-playerPos[0])**2-(b.position.z-playerPos[2])**2);
      const active=new Set(nearest.slice(0,LOCAL_LIGHT_LIMIT));for(const light of this.localLights)light.visible=active.has(light);
    }
    for (const d of this.doors) {
      const target = d.simOpen === undefined
        ? (playerPos && Math.hypot(playerPos[0] - d.x, playerPos[2] - d.z) < 2.2 ? 1 : 0)
        : (d.simOpen ? 1 : 0);
      d.target = target;
      d.openT += Math.sign(d.target - d.openT) * Math.min(1, dt * 3) * (d.target === d.openT ? 0 : 1);
      d.openT = Math.max(0, Math.min(1, d.openT));
      d.mesh.rotation.y = d.openT * 1.9;
    }
    for (const fire of this.fires) {
      fire.material.uniforms.time.value = t;
      fire.group.scale.y = 1 + .06 * Math.sin(t*9 + fire.material.uniforms.seed.value);
    }
    if (this.dust) {
      const positions = this.dust.points.geometry.attributes.position;
      for (let i=0;i<this.dust.seeds.length;i++) {
        const seed=this.dust.seeds[i], j=i*3;
        positions.array[j]=this.dust.original[j]+Math.sin(t*.19+seed)*.08;
        positions.array[j+1]=this.dust.original[j+1]+Math.sin(t*.25+seed)*.1;
      }
      positions.needsUpdate=true;
    }
    for (const f of this.flicker) {
      const flicker = .045 * Math.sin(7 * t + f.seed) + .025 * Math.sin(13 * t + f.seed * 2.7);
      const n = f.base * (1 + flicker);
      if (f.light) f.light.intensity = Math.max(0.5, n);
      else if (f.mesh && f.emissive) f.mesh.material.emissiveIntensity = Math.max(0.6, f.base * (1 + flicker * 1.8));
    }
  }

  isWall(x, z) { return this.wallSet.has(Math.floor(x) + "," + Math.floor(z)); }

  // ---- minimap: opaque 640×360 panel (§4.5) ----
  renderMinimap(canvas, snap) {
    const ctx = canvas.getContext("2d");
    const W = canvas.width, H = canvas.height;
    // translucent by design (owner 2026-10-05) — the game stays visible and
    // playable behind the map
    ctx.clearRect(0, 0, W, H);
    if (!this.plan) return;
    const sx = W / this.plan.w, sz = H / this.plan.h;
    // discovered cells
    ctx.fillStyle = "rgba(42,42,48,0.55)";
    for (const [x, z] of snap?.map?.cells ?? []) ctx.fillRect(x * sx, z * sz, Math.ceil(sx), Math.ceil(sz));
    // walls dim — painted once per floor/size to an offscreen layer (P6: the
    // 10 Hz repaint used to re-split every wall key string)
    if (!this.mapWalls || this.mapWalls.plan !== this.plan || this.mapWalls.w !== W || this.mapWalls.h !== H) {
      const layer = document.createElement("canvas");
      layer.width = W; layer.height = H;
      const lc = layer.getContext("2d");
      lc.fillStyle = "rgba(17,17,20,0.75)";
      for (const [x, z] of this.plan.walls ?? []) lc.fillRect(x * sx, z * sz, Math.ceil(sx), Math.ceil(sz));
      this.mapWalls = { plan: this.plan, w: W, h: H, layer };
    }
    ctx.drawImage(this.mapWalls.layer, 0, 0);
    // doors: amber = closed (E opens), dark = open. Snapshot owns open state.
    for (const d of snap?.doors ?? this.plan.doors ?? []) {
      ctx.fillStyle = d.open ? "#0a0a0c" : "#c88a3a";
      ctx.fillRect(d.x * sx - 1, d.z * sz - 1, 4, 4);
    }
    // stairs gold
    if (this.plan.stairs) {
      ctx.fillStyle = "#ffd76a";
      ctx.fillRect(this.plan.stairs.x * sx - 2, this.plan.stairs.z * sz - 2, 6, 6);
    }
    // visible traps: school-colored ticks
    for (const t of snap?.traps ?? []) {
      ctx.fillStyle = "#" + (SCHOOL_HUE[t.school] ?? 0xff3333).toString(16).padStart(6, "0");
      ctx.fillRect(t.pos[0] * sx - 1, t.pos[2] * sz - 1, 4, 4);
    }
    // graves white
    for (const g of snap?.graves ?? []) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(g.pos[0] * sx - 2, g.pos[2] * sz - 2, 5, 5);
    }
    // party dots in picked colors (green fallback), foes red
    for (const p of snap?.players ?? []) {
      const c = p.color ?? null;
      ctx.fillStyle = c == null ? "#7fd75a" : "#" + c.toString(16).padStart(6, "0");
      ctx.beginPath(); ctx.arc(p.pos[0] * sx, p.pos[2] * sz, 5, 0, 7); ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = p.state === "dead" ? "#ff4444" : "#ffffff"; ctx.stroke();
      ctx.font = "bold 11px monospace"; ctx.fillStyle = "#ffffff"; ctx.textAlign = "center";
      ctx.fillText(String(p.name ?? "").slice(0, 10), p.pos[0] * sx, p.pos[2] * sz - 8);
    }
    ctx.fillStyle = "#ff4444";
    for (const f of snap?.foes ?? []) {
      if (f.hp > 0) ctx.fillRect(f.pos[0] * sx - 1, f.pos[2] * sz - 1, 3, 3);
    }
    // you: gold triangle pointing where you face (owner 2026-10-05)
    const y = snap?.you;
    if (y) {
      const px = y.pos[0] * sx, pz = y.pos[2] * sz;
      ctx.save();
      ctx.translate(px, pz);
      // map axes: +x right, +z down; facing = (sin yaw, cos yaw) → nose at
      // rotate(π − yaw) puts the triangle's tip exactly on the heading
      ctx.rotate(Math.PI - y.yaw);
      ctx.beginPath();
      ctx.moveTo(0, -8);   // nose
      ctx.lineTo(5.5, 7);
      ctx.lineTo(-5.5, 7);
      ctx.closePath();
      ctx.fillStyle = "#ffe9a8";
      ctx.strokeStyle = "#3a2a08";
      ctx.lineWidth = 1.5;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    // legend (bottom-left)
    const items = [["#ffe9a8", "you"], ["#7fd75a", "ally"], ["#ff4444", "foe"], ["#ffd76a", "stairs"], ["#c88a3a", "door"], ["#ff8833", "trap"], ["#ffffff", "grave"]];
    ctx.font = "11px monospace"; ctx.textAlign = "left";
    const lw = 62, lh = 15, x0 = 8, y0 = H - 8 - items.length * lh;
    ctx.fillStyle = "rgba(0,0,0,0.55)"; ctx.fillRect(x0 - 4, y0 - 4, lw + 8, items.length * lh + 6);
    items.forEach(([c, label], i) => {
      ctx.fillStyle = c; ctx.fillRect(x0, y0 + i * lh + 2, 8, 8);
      ctx.fillStyle = "#ddd"; ctx.fillText(label, x0 + 14, y0 + i * lh + 10);
    });
  }
}

export default WorldRenderer;
