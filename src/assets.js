import * as THREE from "three";
import { RGBELoader } from "three/addons/loaders/RGBELoader.js";

const TEX_ROOT = "./assets/textures/";
const texLoader = new THREE.TextureLoader();

/* ------------------------------------------------------------------ */
/*  low level texture helpers                                         */
/* ------------------------------------------------------------------ */

function loadTexture(url, { srgb = false, repeat = [1, 1], offset = [0, 0] } = {}) {
  const t = texLoader.load(url);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.offset.set(offset[0], offset[1]);
  t.anisotropy = 8;
  return t;
}

// Only these ambientCG sets ship with an AO map in this repo.
const AO_MAPS = new Set(["Ground037", "PavingStones151", "Planks037A", "RoofingTiles013A"]);

function hasFile(id, kind) {
  if (kind === "ao.webp") return AO_MAPS.has(id);
  return true;
}

/**
 * Build a fully PBR material from the ambientCG set.
 * UVs on house geometry are baked in metres, so repeat stays 1.
 */
function pbr(id, {
  repeat = [1, 1],
  offset = [0, 0],
  color = 0xffffff,
  roughness = 1,
  metalness = 0,
  normalScale = 1,
  aoIntensity = 0.85,
} = {}) {
  const base = `${TEX_ROOT}${id}/`;
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    map: loadTexture(base + "color.webp", { srgb: true, repeat, offset }),
    normalMap: loadTexture(base + "normal.webp", { repeat, offset }),
    roughnessMap: loadTexture(base + "rough.webp", { repeat, offset }),
    roughness,
    metalness,
    normalScale: new THREE.Vector2(normalScale, normalScale),
  });
  if (hasFile(id, "ao.webp")) {
    mat.aoMap = loadTexture(base + "ao.webp", { repeat, offset });
    mat.aoMapIntensity = aoIntensity;
  }
  return mat;
}

/* ------------------------------------------------------------------ */
/*  procedural small textures                                         */
/* ------------------------------------------------------------------ */

function canvasTex(size, draw, { srgb = true, repeat = [1, 1] } = {}) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d"), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  return t;
}

function makeTatamiTexture() {
  return canvasTex(256, (ctx, s) => {
    ctx.fillStyle = "#b7a96b";
    ctx.fillRect(0, 0, s, s);
    // fine horizontal weave
    for (let y = 0; y < s; y += 2) {
      const v = 0.82 + Math.random() * 0.18;
      ctx.fillStyle = `rgba(${190 * v | 0},${178 * v | 0},${112 * v | 0},1)`;
      ctx.fillRect(0, y, s, 1);
    }
    // subtle vertical variation
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = `rgba(120,110,60,${0.03 + Math.random() * 0.05})`;
      ctx.fillRect(Math.random() * s, Math.random() * s, 1, 3);
    }
  }, { repeat: [1, 1] });
}

function makeTatamiBorder() {
  return new THREE.MeshStandardMaterial({ color: 0x2c3322, roughness: 0.9 });
}

function makePaperMaterial() {
  return new THREE.MeshStandardMaterial({
    color: 0xf1e6cb,
    roughness: 0.92,
    metalness: 0,
    emissive: new THREE.Color(0xffc98a),
    emissiveIntensity: 0.16,
    side: THREE.DoubleSide,
  });
}

/* water normal map from layered sine ripples */
function makeWaterNormal() {
  const s = 256;
  const c = document.createElement("canvas");
  c.width = c.height = s;
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(s, s);
  const data = img.data;
  const waves = [
    { ax: 2.0, ay: 1.0, amp: 1.0, phase: 0.4, sp: 1.7 },
    { ax: -1.4, ay: 2.6, amp: 0.70, phase: 1.9, sp: 1.1 },
    { ax: 4.0, ay: -1.2, amp: 0.45, phase: 3.1, sp: 2.3 },
    { ax: 6.2, ay: 1.7, amp: 0.28, phase: 5.2, sp: 1.5 },
    { ax: -3.1, ay: 4.4, amp: 0.32, phase: 2.4, sp: 1.9 },
    { ax: 7.4, ay: -2.3, amp: 0.18, phase: 4.7, sp: 2.7 },
    { ax: 1.8, ay: 6.1, amp: 0.22, phase: 0.9, sp: 1.3 },
    { ax: -5.2, ay: -3.6, amp: 0.16, phase: 3.8, sp: 2.1 },
  ];
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      let nx = 0, ny = 0;
      for (const w of waves) {
        const u = (x / s) * Math.PI * 2;
        const v = (y / s) * Math.PI * 2;
        const a = Math.cos(u * w.ax + v * w.ay + w.phase) * w.amp;
        nx += a * w.ax * 0.042;
        ny += a * w.ay * 0.042;
      }
      const nz = 1;
      const len = Math.hypot(nx, ny, nz);
      const i = (y * s + x) * 4;
      data[i] = ((nx / len) * 0.5 + 0.5) * 255;
      data[i + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      data[i + 2] = ((nz / len) * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 6);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/* Mottled, cracked stone for the pond boulders. The paving-stone texture
 * has an obvious rectangular grid and stretched UVs when wrapped around an
 * icosahedron; this small procedural map reads as natural rock instead. */
function makeRockTexture() {
  return canvasTex(256, (ctx, s) => {
    ctx.fillStyle = "#817b6c";
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 520; i++) {
      const x = Math.random() * s;
      const y = Math.random() * s;
      const r = 2 + Math.random() * 26;
      const v = 80 + Math.random() * 80 | 0;
      ctx.fillStyle = `rgba(${v},${v - 4},${v - 12},${0.04 + Math.random() * 0.10})`;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.4 + Math.random() * 0.8), Math.random() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 20; i++) {
      ctx.strokeStyle = `rgba(40,39,34,${0.10 + Math.random() * 0.14})`;
      ctx.lineWidth = 0.7 + Math.random() * 2.0;
      ctx.beginPath();
      ctx.moveTo(Math.random() * s, Math.random() * s);
      ctx.bezierCurveTo(
        Math.random() * s, Math.random() * s,
        Math.random() * s, Math.random() * s,
        Math.random() * s, Math.random() * s,
      );
      ctx.stroke();
    }
    for (let i = 0; i < 4200; i++) {
      const v = 60 + Math.random() * 110 | 0;
      ctx.fillStyle = `rgba(${v},${v},${v - 6},${0.10 + Math.random() * 0.25})`;
      ctx.fillRect(Math.random() * s, Math.random() * s, 1, 1);
    }
  }, { repeat: [1.6, 1.6] });
}

/* leaf atlas */
function makeLeafAtlas(seed = 0) {
  return canvasTex(512, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    const count = 11 + (seed % 3);
    for (let i = 0; i < count; i++) {
      ctx.save();
      const baseX = 256 + (Math.random() - 0.5) * 90;
      const baseY = 492;
      ctx.translate(baseX, baseY);
      const angle = -1.35 + (i / count) * 2.7 + (Math.random() - 0.5) * 0.18;
      ctx.rotate(angle);
      const len = 210 + Math.random() * 170;
      const wid = 15 + Math.random() * 9;
      const grad = ctx.createLinearGradient(0, 0, 0, -len);
      grad.addColorStop(0, "#3f5a22");
      grad.addColorStop(0.35, "#6d8d38");
      grad.addColorStop(0.72, "#9cb855");
      grad.addColorStop(1, "#c6d98a");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(wid, -len * 0.42, 1, -len);
      ctx.quadraticCurveTo(-wid, -len * 0.42, 0, 0);
      ctx.fill();
      // midrib
      ctx.strokeStyle = "rgba(235,246,200,.45)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.quadraticCurveTo(1.5, -len * 0.5, 1, -len + 6);
      ctx.stroke();
      // side veins
      ctx.strokeStyle = "rgba(60,80,30,.18)";
      ctx.lineWidth = 0.8;
      for (let k = 1; k < 6; k++) {
        const y = -len * (k / 7);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(wid * 0.55, y - 10);
        ctx.moveTo(0, y);
        ctx.lineTo(-wid * 0.55, y - 10);
        ctx.stroke();
      }
      ctx.restore();
    }
  });
}

/* ------------------------------------------------------------------ */
/*  public API                                                        */
/* ------------------------------------------------------------------ */

export function createMaterials() {
  const tatami = makeTatamiTexture();
  const paper = makePaperMaterial();
  const waterNormal = makeWaterNormal();

  const M = {
    wood: pbr("Planks037A", { color: 0xb8a184, normalScale: 1.1 }),
    woodDark: pbr("Planks037A", { color: 0x7a6449, normalScale: 1.1 }),
    woodFloor: pbr("WoodFloor064", { color: 0xcbb08a }),
    plaster: pbr("PaintedPlaster017", { color: 0xe8dfcd }),
    roof: pbr("RoofingTiles013A", { color: 0x8b9092, normalScale: 1.2 }),
    stone: pbr("PavingStones151"),
    stoneDark: pbr("PavingStones151", { color: 0x8e8b7c }),
    ground: pbr("Ground037", {
      repeat: [55, 55],
      color: 0x93a277,
      normalScale: 0.9,
      aoIntensity: 1,
    }),
    bambooPole: new THREE.MeshStandardMaterial({
      map: loadTexture(`${TEX_ROOT}Bamboo001C/color.webp`, {
        srgb: true, repeat: [1 / 9, 1.35], offset: [0.02, 0.1],
      }),
      normalMap: loadTexture(`${TEX_ROOT}Bamboo001C/normal.webp`, {
        repeat: [1 / 9, 1.35], offset: [0.02, 0.1],
      }),
      roughnessMap: loadTexture(`${TEX_ROOT}Bamboo001C/rough.webp`, {
        repeat: [1 / 9, 1.35], offset: [0.02, 0.1],
      }),
      color: 0x7fa955,
      roughness: 1,
    }),
    tatami: new THREE.MeshStandardMaterial({
      map: tatami,
      roughness: 0.92,
      color: 0xe8dfb6,
    }),
    tatamiBorder: makeTatamiBorder(),
    paper,
    darkMetal: new THREE.MeshStandardMaterial({ color: 0x26241f, roughness: 0.48, metalness: 0.7 }),
    blackWood: new THREE.MeshStandardMaterial({ color: 0x2a241d, roughness: 0.78 }),
    cloth: new THREE.MeshStandardMaterial({ color: 0x5a3a2c, roughness: 0.95 }),
    ceramic: new THREE.MeshStandardMaterial({ color: 0x5a6f6a, roughness: 0.28, metalness: 0.1 }),
    gold: new THREE.MeshStandardMaterial({
      color: 0xd8b25e, roughness: 0.26, metalness: 0.9, envMapIntensity: 1.3,
    }),
    lacquer: new THREE.MeshPhysicalMaterial({
      color: 0x7a1f18, roughness: 0.22, metalness: 0.05,
      clearcoat: 1, clearcoatRoughness: 0.18,
    }),
    silk: new THREE.MeshStandardMaterial({ color: 0x8f2b2b, roughness: 0.88 }),
    linen: new THREE.MeshStandardMaterial({ color: 0xd8cfb4, roughness: 0.95 }),
    waterNormal,
    rock: new THREE.MeshStandardMaterial({
      map: makeRockTexture(),
      color: 0x8a857a,
      roughness: 1,
      metalness: 0,
      envMapIntensity: 0.22,
    }),
  };

  // leaf materials — three variants share the same instancing code
  M.leaves = [0, 1, 2].map((i) => {
    const tex = makeLeafAtlas(i);
    tex.anisotropy = 4;
    return new THREE.MeshStandardMaterial({
      map: tex,
      alphaTest: 0.45,
      side: THREE.DoubleSide,
      roughness: 0.65,
      metalness: 0,
      emissive: new THREE.Color(0x16240c),
      emissiveIntensity: 0.08,
    });
  });

  M.water = new THREE.MeshPhysicalMaterial({
    color: 0x1f3a33,
    roughness: 0.05,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    ior: 1.33,
    envMapIntensity: 1.5,
    normalMap: waterNormal,
    normalScale: new THREE.Vector2(0.4, 0.4),
    transparent: true,
    opacity: 0.96,
  });

  // Slightly darker plaster for interior faces, so rooms lit by the HDRI/sun
  // do not wash out into a flat white wall.
  M.plasterInterior = M.plaster.clone();
  M.plasterInterior.color.set(0xb9ad96);
  M.plasterInterior.roughness = 1;

  // The roof scan's colour map is nearly black; lift the multiply so the tile
  // courses read as grey ceramic in daylight instead of a silhouette.
  M.roof.color.setRGB(2.0, 2.0, 2.0);

  // A matte ceiling material avoids hard specular stripes from the room lamp
  // across the plank normal map.
  M.ceiling = new THREE.MeshStandardMaterial({
    map: M.woodDark.map,
    color: 0x9b7f60,
    roughness: 1,
    metalness: 0,
    envMapIntensity: 0.15,
    emissive: 0x1a1108,
    emissiveIntensity: 0.18,
  });

  M.ceilingDark = new THREE.MeshStandardMaterial({
    map: M.woodDark.map,
    color: 0x3f2f22,
    roughness: 1,
    metalness: 0,
    envMapIntensity: 0.08,
  });

  // The lawn stays matte: the ground's roughness map produces a white
  // grazing-angle sheen at night, which reads as snow instead of grass.
  M.ground.roughnessMap = null;
  M.ground.roughness = 1;
  M.ground.metalness = 0;

  return M;
}

export async function loadHDRI(renderer) {
  const loader = new RGBELoader();
  loader.setPath("./assets/hdri/");
  const tex = await loader.loadAsync("sunny_vondelpark_1k.hdr");
  tex.mapping = THREE.EquirectangularReflectionMapping;

  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromEquirectangular(tex).texture;
  pmrem.dispose();
  return { source: tex, env };
}
