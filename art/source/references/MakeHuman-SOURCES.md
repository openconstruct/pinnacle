# MakeHuman reference assets used by Pinnacle

Authored head/neck topology and UVs: [MakeHuman hm08 base OBJ](https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/3dobjs/base.obj). Local copy: `makehuman-base.obj`.

Face pigment: `young_lightskinned_male_diffuse.png` and `middleage_lightskinned_male_diffuse.png`, from the [official MakeHuman system assets pack](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html). The source page lists these system skins as **CC0**. Exact archive: https://files2.makehumancommunity.org/asset_packs/makehuman_system_assets/makehuman_system_assets_cc0.zip . Only these two PNGs and their accompanying `.mhmat` metadata were fetched using HTTP ranges; ZIP entries were checked against their CRC32 and uncompressed sizes.

The original OBJ and both original `.mhmat` files explicitly record their September 2020 CC0 release and Data Collection AB, Joel Palmius and Jonas Hauquier as the copyright holders at release. The complete CC0 legal text is retained in `MakeHuman-LICENSE.ASSETS.md`. These are model/texture references; MakeHuman software was not installed or executed.

`tools/artbuild/crop_makehuman_skin.py` creates the local 1K atlases and UV rectangle. `build_characters.py` imports the authored facial quads and UVs, adjusts race proportions, adds properly fitted eyes, and binds the head to the existing crew rig. Human/dwarf bodies use the mature skin; elves use the younger skin. The GLBs embed their face image, so runtime has no external asset dependency. Garments, armor, hands, rigs and game clips are authored locally.

The remaining-animal pass also adapts the base head topology for monkey/ape faces: wider facial proportions, shortened nose, protruding lower face, sloped forehead and reduced polygon density. These use original vertex colors, not the supplied human face pigment maps. Their body geometry, rig and animation are original local work. The retained CC0 attribution/license declarations apply to the reused topology.

The subsequent animal-polish revision replaces those adapted primate heads with original procedural simian topology in `build_remaining_animals.py`. The current ape/monkey exports no longer contain MakeHuman head geometry; the six crew bodies still do. The attribution above remains for those bodies and retained historical sources.
