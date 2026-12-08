// Cached GLB geometry/materials and textures are shared; generated resources are owned.
export function disposeObject(root) {
  if (!root) return;
  const geometries=new Set(), materials=new Set(), textures=new Set(), skeletons=new Set(),instances=new Set();
  root.traverse(o=>{
    if(o.geometry && !o.geometry.userData?.sharedAsset)geometries.add(o.geometry);
    if(o.skeleton)skeletons.add(o.skeleton);
    if(o.isInstancedMesh)instances.add(o);
    for(const m of (Array.isArray(o.material)?o.material:[o.material])){
      if(!m || m.userData?.sharedAsset)continue;materials.add(m);
      for(const value of Object.values(m))if(value?.isTexture && !value.userData?.sharedAsset)textures.add(value);
    }
  });
  for(const s of skeletons)s.dispose();for(const o of instances)o.dispose();for(const g of geometries)g.dispose();for(const m of materials)m.dispose();for(const t of textures)t.dispose();
}
export function removeObject(parent,root){parent.remove(root);disposeObject(root);}
export function cloneMaterials(root){root.traverse(o=>{if(o.material){const copy=m=>{const c=m.clone();c.userData={...c.userData,sharedAsset:false};return c;};o.material=Array.isArray(o.material)?o.material.map(copy):copy(o.material);}});return root;}
