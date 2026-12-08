# Pinnacle Blender workshop

Blender **4.5.14 LTS** is installed at `/home/jerr/.local/share/blender/blender-4.5.14-linux-x64`, with `/home/jerr/.local/bin/blender` and a desktop menu entry. Official download: https://mirror.blender.org/release/Blender4.5/blender-4.5.14-linux-x64.tar.xz . SHA256 was verified against the official release checksum: `9ba871ff2ecd36526b77432745980b7e6664ecd0c7ca11c48849073dcfe06da3`.

`pinnacle-workshop.blend` contains the 30 modeled prop, weapon, shield, and hand assets laid out for editing. The animal `*-rig.blend` files contain the rebuilt rat, fox, jackal, wolf, dog, cat, jaguar, tiger, bat, spider, scorpion, ant, giant beetle, newt, gecko, and iguana, with actual vertex weights and separate NLA clips named idle/walk/attack/hit/death. Six additional human/elf/dwarf robes/pants source files contain layered crew bodies, modeled exposed heads, articulated hands, boots and armor. All 22 rigs retain the game clips. Hands include open and cast morph targets, used by the real viewmodel. Existing aim, swing, block and facing laws remain in the client.

Rebuild from the project root:

```sh
blender -b -t 4 --python tools/artbuild/build_assets.py
blender -b -t 4 --python tools/artbuild/build_creatures.py
blender -b -t 4 --python tools/artbuild/adopt_canids.py
blender -b -t 4 --python tools/artbuild/build_bestiary.py
blender -b -t 4 --python tools/artbuild/build_remaining_animals.py
python3 tools/artbuild/crop_makehuman_skin.py
blender -b -t 4 --python tools/artbuild/build_characters.py
python3 tools/artbuild/build_microtextures.py
node tools/blender-asset-regressions.mjs
```

GLBs export under the original manifest filenames, with Y-up meters, no runtime Blender requirement, and no Draco decoder dependency. Material UVs and color attributes are authored in Blender; the renderer supplies cached local PBR maps. Sources for downloaded maps remain in `art/pbr/SOURCES.md`. Most new model geometry and skin microrelief are authored locally in these reproducible scripts. Fox/jackal/wolf/dog adapt the Khronos Fox reference: PixelMannen model (CC0), tomkranis rig/animation (CC BY 4.0), AsoboStudio/scurest conversion (CC BY 4.0). Retain `references/Fox-LICENSE.md` with distributions. `adopt_canids.py` must run after `build_creatures.py`; it adds smooth surfaces, breed proportions and rigged eyes/nose. The new coat bitmap and its exact built-in imagegen prompt/usage notes are `art/tex/tex_canid_coat.png` and `art/tex/tex_canid_coat.prompt.md`. The shared fur bitmap was made with the built-in imagegen tool; its exact prompt and application details are in `art/tex/tex_fur_detail.prompt.md`.

Workshop GLBs use at most two materials, 180–3,752 triangles and 17–376 KB per asset. Rebuilt animals use 4,656–15,000 triangles and five animation clips, with 4–25 bones. Original quadruped rigs have 15 bones, including lower legs and paws; the four adapted canids retain 24 bones. Arthropod/reptile/bat source footprints preserve the earlier species sizes; the existing runtime variant/20% scaling remains in force. These deliberately exceed the old tiny-animal/prop budgets in the initial manifest to meet the requested visual upgrade. They are a step toward the console-era target; the remaining animal and electronic models still need the same level of treatment. Crew bodies use 17,772–19,956 triangles and 14 joints, preserve the original racial heights and +Z front, and have seven authored material groups. Creature fur uses continuous triplanar color and surface-gradient relief instead of the earlier face-projected UV seams. The renderer uses half-resolution SSAO and four nearest room lights, plus the existing player/landmark lights. Foes hidden behind wall cells are conservatively culled using their visual bounds; nearby foes, open sightlines and elevated cameras remain visible.

Original GLBs and renderer snapshots before this pass are in `.design-backup/blender-pass/`. Restore specific originals there if needed. After editing exports, increment the asset revision in `client/render/assets.js` so browser media caching cannot retain old meshes.

The humanoid revision imports the CC0 MakeHuman head/neck and authored face UVs instead of rounding procedural skulls. Skin reference images and original license metadata are retained under `references/`; see [MakeHuman-SOURCES.md](references/MakeHuman-SOURCES.md). Fighters now use curved breastplates with rolled edges and surface relief. Traders clone the race-correct robed body and play its idle clip. All six editable rigs and GLBs preserve the 14-joint, five-clip contract.

Production rendering targets 60 fps with conservative static-world visibility, spatial geometry batches, one lantern shadow update per frame and adaptive internal resolution. AO remains half resolution, bloom bright-pass quarter resolution, and grading shares OutputPass. All geometry/effect stages remain active; native HUD/output resolution is unchanged. The exact benchmark procedure and measurements are in `VISUAL-UPDATE.md`.


The remaining-animal builder replaces all thirteen legacy animal bases: centipede, snake, raven, horse, monkey, cobra, crocodile, bee, ape, jellyfish, piranha, shark and eel. They contain 3,844–12,856 triangles and 4–53 joints, with normalized skin weights and the five required clips. Connected horse/primate/crocodile surfaces use distance-blended skinning; birds have layered modeled flight feathers; serpents have continuous skins across twelve spine bones. Original geometry is authored locally. The current primate revision uses original fused simian head geometry, a projecting muzzle, broad nasal pad, heavy brow, lateral ears and small recessed eyes. It replaces the prior adapted human head. Apes add opaque shoulder/cheek fur locks. No new face photographs or generated images were added for this pass. Existing fur microdetail is reused for mammalian surfaces. Footprint targets measured from the original exports are saved in `references/legacy-animal-footprints.json`, so the builder can reproduce them without the rollback directory. Original exports remain recoverable under `.design-backup/animal-crowd-book-pass/meshes/`. Runtime variant/shrink rules remain in effect. Editable files are `<species>-rig.blend`; counts are in `remaining-animal-manifest.json`.

The animal polish revision coordinates upper/lower limb return strokes, adds modest body/head counter-motion, and phases arthropod legs along the body. Connected sculpts blend up to four joint influences. The runtime uses bounded two-action transitions; `node tools/creature-animation-regressions.mjs` checks continuity, interruption limits, repeated attacks and held death poses.

The surface revision corrects the crocodile body/digits/tail material to anatomical scales. Eye sockets use facial skin rather than fur. The renderer preserves the shared fur texture's linear-color variation and uses metric surface derivatives for relief; original pigment still comes from the mesh. Reptile scale relief uses a filtered bind-pose pattern; shark/eel use a finer, smoother finish. No additional image assets or texture fetches were added to the fur path.

2026-10-13 crew refinement: six rig sources now omit detached brow tubes, preserve a smooth elf cranium while shaping the pinna, compress lower clavicle vertices into the collar envelope, and fuse dwarf beard locks into an opaque fur mass. Dwarf exports have eight materials (one dedicated hair surface), other crew seven. Largest export: dwarf pants 19,923 triangles, 14 bones, five gameplay clips. Runtime blink/gaze and stable identity changes are in `client/render/character-expression.js` and `character-identity.js`; cached model geometry is preserved.


2026-10-13 uncovered-head revision removes every cowl, leather coif and bound hood edge from all six crew models. Players, foes and traders share these exports. Head identities now add small cropped-hair crown volume at load time, curved hairlines that wrap around the temples/back, bare ears, and warm/dark/light hair tones. Bald identities remain bare. Dwarf beard locks follow the chin and rise along the jaw rather than flaring into square wings; the fused surface uses about 900 triangles. Current crew exports: 16,332–19,500 triangles, 14 bones, five clips, seven material slots (eight for dwarf beard). All editable rigs have been rebuilt; previous builder and renderer are in `.design-backup/uncovered-head-pass/`.


2026-10-13 creature-detail revision: `tools/artbuild/reptile_sculpt.py` supplies original connected newt/gecko/iguana anatomy to the bestiary builder. Cubic muzzle/neck/trunk/tail sections and fused limb roots replace the former disconnected ellipsoids and tail cylinders. The neck, limb roots, tail and crest use normalized blended joint weights. Newts use smooth moist skin and a warm underside; geckos use mottled pigment, fine scale relief, pads and a fuller tail; iguanas have a fitted crest, folded dewlap, cheek scale and slender hooked claws. Surface-projected lids, mouth lines and flat nostril patches stay fitted to the sculpt; shallow corneal caps replace protruding eyeballs. These are original fantasy-creature models, not scientific reconstructions. Image searches served only as shape/color references; no reference images or new third-party media were copied into the game.

Rebuild just these models:

```sh
blender -b -t 4 --python tools/artbuild/build_bestiary.py -- newt gecko iguana
node tools/reptile-detail-regressions.mjs
```

Other bestiary records/exports are retained during a partial build. Newt: 9,224 triangles; gecko: 11,312; iguana: 10,792. Each has two material batches, 14 joints and five named clips, with the established species footprint. Walking/collapse bake ground contact; breathing uses world-up translation converted into bone-local space. Review production rigs/materials in `/client/render/reptile-check.html`, dungeon lighting in the details fixture, or the added reptile crowd option in the pipeline fixture. Original sources/exports remain in `.design-backup/reptile-detail-pass/`.


2026-10-13 angular-head correction: replaced the three elliptical head sections with beveled anatomical profiles: broad skull roofs, sloping temples, cheek planes and flatter mandibles, tapered into a shallow bowed nasal plate. Reduced the domed forehead/muzzle volume and sculpted the orbit, brow and nasal bridge into the connected skin. Preserve organic neck/body/tail sections. Sculpt positions/normals are frozen before deformation to avoid feedback spikes. Eyes use averaged pre-sculpt normals with a directional surface projection for stable cornea/lid placement inside the new sockets. Finer lid/pupil geometry removes visible close-up facets. Current exports: newt 9,800, gecko 11,888, iguana 11,368 triangles; two finishes, 14 joints and five clips each. Original rounder heads/source rigs are retained in `.design-backup/angular-creature-head-pass/`.

The isolated creature gallery now includes front/profile/three-quarter angles and an untextured skin view to inspect actual skull geometry, with bounds-based camera fitting. Production skin shading was retained; the new angular silhouette is mesh geometry. Proof files start with `art/previews/angular-creature-heads-`.


2026-10-13 mammal revision: `tools/artbuild/feline_sculpt.py` supplies original connected cat/jaguar/tiger sculpts to `build_creatures.py`. Muscular shoulders, tucked abdomen, limbs, wrists, broad paws and toes share one remeshed surface with normalized blended joint weights. Faces have short nasal bridges, paired whisker pads, mandibles, inset corneal caps, fitted lids, small triangular noses/nostrils/philtrums and shaped ear cups; domestic cats have pointed ears, big cats rounder tips. Tiger cheek ruff locks are closed opaque geometry. Tails use smooth cubic sections. Original source dimensions are retained in `references/feline-dimensions.json` and verified against the actual exports.

Each feline still has two material batches, 15 joints and idle/walk/attack/hit/death. Detail UV.x stores roughness for glossy eyes/nose and matte ears/whiskers in one finish. Do not apply a texture transform to these packed detail UVs. Material extras retain source dimensions/rest scale for bind-space coat markings. `client/render/feline-coat.js` supplies filtered tiger/tabby stripes and triplanar jaguar rosettes/dots, retaining the existing fur bitmap and surface relief. No new texture files, downloaded models or dependencies. Bake fallbacks retain vertex pigmentation. Final triangle counts: cat 13,098, jaguar 13,100, tiger 13,148, below the previous 13,632 each.

Partial rebuild preserves other creature records, including the licensed canids:

```sh
blender -b -t 4 --python tools/artbuild/build_creatures.py -- cat jaguar tiger
node tools/feline-detail-regressions.mjs
```

Review production rigs/materials in `/client/render/mammal-check.html`, production dungeon lighting in the details fixture, and the matching Felines crowd in the pipeline fixture. Original source/GLBs/renderer files are in `.design-backup/feline-detail-pass/`.
