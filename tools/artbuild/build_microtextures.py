"""Deterministic, locally authored grayscale microrelief sources (not baked lighting)."""
from pathlib import Path
from PIL import Image
import math, random
root=Path(__file__).resolve().parents[2]
rng=random.Random(7777)
for kind in ['fur','skin']:
    image=Image.new('RGB',(256,256)); pixels=image.load()
    for y in range(256):
        for x in range(256):
            value=(128+12*math.sin(x*.77+4*math.sin(y*.041))+6*math.sin(x*1.93+y*.013)+rng.uniform(-6,6)) if kind=='fur' else (128+rng.uniform(-9,9)+3*math.sin(x*.18)*math.sin(y*.20))
            n=max(0,min(255,round(value)));pixels[x,y]=(n,n,n)
    image.save(root/'art/tex'/('tex_workshop_'+kind+'.png'))
