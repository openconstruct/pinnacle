// Pure geometry data: exposed wall faces, continuous world-space UVs and a
// gentle contact-darkening band. The simulation's cell boundaries are exact.
export function wallSurfaceData(walls, width, depth, height = 3, tileWidth = 2.2, tileHeight = 1.1) {
  const occupied = new Set(walls.map(([x,z]) => `${x},${z}`));
  const positions = [], normals = [], uvs = [], colors = [];
  const levels = [0, .3, height - .35, height], shades = [.52, .98, .98, .64];
  const directions = [[1,0],[-1,0],[0,1],[0,-1]];
  for (const [x,z] of walls) for (const [dx,dz] of directions) {
    const nx=x+dx, nz=z+dz;
    if (nx<0 || nz<0 || nx>=width || nz>=depth || occupied.has(`${nx},${nz}`)) continue;
    const [a,b] = dx===1 ? [[x+1,z+1],[x+1,z]] : dx===-1 ? [[x,z],[x,z+1]]
      : dz===1 ? [[x,z+1],[x+1,z+1]] : [[x+1,z],[x,z]];
    const u = ([px,pz]) => (dx ? -dx*pz : dz*px)/tileWidth;
    for (let row=0;row<3;row++) {
      const vertices = [[a,levels[row],shades[row]], [b,levels[row],shades[row]],
        [b,levels[row+1],shades[row+1]], [a,levels[row+1],shades[row+1]]];
      for (const i of [0,1,2,0,2,3]) {
        const [point,y,shade]=vertices[i];
        positions.push(point[0],y,point[1]); normals.push(dx,0,dz);
        uvs.push(u(point),y/tileHeight); colors.push(shade,shade,shade);
      }
    }
  }
  return {positions,normals,uvs,colors};
}
