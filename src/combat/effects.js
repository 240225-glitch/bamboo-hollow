import * as THREE from "three";

/**
 * CombatEffects — pooled, art-directed combat feedback for Ember Watch.
 *
 * Everything is drawn with a handful of dynamic quad batches (tracers, sparks,
 * additive glows, smoke, ground rings, decals) plus one instanced shell mesh.
 * That keeps the whole effects layer at ~7 draw calls no matter how much is
 * happening, and every pool has a hard cap that overwrites its oldest entry.
 */

const MAX_TRACERS = 24;
const MAX_SPARKS = 180;
const MAX_TRANSIENTS = 80;
const MAX_DECALS = 48;
const MAX_SHELLS = 20;

const T_GLOW = 0;
const T_SMOKE = 1;
const T_RING = 2;

const TAU = Math.PI * 2;
const RING_EDGE = 0.9; // ring texture's bright radius as a fraction of the quad
const EMPTY = Object.freeze({});
const UP = new THREE.Vector3(0, 1, 0);
const AXIS_X = new THREE.Vector3(1, 0, 0);

const UV_QUAD = [0, 0, 1, 0, 1, 1, 0, 1];

// Cross-sections of a tracer ribbon: [t along shot], [width multiplier].
const TRACER_T = [0, 0.34, 0.68, 1];
const TRACER_W = [0.55, 1, 0.96, 0.55];

// Per-kind impact flavour. Counts are multiplied by opts.scale.
const IMPACT_KINDS = {
  stone: {
    sparks: 7, jitter: 3, speed: 3.4, life: 0.42, size: 0.026, gravity: -11.5,
    colors: [0xd8d3c5, 0xbbb5a7, 0xffd39a, 0x9f9a8d],
    flash: 0xffd7a0, dust: 0x9b9384, dustCount: 1, dustAlpha: 0.3,
    chips: 2, chip: 0x867d6e, decal: 0, decalTint: 0xcfc8bb, decalSize: 0.15,
    dirBias: 0.55,
  },
  wood: {
    sparks: 8, jitter: 3, speed: 3.1, life: 0.38, size: 0.024, gravity: -11,
    colors: [0xcf8f50, 0xe4b274, 0x8f5f35, 0xffc46a],
    flash: 0xffc46a, dust: 0x74553a, dustCount: 1, dustAlpha: 0.28,
    chips: 3, chip: 0x6b4a2c, decal: 1, decalTint: 0x9a7047, decalSize: 0.13,
    dirBias: 0.7,
  },
  bamboo: {
    sparks: 8, jitter: 3, speed: 3.3, life: 0.4, size: 0.024, gravity: -10.5,
    colors: [0xa7c46a, 0x7fa955, 0xd6d88a, 0xb98a4f],
    flash: 0xd8d27a, dust: 0x7e8a58, dustCount: 1, dustAlpha: 0.27,
    chips: 3, chip: 0x6f8a49, decal: 1, decalTint: 0x8fae5e, decalSize: 0.12,
    dirBias: 0.65,
  },
  metal: {
    sparks: 13, jitter: 4, speed: 5.4, life: 0.3, size: 0.022, gravity: -9,
    colors: [0xffe7b2, 0xfff4d6, 0xffc46a, 0xffffff],
    flash: 0xfff0c8, dust: 0x6e6759, dustCount: 1, dustAlpha: 0.15,
    chips: 0, chip: 0x6b6250, decal: 2, decalTint: 0xd8c08a, decalSize: 0.1,
    dirBias: 0.9,
  },
  water: {
    sparks: 10, jitter: 3, speed: 3.8, life: 0.5, size: 0.019, gravity: -13,
    colors: [0xd7efe6, 0x9fc9c0, 0xc9e7df, 0x7fa8a0],
    flash: 0xcfe6df, dust: 0x9fc9c0, dustCount: 0, dustAlpha: 0,
    chips: 0, chip: 0x9fc9c0, decal: -1, decalTint: 0xffffff, decalSize: 0.1,
    dirBias: 0.45,
  },
  dirt: {
    sparks: 5, jitter: 3, speed: 2.8, life: 0.36, size: 0.024, gravity: -11,
    colors: [0x9a7549, 0x7d5d3a, 0xc29a62, 0x5f4a30],
    flash: 0xffc46a, dust: 0x6b5335, dustCount: 2, dustAlpha: 0.32,
    chips: 3, chip: 0x57432c, decal: 3, decalTint: 0x8c7150, decalSize: 0.16,
    dirBias: 0.6,
  },
};

// UV windows in the 2×2 decal atlas (CanvasTexture is uploaded with flipY).
const DECAL_UV = [
  [0.002, 0.502, 0.498, 0.998], // stone  — top-left
  [0.502, 0.502, 0.998, 0.998], // wood   — top-right
  [0.002, 0.002, 0.498, 0.498], // metal  — bottom-left
  [0.502, 0.002, 0.998, 0.498], // dirt   — bottom-right
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function finishTexture(canvas, flipY = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = flipY;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function makeGlowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.16, "rgba(255,255,255,0.95)");
  g.addColorStop(0.42, "rgba(255,255,255,0.52)");
  g.addColorStop(0.7, "rgba(255,255,255,0.13)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return finishTexture(c);
}

function makeTracerTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d");
  const widthGrad = ctx.createLinearGradient(0, 0, 64, 0);
  widthGrad.addColorStop(0, "rgba(255,255,255,0)");
  widthGrad.addColorStop(0.32, "rgba(255,255,255,0.35)");
  widthGrad.addColorStop(0.5, "rgba(255,255,255,1)");
  widthGrad.addColorStop(0.68, "rgba(255,255,255,0.35)");
  widthGrad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = widthGrad;
  for (let y = 0; y < 64; y++) {
    const t = y / 63;
    const edge = Math.min(1, t / 0.16, (1 - t) / 0.16);
    ctx.globalAlpha = Math.max(0, edge) * (0.55 + 0.45 * Math.sin(t * Math.PI));
    ctx.fillRect(0, y, 64, 1);
  }
  ctx.globalAlpha = 1;
  return finishTexture(c);
}

function makeSparkTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d");

  // Tapered streak, bright head at the top (UV v = 1) fading to the tail.
  const tail = ctx.createLinearGradient(0, 8, 0, 60);
  tail.addColorStop(0, "rgba(255,255,255,1)");
  tail.addColorStop(0.22, "rgba(255,250,235,0.9)");
  tail.addColorStop(0.62, "rgba(255,240,210,0.38)");
  tail.addColorStop(1, "rgba(255,230,190,0)");
  ctx.fillStyle = tail;
  ctx.beginPath();
  ctx.moveTo(32, 4);
  ctx.bezierCurveTo(38, 11, 37, 31, 33.4, 60);
  ctx.lineTo(30.6, 60);
  ctx.bezierCurveTo(27, 31, 26, 11, 32, 4);
  ctx.closePath();
  ctx.fill();

  const head = ctx.createRadialGradient(32, 14, 0, 32, 14, 11);
  head.addColorStop(0, "rgba(255,255,255,1)");
  head.addColorStop(0.45, "rgba(255,247,225,0.9)");
  head.addColorStop(1, "rgba(255,240,200,0)");
  ctx.fillStyle = head;
  ctx.beginPath();
  ctx.arc(32, 14, 11, 0, TAU);
  ctx.fill();

  return finishTexture(c);
}

function makeSmokeTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  ctx.globalCompositeOperation = "lighter";

  for (let i = 0; i < 17; i++) {
    const a = Math.random() * TAU;
    const d = Math.pow(Math.random(), 0.7) * 30;
    const x = 64 + Math.cos(a) * d;
    const y = 64 + Math.sin(a) * d * 0.82;
    const r = 14 + Math.random() * 30;
    const alpha = 0.055 + Math.random() * 0.11;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${alpha})`);
    g.addColorStop(0.55, `rgba(255,255,255,${alpha * 0.45})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  // Soft core so a single puff reads at small sizes.
  const core = ctx.createRadialGradient(64, 64, 0, 64, 64, 44);
  core.addColorStop(0, "rgba(255,255,255,0.22)");
  core.addColorStop(0.55, "rgba(255,255,255,0.1)");
  core.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(64, 64, 44, 0, TAU);
  ctx.fill();

  return finishTexture(c);
}

function makeRingTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,0)");
  g.addColorStop(0.7, "rgba(255,255,255,0)");
  g.addColorStop(0.79, "rgba(255,255,255,0.18)");
  g.addColorStop(0.865, "rgba(255,255,255,0.95)");
  g.addColorStop(0.905, "rgba(255,255,255,0.6)");
  g.addColorStop(0.955, "rgba(255,255,255,0.12)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return finishTexture(c);
}

function drawStoneDecal(ctx, ox, oy) {
  ctx.save();
  ctx.translate(ox, oy);

  const halo = ctx.createRadialGradient(64, 64, 4, 64, 64, 48);
  halo.addColorStop(0, "rgba(255,255,255,0.5)");
  halo.addColorStop(0.55, "rgba(255,255,255,0.16)");
  halo.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(64, 64, 48, 0, TAU);
  ctx.fill();

  // Chipped pale rim.
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.beginPath();
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TAU;
    const r = 15 + (i % 3 === 0 ? 9 : Math.random() * 5);
    const x = 64 + Math.cos(a) * r;
    const y = 64 + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();

  // Dark hole.
  const hole = ctx.createRadialGradient(64, 64, 1, 64, 64, 19);
  hole.addColorStop(0, "rgba(18,16,14,0.96)");
  hole.addColorStop(0.55, "rgba(22,19,16,0.8)");
  hole.addColorStop(1, "rgba(22,19,16,0)");
  ctx.fillStyle = hole;
  ctx.beginPath();
  ctx.arc(64, 64, 20, 0, TAU);
  ctx.fill();

  // Hairline cracks.
  ctx.strokeStyle = "rgba(255,255,255,0.34)";
  ctx.lineWidth = 1.3;
  for (let i = 0; i < 7; i++) {
    const a = Math.random() * TAU;
    const r0 = 12 + Math.random() * 6;
    const r1 = 24 + Math.random() * 18;
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0);
    ctx.lineTo(64 + Math.cos(a + 0.1) * (r0 + r1) * 0.5, 64 + Math.sin(a + 0.1) * (r0 + r1) * 0.5);
    ctx.lineTo(64 + Math.cos(a) * r1, 64 + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Dust flecks.
  for (let i = 0; i < 12; i++) {
    const a = Math.random() * TAU;
    const r = 22 + Math.random() * 24;
    ctx.fillStyle = `rgba(255,255,255,${0.14 + Math.random() * 0.24})`;
    ctx.beginPath();
    ctx.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 0.7 + Math.random() * 1.5, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawWoodDecal(ctx, ox, oy) {
  ctx.save();
  ctx.translate(ox, oy);

  const halo = ctx.createRadialGradient(64, 64, 5, 64, 64, 44);
  halo.addColorStop(0, "rgba(255,255,255,0.2)");
  halo.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(64, 64, 44, 0, TAU);
  ctx.fill();

  // Splinters radiating from the hole.
  for (let i = 0; i < 13; i++) {
    const a = Math.random() * TAU;
    const len = 14 + Math.random() * 26;
    const w = 0.8 + Math.random() * 2;
    ctx.save();
    ctx.translate(64, 64);
    ctx.rotate(a);
    ctx.fillStyle = `rgba(255,255,255,${0.22 + Math.random() * 0.38})`;
    ctx.beginPath();
    ctx.moveTo(7, -w);
    ctx.lineTo(7 + len, -w * 0.15);
    ctx.lineTo(7 + len, w * 0.15);
    ctx.lineTo(7, w);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  const hole = ctx.createRadialGradient(64, 64, 1, 64, 64, 15);
  hole.addColorStop(0, "rgba(14,11,9,0.96)");
  hole.addColorStop(0.65, "rgba(28,20,14,0.75)");
  hole.addColorStop(1, "rgba(28,20,14,0)");
  ctx.fillStyle = hole;
  ctx.beginPath();
  ctx.arc(64, 64, 17, 0, TAU);
  ctx.fill();

  ctx.restore();
}

function drawMetalDecal(ctx, ox, oy) {
  ctx.save();
  ctx.translate(ox, oy);

  // Bright torn rim.
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(64, 64, 16 + Math.random() * 2, 0, TAU);
  ctx.stroke();

  ctx.strokeStyle = "rgba(255,255,255,0.32)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(64, 64, 22, 0, TAU);
  ctx.stroke();

  // Radial scrapes.
  for (let i = 0; i < 10; i++) {
    const a = Math.random() * TAU;
    const r0 = 12 + Math.random() * 6;
    const r1 = 24 + Math.random() * 20;
    ctx.strokeStyle = `rgba(255,255,255,${0.16 + Math.random() * 0.34})`;
    ctx.lineWidth = 0.7 + Math.random() * 1.1;
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(a) * r0, 64 + Math.sin(a) * r0);
    ctx.lineTo(64 + Math.cos(a) * r1, 64 + Math.sin(a) * r1);
    ctx.stroke();
  }

  const hole = ctx.createRadialGradient(64, 64, 1, 64, 64, 14);
  hole.addColorStop(0, "rgba(8,8,8,0.98)");
  hole.addColorStop(0.7, "rgba(20,18,15,0.82)");
  hole.addColorStop(1, "rgba(20,18,15,0)");
  ctx.fillStyle = hole;
  ctx.beginPath();
  ctx.arc(64, 64, 15, 0, TAU);
  ctx.fill();

  for (let i = 0; i < 8; i++) {
    const a = Math.random() * TAU;
    const r = 20 + Math.random() * 24;
    ctx.fillStyle = `rgba(255,255,255,${0.2 + Math.random() * 0.45})`;
    ctx.beginPath();
    ctx.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 0.6 + Math.random() * 1.5, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawInkDecal(ctx, ox, oy) {
  ctx.save();
  ctx.translate(ox, oy);

  // Irregular ink/dirt splat.
  ctx.fillStyle = "rgba(10,8,7,0.9)";
  ctx.beginPath();
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU;
    const r = 9 + Math.random() * 17;
    const x = 64 + Math.cos(a) * r;
    const y = 64 + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();

  for (let i = 0; i < 11; i++) {
    const a = Math.random() * TAU;
    const r = 18 + Math.random() * 26;
    ctx.fillStyle = `rgba(12,10,8,${0.35 + Math.random() * 0.45})`;
    ctx.beginPath();
    ctx.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 0.8 + Math.random() * 2.6, 0, TAU);
    ctx.fill();
  }

  ctx.restore();
}

function makeDecalAtlas() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d");
  drawStoneDecal(ctx, 0, 0);
  drawWoodDecal(ctx, 128, 0);
  drawMetalDecal(ctx, 0, 128);
  drawInkDecal(ctx, 128, 128);
  return finishTexture(c);
}

function makeEffectMaterial(texture, blending, polygonOffset = false) {
  const material = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: texture } },
    vertexShader: /* glsl */ `
      attribute vec4 aColor;
      varying vec4 vColor;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vColor = aColor;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec4 vColor;
      varying vec2 vUv;
      void main() {
        vec4 tex = texture2D(uMap, vUv);
        gl_FragColor = vec4(tex.rgb * vColor.rgb, tex.a * vColor.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    blending,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    toneMapped: true,
    polygonOffset,
    polygonOffsetFactor: polygonOffset ? -2 : 0,
    polygonOffsetUnits: polygonOffset ? -2 : 0,
  });
  return material;
}

function makeQuadGeometry(capacity, uvPattern) {
  const verts = capacity * 4;
  const positions = new Float32Array(verts * 3);
  const colors = new Float32Array(verts * 4);
  const uvs = new Float32Array(verts * 2);
  const indices = new Uint16Array(capacity * 6);

  for (let q = 0; q < capacity; q++) {
    const v = q * 4;
    const i = q * 6;
    indices[i] = v;
    indices[i + 1] = v + 1;
    indices[i + 2] = v + 2;
    indices[i + 3] = v;
    indices[i + 4] = v + 2;
    indices[i + 5] = v + 3;
    if (uvPattern) {
      for (let k = 0; k < 4; k++) {
        uvs[(v + k) * 2] = uvPattern[k * 2];
        uvs[(v + k) * 2 + 1] = uvPattern[k * 2 + 1];
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("aColor", new THREE.BufferAttribute(colors, 4).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2).setUsage(uvPattern ? THREE.StaticDrawUsage : THREE.DynamicDrawUsage));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.setDrawRange(0, 0);
  return { geo, positions, colors, uvs };
}

function fillTracerUVs(uvs, tracers) {
  const quads = tracers * 6;
  for (let q = 0; q < quads; q++) {
    const seg = q % 3;
    const v0 = TRACER_T[seg];
    const v1 = TRACER_T[seg + 1];
    const o = q * 8;
    uvs[o] = 0;
    uvs[o + 1] = v0;
    uvs[o + 2] = 1;
    uvs[o + 3] = v0;
    uvs[o + 4] = 1;
    uvs[o + 5] = v1;
    uvs[o + 6] = 0;
    uvs[o + 7] = v1;
  }
}

/**
 * Pooled combat visual effects.
 */
export class CombatEffects {
  /**
   * @param {{ scene: THREE.Scene, camera?: THREE.Camera, renderer?: THREE.WebGLRenderer }} opts
   */
  constructor({ scene, camera, renderer } = EMPTY) {
    if (!scene) throw new Error("CombatEffects requires a scene");

    this.scene = scene;
    this.camera = camera || null;
    this.renderer = renderer || null;
    this._disposed = false;

    this._glowTex = makeGlowTexture();
    this._sparkTex = makeSparkTexture();
    this._tracerTex = makeTracerTexture();
    this._smokeTex = makeSmokeTexture();
    this._ringTex = makeRingTexture();
    this._decalTex = makeDecalAtlas();
    this._textures = [
      this._glowTex, this._sparkTex, this._tracerTex,
      this._smokeTex, this._ringTex, this._decalTex,
    ];

    this._tracerBatch = this._makeBatch(MAX_TRACERS * 6, this._tracerTex, THREE.AdditiveBlending, 10);
    fillTracerUVs(this._tracerBatch.geo.attributes.uv.array, MAX_TRACERS);
    this._tracerBatch.geo.attributes.uv.needsUpdate = true;

    this._sparkBatch = this._makeBatch(MAX_SPARKS, this._sparkTex, THREE.AdditiveBlending, 9);
    this._glowBatch = this._makeBatch(MAX_TRANSIENTS, this._glowTex, THREE.AdditiveBlending, 8);
    this._smokeBatch = this._makeBatch(MAX_TRANSIENTS, this._smokeTex, THREE.NormalBlending, 4);
    this._ringBatch = this._makeBatch(MAX_TRANSIENTS, this._ringTex, THREE.AdditiveBlending, 6);
    this._decalBatch = this._makeBatch(MAX_DECALS, this._decalTex, THREE.NormalBlending, 2, true);

    this._tracers = [];
    for (let i = 0; i < MAX_TRACERS; i++) {
      this._tracers.push({
        active: false, age: 0, life: 0.09, width: 0.005, flicker: Math.random() * TAU,
        fx: 0, fy: 0, fz: 0, tx: 0, ty: 0, tz: -1,
        r: 1, g: 0.5, b: 0.2,
      });
    }
    this._tracerCursor = 0;

    this._sparks = [];
    for (let i = 0; i < MAX_SPARKS; i++) {
      this._sparks.push({
        active: false, age: 0, life: 0.4,
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
        size: 0.025, gravity: -10, drag: 0.55, r: 1, g: 0.5, b: 0.2,
      });
    }
    this._sparkCursor = 0;

    this._transients = [];
    for (let i = 0; i < MAX_TRANSIENTS; i++) {
      this._transients.push({
        active: false, type: T_GLOW, age: 0, life: 1,
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
        size0: 0.1, size1: 0.2, r: 1, g: 1, b: 1, alpha: 1, power: 1,
        drag: 0.4, buoyancy: 0, gravity: 0, rot: 0, spin: 0, hold: 1,
      });
    }
    this._transientCursor = 0;

    this._decals = [];
    for (let i = 0; i < MAX_DECALS; i++) {
      this._decals.push({
        active: false, age: 0, life: 12,
        px: 0, py: 0, pz: 0, ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0,
        tile: 0, r: 1, g: 1, b: 1, alpha: 0.9,
      });
    }
    this._decalCursor = 0;

    this._shells = [];
    for (let i = 0; i < MAX_SHELLS; i++) {
      this._shells.push({
        active: false, age: 0, life: 4.5,
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
        axisX: 0, axisY: 0, axisZ: 1, angle: 0, spin: 0, scale: 1,
      });
    }
    this._shellCursor = 0;

    const shellGeo = new THREE.CylinderGeometry(0.011, 0.0135, 0.044, 6, 1, false);
    const shellMat = new THREE.MeshStandardMaterial({
      color: 0xd8b25e,
      metalness: 0.82,
      roughness: 0.3,
      emissive: 0x2a1c08,
      emissiveIntensity: 1,
      flatShading: true,
    });
    this._shellGeo = shellGeo;
    this._shellMat = shellMat;
    this._shellMesh = new THREE.InstancedMesh(shellGeo, shellMat, MAX_SHELLS);
    this._shellMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this._shellMesh.count = 0;
    this._shellMesh.visible = false;
    this._shellMesh.frustumCulled = false;
    this._shellMesh.castShadow = false;
    this._shellMesh.receiveShadow = false;
    this._shellMesh.matrixAutoUpdate = false;
    this.scene.add(this._shellMesh);

    this._camQuat = new THREE.Quaternion();
    this._camPos = new THREE.Vector3();
    this._camForward = new THREE.Vector3(0, 0, -1);
    this._camRight = new THREE.Vector3(1, 0, 0);
    this._camUp = new THREE.Vector3(0, 1, 0);
    this._color = new THREE.Color();
    this._basisN = new THREE.Vector3();
    this._basisT = new THREE.Vector3();
    this._basisB = new THREE.Vector3();
    this._randomV = new THREE.Vector3();
    this._spinAxis = new THREE.Vector3(0, 1, 0);
    this._dummy = new THREE.Object3D();
  }

  _makeBatch(capacity, texture, blending, renderOrder, dynamicUV = false) {
    const parts = makeQuadGeometry(capacity, dynamicUV ? null : UV_QUAD);
    const material = makeEffectMaterial(texture, blending, dynamicUV);
    const mesh = new THREE.Mesh(parts.geo, material);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = renderOrder;
    mesh.visible = false;
    this.scene.add(mesh);
    return {
      mesh,
      geo: parts.geo,
      pos: parts.positions,
      col: parts.colors,
      uv: parts.uvs,
      count: 0,
    };
  }

  _setColor(hexOrColor) {
    if (hexOrColor && hexOrColor.isColor) this._color.copy(hexOrColor);
    else this._color.setHex(hexOrColor === undefined ? 0xffffff : hexOrColor);
  }

  _surfaceBasis(nx, ny, nz) {
    this._basisN.set(nx, ny, nz);
    if (Math.abs(ny) < 0.94) this._basisT.crossVectors(this._basisN, UP);
    else this._basisT.crossVectors(this._basisN, AXIS_X);
    this._basisT.normalize();
    this._basisB.crossVectors(this._basisN, this._basisT).normalize();
  }

  _randomDirection() {
    const z = Math.random() * 2 - 1;
    const a = Math.random() * TAU;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    this._randomV.set(r * Math.cos(a), z, r * Math.sin(a));
  }

  _writeQuad(batch, quad, x0, y0, z0, x1, y1, z1, x2, y2, z2, x3, y3, z3, cr, cg, cb, ca) {
    const p = batch.pos;
    const po = quad * 12;
    p[po] = x0;
    p[po + 1] = y0;
    p[po + 2] = z0;
    p[po + 3] = x1;
    p[po + 4] = y1;
    p[po + 5] = z1;
    p[po + 6] = x2;
    p[po + 7] = y2;
    p[po + 8] = z2;
    p[po + 9] = x3;
    p[po + 10] = y3;
    p[po + 11] = z3;

    const c = batch.col;
    const co = quad * 16;
    c[co] = cr;
    c[co + 1] = cg;
    c[co + 2] = cb;
    c[co + 3] = ca;
    c[co + 4] = cr;
    c[co + 5] = cg;
    c[co + 6] = cb;
    c[co + 7] = ca;
    c[co + 8] = cr;
    c[co + 9] = cg;
    c[co + 10] = cb;
    c[co + 11] = ca;
    c[co + 12] = cr;
    c[co + 13] = cg;
    c[co + 14] = cb;
    c[co + 15] = ca;
  }

  _writeQuadUV(batch, quad, u0, v0, u1, v1) {
    const uv = batch.uv;
    const o = quad * 8;
    uv[o] = u0;
    uv[o + 1] = v0;
    uv[o + 2] = u1;
    uv[o + 3] = v0;
    uv[o + 4] = u1;
    uv[o + 5] = v1;
    uv[o + 6] = u0;
    uv[o + 7] = v1;
  }

  _spawnSpark(x, y, z, vx, vy, vz, life, size, hex, gravity, drag) {
    const s = this._sparks[this._sparkCursor];
    this._sparkCursor = (this._sparkCursor + 1) % MAX_SPARKS;
    s.active = true;
    s.age = 0;
    s.life = life;
    s.x = x;
    s.y = y;
    s.z = z;
    s.vx = vx;
    s.vy = vy;
    s.vz = vz;
    s.size = size;
    s.gravity = gravity;
    s.drag = drag;
    this._setColor(hex);
    s.r = this._color.r;
    s.g = this._color.g;
    s.b = this._color.b;
  }

  _spawnGlow(x, y, z, vx, vy, vz, life, size0, size1, hex, alpha, drag, buoyancy, power) {
    const s = this._transients[this._transientCursor];
    this._transientCursor = (this._transientCursor + 1) % MAX_TRANSIENTS;
    s.active = true;
    s.type = T_GLOW;
    s.age = 0;
    s.life = life;
    s.x = x;
    s.y = y;
    s.z = z;
    s.vx = vx;
    s.vy = vy;
    s.vz = vz;
    s.size0 = size0;
    s.size1 = size1;
    s.alpha = alpha;
    s.power = power;
    s.drag = drag;
    s.buoyancy = buoyancy;
    s.gravity = 0;
    s.rot = Math.random() * TAU;
    s.spin = 0;
    s.hold = 1;
    this._setColor(hex);
    s.r = this._color.r;
    s.g = this._color.g;
    s.b = this._color.b;
  }

  _spawnSmoke(x, y, z, vx, vy, vz, life, size0, size1, hex, alpha, drag, buoyancy, gravity, power) {
    const s = this._transients[this._transientCursor];
    this._transientCursor = (this._transientCursor + 1) % MAX_TRANSIENTS;
    s.active = true;
    s.type = T_SMOKE;
    s.age = 0;
    s.life = life;
    s.x = x;
    s.y = y;
    s.z = z;
    s.vx = vx;
    s.vy = vy;
    s.vz = vz;
    s.size0 = size0;
    s.size1 = size1;
    s.alpha = alpha;
    s.power = power;
    s.drag = drag;
    s.buoyancy = buoyancy;
    s.gravity = gravity;
    s.rot = Math.random() * TAU;
    s.spin = (Math.random() * 2 - 1) * 1.5;
    s.hold = 1;
    this._setColor(hex);
    s.r = this._color.r;
    s.g = this._color.g;
    s.b = this._color.b;
  }

  _spawnChip(x, y, z, vx, vy, vz, size, life, hex) {
    this._spawnSmoke(x, y, z, vx, vy, vz, life, size, size, hex, 0.9, 0.6, 0, -11, 0.55);
  }

  _spawnRing(x, y, z, size0, size1, life, hex, alpha, power, hold) {
    const s = this._transients[this._transientCursor];
    this._transientCursor = (this._transientCursor + 1) % MAX_TRANSIENTS;
    s.active = true;
    s.type = T_RING;
    s.age = 0;
    s.life = life;
    s.x = x;
    s.y = y;
    s.z = z;
    s.vx = 0;
    s.vy = 0;
    s.vz = 0;
    s.size0 = size0;
    s.size1 = size1;
    s.alpha = alpha;
    s.power = power;
    s.drag = 0;
    s.buoyancy = 0;
    s.gravity = 0;
    s.rot = 0;
    s.spin = 0;
    s.hold = hold;
    this._setColor(hex);
    s.r = this._color.r;
    s.g = this._color.g;
    s.b = this._color.b;
  }

  _spawnDecal(x, y, z, nx, ny, nz, tile, tint, size, life) {
    const s = this._decals[this._decalCursor];
    this._decalCursor = (this._decalCursor + 1) % MAX_DECALS;

    this._surfaceBasis(nx, ny, nz);
    const angle = Math.random() * TAU;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const tx = this._basisT.x * cos + this._basisB.x * sin;
    const ty = this._basisT.y * cos + this._basisB.y * sin;
    const tz = this._basisT.z * cos + this._basisB.z * sin;
    const bx = -this._basisT.x * sin + this._basisB.x * cos;
    const by = -this._basisT.y * sin + this._basisB.y * cos;
    const bz = -this._basisT.z * sin + this._basisB.z * cos;
    const half = size * (0.85 + Math.random() * 0.3);

    s.active = true;
    s.age = 0;
    s.life = life;
    s.px = x + nx * 0.014;
    s.py = y + ny * 0.014;
    s.pz = z + nz * 0.014;
    s.ax = tx * half;
    s.ay = ty * half;
    s.az = tz * half;
    s.bx = bx * half;
    s.by = by * half;
    s.bz = bz * half;
    s.tile = tile;
    s.alpha = 0.88;
    this._setColor(tint);
    const shade = 0.85 + Math.random() * 0.3;
    s.r = this._color.r * shade;
    s.g = this._color.g * shade;
    s.b = this._color.b * shade;
  }

  _spawnImpactSpark(px, py, pz, nx, ny, nz, dx, dy, dz, speed, life, size, hex, gravity, dirBias) {
    const angle = Math.random() * TAU;
    const spread = 0.55 + Math.random() * 0.9;
    const out = 0.65 + Math.random() * 0.95;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const tvx = this._basisT.x * ca * spread + this._basisB.x * sa * spread + dx * dirBias;
    const tvy = this._basisT.y * ca * spread + this._basisB.y * sa * spread + dy * dirBias;
    const tvz = this._basisT.z * ca * spread + this._basisB.z * sa * spread + dz * dirBias;
    const sp = speed * (0.55 + Math.random() * 0.9);
    const ox = px + nx * (0.012 + Math.random() * 0.014);
    const oy = py + ny * (0.012 + Math.random() * 0.014);
    const oz = pz + nz * (0.012 + Math.random() * 0.014);
    this._spawnSpark(
      ox, oy, oz,
      (nx * out + tvx) * sp,
      (ny * out + tvy) * sp,
      (nz * out + tvz) * sp,
      life * (0.7 + Math.random() * 0.6),
      size * (0.65 + Math.random() * 0.7),
      hex,
      gravity,
      0.45 + Math.random() * 0.5,
    );
  }

  /**
   * Additive ember tracer from a muzzle to an impact point.
   * @param {THREE.Vector3} from
   * @param {THREE.Vector3} to
   * @param {{ color?: number|THREE.Color, width?: number, life?: number }} [opts]
   */
  tracer(from, to, opts = EMPTY) {
    if (this._disposed || !from || !to) return;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 1e-4) return;

    const s = this._tracers[this._tracerCursor];
    this._tracerCursor = (this._tracerCursor + 1) % MAX_TRACERS;
    s.active = true;
    s.age = 0;
    s.life = clamp(opts.life === undefined ? 0.085 : opts.life, 0.06, 0.14);
    s.width = clamp(opts.width === undefined ? 0.005 : opts.width, 0.001, 0.012);
    s.fx = from.x;
    s.fy = from.y;
    s.fz = from.z;
    s.tx = to.x;
    s.ty = to.y;
    s.tz = to.z;
    this._setColor(opts.color === undefined ? 0xffc46a : opts.color);
    s.r = this._color.r;
    s.g = this._color.g;
    s.b = this._color.b;
  }

  /**
   * Surface impact: sparks, dust/ink puff, chips and (for hard surfaces) a decal.
   * @param {THREE.Vector3} point
   * @param {THREE.Vector3} normal
   * @param {"stone"|"wood"|"bamboo"|"metal"|"water"|"enemy"|"dirt"} kind
   * @param {{ dir?: THREE.Vector3, scale?: number, decal?: boolean }} [opts]
   */
  impact(point, normal, kind = "stone", opts = EMPTY) {
    if (this._disposed || !point) return;

    let nx = normal ? normal.x : 0;
    let ny = normal ? normal.y : 1;
    let nz = normal ? normal.z : 0;
    let nl = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (nl < 1e-4) {
      nx = 0;
      ny = 1;
      nz = 0;
      nl = 1;
    }
    nx /= nl;
    ny /= nl;
    nz /= nl;

    let dx = 0;
    let dy = 0;
    let dz = 0;
    if (opts.dir) {
      dx = opts.dir.x;
      dy = opts.dir.y;
      dz = opts.dir.z;
      const dn = dx * nx + dy * ny + dz * nz;
      dx -= nx * dn;
      dy -= ny * dn;
      dz -= nz * dn;
      const dl = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dl > 1e-4) {
        dx /= dl;
        dy /= dl;
        dz /= dl;
      } else {
        dx = 0;
        dy = 0;
        dz = 0;
      }
    }

    const scale = clamp(opts.scale === undefined ? 1 : opts.scale, 0.35, 2.5);
    const px = point.x;
    const py = point.y;
    const pz = point.z;

    if (kind === "enemy") {
      this.blood(point, opts.dir || normal, { amount: scale });
      this._spawnGlow(
        px + nx * 0.02, py + ny * 0.02, pz + nz * 0.02,
        0, 0.1, 0, 0.075, 0.06 * scale, 0.2 * scale,
        0xffc46a, 0.7, 0.2, 0, 2,
      );
      return;
    }

    this._surfaceBasis(nx, ny, nz);
    const cfg = IMPACT_KINDS[kind] || IMPACT_KINDS.stone;

    if (kind === "water") {
      const drops = Math.max(4, Math.round((cfg.sparks + Math.random() * cfg.jitter) * scale));
      for (let i = 0; i < drops; i++) {
        const heightBias = 0.9 + Math.random() * 0.9;
        this._spawnImpactSpark(
          px, py, pz, nx, ny, nz, dx, dy, dz,
          cfg.speed, cfg.life, cfg.size,
          cfg.colors[(Math.random() * cfg.colors.length) | 0],
          cfg.gravity, 0.25,
        );
        const s = this._sparks[(this._sparkCursor - 1 + MAX_SPARKS) % MAX_SPARKS];
        s.vy = Math.abs(s.vy) * heightBias + 0.7;
      }
      this._spawnRing(
        px, py + 0.012, pz,
        0.06, 0.34 * scale, 0.5, 0xd7efe6, 0.55, 1.2, 1,
      );
      this._spawnGlow(
        px, py + 0.03, pz, 0, 0.25, 0, 0.16, 0.1, 0.28,
        0xcfe6df, 0.4, 0.6, 0.15, 1.5,
      );
      return;
    }

    const sparkCount = Math.max(1, Math.round((cfg.sparks + Math.random() * cfg.jitter) * scale));

    for (let i = 0; i < sparkCount; i++) {
      this._spawnImpactSpark(
        px, py, pz, nx, ny, nz, dx, dy, dz,
        cfg.speed, cfg.life, cfg.size,
        cfg.colors[(Math.random() * cfg.colors.length) | 0],
        cfg.gravity, cfg.dirBias,
      );
    }

    if (cfg.dustCount > 0) {
      const puffs = Math.max(1, Math.round(cfg.dustCount * scale));
      for (let i = 0; i < puffs; i++) {
        const ca = Math.random() * TAU;
        const spread = 0.2 + Math.random() * 0.4;
        const tvx = this._basisT.x * Math.cos(ca) * spread + this._basisB.x * Math.sin(ca) * spread;
        const tvy = this._basisT.y * Math.cos(ca) * spread + this._basisB.y * Math.sin(ca) * spread;
        const tvz = this._basisT.z * Math.cos(ca) * spread + this._basisB.z * Math.sin(ca) * spread;
        this._spawnSmoke(
          px + nx * 0.05, py + ny * 0.05, pz + nz * 0.05,
          nx * 0.45 + tvx, ny * 0.35 + tvy + 0.12, nz * 0.45 + tvz,
          0.5 + Math.random() * 0.45,
          0.08 * scale, (0.36 + Math.random() * 0.2) * scale,
          cfg.dust, cfg.dustAlpha, 1.1, 0.22, 0, 1,
        );
      }
    }

    if (cfg.chips > 0) {
      const chips = Math.max(1, Math.round(cfg.chips * scale));
      for (let i = 0; i < chips; i++) {
        const ca = Math.random() * TAU;
        const spread = 0.7 + Math.random() * 0.9;
        const tvx = this._basisT.x * Math.cos(ca) * spread + this._basisB.x * Math.sin(ca) * spread + dx * 0.5;
        const tvy = this._basisT.y * Math.cos(ca) * spread + this._basisB.y * Math.sin(ca) * spread + dy * 0.5;
        const tvz = this._basisT.z * Math.cos(ca) * spread + this._basisB.z * Math.sin(ca) * spread + dz * 0.5;
        const sp = 1.4 + Math.random() * 2.2;
        this._spawnChip(
          px + nx * 0.03, py + ny * 0.03, pz + nz * 0.03,
          (nx * 0.65 + tvx) * sp,
          (ny * 0.65 + tvy) * sp + 0.65,
          (nz * 0.65 + tvz) * sp,
          0.018 + Math.random() * 0.022,
          0.3 + Math.random() * 0.28,
          cfg.chip,
        );
      }
    }

    this._spawnGlow(
      px + nx * 0.028, py + ny * 0.028, pz + nz * 0.028,
      0, 0.1, 0, 0.075, 0.07 * scale, 0.19 * scale,
      cfg.flash, 0.72, 0.3, 0, 2.1,
    );

    if (opts.decal !== false && cfg.decal >= 0) {
      this._spawnDecal(
        px, py, pz, nx, ny, nz,
        cfg.decal, cfg.decalTint, cfg.decalSize * (0.9 + Math.random() * 0.2), 12,
      );
    }
  }

  /**
   * Stylised ink mist and ember flecks for enemy hits. No gore.
   * @param {THREE.Vector3} point
   * @param {THREE.Vector3} dir
   * @param {{ amount?: number, scale?: number }} [opts]
   */
  blood(point, dir, opts = EMPTY) {
    if (this._disposed || !point) return;
    const amount = clamp(opts.amount === undefined ? 1 : opts.amount, 0.3, 3);
    const scale = clamp(opts.scale === undefined ? 1 : opts.scale, 0.4, 2.5) * amount;

    let dx = dir ? dir.x : 0;
    let dy = dir ? dir.y : 1;
    let dz = dir ? dir.z : 0;
    let dl = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dl < 1e-4) {
      dx = 0;
      dy = 1;
      dz = 0;
      dl = 1;
    }
    dx /= dl;
    dy /= dl;
    dz /= dl;

    const puffs = Math.max(1, Math.min(4, Math.round(2 * amount)));
    for (let i = 0; i < puffs; i++) {
      this._randomDirection();
      const speed = 0.45 + Math.random() * 0.7;
      this._spawnSmoke(
        point.x + this._randomV.x * 0.08,
        point.y + this._randomV.y * 0.08,
        point.z + this._randomV.z * 0.08,
        this._randomV.x * speed + dx * 0.55,
        this._randomV.y * speed + dy * 0.45 + 0.18,
        this._randomV.z * speed + dz * 0.55,
        0.35 + Math.random() * 0.35,
        0.1 * scale, (0.36 + Math.random() * 0.22) * scale,
        Math.random() < 0.5 ? 0x17120f : 0x261d18,
        0.48 + Math.random() * 0.14,
        1.2, 0.18, 0, 1,
      );
    }

    const embers = Math.max(3, Math.round((5 + Math.random() * 4) * amount));
    for (let i = 0; i < embers; i++) {
      this._randomDirection();
      const speed = 1.8 + Math.random() * 2.6;
      this._spawnSpark(
        point.x + this._randomV.x * 0.04,
        point.y + this._randomV.y * 0.04,
        point.z + this._randomV.z * 0.04,
        (this._randomV.x * 1.1 + dx * 0.9) * speed,
        (this._randomV.y * 1.1 + dy * 0.7 + 0.55) * speed,
        (this._randomV.z * 1.1 + dz * 0.9) * speed,
        0.24 + Math.random() * 0.3,
        0.014 + Math.random() * 0.018,
        Math.random() < 0.55 ? 0xff7a2a : 0xffc46a,
        -8.5,
        0.65,
      );
    }

    if (Math.random() < 0.7) {
      this._spawnChip(
        point.x, point.y, point.z,
        dx * 1.4 + (Math.random() - 0.5) * 1.2,
        dy * 1.2 + Math.random() * 0.9,
        dz * 1.4 + (Math.random() - 0.5) * 1.2,
        0.016 + Math.random() * 0.016,
        0.24 + Math.random() * 0.18,
        0x15110f,
      );
    }
  }

  /**
   * Flash, expanding ring, ember shower and smoke puffs. No dynamic lights.
   * @param {THREE.Vector3} point
   * @param {{ radius?: number, color?: number|THREE.Color, smoke?: boolean, shockwave?: boolean }} [opts]
   */
  explosion(point, opts = EMPTY) {
    if (this._disposed || !point) return;
    const radius = clamp(opts.radius === undefined ? 2.4 : opts.radius, 0.5, 14);
    const color = opts.color === undefined ? 0xff7a2a : opts.color;

    this._spawnGlow(
      point.x, point.y + 0.1, point.z,
      0, 0.35, 0,
      0.17 + radius * 0.012,
      radius * 0.5, radius * 1.9,
      0xffe9c2, 1, 0.2, 0.2, 2.2,
    );
    this._spawnGlow(
      point.x, point.y + 0.2, point.z,
      0, 0.55, 0,
      0.3 + radius * 0.02,
      radius * 0.3, radius * 1.25,
      color, 0.8, 0.5, 0.5, 1.6,
    );

    const embers = Math.min(64, Math.round(22 + radius * 6));
    for (let i = 0; i < embers; i++) {
      this._randomDirection();
      const speed = 2.4 + Math.random() * (2.2 + radius * 1.15);
      const up = 0.25 + Math.random() * 0.85;
      this._spawnSpark(
        point.x + this._randomV.x * radius * 0.14,
        point.y + this._randomV.y * radius * 0.1 + 0.08,
        point.z + this._randomV.z * radius * 0.14,
        this._randomV.x * speed,
        this._randomV.y * speed + up * speed * 0.45,
        this._randomV.z * speed,
        0.4 + Math.random() * (0.45 + radius * 0.03),
        0.02 + Math.random() * 0.03,
        Math.random() < 0.55 ? 0xff7a2a : Math.random() < 0.75 ? 0xffc46a : 0xb5342a,
        -9.5,
        0.5,
      );
    }

    if (opts.smoke !== false) {
      const puffs = Math.min(26, Math.round(8 + radius * 2));
      for (let i = 0; i < puffs; i++) {
        this._randomDirection();
        const ox = this._randomV.x * radius * 0.32;
        const oy = Math.abs(this._randomV.y) * radius * 0.24 + 0.1;
        const oz = this._randomV.z * radius * 0.32;
        this._spawnSmoke(
          point.x + ox, point.y + oy, point.z + oz,
          this._randomV.x * (0.5 + Math.random() * 1.2),
          0.45 + Math.random() * 1.1,
          this._randomV.z * (0.5 + Math.random() * 1.2),
          0.65 + Math.random() * 0.9,
          radius * (0.14 + Math.random() * 0.1),
          radius * (0.36 + Math.random() * 0.22),
          Math.random() < 0.6 ? 0x3a3228 : 0x211d18,
          0.3 + Math.random() * 0.2,
          0.85, 0.22, 0, 1.15,
        );
      }
    }

    if (opts.shockwave !== false) {
      this._spawnRing(
        point.x, point.y + 0.04, point.z,
        radius * 0.16, radius * 1.12,
        0.38 + radius * 0.055,
        color, 0.85, 1.35, 1,
      );
      this._spawnRing(
        point.x, point.y + 0.05, point.z,
        radius * 0.05, radius * 0.8,
        0.3 + radius * 0.03,
        0xffd7a0, 0.5, 1.8, 1,
      );
    }
  }

  /**
   * Eject a small brass casing with gravity and a ground bounce.
   * @param {THREE.Vector3} position
   * @param {THREE.Vector3} velocity
   */
  shell(position, velocity) {
    if (this._disposed || !position || !velocity) return;
    const s = this._shells[this._shellCursor];
    this._shellCursor = (this._shellCursor + 1) % MAX_SHELLS;
    s.active = true;
    s.age = 0;
    s.life = 4.2 + Math.random() * 1.4;
    s.x = position.x;
    s.y = position.y;
    s.z = position.z;
    s.vx = velocity.x;
    s.vy = velocity.y;
    s.vz = velocity.z;
    const z = Math.random() * 2 - 1;
    const a = Math.random() * TAU;
    const r = Math.sqrt(Math.max(0, 1 - z * z));
    s.axisX = r * Math.cos(a);
    s.axisY = z;
    s.axisZ = r * Math.sin(a);
    s.angle = Math.random() * TAU;
    s.spin = 7 + Math.random() * 16;
    s.scale = 1;
  }

  /**
   * Ground telegraph: expanding ring plus a few rising wisps. Fire-and-forget.
   * @param {THREE.Vector3} point
   * @param {{ color?: number|THREE.Color, radius?: number, duration?: number }} [opts]
   */
  spawnPulse(point, opts = EMPTY) {
    if (this._disposed || !point) return;
    const color = opts.color === undefined ? 0xb5342a : opts.color;
    const radius = clamp(opts.radius === undefined ? 2 : opts.radius, 0.4, 14);
    const duration = clamp(opts.duration === undefined ? 0.9 : opts.duration, 0.25, 3);
    const y = point.y + 0.026;

    this._spawnRing(
      point.x, y, point.z,
      radius * 0.16, radius,
      duration, color, 0.78, 1.15, 0.55,
    );
    this._spawnRing(
      point.x, y + 0.003, point.z,
      radius * 0.04, radius * 0.78,
      duration * 0.82, 0xffd7a0, 0.4, 1.5, 0.75,
    );

    const wisps = Math.min(10, 4 + Math.round(radius * 0.8));
    for (let i = 0; i < wisps; i++) {
      const a = (i / wisps) * TAU + Math.random() * 0.35;
      const rr = radius * (0.7 + Math.random() * 0.22);
      this._spawnGlow(
        point.x + Math.cos(a) * rr, y + 0.05, point.z + Math.sin(a) * rr,
        Math.cos(a) * 0.08, 0.35 + Math.random() * 0.55, Math.sin(a) * 0.08,
        duration * (0.55 + Math.random() * 0.35),
        0.035 + Math.random() * 0.025,
        0.09 + Math.random() * 0.06,
        i % 3 === 0 ? 0xffd7a0 : color,
        0.65, 0.5, 0.18, 1.2,
      );
    }
  }

  /**
   * Big boss shockwave ring with ember flecks.
   * @param {THREE.Vector3} point
   * @param {number} radius
   * @param {{ color?: number|THREE.Color, duration?: number }} [opts]
   */
  bossRing(point, radius, opts = EMPTY) {
    if (this._disposed || !point) return;
    const r = clamp(radius === undefined ? 6 : radius, 0.8, 24);
    const color = opts.color === undefined ? 0xff7a2a : opts.color;
    const duration = clamp(opts.duration === undefined ? 0.9 : opts.duration, 0.35, 2);
    const y = point.y + 0.03;

    this._spawnRing(
      point.x, y, point.z,
      r * 0.1, r,
      duration, color, 0.9, 1.1, 1,
    );
    this._spawnRing(
      point.x, y + 0.004, point.z,
      r * 0.04, r * 0.82,
      duration * 0.78, 0xffd7a0, 0.55, 1.55, 1,
    );

    const embers = Math.min(24, 10 + Math.round(r * 0.8));
    for (let i = 0; i < embers; i++) {
      const a = Math.random() * TAU;
      const rr = r * (0.18 + Math.random() * 0.75);
      const speed = 1.6 + Math.random() * 3.2;
      this._spawnSpark(
        point.x + Math.cos(a) * rr,
        y + 0.06 + Math.random() * 0.18,
        point.z + Math.sin(a) * rr,
        Math.cos(a) * speed,
        1.2 + Math.random() * 2.8,
        Math.sin(a) * speed,
        0.35 + Math.random() * 0.55,
        0.02 + Math.random() * 0.03,
        Math.random() < 0.6 ? 0xff7a2a : 0xffc46a,
        -7.5,
        0.5,
      );
    }
  }

  /**
   * Advance all pools, physics and fades.
   * @param {number} dt
   * @param {number} time
   */
  update(dt, time = 0) {
    if (this._disposed) return;
    dt = clamp(dt, 0, 0.06);
    this._updateCameraBasis();
    this._updateTracers(dt, time);
    this._updateSparks(dt);
    this._updateTransients(dt);
    this._updateDecals(dt);
    this._updateShells(dt);
  }

  _updateCameraBasis() {
    if (this.camera) {
      this.camera.getWorldQuaternion(this._camQuat);
      this.camera.getWorldPosition(this._camPos);
      this._camRight.set(1, 0, 0).applyQuaternion(this._camQuat);
      this._camUp.set(0, 1, 0).applyQuaternion(this._camQuat);
      this._camForward.crossVectors(this._camUp, this._camRight).normalize();
    } else {
      this._camPos.set(0, 0, 0);
      this._camRight.set(1, 0, 0);
      this._camUp.set(0, 1, 0);
      this._camForward.set(0, 0, -1);
    }
  }

  _updateTracers(dt, time) {
    const batch = this._tracerBatch;
    const rx = this._camRight.x;
    const ry = this._camRight.y;
    const rz = this._camRight.z;
    const ux = this._camUp.x;
    const uy = this._camUp.y;
    const uz = this._camUp.z;
    const fx = this._camForward.x;
    const fy = this._camForward.y;
    const fz = this._camForward.z;
    const cx = this._camPos.x;
    const cy = this._camPos.y;
    const cz = this._camPos.z;
    let count = 0;

    for (let i = 0; i < MAX_TRACERS; i++) {
      const s = this._tracers[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        continue;
      }

      // Project both endpoints onto a camera-facing plane just in front of the
      // impact. This keeps the ribbon readable when firing down the crosshair,
      // where a 3D quad along the shot would be edge-on and invisible.
      const r0x = s.fx - cx;
      const r0y = s.fy - cy;
      const r0z = s.fz - cz;
      const r1x = s.tx - cx;
      const r1y = s.ty - cy;
      const r1z = s.tz - cz;
      let d0 = r0x * fx + r0y * fy + r0z * fz;
      let d1 = r1x * fx + r1y * fy + r1z * fz;
      if (d1 < 0.12) {
        s.active = false;
        continue;
      }
      if (d0 < 0.08) d0 = 0.08;
      const plane = clamp(d1 * 0.985, 0.25, 80);
      const k0 = plane / d0;
      const k1 = plane / d1;

      const sx0 = (r0x * rx + r0y * ry + r0z * rz) * k0;
      const sy0 = (r0x * ux + r0y * uy + r0z * uz) * k0;
      const sx1 = (r1x * rx + r1y * ry + r1z * rz) * k1;
      const sy1 = (r1x * ux + r1y * uy + r1z * uz) * k1;
      const bx = cx + fx * plane + rx * sx0 + ux * sy0;
      const by = cy + fy * plane + ry * sx0 + uy * sy0;
      const bz = cz + fz * plane + rz * sx0 + uz * sy0;
      let axisX = cx + fx * plane + rx * sx1 + ux * sy1 - bx;
      let axisY = cy + fy * plane + ry * sx1 + uy * sy1 - by;
      let axisZ = cz + fz * plane + rz * sx1 + uz * sy1 - bz;

      let ax = axisX * rx + axisY * ry + axisZ * rz;
      let ay = axisX * ux + axisY * uy + axisZ * uz;
      let al = Math.sqrt(ax * ax + ay * ay);
      if (al < 1e-5) {
        s.active = false;
        continue;
      }
      ax /= al;
      ay /= al;
      const px = -rx * ay + ux * ax;
      const py = -ry * ay + uy * ax;
      const pz = -rz * ay + uz * ax;

      const k = s.age / s.life;
      const fade = Math.min(1, s.age / 0.006) * Math.pow(1 - k, 1.1);
      const flicker = 0.94 + 0.06 * Math.sin(time * 47 + s.flicker);
      const base = count * 6;

      for (let ribbon = 0; ribbon < 2; ribbon++) {
        const wide = ribbon === 0;
        const wScale = wide ? 2.1 : 0.52;
        const bright = (wide ? 0.8 : 2.1) * flicker;
        const alpha = fade * (wide ? 0.8 : 1);

        for (let seg = 0; seg < 3; seg++) {
          const t0 = TRACER_T[seg];
          const t1 = TRACER_T[seg + 1];
          const w0 = s.width * plane * TRACER_W[seg] * wScale;
          const w1 = s.width * plane * TRACER_W[seg + 1] * wScale;
          const c0x = bx + axisX * t0;
          const c0y = by + axisY * t0;
          const c0z = bz + axisZ * t0;
          const c1x = bx + axisX * t1;
          const c1y = by + axisY * t1;
          const c1z = bz + axisZ * t1;
          const cr = s.r * bright;
          const cg = s.g * bright;
          const cb = s.b * bright;

          this._writeQuad(
            batch, base + ribbon * 3 + seg,
            c0x - px * w0, c0y - py * w0, c0z - pz * w0,
            c0x + px * w0, c0y + py * w0, c0z + pz * w0,
            c1x + px * w1, c1y + py * w1, c1z + pz * w1,
            c1x - px * w1, c1y - py * w1, c1z - pz * w1,
            cr, cg, cb, alpha,
          );
        }
      }
      count++;
    }

    if (count > 0) {
      batch.geo.setDrawRange(0, count * 6 * 6);
      batch.geo.attributes.position.needsUpdate = true;
      batch.geo.attributes.aColor.needsUpdate = true;
      batch.mesh.visible = true;
    } else {
      batch.geo.setDrawRange(0, 0);
      batch.mesh.visible = false;
    }
    batch.count = count;
  }

  _updateSparks(dt) {
    const batch = this._sparkBatch;
    const rx = this._camRight.x;
    const ry = this._camRight.y;
    const rz = this._camRight.z;
    const ux = this._camUp.x;
    const uy = this._camUp.y;
    const uz = this._camUp.z;
    let count = 0;

    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = this._sparks[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        continue;
      }

      s.vy += s.gravity * dt;
      const drag = 1 / (1 + s.drag * dt);
      s.vx *= drag;
      s.vy *= drag;
      s.vz *= drag;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;

      if (s.y < 0.018 && s.vy < 0) {
        s.y = 0.018;
        s.vy *= -0.34;
        s.vx *= 0.55;
        s.vz *= 0.55;
      }

      // Project velocity into the camera plane, then stretch the quad along it.
      let ax = s.vx * rx + s.vy * ry + s.vz * rz;
      let ay = s.vx * ux + s.vy * uy + s.vz * uz;
      let al = Math.sqrt(ax * ax + ay * ay);
      if (al < 1e-4) {
        ax = 0;
        ay = 1;
        al = 1;
      }
      ax /= al;
      ay /= al;

      const wx = rx * ax + ux * ay;
      const wy = ry * ax + uy * ay;
      const wz = rz * ax + uz * ay;
      const px = -rx * ay + ux * ax;
      const py = -ry * ay + uy * ax;
      const pz = -rz * ay + uz * ax;

      const speed = Math.sqrt(s.vx * s.vx + s.vy * s.vy + s.vz * s.vz);
      const trail = Math.min(0.42, Math.max(s.size * 2.2, speed * 0.042));
      const half = s.size;
      const k = s.age / s.life;
      const alpha = Math.min(1, s.age / 0.016) * Math.pow(1 - k, 0.82);
      const boost = 1.3 + 0.55 * (1 - k);

      this._writeQuad(
        batch, count,
        s.x - px * half - wx * trail,
        s.y - py * half - wy * trail,
        s.z - pz * half - wz * trail,
        s.x + px * half - wx * trail,
        s.y + py * half - wy * trail,
        s.z + pz * half - wz * trail,
        s.x + px * half,
        s.y + py * half,
        s.z + pz * half,
        s.x - px * half,
        s.y - py * half,
        s.z - pz * half,
        s.r * boost, s.g * boost, s.b * boost, alpha,
      );
      count++;
    }

    if (count > 0) {
      batch.geo.setDrawRange(0, count * 6);
      batch.geo.attributes.position.needsUpdate = true;
      batch.geo.attributes.aColor.needsUpdate = true;
      batch.mesh.visible = true;
    } else {
      batch.geo.setDrawRange(0, 0);
      batch.mesh.visible = false;
    }
    batch.count = count;
  }

  _updateTransients(dt) {
    const glow = this._glowBatch;
    const smoke = this._smokeBatch;
    const ring = this._ringBatch;
    const rx = this._camRight.x;
    const ry = this._camRight.y;
    const rz = this._camRight.z;
    const ux = this._camUp.x;
    const uy = this._camUp.y;
    const uz = this._camUp.z;
    let glowCount = 0;
    let smokeCount = 0;
    let ringCount = 0;

    for (let i = 0; i < MAX_TRANSIENTS; i++) {
      const s = this._transients[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        continue;
      }

      if (s.type !== T_RING) {
        s.vy += (s.buoyancy + s.gravity) * dt;
        const drag = 1 / (1 + s.drag * dt);
        s.vx *= drag;
        s.vy *= drag;
        s.vz *= drag;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.z += s.vz * dt;
        s.rot += s.spin * dt;
      }

      const k = s.age / s.life;

      if (s.type === T_RING) {
        let expand = 1;
        if (s.hold < 0.999 && k < s.hold) expand = k / s.hold;
        expand = 1 - (1 - expand) * (1 - expand);
        const r = s.size0 + (s.size1 - s.size0) * expand;
        const half = r / RING_EDGE;
        const alpha = s.alpha * Math.min(1, s.age / 0.02) * Math.pow(1 - k, s.power);
        this._writeQuad(
          ring, ringCount,
          s.x - half, s.y, s.z - half,
          s.x + half, s.y, s.z - half,
          s.x + half, s.y, s.z + half,
          s.x - half, s.y, s.z + half,
          s.r, s.g, s.b, alpha,
        );
        ringCount++;
        continue;
      }

      const grow = 1 - (1 - k) * (1 - k);
      const size = s.size0 + (s.size1 - s.size0) * grow;
      const cos = Math.cos(s.rot);
      const sin = Math.sin(s.rot);
      const bxX = rx * cos + ux * sin;
      const bxY = ry * cos + uy * sin;
      const bxZ = rz * cos + uz * sin;
      const byX = -rx * sin + ux * cos;
      const byY = -ry * sin + uy * cos;
      const byZ = -rz * sin + uz * cos;

      if (s.type === T_GLOW) {
        const alpha = s.alpha * Math.min(1, s.age / 0.016) * Math.pow(1 - k, s.power);
        const boost = 1.1 + 0.5 * (1 - k);
        this._writeQuad(
          glow, glowCount,
          s.x - bxX * size - byX * size,
          s.y - bxY * size - byY * size,
          s.z - bxZ * size - byZ * size,
          s.x + bxX * size - byX * size,
          s.y + bxY * size - byY * size,
          s.z + bxZ * size - byZ * size,
          s.x + bxX * size + byX * size,
          s.y + bxY * size + byY * size,
          s.z + bxZ * size + byZ * size,
          s.x - bxX * size + byX * size,
          s.y - bxY * size + byY * size,
          s.z - bxZ * size + byZ * size,
          s.r * boost, s.g * boost, s.b * boost, alpha,
        );
        glowCount++;
      } else {
        const alpha = s.alpha * Math.min(1, s.age / 0.05) * Math.pow(1 - k, s.power);
        this._writeQuad(
          smoke, smokeCount,
          s.x - bxX * size - byX * size,
          s.y - bxY * size - byY * size,
          s.z - bxZ * size - byZ * size,
          s.x + bxX * size - byX * size,
          s.y + bxY * size - byY * size,
          s.z + bxZ * size - byZ * size,
          s.x + bxX * size + byX * size,
          s.y + bxY * size + byY * size,
          s.z + bxZ * size + byZ * size,
          s.x - bxX * size + byX * size,
          s.y - bxY * size + byY * size,
          s.z - bxZ * size + byZ * size,
          s.r, s.g, s.b, alpha,
        );
        smokeCount++;
      }
    }

    if (glowCount > 0) {
      glow.geo.setDrawRange(0, glowCount * 6);
      glow.geo.attributes.position.needsUpdate = true;
      glow.geo.attributes.aColor.needsUpdate = true;
      glow.mesh.visible = true;
    } else {
      glow.geo.setDrawRange(0, 0);
      glow.mesh.visible = false;
    }
    if (smokeCount > 0) {
      smoke.geo.setDrawRange(0, smokeCount * 6);
      smoke.geo.attributes.position.needsUpdate = true;
      smoke.geo.attributes.aColor.needsUpdate = true;
      smoke.mesh.visible = true;
    } else {
      smoke.geo.setDrawRange(0, 0);
      smoke.mesh.visible = false;
    }
    if (ringCount > 0) {
      ring.geo.setDrawRange(0, ringCount * 6);
      ring.geo.attributes.position.needsUpdate = true;
      ring.geo.attributes.aColor.needsUpdate = true;
      ring.mesh.visible = true;
    } else {
      ring.geo.setDrawRange(0, 0);
      ring.mesh.visible = false;
    }
    glow.count = glowCount;
    smoke.count = smokeCount;
    ring.count = ringCount;
  }

  _updateDecals(dt) {
    const batch = this._decalBatch;
    let count = 0;

    for (let i = 0; i < MAX_DECALS; i++) {
      const s = this._decals[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        continue;
      }

      let alpha = s.alpha;
      const fadeStart = s.life - 1.35;
      if (s.age > fadeStart) alpha *= Math.max(0, (s.life - s.age) / 1.35);

      this._writeQuad(
        batch, count,
        s.px - s.ax - s.bx, s.py - s.ay - s.by, s.pz - s.az - s.bz,
        s.px + s.ax - s.bx, s.py + s.ay - s.by, s.pz + s.az - s.bz,
        s.px + s.ax + s.bx, s.py + s.ay + s.by, s.pz + s.az + s.bz,
        s.px - s.ax + s.bx, s.py - s.ay + s.by, s.pz - s.az + s.bz,
        s.r, s.g, s.b, alpha,
      );
      const uv = DECAL_UV[s.tile] || DECAL_UV[0];
      this._writeQuadUV(batch, count, uv[0], uv[1], uv[2], uv[3]);
      count++;
    }

    if (count > 0) {
      batch.geo.setDrawRange(0, count * 6);
      batch.geo.attributes.position.needsUpdate = true;
      batch.geo.attributes.aColor.needsUpdate = true;
      batch.geo.attributes.uv.needsUpdate = true;
      batch.mesh.visible = true;
    } else {
      batch.geo.setDrawRange(0, 0);
      batch.mesh.visible = false;
    }
    batch.count = count;
  }

  _updateShells(dt) {
    const mesh = this._shellMesh;
    const dummy = this._dummy;
    let count = 0;

    for (let i = 0; i < MAX_SHELLS; i++) {
      const s = this._shells[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.life || s.y < -6) {
        s.active = false;
        continue;
      }

      s.vy -= 9.8 * dt;
      const drag = 1 / (1 + 0.22 * dt);
      s.vx *= drag;
      s.vz *= drag;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;

      if (s.y < 0.018) {
        s.y = 0.018;
        if (s.vy < -0.45) {
          s.vy = -s.vy * 0.36;
          s.vx *= 0.62;
          s.vz *= 0.62;
          s.spin *= 0.55;
        } else {
          s.vy = 0;
          s.vx *= 0.8;
          s.vz *= 0.8;
          s.spin *= 0.86;
        }
      }
      s.angle += s.spin * dt;

      const fadeOut = s.life - s.age;
      s.scale = fadeOut < 0.45 ? Math.max(0.001, fadeOut / 0.45) : 1;

      this._spinAxis.set(s.axisX, s.axisY, s.axisZ);
      dummy.position.set(s.x, s.y, s.z);
      dummy.quaternion.setFromAxisAngle(this._spinAxis, s.angle);
      dummy.scale.setScalar(s.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(count, dummy.matrix);
      count++;
    }

    mesh.count = count;
    if (count > 0) {
      mesh.visible = true;
      mesh.instanceMatrix.needsUpdate = true;
    } else {
      mesh.visible = false;
    }
  }

  /**
   * Remove every live effect immediately (keeps pools allocated).
   */
  clear() {
    if (!this._tracers) return;
    for (let i = 0; i < MAX_TRACERS; i++) this._tracers[i].active = false;
    for (let i = 0; i < MAX_SPARKS; i++) this._sparks[i].active = false;
    for (let i = 0; i < MAX_TRANSIENTS; i++) this._transients[i].active = false;
    for (let i = 0; i < MAX_DECALS; i++) this._decals[i].active = false;
    for (let i = 0; i < MAX_SHELLS; i++) this._shells[i].active = false;

    this._tracerCursor = 0;
    this._sparkCursor = 0;
    this._transientCursor = 0;
    this._decalCursor = 0;
    this._shellCursor = 0;

    const batches = [this._tracerBatch, this._sparkBatch, this._glowBatch, this._smokeBatch, this._ringBatch, this._decalBatch];
    for (let i = 0; i < batches.length; i++) {
      const b = batches[i];
      b.count = 0;
      b.geo.setDrawRange(0, 0);
      b.mesh.visible = false;
    }
    this._shellMesh.count = 0;
    this._shellMesh.visible = false;
  }

  /**
   * Release all GPU resources and detach every mesh. Idempotent.
   */
  dispose() {
    if (this._disposed) return;
    this._disposed = true;

    this.clear();

    const batches = [this._tracerBatch, this._sparkBatch, this._glowBatch, this._smokeBatch, this._ringBatch, this._decalBatch];
    for (let i = 0; i < batches.length; i++) {
      const b = batches[i];
      this.scene.remove(b.mesh);
      b.geo.dispose();
      b.mesh.material.dispose();
    }

    this.scene.remove(this._shellMesh);
    this._shellMesh.dispose();
    this._shellGeo.dispose();
    this._shellMat.dispose();

    for (let i = 0; i < this._textures.length; i++) this._textures[i].dispose();
    this._textures.length = 0;

    this._tracerBatch = null;
    this._sparkBatch = null;
    this._glowBatch = null;
    this._smokeBatch = null;
    this._ringBatch = null;
    this._decalBatch = null;
    this._shellMesh = null;
    this._tracers = null;
    this._sparks = null;
    this._transients = null;
    this._decals = null;
    this._shells = null;
  }
}
