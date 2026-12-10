import * as THREE from "three";
import { createWeaponModel, WEAPON_MODEL_IDS } from "./weapon-models.js?v=20261210-cellar3";

/* ------------------------------------------------------------------ */
/*  tuning                                                             */
/* ------------------------------------------------------------------ */

const SWITCH_HALF = 0.14;        // lower 0.14 s + raise 0.14 s = ~0.28 s
const MELEE_DURATION = 0.38;
const MELEE_IMPACT = 0.16;
const GRENADE_COOLDOWN = 0.85;
const MAX_PELLETS = 16;
const MAX_SHOTS_PER_FRAME = 4;
const TAU = Math.PI * 2;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const damp = THREE.MathUtils.damp;
const smoothstep = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

const FLASH_SIZE = { rifle: 0.17, shotgun: 0.23, smg: 0.14, cannon: 0.3 };
const FLASH_LIFE = { rifle: 0.05, shotgun: 0.062, smg: 0.036, cannon: 0.08 };
const FLASH_COLOR = { rifle: 0xffc06a, shotgun: 0xffab4e, smg: 0xffc878, cannon: 0xffa244 };

const DEFAULT_HIP_POS = new THREE.Vector3(0.19, -0.2, -0.5);
const DEFAULT_AIM_POS = new THREE.Vector3(0, -0.055, -0.43);
const DEFAULT_HIP_ROT = new THREE.Euler(0, 0.06, 0.02, "XYZ");
const DEFAULT_AIM_ROT = new THREE.Euler(0, 0, 0, "XYZ");

/**
 * Weapon definitions. Damage values are per pellet before run modifiers.
 * Spread values are half-angle cone radii in radians.
 */
export const WEAPONS = [
  {
    id: "rifle",
    slot: 1,
    name: { zh: "岁火铳", en: "Ember Rifle" },
    icon: "铳",
    damage: 26,
    pellets: 1,
    rpm: 420,
    auto: false,
    mag: 10,
    reserve: 100,
    reload: 1.75,
    spreadHip: 0.024,
    spreadAim: 0.003,
    moveSpread: 0.018,
    headshot: 2.0,
    recoil: 1.0,
    range: 120,
    shell: "rifle",
    aimSpeed: 11.5,
  },
  {
    id: "shotgun",
    slot: 2,
    name: { zh: "烬散铳", en: "Cinder Scatter" },
    icon: "散",
    damage: 11,
    pellets: 9,
    rpm: 90,
    auto: false,
    mag: 5,
    reserve: 30,
    reload: 2.2,
    spreadHip: 0.078,
    spreadAim: 0.052,
    moveSpread: 0.022,
    headshot: 1.6,
    recoil: 1.9,
    range: 70,
    shell: "shotgun",
    aimSpeed: 9.0,
  },
  {
    id: "smg",
    slot: 3,
    name: { zh: "竹风铳", en: "Bamboo Gale" },
    icon: "风",
    damage: 9,
    pellets: 1,
    rpm: 780,
    auto: true,
    mag: 28,
    reserve: 168,
    reload: 1.55,
    spreadHip: 0.03,
    spreadAim: 0.008,
    moveSpread: 0.02,
    headshot: 1.7,
    recoil: 0.5,
    range: 90,
    shell: "smg",
    aimSpeed: 12.5,
  },
  {
    id: "cannon",
    slot: 4,
    name: { zh: "雷鼓炮", en: "Thunder Drum" },
    icon: "雷",
    damage: 78,
    pellets: 1,
    rpm: 100,
    auto: false,
    mag: 6,
    reserve: 36,
    reload: 2.4,
    spreadHip: 0.04,
    spreadAim: 0.004,
    moveSpread: 0.028,
    headshot: 2.4,
    recoil: 2.8,
    range: 140,
    shell: "cannon",
    aimSpeed: 8.0,
  },
];

const PART_NAMES = {
  rifle: ["bolt", "lever", "chargingHandle", "chargeHandle", "handle", "slide"],
  shotgun: ["pump", "forend", "forearm", "slide", "bolt"],
  smg: ["drum", "bolt", "slide", "chargingHandle", "chargeHandle", "handle"],
  cannon: ["drum", "cylinder", "chamber", "latch", "break", "lever"],
};

const PART_LOOKUP = /bolt|lever|pump|forend|forearm|slide|drum|cylinder|chamber|charging|handle/i;

const AMMO_ALIASES = {
  shell: "shotgun",
  shells: "shotgun",
  heavy: "cannon",
  light: "smg",
};

/**
 * WeaponSystem owns ammo, cadence, the camera-attached view model and all
 * weapon presentation. It never touches camera fov or camera transforms.
 */
export class WeaponSystem {
  /**
   * @param {object} opts
   * @param {THREE.Camera} opts.camera camera the view model is parented to
   * @param {THREE.Scene}  [opts.scene]
   * @param {object}       [opts.M] shared material palette from assets.js
   * @param {object}       [opts.effects] CombatEffects
   * @param {object}       [opts.audio] CombatAudio
   * @param {(e:object)=>void} [opts.onShot]
   * @param {(e:object)=>void} [opts.onMelee]
   * @param {(e:object)=>void} [opts.onGrenade]
   * @param {(aiming:boolean)=>void} [opts.onAimChange] optional convenience callback
   */
  constructor({
    camera,
    scene = null,
    M = null,
    effects = null,
    audio = null,
    onShot = null,
    onMelee = null,
    onGrenade = null,
    onAimChange = null,
  } = {}) {
    if (!camera) throw new Error("WeaponSystem requires a camera");

    this.camera = camera;
    this.scene = scene;
    this.M = M;
    this.effects = effects;
    this.audio = audio;
    this.onShot = typeof onShot === "function" ? onShot : null;
    this.onMelee = typeof onMelee === "function" ? onMelee : null;
    this.onGrenade = typeof onGrenade === "function" ? onGrenade : null;
    this.onAimChange = typeof onAimChange === "function" ? onAimChange : null;

    this._disposed = false;
    this._time = 0;

    this._mods = {
      damage: 1,
      fireRate: 1,
      reload: 1,
      spread: 1,
      magazine: 1,
      reserve: 1,
      recoil: 1,
      aimSpeed: 1,
    };
    this._magBonus = 0;

    this.grenadeMax = 2;
    this._grenades = 2;
    this._grenadeCooldown = 0;
    this.autoReload = false; // explicit R press is the default; opt in if desired

    this._index = 0;
    this._viewIndex = 0;
    this._switching = false;
    this._switchPhase = "none";
    this._switchBlend = 0;

    this._triggerHeld = false;
    this._semiLatch = false;
    this._fireAccum = 0;
    this._fireInterval = 60 / WEAPONS[0].rpm;
    this._dryTimer = 0;

    this._aimTarget = 0;
    this._aimBlend = 0;
    this._spread = WEAPONS[0].spreadHip;

    this._loc = {
      speed: 0,
      moving: false,
      sprinting: false,
      crouching: false,
      grounded: true,
      lookDX: 0,
      lookDY: 0,
    };

    this._bobPhase = 0;
    this._bobAmount = 0;
    this._swayX = 0;
    this._swayY = 0;
    this._sprintBlend = 0;
    this._crouchBlend = 0;

    this._recoilPitch = 0;
    this._recoilPitchVel = 0;
    this._recoilZ = 0;
    this._recoilZVel = 0;
    this._recoilYaw = 0;
    this._recoilYawVel = 0;
    this._cameraKick = 0;

    this._viewScale = 1;
    this._meleeActive = false;
    this._meleeT = 0;
    this._meleeImpacted = false;
    this._grenadeAnimT = -1;
    this._hitKickTimer = 0;

    // All vectors below are reused in the fire/update hot paths.
    this._posePos = new THREE.Vector3();
    this._poseQuat = new THREE.Quaternion();
    this._hipQuat = new THREE.Quaternion();
    this._aimQuat = new THREE.Quaternion();
    this._poseEuler = new THREE.Euler(0, 0, 0, "XYZ");

    this._origin = new THREE.Vector3();
    this._muzzleWorld = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._forward = new THREE.Vector3();
    this._shellPos = new THREE.Vector3();
    this._shellVel = new THREE.Vector3();
    this._meleeOrigin = new THREE.Vector3();
    this._meleeDir = new THREE.Vector3();
    this._grenadeFrom = new THREE.Vector3();
    this._grenadeDir = new THREE.Vector3();

    this._states = WEAPONS.map((def, index) => this._makeState(def, index));
    this._shotDefs = WEAPONS.map((def) => ({ ...def }));
    this._refreshShotDefs();
    this._refreshFireInterval();
    this._fireAccum = this._fireInterval;

    this._dirPool = [];
    for (let i = 0; i < MAX_PELLETS; i++) this._dirPool.push(new THREE.Vector3());
    this._directions = this._dirPool.slice();
    this._directions.length = 1;

    this._shotEvent = {
      weapon: null,
      origin: this._origin,
      directions: this._directions,
      muzzleWorld: this._muzzleWorld,
    };
    this._meleeEvent = { origin: this._meleeOrigin, dir: this._meleeDir };
    this._grenadeEvent = { from: this._grenadeFrom, dir: this._grenadeDir };

    this._view = {
      id: "rifle",
      name: WEAPONS[0].name,
      icon: WEAPONS[0].icon,
      slot: 1,
      ammo: 0,
      reserve: 0,
      mag: 0,
      reloading: false,
      reloadProgress: 0,
      aiming: false,
      spread: 0,
      grenade: 2,
      grenadeMax: 2,
    };

    this._rig = new THREE.Group();
    this._rig.name = "weapon-view-rig";
    // The combat director shows this only while a run is live.
    this._rig.visible = false;
    this.camera.add(this._rig);

    // Camera children only render when the camera is part of the graph.
    if (this.scene && !this.camera.parent) this.scene.add(this.camera);

    this._flashTexture = this._makeFlashTexture();
    this._models = WEAPONS.map((def) => this._createModel(def));

    this._showModel(0);
    this._updateSpread();
    this._syncPose();
    this._updateView();
  }

  /* ------------------------------------------------------------------ */
  /*  public state                                                       */
  /* ------------------------------------------------------------------ */

  /** @returns {object} runtime state for the selected weapon (also has def fields). */
  get current() {
    return this._states[this._index];
  }

  /** @returns {object} the static weapon definition. */
  get def() {
    return WEAPONS[this._index];
  }

  /** @returns {number} current selected weapon index (0-based). */
  get index() {
    return this._index;
  }

  /**
   * Camera kick accumulated since the last call, in radians of upward pitch.
   * CombatMode should add this to player.pitch and let its own recovery ease it.
   * @returns {number}
   */
  consumeRecoilKick() {
    const kick = this._cameraKick;
    this._cameraKick = 0;
    return kick;
  }

  /** @returns {number} 0 = hip, 1 = fully aimed. */
  get aimBlend() {
    return this._aimBlend;
  }

  /** @returns {boolean} whether the aim target is engaged. */
  get aiming() {
    return this._aimTarget > 0.5;
  }

  /** @returns {number} effective recoil scale for the selected weapon. */
  get recoil() {
    return this.def.recoil * this._mods.recoil;
  }

  /** @returns {number} run damage multiplier (CombatMode applies it on hit). */
  get damageMultiplier() {
    return this._mods.damage;
  }

  /** @returns {number} current cone half-angle in radians, for the HUD crosshair. */
  get spread() {
    return this._spread;
  }

  /**
   * HUD snapshot. The object is reused every call.
   * @returns {{id:string,name:object,icon:string,slot:number,ammo:number,
   *            reserve:number,mag:number,reloading:boolean,reloadProgress:number,
   *            aiming:boolean,spread:number,grenade:number,grenadeMax:number}}
   */
  get view() {
    this._updateView();
    return this._view;
  }

  /** Show/hide the first-person weapon rig (walk mode keeps it hidden). */
  setVisible(on) {
    this._rig.visible = !!on;
    if (!on) {
      if (this._aimTarget > 0.5) this.onAimChange?.(false);
      this.stopFire();
      this._aimTarget = 0;
      this._aimBlend = 0;
    }
    return this;
  }

  get visible() { return this._rig.visible; }

  /**
   * Scale every view model for narrow screens. The factory's 0.60 size is
   * preserved, so 0.78 gives a compact portrait silhouette without changing
   * hip/aim sight alignment.
   */
  setViewScale(scale) {
    const s = Math.max(0.45, Math.min(1.25, Number(scale) || 1));
    if (Math.abs(s - this._viewScale) < 0.01) return this;
    this._viewScale = s;
    for (const m of this._models) {
      if (!m?.group || !m.baseScale) continue;
      m.group.scale.copy(m.baseScale).multiplyScalar(s);
    }
    return this;
  }

  /* ------------------------------------------------------------------ */
  /*  input                                                              */
  /* ------------------------------------------------------------------ */

  /**
   * Select a weapon by zero-based index. Switching takes ~0.28 s and cancels
   * any reload. Fire is suppressed until the weapon is raised.
   * @param {number} index
   * @param {{instant?:boolean}} [opts]
   * @returns {boolean}
   */
  select(index, { instant = false } = {}) {
    if (this._disposed) return false;
    if (!Number.isInteger(index) || index < 0 || index >= WEAPONS.length) return false;
    if (index === this._index) return false;

    const prev = this._states[this._index];
    if (prev.reloading) this._cancelReload(prev);

    this._index = index;
    this._refreshFireInterval();
    this._fireAccum = Math.min(this._fireAccum, this._fireInterval);
    this._triggerHeld = false;
    this._semiLatch = false;
    this._bloomResetExcept(index);

    if (instant || this._disposed) {
      this._switching = false;
      this._switchPhase = "none";
      this._switchBlend = 0;
      this._showModel(index);
      this._fireAccum = this._fireInterval;
      this._updateSpread();
      this._syncPose();
      return true;
    }

    if (!this._switching) {
      this._switching = true;
      this._switchPhase = "lower";
      this._switchBlend = 0;
    } else if (this._switchPhase === "raise") {
      // Re-lower from the current blend; the pending index is read at the bottom.
      this._switchPhase = "lower";
    }
    return true;
  }

  /** Begin firing (semi-auto fires once per press). */
  startFire() {
    if (this._disposed || !this._rig.visible) return;
    if (this._triggerHeld) return;
    this._triggerHeld = true;

    if (this._switching) return;
    if (this._meleeActive) return;

    if (!this.def.auto) {
      if (this._semiLatch) return;
      this._semiLatch = true;
    }
    if (this._fireAccum >= this._fireInterval - 1e-5) this._tryFire();
  }

  /** Release the trigger. Semi-auto needs a new press for the next shot. */
  stopFire() {
    this._triggerHeld = false;
    this._semiLatch = false;
  }

  /**
   * Start a reload. Cancelled by switching weapons. Partial magazines draw
   * only what the reserve can supply.
   * @returns {boolean}
   */
  reload() {
    if (this._disposed || this._switching || this._meleeActive) return false;
    const st = this._states[this._index];
    if (st.reloading || st.ammo >= st.mag || st.reserve <= 0) return false;

    st.reloading = true;
    st.reloadDuration = Math.max(0.15, this.def.reload / Math.max(0.01, this._mods.reload));
    st.reloadTimer = st.reloadDuration;
    st.reloadProgress = 0;
    this._fireAccum = 0;
    this._semiLatch = true;
    this.audio?.reloadStart?.(this.def.id);
    return true;
  }

  /**
   * Toggle the aim-down-sights target. The blend itself eases toward it.
   * @param {boolean} on
   */
  aim(on) {
    const next = on ? 1 : 0;
    if (next === this._aimTarget) return;
    this._aimTarget = next;
    this.onAimChange?.(next === 1);
  }

  /**
   * Start a rifle-bash. `onMelee` fires at the impact point of the animation.
   * @returns {boolean}
   */
  melee() {
    if (this._disposed || this._switching || this._meleeActive) return false;
    if (this._states[this._index]?.reloading) return false;
    this._meleeActive = true;
    this._meleeT = 0;
    this._meleeImpacted = false;
    return true;
  }

  /**
   * Throw one grenade from the camera. The callback is immediate so the
   * projectile leaves the hand on the same frame as the input.
   * @returns {boolean}
   */
  grenade() {
    if (this._disposed || this._switching) return false;
    if (this._grenades <= 0 || this._grenadeCooldown > 0) return false;

    this._grenades--;
    this._grenadeCooldown = GRENADE_COOLDOWN;
    this._grenadeAnimT = 0;

    this._updateCameraBasis();
    this._origin.copy(this.camera.getWorldPosition(this._origin));
    this._grenadeFrom.copy(this._origin)
      .addScaledVector(this._forward, 0.32)
      .addScaledVector(this._right, 0.12)
      .addScaledVector(this._up, -0.11);
    this._grenadeDir.copy(this._forward)
      .addScaledVector(this._up, 0.055)
      .normalize();

    // CombatMode owns the grenade throw sound and projectile spawn.
    this.onGrenade?.(this._grenadeEvent);
    return true;
  }

  /* ------------------------------------------------------------------ */
  /*  modifiers / ammo                                                   */
  /* ------------------------------------------------------------------ */

  /**
   * Set run multipliers. Values omitted from the object are left unchanged.
   * `reload`, `fireRate` and `aimSpeed` above 1 are improvements.
   * `damage` is stored and exposed as `damageMultiplier`; CombatMode owns the
   * final hit damage multiplication (the shot payload stays at base damage).
   * @param {object} mods
   */
  setModifiers(mods = {}) {
    if (!mods || typeof mods !== "object") return this;
    const keys = ["damage", "fireRate", "reload", "spread", "magazine", "reserve", "recoil", "aimSpeed"];
    for (const key of keys) {
      const value = Number(mods[key]);
      if (Number.isFinite(value)) this._mods[key] = Math.max(0.0001, value);
    }
    this._refreshCapacities();
    this._refreshFireInterval();
    this._fireAccum = Math.min(this._fireAccum, this._fireInterval);
    this._updateSpread();
    return this;
  }

  /**
   * Add capacity to every magazine (and the matching rounds immediately).
   * This is separate from the `magazine` multiplier.
   * @param {number} n
   */
  addMagazineBonus(n) {
    if (this._disposed) return;
    const add = Math.floor(Number(n));
    if (!Number.isFinite(add) || add <= 0) return;
    this._magBonus += add;
    this._refreshCapacities();
    this._updateSpread();
  }

  /**
   * Refill magazines, reserves and/or grenades.
   * @param {{mag?:boolean,reserve?:boolean,grenade?:boolean}} [opts]
   */
  refill({ mag = true, reserve = true, grenade = true } = {}) {
    if (this._disposed) return this;
    for (const st of this._states) {
      if (st.reloading && (mag || reserve)) this._cancelReload(st);
      if (mag) st.ammo = st.mag;
      if (reserve) st.reserve = this._reserveCapacity(st.def);
    }
    if (grenade) this._grenades = this.grenadeMax;
    if (mag) this._fireAccum = this._fireInterval;
    this._updateView();
    return this;
  }

  /**
   * Add reserve rounds. `kind` accepts a weapon id ("rifle"), a slot number
   * as a string ("2"), a shell alias ("shell"/"heavy"), "all", or
   * "ammo"/"current" for the selected weapon. Numeric kinds are zero-based
   * indices, matching `select`.
   * @param {string|number} kind
   * @param {number} amount
   * @returns {number} rounds actually added
   */
  addReserve(kind, amount) {
    if (this._disposed) return 0;
    const n = Math.floor(Number(amount));
    if (!Number.isFinite(n) || n <= 0) return 0;

    if (kind === "all") {
      let total = 0;
      for (const st of this._states) total += this._addReserveTo(st, n);
      return total;
    }

    let st = null;
    if (typeof kind === "string") {
      const k = kind.toLowerCase();
      st = this._states.find((s) => s.id === k || s.def.shell === k);
      if (!st && AMMO_ALIASES[k]) st = this._states.find((s) => s.id === AMMO_ALIASES[k]);
      if (!st) {
        const slot = Number(kind);
        if (Number.isInteger(slot) && slot >= 1 && slot <= WEAPONS.length) st = this._states[slot - 1];
      }
    } else if (Number.isInteger(kind)) {
      st = this._states[kind] || null;
    }
    if (!st) st = this._states[this._index];
    return this._addReserveTo(st, n);
  }

  _addReserveTo(st, n) {
    const cap = this._reserveCapacity(st.def);
    const added = Math.min(n, Math.max(0, cap - st.reserve));
    st.reserve += added;
    return added;
  }

  /** Add grenades up to the current cap. @param {number} n */
  addGrenade(n = 1) {
    const add = Math.floor(Number(n));
    if (!Number.isFinite(add) || add <= 0) return this._grenades;
    this._grenades = Math.min(this.grenadeMax, this._grenades + add);
    return this._grenades;
  }

  /** Raise the grenade cap (used by grenade-cap upgrades) and grant the new slots. */
  addGrenadeCapacity(n = 1) {
    const add = Math.floor(Number(n));
    if (!Number.isFinite(add) || add <= 0) return this.grenadeMax;
    this.grenadeMax += add;
    this._grenades = Math.min(this.grenadeMax, this._grenades + add);
    return this.grenadeMax;
  }

  /* ------------------------------------------------------------------ */
  /*  per-frame                                                          */
  /* ------------------------------------------------------------------ */

  /**
   * @param {number} dt
   * @param {number} time
   * @param {{speed?:number,moving?:boolean,sprinting?:boolean,crouching?:boolean,
   *          grounded?:boolean,lookDX?:number,lookDY?:number}} [locomotion]
   */
  update(dt, time, locomotion = null) {
    if (this._disposed) return;
    const step = Number.isFinite(dt) ? clamp(dt, 0, 0.1) : 0;
    this._time += step;
    const t = Number.isFinite(time) ? time : this._time;

    const loc = locomotion || null;
    this._loc.speed = Math.max(0, Number(loc?.speed) || 0);
    this._loc.moving = loc?.moving === true || this._loc.speed > 0.15;
    this._loc.sprinting = loc?.sprinting === true;
    this._loc.crouching = loc?.crouching === true;
    this._loc.grounded = loc?.grounded !== false;
    this._loc.lookDX = clamp(Number(loc?.lookDX) || 0, -240, 240);
    this._loc.lookDY = clamp(Number(loc?.lookDY) || 0, -240, 240);

    this._dryTimer = Math.max(0, this._dryTimer - step);
    this._grenadeCooldown = Math.max(0, this._grenadeCooldown - step);
    this._hitKickTimer = Math.max(0, this._hitKickTimer - step);
    if (this._grenadeAnimT >= 0) {
      this._grenadeAnimT += step;
      if (this._grenadeAnimT > 0.5) this._grenadeAnimT = -1;
    }

    this._updateAim(step);
    this._updateSwitch(step);
    this._updateReload(step);
    this._updateMelee(step);
    this._updateBloom(step);
    this._updateFlash(step);
    this._updateFire(step);
    this._updateRecoil(step);
    this._updateSpread();
    this._updateVisual(step, t);
    this._updateView();
  }

  /** Restore rifle, default modifiers, full ammo, two grenades and clean visuals. */
  reset() {
    if (this._disposed) return this;
    const wasAiming = this._aimTarget > 0.5;
    for (const key of Object.keys(this._mods)) this._mods[key] = 1;
    this._magBonus = 0;
    this.grenadeMax = 2;
    this._refreshCapacities();

    for (const st of this._states) {
      this._cancelReload(st);
      st.ammo = st.mag;
      st.reserve = this._reserveCapacity(st.def);
      st.bloom = 0;
    }

    this._index = 0;
    this._viewIndex = 0;
    this._switching = false;
    this._switchPhase = "none";
    this._switchBlend = 0;
    this._triggerHeld = false;
    this._semiLatch = false;
    this._fireAccum = this._fireInterval;
    this._dryTimer = 0;
    this._aimTarget = 0;
    this._aimBlend = 0;
    if (wasAiming) this.onAimChange?.(false);
    this._grenades = Math.min(2, this.grenadeMax);
    this._grenadeCooldown = 0;
    this._grenadeAnimT = -1;
    this._meleeActive = false;
    this._meleeT = 0;
    this._meleeImpacted = false;
    this._hitKickTimer = 0;
    this._cameraKick = 0;

    this._recoilPitch = 0;
    this._recoilPitchVel = 0;
    this._recoilZ = 0;
    this._recoilZVel = 0;
    this._recoilYaw = 0;
    this._recoilYawVel = 0;
    this._bobPhase = 0;
    this._bobAmount = 0;
    this._swayX = 0;
    this._swayY = 0;
    this._sprintBlend = 0;
    this._crouchBlend = 0;
    this._loc.speed = 0;
    this._loc.moving = false;
    this._loc.sprinting = false;
    this._loc.crouching = false;
    this._loc.grounded = true;
    this._loc.lookDX = 0;
    this._loc.lookDY = 0;

    for (const m of this._models) {
      if (m?.flash) {
        m.flash.timer = 0;
        m.flash.sprite.visible = false;
      }
    }

    this._refreshFireInterval();
    this._fireAccum = this._fireInterval;
    this._showModel(0);
    this._updateSpread();
    this._syncPose();
    this._updateView();
    return this;
  }

  /** Remove the view model and all resources this system created. */
  dispose() {
    if (this._disposed) return;
    if (this._aimTarget > 0.5) this.onAimChange?.(false);
    this._disposed = true;
    this._triggerHeld = false;

    this.camera.remove(this._rig);
    for (const m of this._models) {
      if (!m) continue;
      if (m.group) this._rig.remove(m.group);
      try {
        m.model?.dispose?.();
      } catch {
        /* a partial view model must not keep the rest alive */
      }
      if (m.flash) {
        m.flash.sprite.parent?.remove(m.flash.sprite);
        m.flash.mat.dispose();
      }
    }
    this._flashTexture?.dispose();
    this._models = [];
    this._states = [];
    this._dirPool = [];
    this._directions = [];
    this.onShot = null;
    this.onMelee = null;
    this.onGrenade = null;
    this.onAimChange = null;
  }

  /* ------------------------------------------------------------------ */
  /*  fire path                                                          */
  /* ------------------------------------------------------------------ */

  _updateFire(dt) {
    this._fireAccum = Math.min(this._fireInterval, this._fireAccum + dt);
    if (!this._triggerHeld) return;

    const st = this._states[this._index];
    if (
      this.autoReload &&
      st.ammo <= 0 &&
      st.reserve > 0 &&
      !st.reloading &&
      !this._switching &&
      !this._meleeActive
    ) {
      this.reload();
    }
    if (!this.def.auto) return;
    if (this._switching || this._meleeActive || st.reloading) return;

    let shots = 0;
    while (
      this._triggerHeld &&
      this._fireAccum >= this._fireInterval - 1e-5 &&
      shots < MAX_SHOTS_PER_FRAME
    ) {
      if (!this._tryFire()) break;
      shots++;
    }
  }

  _tryFire() {
    if (this._disposed || this._switching || this._meleeActive) return false;
    const index = this._index;
    const def = WEAPONS[index];
    const st = this._states[index];
    if (st.reloading) return false;
    if (this._fireAccum < this._fireInterval - 1e-5) return false;

    if (st.ammo <= 0) {
      if (this.autoReload && st.reserve > 0) {
        this.reload();
        return false;
      }
      if (this._dryTimer <= 0) {
        this._dryTimer = 0.3;
        this.audio?.dryFire?.();
      }
      return false;
    }

    st.ammo--;
    this._fireAccum = Math.max(0, this._fireAccum - this._fireInterval);

    this._updateCameraBasis();
    this.camera.getWorldPosition(this._origin);

    const w = this._models[this._viewIndex];
    if (w?.group) {
      w.group.updateWorldMatrix(true, false);
      this._muzzleWorld.copy(w.muzzle).applyMatrix4(w.group.matrixWorld);
    } else {
      this._muzzleWorld.copy(this._origin).addScaledVector(this._forward, 0.5);
    }

    this._updateSpread();
    const cone = this._spread;
    const count = Math.max(1, Math.min(MAX_PELLETS, def.pellets | 0));
    // Reattach vectors from the fixed pool after shrinking last shot. Enlarging
    // a truncated array would otherwise leave holes that must be re-filled.
    this._directions.length = count;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * TAU;
      const radius = cone * Math.sqrt(Math.random());
      const dir = this._dirPool[i];
      this._directions[i] = dir;
      dir.copy(this._forward)
        .addScaledVector(this._right, Math.cos(angle) * radius)
        .addScaledVector(this._up, Math.sin(angle) * radius)
        .normalize();
    }

    const shotDef = this._shotDefs[index];
    this._shotEvent.weapon = shotDef;
    this._shotEvent.origin = this._origin;
    this._shotEvent.directions = this._directions;
    this._shotEvent.muzzleWorld = this._muzzleWorld;
    this.onShot?.(this._shotEvent);

    this._triggerFlash(index, def);
    this.audio?.shot?.(def.id);
    this._ejectShell(def);

    const kick = def.recoil * this._mods.recoil;
    this._recoilPitchVel += 0.62 * kick;
    this._recoilZVel += 0.34 * kick;
    this._recoilYawVel += (Math.random() * 2 - 1) * 0.24 * kick;
    this._cameraKick = Math.min(0.14, this._cameraKick + 0.0085 * kick);

    if (def.id === "smg") {
      st.bloom = Math.min(0.03, st.bloom + 0.0016);
    }

    return true;
  }

  /**
   * Small view kick when a shot connects. Purely visual; the HUD hitmarker
   * remains CombatMode/UI work.
   * @param {{crit?:boolean,kill?:boolean}} [opts]
   */
  hitConfirm({ crit = false, kill = false } = {}) {
    if (this._disposed || this._hitKickTimer > 0) return;
    this._hitKickTimer = 0.045;
    const scale = kill ? 1.5 : crit ? 1.15 : 1;
    this._recoilPitchVel += 0.14 * scale;
    this._recoilZVel += 0.045 * scale;
    this._recoilYawVel += (Math.random() * 2 - 1) * 0.05 * scale;
  }

  _ejectShell(def) {
    if (!this.effects?.shell) return;
    const heavy = def.id === "cannon";
    this._shellPos.copy(this._muzzleWorld)
      .addScaledVector(this._right, heavy ? 0.16 : 0.1)
      .addScaledVector(this._up, 0.035)
      .addScaledVector(this._forward, -0.19);

    this._shellVel.copy(this._right)
      .multiplyScalar((heavy ? 1.2 : 1.5) + Math.random() * 0.8)
      .addScaledVector(this._up, (heavy ? 1.4 : 1.1) + Math.random() * 0.7)
      .addScaledVector(this._forward, -0.5 - Math.random() * 0.5);

    this.effects.shell(this._shellPos, this._shellVel);
    this.audio?.shell?.();
  }

  /* ------------------------------------------------------------------ */
  /*  state updates                                                      */
  /* ------------------------------------------------------------------ */

  _updateAim(dt) {
    const base = this.def.aimSpeed || 10;
    const speed = base * this._mods.aimSpeed;
    this._aimBlend = damp(this._aimBlend, this._aimTarget, speed, dt);
    if (this._aimBlend < 0.001) this._aimBlend = 0;
    if (this._aimBlend > 0.999) this._aimBlend = 1;
  }

  _updateSwitch(dt) {
    if (!this._switching) return;
    if (this._switchPhase === "lower") {
      this._switchBlend = Math.min(1, this._switchBlend + dt / SWITCH_HALF);
      if (this._switchBlend >= 1) {
        this._switchPhase = "raise";
        this._showModel(this._index);
        this._fireAccum = this._fireInterval;
      }
    } else if (this._switchPhase === "raise") {
      this._switchBlend = Math.max(0, this._switchBlend - dt / SWITCH_HALF);
      if (this._switchBlend <= 0) {
        this._switchPhase = "none";
        this._switching = false;
        this._fireAccum = this._fireInterval;
        this._syncPose();
        // A press that happened during the lower half is honoured on raise.
        if (this._triggerHeld && !this.def.auto && !this._semiLatch) {
          this._semiLatch = true;
          this._tryFire();
        }
      }
    }
  }

  _updateReload(dt) {
    const st = this._states[this._index];
    if (!st?.reloading) return;
    st.reloadTimer -= dt;
    const duration = Math.max(0.0001, st.reloadDuration);
    st.reloadProgress = clamp(1 - st.reloadTimer / duration, 0, 1);
    if (st.reloadTimer <= 0) this._finishReload(st);
  }

  _finishReload(st) {
    const need = Math.max(0, st.mag - st.ammo);
    const take = Math.min(need, Math.max(0, st.reserve));
    st.ammo += take;
    st.reserve -= take;
    st.reloading = false;
    st.reloadTimer = 0;
    st.reloadDuration = 0;
    st.reloadProgress = 0;
    this._fireAccum = this._fireInterval;
    this._semiLatch = false;
    this.audio?.reloadEnd?.();
    this._updateView();
  }

  _cancelReload(st) {
    st.reloading = false;
    st.reloadTimer = 0;
    st.reloadDuration = 0;
    st.reloadProgress = 0;
  }

  _updateMelee(dt) {
    if (!this._meleeActive) return;
    this._meleeT += dt;
    if (!this._meleeImpacted && this._meleeT >= MELEE_IMPACT) {
      this._meleeImpacted = true;
      this._updateCameraBasis();
      this.camera.getWorldPosition(this._meleeOrigin);
      this._meleeDir.copy(this._forward);
      // CombatMode owns the melee sound as part of the hit resolution.
      this.onMelee?.(this._meleeEvent);
    }
    if (this._meleeT >= MELEE_DURATION) {
      this._meleeActive = false;
      this._meleeT = 0;
    }
  }

  _updateBloom(dt) {
    const activeId = this.def.id;
    for (const st of this._states) {
      if (
        st.id === "smg" &&
        st === this._states[this._index] &&
        activeId === "smg" &&
        this._triggerHeld &&
        !st.reloading &&
        !this._switching &&
        st.ammo > 0
      ) {
        st.bloom = Math.min(0.03, st.bloom + dt * 0.012);
      } else {
        st.bloom = Math.max(0, st.bloom - dt * 0.055);
      }
    }
  }

  _bloomResetExcept(index) {
    for (let i = 0; i < this._states.length; i++) {
      if (i !== index) this._states[i].bloom = 0;
    }
  }

  _updateRecoil(dt) {
    if (dt <= 0) return;
    // Semi-implicit spring. Substep long frames so a tab-out cannot explode it.
    const steps = dt > 0.025 ? 2 : 1;
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const pitchAcc = -120 * this._recoilPitch - 17 * this._recoilPitchVel;
      this._recoilPitchVel += pitchAcc * h;
      this._recoilPitch += this._recoilPitchVel * h;

      const zAcc = -120 * this._recoilZ - 17 * this._recoilZVel;
      this._recoilZVel += zAcc * h;
      this._recoilZ += this._recoilZVel * h;

      const yawAcc = -100 * this._recoilYaw - 15 * this._recoilYawVel;
      this._recoilYawVel += yawAcc * h;
      this._recoilYaw += this._recoilYawVel * h;
    }
  }

  _updateSpread() {
    const def = WEAPONS[this._index];
    const st = this._states[this._index];
    if (!def || !st) return;

    const aim = smoothstep(this._aimBlend);
    const crouch = this._loc.crouching ? 0.85 : 1;
    const base = (def.spreadHip + (def.spreadAim - def.spreadHip) * aim) * crouch;

    let moveAmt = clamp(this._loc.speed / 5.2, 0, 1.25);
    if (this._loc.moving && moveAmt < 0.2) moveAmt = 0.2;
    if (this._loc.crouching) moveAmt *= 0.55;
    if (this._loc.sprinting) moveAmt *= 1.25;
    if (!this._loc.grounded) moveAmt *= 1.35;
    const move = def.moveSpread * moveAmt * (1 - 0.3 * aim);

    const bloom = def.id === "smg" ? st.bloom * (1 - 0.35 * aim) : 0;
    this._spread = Math.max(0.0004, (base + move + bloom) * this._mods.spread);
  }

  /* ------------------------------------------------------------------ */
  /*  view model                                                         */
  /* ------------------------------------------------------------------ */

  _updateVisual(dt, time) {
    const w = this._models[this._viewIndex];
    if (!w?.group) return;

    const aim = smoothstep(this._aimBlend);
    this._posePos.copy(w.hipPos).lerp(w.aimPos, aim);
    this._hipQuat.setFromEuler(w.hipRot);
    this._aimQuat.setFromEuler(w.aimRot);
    this._poseQuat.slerpQuaternions(this._hipQuat, this._aimQuat, aim);
    this._poseEuler.setFromQuaternion(this._poseQuat, "XYZ");

    const loc = this._loc;
    const aimDamp = 1 - 0.72 * aim;
    const speedNorm = clamp(loc.speed / 5.2, 0, 1.3);
    this._bobAmount = damp(this._bobAmount, loc.moving ? speedNorm : 0, 8, dt);
    this._bobPhase += dt * (4.1 + Math.min(loc.speed, 6) * 1.7);

    const crouchScale = loc.crouching ? 0.58 : 1;
    const bob = this._bobAmount * aimDamp * crouchScale;
    const bobX = Math.sin(this._bobPhase) * 0.011 * bob;
    const bobY = -Math.abs(Math.cos(this._bobPhase)) * 0.008 * bob;
    const breathe = Math.sin(time * 1.55) * 0.0015 * (1 - 0.75 * aim) * (loc.moving ? 0.65 : 1);

    // CombatMode passes angular look velocity (rad/s), not mouse pixels.
    const swayScale = (1 - 0.55 * aim) * (loc.crouching ? 0.7 : 1);
    const targetSwayX = clamp(loc.lookDX * 0.012, -0.032, 0.032) * swayScale;
    const targetSwayY = clamp(loc.lookDY * 0.011, -0.026, 0.026) * swayScale;
    this._swayX = damp(this._swayX, targetSwayX, 12, dt);
    this._swayY = damp(this._swayY, targetSwayY, 12, dt);

    this._sprintBlend = damp(this._sprintBlend, loc.sprinting && !loc.crouching ? 1 : 0, 8, dt);
    this._crouchBlend = damp(this._crouchBlend, loc.crouching ? 1 : 0, 10, dt);
    const sprint = this._sprintBlend * (1 - 0.8 * aim);
    const crouch = this._crouchBlend;

    const st = this._states[this._viewIndex] || this._states[this._index];
    let reloadDip = 0;
    if (st?.reloading) {
      reloadDip = Math.sin(Math.PI * clamp(st.reloadProgress, 0, 1)) * (1 - 0.35 * aim);
    }

    const drop = smoothstep(this._switchBlend);

    let meleeX = 0;
    let meleeY = 0;
    let meleeZ = 0;
    let meleePitch = 0;
    let meleeYaw = 0;
    let meleeRoll = 0;
    if (this._meleeActive) {
      const p = clamp(this._meleeT / MELEE_DURATION, 0, 1);
      const swing = Math.sin(Math.PI * Math.pow(p, 0.82));
      meleeX = -0.14 * swing;
      meleeY = 0.045 * swing;
      meleeZ = -0.16 * swing;
      meleePitch = -0.18 * swing;
      meleeYaw = 0.42 * swing;
      meleeRoll = -0.3 * swing;
    }

    let grenadeY = 0;
    let grenadePitch = 0;
    let grenadeRoll = 0;
    if (this._grenadeAnimT >= 0) {
      const p = clamp(this._grenadeAnimT / 0.5, 0, 1);
      const swing = Math.sin(Math.PI * Math.pow(p, 0.7));
      grenadeY = 0.07 * swing;
      grenadePitch = 0.22 * swing;
      grenadeRoll = -0.12 * swing;
    }

    this._posePos.x += bobX + this._swayX + 0.018 * sprint + meleeX;
    this._posePos.y +=
      bobY +
      breathe -
      this._swayY -
      0.012 * crouch -
      0.035 * sprint -
      0.078 * reloadDip -
      0.3 * drop +
      meleeY +
      grenadeY;
    this._posePos.z +=
      0.012 * Math.abs(Math.sin(this._bobPhase)) * bob +
      0.02 * reloadDip +
      0.05 * drop +
      meleeZ;

    // Positional recoil is tiny; most weight comes from rotation.
    this._posePos.x += this._recoilYaw * 0.06;
    this._posePos.y += this._recoilPitch * 0.025;
    this._posePos.z += this._recoilZ;

    this._poseEuler.x +=
      this._recoilPitch -
      this._swayY * 0.85 +
      0.1 * sprint -
      0.24 * reloadDip -
      0.85 * drop +
      meleePitch +
      grenadePitch;
    this._poseEuler.y +=
      -this._swayX * 1.35 +
      this._recoilYaw +
      meleeYaw;
    this._poseEuler.z +=
      -this._swayX * 0.65 -
      0.035 * sprint +
      0.17 * reloadDip +
      0.16 * drop +
      meleeRoll +
      grenadeRoll;

    w.group.position.copy(this._posePos);
    w.group.rotation.copy(this._poseEuler);
    this._animatePart(st, dt);
  }

  _animatePart(st, dt) {
    const w = this._models[this._viewIndex];
    const part = w?.part;
    if (!part) return;

    const obj = part.obj;
    if (st?.reloading && st.reloadProgress > 0.01 && st.reloadProgress < 0.99) {
      const p = st.reloadProgress;
      const span = clamp((p - 0.12) / 0.76, 0, 1);
      const cycle = Math.sin(Math.PI * span);
      obj.position.copy(part.basePos);
      obj.rotation.copy(part.baseRot);
      if (part.kind === "pump") {
        obj.position.z += 0.1 * cycle;
      } else if (part.kind === "lever") {
        obj.rotation.x -= 0.9 * cycle;
      } else if (part.kind === "cylinder") {
        obj.rotation.z += TAU * span;
      } else if (part.kind === "drum") {
        // The SMG's clockwork drum is built on the local X axis.
        obj.rotation.x += TAU * span;
      } else {
        obj.position.z += 0.055 * cycle;
      }
      part.touched = true;
    } else if (part.touched) {
      obj.position.copy(part.basePos);
      obj.rotation.copy(part.baseRot);
      part.touched = false;
    }
  }

  _syncPose() {
    this._updateVisual(0, this._time);
  }

  _showModel(index) {
    this._viewIndex = index;
    for (let i = 0; i < this._models.length; i++) {
      const m = this._models[i];
      if (!m?.group) continue;
      m.group.visible = i === index;
      if (i !== index && m.flash) {
        m.flash.timer = 0;
        m.flash.sprite.visible = false;
      }
    }
  }

  _triggerFlash(index, def) {
    const w = this._models[index];
    if (!w?.flash) return;
    const f = w.flash;
    const size = FLASH_SIZE[def.id] || 0.25;
    f.timer = FLASH_LIFE[def.id] || 0.05;
    f.life = f.timer;
    f.baseScale = size * (0.85 + Math.random() * 0.3);
    f.mat.rotation = Math.random() * TAU;
    f.mat.opacity = 1;
    f.sprite.scale.setScalar(f.baseScale);
    f.sprite.visible = true;
  }

  _updateFlash(dt) {
    for (const m of this._models) {
      const f = m?.flash;
      if (!f || f.timer <= 0) continue;
      f.timer -= dt;
      if (f.timer <= 0) {
        f.timer = 0;
        f.sprite.visible = false;
        continue;
      }
      const k = f.timer / f.life;
      f.mat.opacity = clamp(k * 1.25, 0, 1);
      f.sprite.scale.setScalar(f.baseScale * (1.05 + (1 - k) * 0.28));
    }
  }

  /* ------------------------------------------------------------------ */
  /*  construction helpers                                               */
  /* ------------------------------------------------------------------ */

  _makeState(def, index) {
    const mag = this._magCapacity(def);
    const reserve = this._reserveCapacity(def);
    return {
      ...def,
      def,
      index,
      ammo: mag,
      reserve,
      reserveMax: reserve,
      mag,
      reloading: false,
      reloadTimer: 0,
      reloadDuration: 0,
      reloadProgress: 0,
      bloom: 0,
    };
  }

  _magCapacity(def) {
    return Math.max(1, Math.round(def.mag * this._mods.magazine) + this._magBonus);
  }

  _reserveCapacity(def) {
    return Math.max(0, Math.round(def.reserve * this._mods.reserve));
  }

  _refreshCapacities() {
    for (const st of this._states) {
      const oldMag = st.mag;
      const mag = this._magCapacity(st.def);
      if (mag > oldMag) st.ammo = Math.min(mag, st.ammo + (mag - oldMag));
      st.ammo = Math.min(st.ammo, mag);
      st.mag = mag;

      const reserveCap = this._reserveCapacity(st.def);
      st.reserve = Math.min(st.reserve, reserveCap);
      st.reserveMax = reserveCap;

      // CombatMode applies the run's damage stat when it resolves a hit, so
      // the shot payload stays at base damage to avoid double-counting.
      st.damage = st.def.damage;
      st.damageMultiplier = this._mods.damage;
      st.recoil = st.def.recoil * this._mods.recoil;
      st.spreadHip = st.def.spreadHip * this._mods.spread;
      st.spreadAim = st.def.spreadAim * this._mods.spread;
      st.moveSpread = st.def.moveSpread * this._mods.spread;
    }
    this._refreshShotDefs();
  }

  _refreshFireInterval() {
    const def = WEAPONS[this._index];
    this._fireInterval = 60 / Math.max(1e-3, def.rpm * this._mods.fireRate);
  }

  _refreshShotDefs() {
    for (let i = 0; i < WEAPONS.length; i++) {
      const src = WEAPONS[i];
      const dst = this._shotDefs[i];
      Object.assign(dst, src);
      // Base per-pellet damage; see the note in _refreshCapacities.
      dst.damage = src.damage;
      dst.damageMultiplier = this._mods.damage;
      dst.recoil = src.recoil * this._mods.recoil;
      dst.spreadHip = src.spreadHip * this._mods.spread;
      dst.spreadAim = src.spreadAim * this._mods.spread;
      dst.moveSpread = src.moveSpread * this._mods.spread;
    }
  }

  _updateView() {
    const st = this._states[this._index];
    if (!st) return;
    const v = this._view;
    v.id = st.id;
    v.name = st.name;
    v.icon = st.icon;
    v.slot = st.slot;
    v.ammo = st.ammo;
    v.reserve = st.reserve;
    v.mag = st.mag;
    v.reloading = st.reloading;
    v.reloadProgress = st.reloading ? st.reloadProgress : 0;
    v.aiming = this._aimTarget > 0.5;
    v.spread = this._spread;
    v.grenade = this._grenades;
    v.grenadeMax = this.grenadeMax;
  }

  _updateCameraBasis() {
    this.camera.updateWorldMatrix(true, false);
    this._right.setFromMatrixColumn(this.camera.matrixWorld, 0).normalize();
    this._up.setFromMatrixColumn(this.camera.matrixWorld, 1).normalize();
    this._forward.setFromMatrixColumn(this.camera.matrixWorld, 2).normalize().negate();
  }

  _createModel(def) {
    let model = null;
    if (WEAPON_MODEL_IDS.includes(def.id)) {
      try {
        model = createWeaponModel(def.id, this.M ? { M: this.M } : {});
      } catch (err) {
        console.warn(`[weapons] model "${def.id}" failed to build`, err);
      }
    }
    if (!model?.group) model = this._createFallbackModel(def);

    const group = model.group;
    group.visible = false;
    group.frustumCulled = false;
    group.traverse((obj) => {
      if (obj.isMesh || obj.isSprite) {
        obj.frustumCulled = false;
        obj.castShadow = false;
        obj.receiveShadow = false;
      }
    });
    this._rig.add(group);

    const hipPos = model.hip?.position?.clone?.() || DEFAULT_HIP_POS.clone();
    const hipRot = model.hip?.rotation?.clone?.() || DEFAULT_HIP_ROT.clone();
    const aimPos = model.aim?.position?.clone?.() || DEFAULT_AIM_POS.clone();
    const aimRot = model.aim?.rotation?.clone?.() || DEFAULT_AIM_ROT.clone();
    const muzzle = model.muzzle?.clone?.() || new THREE.Vector3(0, 0.015, -0.62);

    const flash = this._buildFlash(def, group, muzzle);
    const part = this._resolvePart(model, def.id);
    const baseScale = group.scale.clone();

    return { def, model, group, muzzle, hipPos, hipRot, aimPos, aimRot, flash, part, baseScale };
  }

  _buildFlash(def, group, muzzle) {
    const mat = new THREE.SpriteMaterial({
      map: this._flashTexture,
      color: FLASH_COLOR[def.id] || 0xffc06a,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.name = `muzzle-flash-${def.id}`;
    sprite.position.copy(muzzle);
    sprite.position.z -= 0.025;
    sprite.scale.setScalar(FLASH_SIZE[def.id] || 0.25);
    sprite.renderOrder = 12;
    sprite.frustumCulled = false;
    sprite.visible = false;
    group.add(sprite);
    return { sprite, mat, timer: 0, life: 0, baseScale: FLASH_SIZE[def.id] || 0.17 };
  }

  _resolvePart(model, id) {
    const parts = model?.parts;
    if (!parts || typeof parts !== "object") return null;

    let key = null;
    const preferred = PART_NAMES[id] || [];
    for (const name of preferred) {
      if (parts[name]) {
        key = name;
        break;
      }
    }
    if (!key) {
      for (const name of Object.keys(parts)) {
        if (PART_LOOKUP.test(name)) {
          key = name;
          break;
        }
      }
    }
    if (!key) return null;

    const obj = parts[key];
    if (!obj) return null;
    const lower = key.toLowerCase();
    let kind = "slide";
    if (/pump|forend|forearm/.test(lower)) kind = "pump";
    else if (/lever/.test(lower)) kind = "lever";
    else if (/cylinder/.test(lower)) kind = "cylinder";
    else if (/drum/.test(lower)) kind = "drum";

    return {
      obj,
      kind,
      basePos: obj.position.clone(),
      baseRot: new THREE.Euler().copy(obj.rotation),
      touched: false,
    };
  }

  _makeFlashTexture() {
    // DataTexture keeps this file free of DOM/canvas dependencies.
    const size = 64;
    const data = new Uint8Array(size * size * 4);
    const half = size / 2;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const nx = (x + 0.5 - half) / half;
        const ny = (y + 0.5 - half) / half;
        const r = Math.hypot(nx, ny);
        if (r >= 1) continue;
        const angle = Math.atan2(ny, nx);
        const core = Math.exp(-r * r * 10);
        const spikes = Math.pow(Math.abs(Math.cos(angle * 2.5 + 0.4)), 9) * (1 - r) * 0.9;
        const halo = Math.pow(1 - r, 2.2) * 0.55;
        const alpha = clamp(core * 1.2 + spikes + halo, 0, 1) * (1 - smoothstep(r * 1.05 - 0.9));
        const idx = (y * size + x) * 4;
        const heat = clamp(r * 1.35, 0, 1);
        data[idx] = 255;
        data[idx + 1] = Math.round(255 - heat * 88);
        data[idx + 2] = Math.round(255 - heat * 205);
        data[idx + 3] = Math.round(alpha * 255);
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  }

  _createFallbackModel(def) {
    // Only used if the procedural factory cannot produce an id. Keeps the
    // system functional without silently losing the view model.
    const group = new THREE.Group();
    const materials = [
      new THREE.MeshStandardMaterial({ color: 0x2a241d, roughness: 0.72, metalness: 0.25 }),
      new THREE.MeshStandardMaterial({ color: 0x1c1a17, roughness: 0.45, metalness: 0.75 }),
      new THREE.MeshStandardMaterial({ color: 0x6b4b2a, roughness: 0.8, metalness: 0.05 }),
    ];
    const geometries = [];
    const add = (w, h, d, x, y, z, matIndex) => {
      const geo = new THREE.BoxGeometry(w, h, d);
      const mesh = new THREE.Mesh(geo, materials[matIndex]);
      mesh.position.set(x, y, z);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      group.add(mesh);
      geometries.push(geo);
    };
    add(0.075, 0.085, 0.58, 0, 0, -0.1, 0);
    add(0.04, 0.04, 0.42, 0, 0.018, -0.5, 1);
    add(0.09, 0.06, 0.2, 0, -0.025, 0.12, 2);
    add(0.035, 0.07, 0.08, 0, -0.07, -0.02, 2);

    const scale = def.id === "cannon" ? 1.25 : def.id === "smg" ? 0.8 : 1;
    group.scale.setScalar(scale);

    const hipPos = new THREE.Vector3(0.19, -0.2, -0.5);
    const aimPos = new THREE.Vector3(0, -0.055, -0.43);
    return {
      group,
      muzzle: new THREE.Vector3(0, 0.02, -0.66),
      hip: { position: hipPos, rotation: new THREE.Euler(0, 0.06, 0.02, "XYZ") },
      aim: { position: aimPos, rotation: new THREE.Euler(0, 0, 0, "XYZ") },
      parts: {},
      dispose() {
        for (const geo of geometries) geo.dispose();
        for (const mat of materials) mat.dispose();
      },
    };
  }
}
