// client/render/stairs.js — a real staircase (owner 2026-10-05: stairs were one big box).
// Eight rising treads within roughly one cell, climbing toward the nearest wall so
// they read as going up into the masonry; a glowing top tread marks the ascent.
import * as THREE from "three";

const STEPS = 8, RUN = 0.22, RISE = 0.2, WIDTH = 1.6;

// direction of the climb: toward a wall if one is close, else +z
function climbDir(st, isWall) {
  const dirs = [[0, 1], [0, -1], [1, 0], [-1, 0]];
  let best = dirs[0], bestScore = -1;
  for (const [dx, dz] of dirs) {
    let score = 0;
    for (let k = 1; k <= 3; k++) { if (isWall(st.x + dx * k, st.z + dz * k)) { score = 4 - k; break; } }
    if (score > bestScore) { bestScore = score; best = [dx, dz]; }
  }
  return best;
}

export function buildStairs(st, isWall, material) {
  const g = new THREE.Group();
  const total = STEPS * RUN;
  for (let i = 0; i < STEPS; i++) {
    const h = (i + 1) * RISE;
    const last = i === STEPS - 1;
    const m = last ? material.clone() : material;
    if (last) { m.emissiveIntensity = 0.6; }
    const tread = new THREE.Mesh(new THREE.BoxGeometry(WIDTH, h, RUN), m);
    tread.position.set(0, h / 2, -total / 2 + RUN / 2 + i * RUN);
    g.add(tread);
  }
  const [dx, dz] = climbDir(st, isWall);
  g.rotation.y = Math.atan2(dx, dz);
  g.position.set(st.x + 0.5, 0, st.z + 0.5);
  return g;
}
