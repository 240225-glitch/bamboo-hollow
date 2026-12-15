# Human NPC models

Downloaded 2026-12-10. Both are **CC0 1.0** (public domain), so no attribution
is required, but the authors are credited here and in the root `CREDITS.md`.

## 茶博士 · Tea Master

- File: `woman-dress.glb`
- Author: Quaternius
- Source: <https://poly.pizza/m/zMyPlQXBzq>
- License: CC0 1.0
- Original stats: 1,866 triangles, 31-bone humanoid rig, 11 animation clips.
- Runtime edits:
  - removed the exported `Icosphere` helper;
  - recoloured the dress to muted plum, hair to dark brown, shoes to dark leather;
  - normalised to 1.66 m and placed in the 凌云阁 tea corner;
  - plays `HumanArmature|Female_Idle`; `HumanArmature|Female_Clapping` is the greeting gesture.

## 守星人 · Star Keeper

- File: `adventurer.glb`
- Author: Quaternius
- Source: <https://poly.pizza/m/5EGWBMpuXq>
- License: CC0 1.0
- Original stats: 10,278 triangles, 62-bone humanoid rig, 24 animation clips.
- Runtime edits:
  - removed the exported `Icosphere` helper;
  - recoloured the tunic to deep teal, trousers to charcoal, gold trim to aged brass;
  - normalised to 1.76 m and placed by the cellar skywell;
  - plays `CharacterArmature|Idle`; `CharacterArmature|Interact` is the greeting gesture.

The GLBs still contain all original animation clips; the game only creates
mixers for the idle and greeting clips. Both characters use the bundled
skeletons and untextured low-poly materials, so no texture files are needed.
