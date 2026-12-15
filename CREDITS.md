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
- Used by the legacy Nian easter-egg view model (`src/nian.js`), kept as a fallback/debug path. The four Ember Watch weapons are procedural and do not use this file.

### Koi Fish (realistic, static)

- Author: Mint (mint.gg)
- Source: https://mint.gg/free-3d-models/koi-fish
- License: CC0 1.0 Universal — public domain, commercial use allowed, no attribution required (credited anyway)
- Local file: `assets/models/fish-real/koi-mint.glb`
- Modified: recentred and scaled in code to 0.52-0.68 m; cloned eight times with subtle material tints; a vertex-shader body/tail wave adds swimming motion because the scan has no rig or animation. Textures untouched. Full details: `assets/models/fish-real/CREDITS.md`.

### Quaternius · Human NPCs

Two CC0 low-poly characters from the Quaternius packs, mirrored on Poly Pizza.
Both were downloaded on 2026-12-10 and are used as the tea master and the
star keeper.

**Woman in Dress — 茶博士 / Tea Master**

- Author: Quaternius
- Source: https://poly.pizza/m/zMyPlQXBzq
- License: CC0 1.0 — public domain
- Local file: `assets/models/npc/woman-dress.glb`
- Stats: 1,866 triangles, 31-bone humanoid rig, 11 animation clips.
- Modified: tiny helper `Icosphere` removed at runtime; materials recoloured (plum dress, dark hair); scaled to 1.66 m; only the idle and clapping clips are used.

**Adventurer — 守星人 / Star Keeper**

- Author: Quaternius
- Source: https://poly.pizza/m/5EGWBMpuXq
- License: CC0 1.0 — public domain
- Local file: `assets/models/npc/adventurer.glb`
- Stats: 10,278 triangles, 62-bone humanoid rig, 24 animation clips.
- Modified: tiny helper `Icosphere` removed at runtime; materials recoloured (deep teal tunic, charcoal trousers); scaled to 1.76 m; only the idle and interact clips are used.

### Elevator / 通天梯

- **Elevator cabin** — [Grab3D · Elevator](https://grab3d.com/models/buildings/elevator/) — **CC0 1.0**. Local file `assets/models/elevator/elevator.glb`; 3,748 triangles and PBR 2K textures. The glass cabin is used as the moving car and the matching landing module as its base portal inside the bamboo/brass tower.
- The tower, heavenly court, gate, star pool, stele and cloud terrace are original procedural code.

### Night sky / 夜空

- **Sky lantern** — [Grab3D · Sky Lantern](https://grab3d.com/models/props/sky-lantern) — **CC0**. Local file `assets/models/sky-lantern/sky-lantern.glb`; 9.3k triangles, 2K PBR textures. Cloned eight times at night, recoloured warm, scaled and animated upward.
- **Moon texture** — [Solar System Scope](https://www.solarsystemscope.com/textures/) — **CC BY 4.0**. Local file `assets/textures/sky/moon.jpg`; used as a small sky sphere at night. Attribution: Solar System Scope.
- **Star maps** — [Suzhou stone star chart](https://commons.wikimedia.org/wiki/File:Suzhou_star_cartography.jpg) and [Dunhuang star map](https://commons.wikimedia.org/wiki/File:Dunhuang_star_map.jpg) — **Public Domain**; local files under `assets/textures/star/`.
- The constellation line art (北斗 / 参宿 / 心宿), Milky Way haze and shooting-star effect are drawn procedurally in `src/sky.js`; the Star Atlas reading table reuses the public-domain charts above. The tea game, star-atlas panel, armillary sphere, seasonal star wheel, moon-phase shader, wishing stone, sky lift, kite glide, meteor shower, rain layer and sky-lantern release are original code; the armillary, wishing stone and sky lift are built from primitives, with no new model or texture assets.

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

## Furniture

The indoor bed, chairs, table, bookshelf and cabinet are free CC0 assets from Poly Haven, imported as Meshopt-compressed GLBs:

- [vintage day bed](https://polyhaven.com/a/vintage_day_bed) — CC0-1.0
- [painted wooden cabinet 02](https://polyhaven.com/a/painted_wooden_cabinet_02) — CC0-1.0
- [dining chair 02](https://polyhaven.com/a/dining_chair_02) — CC0-1.0
- [dining table](https://polyhaven.com/a/dining_table) — CC0-1.0
- [wooden bookshelf worn](https://polyhaven.com/a/wooden_bookshelf_worn) — CC0-1.0

### Animal props

- Panda snacks: two low-poly bamboo sprigs built in code (fresh green and sun-dried) with node rings, cut ends and leaf blades.

Full derivative notes: `assets/models/furniture/CREDITS.md`.
The Meshopt decoder is part of [meshoptimizer](https://github.com/zeux/meshoptimizer), MIT.

## Libraries

- three.js r169 — MIT License
- meshoptimizer / Meshopt decoder — MIT License
- GLTFLoader / RGBELoader / postprocessing passes — part of three.js examples, MIT
- Water: the GPU ripple height-field is adapted from the three.js `webgl_gpgpu_water` example (MIT, https://github.com/mrdoob/three.js/blob/dev/examples/webgl_gpgpu_water.html); the planar reflection, Fresnel reflectance and sun-glint surface follow `Water.js` / `Reflector.js` (MIT, https://github.com/mrdoob/three.js/blob/dev/examples/jsm/objects/Water.js and .../Reflector.js). The procedural shore/rock textures and the integration are original; three.js retains its MIT attribution.

## 岁火守卫 / Ember Watch

The entire combat mode is original work and ships **no new third-party assets**:

- Four first-person weapons (Ember Rifle, Cinder Scatter, Bamboo Gale, Thunder Drum) are procedural Three.js geometry with canvas-generated wood/paper textures.
- The five enemy archetypes (Shade Stalker, Bamboo Guard, Drum Brute, Fuse Imp, Lantern Wisp), their skinned rigs, talismans and contact shadows are procedural.
- Courtyard barricades, braziers, banners, ammo crate and ward ring are procedural geometry and canvas textures.
- HUD, upgrade slips, seals, intro screen and damage numbers are HTML/CSS/SVG-like canvas work, not bitmap assets.
- All combat sound effects and the generative taiko/guqin score are synthesized at runtime with WebAudio.
- The Nian boss reuses the credited `assets/models/nian.glb` scan (JuanG3D, CC BY) and builds its body/armour procedurally.

## Project

Scene layout, procedural houses, quest, UI, audio synthesis and game logic are original work for Bamboo Hollow.
