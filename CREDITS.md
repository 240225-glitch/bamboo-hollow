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

### Day#28: Nian the beast

- Author: JuanG3D
- Source: https://sketchfab.com/3d-models/day28-nian-the-beast-a72c9bec4caa4468807df1c8a03b50be
- License: CC BY — attribution required, commercial use allowed
- Local file: `assets/models/nian.glb`
- Modified: decimated with Blender from about 452k triangles to about 32k triangles; baked shadow card removed; materials tuned for the night scene.

### Classic Weapons Pack

- Author: Stein Games
- Source: https://stein-indie.itch.io/classic-weapons-pack
- License: CC0
- Local file: `assets/models/nian_gun.glb` (from `rifle_03.glb`, the lever-action rifle)
- Used as the easter-egg "岁火铳" view model. The in-game name is original; the model is a placeholder from the CC0 pack.

### Animated Fish Pack — Koi / Goldfish / Betta

- Author: Quaternius
- Source: https://quaternius.com/packs/animatedfish.html
- Mirror used for the GLB conversion: https://poly.pizza/bundle/Animated-Fish-Bundle-44zhHN1UbT
- License: CC0 1.0 — public domain, no attribution required (credited anyway)
- Local files: `assets/models/fish/koi.glb`, `assets/models/fish/goldfish.glb`, `assets/models/fish/betta.glb`
- Modified: models are recentred and rescaled in code; each clone plays the embedded `Swimming_Normal` animation at a varied speed. Koi/goldfish/betta material colours are overridden with small per-variant palettes (red/white/gold koi, orange/calico goldfish, blue/violet betta). No textures or preview images from the pack are used.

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
