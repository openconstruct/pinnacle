"""Retain authored MakeHuman face UVs while loading only head-sized atlases."""
from pathlib import Path
import json,math
from PIL import Image
root=Path(__file__).resolve().parents[2];refs=root/'art/source/references'
verts=[];uvs=[];faces=[];group=''
for line in (refs/'makehuman-base.obj').read_text().splitlines():
 if line.startswith('v '):verts.append(tuple(map(float,line.split()[1:4])))
 elif line.startswith('vt '):uvs.append(tuple(map(float,line.split()[1:3])))
 elif line.startswith('g '):group=line[2:]
 elif line.startswith('f ') and group=='body':
  face=[tuple(int(n)-1 for n in p.split('/')[:2]) for p in line.split()[1:]]
  if min(verts[p[0]][1] for p in face)>5.55:faces.extend(uvs[p[1]] for p in face)
image=Image.open(refs/'young_lightskinned_male_diffuse.png');w,h=image.size
x0=max(0,math.floor(min(p[0] for p in faces)*w)-2);x1=min(w,math.ceil(max(p[0] for p in faces)*w)+2)
y0=max(0,math.floor((1-max(p[1] for p in faces))*h)-2);y1=min(h,math.ceil((1-min(p[1] for p in faces))*h)+2)
rect=[x0/w,1-y1/h,x1/w,1-y0/h];(refs/'face-uv-rect.json').write_text(json.dumps(rect))
for age,source in [('young','young_lightskinned_male_diffuse.png'),('middle','middleage_lightskinned_male_diffuse.png')]:
 image=Image.open(refs/source).convert('RGB');assert image.size==(w,h)
 image.crop((x0,y0,x1,y1)).resize((1024,1024),Image.Resampling.LANCZOS).save(root/'art/tex'/f'tex_face_{age}.png')
print('Head UV crop:',rect,'source size',w,h)
