// Shared movement and collision rules for the authority and client prediction.
import { BAL } from "../balance.js";
import { moveSpeed } from "./rules.js";
import {playerFoeBlock} from './foe-crowd.js';

export function movementIntent(move) {
  if (!Array.isArray(move)) return [0, 0];
  const x = Number.isFinite(move[0]) ? move[0] : 0;
  const zValue = move.length >= 3 ? move[2] : move[1];
  const z = Number.isFinite(zValue) ? zValue : 0;
  const length = Math.max(1, Math.hypot(x, z));
  return [x / length, z / length];
}

export function wallBlock(floor, x, z) {
  if (!floor) return false;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return true;
  if (x < 0.4 || z < 0.4 || x > floor.w - 0.4 || z > floor.h - 0.4) return true;
  const key = Math.floor(x) + "," + Math.floor(z);
  return floor.wallSet.has(key) || !!(floor.doorMap.get(key) && !floor.doorMap.get(key).open);
}

export function stepMovement(p, floor, dt) {
  const statuses = p.statuses ?? [];
  const locked = p.state !== "alive" || (p.trapT ?? 0) > 0 || statuses.some(s => s.id === "stunned" || s.id === "rooted");
  if (p.trapT > 0) p.trapT = Math.max(0, p.trapT - dt);
  const slow = statuses.find(s => s.id === "slowed")?.power ?? 0;
  const speed = locked ? 0 : moveSpeed(p.ch ?? p, p.crouch)
    * (statuses.some(s => s.id === "haste") ? 1.35 : 1) * Math.max(0, 1 - slow);
  const [mx, mz] = p.moveIntent;
  const wx = Math.sin(p.yaw) * -mz - Math.cos(p.yaw) * mx;
  const wz = Math.cos(p.yaw) * -mz + Math.sin(p.yaw) * mx;
  // Substeps prevent high-level speed or malicious inputs from tunneling through walls.
  // The LEADING edge (center ± body radius along the move) must stay out of
  // walls, so the camera (near plane 0.05 m) can't press into a wall face and
  // see through it (review 2026-10-05 #11). Testing only the leading side means
  // a body already inside the band can always move away — never stuck.
  const r = BAL.movement.radius;
  const steps = Math.max(1, Math.ceil(speed * dt / 0.2));
  for (let i = 0; i < steps; i++) {
    const sx = wx * speed * dt / steps, sz = wz * speed * dt / steps;
    const nx = p.x + sx, nz = p.z + sz;
    if (sx && !wallBlock(floor, nx + Math.sign(sx) * r, p.z) && !playerFoeBlock(floor,p,nx,p.z)) p.x = nx;
    if (sz && !wallBlock(floor, p.x, nz + Math.sign(sz) * r) && !playerFoeBlock(floor,p,p.x,nz)) p.z = nz;
  }
  p.y = Math.max(0, p.y + (p.vy ?? 0) * dt);
  p.vy = (p.vy ?? 0) - BAL.movement.gravity * dt;
  if (p.y <= 0) p.vy = 0;
}
