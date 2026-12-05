# 岁火守卫 / Ember Watch — module contract

A wave-survival FPS mode added on top of the existing Bamboo Hollow walking
simulation. Everything is procedural or already in `assets/`; no network
assets, no new npm dependencies.

## Art direction (must follow)

- Chinese ink-wash night: charcoal-black bodies, warm ember highlights
  (`#ff7a2a`, `#ffc46a`), vermillion seals (`#b5342a`), bamboo green
  (`#7fa955`), aged brass (`#d8b25e`), paper cream (`#f1e6cb`).
- Enemies are **ink-and-bamboo spirits**, not sci-fi soldiers. Torn paper
  talismans, bamboo-strip armour, ember eyes, smoke tendrils, low-poly.
- UI is a **bamboo-slip / seal** aesthetic: Songti serif titles, hairline
  borders, vermillion stamps, no glassmorphism panels with generic neon.
- Weapons are late-Qing / fantasy: dark wood, blackened steel, brass, red cord,
  leather wraps, gloved hands. Never "generic grey gun".
- Motion is snappy and readable; telegraphs are clear; effects are stylised
  (ink puffs, bamboo splinters, embers), not realistic gore.

## Shared integration points (existing code)

- Three.js r169 via import map: `import * as THREE from "three";`.
  `three/addons/` maps to `./vendor/`.
- `Player` (`src/controls.js`): `.position` (feet), `.yaw`, `.pitch`, `.camera`,
  `.velocity`, `.colliders` (array of boxes), `.obstacles` (array of circles),
  `.walkSpeed`, `.runSpeed`, `.keys`, `.touch`, `.touchSprint`.
- Materials `M` from `src/assets.js`: `M.wood`, `M.woodDark`, `M.woodFloor`,
  `M.stone`, `M.stoneDark`, `M.darkMetal`, `M.blackWood`, `M.gold`,
  `M.lacquer`, `M.cloth`, `M.silk`, `M.linen`, `M.bambooPole`, `M.paper`.
- `AudioFX` (`src/audio.js`) already owns the AudioContext and master gain:
  `.ensure()`, `.resume()`, `.ctx`, `.master`, `.noise`, `.muted`.
- `UI` (`src/ui.js`): `.langCode` (`"zh" | "en"`), `.toast()`, `.showNian()`.
- `world.mapData` has `path`, `pond`, `bamboo`, `landmarks`.
- House collider boxes: `{ x, y, z, w, h, d, ry, solid, walkable, disabled }`.
  `y` is box centre. Solid boxes block movement and bullets. Walkable boxes
  are floors. `ceiling` boxes are ceilings. Rotated around Y by `ry`.
- Obstacles are vertical circles `{ x, z, r }` (bamboo, rocks, pond, props).
- Game bounds are `|x|,|z| <= 56`.

## Coordinate conventions

- Enemy / weapon models face **-Z** in local space, feet at **y = 0**.
- World yaw for an object facing the player: `Math.atan2(dx, dz)` where
  `dx = player.x - enemy.x`, `dz = player.z - enemy.z`.
- Camera forward from a yaw/pitch is
  `(-sin(yaw)*cos(pitch), sin(pitch), -cos(yaw)*cos(pitch))`.
- Player eye height 1.64 m, crouch target 1.1 m. World up +Y. Units are metres.

## Module APIs

Every module must be self-contained, import only `three` and the files listed,
and expose exactly these exports. JSDoc the public methods. Code comments in
English; player-facing copy is bilingual Chinese/English.

### `enemy-models.js`

```js
export class EnemyModelFactory {
  constructor();
  /** @returns {EnemyModel} */
  create(kind, opts = {}); // kind: stalker|guard|brute|bomber|wisp
  dispose();
}

/** EnemyModel:
 * {
 *   group: THREE.Group,           // feet at 0, faces -Z
 *   height: number,
 *   radius: number,
 *   headY: number,
 *   hitSpheres: Array<{ center: THREE.Vector3, radius: number,
 *                       part: "head"|"body"|"limb" }>,
 *   materials: THREE.Material[],  // unique per model, so hit flash is safe
 *   eyeGlow: THREE.Object3D|null,
 *   parts: Record<string, THREE.Object3D>,
 *   animate(dt, time, state),     // state.mode: idle|walk|run|windup|attack|hit|death|charge
 *   setOpacity(v),
 *   dispose()
 * }
 */
```

Shared geometries/materials may be cached on the factory, but `materials`
must be cloned per model if they are mutated for hit flash. Keep each model
under ~8 draw calls. Add a soft contact shadow (one plane) per model.

### `enemies.js`

```js
export const ENEMY_STATS = {
  stalker: { hp, speed, radius, damage, attackRange, windup, cooldown, score },
  guard:   {...}, brute: {...}, bomber: {...}, wisp: {...}
};

export class EnemyManager {
  constructor({ scene, player, colliders, obstacles, effects, audio,
                callbacks = {}, bounds = 56 });
  // callbacks:
  //   onKill(enemy, { headshot, source })
  //   onPlayerHit({ amount, source, kind })  // source = Enemy
  //   onSpawn(enemy)
  //   onRangedAttack(enemy)
  //   onBomberExplode(enemy, position)

  spawn(kind, positionOrXZ, { wave = 1, elite = false, hpScale, damageScale,
                              speedScale } = {});
  /** Schedules a drip of enemies; spawns are telegraphed ~0.75 s. */
  spawnWave({ wave, count, kinds, center, radius, interval, hpScale,
              damageScale, speedScale });
  update(dt, time);
  get enemies();        // all live enemy objects
  get aliveCount();     // not dying
  get spawnsRemaining();// scheduled but not yet materialised
  clearSpawnQueue();

  /** Analytic hitscan against enemy hit spheres only. */
  raycast(origin, dir, maxDist = 120);
  // -> { enemy, point: THREE.Vector3, distance, part, multiplier } | null

  damage(enemy, amount, { part = "body", point, dir, crit = false,
                          source = "player" } = {});
  explosion(position, radius, damage, { source = "player" } = {});
  stun(position, radius, duration);
  clear();
  dispose();
}

/** Enemy public shape:
 * { id, kind, elite, group, position (Vector3, group.position), hp, maxHp,
 *   radius, height, alive, dying, state, speed, stats, spawnProtect }
 */
```

AI requirements:
- Melee chase → ring-out telegraph → windup → strike → recover.
- Guard keeps 7–13 m, strafes, fires slow visible ember projectiles. Projectiles
  collide with player (distance < 0.55), solid boxes and the ground.
- Brute slow; periodic telegraphed charge with a shockwave on impact.
- Bomber sprints at player, blinking faster near detonation; explodes at
  ≤1.8 m or on death; damages player and other enemies.
- Wisp flies at 1.8–2.6 m, circles, fires two-shot ember bursts.
- Enemies slide around solid boxes/circles and avoid stacking (simple
  separation). Never spawn inside a solid box, the pond, or within 10 m of
  the player. Spawn positions must be inside bounds.
- Death: 0.9 s fall/dissolve animation, then remove; call `onKill` once with
  headshot flag from the killing blow.
- Elite variant: 1.8× hp, +25% speed, gold talisman, extra score.
- Keep AI cheap: no per-frame raycasts against the scene graph; analytic
  collision only; cap active enemies (~28).
- Materials must not leak between enemies.

### `boss.js`

```js
export class NianBoss {
  constructor({ scene, camera, player, effects, audio, callbacks = {} });
  // callbacks: onDefeat(), onPlayerHit({amount, source}), onShockwave(pos, radius),
  //            onSummon(count), onPhase(phase), onRoar()
  async load();                 // GLTFLoader ./assets/models/nian.glb
  get ready();
  get alive();
  get hp(); get maxHp(); get phase(); get position();

  spawn(position, { wave = 5, hpScale = 1 } = {});
  update(dt, time);
  raycast(origin, dir, maxDist = 120);
  // -> { point, distance, part: "head"|"body", multiplier } | null
  damage(amount, { part, point, crit } = {});
  clear();
  dispose();
}
```

Nian scale about 2.4–3.0 m tall, supported by the existing procedural lion-dance
body in `src/nian.js` (reuse ideas, not code). States: wake, stalk, charge,
stomp, breath, summon, stagger, defeat. Phase 2 at 50%: faster, adds fire
breath and summons 2–3 minions via `onSummon`. Head multiplier 1.8, body 1.
Telegraph every attack ≥0.5 s. Ground ring is readable at night. 1200 base HP
× wave scaling. No extra point lights.

### `weapon-models.js`

```js
export const WEAPON_MODEL_IDS = ["rifle", "shotgun", "smg", "cannon"];
export function createWeaponModel(id, { M } = {});
/** -> {
 *   group: THREE.Group,       // weapon + two gloved hands/forearms
 *   muzzle: THREE.Vector3,    // local muzzle position
 *   hip: { position: Vector3, rotation: Euler },
 *   aim: { position: Vector3, rotation: Euler },
 *   parts: Record<string, THREE.Object3D>, // slide, bolt, drum, lever...
 *   dispose()
 * }
 */
```

The gun points down local -Z, is roughly 0.7–1.0 m long, and fills the lower
right of a 62° FOV view. Hip/aim poses are in camera space. Aim pose must put
the sights on the screen centre (x ≈ 0, y ≈ -0.055). Add hands, cuffs, red
cord charm, engraved brass details. Geometry budget ≤ 9k triangles per model.
No textures larger than 256², prefer plain PBR materials and a few canvas
details. Smooth flat-shaded forms; avoid box soup.

### `weapons.js`

```js
export const WEAPONS = [
  { id:"rifle", slot:1, name:{zh:"岁火铳",en:"Ember Rifle"}, icon:"铳",
    damage:26, pellets:1, rpm:420, auto:false, mag:10, reserve:100,
    reload:1.75, spreadHip:0.024, spreadAim:0.003, moveSpread:0.018,
    headshot:2.0, recoil:1.0, range:120, shell:"rifle" },
  // shotgun: 9 pellets × 11, 90 rpm, mag 5, reserve 30, reload 2.2
  // smg: 9 dmg, 780 rpm, auto, mag 28, reserve 168, reload 1.55
  // cannon: 78 dmg, 100 rpm, mag 6, reserve 36, reload 2.4, headshot 2.4
];

export class WeaponSystem {
  constructor({ camera, scene, M, effects, audio, onShot, onMelee, onGrenade });
  // onShot({ weapon, origin:Vector3, directions:Vector3[], muzzleWorld:Vector3 })
  // onMelee({ origin, dir })
  // onGrenade({ from, dir })
  get current(); get def(); get view(); // view for HUD
  select(index, { instant = false } = {});
  startFire(); stopFire();
  reload();
  aim(on);
  melee();
  grenade();
  update(dt, time, locomotion);
  // locomotion: { speed, moving, sprinting, crouching, grounded, lookDX, lookDY }
  setModifiers({ damage, fireRate, reload, spread, magazine, reserve, recoil,
                 aimSpeed });  // all multipliers, additive magazine bonus separate
  addMagazineBonus(n);
  refill({ mag = true, reserve = true, grenade = true });
  addReserve(kind, amount);
  get spread();          // current world spread for HUD crosshair
  reset();
  dispose();
}
```

Requirements:
- View-model bob/sway that respects sprint/crouch, recoil spring, muzzle flash
  sprite, shell ejection via `effects.shell`, reload dip + charging handle,
  weapon-switch lower/raise, ADS blend with FOV handled by CombatMode
  (`onAimChange` callback optional; CombatMode reads `aiming`).
- Fire rates, ammo, reload and auto-fire exact from `WEAPONS`. Shotgun fires
  pellet cone. SMG bloom grows while held. Cannon big kick.
- Mouse recoil is visual only here; CombatMode applies camera kick from
  `weapon.recoil` via return value? Expose `consumeRecoilKick()` and
  `get aimBlend()`.
- No allocations in the hot path (reuse temp vectors).

### `effects.js`

```js
export class CombatEffects {
  constructor({ scene, camera, renderer });
  update(dt, time);
  tracer(from, to, opts = {});
  impact(point, normal, kind = "stone", opts = {});
  // kind: stone|wood|bamboo|metal|water|enemy|dirt
  blood(point, dir, opts = {});        // ink/ember mist, not gore
  explosion(point, opts = {});         // { radius, color, smoke, shockwave }
  shell(position, velocity);
  spawnPulse(point, opts = {});        // ground ring telegraph
  bossRing(point, radius, opts = {});
  clear();
  dispose();
}
```

Pool everything; cap live tracers 24, impact sparks 180, decals 48, shells 20,
transient sprites 80. Share one 128² radial glow texture, one spark texture,
one decal atlas. Decals fade after ~12 s. Use additive blending sparingly.
No per-impact dynamic lights. Explosion = flash sprite + shockwave ring +
ember points + smoke puffs. All resources disposed.

### `arena.js`

```js
export function createCombatArena({ scene, M, player, colliders, obstacles,
                                    bounds = 56 });
/** -> {
 *   group,
 *   blockers: Array<{ x,y,z,w,h,d,ry }>,   // bullets only (same shape as colliders)
 *   spawnPoints: Array<{x,z}>,
 *   coverPoints: Array<{x,z,height}>,
 *   update(dt, time),
 *   setActive(on),      // show/hide props and add/remove their colliders
 *   setMood(mood),      // "dusk" | "night"
 *   dispose()
 * }
 */
```

Build a defensible courtyard in the clearing around `(0, 4)`, staying clear of
the pond `(8.6, 6.8, r 3.2)`, well `(-3.2, 5.6)`, drum `(0, 9.8)`, sign
`(1.9, 10.8)`, bench `(5.4, 9.6)` and the main path. Use low bamboo
barricades, stone shields, an overturned cart, talisman banners, braziers and
an ammo crate. Add their solid boxes to `colliders` while active and remove on
exit. Blockers are used by bullets. Provide 6–10 sensible cover points and
8–12 perimeter spawn points (not inside buildings, |x|,|z| < 50). Update
brazier flame flicker / ember sprites; no extra point lights. Props must look
belonging to the existing grove and must not block the start area or house
doors.

### `ui.js` + `combat.css` + `i18n.js`

`i18n.js`:
```js
export const COMBAT_STRINGS = { zh: {...}, en: {...} };
export function setCombatLang(lang);  // "zh" | "en"
export function getCombatLang();
export function ct(key, vars = {});   // lookup + {var} interpolation
```

`ui.js`:
```js
export class CombatUI {
  constructor({ onStart, onRestart, onResume, onExit, onPickUpgrade,
                onPause, onSelectWeapon, onLangChange, audio });
  get introOpen();
  showIntro({ highScore = 0, bestWave = 0 } = {});
  hideIntro();
  enterCombat();
  exitCombat();
  setLang(lang);
  update(view);             // called every frame
  hitmarker({ crit = false, kill = false, shield = false } = {});
  damage(worldPos, camera); // directional arc, called when player is hit
  killfeed(text, { icon = "✕", tone = "normal" } = {});
  banner({ kicker, title, subtitle, tone = "normal", duration = 2.6 });
  showUpgrade(choices, { wave = 1 } = {}); // choices from upgrades.js
  hideUpgrade();
  showPause(show);
  showGameOver(stats, { highScore, newBest = false } = {});
  showVictory(stats, { highScore, newBest = false } = {});
  showPrompt(text);          // "E 拾取" style
  toast(text, seconds = 2.4);
  setBoss(boss);             // { name, hp, maxHp, phase } | null
  addFloatingText(worldPos, text, opts = {});
  updateFloating(camera);
  setTouchMode(on);
  dispose();
}
```

`update(view)` fields (all optional):
```
hp,maxHp,armor,maxArmor,ammo,reserve,mag,reloading,reloadProgress,
weaponId,weaponName,weaponIcon,weaponIndex,weapons:[{id,name,icon,active}],
aiming,spread,sprinting,crouching,
wave,phase,enemiesLeft,waveTimer,score,bestScore,combo,comboTime,kills,
headshots,accuracy,grenades,dashCd,flash,boss {name,hp,maxHp,phase} | null,
lowHealth,intermission,nextWaveIn
```
`phase`: `idle|combat|boss|intermission|upgrade|gameover|victory`.

HUD layout:
- top centre: wave calligraphy + enemies left + next-wave countdown.
- top left: score / best / combo; kill feed under it.
- bottom left: health + armour bars, portrait seal, status chips (low HP,
  dash, grenades).
- bottom right: vertical weapon-slip selector, big ammo `ammo / reserve`,
  reload sweep, weapon name.
- centre: dynamic bamboo-leaf crosshair (CSS vars `--spread`, aim state),
  hitmarker (vermillion, gold for crit/kill), damage direction arcs.
- boss bar top centre with red seal and phase label.
- low-health vignette.
- Intro: title `岁火守卫` / `EMBER WATCH`, night narrative, controls, start.
- Upgrade: three bamboo slip cards, rarity colour, click + keys 1/2/3.
- Game over / victory: stats grid and restart / exit.
- Touch: fire hold, aim toggle, reload, weapon cycle, grenade, pause. Do not
  cover the existing joystick (`#stick`) area; use right side.
- On mobile portrait, HUD must not overlap; compact layout.

UI must not use `backdrop-filter` for huge panels (perf) and must toggle
`document.body.classList` (`combat-mode`, `combat-intro`, `combat-paused`).
`enterCombat` must hide the walk-mode topbar/brand/minimap via the
`combat-mode` class. All DOM ids prefixed `cw-`.

### `audio.js` (combat)

```js
export class CombatAudio {
  constructor(audioFX);
  unlock();
  shot(id, opts = {}); dryFire(); reloadStart(id); reloadEnd(); shell();
  hit(headshot = false); kill(headshot = false); hurt(); pickup(kind);
  explosion(size = 1); grenadeThrow(); melee(); dash();
  spawn(kind); enemyShot(kind); bossRoar(); bossDeath();
  waveStart(wave); waveClear(); upgradeOpen(); upgradePick();
  lowHealth(on); gameOver(); victory();
  setMusic(on, intensity = 0); update(dt, state = {}); stop(); dispose();
}
```

Use only WebAudio synthesis connected to `audioFX.master`; call
`audioFX.ensure()/resume()`. Music: sparse taiko pulse + low drone + occasional
guqin-like plucked note; intensity layers for boss/low health. Heartbeat while
low health. Keep total gain modest; respect `audioFX.muted`.

### `upgrades.js`

```js
export function createRunStats();
export const UPGRADES = [{
  id, icon, rarity: "common"|"rare"|"epic", max,
  name: { zh, en }, desc: { zh, en },
  apply(stats) {},             // mutate run stats
  tone?: "offense"|"defense"|"utility"
}];
export function rollUpgrades(count, { stats, wave, rng = Math.random });
// -> [{ ...upgrade, level }]
```

At least 20 upgrades, all bilingual, balanced. Stats fields:
`damage, fireRate, reload, spread, moveSpeed, maxHp, hpRegen, armorMax,
headshot, pierce, lifesteal, explosive, multishot, critChance,
critMultiplier, magazine, reserve, dashCd, grenadeCap, comboWindow, score,
recoil, aimSpeed, owned`.

### `pickups.js`

```js
export class PickupManager {
  constructor({ scene, player, effects, audio, onCollect });
  spawn(position, kind, { value, life = 24 } = {});
  // kind: health|armor|ammo|grenade
  update(dt, time);
  clear();
  dispose();
}
```

Models: paper talisman (health), jade shard (armor), bamboo ammo box, gourd
grenade. Soft glow, bob, magnet ≤1.8 m, collect ≤0.8 m, despawn 24 s. Max 24
pickups. `onCollect({ kind, value })`.

## Performance budget

- 60 fps at 1280×720 medium on an M-series laptop with ~10 enemies.
- Enemy models ≤ 8 draw calls each; shared geometry/materials where possible.
- No new post-processing passes.
- No dynamic point lights beyond what the scene already has.
- Reuse vectors; no allocations in `update`/fire hot paths.
- Three r169 APIs only.

## File ownership

Each subagent writes **only** its assigned file(s). Never edit `src/main.js`,
`src/controls.js`, `index.html`, `styles.css`, `src/ui.js`, `src/world.js`,
`src/nian.js` or another module. The lead integrates.
