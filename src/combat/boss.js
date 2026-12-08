import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/**
 * Ember Watch boss — the Nian of the bamboo hollow.
 *
 * The scanned GLB is only a lion-dance mask (and it faces local +Z, unlike the
 * generic -Z enemy convention in CONTRACT.md). Everything behind the mask is
 * built here: barrel body, haunches, four legs, curling tail, a spiked mane,
 * bamboo-slat armour and paper talismans. The result is a ~2.85 m beast whose
 * silhouette reads from across the courtyard at night.
 *
 * Only three, GLTFLoader and the callback/effects/audio APIs from the combat
 * contract are used. No point lights and no network assets.
 */

const MODEL_URL = "./assets/models/nian.glb";
const BASE_HP = 1000;
const BOUNDS = 54;
const PLAYER_CLEARANCE = 3.15;

const T = {
  wake: 1.2,

  chargeWindup: 0.7,
  chargeWindup2: 0.55,
  chargeDash: 0.78,
  chargeDash2: 0.68,
  chargeRecover: 0.95,
  chargeRecover2: 0.72,

  stompWindup: 0.68,
  stompWindup2: 0.52,
  stompImpact: 0.14,
  stompRecover: 0.95,
  stompRecover2: 0.72,

  breathWindup: 0.85,
  breathWindup2: 0.7,
  breathActive: 1.0,
  breathActive2: 0.9,
  breathRecover: 0.8,
  breathRecover2: 0.62,

  summonWindup: 1.05,
  summonWindup2: 0.88,
  summonRecover: 0.9,
  summonRecover2: 0.7,

  stagger: 1.7,
  stagger2: 1.3,
  phaseStagger: 0.95,

  defeat: 2.0,
  defeatFall: 1.15,
};

const POISE_MAX = 120;
const POISE_MAX_2 = 150;

const FLASH_COLOR = new THREE.Color(0xff7a2a);

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function easeOutCubic(t) {
  const k = 1 - clamp(t, 0, 1);
  return 1 - k * k * k;
}

function smoothstep(a, b, t) {
  const k = clamp((t - a) / Math.max(b - a, 1e-5), 0, 1);
  return k * k * (3 - 2 * k);
}

function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/* ------------------------------------------------------------------ */
/*  procedural textures                                               */
/* ------------------------------------------------------------------ */

function makeGlowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,252,235,1)");
  g.addColorStop(0.18, "rgba(255,210,130,.95)");
  g.addColorStop(0.5, "rgba(255,120,44,.4)");
  g.addColorStop(1, "rgba(255,70,20,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeShadowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
  g.addColorStop(0, "rgba(0,0,0,0.72)");
  g.addColorStop(0.5, "rgba(0,0,0,0.34)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTalismanTexture() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext("2d");

  ctx.fillStyle = "#e8d8b6";
  ctx.fillRect(0, 0, 128, 256);
  // Fibrous paper and soot at the edges.
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = i % 3 === 0
      ? "rgba(118,88,52,.08)"
      : "rgba(255,248,222,.12)";
    ctx.fillRect(Math.random() * 128, Math.random() * 256, 1 + Math.random() * 5, 1);
  }
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = "rgba(45,32,20,.09)";
    ctx.beginPath();
    ctx.ellipse(Math.random() * 128, Math.random() * 256, 4 + Math.random() * 12, 2 + Math.random() * 8, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Vermillion seal border, hand-painted rather than a clean rectangle.
  ctx.strokeStyle = "#9d2b21";
  ctx.lineWidth = 7;
  ctx.strokeRect(8, 8, 112, 240);
  ctx.strokeStyle = "rgba(157,43,33,.5)";
  ctx.lineWidth = 2;
  ctx.strokeRect(16, 16, 96, 224);

  // Central warding glyph 鎮 (zhèn — to suppress / guard).
  ctx.fillStyle = "#241a13";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 72px 'Songti SC', 'STSong', 'SimSun', serif";
  ctx.fillText("鎮", 64, 110);

  ctx.fillStyle = "#9d2b21";
  ctx.font = "bold 28px 'Songti SC', 'STSong', serif";
  ctx.fillText("岁火", 64, 205);

  // A small vermillion stamp.
  ctx.fillStyle = "#a93024";
  ctx.fillRect(76, 220, 26, 26);
  ctx.fillStyle = "#e8d8b6";
  ctx.font = "bold 20px 'Songti SC', 'STSong', serif";
  ctx.fillText("守", 89, 234);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/* ------------------------------------------------------------------ */
/*  boss                                                              */
/* ------------------------------------------------------------------ */

export class NianBoss {
  constructor({ scene, camera, player, effects, audio, callbacks = {} }) {
    this.scene = scene;
    this.camera = camera;
    this.player = player;
    this.effects = effects;
    this.audio = audio;
    this.cb = callbacks || {};

    this.loader = new GLTFLoader();
    this._loadPromise = null;
    this._disposed = false;
    this.model = null;
    this.group = null;
    this.body = null;
    this.head = null;
    this.tail = null;

    this._position = new THREE.Vector3();
    this._hp = 0;
    this._maxHp = BASE_HP;
    this._phase = 1;
    this._spawned = false;
    this._defeated = false;
    this._defeatStarted = false;

    this.state = "idle";
    this.stage = "";
    this.stateTime = 0;
    this.stageTime = 0;
    this._animTime = 0;

    this.attackCooldown = 0;
    this._specialCooldown = 0;
    this._nextSpecial = "breath";
    this._poise = POISE_MAX;
    this._poiseMax = POISE_MAX;
    this._poiseRegenDelay = 0;

    this.wave = 5;
    this._moveSpeed = 0;
    this._strafeDir = 1;
    this._strafeTimer = 0;
    this._stride = 0;

    this._staggerDuration = T.stagger;
    this._actionHit = false;
    this._breathTicks = 0;
    this._summonCount = 0;
    this._summonDone = false;
    this._chargeDir = new THREE.Vector3(0, 0, 1);
    this._breathDir = new THREE.Vector3(0, 0, 1);
    this._obstacle = null;

    this.hitFlash = 0;
    this._flashDirty = false;
    this._flashMats = [];
    this._matOriginals = [];
    this._allMaterials = [];
    this._ownedTextures = new Set();

    this._headSize = new THREE.Vector3(1.2, 1.5, 2.15);
    this._headOffset = new THREE.Vector3(0, 0.76, 0.3);
    this._bodySpheres = [
      { center: new THREE.Vector3(0, 1.32, -0.55), radius: 1.4 },
      { center: new THREE.Vector3(0, 1.45, -1.55), radius: 1.28 },
      { center: new THREE.Vector3(0, 0.92, 0.45), radius: 1.2 },
    ];

    this._embers = null;
    this._emberGeo = null;
    this._emberMat = null;
    this._emberData = [];
    this._emberCursor = 0;
    this._emberAlive = 0;
    this._emberAccum = 0;
    this._ambientEmberTimer = 0;

    this._ring = null;
    this._ringThin = null;
    this._ringTicks = null;
    this._ringGroup = null;
    this._telegraphRing = null;
    this._chargePath = null;
    this._breathCone = null;
    this._shockRing = null;
    this._shockActive = false;
    this._shockAge = 0;
    this._shockDuration = 0.55;
    this._shockRadius = 4;
    this._shadowMesh = null;
    this._aura = null;
    this._eyeMat = null;
    this._eyeL = null;
    this._eyeR = null;
    this._mouthMat = null;
    this._mouthGlow = null;
    this._dissolve = 1;

    this._glowTex = null;
    this._shadowTex = null;
    this._talismanTex = null;
    this._createTextures();

    // Reusable scratch objects. update() must not allocate.
    this._v1 = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._v3 = new THREE.Vector3();
    this._v4 = new THREE.Vector3();
    this._rayDir = new THREE.Vector3();
    this._hitPoint = new THREE.Vector3();
    this._dummy = new THREE.Object3D();
  }

  /* ------------------------------------------------------------------ */
  /*  public getters                                                    */
  /* ------------------------------------------------------------------ */

  /** @returns {boolean} True once the GLB and procedural rig are built. */
  get ready() {
    return !!this.model && !!this.group;
  }

  /** @returns {boolean} */
  get alive() {
    return this._spawned && !this._defeated && this._hp > 0;
  }

  /** @returns {number} */
  get hp() {
    return this._hp;
  }

  /** @returns {number} */
  get maxHp() {
    return this._maxHp;
  }

  /** @returns {number} 1 or 2. */
  get phase() {
    return this._phase;
  }

  /** @returns {THREE.Vector3} */
  get position() {
    return this.group ? this.group.position : this._position;
  }

  /* ------------------------------------------------------------------ */
  /*  loading                                                           */
  /* ------------------------------------------------------------------ */

  /**
   * Load the scanned mask once and build the procedural beast around it.
   * Repeated calls share the same promise.
   * @returns {Promise<boolean>}
   */
  async load() {
    if (this.ready) return true;
    if (this._loadPromise) return this._loadPromise;

    this._disposed = false;
    this._loadPromise = (async () => {
      try {
        const gltf = await this.loader.loadAsync(MODEL_URL);
        if (this._disposed) return false;
        if (!this.group) this._build(gltf);
        return this.ready;
      } catch (err) {
        console.warn("[boss] failed to load Nian model", err);
        this._loadPromise = null;
        return false;
      }
    })();
    return this._loadPromise;
  }

  /* ------------------------------------------------------------------ */
  /*  construction                                                      */
  /* ------------------------------------------------------------------ */

  _build(gltf) {
    if (!this._glowTex) this._createTextures();
    const root = gltf.scene;

    // The scan ships with a huge baked shadow card. Drop it entirely.
    const baked = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      const name = `${o.name} ${o.material?.name || ""}`.toLowerCase();
      if (name.includes("sombra") || name.includes("shadow") || name.includes("plane")) {
        baked.push(o);
      }
    });
    for (const o of baked) {
      o.parent?.remove(o);
      o.geometry?.dispose?.();
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (!m) continue;
        for (const key of Object.keys(m)) {
          if (m[key]?.isTexture) this._ownedTextures.add(m[key]);
        }
        m.dispose?.();
      }
    }

    // Very dark lacquer-red skin; the scan's bright carnival paint becomes
    // an ink-wash spirit lit by its own ember seams.
    const oldMaterials = new Set();
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false;
      o.receiveShadow = true;
      o.frustumCulled = true;
      if (Array.isArray(o.material)) {
        for (const m of o.material) if (m) oldMaterials.add(m);
        o.material = o.material.map((m) => this._prepareHeadMaterial(m));
      } else {
        if (o.material) oldMaterials.add(o.material);
        o.material = this._prepareHeadMaterial(o.material);
      }
    });
    for (const m of oldMaterials) m.dispose?.();

    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const rawSize = box.getSize(new THREE.Vector3());
    const headHeight = 1.6;
    const s = headHeight / Math.max(rawSize.y, 0.001);
    root.scale.multiplyScalar(s);
    root.updateMatrixWorld(true);

    box.setFromObject(root);
    root.position.x -= (box.min.x + box.max.x) * 0.5;
    root.position.z -= (box.min.z + box.max.z) * 0.5;
    root.position.y -= box.min.y;
    root.updateMatrixWorld(true);

    box.setFromObject(root);
    this._headSize.set(
      Math.max(0.8, box.max.x - box.min.x),
      Math.max(1.0, box.max.y - box.min.y),
      Math.max(1.2, box.max.z - box.min.z),
    );
    this._headOffset.set(0, this._headSize.y * 0.5, this._headSize.z * 0.14);

    this.group = new THREE.Group();
    this.group.name = "NianBoss";
    this.group.visible = false;
    this.scene.add(this.group);

    this.body = new THREE.Group();
    this.group.add(this.body);

    this.head = new THREE.Group();
    this.head.position.set(0, 1.32, 0.8);
    this.head.add(root);
    this.body.add(this.head);
    this.model = root;

    this._buildMaterials();
    this._buildEyeGlow();
    this._buildBody();
    this._buildLegs();
    this._buildTail();
    this._buildArmour();
    this._buildAtmosphere();
    this._buildParticles();
    this._buildTalismanInstances();
    this._collectMaterials();
  }

  _createTextures() {
    this._glowTex = makeGlowTexture();
    this._shadowTex = makeShadowTexture();
    this._talismanTex = makeTalismanTexture();
    this._ownedTextures.add(this._glowTex);
    this._ownedTextures.add(this._shadowTex);
    this._ownedTextures.add(this._talismanTex);
  }

  _prepareHeadMaterial(src) {    if (!src) return src;

    // The scanned mask ships with KHR_materials_unlit, which GLTFLoader turns
    // into MeshBasicMaterial. Convert it to a lit, ember-tinted standard
    // material so the rest of the grove's moonlight works on it.
    let m;
    if (!src.isMeshStandardMaterial) {
      m = new THREE.MeshStandardMaterial({
        map: src.map || null,
        color: src.color ? src.color.clone() : new THREE.Color(0xffffff),
        roughness: 0.86,
        metalness: 0,
        side: src.side,
        transparent: src.transparent,
        opacity: src.opacity,
        alphaTest: src.alphaTest || 0,
        depthWrite: src.depthWrite,
      });
      m.name = src.name;
    } else {
      m = src.clone();
    }

    m.metalness = Math.min(0.08, m.metalness ?? 0);
    m.roughness = Math.max(0.78, m.roughness ?? 0.9);
    m.envMapIntensity = 0.4;
    if (m.color) m.color.multiply(new THREE.Color(0.46, 0.31, 0.28));
    m.emissive = new THREE.Color(0x1c0604);
    m.emissiveIntensity = 0.52;
    m.needsUpdate = true;
    return m;
  }

  _buildMaterials() {
    const standard = (opts) => new THREE.MeshStandardMaterial(opts);

    this.mats = {
      hide: standard({
        color: 0x4a1619, roughness: 0.94, metalness: 0.02,
        emissive: 0x240604, emissiveIntensity: 0.62,
      }),
      hideLight: standard({
        color: 0x67201c, roughness: 0.9, metalness: 0.02,
        emissive: 0x2b0805, emissiveIntensity: 0.6,
      }),
      fur: standard({
        color: 0x241715, roughness: 0.98, metalness: 0,
        emissive: 0x120403, emissiveIntensity: 0.45,
      }),
      brass: standard({
        color: 0xcfa24b, roughness: 0.5, metalness: 0.3,
        emissive: 0x3a2308, emissiveIntensity: 0.45,
      }),
      bamboo: standard({
        color: 0x657b45, roughness: 0.92, metalness: 0,
        emissive: 0x17210c, emissiveIntensity: 0.42,
      }),
      paper: standard({
        map: this._talismanTex, color: 0xffffff, roughness: 0.9, metalness: 0,
        emissive: 0x3a280f, emissiveIntensity: 0.32, side: THREE.DoubleSide,
      }),
      claw: standard({
        color: 0xe3d3ad, roughness: 0.82, metalness: 0,
        emissive: 0x282014, emissiveIntensity: 0.25,
      }),
      emberCore: standard({
        color: 0xff7a2a, roughness: 0.4, metalness: 0,
        emissive: 0xff5a16, emissiveIntensity: 2.2,
      }),
      ring: new THREE.MeshBasicMaterial({
        color: 0xc93a26, transparent: true, opacity: 0.34, fog: false,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
      ringThin: new THREE.MeshBasicMaterial({
        color: 0xffc46a, transparent: true, opacity: 0.16, fog: false,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
      telegraph: new THREE.MeshBasicMaterial({
        color: 0xffc46a, transparent: true, opacity: 0.4, fog: false,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
      chargePath: new THREE.MeshBasicMaterial({
        color: 0xff6a2a, transparent: true, opacity: 0.26, fog: false,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
      breathCone: new THREE.MeshBasicMaterial({
        color: 0xff7a2a, transparent: true, opacity: 0.22, fog: false,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
      shock: new THREE.MeshBasicMaterial({
        color: 0xffc46a, transparent: true, opacity: 0.55, fog: false,
        side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
      shadow: new THREE.MeshBasicMaterial({
        map: this._shadowTex, color: 0x000000, fog: false,
        transparent: true, opacity: 0.62, depthWrite: false,
        side: THREE.DoubleSide,
      }),
    };
  }

  _buildEyeGlow() {
    const h = this._headSize;
    const eyeX = h.x * 0.195;
    const eyeY = h.y * 0.56;
    const eyeZ = h.z * 0.49;

    this._eyeMat = new THREE.SpriteMaterial({
      map: this._glowTex,
      color: 0xff7a2a,
      transparent: true,
      opacity: 0.92,
      fog: false,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });

    this._eyeL = new THREE.Sprite(this._eyeMat);
    this._eyeL.position.set(-eyeX, eyeY, eyeZ + h.z * 0.045);
    this._eyeL.scale.setScalar(0.34);
    this._eyeL.renderOrder = 3;
    this.head.add(this._eyeL);

    this._eyeR = new THREE.Sprite(this._eyeMat);
    this._eyeR.position.set(eyeX, eyeY, eyeZ + h.z * 0.045);
    this._eyeR.scale.setScalar(0.34);
    this._eyeR.renderOrder = 3;
    this.head.add(this._eyeR);

    this._mouthMat = new THREE.SpriteMaterial({
      map: this._glowTex,
      color: 0xffc46a,
      transparent: true,
      opacity: 0.22,
      fog: false,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this._mouthGlow = new THREE.Sprite(this._mouthMat);
    this._mouthGlow.position.set(0, h.y * 0.27, h.z * 0.55);
    this._mouthGlow.scale.setScalar(0.7);
    this._mouthGlow.renderOrder = 3;
    this.head.add(this._mouthGlow);

    // A broad, very faint aura makes the black body separate from the night.
    this._auraMat = new THREE.SpriteMaterial({
      map: this._glowTex,
      color: 0xff5a20,
      transparent: true,
      opacity: 0.11,
      fog: false,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this._aura = new THREE.Sprite(this._auraMat);
    this._aura.position.set(0, 1.45, -0.55);
    this._aura.scale.set(5.4, 4.2, 1);
    this._aura.renderOrder = 1;
    this.group.add(this._aura);

    // A small ember pulse at the bronze bell and tail tip keeps the whole
    // silhouette legible across the courtyard at night.
    this._chestGlowMat = new THREE.SpriteMaterial({
      map: this._glowTex,
      color: 0xff7a2a,
      transparent: true,
      opacity: 0.12,
      fog: false,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this._chestGlow = new THREE.Sprite(this._chestGlowMat);
    this._chestGlow.position.set(0, 0.98, 1.2);
    this._chestGlow.scale.setScalar(0.64);
    this._chestGlow.renderOrder = 3;
    this.body.add(this._chestGlow);
  }

  _buildBody() {
    const m = this.mats;
    const body = this.body;

    this._sphereGeo = new THREE.SphereGeometry(1, 20, 14);
    this._boxGeo = new THREE.BoxGeometry(1, 1, 1);
    this._coneGeo = new THREE.ConeGeometry(1, 1, 5);
    this._planeGeo = new THREE.PlaneGeometry(1, 1);
    this._torusGeo = new THREE.TorusGeometry(1, 0.04, 8, 32);

    const add = (geo, mat, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      body.add(mesh);
      return mesh;
    };

    // Broad barrel chest and rear mass. The mask overhangs the chest; these
    // volumes make the silhouette a beast rather than a floating head.
    add(this._sphereGeo, m.hide, 0, 1.32, -0.55, 1.05, 0.9, 1.35);
    add(this._sphereGeo, m.hide, 0, 0.87, -0.3, 0.92, 0.5, 1.08);
    add(this._sphereGeo, m.hideLight, 0, 1.13, 0.45, 0.86, 0.72, 0.62);
    add(this._sphereGeo, m.hide, 0, 1.68, 0.02, 0.8, 0.66, 0.74);

    for (const side of [-1, 1]) {
      add(this._sphereGeo, m.hide, side * 0.6, 1.62, -0.08, 0.5, 0.62, 0.78);
      add(this._sphereGeo, m.hideLight, side * 0.56, 1.14, -1.5, 0.62, 0.82, 0.78);
    }

    // Heavy gold collar framing the mask from behind.
    const collar = add(this._torusGeo, m.brass, 0, 2.0, 0.35, 1.0, 0.9, 0.85, 0, 0, 0.06);
    collar.rotation.z = 0.06;
    const collar2 = add(this._torusGeo, m.hideLight, 0, 1.94, 0.31, 1.18, 0.92, 1.0, 0, 0, -0.04);
    collar2.scale.z = 0.7;

    // Chest strap and a heavy bronze bell, keeps the front from reading flat.
    add(this._boxGeo, m.brass, 0, 1.2, 1.08, 1.34, 0.08, 0.05, 0.05);
    add(this._sphereGeo, m.brass, 0, 0.93, 1.1, 0.19, 0.23, 0.17);
    add(this._sphereGeo, m.emberCore, 0, 0.88, 1.16, 0.07, 0.09, 0.05);

    // Shoulder fur breaks up the barrel silhouette and reads at distance.
    this._buildShoulderRuff();
    this._buildMane();
    this._buildSpine();
    this._buildTailFan();
  }

  _buildShoulderRuff() {
    const inst = new THREE.InstancedMesh(this._coneGeo, this.mats.hideLight, 16);
    const dummy = this._dummy;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const cx = Math.cos(a);
      const cy = Math.sin(a);
      const dir = this._v1.set(cx * 0.9, cy * 0.55 - 0.3, 0.4).normalize();
      dummy.position.set(cx * 0.98, 1.7 + cy * 0.34, 0.34);
      dummy.quaternion.setFromUnitVectors(this._v2.set(0, 1, 0), dir);
      dummy.scale.set(0.13, 0.48 + (i % 3) * 0.08, 0.08);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = false;
    inst.receiveShadow = true;
    this.body.add(inst);
  }

  _buildMane() {
    const m = this.mats;
    const red = new THREE.InstancedMesh(this._coneGeo, m.hideLight, 22);
    const gold = new THREE.InstancedMesh(this._coneGeo, m.brass, 13);
    const dummy = this._dummy;

    const setSpike = (inst, i, angle, radiusX, radiusY, yBase, zBase, len, thick) => {
      const cx = Math.cos(angle);
      const cy = Math.sin(angle);
      const dir = this._v1.set(cx * 0.94, cy * 0.94, 0.3).normalize();
      dummy.position.set(cx * radiusX, yBase + cy * radiusY, zBase);
      dummy.quaternion.setFromUnitVectors(this._v2.set(0, 1, 0), dir);
      dummy.scale.set(thick, len, thick * 0.62);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    };

    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      setSpike(red, i, a, 1.0, 0.58, 2.08, 0.38, 0.48 + (i % 3) * 0.04, 0.18);
    }
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * Math.PI * 2 + 0.13;
      setSpike(gold, i, a, 0.83, 0.48, 2.1, 0.33, 0.28, 0.1);
    }
    red.instanceMatrix.needsUpdate = true;
    gold.instanceMatrix.needsUpdate = true;
    red.castShadow = false;
    gold.castShadow = false;
    red.receiveShadow = true;
    gold.receiveShadow = true;
    this.body.add(red, gold);

    // A ragged beard of long fur under the jaw hides the scan's little paws.
    const beard = new THREE.InstancedMesh(this._coneGeo, m.fur, 9);
    for (let i = 0; i < 9; i++) {
      const x = (i / 8 - 0.5) * 1.25;
      const dir = this._v1.set(x * 0.3, -0.92, 0.38).normalize();
      dummy.position.set(x, 1.32 + Math.abs(x) * 0.06, 1.0 - Math.abs(x) * 0.08);
      dummy.quaternion.setFromUnitVectors(this._v2.set(0, 1, 0), dir);
      dummy.scale.set(0.12 + (i % 2) * 0.03, 0.62 + (i % 3) * 0.1, 0.09);
      dummy.updateMatrix();
      beard.setMatrixAt(i, dummy.matrix);
    }
    beard.instanceMatrix.needsUpdate = true;
    beard.castShadow = false;
    beard.receiveShadow = true;
    this.body.add(beard);
  }

  _buildSpine() {
    const inst = new THREE.InstancedMesh(this._coneGeo, this.mats.brass, 9);
    const dummy = this._dummy;
    for (let i = 0; i < 9; i++) {
      const z = 0.35 - i * 0.24;
      const y = 2.12 - i * 0.035;
      dummy.position.set(0, y, z);
      dummy.rotation.set(-0.32, 0, 0);
      dummy.scale.set(0.11, 0.34, 0.13);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = false;
    inst.receiveShadow = true;
    this.body.add(inst);
  }

  _limb(parent, ax, ay, az, bx, by, bz, r0, r1, mat) {
    const from = this._v1.set(ax, ay, az);
    const to = this._v2.set(bx, by, bz);
    const dir = this._v3.subVectors(to, from);
    const len = Math.max(dir.length(), 0.001);
    const geo = new THREE.CylinderGeometry(r1, r0, len, 9, 1, false);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(from).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(this._v4.set(0, 1, 0), dir.clone().normalize());
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  _buildLegs() {
    this.legs = [];
    const m = this.mats;

    const makeLeg = (x, z, front, side) => {
      const hipY = front ? 1.55 : 1.38;
      const group = new THREE.Group();
      group.position.set(x, hipY, z);
      group.rotation.z = side * (front ? 0.035 : 0.06);
      this.body.add(group);

      if (front) {
        this._limb(group, 0, 0, 0, side * 0.03, -0.62, 0.16, 0.23, 0.2, m.hide);
        this._limb(group, side * 0.03, -0.62, 0.16, side * 0.05, -1.28, 0.26, 0.2, 0.17, m.hideLight);
        const paw = new THREE.Mesh(this._sphereGeo, m.hideLight);
        paw.position.set(side * 0.06, -1.37, 0.4);
        paw.scale.set(0.28, 0.17, 0.36);
        paw.castShadow = false;
        paw.receiveShadow = true;
        group.add(paw);
        const toe = new THREE.Mesh(this._boxGeo, m.claw);
        toe.position.set(side * 0.06, -1.42, 0.58);
        toe.scale.set(0.32, 0.1, 0.16);
        toe.rotation.x = 0.12;
        toe.castShadow = false;
        group.add(toe);
      } else {
        this._limb(group, 0, 0, 0, side * 0.03, -0.5, 0.2, 0.24, 0.2, m.hide);
        this._limb(group, side * 0.03, -0.5, 0.2, side * 0.06, -1.1, 0.38, 0.2, 0.15, m.hideLight);
        const paw = new THREE.Mesh(this._sphereGeo, m.hideLight);
        paw.position.set(side * 0.07, -1.2, 0.53);
        paw.scale.set(0.26, 0.16, 0.34);
        paw.castShadow = false;
        paw.receiveShadow = true;
        group.add(paw);
        const toe = new THREE.Mesh(this._boxGeo, m.claw);
        toe.position.set(side * 0.07, -1.24, 0.7);
        toe.scale.set(0.28, 0.09, 0.13);
        toe.castShadow = false;
        group.add(toe);
      }

      const hipRing = new THREE.Mesh(this._torusGeo, m.brass);
      hipRing.position.set(0, -0.02, 0);
      hipRing.scale.set(0.26, 0.26, 0.2);
      hipRing.rotation.x = Math.PI / 2;
      hipRing.castShadow = false;
      group.add(hipRing);

      this.legs.push({
        group,
        front,
        side,
        baseZ: group.rotation.z,
        baseX: group.rotation.x,
      });
    };

    makeLeg(-0.83, 0.62, true, -1);
    makeLeg(0.83, 0.62, true, 1);
    makeLeg(-0.78, -1.55, false, -1);
    makeLeg(0.78, -1.55, false, 1);
  }

  _buildTail() {
    const m = this.mats;
    this.tail = new THREE.Group();
    this.tail.position.set(0, 1.52, -1.52);
    this.body.add(this.tail);

    this._limb(this.tail, 0, 0, 0, 0.16, 0.12, -0.52, 0.15, 0.12, m.hide);
    this._limb(this.tail, 0.16, 0.12, -0.52, 0.06, 0.55, -0.82, 0.12, 0.09, m.hide);
    this._limb(this.tail, 0.06, 0.55, -0.82, -0.04, 0.98, -0.7, 0.09, 0.065, m.hideLight);
    this._limb(this.tail, -0.04, 0.98, -0.7, 0.01, 1.18, -0.44, 0.065, 0.035, m.brass);

    const ring = new THREE.Mesh(this._torusGeo, m.brass);
    ring.position.set(0, 0.06, -0.08);
    ring.scale.set(0.17, 0.17, 0.17);
    ring.rotation.x = Math.PI / 2;
    this.tail.add(ring);

    // Ember-lit fan at the tip.
    const fan = new THREE.InstancedMesh(this._coneGeo, m.hideLight, 7);
    const dummy = this._dummy;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const dir = this._v1.set(Math.cos(a) * 0.32, 0.55 + Math.sin(a) * 0.25, -0.45).normalize();
      dummy.position.set(0.01, 1.16, -0.43);
      dummy.quaternion.setFromUnitVectors(this._v2.set(0, 1, 0), dir);
      dummy.scale.set(0.085, 0.38 + (i % 2) * 0.09, 0.06);
      dummy.updateMatrix();
      fan.setMatrixAt(i, dummy.matrix);
    }
    fan.instanceMatrix.needsUpdate = true;
    fan.castShadow = false;
    this.tail.add(fan);

    this._tailGlowMat = new THREE.SpriteMaterial({
      map: this._glowTex,
      color: 0xff9a3a,
      transparent: true,
      opacity: 0.22,
      fog: false,
      depthWrite: false,
      depthTest: true,
      blending: THREE.AdditiveBlending,
    });
    this._tailGlow = new THREE.Sprite(this._tailGlowMat);
    this._tailGlow.position.set(0.01, 1.16, -0.43);
    this._tailGlow.scale.setScalar(0.6);
    this._tailGlow.renderOrder = 3;
    this.tail.add(this._tailGlow);
  }

  _buildTailFan() {
    // Obsidian claws along the flanks: a few low-poly spikes break the barrel.
    const inst = new THREE.InstancedMesh(this._coneGeo, this.mats.fur, 8);
    const dummy = this._dummy;
    for (let i = 0; i < 8; i++) {
      const side = i % 2 ? 1 : -1;
      const z = 0.15 - Math.floor(i / 2) * 0.5;
      dummy.position.set(side * 1.28, 1.65 - Math.floor(i / 2) * 0.08, z);
      dummy.rotation.set(0.35, 0, side * 0.9);
      dummy.scale.set(0.08, 0.3, 0.06);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = false;
    this.body.add(inst);
  }

  _buildArmour() {
    // Bamboo-strip plates along the shoulders and back.
    const slats = new THREE.InstancedMesh(this._boxGeo, this.mats.bamboo, 16);
    const bands = new THREE.InstancedMesh(this._boxGeo, this.mats.brass, 16);
    const dummy = this._dummy;

    for (let i = 0; i < 16; i++) {
      const side = i % 2 ? 1 : -1;
      const row = Math.floor(i / 2);
      const x = side * (0.98 - row * 0.045);
      const y = 1.85 - row * 0.11;
      const z = 0.15 - row * 0.24;
      dummy.position.set(x, y, z);
      dummy.rotation.set(-0.12 + row * 0.02, side * 0.36, side * 0.16);
      dummy.scale.set(0.16, 0.54, 0.07);
      dummy.updateMatrix();
      slats.setMatrixAt(i, dummy.matrix);

      dummy.position.set(x + side * 0.02, y + 0.09, z + 0.01);
      dummy.rotation.set(-0.12 + row * 0.02, side * 0.36, side * 0.16);
      dummy.scale.set(0.19, 0.055, 0.09);
      dummy.updateMatrix();
      bands.setMatrixAt(i, dummy.matrix);
    }
    slats.instanceMatrix.needsUpdate = true;
    bands.instanceMatrix.needsUpdate = true;
    slats.castShadow = false;
    bands.castShadow = false;
    slats.receiveShadow = true;
    bands.receiveShadow = true;
    this.body.add(slats, bands);

    // Another row of long plates down the spine, like a pangolin's back.
    const spine = new THREE.InstancedMesh(this._boxGeo, this.mats.bamboo, 7);
    for (let i = 0; i < 7; i++) {
      const z = 0.42 - i * 0.29;
      dummy.position.set(0, 2.22 - Math.abs(i - 3) * 0.025, z);
      dummy.rotation.set(-0.28, 0, 0);
      dummy.scale.set(0.36, 0.08, 0.3);
      dummy.updateMatrix();
      spine.setMatrixAt(i, dummy.matrix);
    }
    spine.instanceMatrix.needsUpdate = true;
    spine.castShadow = false;
    this.body.add(spine);
  }

  _buildTalismanInstances() {
    const strips = [];
    // Five charms hanging under the chest.
    for (let i = 0; i < 5; i++) {
      const x = -0.78 + i * 0.39;
      strips.push({
        x, y: 1.08 + (i % 2) * 0.04, z: 1.1 - Math.abs(x) * 0.28,
        ry: -x * 0.38, rx: -0.03, rz: (i % 2 ? 1 : -1) * 0.03,
        sx: 0.37, sy: 0.66 + (i % 2) * 0.1,
      });
    }
    // Three on the back, watching the player's flank.
    for (let i = 0; i < 3; i++) {
      strips.push({
        x: -0.42 + i * 0.42, y: 1.55 + (i === 1 ? 0.08 : 0), z: -1.99,
        ry: Math.PI + (i - 1) * 0.2, rx: 0.06, rz: 0,
        sx: 0.4, sy: 0.72,
      });
    }
    // Two on each flank.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        strips.push({
          x: side * 1.09, y: 1.34 + i * 0.09, z: -0.35 - i * 0.34,
          ry: side * (Math.PI / 2 - 0.15), rx: 0, rz: 0.04,
          sx: 0.35, sy: 0.62,
        });
      }
    }

    this._talismans = new THREE.InstancedMesh(this._planeGeo, this.mats.paper, strips.length);
    const dummy = this._dummy;
    for (let i = 0; i < strips.length; i++) {
      const s = strips[i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(s.rx, s.ry, s.rz);
      dummy.scale.set(s.sx, s.sy, 1);
      dummy.updateMatrix();
      this._talismans.setMatrixAt(i, dummy.matrix);
    }
    this._talismans.instanceMatrix.needsUpdate = true;
    this._talismans.castShadow = false;
    this.body.add(this._talismans);
  }

  _buildAtmosphere() {
    const m = this.mats;

    // Contact shadow.
    this._shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 4.5), m.shadow);
    this._shadowMesh.rotation.x = -Math.PI / 2;
    this._shadowMesh.position.set(0, 0.018, -0.1);
    this._shadowMesh.renderOrder = 0;
    this.group.add(this._shadowMesh);

    // Readable talisman ring on the ground.
    this._ringGroup = new THREE.Group();
    this.group.add(this._ringGroup);

    this._ring = new THREE.Mesh(new THREE.RingGeometry(2.14, 2.46, 64), m.ring);
    this._ring.rotation.x = -Math.PI / 2;
    this._ring.position.y = 0.038;
    this._ring.renderOrder = 1;
    this._ringGroup.add(this._ring);

    this._ringThin = new THREE.Mesh(new THREE.RingGeometry(2.58, 2.66, 64), m.ringThin);
    this._ringThin.rotation.x = -Math.PI / 2;
    this._ringThin.position.y = 0.036;
    this._ringThin.renderOrder = 1;
    this._ringGroup.add(this._ringThin);

    const tickGeo = new THREE.BoxGeometry(0.055, 0.025, 0.3);
    this._ringTicks = new THREE.InstancedMesh(tickGeo, m.ringThin, 12);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      this._dummy.position.set(Math.sin(a) * 2.75, 0.041, Math.cos(a) * 2.75);
      this._dummy.rotation.set(0, a, 0);
      this._dummy.scale.set(1, 1, 1);
      this._dummy.updateMatrix();
      this._ringTicks.setMatrixAt(i, this._dummy.matrix);
    }
    this._ringTicks.instanceMatrix.needsUpdate = true;
    this._ringGroup.add(this._ringTicks);

    // Stomp telegraph: a disc that grows to the shockwave radius.
    this._telegraphRing = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.0, 64),
      m.telegraph,
    );
    this._telegraphRing.rotation.x = -Math.PI / 2;
    this._telegraphRing.position.y = 0.044;
    this._telegraphRing.visible = false;
    this._telegraphRing.renderOrder = 2;
    this.group.add(this._telegraphRing);

    // Charge telegraph: a lane painted on the ground in front of the beast.
    const laneGeo = new THREE.PlaneGeometry(2.2, 1);
    laneGeo.translate(0, 0.5, 0);
    this._chargePath = new THREE.Mesh(laneGeo, m.chargePath);
    this._chargePath.rotation.x = Math.PI / 2;
    this._chargePath.position.y = 0.046;
    this._chargePath.visible = false;
    this._chargePath.renderOrder = 2;
    this.group.add(this._chargePath);

    // Breath telegraph: a flat sector, wider than the damaging cone so the
    // exact edge is still readable while the embers spill over it.
    const half = 0.30;
    const coneGeo = new THREE.RingGeometry(0.18, 1, 48, 1, Math.PI / 2 - half, half * 2);
    this._breathCone = new THREE.Mesh(coneGeo, m.breathCone);
    this._breathCone.rotation.x = Math.PI / 2;
    this._breathCone.position.y = 0.047;
    this._breathCone.visible = false;
    this._breathCone.renderOrder = 2;
    this.group.add(this._breathCone);

    // Expanding shockwave ring (effects.bossRing also gets called; this one
    // guarantees a readable ring even if effects is unavailable).
    this._shockRing = new THREE.Mesh(
      new THREE.RingGeometry(0.94, 1.0, 64),
      m.shock,
    );
    this._shockRing.rotation.x = -Math.PI / 2;
    this._shockRing.position.y = 0.05;
    this._shockRing.visible = false;
    this._shockRing.renderOrder = 3;
    this.group.add(this._shockRing);
  }

  _buildParticles() {
    const CAP = 160;
    this._emberGeo = new THREE.BufferGeometry();
    const positions = new Float32Array(CAP * 3);
    const colors = new Float32Array(CAP * 3);
    for (let i = 0; i < CAP; i++) {
      positions[i * 3 + 1] = -999;
      this._emberData.push({
        pos: new THREE.Vector3(0, -999, 0),
        vel: new THREE.Vector3(),
        life: 0,
        ttl: 1,
        r: 1,
        g: 0.5,
        b: 0.1,
      });
    }
    this._emberGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this._emberGeo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    this._emberGeo.setDrawRange(0, CAP);

    this._emberMat = new THREE.PointsMaterial({
      map: this._glowTex,
      color: 0xffffff,
      size: 0.24,
      transparent: true,
      opacity: 0.95,
      fog: false,
      vertexColors: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this._embers = new THREE.Points(this._emberGeo, this._emberMat);
    this._embers.frustumCulled = false;
    this._embers.renderOrder = 4;
    this._embers.visible = false;
    this.scene.add(this._embers);
  }

  _collectMaterials() {
    const unique = new Set();
    this.group.traverse((o) => {
      if (!o.material) return;
      const list = Array.isArray(o.material) ? o.material : [o.material];
      for (const mat of list) if (mat) unique.add(mat);
    });
    unique.add(this._emberMat);

    this._allMaterials = [...unique];
    for (const mat of this._allMaterials) {
      if (!mat.isMeshStandardMaterial) continue;
      this._matOriginals.push({
        mat,
        transparent: mat.transparent,
        depthWrite: mat.depthWrite,
        opacity: mat.opacity,
        emissive: mat.emissive ? mat.emissive.clone() : null,
        emissiveIntensity: mat.emissiveIntensity ?? 0,
      });
      this._flashMats.push({
        mat,
        baseEmissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
        baseIntensity: mat.emissiveIntensity ?? 0,
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /*  lifecycle                                                         */
  /* ------------------------------------------------------------------ */

  /**
   * Place / reset the boss and wake it up.
   * @param {THREE.Vector3} position
   * @param {{wave?:number, hpScale?:number}} [opts]
   * @returns {boolean} false when the model has not loaded.
   */
  spawn(position, { wave = 5, hpScale = 1 } = {}) {
    if (!this.ready) return false;

    this._removeObstacle();
    this._restoreMaterials();
    this._resetTransforms();

    this.wave = Number.isFinite(wave) ? wave : 5;
    const scale = Number.isFinite(hpScale) && hpScale > 0 ? hpScale : 1;
    this._maxHp = BASE_HP * scale;
    this._hp = this._maxHp;
    this._phase = 1;
    this._poiseMax = POISE_MAX;
    this._poise = POISE_MAX;
    this._poiseRegenDelay = 0;
    this._specialCooldown = 0;
    this._nextSpecial = "breath";
    this._spawned = true;
    this._defeated = false;
    this._defeatStarted = false;
    this._dissolve = 1;
    this._moveSpeed = 0;
    this.hitFlash = 0;
    this._flashDirty = false;
    this._stride = 0;
    this._ambientEmberTimer = 0.15;
    this._resetEmbers();
    this._embers.visible = true;

    if (position) this.group.position.copy(position);
    this.group.position.y = 0;
    this.group.position.x = clamp(this.group.position.x, -BOUNDS, BOUNDS);
    this.group.position.z = clamp(this.group.position.z, -BOUNDS, BOUNDS);
    this._position.copy(this.group.position);

    const dx = this.player?.position ? this.player.position.x - this.group.position.x : 0;
    const dz = this.player?.position ? this.player.position.z - this.group.position.z : 1;
    this.group.rotation.set(0, Math.atan2(dx, dz), 0);

    this.group.visible = true;
    this._addObstacle();
    this._beginWake();

    this._fx("bossRing", this.position.clone(), 3.2, { color: 0xff7a2a, duration: 0.8 });
    this._triggerShock(3.2, 0xff7a2a);
    return true;
  }

  _resetTransforms() {
    if (!this.group || !this.body) return;
    this.group.position.set(0, 0, 0);
    this.group.rotation.set(0, 0, 0);
    this.group.scale.set(1, 1, 1);
    this.body.position.set(0, 0, 0);
    this.body.rotation.set(0, 0, 0);
    this.head.rotation.set(0, 0, 0);
    if (this.tail) this.tail.rotation.set(0, 0, 0);
    for (const leg of this.legs || []) {
      leg.group.rotation.x = leg.baseX;
      leg.group.rotation.z = leg.baseZ;
    }
    if (this._ringGroup) this._ringGroup.visible = true;
    if (this._shadowMesh) this._shadowMesh.visible = true;
    if (this._aura) this._aura.visible = true;
    if (this._telegraphRing) this._telegraphRing.visible = false;
    if (this._chargePath) this._chargePath.visible = false;
    if (this._breathCone) this._breathCone.visible = false;
    if (this._shockRing) this._shockRing.visible = false;
    this._shockActive = false;
  }

  /** Hide the beast and remove its obstacle. Safe to call at any time. */
  clear() {
    this._removeObstacle();
    if (this.group) {
      this.group.visible = false;
      this.group.rotation.set(0, 0, 0);
      this.group.position.y = 0;
    }
    this._spawned = false;
    this._defeated = false;
    this._defeatStarted = false;
    this._hp = 0;
    this._phase = 1;
    this.state = "idle";
    this.stage = "";
    this.stateTime = 0;
    this.stageTime = 0;
    this._moveSpeed = 0;
    this._actionHit = false;
    this._breathTicks = 0;
    this._summonDone = false;
    this.attackCooldown = 0;
    this._specialCooldown = 0;
    this.hitFlash = 0;
    this._flashDirty = false;
    this._dissolve = 1;
    this._resetTransforms();
    this._restoreMaterials();
    this._resetEmbers();
    if (this._embers) this._embers.visible = false;
  }

  /* ------------------------------------------------------------------ */
  /*  state machine                                                     */
  /* ------------------------------------------------------------------ */

  _setState(name) {
    this.state = name;
    this.stateTime = 0;
    this.stage = "";
    this.stageTime = 0;
  }

  _setStage(name) {
    this.stage = name;
    this.stageTime = 0;
  }

  _beginWake() {
    this._setState("wake");
    this.attackCooldown = 1.2;
    this._roar(true);
  }

  _beginStalk(cooldown = null) {
    this._setState("stalk");
    this.stage = "idle";
    const p2 = this._phase === 2;
    if (cooldown === null) {
      cooldown = p2 ? 0.7 + Math.random() * 0.7 : 1.05 + Math.random() * 1.05;
    }
    this.attackCooldown = cooldown;
    this._strafeTimer = 1.4 + Math.random() * 2.2;
  }

  _beginCharge() {
    this._setState("charge");
    this._setStage("windup");
    this._actionHit = false;
    this._moveSpeed = 0;
    this._roar(true);
    this.attackCooldown = this._phase === 2 ? 0.8 : 1.2;
  }

  _beginStomp() {
    this._setState("stomp");
    this._setStage("windup");
    this._actionHit = false;
    this._moveSpeed = 0;
    this.attackCooldown = this._phase === 2 ? 0.85 : 1.25;
  }

  _beginBreath() {
    this._setState("breath");
    this._setStage("windup");
    this._actionHit = false;
    this._breathTicks = 0;
    this._moveSpeed = 0;
    this._useSpecial();
  }

  _beginSummon() {
    this._setState("summon");
    this._setStage("windup");
    this._summonCount = Math.random() < 0.5 ? 2 : 1;
    this._summonDone = false;
    this._moveSpeed = 0;
    this._useSpecial();
  }

  _useSpecial() {
    this._specialCooldown = 4.2;
    this._nextSpecial = this._nextSpecial === "breath" ? "summon" : "breath";
  }

  _beginStagger(duration = null, stage = "hit") {
    if (this.state === "defeat" || this.state === "dead") return;
    const d = duration ?? (this._phase === 2 ? T.stagger2 : T.stagger);
    this._setState("stagger");
    this.stage = stage;
    this._staggerDuration = d;
    this._poise = this._poiseMax;
    this._actionHit = false;
    this._moveSpeed = 0;
    this._telegraphRing.visible = false;
    this._chargePath.visible = false;
    this._breathCone.visible = false;
  }

  _enterPhase2() {
    if (this._phase === 2 || this._defeated) return;
    this._phase = 2;
    this._poiseMax = POISE_MAX_2;
    this._poise = this._poiseMax;
    this._specialCooldown = 2.0;
    this._nextSpecial = "breath";
    this._beginStagger(T.phaseStagger, "phase");
    this._sfx("bossRoar");
    this.cb.onPhase?.(2);
    this.cb.onRoar?.();
    this._triggerShock(5.5, 0xffc46a);
    this._fx("bossRing", this.position.clone(), 5.5, { color: 0xffc46a, duration: 0.9 });
    this._fx("explosion", this.position.clone(), {
      radius: 3.2, color: 0xff7a2a, smoke: true, shockwave: false,
    });
    this._emitBurst(this.position.x, 1.2, this.position.z, 44, 0xffc46a, 3.2);
  }

  _beginDefeat() {
    if (this._defeatStarted) return;
    this._defeatStarted = true;
    this._defeated = true;
    this._hp = 0;
    this._dissolve = 1;
    this._setState("defeat");
    this.stage = "fall";
    this._removeObstacle();
    this._telegraphRing.visible = false;
    this._chargePath.visible = false;
    this._breathCone.visible = false;
    this._shockRing.visible = false;
    this._ringGroup.visible = false;
    this._shadowMesh.visible = false;
    this._sfx("bossDeath");
    this.cb.onDefeat?.();
    this._fx("explosion", this.position.clone(), {
      radius: 4.0, color: 0xff7a2a, smoke: true, shockwave: true,
    });
    this._fx("bossRing", this.position.clone(), 8.0, { color: 0xff7a2a, duration: 1.0 });
    this._triggerShock(8.0, 0xff7a2a);
    this._emitBurst(this.position.x, 1.4, this.position.z, 70, 0xff7a2a, 4.2);
  }

  /* ------------------------------------------------------------------ */
  /*  update                                                            */
  /* ------------------------------------------------------------------ */

  /**
   * Advance AI, animation and visuals.
   * @param {number} dt
   * @param {number} time
   */
  update(dt, time) {
    if (!this.group || !this._spawned) return;
    if (!(dt > 0)) return;
    if (dt > 0.1) dt = 0.1;

    this._animTime += dt;
    const t = Number.isFinite(time) ? time : this._animTime;

    this.stateTime += dt;
    this.stageTime += dt;
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this._specialCooldown = Math.max(0, this._specialCooldown - dt);
    this.hitFlash = Math.max(0, this.hitFlash - dt * 4.2);

    if (this._poiseRegenDelay > 0) {
      this._poiseRegenDelay = Math.max(0, this._poiseRegenDelay - dt);
    } else if (this.state !== "stagger" && this.state !== "defeat") {
      this._poise = Math.min(this._poiseMax, this._poise + 16 * dt);
    }

    switch (this.state) {
      case "wake":
        this._facePlayer(dt, 3.5);
        if (this.stateTime >= T.wake) this._beginStalk(0.45);
        break;
      case "stalk":
        this._updateStalk(dt);
        break;
      case "charge":
        this._updateCharge(dt);
        break;
      case "stomp":
        this._updateStomp(dt);
        break;
      case "breath":
        this._updateBreath(dt);
        break;
      case "summon":
        this._updateSummon(dt);
        break;
      case "stagger":
        if (this.stateTime >= this._staggerDuration) {
          this._beginStalk(this._phase === 2 ? 0.55 : 0.8);
        }
        break;
      case "defeat":
        this._updateDefeat(dt);
        break;
      case "dead":
        this._updateEmbers(dt);
        return;
      case "idle":
      default:
        return;
    }

    this._resolvePlayerOverlap();
    this._syncObstacle();
    this._updateVisuals(dt, t);
    this._updateTelegraphs(dt, t);
    this._updateEmbers(dt);
    this._updateFlash();
  }

  _facePlayer(dt, rate = 6) {
    const p = this.player?.position;
    if (!p) return;
    const dx = p.x - this.group.position.x;
    const dz = p.z - this.group.position.z;
    if (Math.abs(dx) + Math.abs(dz) < 1e-4) return;
    const target = Math.atan2(dx, dz);
    const k = 1 - Math.pow(0.001, dt * (rate / 6));
    this.group.rotation.y = lerpAngle(this.group.rotation.y, target, clamp(k, 0, 1));
  }

  _updateStalk(dt) {
    const gp = this.group.position;
    const p = this.player?.position;
    if (!p) return;

    const dx = p.x - gp.x;
    const dz = p.z - gp.z;
    const dist = Math.hypot(dx, dz);
    const nx = dist > 1e-4 ? dx / dist : 0;
    const nz = dist > 1e-4 ? dz / dist : 1;
    const p2 = this._phase === 2;

    this._facePlayer(dt, p2 ? 8 : 6);

    // Hold a working distance: close when far, stop just outside stomp range,
    // and back up if the player crowds the mask.
    let forwardSpeed = 0;
    if (dist > 8.4) forwardSpeed = p2 ? 3.1 : 2.3;
    else if (dist > 6.4) forwardSpeed = p2 ? 1.35 : 0.8;
    else if (dist < 3.7) forwardSpeed = p2 ? -1.5 : -1.0;

    let sideSpeed = 0;
    if (this.attackCooldown > 0.2 && dist > 4.6 && dist < 14) {
      this._strafeTimer -= dt;
      if (this._strafeTimer <= 0) {
        this._strafeDir *= -1;
        this._strafeTimer = 2.0 + Math.random() * 2.6;
      }
      sideSpeed = (p2 ? 1.05 : 0.6) * this._strafeDir;
    }

    gp.x += (nx * forwardSpeed - nz * sideSpeed) * dt;
    gp.z += (nz * forwardSpeed + nx * sideSpeed) * dt;
    gp.x = clamp(gp.x, -BOUNDS, BOUNDS);
    gp.z = clamp(gp.z, -BOUNDS, BOUNDS);
    this._moveSpeed = Math.abs(forwardSpeed) + Math.abs(sideSpeed);

    if (this.attackCooldown > 0) return;

    // Phase 2 specials alternate: breath, summon, breath, summon…
    if (p2 && this._specialCooldown <= 0) {
      if (this._nextSpecial === "summon") {
        this._beginSummon();
        return;
      }
      if (this._nextSpecial === "breath" && dist > 4.4) {
        this._beginBreath();
        return;
      }
    }

    if (dist <= (p2 ? 8.0 : 6.6)) this._beginStomp();
    else if (dist <= 30) this._beginCharge();
  }

  _updateCharge(dt) {
    const p2 = this._phase === 2;

    if (this.stage === "windup") {
      this._facePlayer(dt, p2 ? 10 : 8);
      this._moveSpeed = 0;
      const dur = p2 ? T.chargeWindup2 : T.chargeWindup;
      if (this.stageTime >= dur) {
        this._setStage("dash");
        this._chargeDir.set(Math.sin(this.group.rotation.y), 0, Math.cos(this.group.rotation.y));
        this._emitBurst(
          this.group.position.x - this._chargeDir.x * 1.4,
          0.16,
          this.group.position.z - this._chargeDir.z * 1.4,
          12, 0xff7a2a, 1.4,
        );
      }
      return;
    }

    if (this.stage === "dash") {
      const speed = p2 ? 11.5 : 9.5;
      const gp = this.group.position;
      gp.x += this._chargeDir.x * speed * dt;
      gp.z += this._chargeDir.z * speed * dt;
      gp.x = clamp(gp.x, -BOUNDS, BOUNDS);
      gp.z = clamp(gp.z, -BOUNDS, BOUNDS);
      this._moveSpeed = speed;

      const dx = this.player.position.x - gp.x;
      const dz = this.player.position.z - gp.z;
      const d = Math.hypot(dx, dz);
      if (!this._actionHit && d < 3.0) {
        this._actionHit = true;
        this._hitPlayer(p2 ? 22 : 18, this._chargeDir.x, this._chargeDir.z, 0.9);
        this._triggerShock(3.6, 0xff7a2a);
        this._emitBurst(
          gp.x + this._chargeDir.x * 1.4, 0.8, gp.z + this._chargeDir.z * 1.4,
          18, 0xff7a2a, 2.6,
        );
        this._setStage("recover");
        return;
      }

      const dashDur = p2 ? T.chargeDash2 : T.chargeDash;
      if (this.stageTime >= dashDur) {
        this._setStage("recover");
        return;
      }

      // Hoof embers trailing the dash.
      this._emberAccum += dt * 30;
      while (this._emberAccum >= 1) {
        this._emberAccum -= 1;
        this._emitEmber(
          gp.x - this._chargeDir.x * 1.6 + (Math.random() - 0.5) * 1.0,
          0.14 + Math.random() * 0.3,
          gp.z - this._chargeDir.z * 1.6 + (Math.random() - 0.5) * 1.0,
          -this._chargeDir.x * (1 + Math.random() * 2),
          0.7 + Math.random(),
          -this._chargeDir.z * (1 + Math.random() * 2),
          0.5 + Math.random() * 0.4,
          1.0, 0.45, 0.12,
        );
      }
      return;
    }

    // Recover — the beast skids and turns back toward the player.
    this._moveSpeed = Math.max(0, 2.4 - this.stageTime * 5);
    this._facePlayer(dt, 3.5);
    if (this.stageTime >= (p2 ? T.chargeRecover2 : T.chargeRecover)) {
      this._beginStalk();
    }
  }

  _updateStomp(dt) {
    const p2 = this._phase === 2;

    if (this.stage === "windup") {
      this._facePlayer(dt, 5);
      this._moveSpeed = 0;
      if (this.stageTime >= (p2 ? T.stompWindup2 : T.stompWindup)) {
        this._setStage("impact");
        this._doStompImpact();
      }
      return;
    }

    if (this.stage === "impact") {
      this._moveSpeed = 0;
      if (this.stageTime >= T.stompImpact) this._setStage("recover");
      return;
    }

    this._moveSpeed = 0;
    if (this.stageTime >= (p2 ? T.stompRecover2 : T.stompRecover)) {
      this._beginStalk();
    }
  }

  _doStompImpact() {
    const p2 = this._phase === 2;
    const radius = p2 ? 8.1 : 6.7;
    const gp = this.group.position;

    this._sfx("explosion", p2 ? 1.15 : 0.85);
    this.cb.onShockwave?.(this.position.clone(), radius);
    this._triggerShock(radius, 0xffc46a);
    this._fx("bossRing", this.position.clone(), radius, { color: 0xffc46a, duration: 0.55 });
    this._fx("explosion", this.position.clone(), {
      radius: 2.6, color: 0xff7a2a, smoke: true, shockwave: false,
    });
    this._fx("impact", this._v1.set(gp.x, 0.05, gp.z).clone(), this._v2.set(0, 1, 0).clone(), "dirt", {
      color: 0xffc46a, count: 18,
    });
    this._emitBurst(gp.x, 0.15, gp.z, 34, 0xffc46a, 3.4);

    const p = this.player?.position;
    if (!p) return;
    const dx = p.x - gp.x;
    const dz = p.z - gp.z;
    const d = Math.hypot(dx, dz);
    if (d < radius) {
      const nx = d > 1e-4 ? dx / d : 0;
      const nz = d > 1e-4 ? dz / d : 1;
      const base = p2 ? 18 : 14;
      const amount = Math.round(base * (1 - 0.5 * clamp(d / radius, 0, 1)));
      this._hitPlayer(amount, nx, nz, 0.55, 2.4);
    }
  }

  _updateBreath(dt) {
    const p2 = this._phase === 2;

    if (this.stage === "windup") {
      this._facePlayer(dt, 7);
      this._moveSpeed = 0;
      if (this.stageTime >= (p2 ? T.breathWindup2 : T.breathWindup)) {
        this._setStage("active");
        this._breathDir.set(Math.sin(this.group.rotation.y), 0, Math.cos(this.group.rotation.y));
        this._breathTicks = 0;
        this._sfx("bossRoar");
      }
      return;
    }

    if (this.stage === "active") {
      this._moveSpeed = 0;

      const mouth = this._mouthGlow.getWorldPosition(this._v1);
      const fx = this._breathDir.x;
      const fz = this._breathDir.z;
      this._emberAccum += dt * 52;
      while (this._emberAccum >= 1) {
        this._emberAccum -= 1;
        const spread = (Math.random() - 0.5) * 0.7;
        const up = (Math.random() - 0.2) * 1.2;
        const speed = 7 + Math.random() * 5;
        const vx = fx * speed + -fz * spread * speed;
        const vz = fz * speed + fx * spread * speed;
        this._emitEmber(
          mouth.x, mouth.y, mouth.z,
          vx, up, vz,
          0.55 + Math.random() * 0.45,
          1.0, 0.55 + Math.random() * 0.25, 0.12,
        );
      }

      if (this._breathTicks === 0 && this.stageTime >= 0.2) {
        this._breathTicks = 1;
        this._breathDamageTick();
      } else if (this._breathTicks === 1 && this.stageTime >= 0.62) {
        this._breathTicks = 2;
        this._breathDamageTick();
      }

      if (this.stageTime >= (p2 ? T.breathActive2 : T.breathActive)) {
        this._setStage("recover");
      }
      return;
    }

    this._moveSpeed = 0;
    this._facePlayer(dt, 2.5);
    if (this.stageTime >= (p2 ? T.breathRecover2 : T.breathRecover)) {
      this._beginStalk();
    }
  }

  _breathDamageTick() {
    const p = this.player?.position;
    if (!p) return;
    const gp = this.group.position;
    const dx = p.x - gp.x;
    const dz = p.z - gp.z;
    const d = Math.hypot(dx, dz);
    const p2 = this._phase === 2;
    const range = p2 ? 15.5 : 14;
    if (d > range || d < 0.5) return;
    const halfAngle = p2 ? 0.34 : 0.3;
    const dot = (dx * this._breathDir.x + dz * this._breathDir.z) / Math.max(d, 1e-4);
    if (dot < Math.cos(halfAngle)) return;
    const nx = dx / d;
    const nz = dz / d;
    this._hitPlayer(p2 ? 8 : 6, nx, nz, 0.18, 1.5);
  }

  _updateSummon(dt) {
    const p2 = this._phase === 2;
    if (this.stage === "windup") {
      this._facePlayer(dt, 4.5);
      this._moveSpeed = 0;
      if (this.stageTime >= (p2 ? T.summonWindup2 : T.summonWindup)) {
        this._setStage("recover");
        if (!this._summonDone) {
          this._summonDone = true;
          this._doSummon();
        }
      }
      return;
    }

    this._moveSpeed = 0;
    if (this.stageTime >= (p2 ? T.summonRecover2 : T.summonRecover)) {
      this._beginStalk(0.7);
    }
  }

  _doSummon() {
    const gp = this.group.position;
    this._sfx("bossRoar");
    this.cb.onSummon?.(this._summonCount);
    this._triggerShock(5.0, 0xffc46a);
    this._fx("bossRing", this.position.clone(), 5.0, { color: 0xffc46a, duration: 0.75 });
    this._fx("explosion", this.position.clone(), {
      radius: 2.8, color: 0xffc46a, smoke: true, shockwave: false,
    });
    this._emitBurst(gp.x, 1.2, gp.z, 36, 0xffc46a, 3.0);
  }

  _updateDefeat(dt) {
    const elapsed = this.stateTime;
    const fall = clamp(elapsed / T.defeatFall, 0, 1);
    const e = easeOutCubic(fall);
    this.group.rotation.z = -1.28 * e;
    this.group.rotation.x = 0.08 * e;
    this.body.position.y = -0.16 * e;
    this.head.rotation.x = 0.25 * e;
    this._moveSpeed = 0;

    const fade = elapsed <= T.defeatFall
      ? 1
      : 1 - clamp((elapsed - T.defeatFall) / (T.defeat - T.defeatFall), 0, 1);
    this._dissolve = fade;
    this._applyFade(Math.max(0.001, fade));

    this._emberAccum += dt * 42;
    while (this._emberAccum >= 1) {
      this._emberAccum -= 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 1.8;
      this._emitEmber(
        this.group.position.x + Math.cos(a) * r,
        0.4 + Math.random() * 2.2,
        this.group.position.z + Math.sin(a) * r,
        Math.cos(a) * (0.4 + Math.random()),
        0.7 + Math.random() * 1.4,
        Math.sin(a) * (0.4 + Math.random()),
        0.7 + Math.random() * 0.7,
        1.0, 0.45 + Math.random() * 0.3, 0.1,
      );
    }

    if (elapsed >= T.defeat) {
      this.group.visible = false;
      this.state = "dead";
      this.stage = "done";
      this._embers.visible = false;
    }
  }

  /* ------------------------------------------------------------------ */
  /*  player interaction                                                */
  /* ------------------------------------------------------------------ */

  _hitPlayer(amount, nx, nz, push = 0, spread = 1.5) {
    if (!this.player?.position) return;
    this.cb.onPlayerHit?.({ amount, source: this });
    if (push > 0) {
      this.player.position.x += nx * push;
      this.player.position.z += nz * push;
    }
    const p = this.player.position;
    this._emitBurst(p.x, 1.1, p.z, 7, 0xff6a2a, spread);
  }

  _resolvePlayerOverlap() {
    const p = this.player?.position;
    if (!p || this.state === "defeat" || this.state === "dead") return;
    const gp = this.group.position;
    let dx = p.x - gp.x;
    let dz = p.z - gp.z;
    let d = Math.hypot(dx, dz);
    if (d >= PLAYER_CLEARANCE) return;
    if (d < 1e-4) {
      dx = Math.sin(this.group.rotation.y);
      dz = Math.cos(this.group.rotation.y);
      d = 1;
    }
    const nx = dx / d;
    const nz = dz / d;
    p.x = gp.x + nx * PLAYER_CLEARANCE;
    p.z = gp.z + nz * PLAYER_CLEARANCE;

    const v = this.player.velocity;
    if (v) {
      const inward = v.x * nx + v.z * nz;
      if (inward < 0) {
        v.x -= inward * nx * 0.65;
        v.z -= inward * nz * 0.65;
      }
    }
  }

  _addObstacle() {
    if (!this.player || this._obstacle) return;
    if (!Array.isArray(this.player.obstacles)) return;
    this._obstacle = { x: this.group.position.x, z: this.group.position.z, r: 2.22 };
    this.player.obstacles.push(this._obstacle);
  }

  _syncObstacle() {
    if (!this._obstacle) return;
    this._obstacle.x = this.group.position.x;
    this._obstacle.z = this.group.position.z;
  }

  _removeObstacle() {
    if (!this._obstacle) return;
    const list = this.player?.obstacles;
    if (Array.isArray(list)) {
      const i = list.indexOf(this._obstacle);
      if (i >= 0) list.splice(i, 1);
    }
    this._obstacle = null;
  }

  /* ------------------------------------------------------------------ */
  /*  animation / visuals                                               */
  /* ------------------------------------------------------------------ */

  _updateVisuals(dt, t) {
    const p2 = this._phase === 2;
    const st = this.state;
    const stage = this.stage;
    const k = this.stageTime;

    let bodyY = Math.sin(t * 2.2) * 0.024;
    let bodyPitch = Math.sin(t * 1.1) * 0.008;
    let bodyRoll = 0;
    let headPitch = Math.sin(t * 1.4 + 0.7) * 0.032;
    let headYaw = Math.sin(t * 0.6) * 0.035;
    let frontLift = 0;

    this._stride += dt * (this._moveSpeed > 2 ? 10.5 : (this._moveSpeed > 0.15 ? 5.6 : 2.0));
    const walkAmp = st === "charge" && stage === "dash"
      ? 0.6
      : clamp(this._moveSpeed * 0.11, 0.025, 0.34);
    const swing = Math.sin(this._stride) * walkAmp;

    let legL = swing;
    let legR = -swing;
    let hindL = -swing * 0.85;
    let hindR = swing * 0.85;

    switch (st) {
      case "wake": {
        const w = easeOutCubic(clamp(this.stateTime / T.wake, 0, 1));
        bodyY -= 0.48 * (1 - w);
        bodyPitch += 0.12 * (1 - w);
        headPitch += 0.45 * (1 - w);
        legL = legR = hindL = hindR = 0;
        break;
      }
      case "charge": {
        if (stage === "windup") {
          const w = clamp(k / (p2 ? T.chargeWindup2 : T.chargeWindup), 0, 1);
          bodyPitch -= 0.18 * easeOutCubic(w);
          headPitch += 0.24 * easeOutCubic(w);
          bodyY -= 0.12 * easeOutCubic(w);
          legL = legR = 0.42 * easeOutCubic(w);
          hindL = hindR = -0.16 * easeOutCubic(w);
        } else if (stage === "dash") {
          bodyPitch += 0.12;
          headPitch += 0.17;
          bodyY += Math.sin(this._stride * 2) * 0.045;
          legL = swing * 1.4;
          legR = -swing * 1.4;
          hindL = -swing * 1.2;
          hindR = swing * 1.2;
        } else {
          const w = clamp(k / (p2 ? T.chargeRecover2 : T.chargeRecover), 0, 1);
          bodyY -= 0.16 * (1 - w);
          bodyPitch += 0.08 * (1 - w);
          headPitch += 0.1 * (1 - w);
          legL = legR = 0.1 * (1 - w);
        }
        break;
      }
      case "stomp": {
        if (stage === "windup") {
          const w = clamp(k / (p2 ? T.stompWindup2 : T.stompWindup), 0, 1);
          const e = easeOutCubic(w);
          bodyPitch -= 0.26 * e;
          bodyY += 0.06 * e;
          headPitch -= 0.16 * e;
          frontLift = -0.98 * e;
        } else if (stage === "impact") {
          bodyPitch += 0.18;
          bodyY -= 0.18;
          headPitch += 0.22;
          frontLift = 0.24;
        } else {
          const w = clamp(k / (p2 ? T.stompRecover2 : T.stompRecover), 0, 1);
          bodyY -= 0.08 * (1 - w);
          frontLift = 0.16 * (1 - w);
        }
        break;
      }
      case "breath": {
        if (stage === "windup") {
          const w = easeOutCubic(clamp(k / (p2 ? T.breathWindup2 : T.breathWindup), 0, 1));
          bodyPitch -= 0.16 * w;
          bodyY += 0.04 * w;
          headPitch -= 0.24 * w;
          frontLift = -0.22 * w;
        } else if (stage === "active") {
          bodyPitch += 0.06 + Math.sin(t * 28) * 0.012;
          headPitch += 0.1 + Math.sin(t * 31) * 0.01;
          bodyY += 0.02;
          frontLift = 0.12;
        } else {
          const w = clamp(k / (p2 ? T.breathRecover2 : T.breathRecover), 0, 1);
          bodyY -= 0.08 * (1 - w);
          headPitch += 0.06 * (1 - w);
        }
        break;
      }
      case "summon": {
        if (stage === "windup") {
          const w = easeOutCubic(clamp(k / (p2 ? T.summonWindup2 : T.summonWindup), 0, 1));
          bodyPitch -= 0.2 * w;
          bodyY += 0.07 * w;
          headPitch -= 0.3 * w;
          bodyRoll = Math.sin(t * 9) * 0.012 * w;
        } else {
          const w = clamp(k / (p2 ? T.summonRecover2 : T.summonRecover), 0, 1);
          bodyY -= 0.1 * (1 - w);
        }
        break;
      }
      case "stagger": {
        const w = this.stage === "phase"
          ? Math.sin(clamp(this.stateTime / this._staggerDuration, 0, 1) * Math.PI) * 0.5
          : 0.75;
        bodyY -= 0.2 * w;
        bodyPitch += 0.12 * w;
        headPitch += 0.34 * w;
        bodyRoll = Math.sin(t * 1.6) * 0.05 * w;
        legL = -0.25 * w;
        legR = 0.2 * w;
        hindL = 0.2 * w;
        hindR = -0.25 * w;
        break;
      }
      case "defeat": {
        const w = easeOutCubic(clamp(this.stateTime / T.defeatFall, 0, 1));
        bodyY -= 0.12 * w;
        headPitch += 0.2 * w;
        legL = legR = hindL = hindR = 0;
        break;
      }
      default:
        break;
    }

    this.body.position.y = bodyY;
    this.body.rotation.x = bodyPitch;
    this.body.rotation.z = bodyRoll;
    this.head.rotation.x = headPitch;
    this.head.rotation.y = headYaw;
    if (this.tail) {
      this.tail.rotation.y = Math.sin(t * 1.35) * 0.13 + (st === "breath" && stage === "active" ? 0.08 : 0);
      this.tail.rotation.x = Math.sin(t * 1.05 + 1.2) * 0.045 - 0.02;
    }

    // Leg cycle; stomp lifts both front legs together.
    const legOrder = [legL, legR, hindL, hindR];
    for (let i = 0; i < this.legs.length; i++) {
      const leg = this.legs[i];
      let rx = legOrder[i] || 0;
      if (leg.front) rx += frontLift;
      leg.group.rotation.x = rx;
      leg.group.rotation.z = leg.baseZ + (st === "stagger" ? leg.side * 0.1 : 0);
    }

    // Eye / mouth glow. Phase 2 burns hotter.
    const eyeBase = p2 ? 1.16 : 0.92;
    const eyePulse = 0.84 + Math.sin(t * 4.2) * 0.12 + (st === "defeat" ? -0.4 : 0);
    const fade = this._dissolve;
    if (this._eyeMat) {
      this._eyeMat.opacity = clamp(eyeBase * eyePulse * fade, 0, 1);
      const eyeScale = (p2 ? 0.42 : 0.33) * (1 + (st === "charge" && stage === "windup" ? 0.25 : 0));
      this._eyeL.scale.setScalar(eyeScale);
      this._eyeR.scale.setScalar(eyeScale);
    }
    if (this._mouthMat) {
      const breathing = st === "breath" && (stage === "active" || stage === "windup");
      const chargeUp = st === "breath" && stage === "windup"
        ? easeOutCubic(clamp(k / (p2 ? T.breathWindup2 : T.breathWindup), 0, 1))
        : 0;
      this._mouthMat.opacity = clamp((breathing ? (stage === "active" ? 0.85 : 0.25 + chargeUp * 0.65) : 0.14) * fade, 0, 1);
      this._mouthGlow.scale.setScalar(breathing ? (stage === "active" ? 1.25 + Math.sin(t * 24) * 0.08 : 0.7 + chargeUp * 0.5) : 0.58);
    }
    if (this._auraMat) {
      this._auraMat.opacity = (p2 ? 0.24 : 0.145) * (0.85 + Math.sin(t * 2.3) * 0.15) * fade;
    }
    if (this._chestGlowMat) {
      const pulse = 0.8 + Math.sin(t * 3.1) * 0.15 + (st === "defeat" ? -0.5 : 0);
      this._chestGlowMat.opacity = clamp((p2 ? 0.2 : 0.12) * pulse * fade, 0, 1);
      this._chestGlow.scale.setScalar(0.6 + Math.sin(t * 2.7) * 0.05);
    }
    if (this._tailGlowMat) {
      const pulse = 0.75 + Math.sin(t * 2.4 + 1.1) * 0.2;
      this._tailGlowMat.opacity = clamp((p2 ? 0.36 : 0.22) * pulse * fade, 0, 1);
      this._tailGlow.scale.setScalar(0.55 + Math.sin(t * 2.1 + 0.7) * 0.06);
    }

    // Ground ring identity pulse.
    if (this._ringGroup && this._ringGroup.visible) {
      this._ringGroup.rotation.y = t * (p2 ? 0.34 : 0.16);
      this._ringGroup.scale.setScalar(1 + Math.sin(t * 2.1) * 0.012);
      this.mats.ring.color.setHex(p2 ? 0xff7a2a : 0xc93a26);
      this.mats.ring.opacity = (p2 ? 0.44 : 0.3) + Math.sin(t * 3.4) * 0.06;
      this.mats.ringThin.opacity = (p2 ? 0.24 : 0.14) + Math.sin(t * 2.7 + 1.3) * 0.04;
    }
    if (this._shadowMesh && this._shadowMesh.visible) {
      this.mats.shadow.opacity = 0.58 + Math.sin(t * 2.2) * 0.03;
    }

    this._updateAmbientEmbers(dt);
  }

  _updateAmbientEmbers(dt) {
    if (!this._embers || !this._embers.visible) return;
    if (this.state === "defeat" || this.state === "dead") return;
    this._ambientEmberTimer -= dt;
    if (this._ambientEmberTimer > 0) return;
    const p2 = this._phase === 2;
    this._ambientEmberTimer = p2 ? 0.085 : 0.19;

    const yaw = this.group.rotation.y;
    const a = Math.random() * Math.PI * 2;
    const r = 0.3 + Math.random() * 0.9;
    const lx = Math.cos(a) * r;
    const lz = -0.25 + Math.sin(a) * 0.75;
    const y = 1.35 + Math.random() * 1.0;
    const wx = this.group.position.x + lx * Math.cos(yaw) + lz * Math.sin(yaw);
    const wz = this.group.position.z - lx * Math.sin(yaw) + lz * Math.cos(yaw);
    this._emitEmber(
      wx, y, wz,
      (Math.random() - 0.5) * 0.22,
      0.35 + Math.random() * 0.5,
      (Math.random() - 0.5) * 0.22,
      0.6 + Math.random() * 0.7,
      1.0, 0.48 + Math.random() * 0.25, 0.1,
    );
  }

  _updateTelegraphs(dt, t) {
    if (this._telegraphRing) this._telegraphRing.visible = false;
    if (this._chargePath) this._chargePath.visible = false;
    if (this._breathCone) this._breathCone.visible = false;

    const p2 = this._phase === 2;
    const st = this.state;
    const stage = this.stage;
    const k = this.stageTime;

    if (st === "stomp" && stage === "windup") {
      const dur = p2 ? T.stompWindup2 : T.stompWindup;
      const w = clamp(k / dur, 0, 1);
      const radius = p2 ? 8.1 : 6.7;
      this._telegraphRing.visible = true;
      this._telegraphRing.scale.setScalar(lerp(1.8, radius, easeOutCubic(w)));
      this._telegraphRing.material.opacity = 0.22 + w * 0.4 + Math.sin(t * 18) * 0.05;
      this._telegraphRing.material.color.setHex(w > 0.78 ? 0xff7a2a : 0xffc46a);
    } else if (st === "charge" && stage === "windup") {
      const dur = p2 ? T.chargeWindup2 : T.chargeWindup;
      const w = clamp(k / dur, 0, 1);
      this._chargePath.visible = true;
      this._chargePath.scale.set(1, 2.5 + w * 6.8, 1);
      this._chargePath.material.opacity = 0.11 + w * 0.15 + Math.sin(t * 22) * 0.025;
      this._chargePath.material.color.setHex(w > 0.8 ? 0xffc46a : 0xff6a2a);
    } else if (st === "summon" && stage === "windup") {
      const dur = p2 ? T.summonWindup2 : T.summonWindup;
      const w = clamp(k / dur, 0, 1);
      this._telegraphRing.visible = true;
      this._telegraphRing.scale.setScalar(lerp(2.8, 4.8, easeOutCubic(w)));
      this._telegraphRing.material.opacity = 0.16 + w * 0.32 + Math.sin(t * 12) * 0.04;
      this._telegraphRing.material.color.setHex(w > 0.8 ? 0xffc46a : 0xb5342a);
    } else if (st === "breath" && (stage === "windup" || stage === "active")) {
      const range = p2 ? 15.5 : 14;
      const windup = p2 ? T.breathWindup2 : T.breathWindup;
      this._breathCone.visible = true;
      if (stage === "windup") {
        const w = clamp(k / windup, 0, 1);
        this._breathCone.scale.set(lerp(2, range, easeOutCubic(w)), lerp(2, range, easeOutCubic(w)), 1);
        this._breathCone.material.opacity = 0.06 + w * 0.18;
      } else {
        this._breathCone.scale.set(range, range, 1);
        this._breathCone.material.opacity = 0.2 + Math.sin(t * 14) * 0.05;
      }
      this._breathCone.material.color.setHex(stage === "active" ? 0xff7a2a : 0xffc46a);
    }

    // Expanding shock ring; independent of the boss state so it can outlive a
    // cancelled telegraph.
    if (this._shockActive) {
      this._shockAge += dt;
      const w = clamp(this._shockAge / this._shockDuration, 0, 1);
      this._shockRing.visible = true;
      this._shockRing.scale.setScalar(lerp(0.8, this._shockRadius, easeOutCubic(w)));
      this._shockRing.material.opacity = (1 - w) * 0.6;
      if (w >= 1) this._shockActive = false;
    } else {
      this._shockRing.visible = false;
    }
  }

  _triggerShock(radius, color) {
    if (!this._shockRing) return;
    this._shockRadius = radius;
    this._shockAge = 0;
    this._shockActive = true;
    this._shockRing.material.color.setHex(color);
  }

  /* ------------------------------------------------------------------ */
  /*  embers                                                           */
  /* ------------------------------------------------------------------ */

  _emitEmber(x, y, z, vx, vy, vz, ttl, r, g, b) {
    if (!this._embers) return;
    const cap = this._emberData.length;
    const p = this._emberData[this._emberCursor];
    this._emberCursor = (this._emberCursor + 1) % cap;
    if (p.life >= p.ttl) this._emberAlive++;
    p.pos.set(x, y, z);
    p.vel.set(vx, vy, vz);
    p.life = 0;
    p.ttl = ttl;
    p.r = r;
    p.g = g;
    p.b = b;
  }

  _emitBurst(x, y, z, count, color, speed = 2.5) {
    const c = color || 0xff7a2a;
    const r = ((c >> 16) & 255) / 255;
    const g = ((c >> 8) & 255) / 255;
    const b = (c & 255) / 255;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = 0.4 + Math.random() * 1.2;
      const sp = speed * (0.4 + Math.random() * 0.8);
      this._emitEmber(
        x + (Math.random() - 0.5) * 0.4,
        y + (Math.random() - 0.5) * 0.3,
        z + (Math.random() - 0.5) * 0.4,
        Math.cos(a) * sp,
        up * speed * 0.55,
        Math.sin(a) * sp,
        0.55 + Math.random() * 0.8,
        r, g, b,
      );
    }
  }

  _updateEmbers(dt) {
    if (!this._embers || !this._embers.visible) return;
    const pos = this._emberGeo.attributes.position.array;
    const col = this._emberGeo.attributes.color.array;
    let alive = 0;
    for (let i = 0; i < this._emberData.length; i++) {
      const p = this._emberData[i];
      if (p.life >= p.ttl) {
        pos[i * 3 + 1] = -999;
        col[i * 3] = 0;
        col[i * 3 + 1] = 0;
        col[i * 3 + 2] = 0;
        continue;
      }
      p.life += dt;
      p.pos.x += p.vel.x * dt;
      p.pos.y += p.vel.y * dt;
      p.pos.z += p.vel.z * dt;
      p.vel.x *= 0.985;
      p.vel.z *= 0.985;
      p.vel.y += 0.85 * dt;

      const life = 1 - clamp(p.life / p.ttl, 0, 1);
      const k = life * life;
      pos[i * 3] = p.pos.x;
      pos[i * 3 + 1] = p.pos.y;
      pos[i * 3 + 2] = p.pos.z;
      col[i * 3] = p.r * k;
      col[i * 3 + 1] = p.g * k;
      col[i * 3 + 2] = p.b * k;
      alive++;
    }
    this._emberAlive = alive;
    this._emberGeo.attributes.position.needsUpdate = true;
    this._emberGeo.attributes.color.needsUpdate = true;
  }

  _resetEmbers() {
    if (!this._emberData) return;
    for (const p of this._emberData) {
      p.life = 0;
      p.ttl = 0;
      p.pos.set(0, -999, 0);
      p.vel.set(0, 0, 0);
    }
    if (this._emberGeo) {
      const pos = this._emberGeo.attributes.position.array;
      const col = this._emberGeo.attributes.color.array;
      for (let i = 0; i < this._emberData.length; i++) {
        pos[i * 3 + 1] = -999;
        col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0;
      }
      this._emberGeo.attributes.position.needsUpdate = true;
      this._emberGeo.attributes.color.needsUpdate = true;
    }
    this._emberAlive = 0;
    this._emberAccum = 0;
  }

  /* ------------------------------------------------------------------ */
  /*  materials                                                         */
  /* ------------------------------------------------------------------ */

  _updateFlash() {
    if (this.hitFlash > 0.001) {
      const k = clamp(this.hitFlash * 0.9, 0, 1);
      for (const e of this._flashMats) {
        if (!e.mat.emissive) continue;
        e.mat.emissive.copy(e.baseEmissive).lerp(FLASH_COLOR, k);
        e.mat.emissiveIntensity = e.baseIntensity + this.hitFlash * 2.3;
      }
      this._flashDirty = true;
    } else if (this._flashDirty) {
      for (const e of this._flashMats) {
        if (!e.mat.emissive) continue;
        e.mat.emissive.copy(e.baseEmissive);
        e.mat.emissiveIntensity = e.baseIntensity;
      }
      this._flashDirty = false;
    }
  }

  _applyFade(k) {
    for (const o of this._matOriginals) {
      const mat = o.mat;
      if (k < 0.999) {
        if (!mat.transparent) {
          mat.transparent = true;
          mat.depthWrite = false;
          mat.needsUpdate = true;
        }
        mat.opacity = o.opacity * k;
      } else if (mat.transparent !== o.transparent || mat.depthWrite !== o.depthWrite) {
        mat.transparent = o.transparent;
        mat.depthWrite = o.depthWrite;
        mat.opacity = o.opacity;
        mat.needsUpdate = true;
      }
    }
  }

  _restoreMaterials() {
    for (const o of this._matOriginals) {
      const mat = o.mat;
      if (mat.transparent !== o.transparent || mat.depthWrite !== o.depthWrite) {
        mat.transparent = o.transparent;
        mat.depthWrite = o.depthWrite;
        mat.needsUpdate = true;
      }
      mat.opacity = o.opacity;
      if (mat.emissive && o.emissive) mat.emissive.copy(o.emissive);
      if (mat.emissive) mat.emissiveIntensity = o.emissiveIntensity;
    }
    this._flashDirty = false;
    if (this._eyeMat) this._eyeMat.opacity = 0.92;
    if (this._mouthMat) this._mouthMat.opacity = 0.22;
    if (this._auraMat) this._auraMat.opacity = 0.11;
    if (this._chestGlowMat) this._chestGlowMat.opacity = 0.12;
    if (this._tailGlowMat) this._tailGlowMat.opacity = 0.22;
    if (this.mats?.shadow) this.mats.shadow.opacity = 0.62;
    if (this.mats?.ring) this.mats.ring.color.setHex(0xc93a26);
    if (this._ringGroup) this._ringGroup.visible = true;
  }

  /* ------------------------------------------------------------------ */
  /*  combat API                                                        */
  /* ------------------------------------------------------------------ */

  /**
   * Analytic ray against the head sphere and three body spheres.
   * @param {THREE.Vector3} origin
   * @param {THREE.Vector3} dir
   * @param {number} [maxDist]
   * @returns {{point:THREE.Vector3, distance:number, part:"head"|"body", multiplier:number}|null}
   */
  raycast(origin, dir, maxDist = 120) {
    if (!this.alive || !this.group || !this.head) return null;

    this.group.updateMatrixWorld(true);
    this.head.updateMatrixWorld(true);

    const ray = this._rayDir.copy(dir);
    const len = ray.length();
    if (len < 1e-6) return null;
    ray.multiplyScalar(1 / len);

    const scale = (Math.abs(this.group.scale.x) + Math.abs(this.group.scale.y) + Math.abs(this.group.scale.z)) / 3;
    let best = Infinity;
    let bestPart = null;
    let bestMult = 1;

    const headCenter = this._v1.copy(this._headOffset).applyMatrix4(this.head.matrixWorld);
    let t = this._raySphere(origin, ray, headCenter, 0.95 * scale);
    if (t < best) {
      best = t;
      bestPart = "head";
      bestMult = 1.8;
    }

    for (let i = 0; i < this._bodySpheres.length; i++) {
      const sph = this._bodySpheres[i];
      const center = this._v2.copy(sph.center).applyMatrix4(this.group.matrixWorld);
      t = this._raySphere(origin, ray, center, sph.radius * scale);
      if (t < best) {
        best = t;
        bestPart = "body";
        bestMult = 1;
      }
    }

    if (!bestPart || best > maxDist) return null;
    return {
      point: new THREE.Vector3().copy(origin).addScaledVector(ray, best),
      distance: best,
      part: bestPart,
      multiplier: bestMult,
    };
  }

  _raySphere(origin, dir, center, radius) {
    const ox = origin.x - center.x;
    const oy = origin.y - center.y;
    const oz = origin.z - center.z;
    const b = ox * dir.x + oy * dir.y + oz * dir.z;
    const c = ox * ox + oy * oy + oz * oz - radius * radius;
    const disc = b * b - c;
    if (disc < 0) return Infinity;
    const s = Math.sqrt(disc);
    let t = -b - s;
    if (t < 0) t = -b + s;
    if (t < 0) return Infinity;
    return t;
  }

  /**
   * Apply damage. Head hits use the 1.8× multiplier; poise damage can
   * interrupt the current telegraph and open a stagger window.
   * @param {number} amount
   * @param {{part?:"head"|"body", point?:THREE.Vector3, crit?:boolean}} [opts]
   * @returns {number} Damage actually applied (including the head multiplier).
   */
  damage(amount, { part = "body", point, crit = false } = {}) {
    if (!this.alive) return 0;
    const base = Number.isFinite(amount) ? Math.max(0, amount) : 0;
    if (base <= 0) return 0;

    const isHead = part === "head";
    const dealt = base * (isHead ? 1.8 : 1);
    this._hp = Math.max(0, this._hp - dealt);
    this.hitFlash = 1;
    this._poiseRegenDelay = 1.4;

    if (this.state !== "stagger" && this.state !== "defeat") {
      this._poise -= base * (isHead ? 0.9 : 0.42) * (crit ? 1.2 : 1);
    }

    // Hit point and ember chip. This stays local so it never double-fires
    // CombatMode's own hit effects.
    if (point && Number.isFinite(point.x)) {
      this._hitPoint.copy(point);
    } else {
      const yaw = this.group.rotation.y;
      const reach = isHead ? 1.0 : 0.5;
      this._hitPoint.copy(this.group.position);
      this._hitPoint.y += isHead ? 2.14 : 1.3;
      this._hitPoint.x += Math.sin(yaw) * reach;
      this._hitPoint.z += Math.cos(yaw) * reach;
    }
    this._emitBurst(this._hitPoint.x, this._hitPoint.y, this._hitPoint.z, isHead ? 14 : 8, 0xff7a2a, 2.2);

    if (this._hp <= 0) {
      this._beginDefeat();
      return dealt;
    }

    if (this._phase === 1 && this._hp <= this._maxHp * 0.5) {
      this._enterPhase2();
    } else if (this._poise <= 0 && this.state !== "stagger") {
      this._beginStagger();
    }
    return dealt;
  }

  /* ------------------------------------------------------------------ */
  /*  helpers                                                           */
  /* ------------------------------------------------------------------ */

  _roar(major = false) {
    this._sfx("bossRoar");
    if (major) this.cb.onRoar?.();
  }

  _sfx(name, ...args) {
    const fn = this.audio?.[name];
    if (typeof fn === "function") {
      try { fn.apply(this.audio, args); } catch (err) { /* audio must not break combat */ }
    }
  }

  _fx(name, ...args) {
    const fn = this.effects?.[name];
    if (typeof fn === "function") {
      try { fn.apply(this.effects, args); } catch (err) { /* effects must not break combat */ }
    }
  }

  /* ------------------------------------------------------------------ */
  /*  teardown                                                          */
  /* ------------------------------------------------------------------ */

  /** Free every GLB-derived and procedural resource this boss owns. */
  dispose() {
    this._removeObstacle();
    this._disposed = true;
    this._spawned = false;
    this._loadPromise = null;

    if (this._embers) {
      this.scene.remove(this._embers);
      this._embers = null;
    }

    if (this.group) {
      this.scene.remove(this.group);
    }

    const textures = new Set(this._ownedTextures);
    const materials = new Set();
    const geometries = new Set();

    const collectObject = (obj) => {
      if (!obj) return;
      obj.traverse((o) => {
        if (o.geometry) geometries.add(o.geometry);
        const list = o.material
          ? (Array.isArray(o.material) ? o.material : [o.material])
          : [];
        for (const mat of list) {
          if (!mat) continue;
          materials.add(mat);
          for (const key of Object.keys(mat)) {
            const value = mat[key];
            if (value?.isTexture) textures.add(value);
          }
        }
      });
    };

    collectObject(this.group);
    if (this._emberGeo) geometries.add(this._emberGeo);
    if (this._emberMat) materials.add(this._emberMat);
    for (const tex of textures) tex.dispose?.();
    for (const mat of materials) mat.dispose?.();
    for (const geo of geometries) geo.dispose?.();

    this._flashMats.length = 0;
    this._matOriginals.length = 0;
    this._allMaterials.length = 0;
    this._ownedTextures.clear();
    this._emberData.length = 0;

    this.model = null;
    this.group = null;
    this.body = null;
    this.head = null;
    this.tail = null;
    this.legs = null;
    this._glowTex = null;
    this._shadowTex = null;
    this._talismanTex = null;
    this._embers = null;
    this._emberGeo = null;
    this._emberMat = null;
    this._eyeMat = null;
    this._eyeL = null;
    this._eyeR = null;
    this._mouthMat = null;
    this._mouthGlow = null;
    this._auraMat = null;
    this._aura = null;
    this._chestGlowMat = null;
    this._chestGlow = null;
    this._tailGlowMat = null;
    this._tailGlow = null;
    this._ring = null;
    this._ringThin = null;
    this._ringTicks = null;
    this._ringGroup = null;
    this._telegraphRing = null;
    this._chargePath = null;
    this._breathCone = null;
    this._shockRing = null;
    this._shadowMesh = null;
    this.state = "idle";
    this._hp = 0;
  }
}
