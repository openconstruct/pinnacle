// The hand bone's +Y runs wrist-to-fingers. Weapon art points down -Z,
// so keep the blade transverse to that axis instead of driving it up the arm.
export function mountCrewWeapon(held, melee) {
  held.scale.setScalar(melee?.65:.42);
  held.rotation.set(melee?.45:0,0,0);
  held.position.set(0,.038,melee?-.045:0);
  return held;
}
