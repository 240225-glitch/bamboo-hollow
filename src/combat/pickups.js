import * as THREE from "three";

/* ------------------------------------------------------------------ */
/*  Ember Watch pickups                                                */
/*                                                                     */
/*  Four small, hand-built ink-wash objects that read at night:        */
/*    health  folded vermillion talisman with a black 「愈」             */
/*    armor   jade ring with a brass fitting                            */
/*    ammo    banded bamboo box labelled 「弹」                          */
/*    grenade red gourd with a hemp cord and brass stopper              */
/*                                                                     */
/*  All bodies share textures/geometries/materials. Only the halo      */
/*  sprite material is per-pickup because its opacity has to blink     */
/*  independently.                                                     */
/* ------------------------------------------------------------------ */

const HOVER_HEIGHT = 0.55;
const BOB_AMPLITUDE = 0.052;
const MAGNET_RADIUS = 1.8;
const COLLECT_RADIUS = 0.8;
const DEFAULT_LIFE = 24;
const BLINK_TIME = 4;
const POP_TIME = 0.25;
const MAX_ACTIVE = 24;

const KIND_ORDER = ["health", "armor", "ammo", "grenade"];

/** Default pickup values. Ammo is a fraction of the weapon's reserve. */
const KIND_VALUES = Object.freeze({
  health: 35,
  armor: 25,
  ammo: 0.35,
  grenade: 1,
});

/**
 * Art/feel parameters per kind. `glow` is used for the additive halo and
 * the optional collect impact. `haloBase` is deliberately modest: the
 * emissive bodies must remain the subject, not a blob of light.
 */
const KIND_STYLE = Object.freeze({
  health: {
    glow: 0xffe3ae,
    spin: 0.58,
    bob: 1.45,
    tilt: 0.08,
    tiltSpeed: 0.85,
    haloSize: 1.22,
    haloBase: 0.34,
    shadowSize: 0.3,
  },
  armor: {
    glow: 0x8fd49d,
    spin: 0.9,
    bob: 1.32,
    tilt: 0.05,
    tiltSpeed: 1.1,
    haloSize: 1.16,
    haloBase: 0.38,
    shadowSize: 0.34,
  },
  ammo: {
    glow: 0xffbe63,
    spin: 0.62,
    bob: 1.6,
    tilt: 0.045,
    tiltSpeed: 1.35,
    haloSize: 1.1,
    haloBase: 0.33,
    shadowSize: 0.38,
  },
  grenade: {
    glow: 0xff7a2a,
    spin: 0.72,
    bob: 1.5,
    tilt: 0.07,
    tiltSpeed: 1.0,
    haloSize: 1.2,
    haloBase: 0.4,
    shadowSize: 0.32,
  },
});

/** Reused for effects.impact; the vector is never mutated. */
const UP = new THREE.Vector3(0, 1, 0);

/* ------------------------------------------------------------------ */
/*  canvas textures                                                    */
/* ------------------------------------------------------------------ */

function canvasTexture(size, draw, { srgb = true } = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  draw(ctx, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** 128² vermillion talisman with an ink-brush 「愈」. */
function makeTalismanTexture() {
  return canvasTexture(128, (ctx, s) => {
    // aged cream paper edge
    ctx.fillStyle = "#e7d8b4";
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 150; i++) {
      const v = Math.random();
      ctx.fillStyle = v > 0.5
        ? `rgba(120,95,55,${0.025 + Math.random() * 0.04})`
        : `rgba(255,246,220,${0.03 + Math.random() * 0.05})`;
      ctx.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 1);
    }

    // vermillion field, slightly darker at the bottom
    const grad = ctx.createLinearGradient(0, 0, s, s);
    grad.addColorStop(0, "#c33a2c");
    grad.addColorStop(0.55, "#aa2f25");
    grad.addColorStop(1, "#8d241d");
    ctx.fillStyle = grad;
    ctx.fillRect(7, 7, s - 14, s - 14);

    // ink-wash mottling and a few dry-brush streaks
    for (let i = 0; i < 34; i++) {
      ctx.fillStyle = `rgba(60,12,8,${0.02 + Math.random() * 0.06})`;
      ctx.fillRect(8 + Math.random() * (s - 16), 8 + Math.random() * (s - 16),
        2 + Math.random() * 12, 1 + Math.random() * 2);
    }
    for (let i = 0; i < 8; i++) {
      ctx.strokeStyle = `rgba(245,225,190,${0.04 + Math.random() * 0.05})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      const x = 12 + Math.random() * (s - 24);
      ctx.moveTo(x, 10);
      ctx.lineTo(x + (Math.random() - 0.5) * 8, s - 10);
      ctx.stroke();
    }

    // hairline cream border
    ctx.strokeStyle = "rgba(244,226,188,.62)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(10.5, 10.5, s - 21, s - 21);

    // faint brush circle behind the character
    ctx.strokeStyle = "rgba(24,14,8,.25)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(64, 60, 33, 0.18, Math.PI * 2 - 0.08);
    ctx.stroke();

    // the glyph
    ctx.fillStyle = "#171008";
    ctx.font = "bold 76px 'Songti SC','STSong','Noto Serif SC',serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("愈", 64, 60);

    // small cream seal, so the vermillion panel does not read as a flat card
    ctx.fillStyle = "rgba(238,222,184,.92)";
    ctx.fillRect(84, 91, 23, 19);
    ctx.fillStyle = "#a72c23";
    ctx.font = "bold 12px 'Songti SC','STSong',serif";
    ctx.fillText("岁", 95.5, 101.5);

    // worn bottom corner
    ctx.fillStyle = "rgba(34,16,10,.28)";
    ctx.beginPath();
    ctx.moveTo(10, s - 10);
    ctx.lineTo(28, s - 10);
    ctx.lineTo(10, s - 27);
    ctx.closePath();
    ctx.fill();
  });
}

/** 128² paper label with a heavy ink 「弹」 and a red seal. */
function makeAmmoLabelTexture() {
  return canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = "#efe2c2";
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 130; i++) {
      ctx.fillStyle = Math.random() > 0.5
        ? "rgba(112,85,48,.05)"
        : "rgba(255,250,229,.09)";
      ctx.fillRect(Math.random() * s, Math.random() * s, 1 + Math.random() * 2, 1);
    }
    ctx.strokeStyle = "rgba(92,63,32,.38)";
    ctx.lineWidth = 2;
    ctx.strokeRect(5, 5, s - 10, s - 10);
    ctx.strokeStyle = "rgba(171,47,38,.5)";
    ctx.lineWidth = 1;
    ctx.strokeRect(9.5, 9.5, s - 19, s - 19);

    ctx.fillStyle = "#21150c";
    ctx.font = "bold 78px 'Songti SC','STSong','Noto Serif SC',serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("弹", 64, 63);

    ctx.fillStyle = "#b5342a";
    ctx.fillRect(88, 90, 23, 19);
    ctx.fillStyle = "#f2e6cc";
    ctx.font = "bold 11px 'Songti SC','STSong',serif";
    ctx.fillText("竹", 99.5, 100.5);

    // grubby lower edge
    ctx.fillStyle = "rgba(92,63,32,.16)";
    ctx.fillRect(5, s - 12, s - 10, 7);
  });
}

/** 128² cloudy jade for the ring. */
function makeJadeTexture() {
  return canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = "#4d7c55";
    ctx.fillRect(0, 0, s, s);
    const clouds = [
      [64, 52, 60, "#669566"],
      [36, 92, 42, "#76a56f"],
      [98, 30, 38, "#3f6749"],
      [16, 58, 30, "#88b27c"],
    ];
    for (const [x, y, r, color] of clouds) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, color);
      g.addColorStop(1, "rgba(77,124,85,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    }
    // pale stone veining
    for (let i = 0; i < 7; i++) {
      ctx.strokeStyle = `rgba(202,220,184,${0.08 + Math.random() * 0.09})`;
      ctx.lineWidth = 0.7 + Math.random() * 1.1;
      ctx.beginPath();
      let x = Math.random() * s;
      let y = Math.random() * s;
      ctx.moveTo(x, y);
      for (let k = 0; k < 3; k++) {
        x += (Math.random() - 0.5) * 36;
        y += (Math.random() - 0.5) * 30;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // dark inclusions and a soft polish bloom
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = `rgba(24,46,30,${0.04 + Math.random() * 0.09})`;
      ctx.beginPath();
      ctx.ellipse(Math.random() * s, Math.random() * s,
        1 + Math.random() * 7, 0.7 + Math.random() * 3, Math.random(), 0, Math.PI * 2);
      ctx.fill();
    }
    const bloom = ctx.createRadialGradient(80, 36, 0, 80, 36, 52);
    bloom.addColorStop(0, "rgba(224,240,204,.14)");
    bloom.addColorStop(1, "rgba(224,240,204,0)");
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, s, s);
  });
}

/** 128² woven bamboo used by the ammo box. */
function makeBambooTexture() {
  return canvasTexture(128, (ctx, s) => {
    ctx.fillStyle = "#8b8550";
    ctx.fillRect(0, 0, s, s);
    const columns = [
      { x: 0, w: 44, light: "#b8a96b", dark: "#827b49" },
      { x: 44, w: 40, light: "#a89f60", dark: "#777446" },
      { x: 84, w: 44, light: "#c2ae70", dark: "#8a7e48" },
    ];
    for (const col of columns) {
      const grad = ctx.createLinearGradient(col.x, 0, col.x + col.w, 0);
      grad.addColorStop(0, col.dark);
      grad.addColorStop(0.28, col.light);
      grad.addColorStop(0.55, col.light);
      grad.addColorStop(1, col.dark);
      ctx.fillStyle = grad;
      ctx.fillRect(col.x, 0, col.w, s);
      ctx.fillStyle = "rgba(38,34,18,.4)";
      ctx.fillRect(col.x, 0, 1.5, s);
      // nodes
      for (const y of [33, 91]) {
        ctx.fillStyle = "rgba(54,45,22,.46)";
        ctx.fillRect(col.x + 2, y, col.w - 4, 3);
        ctx.fillStyle = "rgba(222,204,148,.28)";
        ctx.fillRect(col.x + 2, y - 2, col.w - 4, 1.5);
      }
    }
    // vertical fibres and age spots
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(42,36,18,${0.03 + Math.random() * 0.08})`;
      ctx.fillRect(2 + Math.random() * (s - 4), Math.random() * s, 1, 2 + Math.random() * 9);
    }
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = `rgba(116,78,35,${0.04 + Math.random() * 0.08})`;
      ctx.beginPath();
      ctx.ellipse(Math.random() * s, Math.random() * s,
        1 + Math.random() * 4, 1 + Math.random() * 2, Math.random(), 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** Soft radial glow with a very faint four-point star. */
function makeGlowTexture() {
  return canvasTexture(128, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    const c = s * 0.5;
    const g = ctx.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.16, "rgba(255,248,223,.86)");
    g.addColorStop(0.42, "rgba(255,231,183,.3)");
    g.addColorStop(0.72, "rgba(255,211,144,.07)");
    g.addColorStop(1, "rgba(255,200,120,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);

    ctx.save();
    ctx.translate(c, c);
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      const ray = ctx.createLinearGradient(0, 0, 0, -c * 0.92);
      ray.addColorStop(0, "rgba(255,255,255,.32)");
      ray.addColorStop(0.35, "rgba(255,246,216,.11)");
      ray.addColorStop(1, "rgba(255,230,180,0)");
      ctx.fillStyle = ray;
      ctx.beginPath();
      ctx.moveTo(-1.4, 0);
      ctx.lineTo(0, -c * 0.92);
      ctx.lineTo(1.4, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  });
}

/** 64² soft contact shadow. */
function makeShadowTexture() {
  return canvasTexture(64, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    const c = s * 0.5;
    const g = ctx.createRadialGradient(c, c, 0, c, c, c);
    g.addColorStop(0, "rgba(0,0,0,.52)");
    g.addColorStop(0.48, "rgba(0,0,0,.34)");
    g.addColorStop(0.78, "rgba(0,0,0,.1)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  }, { srgb: false });
}

/* ------------------------------------------------------------------ */
/*  geometries                                                         */
/* ------------------------------------------------------------------ */

/** Plane with a shallow accordion fold and a little paper curl. */
function makeTalismanGeometry() {
  const geo = new THREE.PlaneGeometry(0.36, 0.5, 10, 8);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const u = x / 0.36 + 0.5;
    const fold = Math.sin(u * Math.PI * 4) * 0.018;
    const curl = Math.sin((y + 0.25) * 9) * 0.006;
    pos.setZ(i, fold + curl);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/** Low-poly gourd silhouette: fat belly, pinched waist, small top bulb. */
function makeGourdGeometry() {
  const profile = [
    [0.001, -0.16],
    [0.072, -0.16],
    [0.132, -0.125],
    [0.162, -0.06],
    [0.154, 0.006],
    [0.11, 0.041],
    [0.077, 0.058],
    [0.074, 0.081],
    [0.102, 0.116],
    [0.106, 0.158],
    [0.082, 0.204],
    [0.052, 0.234],
    [0.044, 0.25],
    [0.001, 0.25],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  return new THREE.LatheGeometry(profile, 12);
}

/* ------------------------------------------------------------------ */
/*  PickupManager                                                      */
/* ------------------------------------------------------------------ */

export class PickupManager {
  /**
   * @param {object} opts
   * @param {THREE.Scene} opts.scene            world scene
   * @param {{position: THREE.Vector3}|null} opts.player  feet position
   * @param {object|null} opts.effects          CombatEffects (optional)
   * @param {object|null} opts.audio            CombatAudio (optional)
   * @param {(payload:{kind:string,value:number})=>void} [opts.onCollect]
   */
  constructor({ scene, player = null, effects = null, audio = null, onCollect = null } = {}) {
    this.scene = scene;
    this.player = player;
    this.effects = effects;
    this.audio = audio;
    this.onCollect = typeof onCollect === "function" ? onCollect : null;

    this._items = [];
    this._pools = { health: [], armor: [], ammo: [], grenade: [] };
    this._clock = 0;
    this._disposed = false;
    this._fxPoint = new THREE.Vector3();

    this._textures = {};
    this._materials = {};
    this._geometries = {};
    this._initResources();
  }

  /**
   * Return the closest live pickup within `radius` of the player, or null.
   * Used by the E interact key; collection itself is usually automatic.
   * @param {number} radius
   * @returns {object|null}
   */
  nearest(radius = 2.4) {
    const p = this.player?.position;
    if (!p || !this._items.length) return null;
    const r2 = Math.max(0.2, Number(radius) || 2.4) ** 2;
    let best = null;
    let bestD = r2;
    for (const item of this._items) {
      if (!item.active || item.collected) continue;
      const dx = item.root.position.x - p.x;
      const dz = item.root.position.z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD) { bestD = d2; best = item; }
    }
    return best;
  }

  /**
   * Manually collect a pickup returned by nearest(). Safe to call twice.
   * @param {object|null} item
   * @returns {boolean}
   */
  collect(item) {
    if (!item || !item.active || item.collected) return false;
    this._collect(item);
    return true;
  }

  /**
   * Spawn a pickup at a ground position. If more than 24 are live, the
   * oldest active pickup is silently retired first.
   *
   * @param {THREE.Vector3|{x:number,z:number}} position ground x/z; height is snapped to world y = 0
   * @param {"health"|"armor"|"ammo"|"grenade"} kind
   * @param {{value?:number, life?:number}} [opts]
   */
  spawn(position, kind, { value, life = DEFAULT_LIFE } = {}) {
    if (this._disposed) return;
    const style = KIND_STYLE[kind];
    if (!style) return;

    while (this._items.length >= MAX_ACTIVE) {
      this._despawn(this._items[0]);
    }

    const px = Number.isFinite(position?.x) ? position.x : 0;
    const pz = Number.isFinite(position?.z) ? position.z : 0;
    const groundY = 0; // the courtyard's walkable ground is flat at y = 0

    const rig = this._pools[kind].pop() || this._createRig(kind);
    const useLife = Number.isFinite(life) && life > 0 ? life : DEFAULT_LIFE;

    rig.root.position.set(px, groundY, pz);
    rig.root.visible = true;
    rig.visual.position.set(0, HOVER_HEIGHT, 0);
    rig.visual.scale.setScalar(0.001);
    rig.model.rotation.set(0, 0, 0);
    rig.model.visible = true;
    rig.halo.scale.setScalar(style.haloSize);
    rig.haloMat.opacity = style.haloBase;
    rig.shadow.scale.setScalar(0.001);
    rig.shadow.visible = true;

    rig.kind = kind;
    rig.value = Number.isFinite(value) ? value : KIND_VALUES[kind];
    rig.life = useLife;
    rig.age = 0;
    rig.phase = Math.random() * Math.PI * 2;
    rig.spin0 = Math.random() * Math.PI * 2;
    rig.spinSpeed = style.spin * (0.9 + Math.random() * 0.2);
    rig.bobSpeed = style.bob * (0.92 + Math.random() * 0.16);
    rig.tiltAmp = style.tilt;
    rig.tiltSpeed = style.tiltSpeed;
    rig.haloSize = style.haloSize;
    rig.haloBase = style.haloBase;
    rig.shadowSize = style.shadowSize;
    rig.magnet = false;
    rig.offset.set(0, 0, 0);
    rig.collected = false;
    rig.active = true;

    this.scene.add(rig.root);
    this._items.push(rig);

    if (this.effects && typeof this.effects.spawnPulse === "function") {
      this._fxPoint.set(px, groundY + 0.02, pz);
      this.effects.spawnPulse(this._fxPoint, {
        radius: 0.48,
        color: style.glow,
        duration: 0.38,
        opacity: 0.28,
      });
    }
  }

  /**
   * Animate, magnet and expire pickups. `onCollect` fires at most once per
   * pickup, after it leaves the active set and before its pooled rig can be
   * reused by a later spawn.
   *
   * @param {number} dt seconds
   * @param {number} [time] accumulated world time
   */
  update(dt, time) {
    if (this._disposed) return;
    if (!(dt > 0)) return;

    this._clock += dt;
    const now = Number.isFinite(time) ? time : this._clock;

    const player = this.player;
    const hasPlayer = !!(player && player.position && Number.isFinite(player.position.x));
    const px = hasPlayer ? player.position.x : 0;
    const py = hasPlayer ? (Number.isFinite(player.position.y) ? player.position.y : 0) : 0;
    const pz = hasPlayer ? player.position.z : 0;
    const targetY = py + HOVER_HEIGHT;
    const magnetSq = MAGNET_RADIUS * MAGNET_RADIUS;
    const collectSq = COLLECT_RADIUS * COLLECT_RADIUS;

    // Backwards iteration keeps removals safe while callbacks may spawn or
    // clear other pickups.
    for (let i = this._items.length - 1; i >= 0; i--) {
      const item = this._items[i];
      if (!item || !item.active) continue;

      item.age += dt;
      if (item.age >= item.life) {
        this._despawn(item);
        continue;
      }

      const baseX = item.root.position.x;
      const baseY = item.root.position.y;
      const baseZ = item.root.position.z;

      // Distance from the current item position to the player's chest/hover
      // height. Including Y is what stops a pickup on the ground being
      // collected from a balcony directly above it.
      let dx = px - (baseX + item.offset.x);
      let dy = targetY - (baseY + HOVER_HEIGHT + item.offset.y);
      let dz = pz - (baseZ + item.offset.z);
      const distSq = dx * dx + dy * dy + dz * dz;

      if (hasPlayer && distSq <= magnetSq) {
        // Pull the item toward the player. Exponential smoothing is stable
        // at any frame rate and gives a quick, readable snap without a
        // spring that can overshoot through the player.
        const k = 1 - Math.exp(-dt * 11);
        item.offset.x += (px - baseX - item.offset.x) * k;
        item.offset.y += (py - baseY - item.offset.y) * k;
        item.offset.z += (pz - baseZ - item.offset.z) * k;
        item.magnet = true;
      } else {
        const k = 1 - Math.exp(-dt * 4.5);
        item.offset.x -= item.offset.x * k;
        item.offset.y -= item.offset.y * k;
        item.offset.z -= item.offset.z * k;
        item.magnet = false;
      }

      // Collect after the magnet step so a pickup can be grabbed in the
      // same frame that it enters range.
      if (hasPlayer) {
        dx = px - (baseX + item.offset.x);
        dy = targetY - (baseY + HOVER_HEIGHT + item.offset.y);
        dz = pz - (baseZ + item.offset.z);
        if (dx * dx + dy * dy + dz * dz <= collectSq) {
          this._collect(item);
          continue;
        }
      }

      const bob = Math.sin(now * item.bobSpeed + item.phase)
        * BOB_AMPLITUDE
        * (item.magnet ? 0.55 : 1);
      item.visual.position.set(
        item.offset.x,
        HOVER_HEIGHT + bob + item.offset.y,
        item.offset.z,
      );

      item.model.rotation.y = item.spin0 + now * item.spinSpeed;
      item.model.rotation.z = Math.sin(now * item.tiltSpeed + item.phase * 1.7) * item.tiltAmp;

      // Pop scale: 0 -> 1 over 0.25 s with a small overshoot.
      let pop = 1;
      if (item.age < POP_TIME) {
        const t = item.age / POP_TIME - 1;
        pop = 1 + 2.2 * t * t * t + 1.2 * t * t;
        if (pop < 0.001) pop = 0.001;
      }
      item.visual.scale.setScalar(pop);
      item.shadow.scale.setScalar(Math.max(0.001, item.shadowSize * pop));

      // Blink the last four seconds. The body drops out but a sliver of
      // halo remains, so late pickups still read as loot rather than vanish.
      let blinkOn = true;
      const blinkStart = item.life - BLINK_TIME;
      if (item.age > blinkStart) {
        blinkOn = Math.sin((item.age - blinkStart) * 22) > -0.2;
      }
      item.model.visible = blinkOn;

      const pulse = 0.5 + 0.5 * Math.sin(now * 2.2 + item.phase);
      const magnetBoost = item.magnet ? 0.08 : 0;
      item.haloMat.opacity = (item.haloBase + pulse * 0.08 + magnetBoost)
        * (blinkOn ? 1 : 0.12);
      item.halo.scale.setScalar(item.haloSize * (0.95 + pulse * 0.06));
    }
  }

  /** Remove every live pickup without firing collection callbacks. */
  clear() {
    for (let i = this._items.length - 1; i >= 0; i--) {
      const item = this._items[i];
      if (item) this._despawn(item);
    }
    this._items.length = 0;
  }

  /** Free every geometry, material and texture owned by this manager. */
  dispose() {
    if (this._disposed) return;
    this._disposed = true;

    for (const item of this._items) this._disposeRig(item);
    this._items.length = 0;
    for (const kind of KIND_ORDER) {
      for (const rig of this._pools[kind]) this._disposeRig(rig);
      this._pools[kind].length = 0;
    }

    for (const key of Object.keys(this._geometries)) {
      this._geometries[key].dispose();
    }
    for (const key of Object.keys(this._materials)) {
      this._materials[key].dispose();
    }
    for (const key of Object.keys(this._textures)) {
      this._textures[key].dispose();
    }
    this._geometries = {};
    this._materials = {};
    this._textures = {};
  }

  /* ---------------------------------------------------------------- */
  /*  internals                                                       */
  /* ---------------------------------------------------------------- */

  _initResources() {
    this._textures.talisman = makeTalismanTexture();
    this._textures.label = makeAmmoLabelTexture();
    this._textures.bamboo = makeBambooTexture();
    this._textures.jade = makeJadeTexture();
    this._textures.glow = makeGlowTexture();
    this._textures.shadow = makeShadowTexture();

    this._materials.talisman = new THREE.MeshStandardMaterial({
      map: this._textures.talisman,
      emissive: 0xffffff,
      emissiveMap: this._textures.talisman,
      emissiveIntensity: 0.46,
      roughness: 0.92,
      metalness: 0,
      side: THREE.DoubleSide,
    });

    this._materials.label = new THREE.MeshStandardMaterial({
      map: this._textures.label,
      emissive: 0xfff0cc,
      emissiveMap: this._textures.label,
      emissiveIntensity: 0.25,
      roughness: 0.94,
      metalness: 0,
      side: THREE.FrontSide,
    });

    this._materials.bamboo = new THREE.MeshStandardMaterial({
      map: this._textures.bamboo,
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0,
      emissive: 0x2a2410,
      emissiveIntensity: 0.38,
    });

    this._materials.jade = new THREE.MeshStandardMaterial({
      map: this._textures.jade,
      color: 0xffffff,
      roughness: 0.24,
      metalness: 0.08,
      emissive: 0x1b5a38,
      emissiveIntensity: 0.62,
    });

    this._materials.brass = new THREE.MeshStandardMaterial({
      color: 0xd8b25e,
      roughness: 0.34,
      metalness: 0.68,
      emissive: 0x4a2f0b,
      emissiveIntensity: 0.5,
    });

    this._materials.gourd = new THREE.MeshStandardMaterial({
      color: 0xb5342a,
      roughness: 0.31,
      metalness: 0.04,
      emissive: 0x4a0c06,
      emissiveIntensity: 0.58,
      flatShading: true,
    });

    this._materials.cord = new THREE.MeshStandardMaterial({
      color: 0xd9c9a4,
      roughness: 0.96,
      metalness: 0,
      emissive: 0x2a2417,
      emissiveIntensity: 0.22,
    });

    this._materials.redCord = new THREE.MeshStandardMaterial({
      color: 0x98261f,
      roughness: 0.9,
      metalness: 0,
      emissive: 0x2b0503,
      emissiveIntensity: 0.4,
    });

    this._materials.wood = new THREE.MeshStandardMaterial({
      color: 0x342619,
      roughness: 0.82,
      metalness: 0,
      emissive: 0x120d07,
      emissiveIntensity: 0.3,
    });

    this._materials.shadow = new THREE.MeshBasicMaterial({
      map: this._textures.shadow,
      color: 0x000000,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      toneMapped: false,
    });

    this._geometries.talisman = makeTalismanGeometry();
    this._geometries.rod = new THREE.CylinderGeometry(0.008, 0.008, 0.405, 6);
    this._geometries.loop = new THREE.TorusGeometry(0.034, 0.006, 4, 12);
    this._geometries.bead = new THREE.SphereGeometry(0.021, 6, 5);
    this._geometries.jadeRing = new THREE.TorusGeometry(0.155, 0.045, 10, 26);
    this._geometries.brassCollar = new THREE.CylinderGeometry(0.044, 0.052, 0.07, 8);
    this._geometries.brassPin = new THREE.CylinderGeometry(0.011, 0.011, 0.13, 6);
    this._geometries.ammoBox = new THREE.BoxGeometry(0.34, 0.2, 0.24);
    this._geometries.ammoLid = new THREE.BoxGeometry(0.36, 0.045, 0.26);
    this._geometries.ammoBand = new THREE.BoxGeometry(0.355, 0.018, 0.255);
    this._geometries.ammoLabel = new THREE.PlaneGeometry(0.14, 0.16);
    this._geometries.gourd = makeGourdGeometry();
    this._geometries.gourdCord = new THREE.TorusGeometry(0.094, 0.011, 4, 18);
    this._geometries.stopper = new THREE.CylinderGeometry(0.046, 0.055, 0.06, 8);
    this._geometries.tassel = new THREE.CylinderGeometry(0.006, 0.0025, 0.11, 4);
    this._geometries.shadow = new THREE.CircleGeometry(1, 24);
  }

  _createRig(kind) {
    const style = KIND_STYLE[kind];
    const root = new THREE.Group();
    root.name = `pickup-${kind}`;

    const visual = new THREE.Group();
    const model = new THREE.Group();
    visual.add(model);
    root.add(visual);

    const haloMat = new THREE.SpriteMaterial({
      map: this._textures.glow,
      color: style.glow,
      transparent: true,
      opacity: style.haloBase,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      fog: true,
    });
    const halo = new THREE.Sprite(haloMat);
    halo.scale.setScalar(style.haloSize);
    halo.renderOrder = 2;
    visual.add(halo);

    const shadow = new THREE.Mesh(this._geometries.shadow, this._materials.shadow);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.012;
    shadow.scale.setScalar(style.shadowSize);
    shadow.renderOrder = 1;
    root.add(shadow);

    this._buildBody(kind, model);

    const rig = {
      kind,
      root,
      visual,
      model,
      halo,
      haloMat,
      shadow,
      active: false,
      collected: false,
      age: 0,
      life: DEFAULT_LIFE,
      value: KIND_VALUES[kind],
      offset: new THREE.Vector3(),
      phase: 0,
      spin0: 0,
      spinSpeed: style.spin,
      bobSpeed: style.bob,
      tiltAmp: style.tilt,
      tiltSpeed: style.tiltSpeed,
      haloSize: style.haloSize,
      haloBase: style.haloBase,
      shadowSize: style.shadowSize,
      magnet: false,
    };

    return rig;
  }

  _buildBody(kind, model) {
    const G = this._geometries;
    const M = this._materials;

    if (kind === "health") {
      const paper = new THREE.Mesh(G.talisman, M.talisman);
      model.add(paper);

      const rod = new THREE.Mesh(G.rod, M.wood);
      rod.rotation.z = Math.PI / 2;
      rod.position.y = 0.268;
      model.add(rod);

      const loop = new THREE.Mesh(G.loop, M.redCord);
      loop.position.y = 0.315;
      model.add(loop);

      const bead = new THREE.Mesh(G.bead, M.brass);
      bead.position.y = 0.29;
      model.add(bead);

      const tassel = new THREE.Mesh(G.tassel, M.redCord);
      tassel.position.set(0.11, -0.26, 0);
      tassel.rotation.z = 0.32;
      model.add(tassel);
      return;
    }

    if (kind === "armor") {
      const ring = new THREE.Mesh(G.jadeRing, M.jade);
      ring.scale.z = 0.62;
      model.add(ring);

      const collar = new THREE.Mesh(G.brassCollar, M.brass);
      collar.position.y = 0.213;
      model.add(collar);

      const pin = new THREE.Mesh(G.brassPin, M.brass);
      pin.rotation.z = Math.PI / 2;
      pin.position.y = 0.2;
      model.add(pin);

      const loop = new THREE.Mesh(G.loop, M.redCord);
      loop.position.y = 0.278;
      model.add(loop);

      const bead = new THREE.Mesh(G.bead, M.brass);
      bead.position.y = 0.26;
      model.add(bead);

      const foot = new THREE.Mesh(G.bead, M.brass);
      foot.scale.setScalar(1.15);
      foot.position.y = -0.2;
      model.add(foot);
      return;
    }

    if (kind === "ammo") {
      const box = new THREE.Mesh(G.ammoBox, M.bamboo);
      model.add(box);

      const lid = new THREE.Mesh(G.ammoLid, M.bamboo);
      lid.position.y = 0.122;
      model.add(lid);

      const bandLow = new THREE.Mesh(G.ammoBand, M.brass);
      bandLow.position.y = -0.06;
      model.add(bandLow);

      const bandHigh = new THREE.Mesh(G.ammoBand, M.brass);
      bandHigh.position.y = 0.055;
      model.add(bandHigh);

      const labelFront = new THREE.Mesh(G.ammoLabel, M.label);
      labelFront.position.set(0, 0, 0.1215);
      model.add(labelFront);

      const labelBack = new THREE.Mesh(G.ammoLabel, M.label);
      labelBack.position.set(0, 0, -0.1215);
      labelBack.rotation.y = Math.PI;
      model.add(labelBack);

      const handle = new THREE.Mesh(G.loop, M.redCord);
      handle.position.set(0, 0.172, 0);
      handle.scale.setScalar(1.25);
      model.add(handle);
      return;
    }

    // grenade
    const body = new THREE.Mesh(G.gourd, M.gourd);
    model.add(body);

    const cord = new THREE.Mesh(G.gourdCord, M.cord);
    cord.rotation.x = Math.PI / 2;
    cord.position.y = 0.055;
    model.add(cord);

    const knot = new THREE.Mesh(G.bead, M.redCord);
    knot.scale.setScalar(1.25);
    knot.position.set(0.11, 0.06, 0.02);
    model.add(knot);

    const stopper = new THREE.Mesh(G.stopper, M.brass);
    stopper.position.y = 0.272;
    model.add(stopper);

    const tassel = new THREE.Mesh(G.tassel, M.cord);
    tassel.position.set(0.14, -0.008, 0.02);
    tassel.rotation.z = 0.2;
    model.add(tassel);
  }

  _despawn(item) {
    if (!item || !item.active) return;
    item.active = false;
    item.collected = false;
    item.magnet = false;
    const idx = this._items.indexOf(item);
    if (idx >= 0) this._items.splice(idx, 1);
    item.root.removeFromParent();
    this._pools[item.kind].push(item);
  }

  _collect(item) {
    if (!item || !item.active || item.collected) return;
    item.collected = true;
    item.active = false;

    const kind = item.kind;
    const value = item.value;
    const style = KIND_STYLE[kind];
    this._fxPoint.set(
      item.root.position.x + item.offset.x,
      item.root.position.y + HOVER_HEIGHT + item.offset.y,
      item.root.position.z + item.offset.z,
    );

    const idx = this._items.indexOf(item);
    if (idx >= 0) this._items.splice(idx, 1);
    item.root.removeFromParent();
    this._pools[kind].push(item);

    // Apply the reward first so a misbehaving cosmetic hook can never cost
    // the player the pickup.
    if (this.onCollect) this.onCollect({ kind, value });

    if (this.effects && typeof this.effects.impact === "function") {
      this.effects.impact(this._fxPoint, UP, "enemy", {
        color: style.glow,
        count: 4,
        scale: 0.35,
      });
    } else if (this.effects && typeof this.effects.spawnPulse === "function") {
      this.effects.spawnPulse(this._fxPoint, {
        radius: 0.26,
        color: style.glow,
        duration: 0.22,
        opacity: 0.22,
      });
    }

    if (this.audio && typeof this.audio.pickup === "function") {
      this.audio.pickup(kind);
    }
  }

  _disposeRig(rig) {
    if (!rig) return;
    rig.root.removeFromParent();
    if (rig.haloMat) rig.haloMat.dispose();
  }
}
