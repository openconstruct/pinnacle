// Height in model units, derivatives in view-space units. Retaining the length
// of the position derivatives makes relief independent of pixel density.
export const SURFACE_RELIEF_GLSL = `
vec3 surfaceRelief(vec3 n, vec3 position, float height, float direction) {
  vec3 dx = dFdx(position), dy = dFdy(position);
  vec3 r1 = cross(dy, n), r2 = cross(n, dx);
  float determinant = dot(dx, r1) * direction;
  vec3 gradient = sign(determinant) * (dFdx(height)*r1 + dFdy(height)*r2)
    / max(abs(determinant), 1e-12);
  // Bound grazing-angle slopes to prevent tiny highlights from sparkling.
  gradient *= min(1., .75 / max(length(gradient), 1e-6));
  return normalize(n-gradient);
}
`;

export function addSurfaceRelief(shader, heightExpression) {
  // faceDirection belongs to main(), so pass it explicitly to the helper.
  shader.fragmentShader = SURFACE_RELIEF_GLSL + shader.fragmentShader;
  shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>',
    `#include <normal_fragment_maps>\nnormal=surfaceRelief(normal,-vViewPosition,${heightExpression},faceDirection);`);
}
