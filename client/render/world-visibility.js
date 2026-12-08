// A conservative panoramic visibility mask for static dungeon batches. A padded
// ring around every ray keeps doorway edges and small camera moves visible.
export function visibleWorldTiles(walls,w,h,pos,cellSize=4){
  const cols=Math.ceil(w/cellSize),rows=Math.ceil(h/cellSize),mask=new Uint8Array(cols*rows),rock=new Uint8Array(w*h);
  for(const [x,z] of walls)rock[z*w+x]=1;
  const mark=(x,z)=>{const cx=Math.floor(x/cellSize),cz=Math.floor(z/cellSize);if(cx>=0&&cz>=0&&cx<cols&&cz<rows)mask[cz*cols+cx]=1;};
  if(pos[1]>2.9){mask.fill(1);return {mask,cols,rows,cellSize};}
  const distance=Math.hypot(w,h);
  for(let i=0;i<1024;i++){
    const angle=i*Math.PI*2/1024,dx=Math.sin(angle)*.25,dz=Math.cos(angle)*.25;let x=pos[0],z=pos[2];
    for(let step=0;step<distance*4;step++){
      const gx=Math.floor(x),gz=Math.floor(z);if(gx<0||gz<0||gx>=w||gz>=h)break;
      mark(gx,gz);if(rock[gz*w+gx])break;x+=dx;z+=dz;
    }
  }
  const expanded=mask.slice();for(let z=0;z<rows;z++)for(let x=0;x<cols;x++)if(mask[z*cols+x])
    for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++)if(x+dx>=0&&z+dz>=0&&x+dx<cols&&z+dz<rows)expanded[(z+dz)*cols+x+dx]=1;
  return {mask:expanded,cols,rows,cellSize};
}
export function boundsVisible(bounds,visibility){
  const {mask,cols,rows,cellSize}=visibility;
  for(let z=Math.max(0,Math.floor(bounds.min.z/cellSize));z<=Math.min(rows-1,Math.floor(bounds.max.z/cellSize));z++)
    for(let x=Math.max(0,Math.floor(bounds.min.x/cellSize));x<=Math.min(cols-1,Math.floor(bounds.max.x/cellSize));x++)if(mask[z*cols+x])return true;
  return false;
}
