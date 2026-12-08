# Canid coat atlas

Created with the built-in imagegen tool from the Khronos Fox UV color atlas, extracted without modification from the downloaded GLB. The original UV/pigment masks remain in the model; the renderer uses this new atlas for coat detail, preserving the original island/marking boundaries. Species desaturation and tint are applied in the shader.

Prompt:

Use case: precise-object-edit. Asset type: game character UV diffuse texture atlas. Image 1 is the exact edit target / UV layout template. Keep the square canvas and EVERY island silhouette, position, scale, border and eye/nose marking unchanged. Paint ONLY the flat colored regions with realistic finely clumped fox fur suitable for painterly realism in a PS3-era dungeon game. Burnt tawny russet orange coat, charcoal brown lower legs and ear interiors, warm ivory underfur and tail tip. Rich individual short guard hairs, subtle natural coat mottling and fiber direction following each flat UV island. The atlas must remain a FLAT UNLIT albedo surface: no lighting gradients, no cast shadows, no ambient shadow painting, no bevel highlights. Maintain the existing dark olive empty space between all islands. Do not draw an animal, an illustration, a rendered 3D model, labels, text or symbols. Preserve all island edges exactly: this image will wrap the existing mesh. Opaque square output.

Source credits: PixelMannen (model, CC0); tomkranis (rig/animation, CC BY 4.0); AsoboStudio/scurest (glTF conversion, CC BY 4.0). See `art/source/references/Fox-LICENSE.md` and https://raw.githubusercontent.com/KhronosGroup/glTF-Sample-Assets/main/Models/Fox/README.md .
