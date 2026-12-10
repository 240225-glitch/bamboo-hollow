import * as THREE from "three";
import { CombatEffects } from "./effects.js?v=20261210-cellar3";
import { CombatAudio } from "./audio.js?v=20261210-cellar3";
import { WeaponSystem, WEAPONS } from "./weapons.js?v=20261210-cellar3";
import { EnemyManager } from "./enemies.js?v=20261210-cellar3";
import { NianBoss } from "./boss.js?v=20261210-cellar3";
import { PickupManager } from "./pickups.js?v=20261210-cellar3";
import { CombatUI } from "./ui.js?v=20261210-cellar3";
import { createCombatArena } from "./arena.js?v=20261210-cellar3";
import { createRunStats, rollUpgrades } from "./upgrades.js?v=20261210-cellar3";
import { raycastWorld } from "./world-hit.js?v=20261210-cellar3";

const SAVE_KEY = "bh-ember-watch-v1";
const TEMP = new THREE.Vector3();
const TEMP2 = new THREE.Vector3();
const TEMP3 = new THREE.Vector3();
const ZERO = new THREE.Vector3(0, 0, 0);
const CN_NUM = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
const KIND_NAMES = {
  stalker: { zh: "影竹妖", en: "Shade Stalker" },
  guard: { zh: "竹甲卫", en: "Bamboo Guard" },
  brute: { zh: "鼓面傀", en: "Drum Brute" },
  bomber: { zh: "爆竹鬼", en: "Fuse Imp" },
  wisp: { zh: "灯笼魇", en: "Lantern Wisp" },
  boss: { zh: "年兽", en: "Nian" },
};

function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function damp(current, target, lambda, dt) {
  return THREE.MathUtils.damp(current, target, lambda, dt);
}
function loadRecord() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return { bestScore: 0, bestWave: 0, totalKills: 0, bossKills: 0, runs: 0 };
    const data = JSON.parse(raw);
    return {
      bestScore: Number(data.bestScore) || 0,
      bestWave: Number(data.bestWave) || 0,
      totalKills: Number(data.totalKills) || 0,
      bossKills: Number(data.bossKills) || 0,
      runs: Number(data.runs) || 0,
    };
  } catch {
    return { bestScore: 0, bestWave: 0, totalKills: 0, bossKills: 0, runs: 0 };
  }
}

/**
 * 岁火守卫 / Ember Watch — the combat director.
 *
 * Owns the run state, wave pacing, roguelite boons, boss encounters, the
 * player's health/armour, and all the wiring between the procedural weapon,
 * enemy, VFX, audio and UI modules.
 */
export class CombatMode {
  constructor({
    scene, camera, canvas, renderer, player, world, M, audio,
    walkUI, quest, colliders, obstacles, callbacks = {},
  }) {
    this.scene = scene;
    this.camera = camera;
    this.canvas = canvas;
    this.renderer = renderer;
    this.player = player;
    this.world = world;
    this.M = M;
    this.audioFX = audio;
    this.walkUI = walkUI;
    this.quest = quest;
    this.colliders = colliders;
    this.obstacles = obstacles;
    this.cb = callbacks;

    this.active = false;
    this.phase = "idle";
    this.paused = false;
    this.over = false;
    this.introOpen = false;
    this.upgradeOpen = false;
    this.pointerLocked = false;
    this._ignoreUnlockUntil = 0;
    this.touchFireHeld = false;
    this.touchFireTimer = 0;

    this.stats = createRunStats();
    this.record = loadRecord();
    this.bestAtStart = { ...this.record };

    this.hp = this.stats.maxHp;
    this.armor = Math.min(this.stats.armorMax, 50);
    this.wave = 0;
    this.score = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.bestCombo = 1;
    this.kills = 0;
    this.headshots = 0;
    this.shots = 0;
    this.hits = 0;
    this.runTime = 0;
    this.bossKills = 0;

    this.damageTimer = 0;
    this.invuln = 0;
    this.dashCd = 0;
    this.dashCdMax = 2.1;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.dashKick = 0;
    this.crouchBlend = 0;
    this.aiming = false;
    this.fov = 62;
    this.uiFlash = 0;
    this.musicStarted = false;
    this._runToken = 0;

    this.waveCleanTimer = 0;
    this.nextWaveTimer = 0;
    this.upgradePending = false;
    this.upgradeDelay = 0;
    this.upgradeChoices = [];
    this.bossActive = false;
    this.bossPending = false;
    this.bossDefeated = false;
    this.bossHideTimer = 0;
    this.victoryPending = false;
    this.victoryTimer = 0;
    this._prevYaw = player.yaw;
    this._prevPitch = player.pitch;
    this._prevPos = player.position.clone();
    this._prevYawSave = player.yaw;
    this._prevPitchSave = player.pitch;
    this._prevTime = null;
    this._lang = walkUI?.langCode || "zh";

    this.grenades = [];
    this.grenadeGeometry = new THREE.SphereGeometry(0.13, 10, 8);
    this.grenadeMaterial = new THREE.MeshStandardMaterial({
      color: 0x3a2c1c,
      roughness: 0.7,
      metalness: 0.2,
      emissive: 0x551104,
      emissiveIntensity: 0.4,
    });

    this.effects = new CombatEffects({ scene, camera, renderer });
    this.caudio = new CombatAudio(audio);
    this.arena = createCombatArena({ scene, M, player, colliders, obstacles });

    this.pickups = new PickupManager({
      scene,
      player,
      effects: this.effects,
      audio: this.caudio,
      onCollect: (info) => this._onPickup(info),
    });

    this.weapons = new WeaponSystem({
      camera,
      scene,
      M,
      effects: this.effects,
      audio: this.caudio,
      onShot: (shot) => this._onShot(shot),
      onMelee: (info) => this._onMelee(info),
      onGrenade: (info) => this._onGrenade(info),
    });
    this.weapons.setVisible?.(false);
    if (this.weapons) this.weapons.autoReload = true;

    this.enemies = new EnemyManager({
      scene,
      player,
      colliders,
      obstacles,
      effects: this.effects,
      audio: this.caudio,
      callbacks: {
        onKill: (enemy, info) => this._onKill(enemy, info),
        onPlayerHit: (info) => this._damagePlayer(info.amount, info.source?.position, info.kind),
        onSpawn: () => {},
        onRangedAttack: () => {},
        onBomberExplode: (enemy, position) => {
          this._shake(0.55);
          this._flash(0.18);
          this.caudio.explosion(0.8);
        },
      },
    });

    this.boss = new NianBoss({
      scene,
      camera,
      player,
      effects: this.effects,
      audio: this.caudio,
      callbacks: {
        onDefeat: () => this._onBossDefeat(),
        onPlayerHit: (info) => this._damagePlayer(info.amount, this.boss.position, "boss"),
        onShockwave: (pos, radius) => {
          this.effects.bossRing(pos, radius);
          this._shake(Math.max(0.55, radius * 0.12));
        },
        onSummon: (count) => this._summonAdds(count),
        onPhase: (phase) => this._onBossPhase(phase),
        onRoar: () => {
          // NianBoss owns its own roar SFX; keep the camera reaction here.
          this._shake(0.3);
        },
      },
    });

    this.ui = new CombatUI({
      audio: this.caudio,
      onStart: () => this.startRun(),
      onRestart: () => this.restartRun(),
      onResume: () => this.resumeGame(),
      onExit: () => this.exitMode(),
      onPickUpgrade: (id) => this.pickUpgrade(id),
      onPause: () => this.pauseGame(),
      onSelectWeapon: (index) => this.weapons.select(index),
      onLangChange: (lang) => this._setLang(lang),
    });
    this.ui.setLang?.(this._lang);

    this._bindInput();
    this._updateWeaponModifiers();
  }

  /* ------------------------------------------------------------------ */
  /*  accessors                                                          */
  /* ------------------------------------------------------------------ */

  get blocksGameplay() {
    return !this.active || this.paused || this.introOpen || this.upgradeOpen || this.over;
  }

  get hudVisible() {
    return this.active && !this.introOpen && !this.over;
  }

  get enemyCount() {
    return this.enemies.aliveCount + this.enemies.spawnsRemaining +
      (this.bossActive || this.bossPending ? 1 : 0);
  }

  get isBossWave() {
    return this.wave > 0 && this.wave % 5 === 0;
  }

  _L(zh, en) {
    return this._lang === "zh" ? zh : en;
  }

  _kindName(kind) {
    const n = KIND_NAMES[kind] || { zh: kind, en: kind };
    return n[this._lang] || n.en;
  }

  _setLang(lang) {
    const next = lang === "en" ? "en" : "zh";
    const changed = next !== this._lang;
    this._lang = next;
    this.ui.setLang?.(this._lang);
    // Keep the walking HUD language in step with the combat intro so exiting
    // the mode does not dump the player back into a different language.
    if (changed && this.walkUI && this.walkUI.langCode !== next) {
      document.getElementById("langBtn")?.click();
    }
  }

  /* ------------------------------------------------------------------ */
  /*  lifecycle                                                          */
  /* ------------------------------------------------------------------ */

  /** Show the briefing from the grove, without starting the run yet. */
  openIntro() {
    if (this.active) return;
    this._setLang(this.walkUI?.langCode || this._lang);
    this.active = true;
    this.over = false;
    this.phase = "intro";
    this.introOpen = true;
    this.paused = false;
    this._prevPos.copy(this.player.position);
    this._prevYawSave = this.player.yaw;
    this._prevPitchSave = this.player.pitch;
    this._prevTime = this.cb.getTime?.() || null;
    this.cb.setTime?.("night");
    this.arena.setActive(true);
    this.arena.setMood("night");
    this.weapons.setVisible?.(false);
    this.caudio.unlock();
    this.caudio.setMusic(false);
    document.body.classList.add("combat-mode", "combat-intro");
    this.cb.exitPointerLock?.();
    this.ui.showIntro({
      highScore: this.record.bestScore,
      bestWave: this.record.bestWave,
    });
  }

  /**
   * Start directly from the Nian drum in the walking world. No briefing
   * overlay: the player keeps their position and is dropped straight into the
   * siege, with the camera already looking across the courtyard.
   * @returns {boolean}
   */
  startFromDrum() {
    if (this.active) return false;
    this._prevPos.copy(this.player.position);
    this._prevYawSave = this.player.yaw;
    this._prevPitchSave = this.player.pitch;
    this._prevTime = this.cb.getTime?.() || null;
    this.active = true;
    this.arena.setActive(true);
    this.arena.setMood("night");
    this.cb.setTime?.("night");
    this.caudio.unlock();
    this.audioFX?.drum?.();
    document.body.classList.add("combat-mode");
    this.cb.enterWorld?.();
    this.startRun({ fromDrum: true });
    return true;
  }

  startRun({ fromDrum = false } = {}) {
    if (!this.active) {
      this.active = true;
      this.arena.setActive(true);
      this.cb.setTime?.("night");
    }
    this.introOpen = false;
    this.upgradeOpen = false;
    this.over = false;
    this.paused = false;
    document.body.classList.remove("combat-intro", "combat-paused");
    document.body.classList.add("combat-mode");
    this.ui.hideIntro();
    this.ui.enterCombat();
    this.cb.enterWorld?.();
    this._ignoreUnlockUntil = performance.now() + 1400;
    this.cb.requestLock?.();

    this._runToken = (this._runToken || 0) + 1;
    this.stats = createRunStats();
    this.hp = this.stats.maxHp;
    this.armor = Math.min(this.stats.armorMax, 50);
    this.wave = 0;
    this.score = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.bestCombo = 1;
    this.kills = 0;
    this.headshots = 0;
    this.shots = 0;
    this.hits = 0;
    this.runTime = 0;
    this.bossKills = 0;
    this.damageTimer = 0;
    this.invuln = 0;
    this.dashCd = 0;
    this.dashCdMax = 2.1;
    this.recoilPitch = 0;
    this.recoilYaw = 0;
    this.dashKick = 0;
    this.crouchBlend = 0;
    this.aiming = false;
    this.touchFireHeld = false;
    this.touchFireTimer = 0;
    this.uiFlash = 0;
    this.phase = "intermission";
    this.nextWaveTimer = fromDrum ? 3.0 : 2.0;
    this.upgradePending = false;
    this.upgradeOpen = false;
    this.bossActive = false;
    this.bossPending = false;
    this.bossDefeated = false;
    this.victoryPending = false;
    this.victoryTimer = 0;
    this.bestAtStart = { ...this.record };
    this.grenades.forEach((g) => this._removeGrenade(g));
    this.grenades.length = 0;
    this.enemies.clear();
    this.boss.clear?.();
    this.pickups.clear();
    this.effects.clear();
    this.weapons.reset();
    this.weapons.setVisible?.(true);
    this._updateWeaponModifiers();

    this.player.stand?.();
    if (!fromDrum) {
      this.player.position.set(0, 0, 7.6);
      this.player.yaw = 0;
      this.player.pitch = -0.02;
      this.player.eyeY = 1.64;
    } else {
      this.player.position.y = Math.max(0, this.player.position.y);
      this.player.pitch = -0.02;
      this.player.eyeY = this.player.position.y + 1.64;
    }
    this.player.velocity.set(0, 0, 0);
    this.player.vy = 0;
    this.player.dashTime = 0;
    this.player.dashCooldown = 0;
    this._prevYaw = this.player.yaw;
    this._prevPitch = this.player.pitch;
    this.arena.setMood("night");
    this.caudio.setMusic(true, 0.35);
    this.musicStarted = true;

    this.ui.banner(fromDrum ? {
      kicker: this._L("鼓声未落", "THE DRUM ANSWERS"),
      title: this._L("妖影踏夜", "THE GROVE STIRS"),
      subtitle: this._L("守住庭院 · 五波之后，年兽自来", "Hold the courtyard · the Nian comes at wave five"),
      tone: "start",
      duration: 3.0,
    } : {
      kicker: this._L("第一夜", "NIGHT ONE"),
      title: this._L("岁火守卫", "EMBER WATCH"),
      subtitle: this._L("守住庭院，别让岁火熄灭", "Hold the courtyard. Keep the ember alive."),
      tone: "start",
      duration: 3.2,
    });
    this._syncBossUI();
    this._updateHealthState();
  }

  restartRun() {
    this.ui.hideGameOver?.();
    this.ui.hideVictory?.();
    this.over = false;
    this.introOpen = false;
    this.upgradeOpen = false;
    this.paused = false;
    document.body.classList.remove("combat-intro", "combat-paused", "combat-over");
    this.cb.requestLock?.();
    this.startRun();
  }

  pauseGame() {
    if (!this.active || this.over || this.introOpen || this.upgradeOpen) return;
    this.paused = true;
    document.body.classList.add("combat-paused");
    this.ui.showPause(true);
    this.caudio.setMusic(false);
    this.weapons.stopFire?.();
    this.weapons.aim?.(false);
    this.touchFireHeld = false;
    this.touchFireTimer = 0;
  }

  resumeGame() {
    if (!this.active) return;
    if (this.introOpen) {
      this.startRun();
      return;
    }
    if (this.upgradeOpen || this.over) return;
    this.paused = false;
    document.body.classList.remove("combat-paused");
    this.ui.showPause(false);
    this._ignoreUnlockUntil = performance.now() + 1000;
    this.cb.requestLock?.();
    this.caudio.setMusic(true, this.bossActive ? 0.95 : 0.45);
  }

  exitMode() {
    if (!this.active) return;
    this._commitRecord();
    this._resetSession();
    this.active = false;
    this.phase = "idle";
    this.introOpen = false;
    this.upgradeOpen = false;
    this.over = false;
    this.paused = false;
    this.ui.exitCombat();
    this.ui.hideGameOver?.();
    this.ui.hideVictory?.();
    this.arena.setActive(false);
    if (this._prevTime) this.cb.setTime?.(this._prevTime);
    this.player.position.copy(this._prevPos);
    this.player.yaw = this._prevYawSave;
    this.player.pitch = this._prevPitchSave;
    this.player.walkSpeed = 3.0;
    this.player.runSpeed = 5.2;
    this.player.touchSprint = false;
    this.player.sensitivity = 0.0022;
    this.camera.fov = 62;
    this.camera.updateProjectionMatrix();
    document.body.classList.remove(
      "combat-mode", "combat-intro", "combat-paused", "combat-over", "combat-touch",
    );
    this.cb.onExit?.();
  }

  _resetSession() {
    this.weapons.stopFire?.();
    this.weapons.aim?.(false);
    this.weapons.setVisible?.(false);
    this.enemies.clear();
    this.boss.clear?.();
    this.pickups.clear();
    this.effects.clear();
    this.grenades.forEach((g) => this._removeGrenade(g));
    this.grenades.length = 0;
    this.caudio.setMusic(false);
    this.caudio.lowHealth(false);
    this.musicStarted = false;
    this.ui.setBoss?.(null);
  }

  /* ------------------------------------------------------------------ */
  /*  input                                                              */
  /* ------------------------------------------------------------------ */

  _bindInput() {
    this._mouseDown = (e) => {
      if (!this.active || this.blocksGameplay) return;
      const target = e.target;
      if (target?.closest?.("#combatRoot") || target?.closest?.("#hud")) return;
      if (e.button === 0) {
        this.weapons.startFire();
        e.preventDefault();
      } else if (e.button === 2) {
        this.weapons.aim(true);
        e.preventDefault();
      }
    };
    this._mouseUp = (e) => {
      if (!this.active) return;
      if (e.button === 0) this.weapons.stopFire();
      if (e.button === 2) this.weapons.aim(false);
    };
    document.addEventListener("mousedown", this._mouseDown);
    document.addEventListener("mouseup", this._mouseUp);
    document.addEventListener("contextmenu", this._contextMenu = (e) => {
      if (this.active) e.preventDefault();
    });
    document.addEventListener("wheel", this._wheel = (e) => {
      if (!this.active || this.blocksGameplay) return;
      if (!this._touchMode() && document.pointerLockElement !== this.canvas) return;
      if (Math.abs(e.deltaY) < 2) return;
      e.preventDefault();
      const dir = e.deltaY > 0 ? 1 : -1;
      const n = WEAPONS.length;
      const next = (this.weapons.index + dir + n) % n;
      this.weapons.select(next);
    }, { passive: false });
    document.addEventListener("pointerlockchange", this._plc = () => {
      this.onPointerLockChange(document.pointerLockElement === this.canvas);
    });
    // The combat UI's touch fire button holds a logical trigger; semi-auto
    // weapons get a comfortable auto-tap cadence on touch so the player does
    // not have to machine-gun the glass with a thumb.
    document.addEventListener("combat-touch-action", this._touchAction = (e) => {
      if (!this.active) return;
      const detail = e.detail || {};
      if (detail.action === "fire") {
        this.touchFireHeld = !!detail.active;
        this.touchFireTimer = 0;
      }
    });
  }

  _touchMode() {
    return !!(window.matchMedia?.("(pointer: coarse)").matches ||
      (navigator.maxTouchPoints || 0) > 0);
  }

  onPointerLockChange(locked) {
    if (!this.active) return;
    this.pointerLocked = locked;
    if (locked) {
      if (!this.introOpen && !this.upgradeOpen && !this.over) {
        this.paused = false;
        this.ui.showPause(false);
        document.body.classList.remove("combat-paused");
      }
      return;
    }
    if (this.introOpen || this.upgradeOpen || this.over) return;
    // Pointer-lock can fail transiently right after a click (headless,
    // embedded browsers, or a browser denying the request). Do not turn that
    // into a surprise pause; the player can click the canvas to re-lock.
    if (performance.now() < this._ignoreUnlockUntil) return;
    this.pauseGame();
  }

  handleKey(e) {
    if (!this.active) return false;
    if (this.introOpen) {
      if (e.code === "Enter" || e.code === "Space") { this.startRun(); return true; }
      if (e.code === "Escape") { this.exitMode(); return true; }
      if (e.code === "KeyL") { this.cb.toggleLang?.(); this._setLang(this.walkUI?.langCode); return true; }
      return false;
    }
    if (this.upgradeOpen) {
      if (e.code === "Digit1") { this._pickByIndex(0); return true; }
      if (e.code === "Digit2") { this._pickByIndex(1); return true; }
      if (e.code === "Digit3") { this._pickByIndex(2); return true; }
      if (e.code === "Space" || e.code === "Enter") { this._pickByIndex(0); return true; }
      return true;
    }
    if (this.over) {
      if (e.code === "KeyR") { this.restartRun(); return true; }
      if (e.code === "Escape") { this.exitMode(); return true; }
      return false;
    }
    if (this.paused) {
      if (e.code === "Escape" || e.code === "Enter" || e.code === "Space") {
        this.resumeGame();
        return true;
      }
      return false;
    }
    if (e.code === "KeyL") {
      this.cb.toggleLang?.();
      this._setLang(this.walkUI?.langCode);
      return true;
    }
    if (e.code === "Digit1") { this.weapons.select(0); return true; }
    if (e.code === "Digit2") { this.weapons.select(1); return true; }
    if (e.code === "Digit3") { this.weapons.select(2); return true; }
    if (e.code === "Digit4") { this.weapons.select(3); return true; }
    if (e.code === "KeyR") { this.weapons.reload(); return true; }
    if (e.code === "KeyG") { this._throwGrenadeInput(); return true; }
    if (e.code === "KeyV") { this.weapons.melee(); return true; }
    if (e.code === "KeyQ") { this._dash(); return true; }
    if (e.code === "KeyE") { this._interact(); return true; }
    if (e.code === "KeyF") {
      this.weapons.select((this.weapons.index + 1) % WEAPONS.length);
      return true;
    }
    return false;
  }

  interact() {
    this._interact();
  }

  _interact() {
    // Pickups are magnetised automatically; E gives the last one a nudge and
    // is also a convenient no-op that prevents walk-mode interactions.
    const near = this.pickups.nearest?.(2.4);
    if (near) this.pickups.collect?.(near);
  }

  _dash() {
    if (!this.active || this.blocksGameplay || this.dashCd > 0) return;
    let x = 0;
    let z = 0;
    if (this.player.keys.has("KeyW") || this.player.keys.has("ArrowUp")) z += 1;
    if (this.player.keys.has("KeyS") || this.player.keys.has("ArrowDown")) z -= 1;
    if (this.player.keys.has("KeyD") || this.player.keys.has("ArrowRight")) x += 1;
    if (this.player.keys.has("KeyA") || this.player.keys.has("ArrowLeft")) x -= 1;
    if (this._touchMode()) { x += this.player.touch.x; z -= this.player.touch.y; }
    const f = this.player.flatForward;
    const r = new THREE.Vector3(Math.cos(this.player.yaw), 0, -Math.sin(this.player.yaw));
    TEMP.copy(f).multiplyScalar(z).addScaledVector(r, x);
    if (TEMP.lengthSq() < 0.01) TEMP.copy(f);
    if (this.player.dash(TEMP, { speed: 13.5, duration: 0.2 })) {
      this.dashCd = Math.max(0.45, this.dashCdMax * this.stats.dashCd);
      this.dashKick = 0.9;
      this.invuln = Math.max(this.invuln, 0.16);
      this.caudio.dash();
      this.effects.impact(this.player.position.clone().setY(0.1), new THREE.Vector3(0, 1, 0), "dirt", { amount: 7 });
    }
  }

  _throwGrenadeInput() {
    if (!this.active || this.blocksGameplay) return;
    this.weapons.grenade();
  }

  /* ------------------------------------------------------------------ */
  /*  update                                                             */
  /* ------------------------------------------------------------------ */

  update(dt, time) {
    if (!this.active) return;
    this.effects.update(dt, time);
    this.arena.update(dt, time);
    this.ui.updateFloating?.(this.camera);
    this.ui.update(this._buildView());

    if (this.paused || this.introOpen || this.upgradeOpen || this.over) {
      this.caudio.update(dt, { boss: this.bossActive, lowHealth: this.hp / this.stats.maxHp < 0.3 });
      return;
    }

    this.runTime += dt;
    this._updateTimers(dt);
    this.uiFlash = Math.max(0, this.uiFlash - dt * 2.2);
    this._updatePlayer(dt, time);
    this.enemies.update(dt, time);
    if (this.bossPending || this.bossActive || this.bossDefeated) this.boss.update(dt, time);
    this.pickups.update(dt, time);
    this._updateGrenades(dt);
    this._updateWave(dt);
    this._updateHealth(dt);
    this._updateCamera(dt);
    this._updateCombo(dt);
    this._updateBossUI(dt);
    if (this.victoryPending) {
      this.victoryTimer -= dt;
      if (this.victoryTimer <= 0) {
        this._victory();
        return;
      }
    }

    const low = this.hp / this.stats.maxHp < 0.3;
    this.caudio.lowHealth(low);
    this.caudio.update(dt, {
      boss: this.bossActive,
      lowHealth: low,
      threat: clamp((this.enemies.aliveCount + (this.bossActive ? 4 : 0)) / 10, 0, 1),
    });
  }

  _updateTimers(dt) {
    this.invuln = Math.max(0, this.invuln - dt);
    this.damageTimer = Math.max(0, this.damageTimer - dt);
    this.dashCd = Math.max(0, this.dashCd - dt);
    if (this.weapons.consumeRecoilKick) {
      const kick = this.weapons.consumeRecoilKick();
      if (kick) {
        this.recoilPitch += kick * 0.55;
        this.recoilYaw += (Math.random() - 0.5) * kick * 0.28;
      }
    }
    this.recoilPitch = damp(this.recoilPitch, 0, 11, dt);
    this.recoilYaw = damp(this.recoilYaw, 0, 10, dt);
    this.dashKick = damp(this.dashKick, 0, 6, dt);
  }

  _updatePlayer(dt, time) {
    const p = this.player;
    const crouching = p.keys.has("ControlLeft") || p.keys.has("ControlRight");
    // On touch, pushing the stick to its rim becomes the sprint input; the
    // walking HUD's run toggle is hidden during combat.
    if (this._touchMode()) {
      p.touchSprint = Math.hypot(p.touch.x, p.touch.y) > 0.92;
    }
    this.crouchBlend = damp(this.crouchBlend, crouching ? 1 : 0, 11, dt);
    const aim = !!(this.weapons.view?.aiming || this.weapons.aimBlend > 0.5);
    this.aiming = aim;
    const speedScale = this.stats.moveSpeed;
    const crouchScale = crouching ? 0.58 : 1;
    const aimScale = aim ? 0.68 : 1;
    p.walkSpeed = 3.35 * speedScale * crouchScale * aimScale;
    p.runSpeed = aim ? p.walkSpeed : 5.7 * speedScale * crouchScale;
    p.sensitivity = aim ? 0.00145 : 0.0022;

    const speed = Math.hypot(p.velocity.x, p.velocity.z);
    const moving = speed > 0.25;
    const sprinting = (p.keys.has("ShiftLeft") || p.keys.has("ShiftRight") || p.touchSprint) &&
      !crouching && !aim && speed > 3.4;
    if (this._touchMode()) {
      if (this.touchFireHeld && !this.weapons.def?.auto) {
        this.touchFireTimer -= dt;
        if (this.touchFireTimer <= 0) {
          const rpm = this.weapons.def?.rpm || 400;
          this.touchFireTimer = Math.max(0.12, (60 / rpm) * 1.35);
          this.weapons.stopFire();
          this.weapons.startFire();
        }
      } else if (!this.touchFireHeld) {
        this.touchFireTimer = 0;
      }
    }
    const dyaw = p.yaw - this._prevYaw;
    const dpitch = p.pitch - this._prevPitch;
    this._prevYaw = p.yaw;
    this._prevPitch = p.pitch;
    this.weapons.update(dt, time, {
      speed,
      moving,
      sprinting,
      crouching,
      grounded: p.grounded,
      lookDX: dt > 0 ? dyaw / dt : 0,
      lookDY: dt > 0 ? dpitch / dt : 0,
    });
  }

  _updateCamera(dt) {
    const phone = this.camera.aspect < 0.88;
    this.weapons.setViewScale?.(phone ? 0.78 : 1);
    const base = phone ? 70 : 62;
    let target = base;
    const aimBlend = this.weapons.aimBlend ?? 0;
    const speed = Math.hypot(this.player.velocity.x, this.player.velocity.z);
    if (aimBlend > 0.01) target = THREE.MathUtils.lerp(base, phone ? 54 : 47, clamp(aimBlend, 0, 1));
    else if (speed > 4.6 && !this.player.seated) target = phone ? 76 : 67;
    target += this.dashKick * 5;
    this.fov = damp(this.fov, target, 12, dt);
    if (Math.abs(this.camera.fov - this.fov) > 0.02) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
    // player.update() has already written the camera transform this frame.
    this.camera.position.y -= this.crouchBlend * 0.42;
    this.camera.rotation.x += this.recoilPitch;
    this.camera.rotation.z += this.recoilYaw;
  }

  _updateHealth(dt) {
    if (this.damageTimer <= 0 && this.hp > 0 && this.hp < this.stats.maxHp) {
      this.hp = Math.min(this.stats.maxHp, this.hp + this.stats.hpRegen * dt);
    }
  }

  _updateCombo(dt) {
    if (this.comboTimer > 0) {
      this.comboTimer = Math.max(0, this.comboTimer - dt);
      if (this.comboTimer <= 0) this.combo = 1;
    }
  }

  _updateWave(dt) {
    // Once the Nian has fallen, stop all wave/upgrade pacing. Only the
    // victory countdown may finish the run; otherwise the intermission timer
    // could roll another wave over the death effects.
    if (this.victoryPending || this.bossDefeated) return;
    if (this.phase === "intermission") {
      if (this.upgradePending && !this.upgradeOpen) {
        this.upgradeDelay -= dt;
        if (this.upgradeDelay <= 0) this._showUpgrade();
        return;
      }
      if (!this.upgradeOpen) {
        this.nextWaveTimer -= dt;
        if (this.nextWaveTimer <= 0) this._beginWave();
      }
      return;
    }
    if (this.phase !== "combat" && this.phase !== "boss") return;
    if (this.bossPending || this.bossActive) {
      this.waveCleanTimer = 0;
      return;
    }
    if (this.enemies.aliveCount === 0 && this.enemies.spawnsRemaining === 0) {
      this.waveCleanTimer += dt;
      if (this.waveCleanTimer > 0.85) this._endWave();
    } else {
      this.waveCleanTimer = 0;
    }
  }

  _updateBossUI(dt) {
    if (!this.bossActive) {
      if (this.bossHideTimer > 0) {
        this.bossHideTimer -= dt;
        if (this.bossHideTimer <= 0) this.ui.setBoss?.(null);
      }
      return;
    }
    if (this.boss.ready && this.boss.alive) {
      this.ui.setBoss?.({
        name: this._L("年兽 · 岁火", "NIAN · EMBER"),
        hp: this.boss.hp,
        maxHp: this.boss.maxHp,
        phase: this.boss.phase,
      });
    }
  }

  _syncBossUI() {
    if (this.bossActive && this.boss.ready && this.boss.alive) {
      this.ui.setBoss?.({
        name: this._L("年兽 · 岁火", "NIAN · EMBER"),
        hp: this.boss.hp,
        maxHp: this.boss.maxHp,
        phase: this.boss.phase,
      });
    } else {
      this.ui.setBoss?.(null);
    }
  }

  /* ------------------------------------------------------------------ */
  /*  waves                                                              */
  /* ------------------------------------------------------------------ */

  _beginWave() {
    if (this.victoryPending || this.bossDefeated || this.over) return;
    this.wave++;
    this.phase = this.isBossWave ? "boss" : "combat";
    this.waveCleanTimer = 0;
    this.upgradePending = false;
    this.upgradeOpen = false;
    this.bossDefeated = false;
    this.bossActive = false;
    this.bossPending = false;
    this.ui.setBoss?.(null);
    this.caudio.waveStart(this.wave);

    const night = Math.floor((this.wave - 1) / 5) + 1;
    const cn = this.wave <= 10 ? CN_NUM[this.wave] : String(this.wave);
    if (this.isBossWave) {
      this.ui.banner({
        kicker: this._L(`第${CN_NUM[Math.min(night, 10)]}夜`, `NIGHT ${night}`),
        title: this._L("年兽踏夜", "THE NIAN STIRS"),
        subtitle: this._L("岁火将熄，守住最后一道庭院", "The ember gutters. Hold the last courtyard."),
        tone: "boss",
        duration: 3.4,
      });
      this._beginBossWave();
    } else {
      this.ui.banner({
        kicker: this._L(`第${CN_NUM[Math.min(night, 10)]}夜`, `NIGHT ${night}`),
        title: this._L(`第 ${cn} 波`, `WAVE ${this.wave}`),
        subtitle: this._L("竹林里有东西醒着", "Something in the bamboo is awake."),
        tone: "wave",
        duration: 2.4,
      });
      const kinds = ["stalker"];
      if (this.wave >= 2) kinds.push("guard");
      if (this.wave >= 3) kinds.push("bomber");
      if (this.wave >= 4) kinds.push("wisp");
      if (this.wave >= 4) kinds.push("brute");
      const count = Math.min(26, 3 + Math.round(this.wave * 1.25));
      this.enemies.spawnWave({
        wave: this.wave,
        count,
        kinds,
        center: this.player.position.clone(),
        radius: 17 + Math.min(6, this.wave * 0.3),
        interval: Math.max(0.55, 1.35 - this.wave * 0.04),
        hpScale: 1 + (this.wave - 1) * 0.085,
        damageScale: 1 + (this.wave - 1) * 0.03,
        speedScale: 1 + Math.min(0.18, this.wave * 0.008),
      });
    }
    this.caudio.setMusic(true, this.isBossWave ? 0.95 : 0.5);
    this._syncBossUI();
  }

  _beginBossWave() {
    const runToken = this._runToken;
    this.bossPending = true;
    this.bossActive = false;
    this.bossDefeated = false;
    const night = Math.floor((this.wave - 1) / 5) + 1;
    const hpScale = 1 + (night - 1) * 0.55;
    this.enemies.spawnWave({
      wave: this.wave,
      count: 1 + night,
      kinds: ["stalker", "guard"],
      center: this.player.position.clone(),
      radius: 19,
      interval: 1.1,
      hpScale: 1 + (this.wave - 1) * 0.085,
      damageScale: 1 + (this.wave - 1) * 0.03,
      speedScale: 1.02,
    });
    this.boss.load().then((ok) => {
      if (!this.active || runToken !== this._runToken) return;
      this.bossPending = false;
      if (!ok) {
        this._toast(this._L("年兽未能踏出竹林，鼓面傀替它来了", "The Nian did not rise; Drum Brutes take its place."));
        for (let i = 0; i < 2; i++) {
          this.enemies.spawn("brute", { x: -3 + i * 6, z: -1 }, {
            wave: this.wave,
            elite: true,
            hpScale: 1.1,
            damageScale: 1.2,
            speedScale: 1.05,
          });
        }
        return;
      }
      const pos = new THREE.Vector3(0, 0, -2.2);
      this.boss.spawn(pos, { wave: this.wave, hpScale });
      this.bossActive = true;
      this.bossHideTimer = 0;
      this._shake(0.5);
      this._toast(this._L("年兽的头部是弱点 · 注意冲撞前的红线", "The Nian's head is its weak point · watch the charge line."), 3.4);
      this._syncBossUI();
    }).catch((err) => {
      if (runToken !== this._runToken) return;
      console.warn("[combat] boss load", err);
      this.bossPending = false;
    });
  }

  _endWave() {
    if (this.bossDefeated) {
      this._victory();
      return;
    }
    this.phase = "intermission";
    this.waveCleanTimer = 0;
    this.bossActive = false;
    this.ui.setBoss?.(null);
    const bonus = Math.round((180 + this.wave * 90) * this.stats.score);
    this.score += bonus;
    this.hp = Math.min(this.stats.maxHp, this.hp + 20);
    this.armor = Math.min(this.stats.armorMax, this.armor + 12);
    this.caudio.waveClear();
    this.ui.banner({
      kicker: this._L("夜风暂歇", "THE WIND STILLS"),
      title: this._L("波次肃清", "WAVE CLEARED"),
      subtitle: this._L(`+${bonus} 分 · 岁火稍复`, `+${bonus} score · the ember steadies`),
      tone: "clear",
      duration: 2.4,
    });
    this._commitRecord();
    this.upgradePending = true;
    this.upgradeDelay = 1.1;
    this.nextWaveTimer = 0;
    this.weapons.refill?.({ mag: true, reserve: false, grenade: false });
  }

  _showUpgrade() {
    this.upgradePending = false;
    const choices = rollUpgrades(3, { stats: this.stats, wave: Math.max(1, this.wave) });
    if (!choices.length) {
      // Every card is at its cap (only possible in a very long endless run):
      // skip the overlay and roll straight into the next wave.
      this.upgradeOpen = false;
      this.phase = "intermission";
      this.nextWaveTimer = 2.2;
      this._toast(this._L("岁火签已尽 · 继续守夜", "Every boon is claimed · keep watch."), 2.4);
      this.caudio.setMusic(true, 0.5);
      return;
    }
    this.upgradeChoices = choices;
    this.upgradeOpen = true;
    this.phase = "upgrade";
    this.weapons.stopFire?.();
    this.weapons.aim?.(false);
    this.touchFireHeld = false;
    this.caudio.setMusic(false);
    this.caudio.upgradeOpen();
    this.cb.exitPointerLock?.();
    this.ui.showUpgrade(this.upgradeChoices, { wave: this.wave });
  }

  _pickByIndex(i) {
    const choice = this.upgradeChoices?.[i];
    if (choice) this.pickUpgrade(choice.id);
  }

  pickUpgrade(id) {
    if (!this.upgradeOpen) return;
    const choice = this.upgradeChoices.find((u) => u.id === id);
    if (!choice) return;
    const oldMaxHp = this.stats.maxHp;
    const oldArmor = this.stats.armorMax;
    // upgrade.apply() records ownership itself (see upgrades.js); do not
    // increment `owned` a second time here.
    choice.apply(this.stats);
    this.hp = Math.min(this.stats.maxHp, this.hp + Math.max(0, this.stats.maxHp - oldMaxHp));
    this.armor = Math.min(this.stats.armorMax, this.armor + Math.max(0, this.stats.armorMax - oldArmor));
    this.dashCdMax = 2.1;
    this._updateWeaponModifiers();
    this.upgradeOpen = false;
    this.phase = "intermission";
    this.nextWaveTimer = 2.3;
    this.ui.hideUpgrade();
    this.caudio.upgradePick();
    this.caudio.setMusic(true, 0.45);
    this.cb.requestLock?.();
    const name = choice.name?.[this._lang] || choice.name?.en || id;
    this._toast(this._L(`拾得岁火签：${name}`, `Boon claimed: ${name}`), 2.2);
    this._updateHealthState();
  }

  _updateWeaponModifiers() {
    // Upgrades treat reload as a time multiplier (<1 is faster); WeaponSystem
    // treats it as a speed multiplier (>1 is faster).
    this.weapons.setModifiers?.({
      damage: this.stats.damage,
      fireRate: this.stats.fireRate,
      reload: 1 / Math.max(0.05, this.stats.reload),
      spread: this.stats.spread,
      magazine: this.stats.magazine,
      reserve: this.stats.reserve,
      recoil: this.stats.recoil,
      aimSpeed: this.stats.aimSpeed,
    });
    const wantGrenades = 2 + Math.max(0, Math.floor(this.stats.grenadeCap || 0));
    if (this.weapons.grenadeMax < wantGrenades) {
      this.weapons.addGrenadeCapacity?.(wantGrenades - this.weapons.grenadeMax);
    }
    this.dashCdMax = 2.1;
  }

  /* ------------------------------------------------------------------ */
  /*  shooting / damage                                                  */
  /* ------------------------------------------------------------------ */

  _onShot({ weapon, origin, directions, muzzleWorld }) {
    if (!origin || !directions?.length) return;
    // 双生 / Twin Shot adds extra projectiles in a narrow fan. They reuse the
    // weapon's damage, which is why the boon is epic and capped.
    if (this.stats.multishot > 0) {
      const base = directions.slice();
      const right = new THREE.Vector3().crossVectors(directions[0], this.camera.up).normalize();
      const up = new THREE.Vector3().crossVectors(right, directions[0]).normalize();
      for (const dir of base) {
        for (let i = 0; i < this.stats.multishot; i++) {
          const a = (i + 1) * 0.0085 * (i % 2 === 0 ? 1 : -1);
          const b = (Math.random() - 0.5) * 0.0085;
          directions.push(new THREE.Vector3().copy(dir)
            .addScaledVector(right, a)
            .addScaledVector(up, b)
            .normalize());
        }
      }
    }
    this.shots += directions.length;
    const range = weapon.range ?? 120;
    let anyHit = false;
    let anyHead = false;
    let anyKill = false;
    for (const dirRaw of directions) {
      const dir = TEMP.copy(dirRaw).normalize();
      const result = this._traceShot(origin, dir, weapon, range);
      if (result.enemyHit) {
        anyHit = true;
        if (result.part === "head") anyHead = true;
        if (result.kill) anyKill = true;
      }
      const end = result.end;
      this.effects.tracer(muzzleWorld || origin, end, {
        color: weapon.id === "cannon" ? 0xffb05a : 0xffcf82,
        width: weapon.id === "shotgun" ? 0.012 : 0.016,
      });
    }
    if (anyHit) {
      this.caudio.hit(anyHead);
      this.ui.hitmarker?.({ crit: anyHead, kill: anyKill });
      this.weapons.hitConfirm?.({ crit: anyHead, kill: anyKill });
    }
    this.ui.crosshairKick?.();
  }

  _traceShot(origin, dir, weapon, range) {
    let remaining = range;
    let start = origin.clone();
    let wall = raycastWorld(start, dir, remaining, this.colliders, this.obstacles);
    let wallDist = wall ? wall.distance : remaining;
    let enemyHit = null;
    let part = "body";
    let killed = false;
    let end = wall
      ? wall.point.clone()
      : origin.clone().addScaledVector(dir, remaining);

    const eHit = this.enemies.raycast(start, dir, wallDist);
    let bHit = null;
    if (this.bossActive && this.boss.alive) {
      bHit = this.boss.raycast(start, dir, wallDist);
    }

    let target = null;
    let targetDist = Infinity;
    if (eHit && eHit.distance < targetDist) {
      target = { type: "enemy", ...eHit };
      targetDist = eHit.distance;
    }
    if (bHit && bHit.distance < targetDist) {
      target = { type: "boss", ...bHit };
      targetDist = bHit.distance;
    }

    if (target) {
      end = target.point.clone();
      part = target.part || "body";
      const head = part === "head";
      // Headshots are already strong through the head multiplier; crits are
      // a separate lucky multiplier so the two don't secretly stack twice.
      const crit = Math.random() < this.stats.critChance;
      let damage = weapon.damage * this.stats.damage;
      if (target.type === "boss") {
        // NianBoss.damage() already applies its own 1.8x head multiplier.
        // Do not apply a second weapon headshot multiplier here.
        if (crit) damage *= this.stats.critMultiplier;
      } else {
        if (head) damage *= Math.max(weapon.headshot ?? 2, this.stats.headshot);
        else if (part === "limb") damage *= 0.78;
        if (crit) damage *= this.stats.critMultiplier;
      }
      damage = Math.max(1, damage);

      if (target.type === "enemy") {
        const enemy = target.enemy;
        const wasAlive = enemy?.alive;
        this.enemies.damage(enemy, damage, {
          part, point: target.point, dir, crit, source: "player",
          applyMultipliers: false,
        });
        killed = wasAlive && !enemy.alive;
        enemyHit = { enemy };
        if (weapon.id !== "shotgun" || head || crit) {
          this.ui.addFloatingText?.(target.point, String(Math.round(damage)), {
            color: head || crit ? "gold" : "cream",
            crit: head || crit,
          });
        }
        if (this.stats.lifesteal > 0) {
          this.hp = Math.min(this.stats.maxHp, this.hp + damage * this.stats.lifesteal);
        }
        if (this.stats.explosive > 0) {
          this._explosiveRound(target.point, this.stats.explosive, damage, enemy);
        }
        // Pierce: a dying enemy stops being a target, so tracing again can hit
        // the next body in line. Solid walls still stop everything.
        let pierces = Math.floor(this.stats.pierce);
        let lastPoint = target.point.clone();
        while (pierces > 0 && !killed) break;
        while (pierces > 0 && killed) {
          pierces--;
          start = lastPoint.clone().addScaledVector(dir, 0.06);
          remaining -= start.distanceTo(origin);
          if (remaining <= 0.2) break;
          wall = raycastWorld(start, dir, remaining, this.colliders, this.obstacles);
          wallDist = wall ? wall.distance : remaining;
          const next = this.enemies.raycast(start, dir, wallDist);
          if (!next) break;
          const nextHead = next.part === "head";
          let nextDmg = weapon.damage * this.stats.damage;
          if (nextHead) nextDmg *= Math.max(weapon.headshot ?? 2, this.stats.headshot);
          else if (next.part === "limb") nextDmg *= 0.78;
          if (crit) nextDmg *= this.stats.critMultiplier;
          this.enemies.damage(next.enemy, nextDmg, {
            part: next.part, point: next.point, dir, crit: nextHead, source: "player",
            applyMultipliers: false,
          });
          killed = killed || !next.enemy?.alive;
          lastPoint = next.point.clone();
          end = next.point.clone();
          enemyHit = { enemy: next.enemy };
          if (this.stats.lifesteal > 0) {
            this.hp = Math.min(this.stats.maxHp, this.hp + nextDmg * this.stats.lifesteal);
          }
          if (!next.enemy?.alive) continue;
          break;
        }
      } else if (target.type === "boss") {
        this.boss.damage(damage, { part, point: target.point, crit });
        killed = !this.boss.alive;
        enemyHit = { boss: true };
        this.ui.addFloatingText?.(target.point, String(Math.round(damage)), {
          color: head || crit ? "gold" : "cream",
          crit: head || crit,
        });
        this.effects.blood(target.point, dir, { head, crit, boss: true });
        if (this.stats.lifesteal > 0) {
          this.hp = Math.min(this.stats.maxHp, this.hp + damage * this.stats.lifesteal);
        }
      }
      this.hits++;
      if (head) this.headshots++;
      return { enemyHit, end, part, kill: killed };
    }

    if (wall) {
      const kind = wall.type === "ground" ? "dirt" :
        (wall.box && (wall.box.w > 2 || wall.box.d > 2) ? "stone" : "wood");
      this.effects.impact(wall.point, wall.normal, kind, { dir });
      end = wall.point.clone();
    }
    return { enemyHit, end, part: "none", kill: false };
  }

  _explosiveRound(point, level, baseDamage, primary) {
    // `explosive` is an additive blast radius in metres (see upgrades.js).
    const radius = 1.3 + level;
    const damage = baseDamage * (0.3 + level * 0.16);
    this.effects.explosion(point, { radius, color: 0xff7a2a, smoke: 0.4 });
    this.enemies.explosion(point, radius, damage, { source: "explosive" });
    if (this.bossActive && this.boss.alive && this.boss.position.distanceTo(point) < radius + 2.2) {
      this.boss.damage(damage * 0.55, { part: "body", point, crit: false });
    }
    this._shake(0.14);
    this.audioFX?.boom?.();
  }

  _onMelee({ origin, dir }) {
    this.caudio.melee();
    const range = 2.5;
    const damage = 36 * this.stats.damage;
    let hit = false;
    for (const enemy of this.enemies.enemies) {
      if (!enemy?.alive || enemy.dying) continue;
      TEMP.subVectors(enemy.position, origin);
      TEMP.y = 0;
      const d = TEMP.length();
      if (d > range + enemy.radius) continue;
      if (d > 0.01) TEMP.multiplyScalar(1 / d);
      if (TEMP.dot(dir) < 0.28) continue;
      this.enemies.damage(enemy, damage, {
        part: "body",
        point: enemy.position.clone().setY(enemy.height * 0.6),
        dir,
        source: "melee",
      });
      hit = true;
    }
    if (this.bossActive && this.boss.alive) {
      TEMP.subVectors(this.boss.position, origin);
      TEMP.y = 0;
      if (TEMP.length() < range + 2) {
        this.boss.damage(damage * 0.55, { part: "body", crit: false });
        hit = true;
      }
    }
    if (hit) {
      this.ui.hitmarker?.({ crit: false, kill: false });
      this._shake(0.2);
    } else {
      this.caudio.hit(false);
    }
  }

  _onGrenade({ from, dir }) {
    if (this.grenades.length >= 6) return;
    this.caudio.grenadeThrow();
    const mesh = new THREE.Mesh(this.grenadeGeometry, this.grenadeMaterial);
    mesh.position.copy(from);
    mesh.castShadow = false;
    this.scene.add(mesh);
    const velocity = dir.clone().multiplyScalar(11);
    velocity.y = 5.2;
    this.grenades.push({
      mesh,
      vel: velocity,
      fuse: 1.7,
      spin: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8),
      trail: 0,
    });
  }

  _updateGrenades(dt) {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i];
      g.fuse -= dt;
      g.vel.y -= 19 * dt;
      g.mesh.position.addScaledVector(g.vel, dt);
      g.mesh.rotation.x += g.spin.x * dt;
      g.mesh.rotation.y += g.spin.y * dt;
      g.mesh.rotation.z += g.spin.z * dt;
      if (g.mesh.position.y < 0.14) {
        g.mesh.position.y = 0.14;
        if (g.vel.y < 0) {
          g.vel.y *= -0.42;
          g.vel.x *= 0.72;
          g.vel.z *= 0.72;
          if (Math.abs(g.vel.y) < 0.8) g.vel.y = 0;
        }
      }
      g.trail -= dt;
      if (g.trail <= 0) {
        g.trail = 0.09;
        this.effects.impact(g.mesh.position, new THREE.Vector3(0, 1, 0), "metal", { amount: 2, small: true });
      }
      if (g.fuse <= 0 || g.mesh.position.length() > 90) {
        this._explodeGrenade(g.mesh.position.clone());
        this._removeGrenade(g);
        this.grenades.splice(i, 1);
      }
    }
  }

  _explodeGrenade(pos) {
    const radius = 4.8;
    const damage = 125 * this.stats.damage;
    this.effects.explosion(pos, { radius, color: 0xff8a3a, smoke: 1, shockwave: true });
    this.caudio.explosion(1.4);
    this.enemies.explosion(pos, radius, damage, { source: "grenade" });
    if (this.bossActive && this.boss.alive && this.boss.position.distanceTo(pos) < radius + 2) {
      this.boss.damage(damage * 0.8, { part: "body", crit: false });
    }
    const dist = this.player.position.distanceTo(pos);
    if (dist < radius && this.invuln <= 0) {
      const falloff = 1 - dist / radius;
      this._damagePlayer(26 * falloff + 6, pos, "grenade", { ignoreArmor: false });
    }
    this._shake(0.8);
    this._flash(0.25);
  }

  _removeGrenade(g) {
    this.scene.remove(g.mesh);
  }

  _damagePlayer(amount, sourcePos, kind, opts = {}) {
    if (!this.active || this.over || this.paused || this.introOpen || this.upgradeOpen) return;
    if (this.invuln > 0) return;
    if (amount <= 0) return;
    this.invuln = 0.55;
    this.damageTimer = 5.0;
    let incoming = amount;
    if (this.armor > 0 && !opts.ignoreArmor) {
      const absorbed = Math.min(this.armor, incoming * 0.70);
      this.armor -= absorbed;
      incoming -= absorbed;
    }
    this.hp = Math.max(0, this.hp - incoming);
    this._shake(0.42 + Math.min(0.5, amount / 60));
    this._flash(0.1);
    this.caudio.hurt();
    this.uiFlash = Math.max(this.uiFlash, 0.35 + Math.min(0.35, amount / 80));
    this.ui.damage?.(sourcePos || this.player.position, this.camera);
    this.ui.update(this._buildView());
    if (this.hp <= 0) this._gameOver();
  }

  _onKill(enemy, info = {}) {
    if (!enemy) return;
    const headshot = !!info.headshot;
    this.kills++;
    this.combo = Math.min(9, this.combo + 1);
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.comboTimer = this.stats.comboWindow;
    const elite = enemy.elite ? 1.8 : 1;
    const gain = Math.round((enemy.stats?.score || 100) * elite * this.combo * this.stats.score);
    this.score += gain;
    this.caudio.kill(headshot);
    this.ui.hitmarker?.({ crit: headshot, kill: true });
    this.ui.addFloatingText?.(
      enemy.position.clone().setY(enemy.height + 0.5),
      `+${gain}`,
      { color: headshot ? "gold" : "cream", crit: headshot },
    );
    this.ui.killfeed?.(
      `${this._kindName(enemy.kind)}${enemy.elite ? this._L(" · 精英", " · ELITE") : ""}`,
      { icon: headshot ? "◎" : "✕", tone: headshot ? "crit" : (enemy.elite ? "elite" : "normal") },
    );
    this._spawnDrops(enemy);
    this.ui.update(this._buildView());
    this._updateHealthState();
  }

  _spawnDrops(enemy) {
    const pos = enemy.position.clone();
    pos.x += (Math.random() - 0.5) * 0.5;
    pos.z += (Math.random() - 0.5) * 0.5;
    const elite = !!enemy.elite;
    if (elite || Math.random() < 0.42) this.pickups.spawn(pos, "ammo", { value: 0.42 });
    if (elite || Math.random() < 0.18) this.pickups.spawn(pos, "health", { value: 36 });
    if (Math.random() < 0.14) this.pickups.spawn(pos, "armor", { value: 25 });
    if (Math.random() < 0.08) this.pickups.spawn(pos, "grenade", { value: 1 });
  }

  _onPickup({ kind, value }) {
    if (kind === "health") {
      this.hp = Math.min(this.stats.maxHp, this.hp + (value || 35));
    } else if (kind === "armor") {
      this.armor = Math.min(this.stats.armorMax, this.armor + (value || 25));
    } else if (kind === "ammo") {
      const def = this.weapons.def;
      const rounds = Math.max(1, Math.round((def?.reserve || 100) * (value ?? 0.32)));
      this.weapons.addReserve?.(def?.id || "current", rounds);
    } else if (kind === "grenade") {
      if (this.weapons.addGrenade) this.weapons.addGrenade(value || 1);
      else this.weapons.refill?.({ mag: false, reserve: false, grenade: true });
    }
    // PickupManager already plays the pickup cue; do not double it here.
    this._updateHealthState();
    this.ui.update(this._buildView());
  }

  _updateHealthState() {
    this.caudio?.lowHealth?.(this.hp / this.stats.maxHp < 0.3);
  }

  /* ------------------------------------------------------------------ */
  /*  boss                                                               */
  /* ------------------------------------------------------------------ */

  _summonAdds(count) {
    if (!this.active) return;
    const kinds = ["stalker", "guard"];
    this.enemies.spawnWave({
      wave: this.wave,
      count: Math.max(1, count | 0),
      kinds,
      center: this.boss.position.clone(),
      radius: 7,
      interval: 0.45,
      hpScale: 1 + Math.max(0, this.wave - 5) * 0.07,
      damageScale: 1 + Math.max(0, this.wave - 5) * 0.04,
      speedScale: 1.05,
    });
    this.ui.banner({
      kicker: this._L("年兽", "THE NIAN"),
      title: this._L("唤影", "SUMMONS"),
      subtitle: this._L("竹林在替它呼吸", "The bamboo breathes for it."),
      tone: "boss",
      duration: 1.8,
    });
  }

  _onBossPhase(phase) {
    this._shake(0.55);
    this.ui.banner({
      kicker: this._L("年兽", "THE NIAN"),
      title: this._L("狂 暴", "ENRAGED"),
      subtitle: this._L("岁火被它吞进肚里", "It has swallowed the ember."),
      tone: "boss",
      duration: 2.2,
    });
  }

  _onBossDefeat() {
    this.bossActive = false;
    this.bossDefeated = true;
    this.bossHideTimer = 2.8;
    this.bossKills++;
    this.quest?.addEntry?.("nian");
    const bonus = Math.round((4200 + this.wave * 350) * this.stats.score);
    this.score += bonus;
    this.hp = Math.min(this.stats.maxHp, this.hp + 60);
    this.armor = Math.min(this.stats.armorMax, this.armor + 40);
    this.ui.setBoss?.(null);
    this.ui.banner({
      kicker: this._L("年兽", "THE NIAN"),
      title: this._L("岁火未熄", "THE EMBER HOLDS"),
      subtitle: this._L(`+${bonus} 分`, `+${bonus} score`),
      tone: "boss",
      duration: 3.2,
    });
    const pos = this.boss.position.clone();
    for (let i = 0; i < 4; i++) {
      TEMP.set(pos.x + (Math.random() - 0.5) * 4, 0, pos.z + (Math.random() - 0.5) * 4);
      this.pickups.spawn(TEMP, i === 0 ? "health" : i === 1 ? "armor" : "ammo", {
        value: i === 0 ? 60 : i === 1 ? 45 : 0.6,
      });
    }
    this.effects.explosion(pos.clone().setY(1.5), { radius: 6, color: 0xffc46a, smoke: 1.2, shockwave: true });
    this._shake(1);
    this._flash(0.4);
    this._commitRecord();
    // The Nian is the finale of the night. Give the death effects a moment,
    // then end the run with the victory summary instead of rolling wave 6.
    this.victoryPending = true;
    this.victoryTimer = 2.6;
  }

  _victory() {
    if (!this.active || this.over) return;
    this.victoryPending = false;
    this.victoryTimer = 0;
    this.over = true;
    this.phase = "victory";
    this.paused = false;
    this.upgradeOpen = false;
    this.ui.hideUpgrade?.();
    this.ui.hideGameOver?.();
    this.ui.setBoss?.(null);
    this.caudio.setMusic(false);
    this.caudio.victory();
    this.weapons.stopFire?.();
    this.weapons.aim?.(false);
    this.weapons.setVisible?.(false);
    this.enemies.clear();
    this.boss.clear?.();
    this.pickups.clear();
    this.effects.clear();
    this.cb.setTime?.("dawn");
    document.body.classList.add("combat-over");
    this.cb.exitPointerLock?.();
    const prevBest = this.record.bestScore;
    const finalScore = Math.round(this.score);
    this._commitRecord(true);
    this.ui.showVictory(this._runStats(), {
      highScore: Math.max(prevBest, finalScore),
      newBest: finalScore > prevBest && finalScore > 0,
    });
  }

  /* ------------------------------------------------------------------ */
  /*  game over / record                                                 */
  /* ------------------------------------------------------------------ */

  _gameOver() {
    if (this.over) return;
    this.over = true;
    this.phase = "gameover";
    this.paused = false;
    this.upgradeOpen = false;
    this.weapons.stopFire?.();
    this.weapons.aim?.(false);
    this.weapons.setVisible?.(false);
    this.caudio.lowHealth(false);
    this.caudio.gameOver();
    this.caudio.setMusic(false);
    this.effects.blood(this.camera.position.clone().addScaledVector(this.player.forward, 1.2), this.player.forward, {});
    this._shake(0.8);
    this._flash(0.35);
    this.cb.exitPointerLock?.();
    document.body.classList.add("combat-over");
    const prevBest = this.record.bestScore;
    const finalScore = Math.round(this.score);
    this._commitRecord(true);
    const stats = this._runStats();
    this.ui.showGameOver(stats, {
      highScore: Math.max(prevBest, finalScore),
      newBest: finalScore > prevBest && finalScore > 0,
    });
  }

  _runStats() {
    return {
      wave: this.wave,
      kills: this.kills,
      headshots: this.headshots,
      accuracy: this.shots > 0 ? this.hits / this.shots : 0,
      score: Math.round(this.score),
      bestCombo: this.bestCombo,
      time: this.runTime,
      bossKills: this.bossKills,
      highScore: this.record.bestScore,
      bestWave: this.record.bestWave,
    };
  }

  _commitRecord(final = false) {
    const score = Math.round(this.score);
    if (score > this.record.bestScore) this.record.bestScore = score;
    if (this.wave > this.record.bestWave) this.record.bestWave = this.wave;
    if (final) {
      this.record.totalKills += this.kills;
      this.record.bossKills += this.bossKills;
      this.record.runs += 1;
    }
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.record));
    } catch {
      // storage can be unavailable in private mode
    }
  }

  /* ------------------------------------------------------------------ */
  /*  actions / view                                                     */
  /* ------------------------------------------------------------------ */

  _shake(v) { this.cb.onShake?.(v); }
  _flash(v) { this.cb.onFlash?.(v); }
  _toast(text, seconds = 2.4) { this.ui.toast?.(text, seconds); }

  _buildView() {
    const w = this.weapons.view || {};
    const maxHp = this.stats.maxHp;
    const bossVisible = this.bossActive && this.boss.ready && this.boss.alive;
    return {
      hp: Math.max(0, Math.ceil(this.hp)),
      maxHp,
      armor: Math.max(0, Math.ceil(this.armor)),
      maxArmor: this.stats.armorMax,
      ammo: w.ammo ?? 0,
      reserve: w.reserve ?? 0,
      mag: w.mag ?? 0,
      reloading: !!w.reloading,
      reloadProgress: w.reloadProgress ?? 0,
      weaponId: w.id,
      weaponName: w.name?.[this._lang] || w.name?.en || "",
      weaponIcon: w.icon || "",
      weaponIndex: this.weapons.index ?? 0,
      weapons: WEAPONS.map((def, i) => ({
        id: def.id,
        name: def.name?.[this._lang] || def.name?.en || def.id,
        icon: def.icon,
        active: i === this.weapons.index,
      })),
      aiming: w.aiming || this.aiming,
      spread: clamp((w.spread ?? 0.02) / 0.075, 0, 1),
      sprinting: (this.player.keys.has("ShiftLeft") || this.player.keys.has("ShiftRight") || this.player.touchSprint) && !this.aiming && !this.over,
      crouching: this.crouchBlend > 0.4,
      wave: this.wave,
      phase: this.upgradeOpen ? "upgrade" : (this.bossActive ? "boss" : this.phase),
      enemiesLeft: this.enemyCount,
      waveTimer: Math.max(0, this.nextWaveTimer),
      score: Math.round(this.score),
      bestScore: Math.max(this.record.bestScore, Math.round(this.score)),
      combo: this.combo,
      comboTimer: this.stats.comboWindow > 0 ? clamp(this.comboTimer / this.stats.comboWindow, 0, 1) : 0,
      kills: this.kills,
      headshots: this.headshots,
      accuracy: this.shots > 0 ? this.hits / this.shots : 0,
      grenades: w.grenade ?? 0,
      grenadeMax: w.grenadeMax ?? 2,
      dashCd: this.dashCdMax > 0 ? clamp(this.dashCd / this.dashCdMax, 0, 1) : 0,
      lowHealth: this.hp / maxHp < 0.3,
      flash: this.uiFlash,
      boss: bossVisible ? {
        name: this._L("年兽 · 岁火", "NIAN · EMBER"),
        hp: this.boss.hp,
        maxHp: this.boss.maxHp,
        phase: this.boss.phase,
      } : null,
      highScore: this.record.bestScore,
      bestWave: this.record.bestWave,
      waveNumberCn: this.wave <= 10 ? CN_NUM[this.wave] : String(this.wave),
      intermission: this.phase === "intermission",
      paused: this.paused,
    };
  }

  /* ------------------------------------------------------------------ */
  /*  preload / debug                                                    */
  /* ------------------------------------------------------------------ */

  preload() {
    if (this._preloaded) return;
    this._preloaded = true;
    this.boss.load().catch((err) => console.warn("[combat] boss preload", err));
  }

  debugSpawn(kind = "stalker", count = 3) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      this.enemies.spawn(kind, {
        x: this.player.position.x + Math.cos(a) * 9,
        z: this.player.position.z + Math.sin(a) * 9,
      }, { wave: Math.max(1, this.wave), hpScale: 1, damageScale: 1, speedScale: 1 });
    }
  }

  debugClearWave() {
    this.enemies.clear();
    this.enemies.clearSpawnQueue?.();
    this.boss.clear?.();
    this.bossActive = false;
    this.bossPending = false;
    this.bossDefeated = false;
    this.waveCleanTimer = 1;
  }

  debugSkipIntermission() {
    if (this.phase === "intermission") this.nextWaveTimer = 0.01;
    if (this.upgradePending) this.upgradeDelay = 0.01;
  }

  debugStartBoss() {
    // Jump to the next actual boss wave (5, 10, 15...), not merely wave + 1.
    const nextBoss = Math.max(5, Math.ceil((this.wave + 1) / 5) * 5);
    this.wave = nextBoss - 1;
    this.phase = "combat";
    this.enemies.clear?.();
    this.enemies.clearSpawnQueue?.();
    this._beginWave();
  }

  debugState() {
    return {
      active: this.active,
      phase: this.phase,
      wave: this.wave,
      hp: this.hp,
      armor: this.armor,
      score: this.score,
      kills: this.kills,
      enemies: this.enemies.aliveCount,
      spawns: this.enemies.spawnsRemaining,
      boss: this.bossActive,
      bossHp: this.boss.hp,
      upgradeOpen: this.upgradeOpen,
      blocked: this.blocksGameplay,
      over: this.over,
    };
  }

  dispose() {
    this._resetSession();
    document.removeEventListener("mousedown", this._mouseDown);
    document.removeEventListener("mouseup", this._mouseUp);
    document.removeEventListener("contextmenu", this._contextMenu);
    document.removeEventListener("wheel", this._wheel);
    document.removeEventListener("pointerlockchange", this._plc);
    document.removeEventListener("combat-touch-action", this._touchAction);
    this.arena.dispose?.();
    this.effects.dispose?.();
    this.pickups.dispose?.();
    this.enemies.dispose?.();
    this.boss.dispose?.();
    this.weapons.dispose?.();
    this.ui.dispose?.();
    this.caudio.dispose?.();
    this.grenadeGeometry.dispose();
    this.grenadeMaterial.dispose();
  }
}
