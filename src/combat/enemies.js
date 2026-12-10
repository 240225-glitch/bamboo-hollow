import * as THREE from "three";
import { EnemyModelFactory } from "./enemy-models.js?v=20261210-skytea4";

/* ------------------------------------------------------------------ */
/*  balance                                                            */
/* ------------------------------------------------------------------ */

/**
 * Enemy archetype balance. All distances are metres, speeds m/s.
 *
 * `attackRange` is the distance at which the archetype commits to its attack;
 * ranged units use the edge of their comfortable band. `windup` is the
 * readable telegraph before damage lands and `cooldown` is the delay after an
 * attack completes.
 */
export const ENEMY_STATS = {
  stalker: {
    hp: 52, speed: 3.0, radius: 0.42, damage: 8,
    attackRange: 1.75, windup: 0.48, cooldown: 1.1, score: 100,
  },
  guard: {
    hp: 88, speed: 2.2, radius: 0.45, damage: 6,
    attackRange: 13, windup: 0.6, cooldown: 2.5, score: 140,
  },
  brute: {
    hp: 210, speed: 1.75, radius: 0.62, damage: 18,
    attackRange: 2.6, windup: 0.7, cooldown: 2.8, score: 300,
  },
  bomber: {
    hp: 38, speed: 4.3, radius: 0.38, damage: 22,
    attackRange: 1.8, windup: 0.4, cooldown: 0, score: 120,
  },
  wisp: {
    hp: 46, speed: 2.4, radius: 0.42, damage: 5,
    attackRange: 18, windup: 0.5, cooldown: 3.0, score: 160,
  },
};

const MAX_ACTIVE = 28;
const SPAWN_TELEGRAPH = 0.75;
const MIN_SPAWN_PLAYER_DIST = 10;
const DEATH_TIME = 0.9;
const CRIT_MULTIPLIER = 1.5;

/* Behaviour tuning that is not part of the public stat table. */
const RECOVER_TIME = {
  stalker: 0.3,
  guard: 0.35,
  brute: 0.55,
  bomber: 0.2,
  wisp: 0.38,
};

// Matches the visual factory's MODEL_META heights; also used as the fallback
// model height if the factory is unavailable.
const FALLBACK_HEIGHTS = {
  stalker: 2.0,
  guard: 2.04,
  brute: 2.12,
  bomber: 1.88,
  wisp: 1.92,
};

const PART_MULTIPLIERS = {
  stalker: { head: 2.0, body: 1.0, limb: 0.8 },
  guard: { head: 2.0, body: 1.0, limb: 0.8 },
  // Heavies are less rewarding to take apart with precision.
  brute: { head: 1.6, body: 1.0, limb: 0.9 },
  bomber: { head: 1.8, body: 1.0, limb: 0.85 },
  wisp: { head: 1.9, body: 1.0, limb: 0.8 },
};

const GUARD_BAND = { min: 6.5, max: 12.5, fire: 16.5, projectileSpeed: 12.2 };
const WISP_BAND = { min: 5.5, max: 10, fire: 18, projectileSpeed: 13.8 };
const BOMBER_BLAST = { radius: 3.0, enemyRadius: 2.8 };
const BRUTE_CHARGE = { speed: 7.8, duration: 1.15, windup: 0.9, shockRadius: 2.8 };
const BRUTE_SHOCK_DAMAGE = 0.62;

const BLOOD_DIR_DEFAULT = new THREE.Vector3(0, 1, 0);
const UP = new THREE.Vector3(0, 1, 0);
const HOT = new THREE.Color(0xffc46a);
const EMBER = 0xff7a2a;
const GOLD = 0xffc46a;
const VERMILLION = 0xb5342a;

/* Reused scratch vectors. Nothing in update() allocates a Vector3. */
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();

/* ------------------------------------------------------------------ */
/*  small math helpers                                                 */
/* ------------------------------------------------------------------ */

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function smoothstep(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function lerpAngle(current, target, t) {
  const TAU = Math.PI * 2;
  let d = ((target - current + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return current + d * t;
}

function positive(value, fallback) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * Ray-sphere intersection. `dir` must be normalised.
 * @returns {number} distance along the ray, or -1.
 */
function raySphereT(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const fx = ox - cx;
  const fy = oy - cy;
  const fz = oz - cz;
  const b = fx * dx + fy * dy + fz * dz;
  const c = fx * fx + fy * fy + fz * fz - r * r;
  if (c > 0 && b > 0) return -1;
  const disc = b * b - c;
  if (disc < 0) return -1;
  const sq = Math.sqrt(disc);
  let t = -b - sq;
  if (t < 0) t = -b + sq;
  return t < 0 ? -1 : t;
}

/**
 * Segment-sphere intersection.
 * @returns {number} t in [0,1], or -1.
 */
function segmentSphereT(ax, ay, az, bx, by, bz, cx, cy, cz, r) {
  const dx = bx - ax;
  const dy = by - ay;
  const dz = bz - az;
  const a = dx * dx + dy * dy + dz * dz;
  if (a < 1e-10) return -1;
  const fx = ax - cx;
  const fy = ay - cy;
  const fz = az - cz;
  const b = 2 * (fx * dx + fy * dy + fz * dz);
  const c = fx * fx + fy * fy + fz * fz - r * r;
  if (c > 0 && b > 0) return -1;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const sq = Math.sqrt(disc);
  const inv = 1 / (2 * a);
  const t1 = (-b - sq) * inv;
  const t2 = (-b + sq) * inv;
  if (t1 >= 0 && t1 <= 1) return t1;
  if (t2 >= 0 && t2 <= 1) return t2;
  if (c <= 0) return 0; // origin inside the sphere
  return -1;
}

/* ------------------------------------------------------------------ */
/*  canvas textures (safe in a headless test environment)              */
/* ------------------------------------------------------------------ */

function makeGlowTexture() {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,235,1)");
  g.addColorStop(0.22, "rgba(255,196,106,0.95)");
  g.addColorStop(0.6, "rgba(255,122,42,0.45)");
  g.addColorStop(1, "rgba(255,90,20,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeEliteTexture() {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 88;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#d8b25e";
  ctx.fillRect(0, 0, 64, 88);
  ctx.strokeStyle = "#b5342a";
  ctx.lineWidth = 5;
  ctx.strokeRect(5, 5, 54, 78);
  ctx.fillStyle = "#5b1a13";
  ctx.font = "46px 'Songti SC', 'STSong', serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("令", 32, 46);
  ctx.fillStyle = "#b5342a";
  ctx.beginPath();
  ctx.arc(32, 74, 6, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ------------------------------------------------------------------ */
/*  EnemyManager                                                       */
/* ------------------------------------------------------------------ */

/**
 * Owns enemy spawning, AI, projectiles, hit detection and death.
 * Rendering of individual enemies is delegated to EnemyModelFactory.
 */
export class EnemyManager {
  /**
   * @param {object} opts
   * @param {THREE.Scene} opts.scene
   * @param {import("../controls.js").Player} opts.player
   * @param {Array} [opts.colliders] house/arena solid boxes
   * @param {Array} [opts.obstacles] vertical circles (bamboo, pond, props)
   * @param {object} [opts.effects] CombatEffects-compatible object
   * @param {object} [opts.audio] CombatAudio-compatible object
   * @param {object} [opts.callbacks]
   * @param {number} [opts.bounds]
   */
  constructor({
    scene,
    player,
    colliders,
    obstacles,
    effects,
    audio,
    callbacks = {},
    bounds = 56,
  } = {}) {
    this.scene = scene || null;
    this.player = player || null;
    this.colliders = colliders || player?.colliders || [];
    this.obstacles = obstacles || player?.obstacles || [];
    this.effects = effects || null;
    this.audio = audio || null;
    this.callbacks = callbacks || {};
    this.bounds = positive(bounds, 56);
    this.maxActive = MAX_ACTIVE;

    this._enemies = [];
    this._projectiles = [];
    this._projectilePool = [];
    this._telegraphs = [];
    this._waveQueue = [];
    this._clock = 0;
    this._nextId = 1;
    this._shared = null;
    this._disposed = false;

    try {
      this._factory = new EnemyModelFactory();
    } catch (err) {
      console.warn("[enemies] model factory unavailable, using fallback", err);
      this._factory = null;
    }
  }

  /* ------------------------------ public ------------------------------ */

  /** @returns {Array} all enemy records, including dying ones. */
  get enemies() {
    return this._enemies;
  }

  /** @returns {number} enemies that are still combat-active. */
  get aliveCount() {
    let n = 0;
    for (let i = 0; i < this._enemies.length; i++) {
      const e = this._enemies[i];
      if (e.alive && !e.dying) n++;
    }
    return n;
  }

  /** @returns {number} scheduled but not yet materialised spawns. */
  get spawnsRemaining() {
    return this._waveQueue.length + this._telegraphs.length;
  }

  /**
   * Spawn one enemy immediately. The requested point is nudged to a legal
   * point if it is inside geometry or too close to the player.
   * @param {string} kind
   * @param {THREE.Vector3|{x:number,z:number}|number[]} positionOrXZ
   * @param {object} [opts]
   * @returns {object|null} enemy record, or null when the arena is full
   */
  spawn(kind, positionOrXZ, opts = {}) {
    const key = this._normalizeKind(kind);
    if (!key) return null;
    if (this.aliveCount + this._telegraphs.length >= this.maxActive) return null;

    const p = this._readPosition(positionOrXZ);
    if (!p) return null;

    let y = Number.isFinite(p.y) ? p.y : 0;
    if (key === "wisp") {
      // Contract flight band. Hover bob is kept inside 1.8..2.6 m.
      y = clamp(y > 0.1 ? y : 1.9 + Math.random() * 0.6, 1.9, 2.5);
    }

    const spot = this._resolveSpawn(p.x, p.z, y, key);
    if (!spot) return null;

    if (opts.telegraph) {
      this._startTelegraph(key, spot.x, spot.z, y, opts);
      return null;
    }
    return this._spawnEnemy(key, spot.x, y, spot.z, opts);
  }

  /**
   * Schedule a drip of enemies. Each one gets a 0.75 s ground telegraph
   * before it materialises.
   * @param {object} opts
   * @returns {number} number of enemies scheduled
   */
  spawnWave({
    wave = 1,
    count = 0,
    kinds = null,
    center = null,
    radius = 16,
    interval = 0.55,
    hpScale = 1,
    damageScale = 1,
    speedScale = 1,
  } = {}) {
    const n = Math.floor(count);
    if (!Number.isFinite(n) || n <= 0) return 0;
    const total = Math.min(100, n);

    let cx;
    let cz;
    const centerPos = center ? this._readPosition(center) : null;
    if (centerPos) {
      cx = centerPos.x;
      cz = centerPos.z;
    } else if (this.player) {
      cx = this.player.position.x;
      cz = this.player.position.z;
    } else {
      cx = 0;
      cz = 0;
    }

    const ring = Number.isFinite(radius) ? Math.max(2, radius) : 16;
    const gap = Number.isFinite(interval) ? clamp(interval, 0.08, 3) : 0.55;
    const pool = this._normaliseKindPool(kinds);
    const waveNum = Number.isFinite(wave) ? wave : 1;

    const opts = {
      wave: waveNum,
      hpScale: positive(hpScale, 1),
      damageScale: positive(damageScale, 1),
      speedScale: positive(speedScale, 1),
    };

    for (let i = 0; i < total; i++) {
      const kind = this._chooseKind(pool, waveNum);
      const angle = (i / total) * Math.PI * 2 + (Math.random() - 0.5) * 0.55;
      this._waveQueue.push({
        at: this._clock + 0.12 + i * gap,
        kind,
        cx,
        cz,
        radius: ring,
        angle,
        opts,
      });
    }
    return total;
  }

  /**
   * Advance all AI, projectiles and spawn scheduling.
   * @param {number} dt
   * @param {number} [time]
   */
  update(dt, time) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    // The live loop feeds us <= 0.05 s steps, but tests and a stalled tab can
    // hand us more. Substep instead of silently slowing the simulation down.
    const total = Math.min(dt, 2);
    let remaining = total;
    let elapsed = 0;
    const hasTime = Number.isFinite(time);

    while (remaining > 1e-6) {
      const step = Math.min(remaining, 0.05);
      remaining -= step;
      this._clock += step;
      const t = hasTime ? time - total + elapsed + step : this._clock;

      this._updateSpawnQueue();
      this._updateTelegraphs(step);
      this._updateEnemies(step, t);
      this._separateEnemies();
      this._cullDying();
      this._updateProjectiles(step);

      elapsed += step;
    }
  }

  /** Remove every scheduled wave spawn and pending telegraph. @returns {number} */
  clearSpawnQueue() {
    let removed = this._waveQueue.length;
    this._waveQueue.length = 0;
    for (let i = 0; i < this._telegraphs.length; i++) {
      this._removeTelegraph(this._telegraphs[i]);
      removed++;
    }
    this._telegraphs.length = 0;
    return removed;
  }

  /**
   * Analytic hitscan against enemy hit spheres only.
   * @param {THREE.Vector3} origin
   * @param {THREE.Vector3} dir
   * @param {number} [maxDist]
   * @returns {{enemy:object, point:THREE.Vector3, distance:number,
   *            part:string, multiplier:number}|null}
   */
  raycast(origin, dir, maxDist = 120) {
    if (!origin || !dir) return null;
    const len = Math.hypot(dir.x, dir.y, dir.z);
    if (len < 1e-7) return null;
    const dx = dir.x / len;
    const dy = dir.y / len;
    const dz = dir.z / len;
    const limit = Number.isFinite(maxDist) ? Math.max(0, maxDist) : 120;

    let bestEnemy = null;
    let bestT = limit;
    let bestPart = "body";

    for (let i = 0; i < this._enemies.length; i++) {
      const e = this._enemies[i];
      if (!e.alive || e.dying) continue;
      const yaw = e.group.rotation.y;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const ox = e.position.x;
      const oy = e.position.y;
      const oz = e.position.z;
      const spheres = e.hitSpheres;
      for (let s = 0; s < spheres.length; s++) {
        const hs = spheres[s];
        if (!hs || !hs.center) continue;
        const r = positive(hs.radius, 0.2);
        const cx = ox + hs.center.x * cos + hs.center.z * sin;
        const cy = oy + hs.center.y;
        const cz = oz - hs.center.x * sin + hs.center.z * cos;
        const hit = raySphereT(
          origin.x, origin.y, origin.z,
          dx, dy, dz,
          cx, cy, cz, r,
        );
        if (hit >= 0 && hit < bestT) {
          bestT = hit;
          bestEnemy = e;
          bestPart = hs.part === "head" || hs.part === "limb" ? hs.part : "body";
        }
      }
    }

    if (!bestEnemy) return null;
    const mult = bestEnemy.partMults?.[bestPart] ?? 1;
    return {
      enemy: bestEnemy,
      point: new THREE.Vector3(
        origin.x + dx * bestT,
        origin.y + dy * bestT,
        origin.z + dz * bestT,
      ),
      distance: bestT,
      part: bestPart,
      multiplier: mult,
    };
  }

  /**
   * Apply damage to one enemy. Part/crit multipliers are applied here unless
   * the caller already baked them in (`applyMultipliers: false`, as CombatMode
   * does for hitscan). The killing blow reports onKill exactly once.
   * @param {object} enemy
   * @param {number} amount base damage before multipliers
   * @param {object} [opts]
   * @param {boolean} [opts.applyMultipliers=true]
   */
  damage(enemy, amount, {
    part = "body",
    point = null,
    dir = null,
    crit = false,
    source = "player",
    applyMultipliers = true,
  } = {}) {
    if (!enemy || !enemy.alive || enemy.dying) return;
    const base = Number(amount);
    if (!Number.isFinite(base) || base <= 0) return;

    const partKey = part === "head" || part === "limb" ? part : "body";
    const partMult = applyMultipliers ? (enemy.partMults?.[partKey] ?? 1) : 1;
    const critMult = applyMultipliers && crit ? CRIT_MULTIPLIER : 1;
    const dealt = base * partMult * critMult;
    enemy.hp = Math.max(0, enemy.hp - dealt);
    enemy.lastHitPart = partKey;

    enemy.hitTimer = Math.max(enemy.hitTimer, 0.13);
    enemy.flashTimer = 0.1;
    this._applyHitFlash(enemy);

    // Knockback: a light shove for stalkers, almost nothing for a brute.
    let kx = dir ? dir.x : 0;
    let kz = dir ? dir.z : 0;
    if (Math.abs(kx) + Math.abs(kz) < 1e-5) {
      kx = enemy.position.x - (this.player?.position.x ?? 0);
      kz = enemy.position.z - (this.player?.position.z ?? 0);
    }
    const kl = Math.hypot(kx, kz);
    if (kl > 1e-5) {
      kx /= kl;
      kz /= kl;
      const mass =
        enemy.kind === "brute" ? 0.32 :
        enemy.kind === "guard" ? 0.72 :
        enemy.kind === "wisp" ? 1.15 : 1;
      const impulse = Math.min(5.5, 1.35 + dealt * 0.065) * mass *
        (partKey === "head" ? 1.2 : 1);
      enemy.knockX += kx * impulse;
      enemy.knockZ += kz * impulse;
    }

    // Ink/ember mist at the impact point. Capture the direction before the
    // scratch vector it may alias (explosion reuse) is overwritten.
    const dirX = dir ? dir.x : 0;
    const dirY = dir ? dir.y : 0;
    const dirZ = dir ? dir.z : 0;
    const px = point ? point.x : enemy.position.x;
    const py = point ? point.y : enemy.position.y + enemy.height * 0.55;
    const pz = point ? point.z : enemy.position.z;
    _v1.set(px, py, pz);
    if (dir) _v2.set(dirX, dirY, dirZ);
    else _v2.copy(BLOOD_DIR_DEFAULT);
    this._fx("blood", _v1, _v2, {
      amount: Math.min(1, dealt / 45),
      part: partKey,
      headshot: partKey === "head",
      crit,
    });

    if (enemy.hp <= 0) {
      this._kill(enemy, {
        headshot: partKey === "head",
        source: this._normalizeSource(source),
      });
      return;
    }

    // Heavy hits interrupt a telegraph, but chip damage never stun-locks.
    if (dealt >= enemy.maxHp * 0.14) this._interruptAttack(enemy);
  }

  /**
   * Radial enemy damage with a simple quadratic falloff and optional
   * line-of-sight attenuation. Player blast damage is CombatMode's job.
   * @param {THREE.Vector3} position
   * @param {number} radius
   * @param {number} damage
   * @param {object} [opts]
   */
  explosion(position, radius, damage, { source = "player" } = {}) {
    if (!position || !Number.isFinite(radius) || radius <= 0) return;
    const amount = Number(damage);
    if (!Number.isFinite(amount) || amount <= 0) return;

    // Damage only: CombatMode owns the grenade / explosive-round visuals and
    // audio, so playing them here would double up. Internal detonations use
    // _explosionFx directly.
    const center = new THREE.Vector3(
      position.x,
      Number.isFinite(position.y) ? Math.max(0.15, position.y) : 0.4,
      position.z,
    );
    this._damageEnemiesInRadius(center, radius, amount, source, {
      exclude: typeof source === "object" ? source : null,
      los: true,
    });
  }

  /**
   * Stun enemies around a point. Does not damage them.
   * @param {THREE.Vector3} position
   * @param {number} radius
   * @param {number} duration
   */
  stun(position, radius, duration) {
    if (!position || !Number.isFinite(radius) || radius <= 0) return;
    if (!Number.isFinite(duration) || duration <= 0) return;
    const px = position.x;
    const pz = position.z;
    const r2 = radius * radius;

    for (let i = 0; i < this._enemies.length; i++) {
      const e = this._enemies[i];
      if (!e || !e.alive || e.dying) continue;
      const dx = e.position.x - px;
      const dz = e.position.z - pz;
      if (dx * dx + dz * dz > r2) continue;
      e.stunTimer = Math.max(e.stunTimer, duration);
      if (e.kind === "brute" && e.state === "charge") e.chargeDirX = e.chargeDirZ = 0;
      this._hideRing(e);
      this._hideLane(e);
      this._resetEye(e);
      this._setState(e, e.kind === "guard" ? "strafe" : "chase");
      e.attackCd = Math.max(e.attackCd, 0.25);
    }

    const pulse = new THREE.Vector3(px, Number.isFinite(position.y) ? position.y : 0.02, pz);
    this._fx("spawnPulse", pulse, {
      radius,
      color: GOLD,
      duration: 0.45,
      stun: true,
    });
  }

  /** Remove every enemy, projectile, telegraph and queued spawn. */
  clear() {
    for (let i = 0; i < this._enemies.length; i++) this._destroyEnemy(this._enemies[i]);
    this._enemies.length = 0;

    for (let i = 0; i < this._telegraphs.length; i++) this._removeTelegraph(this._telegraphs[i]);
    this._telegraphs.length = 0;
    this._waveQueue.length = 0;

    for (let i = 0; i < this._projectiles.length; i++) {
      const p = this._projectiles[i];
      this.scene?.remove?.(p.sprite);
    }
    this._projectiles.length = 0;
    this._projectilePool.length = 0;

    this._disposeShared();
    this._clock = 0;
    this._nextId = 1;
  }

  /** Full teardown. The manager is not reusable afterwards. */
  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this.clear();
    try { this._factory?.dispose?.(); } catch (err) { console.warn("[enemies] factory dispose", err); }
    this._factory = null;
  }

  /* ---------------------------- spawn queue ---------------------------- */

  _updateSpawnQueue() {
    if (!this._waveQueue.length) return;
    let i = 0;
    while (i < this._waveQueue.length) {
      const q = this._waveQueue[i];
      if (q.at > this._clock) {
        i++;
        continue;
      }
      if (this.aliveCount + this._telegraphs.length >= this.maxActive) {
        q.at = this._clock + 0.4;
        i++;
        continue;
      }
      const y = q.kind === "wisp" ? 1.9 + Math.random() * 0.6 : 0;
      const spot = this._findSpawnPoint(q.cx, q.cz, q.radius, q.angle, y, q.kind);
      if (!spot) {
        q.at = this._clock + 0.9;
        i++;
        continue;
      }
      this._waveQueue.splice(i, 1);
      this._startTelegraph(q.kind, spot.x, spot.z, y, q.opts);
    }
  }

  _updateTelegraphs(dt) {
    for (let i = this._telegraphs.length - 1; i >= 0; i--) {
      const t = this._telegraphs[i];
      t.timer -= dt;
      const k = clamp01(1 - t.timer / t.duration);

      if (t.group) t.group.rotation.y += dt * 2.1;
      if (t.points) {
        t.points.scale.setScalar(1 + k * 0.35);
        t.points.position.y = 0.06 + Math.sin(this._clock * 4.2 + t.phase) * 0.045;
      }
      if (t.ring) {
        t.ring.scale.setScalar(t.ringScale * (0.72 + k * 0.5));
        t.ringMat.opacity = 0.18 + 0.4 * Math.abs(Math.sin(k * Math.PI));
      }

      if (t.timer > 0) continue;

      if (this.aliveCount >= this.maxActive) {
        t.timer = 0.25;
        continue;
      }

      if (!this._isSpawnValid(t.x, t.z, t.y, t.kind)) {
        const spot = this._findSpawnPoint(t.x, t.z, 5, Math.random() * Math.PI * 2, t.y, t.kind);
        if (!spot) {
          t.timer = 0.3;
          continue;
        }
        t.x = spot.x;
        t.z = spot.z;
        if (t.group) t.group.position.set(t.x, 0, t.z);
        t.timer = 0.25;
        continue;
      }

      const enemy = this._spawnEnemy(t.kind, t.x, t.y, t.z, t.opts);
      if (!enemy) {
        t.timer = 0.3;
        continue;
      }
      this._removeTelegraph(t);
      this._telegraphs.splice(i, 1);
    }
  }

  _startTelegraph(kind, x, z, y, opts) {
    this._ensureShared();
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const bodyRadius = ENEMY_STATS[kind]?.radius ?? 0.4;
    const telegraphRadius = 1.05 + bodyRadius * 1.45;
    let ring = null;
    let ringMat = null;
    let ringScale = telegraphRadius / 0.95;
    let usedPulse = false;

    if (this.effects && typeof this.effects.spawnPulse === "function") {
      try {
        this.effects.spawnPulse(new THREE.Vector3(x, 0.02, z), {
          radius: telegraphRadius,
          color: EMBER,
          duration: SPAWN_TELEGRAPH,
          kind,
        });
        usedPulse = true;
      } catch (err) {
        usedPulse = false;
      }
    }

    if (!usedPulse) {
      ringMat = new THREE.MeshBasicMaterial({
        color: EMBER,
        transparent: true,
        opacity: 0.4,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      ring = new THREE.Mesh(this._shared.ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.03;
      ring.scale.setScalar(ringScale);
      group.add(ring);
    }

    // spawnPulse already draws a ring and ember wisps. Only build the
    // self-contained fallback when the effects module cannot do it.
    let points = null;
    if (!usedPulse) {
      points = new THREE.Points(this._shared.spawnPointsGeo, this._shared.spawnPointsMat);
      points.position.y = 0.06;
      group.add(points);
    }
    if (group.children.length) this.scene?.add?.(group);

    this._telegraphs.push({
      kind,
      x,
      z,
      y,
      opts: opts || {},
      timer: SPAWN_TELEGRAPH,
      duration: SPAWN_TELEGRAPH,
      group,
      ring,
      ringMat,
      ringScale,
      points,
      phase: Math.random() * Math.PI * 2,
    });
  }

  _removeTelegraph(t) {
    if (!t) return;
    if (t.group) this.scene?.remove?.(t.group);
    if (t.ringMat) {
      try { t.ringMat.dispose(); } catch (err) { /* ignore */ }
    }
    t.group = null;
    t.ring = null;
    t.ringMat = null;
    t.points = null;
  }

  /* --------------------------- enemy creation -------------------------- */

  _spawnEnemy(kind, x, y, z, opts = {}) {
    const key = this._normalizeKind(kind);
    if (!key) return null;
    if (this.aliveCount >= this.maxActive) return null;
    const stats = ENEMY_STATS[key];

    this._ensureShared();

    const elite = !!opts.elite;
    const hpScale = positive(opts.hpScale, 1);
    const damageScale = positive(opts.damageScale, 1);
    const speedScale = positive(opts.speedScale, 1);

    const model = this._createModel(key, { elite, wave: opts.wave ?? 1 });
    const wrapper = new THREE.Group();
    // EnemyModelFactory authors its meshes facing local -Z. The contract yaw
    // for the wrapper is atan2(dx, dz) (wrapper +Z at the player), so turn the
    // model inside the wrapper and mirror its hit spheres to match.
    model.group.rotation.y = Math.PI;
    wrapper.add(model.group);

    const hoverBase = key === "wisp"
      ? clamp(Number.isFinite(y) && y > 0.1 ? y : 1.9 + Math.random() * 0.6, 1.9, 2.5)
      : null;
    wrapper.position.set(x, hoverBase ?? y, z);

    const px = this.player?.position.x ?? x;
    const pz = this.player?.position.z ?? z - 1;
    wrapper.rotation.y = Math.atan2(px - x, pz - z);
    // The factory's contact shadow is local to the model root; keep it on the
    // ground when a wisp hovers (and for any explicit elevated spawn).
    if (model.shadow) model.shadow.position.y = -wrapper.position.y + 0.018;
    this.scene?.add?.(wrapper);

    const materials = this._captureMaterials(model);
    const canFade = typeof model.setOpacity === "function";
    if (canFade) {
      try { model.setOpacity(0.08); } catch (err) { /* visual only */ }
    }

    const height = positive(model.height, FALLBACK_HEIGHTS[key] || 1.8);
    const radius = stats.radius;
    const glowPart = model.parts?.glow;
    const glowMat = Array.isArray(glowPart?.material) ? glowPart.material[0] : (glowPart?.material || null);
    const sourceSpheres = this._validHitSpheres(model)
      ? model.hitSpheres
      : this._makeHitSpheres(height, radius);
    const hitSpheres = [];
    for (let i = 0; i < sourceSpheres.length; i++) {
      const h = sourceSpheres[i];
      hitSpheres.push({
        center: new THREE.Vector3(-h.center.x, h.center.y, -h.center.z),
        radius: h.radius,
        part: h.part,
      });
    }

    const maxHp = stats.hp * hpScale * (elite ? 1.6 : 1);
    const e = {
      id: this._nextId++,
      kind: key,
      elite,
      wave: Number.isFinite(opts.wave) ? opts.wave : 1,
      group: wrapper,
      model,
      position: wrapper.position,
      hp: maxHp,
      maxHp,
      radius,
      height,
      headY: positive(model.headY, height * 0.82),
      alive: true,
      dying: false,
      state: key === "guard" ? "strafe" : "chase",
      stateTime: 0,
      speed: stats.speed * speedScale * (elite ? 1.25 : 1),
      stats,
      damage: stats.damage * damageScale,
      score: Math.round(stats.score * (elite ? 2.0 : 1)),
      spawnProtect: 0.35,

      hitSpheres,
      partMults: PART_MULTIPLIERS[key] || PART_MULTIPLIERS.stalker,
      materials,
      canFade,
      baseMats: materials,

      eyeGlow: model.eyeGlow || null,
      eyeBaseScale: model.eyeGlow ? model.eyeGlow.scale.clone() : null,
      glowMat,
      glowBaseIntensity: typeof glowMat?.emissiveIntensity === "number"
        ? glowMat.emissiveIntensity
        : null,
      ring: null,
      ringMat: null,
      lane: null,
      laneMat: null,
      eliteSprite: null,

      attackCd: key === "guard" || key === "wisp"
        ? 0.6 + Math.random() * 1.2
        : key === "brute" ? 0.9 + Math.random() * 0.8 : 0.25 + Math.random() * 0.5,
      chargeCd: key === "brute" ? 1.2 + Math.random() * 1.8 : 0,
      chargeDirX: 0,
      chargeDirZ: 0,
      chargeSpeed: BRUTE_CHARGE.speed * (speedScale * (elite ? 1.25 : 1)),
      burstShots: 0,
      shotTimer: 0,
      strafeDir: Math.random() < 0.5 ? -1 : 1,
      strafeTimer: 1.2 + Math.random() * 2.2,

      desiredX: 0,
      desiredZ: 0,
      knockX: 0,
      knockZ: 0,
      moveBlocked: false,
      avoidX: 0,
      avoidZ: 0,
      avoidTimer: 0,
      stuckTimer: 0,
      stuckCount: 0,
      stuckX: x,
      stuckZ: z,
      lastMoveDist: 0,

      hitTimer: 0,
      flashTimer: 0,
      stunTimer: 0,
      deathTimer: 0,
      appear: 0.26,
      reported: false,
      exploded: false,
      lastHitPart: "body",
      phase: Math.random() * Math.PI * 2,
      hoverBase,
      animState: { mode: "idle" },
    };

    if (elite) {
      const sprite = new THREE.Sprite(this._shared.eliteMat);
      sprite.position.set(0, height + 0.32, 0);
      sprite.scale.set(0.3, 0.42, 1);
      sprite.renderOrder = 4;
      wrapper.add(sprite);
      e.eliteSprite = sprite;
    }

    this._enemies.push(e);
    this._emit("onSpawn", e);
    this._sound("spawn", key);

    // Arrival flash. The telegraph ring fades on its own; this pulse is the
    // moment the spirit actually steps out of the ink.
    this._fx("spawnPulse", new THREE.Vector3(x, 0.02, z), {
      radius: 0.85 + radius * 0.8,
      color: GOLD,
      duration: 0.38,
      kind: key,
      materialise: true,
    });

    return e;
  }

  _createModel(kind, opts) {
    if (this._factory) {
      try {
        const model = this._factory.create(kind, { elite: !!opts.elite });
        if (model && model.group) return model;
      } catch (err) {
        console.warn(`[enemies] model create failed for ${kind}`, err);
      }
    }
    return this._makeFallbackModel(kind);
  }

  _makeFallbackModel(kind) {
    const stats = ENEMY_STATS[kind] || ENEMY_STATS.stalker;
    const height = FALLBACK_HEIGHTS[kind] || 1.8;
    const r = stats.radius;

    const group = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x191614,
      roughness: 0.94,
      metalness: 0.02,
      emissive: 0x3a1507,
      emissiveIntensity: 0.35,
    });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffb066 });

    const bodyGeo = new THREE.CylinderGeometry(r * 0.55, r * 0.95, height * 0.66, 8);
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = height * 0.35;
    body.castShadow = false;
    group.add(body);

    const headGeo = new THREE.SphereGeometry(r * 0.62, 8, 6);
    const head = new THREE.Mesh(headGeo, bodyMat);
    head.position.y = height * 0.78;
    group.add(head);

    const eyeGeo = new THREE.SphereGeometry(Math.max(0.025, r * 0.11), 6, 4);
    const eyeGroup = new THREE.Group();
    eyeGroup.position.y = height * 0.8;
    for (let s = -1; s <= 1; s += 2) {
      const eye = new THREE.Mesh(eyeGeo, eyeMat);
      eye.position.set(s * r * 0.26, 0, -r * 0.42);
      eyeGroup.add(eye);
    }
    group.add(eyeGroup);

    const materials = [bodyMat, eyeMat];
    return {
      group,
      height,
      radius: r,
      headY: height * 0.78,
      hitSpheres: null,
      materials,
      eyeGlow: eyeGroup,
      parts: {},
      animate() {},
      setOpacity(v) {
        const value = clamp01(v);
        for (let i = 0; i < materials.length; i++) {
          const m = materials[i];
          m.transparent = value < 0.999;
          m.opacity = value;
          m.depthWrite = value > 0.55;
        }
      },
      dispose() {
        const seen = new Set();
        group.traverse((o) => {
          if (!o.isMesh) return;
          o.geometry?.dispose?.();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) {
            if (m && !seen.has(m)) {
              seen.add(m);
              m.dispose?.();
            }
          }
        });
      },
    };
  }

  _captureMaterials(model) {
    const out = [];
    const list = Array.isArray(model?.materials) ? model.materials : [];
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (!m) continue;
      if (out.some((entry) => entry.m === m)) continue;
      out.push({
        m,
        color: m.color?.isColor ? m.color.clone() : null,
        emissive: m.emissive?.isColor ? m.emissive.clone() : null,
        emissiveIntensity: typeof m.emissiveIntensity === "number" ? m.emissiveIntensity : null,
      });
    }
    return out;
  }

  _validHitSpheres(model) {
    const list = model?.hitSpheres;
    if (!Array.isArray(list) || list.length === 0) return false;
    for (let i = 0; i < list.length; i++) {
      const h = list[i];
      if (!h || !h.center) return false;
      if (!Number.isFinite(h.center.x) || !Number.isFinite(h.center.y) || !Number.isFinite(h.center.z)) {
        return false;
      }
      if (!Number.isFinite(h.radius) || h.radius <= 0) return false;
    }
    return true;
  }

  _makeHitSpheres(height, radius) {
    const out = [];
    out.push({
      center: new THREE.Vector3(0, height * 0.82, 0),
      radius: Math.max(0.16, height * 0.14),
      part: "head",
    });
    out.push({
      center: new THREE.Vector3(0, height * 0.5, 0),
      radius: Math.max(radius * 1.05, height * 0.24),
      part: "body",
    });
    out.push({
      center: new THREE.Vector3(-radius * 0.72, height * 0.34, 0),
      radius: Math.max(0.12, radius * 0.5),
      part: "limb",
    });
    out.push({
      center: new THREE.Vector3(radius * 0.72, height * 0.34, 0),
      radius: Math.max(0.12, radius * 0.5),
      part: "limb",
    });
    return out;
  }

  /* ------------------------------- update ------------------------------ */

  _updateEnemies(dt, time) {
    const count = this._enemies.length;
    for (let i = 0; i < count; i++) {
      const e = this._enemies[i];
      if (!e || !e.group) continue;
      if (!e.alive && !e.dying) continue;
      if (e.dying) {
        this._updateDying(e, dt, time);
        continue;
      }
      this._updateEnemy(e, dt, time);
    }
  }

  _updateEnemy(e, dt, time) {
    if (!e || !e.model) return;
    if (e.spawnProtect > 0) e.spawnProtect = Math.max(0, e.spawnProtect - dt);
    if (e.attackCd > 0) e.attackCd = Math.max(0, e.attackCd - dt);
    if (e.chargeCd > 0) e.chargeCd = Math.max(0, e.chargeCd - dt);
    if (e.stunTimer > 0) e.stunTimer = Math.max(0, e.stunTimer - dt);
    if (e.hitTimer > 0) e.hitTimer = Math.max(0, e.hitTimer - dt);
    if (e.avoidTimer > 0) e.avoidTimer = Math.max(0, e.avoidTimer - dt);
    if (e.strafeTimer > 0) e.strafeTimer -= dt;
    if (e.flashTimer > 0) {
      e.flashTimer -= dt;
      if (e.flashTimer <= 0) this._restoreHitFlash(e);
    }
    if (e.appear > 0) {
      e.appear = Math.max(0, e.appear - dt);
      this._setOpacity(e, 0.08 + (1 - e.appear / 0.26) * 0.92);
      if (e.appear <= 0) this._setOpacity(e, 1);
    }

    e.stateTime += dt;
    e.desiredX = 0;
    e.desiredZ = 0;

    if (e.stunTimer > 0) {
      this._updateEye(e, time);
      this._applyMovement(e, dt);
      this._animate(e, dt, time);
      return;
    }

    if (e.state === "recover") {
      this._facePlayer(e, dt, 5.5);
      if (e.stateTime >= (RECOVER_TIME[e.kind] ?? 0.35)) this._defaultState(e);
    } else {
      switch (e.kind) {
        case "stalker": this._updateStalker(e, dt); break;
        case "guard": this._updateGuard(e, dt); break;
        case "brute": this._updateBrute(e, dt); break;
        case "bomber": this._updateBomber(e, dt); break;
        case "wisp": this._updateWisp(e, dt); break;
        default: break;
      }
    }

    // A callback may have cleared the manager between AI calls.
    if (!e.model) return;

    this._updateEye(e, time);
    this._applyMovement(e, dt);

    if (e.kind === "brute" && e.state === "charge" && e.alive) {
      const p = this.player?.position;
      if (p) {
        const dx = p.x - e.position.x;
        const dz = p.z - e.position.z;
        if (dx * dx + dz * dz <= (e.radius + 0.62) * (e.radius + 0.62)) {
          this._hitPlayer(e, e.damage);
          _v1.set(p.x, p.y + 1.0, p.z);
          _v2.set(dx, 0, dz).normalize();
          this._fx("impact", _v1, _v2, "enemy", { charge: true });
          this._setState(e, "recover");
        } else if (e.moveBlocked) {
          this._bruteImpact(e);
        } else if (e.stateTime >= BRUTE_CHARGE.duration) {
          this._setState(e, "recover");
        }
      } else if (e.moveBlocked) {
        this._bruteImpact(e);
      } else if (e.stateTime >= BRUTE_CHARGE.duration) {
        this._setState(e, "recover");
      }
    }

    if (e.kind === "wisp") {
      e.group.position.y = e.hoverBase + Math.sin(time * 1.9 + e.phase) * 0.1;
      if (e.model.shadow) e.model.shadow.position.y = -e.group.position.y + 0.018;
    }

    this._animate(e, dt, time);
  }

  _updateDying(e, dt, time) {
    if (!e || !e.model) return;
    e.deathTimer -= dt;
    const k = clamp01(1 - e.deathTimer / DEATH_TIME);
    this._setOpacity(e, 1 - smoothstep(0.3, 1, k));
    this._animate(e, dt, time);
  }

  _cullDying() {
    for (let i = this._enemies.length - 1; i >= 0; i--) {
      const e = this._enemies[i];
      if (!e.dying) continue;
      if (e.deathTimer > 0) continue;
      this._destroyEnemy(e);
      this._enemies.splice(i, 1);
    }
  }

  _setState(e, state) {
    if (!e || e.state === state) return;
    if (
      e.state === "windup" ||
      e.state === "chargeWindup" ||
      e.state === "charge" ||
      e.state === "burst"
    ) {
      this._hideRing(e);
      this._hideLane(e);
    }
    e.state = state;
    e.stateTime = 0;
    e.desiredX = 0;
    e.desiredZ = 0;
  }

  _defaultState(e) {
    this._setState(e, e.kind === "guard" ? "strafe" : "chase");
  }

  /* ------------------------------ stalker ------------------------------ */

  _updateStalker(e, dt) {
    const p = this.player?.position;
    if (!p) return;
    const dx = p.x - e.position.x;
    const dz = p.z - e.position.z;
    const dist = Math.hypot(dx, dz);
    this._facePlayer(e, dt, 7.5);

    if (e.state === "windup") {
      this._showRing(e, e.stats.attackRange, EMBER, e.stateTime);
      if (e.stateTime >= e.stats.windup) {
        if (this._meleeReach(e, e.stats.attackRange + 0.55)) {
          this._meleeDamage(e);
        }
        this._setState(e, "strike");
      }
      return;
    }

    if (e.state === "strike") {
      if (e.stateTime >= 0.17) this._setState(e, "recover");
      return;
    }

    const inv = dist > 1e-4 ? 1 / dist : 0;
    if (dist > e.stats.attackRange * 0.82) {
      const speed = e.speed * (dist > 6 ? 1.12 : 1);
      e.desiredX = dx * inv * speed;
      e.desiredZ = dz * inv * speed;
    } else if (e.attackCd > 0) {
      // Circling while the claws reset makes a pack feel alive.
      if (e.strafeTimer <= 0) {
        e.strafeDir *= -1;
        e.strafeTimer = 1.1 + Math.random() * 1.8;
      }
      const speed = e.speed * 0.34 * e.strafeDir;
      e.desiredX = -dz * inv * speed;
      e.desiredZ = dx * inv * speed;
    }

    if (
      e.spawnProtect <= 0 &&
      e.attackCd <= 0 &&
      dist <= e.stats.attackRange &&
      this._meleeReach(e, e.stats.attackRange + 0.35)
    ) {
      this._setState(e, "windup");
      e.attackCd = e.stats.cooldown;
      e.desiredX = 0;
      e.desiredZ = 0;
    }
  }

  /* ------------------------------- guard ------------------------------- */

  _updateGuard(e, dt) {
    const p = this.player?.position;
    if (!p) return;
    const dx = p.x - e.position.x;
    const dz = p.z - e.position.z;
    const dist = Math.hypot(dx, dz);
    const inv = dist > 1e-4 ? 1 / dist : 0;
    this._facePlayer(e, dt, 7);

    if (e.state === "windup") {
      this._showRing(e, 0.9, GOLD, e.stateTime);
      e.desiredX = 0;
      e.desiredZ = 0;
      if (e.stateTime >= e.stats.windup) {
        this._fireEmber(e, 0.12);
        this._emit("onRangedAttack", e);
        this._sound("enemyShot", "guard");
        e.attackCd = e.stats.cooldown;
        this._setState(e, "recover");
      }
      return;
    }

    const clear = !this._lineBlocked(
      e.position.x, e.position.y + e.height * 0.62, e.position.z,
      p.x, p.y + 1.05, p.z,
    );

    if (!clear || dist > GUARD_BAND.max) {
      const speed = e.speed * (clear ? 0.85 : 0.95);
      e.desiredX = dx * inv * speed;
      e.desiredZ = dz * inv * speed;
    } else if (dist < GUARD_BAND.min) {
      const speed = e.speed * 0.8;
      e.desiredX = -dx * inv * speed;
      e.desiredZ = -dz * inv * speed;
    } else {
      if (e.strafeTimer <= 0) {
        e.strafeDir *= -1;
        e.strafeTimer = 1.3 + Math.random() * 2.2;
      }
      const speed = e.speed * 0.56 * e.strafeDir;
      e.desiredX = -dz * inv * speed;
      e.desiredZ = dx * inv * speed;
    }

    if (
      e.spawnProtect <= 0 &&
      e.attackCd <= 0 &&
      clear &&
      dist >= 3.5 &&
      dist <= GUARD_BAND.fire
    ) {
      this._setState(e, "windup");
      e.desiredX = 0;
      e.desiredZ = 0;
    }
  }

  /* ------------------------------- brute ------------------------------- */

  _updateBrute(e, dt) {
    const p = this.player?.position;
    if (!p) return;
    const dx = p.x - e.position.x;
    const dz = p.z - e.position.z;
    const dist = Math.hypot(dx, dz);
    const inv = dist > 1e-4 ? 1 / dist : 0;

    if (e.state === "windup") {
      this._facePlayer(e, dt, 4.5);
      this._showRing(e, e.stats.attackRange, VERMILLION, e.stateTime);
      if (e.stateTime >= e.stats.windup) {
        if (this._meleeReach(e, e.stats.attackRange + 0.65)) {
          this._meleeDamage(e);
        }
        this._setState(e, "strike");
      }
      return;
    }

    if (e.state === "strike") {
      if (e.stateTime >= 0.22) this._setState(e, "recover");
      return;
    }

    if (e.state === "chargeWindup") {
      this._facePlayer(e, dt, 9);
      const laneLength = clamp(dist + 2.2, 5, 13);
      this._showLane(e, laneLength);
      if (e.stateTime >= BRUTE_CHARGE.windup) {
        const len = Math.hypot(dx, dz);
        if (len > 1e-4) {
          e.chargeDirX = dx / len;
          e.chargeDirZ = dz / len;
        } else {
          e.chargeDirX = Math.sin(e.group.rotation.y);
          e.chargeDirZ = Math.cos(e.group.rotation.y);
        }
        e.chargeCd = 6.4;
        this._hideLane(e);
        this._setState(e, "charge");
      }
      return;
    }

    if (e.state === "charge") {
      e.desiredX = e.chargeDirX * e.chargeSpeed;
      e.desiredZ = e.chargeDirZ * e.chargeSpeed;
      return;
    }

    this._facePlayer(e, dt, 4.5);
    const clear = !this._lineBlocked(
      e.position.x, e.position.y + e.height * 0.62, e.position.z,
      p.x, p.y + 1.05, p.z,
    );

    if (e.chargeCd <= 0 && dist > 3.2 && dist < 12.8) {
      this._setState(e, "chargeWindup");
      return;
    }

    if (e.spawnProtect <= 0 && e.attackCd <= 0 && clear && dist <= e.stats.attackRange) {
      this._setState(e, "windup");
      e.attackCd = e.stats.cooldown;
      return;
    }

    if (dist > e.stats.attackRange * 0.82) {
      e.desiredX = dx * inv * e.speed;
      e.desiredZ = dz * inv * e.speed;
    }
  }

  _bruteImpact(e) {
    if (e.state !== "charge") return;
    const x = e.position.x + e.chargeDirX * (e.radius + 0.45);
    const z = e.position.z + e.chargeDirZ * (e.radius + 0.45);
    this._setState(e, "recover");

    const pos = new THREE.Vector3(x, 0.55, z);
    this._explosionFx(pos, BRUTE_CHARGE.shockRadius);
    this._sound("explosion", 0.5);
    this._damageEnemiesInRadius(pos, BRUTE_CHARGE.shockRadius, e.damage * BRUTE_SHOCK_DAMAGE * 0.65, "brute", {
      exclude: e,
      los: false,
    });
    this._damagePlayerInRadius(e, pos, BRUTE_CHARGE.shockRadius, e.damage * BRUTE_SHOCK_DAMAGE, true);
  }

  /* ------------------------------- bomber ------------------------------ */

  _updateBomber(e, dt) {
    const p = this.player?.position;
    if (!p) return;
    const dx = p.x - e.position.x;
    const dz = p.z - e.position.z;
    const dist = Math.hypot(dx, dz);
    this._facePlayer(e, dt, 9);

    if (dist > 1e-4) {
      const speed = e.speed * (dist > 6 ? 1.06 : 1);
      e.desiredX = (dx / dist) * speed;
      e.desiredZ = (dz / dist) * speed;
    }

    if (e.spawnProtect <= 0 && dist <= e.stats.attackRange) {
      this._kill(e, { headshot: false, source: "bomber" });
      e.desiredX = 0;
      e.desiredZ = 0;
    }
  }

  _detonate(e) {
    if (e.exploded) return;
    e.exploded = true;

    const pos = new THREE.Vector3(e.position.x, e.position.y + 0.55, e.position.z);
    this._explosionFx(pos, BOMBER_BLAST.radius);
    if (typeof this.callbacks?.onBomberExplode === "function") {
      this._emit("onBomberExplode", e, e.position);
    } else {
      this._sound("explosion", 1);
    }

    this._damageEnemiesInRadius(
      pos, BOMBER_BLAST.enemyRadius, e.damage * 0.75, "bomber",
      { exclude: e, los: true },
    );
    this._damagePlayerInRadius(e, pos, BOMBER_BLAST.radius, e.damage, true);
  }

  /* -------------------------------- wisp ------------------------------- */

  _updateWisp(e, dt) {
    const p = this.player?.position;
    if (!p) return;
    const dx = p.x - e.position.x;
    const dz = p.z - e.position.z;
    const dist = Math.hypot(dx, dz);
    const inv = dist > 1e-4 ? 1 / dist : 0;
    this._facePlayer(e, dt, 5);

    if (e.state === "windup") {
      this._showRing(e, 0.85, GOLD, e.stateTime);
      e.desiredX = 0;
      e.desiredZ = 0;
      if (e.stateTime >= e.stats.windup) {
        e.burstShots = 2;
        e.shotTimer = 0;
        e.attackCd = e.stats.cooldown;
        this._setState(e, "burst");
        this._emit("onRangedAttack", e);
        this._sound("enemyShot", "wisp");
      }
      return;
    }

    if (e.state === "burst") {
      e.shotTimer -= dt;
      if (e.shotTimer <= 0 && e.burstShots > 0) {
        this._fireEmber(e, 0.18);
        e.burstShots--;
        e.shotTimer = 0.15;
        if (e.burstShots <= 0) this._setState(e, "recover");
      }
      return;
    }

    const clear = !this._lineBlocked(
      e.position.x, e.group.position.y + e.height * 0.55, e.position.z,
      p.x, p.y + 1.05, p.z,
    );

    if (!clear || dist > WISP_BAND.max) {
      const speed = e.speed * (clear ? 0.9 : 1);
      e.desiredX = dx * inv * speed;
      e.desiredZ = dz * inv * speed;
    } else if (dist < WISP_BAND.min) {
      const speed = e.speed * 0.9;
      e.desiredX = -dx * inv * speed;
      e.desiredZ = -dz * inv * speed;
    } else {
      if (e.strafeTimer <= 0) {
        e.strafeDir *= -1;
        e.strafeTimer = 1.6 + Math.random() * 2.4;
      }
      const speed = e.speed * 0.85 * e.strafeDir;
      e.desiredX = -dz * inv * speed;
      e.desiredZ = dx * inv * speed;
    }

    if (
      e.spawnProtect <= 0 &&
      e.attackCd <= 0 &&
      clear &&
      dist > 2.5 &&
      dist <= WISP_BAND.fire
    ) {
      this._setState(e, "windup");
      e.desiredX = 0;
      e.desiredZ = 0;
    }
  }

  /* ------------------------------ movement ----------------------------- */

  _applyMovement(e, dt) {
    let vx = e.desiredX;
    let vz = e.desiredZ;

    // Tangent unstick: blend sideways when a box or trunk headbutts us.
    // A charging brute must stay on its locked line, otherwise it would
    // curve around the very cover the player is hiding behind.
    if (e.avoidTimer > 0 && e.state !== "charge") {
      const speed = Math.hypot(vx, vz);
      if (speed > 0.05) {
        const nx = vx / speed;
        const nz = vz / speed;
        const blend = Math.min(1, (e.avoidTimer / 0.55) * 0.85);
        let bx = nx * (1 - blend) + e.avoidX * blend;
        let bz = nz * (1 - blend) + e.avoidZ * blend;
        const bl = Math.hypot(bx, bz);
        if (bl > 1e-5) {
          bx /= bl;
          bz /= bl;
          vx = bx * speed;
          vz = bz * speed;
        }
      }
    }

    const oldX = e.position.x;
    const oldZ = e.position.z;
    e.position.x += (vx + e.knockX) * dt;
    e.position.z += (vz + e.knockZ) * dt;

    this._resolveEnvironment(e);

    const movedX = e.position.x - oldX;
    const movedZ = e.position.z - oldZ;
    const moved = Math.hypot(movedX, movedZ);
    e.lastMoveDist = moved;

    const wantedSpeed = Math.hypot(vx, vz);
    if (e.state === "charge" && wantedSpeed > 0.5) {
      e.moveBlocked = moved < wantedSpeed * dt * 0.52;
    } else {
      e.moveBlocked = false;
    }

    const decay = Math.exp(-dt * 5.5);
    e.knockX *= decay;
    e.knockZ *= decay;
    if (Math.abs(e.knockX) < 0.01) e.knockX = 0;
    if (Math.abs(e.knockZ) < 0.01) e.knockZ = 0;

    // Stuck sampling only while the AI wants to move and is not attacking.
    if (wantedSpeed > 0.3 && e.state !== "charge") {
      e.stuckTimer += dt;
      if (e.stuckTimer >= 0.34) {
        const progressed = Math.hypot(e.position.x - e.stuckX, e.position.z - e.stuckZ);
        const expected = wantedSpeed * 0.34 * 0.5;
        if (progressed < Math.max(0.045, expected)) this._triggerUnstick(e, vx, vz);
        e.stuckX = e.position.x;
        e.stuckZ = e.position.z;
        e.stuckTimer = 0;
      }
    } else {
      e.stuckTimer = 0;
      e.stuckX = e.position.x;
      e.stuckZ = e.position.z;
    }
  }

  _triggerUnstick(e, vx, vz) {
    const speed = Math.hypot(vx, vz);
    let dx = 0;
    let dz = 1;
    if (speed > 1e-4) {
      dx = vx / speed;
      dz = vz / speed;
    }
    let ax = -dz;
    let az = dx;
    const probe = 1.25;
    if (!this._bodyClear(
      e.position.x + ax * probe, e.position.z + az * probe,
      e.kind === "wisp" ? e.hoverBase : e.position.y,
      e.radius * 1.05, e.height,
    )) {
      ax = -ax;
      az = -az;
    }
    if (e.stuckCount % 2 === 1) {
      // Occasionally flip even if both probes are clear, so a pack does not
      // pile into the same corner.
      ax = -ax;
      az = -az;
    }
    e.avoidX = ax;
    e.avoidZ = az;
    e.avoidTimer = 0.58;
    e.stuckCount++;
    e.stuckX = e.position.x;
    e.stuckZ = e.position.z;
  }

  _resolveEnvironment(e) {
    const p = e.position;
    const feetY = e.kind === "wisp" ? e.hoverBase : p.y;
    const bodyH = Math.max(0.5, Math.min(e.height * 0.9, 2.1));
    const top = feetY + bodyH;

    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (!c || c.disabled || !c.solid) continue;
      const cTop = c.y + c.h / 2;
      const cBottom = c.y - c.h / 2;
      if (cTop <= feetY + 0.34) continue;
      if (cBottom >= top) continue;

      const yaw = c.ry || 0;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const rx = p.x - c.x;
      const rz = p.z - c.z;
      const lx = rx * cos - rz * sin;
      const lz = rx * sin + rz * cos;
      const hw = c.w / 2;
      const hd = c.d / 2;
      const cx = clamp(lx, -hw, hw);
      const cz = clamp(lz, -hd, hd);
      let dx = lx - cx;
      let dz = lz - cz;
      const d = Math.hypot(dx, dz);
      let nx = lx;
      let nz = lz;
      if (d < 0.0001) {
        const px = hw - Math.abs(lx);
        const pz = hd - Math.abs(lz);
        if (px < pz) nx = Math.sign(lx || 1) * (hw + e.radius);
        else nz = Math.sign(lz || 1) * (hd + e.radius);
      } else if (d < e.radius) {
        const k = (e.radius - d) / d;
        nx += dx * k;
        nz += dz * k;
      } else {
        continue;
      }
      const wx = c.x + nx * cos + nz * sin;
      const wz = c.z - nx * sin + nz * cos;
      p.x = wx;
      p.z = wz;
    }

    for (let i = 0; i < this.obstacles.length; i++) {
      const o = this.obstacles[i];
      if (!o) continue;
      const dx = p.x - o.x;
      const dz = p.z - o.z;
      const d = Math.hypot(dx, dz);
      const min = o.r + e.radius;
      if (d < min && d > 0.0001) {
        const k = min / d;
        p.x = o.x + dx * k;
        p.z = o.z + dz * k;
      }
    }

    const maxR = this.bounds - e.radius;
    const dist = Math.hypot(p.x, p.z);
    if (dist > maxR && dist > 0.0001) {
      const k = maxR / dist;
      p.x *= k;
      p.z *= k;
    }
  }

  _separateEnemies() {
    const list = this._enemies;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (a.dying) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (b.dying) continue;
        const dx = b.position.x - a.position.x;
        const dz = b.position.z - a.position.z;
        const min = a.radius + b.radius + 0.07;
        const d2 = dx * dx + dz * dz;
        if (d2 >= min * min) continue;
        if (d2 < 1e-8) {
          // Deterministic nudge so two spawns can never occupy one point.
          const side = ((a.id + b.id) & 1) ? 1 : -1;
          a.position.x -= side * 0.02;
          b.position.x += side * 0.02;
          continue;
        }
        const d = Math.sqrt(d2);
        const overlap = min - d;
        const nx = dx / d;
        const nz = dz / d;
        const ma = a.kind === "brute" ? 2.6 : a.kind === "wisp" ? 0.7 : 1;
        const mb = b.kind === "brute" ? 2.6 : b.kind === "wisp" ? 0.7 : 1;
        const total = ma + mb;
        a.position.x -= nx * overlap * (mb / total);
        a.position.z -= nz * overlap * (mb / total);
        b.position.x += nx * overlap * (ma / total);
        b.position.z += nz * overlap * (ma / total);
      }
    }
    for (let i = 0; i < list.length; i++) {
      if (!list[i].dying) this._resolveEnvironment(list[i]);
    }
  }

  /* ------------------------------ projectiles -------------------------- */

  _fireEmber(e, lead) {
    if (!this.player) return;
    const p = this.player;
    const chestY = e.position.y + e.height * 0.55;
    const dx = p.position.x + (p.velocity?.x ?? 0) * lead - e.position.x;
    const dz = p.position.z + (p.velocity?.z ?? 0) * lead - e.position.z;
    let dy = p.position.y + 1.0 - chestY;
    const horizontal = Math.hypot(dx, dz);
    if (horizontal < 1e-4 && Math.abs(dy) < 1e-4) return;
    const inv = horizontal > 1e-4 ? 1 / horizontal : 0;
    const ox = e.position.x + dx * inv * 0.32;
    const oz = e.position.z + dz * inv * 0.32;
    const oy = chestY;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return;
    const speed = e.kind === "wisp" ? WISP_BAND.projectileSpeed : GUARD_BAND.projectileSpeed;

    this._ensureShared();
    let proj = this._projectilePool.pop();
    if (!proj) {
      proj = {
        sprite: new THREE.Sprite(this._shared.projectileMat),
        vel: new THREE.Vector3(),
        age: 0,
        life: 0,
        damage: 0,
        source: null,
        radius: 0.12,
      };
      proj.sprite.scale.set(0.38, 0.38, 1);
      proj.sprite.renderOrder = 3;
    }
    proj.sprite.visible = true;
    proj.sprite.position.set(ox, oy, oz);
    proj.vel.set(dx / len * speed, dy / len * speed, dz / len * speed);
    proj.age = 0;
    proj.life = 3.2;
    proj.damage = e.damage;
    proj.source = e;
    proj.radius = 0.12;
    this.scene?.add?.(proj.sprite);
    this._projectiles.push(proj);
  }

  _updateProjectiles(dt) {
    const p = this.player?.position;
    for (let i = this._projectiles.length - 1; i >= 0; i--) {
      const proj = this._projectiles[i];
      proj.age += dt;
      if (proj.age > proj.life) {
        this._retireProjectile(i);
        continue;
      }

      const ax = proj.sprite.position.x;
      const ay = proj.sprite.position.y;
      const az = proj.sprite.position.z;
      const bx = ax + proj.vel.x * dt;
      const by = ay + proj.vel.y * dt;
      const bz = az + proj.vel.z * dt;

      let hitT = 2;
      let hitKind = 0; // 1 ground, 2 box, 3 player
      let hitBox = null;

      // Ground.
      if (by <= 0.055 && ay > 0.055) {
        const t = (ay - 0.055) / Math.max(1e-6, ay - by);
        if (t < hitT) {
          hitT = t;
          hitKind = 1;
        }
      } else if (by <= 0.055) {
        hitT = 0;
        hitKind = 1;
      }

      // Solid boxes.
      for (let c = 0; c < this.colliders.length; c++) {
        const box = this.colliders[c];
        if (!box || box.disabled || !box.solid) continue;
        const t = this._segmentBoxT(ax, ay, az, bx, by, bz, box);
        if (t >= 0 && t < hitT) {
          hitT = t;
          hitKind = 2;
          hitBox = box;
        }
      }

      // Player capsule approximated by a torso sphere at the contract radius.
      if (p) {
        const t = segmentSphereT(
          ax, ay, az, bx, by, bz,
          p.x, p.y + 1.0, p.z, 0.55,
        );
        if (t >= 0 && t < hitT) {
          hitT = t;
          hitKind = 3;
        }
      }

      if (hitKind !== 0) {
        const hx = ax + (bx - ax) * hitT;
        const hy = ay + (by - ay) * hitT;
        const hz = az + (bz - az) * hitT;
        _v1.set(hx, hy, hz);

        if (hitKind === 3) {
          this._hitPlayer(proj.source, proj.damage);
          _v2.set(proj.vel.x, proj.vel.y, proj.vel.z).normalize();
          this._fx("blood", _v1, _v2, { amount: 0.45, projectile: true });
        } else if (hitKind === 2) {
          const kind = hitBox && hitBox.w < 0.6 ? "wood" : "stone";
          this._fx("impact", _v1, UP, kind);
        } else {
          this._fx("impact", _v1, UP, "dirt");
        }
        this._retireProjectile(i);
        continue;
      }

      proj.sprite.position.set(bx, by, bz);
      if (Math.hypot(bx, bz) > this.bounds + 10) this._retireProjectile(i);
    }
  }

  _retireProjectile(index) {
    const proj = this._projectiles[index];
    this._projectiles.splice(index, 1);
    proj.sprite.visible = false;
    this.scene?.remove?.(proj.sprite);
    if (this._projectilePool.length < 48) this._projectilePool.push(proj);
  }

  /* ------------------------------ combat fx ---------------------------- */

  _hitPlayer(enemy, amount) {
    if (!enemy) return;
    const value = Math.round(Number(amount));
    if (!Number.isFinite(value) || value <= 0) return;
    this._emit("onPlayerHit", {
      amount: value,
      source: enemy,
      kind: enemy.kind,
    });
  }

  _meleeReach(e, range) {
    const p = this.player?.position;
    if (!p) return false;
    const dx = p.x - e.position.x;
    const dz = p.z - e.position.z;
    if (dx * dx + dz * dz > range * range) return false;
    return !this._lineBlocked(
      e.position.x, e.position.y + e.height * 0.6, e.position.z,
      p.x, p.y + 1.0, p.z,
    );
  }

  _meleeDamage(e) {
    const p = this.player?.position;
    if (!p) return;
    this._hitPlayer(e, e.damage);
    _v1.set(p.x, p.y + 1.0, p.z);
    _v2.set(
      p.x - e.position.x, 0, p.z - e.position.z,
    ).normalize();
    this._fx("impact", _v1, _v2, "enemy", { melee: true });
  }

  _damagePlayerInRadius(enemy, position, radius, baseDamage, useLos) {
    const p = this.player?.position;
    if (!p) return;
    const cx = position.x;
    const cy = Number.isFinite(position.y) ? position.y : 0.5;
    const cz = position.z;
    const px = p.x;
    const py = p.y + 1.0;
    const pz = p.z;
    const dx = px - cx;
    const dy = py - cy;
    const dz = pz - cz;
    const d = Math.hypot(dx, dy, dz);
    if (d >= radius) return;

    // Full damage in the core, gently falling to zero at the radius. A
    // bomber detonating at contact range should deliver its full 30.
    const core = radius * 0.35;
    const t = clamp01((d - core) / Math.max(1e-6, radius - core));
    let amount = baseDamage * (1 - t * t);
    if (useLos && this._lineBlocked(cx, cy, cz, px, py, pz)) amount *= 0.4;
    this._hitPlayer(enemy, amount);
  }

  _damageEnemiesInRadius(position, radius, baseDamage, source, { exclude = null, los = true } = {}) {
    const cx = position.x;
    const cy = Number.isFinite(position.y) ? position.y : 0.5;
    const cz = position.z;
    const r2 = radius * radius;
    const count = this._enemies.length;

    for (let i = count - 1; i >= 0; i--) {
      const e = this._enemies[i];
      if (!e || !e.alive || e.dying) continue;
      if (exclude && e === exclude) continue;
      const dx = e.position.x - cx;
      const dy = e.position.y + e.height * 0.5 - cy;
      const dz = e.position.z - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > r2) continue;
      const d = Math.sqrt(d2);
      let falloff = Math.max(0, 1 - (d / radius) * (d / radius));
      if (falloff <= 0) continue;

      let blocked = false;
      if (los) {
        blocked = this._lineBlocked(
          cx, cy, cz,
          e.position.x, e.position.y + e.height * 0.5, e.position.z,
        );
        if (blocked) falloff *= 0.45;
      }

      let nx = dx;
      let nz = dz;
      const nl = Math.hypot(nx, nz);
      if (nl > 1e-5) {
        nx /= nl;
        nz /= nl;
      } else {
        nx = 0;
        nz = 1;
      }
      _v1.set(nx, 0, nz);
      this.damage(e, baseDamage * falloff, {
        part: "body",
        point: position,
        dir: _v1,
        crit: false,
        source,
      });
    }
  }

  _explosionFx(position, radius) {
    if (this.effects && typeof this.effects.explosion === "function") {
      this._fx("explosion", position, {
        radius,
        color: EMBER,
        smoke: true,
        shockwave: true,
      });
    } else {
      this._fx("spawnPulse", position, {
        radius,
        color: EMBER,
        duration: 0.55,
      });
    }
  }

  _kill(e, { headshot = false, source = "player" } = {}) {
    if (!e || !e.alive || e.dying) return;
    e.alive = false;
    e.dying = true;
    e.hp = 0;
    e.deathTimer = DEATH_TIME;
    e.appear = 0;
    e.desiredX = 0;
    e.desiredZ = 0;
    e.knockX = 0;
    e.knockZ = 0;
    e.burstShots = 0;
    this._restoreHitFlash(e);
    this._setOpacity(e, 1);
    this._hideRing(e);
    this._hideLane(e);
    this._setState(e, "death");

    if (!e.reported) {
      e.reported = true;
      this._emit("onKill", e, {
        headshot: !!headshot,
        source: this._normalizeSource(source),
      });
    }

    if (e.kind === "bomber") this._detonate(e);
  }

  _interruptAttack(e) {
    if (e.kind === "brute" && e.state === "charge") return;
    if (e.state === "windup" || e.state === "chargeWindup" || e.state === "burst") {
      this._hideRing(e);
      this._hideLane(e);
      this._setState(e, "recover");
    }
  }

  /* ------------------------------- visuals ----------------------------- */

  _ensureRing(e) {
    if (e.ring) return;
    this._ensureShared();
    const mat = new THREE.MeshBasicMaterial({
      color: EMBER,
      transparent: true,
      opacity: 0.4,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(this._shared.ringGeo, mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.035;
    ring.renderOrder = 2;
    ring.visible = false;
    e.group.add(ring);
    e.ring = ring;
    e.ringMat = mat;
  }

  _showRing(e, radius, color, phase) {
    this._ensureRing(e);
    e.ring.visible = true;
    e.ringMat.color.setHex(color);
    const pulse = 0.94 + Math.abs(Math.sin(phase * 15)) * 0.09;
    e.ring.scale.setScalar((radius / 0.95) * pulse);
    e.ringMat.opacity = 0.25 + Math.abs(Math.sin(phase * 19)) * 0.3;
  }

  _hideRing(e) {
    if (e.ring) e.ring.visible = false;
  }

  _ensureLane(e) {
    if (e.lane) return;
    this._ensureShared();
    const mat = new THREE.MeshBasicMaterial({
      color: VERMILLION,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const lane = new THREE.Mesh(this._shared.chargeLaneGeo, mat);
    lane.position.y = 0.045;
    lane.visible = false;
    lane.renderOrder = 2;
    e.group.add(lane);
    e.lane = lane;
    e.laneMat = mat;
  }

  _showLane(e, length) {
    this._ensureLane(e);
    e.lane.visible = true;
    e.lane.scale.set(e.radius * 2 + 1.0, 1, length);
    e.laneMat.opacity = 0.16 + Math.abs(Math.sin(e.stateTime * 12)) * 0.18;
  }

  _hideLane(e) {
    if (e.lane) e.lane.visible = false;
  }

  _updateEye(e, time) {
    let scale = 1;
    if (e.kind === "bomber") {
      const p = this.player?.position;
      if (p) {
        const dx = p.x - e.position.x;
        const dz = p.z - e.position.z;
        const dist = Math.hypot(dx, dz);
        const proximity = clamp01(1 - dist / 12);
        const rate = 2.5 + proximity * 12;
        scale = 1 + Math.abs(Math.sin(time * rate)) * (0.35 + proximity * 0.9);
      }
    } else if (
      e.state === "windup" ||
      e.state === "chargeWindup" ||
      e.state === "charge" ||
      e.state === "burst"
    ) {
      scale = 1 + Math.abs(Math.sin(time * 22)) * 0.55;
    }

    if (e.eyeGlow && e.eyeBaseScale) {
      e.eyeGlow.scale.copy(e.eyeBaseScale).multiplyScalar(scale);
    }
    // The real visual factory's eyeGlow is an empty anchor; the visible ember
    // eyes live in the `glow` material. Pulse that material so bomber fuses
    // and attack windups actually read at night.
    if (e.glowMat && e.glowBaseIntensity !== null && e.flashTimer <= 0) {
      e.glowMat.emissiveIntensity = e.glowBaseIntensity * (1 + (scale - 1) * 1.35);
    }
  }

  _resetEye(e) {
    if (e.eyeGlow && e.eyeBaseScale) e.eyeGlow.scale.copy(e.eyeBaseScale);
    if (e.glowMat && e.glowBaseIntensity !== null) {
      e.glowMat.emissiveIntensity = e.glowBaseIntensity;
    }
  }

  _facePlayer(e, dt, rate) {
    const p = this.player?.position;
    if (!p) return;
    const dx = p.x - e.position.x;
    const dz = p.z - e.position.z;
    if (dx * dx + dz * dz < 1e-6) return;
    const target = Math.atan2(dx, dz);
    const k = 1 - Math.exp(-rate * dt);
    e.group.rotation.y = lerpAngle(e.group.rotation.y, target, k);
  }

  _setOpacity(e, value) {
    if (!e.canFade || !e.model) return;
    try { e.model.setOpacity(value); } catch (err) { /* visual only */ }
  }

  _animate(e, dt, time) {
    if (!e.model || typeof e.model.animate !== "function") return;
    let mode = "idle";
    if (e.dying) {
      mode = "death";
    } else if (e.stunTimer > 0 || e.hitTimer > 0) {
      mode = "hit";
    } else {
      switch (e.state) {
        case "windup":
        case "chargeWindup": mode = "windup"; break;
        case "strike":
        case "burst": mode = "attack"; break;
        case "charge": mode = "charge"; break;
        case "chase":
        case "strafe":
          if (e.kind === "wisp") mode = "idle";
          else if (e.kind === "bomber" || e.kind === "stalker") mode = "run";
          else mode = "walk";
          break;
        case "recover": mode = "idle"; break;
        default: mode = "idle"; break;
      }
    }
    e.animState.mode = mode;
    e.animState.speed = e.state === "charge"
      ? e.chargeSpeed
      : Math.hypot(e.desiredX, e.desiredZ);
    try {
      e.model.animate(dt, time, e.animState);
    } catch (err) {
      // A visual failure must never stop combat.
    }
  }

  _applyHitFlash(e) {
    for (let i = 0; i < e.baseMats.length; i++) {
      const entry = e.baseMats[i];
      const m = entry.m;
      if (!m) continue;
      if (entry.emissive && m.emissive?.isColor) {
        m.emissive.setRGB(1, 0.48, 0.16);
        m.emissiveIntensity = Math.max(entry.emissiveIntensity ?? 0, 1.35);
      } else if (entry.color && m.color?.isColor) {
        m.color.copy(entry.color).lerp(HOT, 0.72);
      }
    }
  }

  _restoreHitFlash(e) {
    e.flashTimer = 0;
    for (let i = 0; i < e.baseMats.length; i++) {
      const entry = e.baseMats[i];
      const m = entry.m;
      if (!m) continue;
      if (entry.color && m.color?.isColor) m.color.copy(entry.color);
      if (entry.emissive && m.emissive?.isColor) m.emissive.copy(entry.emissive);
      if (entry.emissiveIntensity !== null) m.emissiveIntensity = entry.emissiveIntensity;
    }
  }

  _destroyEnemy(e) {
    this._restoreHitFlash(e);
    this._hideRing(e);
    this._hideLane(e);
    if (e.ring) {
      e.group.remove(e.ring);
      try { e.ringMat?.dispose?.(); } catch (err) { /* ignore */ }
      e.ring = null;
      e.ringMat = null;
    }
    if (e.lane) {
      e.group.remove(e.lane);
      try { e.laneMat?.dispose?.(); } catch (err) { /* ignore */ }
      e.lane = null;
      e.laneMat = null;
    }
    if (e.eliteSprite) {
      e.group.remove(e.eliteSprite);
      e.eliteSprite = null;
    }
    this.scene?.remove?.(e.group);
    try { e.model?.dispose?.(); } catch (err) { /* ignore */ }
    e.model = null;
    e.alive = false;
  }

  /* ------------------------------ spawn math --------------------------- */

  _normalizeKind(kind) {
    if (typeof kind === "string" && ENEMY_STATS[kind]) return kind;
    console.warn(`[enemies] unknown enemy kind: ${kind}`);
    return null;
  }

  _readPosition(value) {
    if (!value) return null;
    if (Array.isArray(value)) {
      const x = Number(value[0]);
      const z = Number(value[1]);
      if (Number.isFinite(x) && Number.isFinite(z)) return { x, y: 0, z };
      return null;
    }
    if (Number.isFinite(value.x) && Number.isFinite(value.z)) {
      return {
        x: value.x,
        z: value.z,
        y: Number.isFinite(value.y) ? value.y : 0,
      };
    }
    return null;
  }

  _normaliseKindPool(kinds) {
    if (!kinds) return null;
    if (typeof kinds === "string") {
      return ENEMY_STATS[kinds] ? { list: [kinds], weights: null } : null;
    }
    if (Array.isArray(kinds)) {
      const list = [];
      for (let i = 0; i < kinds.length; i++) {
        const k = kinds[i];
        if (typeof k === "string" && ENEMY_STATS[k]) list.push(k);
      }
      return list.length ? { list, weights: null } : null;
    }
    if (typeof kinds === "object") {
      const list = [];
      const weights = [];
      for (const k of Object.keys(kinds)) {
        const w = Number(kinds[k]);
        if (ENEMY_STATS[k] && Number.isFinite(w) && w > 0) {
          list.push(k);
          weights.push(w);
        }
      }
      return list.length ? { list, weights } : null;
    }
    return null;
  }

  _chooseKind(pool, wave) {
    if (!pool) return this._defaultKind(wave);
    if (!pool.weights) {
      return pool.list[(Math.random() * pool.list.length) | 0];
    }
    let total = 0;
    for (let i = 0; i < pool.weights.length; i++) total += pool.weights[i];
    let r = Math.random() * total;
    for (let i = 0; i < pool.list.length; i++) {
      r -= pool.weights[i];
      if (r <= 0) return pool.list[i];
    }
    return pool.list[pool.list.length - 1];
  }

  _defaultKind(wave) {
    const r = Math.random();
    if (wave <= 1) return "stalker";
    if (wave === 2) return r < 0.65 ? "stalker" : "guard";
    if (wave === 3) {
      return r < 0.45 ? "stalker" : r < 0.7 ? "guard" : r < 0.9 ? "bomber" : "wisp";
    }
    return r < 0.35 ? "stalker"
      : r < 0.55 ? "guard"
        : r < 0.75 ? "bomber"
          : r < 0.9 ? "wisp" : "brute";
  }

  _resolveSpawn(x, z, y, kind) {
    if (this._isSpawnValid(x, z, y, kind)) return { x, z };
    return this._findSpawnPoint(x, z, 6, Math.random() * Math.PI * 2, y, kind);
  }

  _findSpawnPoint(cx, cz, radius, preferredAngle, y, kind) {
    const ring = Math.max(2, radius);

    for (let i = 0; i < 22; i++) {
      const angle = i === 0 && Number.isFinite(preferredAngle)
        ? preferredAngle
        : Math.random() * Math.PI * 2;
      const r = ring * (0.78 + Math.random() * 0.32);
      const x = cx + Math.cos(angle) * r;
      const z = cz + Math.sin(angle) * r;
      if (this._isSpawnValid(x, z, y, kind)) return { x, z };
    }

    for (let pass = 0; pass < 4; pass++) {
      const r = 4 + pass * 4;
      for (let i = 0; i < 10; i++) {
        const angle = Math.random() * Math.PI * 2;
        const x = cx + Math.cos(angle) * r;
        const z = cz + Math.sin(angle) * r;
        if (this._isSpawnValid(x, z, y, kind)) return { x, z };
      }
    }

    // Last resort: a ring around the player, still respecting the 10 m rule.
    const px = this.player?.position.x ?? 0;
    const pz = this.player?.position.z ?? 0;
    for (let i = 0; i < 26; i++) {
      const angle = Math.random() * Math.PI * 2;
      const r = MIN_SPAWN_PLAYER_DIST + 0.6 + Math.random() * 6.5;
      const x = px + Math.cos(angle) * r;
      const z = pz + Math.sin(angle) * r;
      if (this._isSpawnValid(x, z, y, kind)) return { x, z };
    }
    return null;
  }

  _isSpawnValid(x, z, y, kind) {
    const p = this.player?.position;
    if (p) {
      const dx = x - p.x;
      const dz = z - p.z;
      if (dx * dx + dz * dz < MIN_SPAWN_PLAYER_DIST * MIN_SPAWN_PLAYER_DIST) return false;
    }
    const stats = ENEMY_STATS[kind] || ENEMY_STATS.stalker;
    const height = FALLBACK_HEIGHTS[kind] || 1.8;
    return this._bodyClear(x, z, y, stats.radius, height);
  }

  _bodyClear(x, z, y, radius, height) {
    const r = radius + 0.1;
    if (Math.hypot(x, z) > this.bounds - r - 0.4) return false;

    for (let i = 0; i < this.obstacles.length; i++) {
      const o = this.obstacles[i];
      if (!o) continue;
      const dx = x - o.x;
      const dz = z - o.z;
      const min = o.r + r;
      if (dx * dx + dz * dz < min * min) return false;
    }

    const bottom = y + 0.18;
    const top = y + Math.max(0.5, height * 0.9);
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (!c || c.disabled || !c.solid) continue;
      const cTop = c.y + c.h / 2;
      const cBottom = c.y - c.h / 2;
      if (cTop <= bottom || cBottom >= top) continue;
      const yaw = c.ry || 0;
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const dx = x - c.x;
      const dz = z - c.z;
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      if (Math.abs(lx) <= c.w / 2 + r && Math.abs(lz) <= c.d / 2 + r) return false;
    }
    return true;
  }

  /* ---------------------------- collision math -------------------------- */

  _lineBlocked(ax, ay, az, bx, by, bz) {
    for (let i = 0; i < this.colliders.length; i++) {
      const c = this.colliders[i];
      if (!c || c.disabled || !c.solid) continue;
      if (this._segmentBoxT(ax, ay, az, bx, by, bz, c) >= 0) return true;
    }
    return false;
  }

  _segmentBoxT(ax, ay, az, bx, by, bz, c) {
    const yaw = c.ry || 0;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const acx = ax - c.x;
    const acz = az - c.z;
    const bcx = bx - c.x;
    const bcz = bz - c.z;
    const lax = acx * cos - acz * sin;
    const laz = acx * sin + acz * cos;
    const lbx = bcx * cos - bcz * sin;
    const lbz = bcx * sin + bcz * cos;
    const lay = ay - c.y;
    const lby = by - c.y;

    const hw = c.w / 2;
    const hh = c.h / 2;
    const hd = c.d / 2;
    const dx = lbx - lax;
    const dy = lby - lay;
    const dz = lbz - laz;

    let tmin = 0;
    let tmax = 1;

    if (Math.abs(dx) < 1e-9) {
      if (lax < -hw || lax > hw) return -1;
    } else {
      let t1 = (-hw - lax) / dx;
      let t2 = (hw - lax) / dx;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }

    if (Math.abs(dy) < 1e-9) {
      if (lay < -hh || lay > hh) return -1;
    } else {
      let t1 = (-hh - lay) / dy;
      let t2 = (hh - lay) / dy;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }

    if (Math.abs(dz) < 1e-9) {
      if (laz < -hd || laz > hd) return -1;
    } else {
      let t1 = (-hd - laz) / dz;
      let t2 = (hd - laz) / dz;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }

    return tmin;
  }

  /* ------------------------------ resources ---------------------------- */

  _ensureShared() {
    if (this._shared) return;
    const glowTex = makeGlowTexture();
    const eliteTex = makeEliteTexture();
    const shared = {
      glowTex,
      eliteTex,
      ringGeo: new THREE.RingGeometry(0.72, 0.95, 40),
      chargeLaneGeo: new THREE.PlaneGeometry(1, 1)
        .translate(0, 0.5, 0)
        .rotateX(Math.PI / 2),
      projectileMat: new THREE.SpriteMaterial({
        map: glowTex || null,
        color: 0xffc46a,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: true,
      }),
      spawnPointsGeo: new THREE.BufferGeometry(),
      spawnPointsMat: new THREE.PointsMaterial({
        map: glowTex || null,
        color: 0xffc46a,
        size: 0.28,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      eliteMat: new THREE.SpriteMaterial({
        map: eliteTex || null,
        color: eliteTex ? 0xffffff : 0xd8b25e,
        transparent: true,
        depthWrite: false,
      }),
    };

    const count = 6;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const r = 0.5 + (i % 3) * 0.16;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = 0.22 + ((i * 37) % 10) * 0.065;
      positions[i * 3 + 2] = Math.sin(a) * r;
    }
    shared.spawnPointsGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));

    this._shared = shared;
  }

  _disposeShared() {
    const s = this._shared;
    if (!s) return;
    s.glowTex?.dispose?.();
    s.eliteTex?.dispose?.();
    s.ringGeo?.dispose?.();
    s.chargeLaneGeo?.dispose?.();
    s.projectileMat?.dispose?.();
    s.spawnPointsGeo?.dispose?.();
    s.spawnPointsMat?.dispose?.();
    s.eliteMat?.dispose?.();
    this._shared = null;
  }

  /* ------------------------------ utilities ---------------------------- */

  _normalizeSource(source) {
    if (!source) return "player";
    if (typeof source === "string") return source;
    if (typeof source === "object") {
      if (typeof source.kind === "string") return source.kind;
      if (typeof source.name === "string") return source.name;
    }
    return "enemy";
  }

  _fx(name, ...args) {
    const fn = this.effects?.[name];
    if (typeof fn !== "function") return;
    try {
      fn.apply(this.effects, args);
    } catch (err) {
      // Visual effects are advisory; never let them break the horde.
    }
  }

  _sound(name, ...args) {
    const fn = this.audio?.[name];
    if (typeof fn !== "function") return;
    try {
      fn.apply(this.audio, args);
    } catch (err) {
      // Same for audio.
    }
  }

  _emit(name, ...args) {
    const fn = this.callbacks?.[name];
    if (typeof fn !== "function") return;
    try {
      fn(...args);
    } catch (err) {
      console.warn(`[enemies] callback ${name} failed`, err);
    }
  }
}
