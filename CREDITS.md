# Credits / 资源署名

本项目包含第三方 3D 模型、贴图与库。所有资源均保留原作者署名；如修改过模型，会单独注明。

## 3D models

### realistic panda (sitting)

- Author: Akiko.Tomiyoshi
- Source: https://sketchfab.com/3d-models/realistic-pandasitting-15a85ff13ce242318af466c9a1caadde
- License: CC BY 4.0 — attribution required, commercial use allowed
- Local file: `assets/models/panda.glb`
- Modified: converted from Sketchfab's specular/glossiness material to metallic-roughness so three.js renders the texture correctly; material response tuned for the scene's daylight.

### Medium Poly Monkey Animal

- Author: iRahulRajput
- Source: https://sketchfab.com/3d-models/medium-poly-monkey-animal-3d-model-free-ecce14d37e1648a49da3e7aede028889
- License: CC BY — see the model page for the exact version
- Local file: `assets/models/monkey.glb`
- Modified: material response tuned for the scene; the model is rotated in code to match the scene's forward axis.

### CC0 Timber Bamboo, Phyllostachys reticulata

- Authors: ffish.asia / floraZia.com
- Source: https://sketchfab.com/3d-models/cc0-timber-bamboo-phyllostachys-reticulata-30165f27b4164481baf475bc9b664518
- License: CC0 1.0 — public domain, no attribution required (credited anyway)
- Local file: `assets/models/bamboo.glb`
- Modified: decimated from about 1.97M triangles to about 83k triangles with Blender, keeping the 1K texture set; used as a single hero bamboo.

## Textures

All environment textures are from [ambientCG](https://ambientcg.com/) and released under CC0:

- PavingStones151
- Planks037A
- RoofingTiles013A
- WoodFloor064
- Bamboo001C
- PaintedPlaster017
- Ground037

HDRI:

- `sunny_vondelpark_1k.hdr` — [Poly Haven](https://polyhaven.com/) — CC0

## Libraries

- three.js r169 — MIT License
- GLTFLoader / RGBELoader / postprocessing passes — part of three.js examples, MIT

## Project

Scene layout, procedural houses, quest, UI, audio synthesis and game logic are original work for Bamboo Hollow.
