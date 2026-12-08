// Conservative 2D occlusion for ground/flying foes beneath the sealed 3 m ceilings.
// Camera frustum culling still handles off-screen meshes. Test five footprint rays
// so a center behind a wall does not hide a creature peeking around its edge.
export function clearSight(walls,from,to){
 const dx=to[0]-from[0],dz=to[2]-from[2],length=Math.hypot(dx,dz);
 if(length<1)return true;
 const steps=Math.ceil(length/.24);
 for(let i=1;i<steps;i++){const u=i/steps;if(walls.has(`${Math.floor(from[0]+dx*u)},${Math.floor(from[2]+dz*u)}`))return false;}
 return true;
}
export function foeVisible(walls,camera,pos,radius=.9){
 if(!camera||!walls?.size||Math.hypot(pos[0]-camera[0],pos[2]-camera[2])<2+radius)return true;
 // Do not apply ground-grid occlusion when the eye is above the wall tops.
 if(camera[1]>2.9)return true;
 if(clearSight(walls,camera,pos))return true;
 for(const [dx,dz] of [[radius,0],[-radius,0],[0,radius],[0,-radius]])if(clearSight(walls,camera,[pos[0]+dx,pos[1],pos[2]+dz]))return true;
 return false;
}
