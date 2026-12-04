# Realistic koi model credits

## Koi Fish

- Title: **Koi Fish**
- Author: **Mint** (mint.gg)
- License: **CC0 1.0 Universal** (public domain)
  - https://creativecommons.org/publicdomain/zero/1.0/
- Source: https://mint.gg/free-3d-models/koi-fish
- Download URL: https://cdn.mint.gg/owned-artifacts/f6bd878c01f6bab0409ed1e839d77287ed1e6f27381259eb8f7b6be2c2584e9e
- Local file: `assets/models/fish-real/koi-mint.glb`
- Downloaded: 2026-12-04
- SHA-256: `d09eb96d4fd0385b874ba7f5c8e200a01a764b1721276f132224cc0747beb5c6`

### Model facts

- glTF 2.0 binary (GLB), 1,584,780 bytes (1.5 MB)
- 18,828 triangles, 12,884 vertices, one mesh, one material
- 3 embedded 2048x2048 JPEG textures: base colour, ORM (occlusion/roughness/metallic), normal
- Static: no rig, no skin, no animation clips
- Imported bounds: 1.17 (X) x 1.16 (Y) x 1.91 (Z) model units
- Model space: **+Z is the head**, +Y is up. The model is converted to ~0.34-0.44 m and recentred at load time.
- Style: realistic textured koi (showa-style orange/white/black).

### Modifications in `src/fish-real.js`

- Recentred from the mesh bounding box and scaled per fish (0.34-0.44 m total length).
- Cloned six times; each clone gets a cloned PBR material with one of three subtle colour grades (near-neutral tints that keep the original diffuse pattern intact).
- Metalness forced to 0 and roughness left to the ORM texture.
- Added a vertex-shader travelling body wave (zero at the head, increasing at the tail) plus small vertical flex, because the source model is static. The geometry and textures are otherwise unmodified.
- Fish are positioned at the pond surface with their patterned back just above the waterline, matching the existing pond's shallow visual water depth.

The source model is CC0, so attribution is not required; it is included here anyway.
