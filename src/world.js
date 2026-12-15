import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { makeStoneLantern, makeWell, makeBench, makeSignpost } from "./houses.js?v=20261210-skytea9";
import { createFirecracker } from "./fireworks.js?v=20261210-skytea9";
import { createSky, seasonFromDate } from "./sky.js?v=20261210-skytea9";
import { createSkyLanterns } from "./sky-lanterns.js?v=20261210-skytea9";
import { createFishSchool } from "./fish-real.js?v=20261210-skytea9";
import { t } from "./i18n.js?v=20261210-skytea9";

export const QUALITY = {
  low:    { dpr: 1.0, renderScale: 0.8, clumps: 160, particles: 70,  shadow: 768,  span: 20, reflection: 0 },
  medium: { dpr: 1.0, renderScale: 0.9, clumps: 280, particles: 150, shadow: 768, span: 24, reflection: 0.32, reflectEvery: 3 },
  high:   { dpr: 1.0, renderScale: 1.0, clumps: 320, particles: 220, shadow: 2048, span: 30, reflection: 0.55, reflectEvery: 2 },
};

/*
 * Lighting / atmosphere presets. All values are plain numbers so they can be
 * tweaked without touching any of the lighting code below.
 */
export const TIME_PRESETS = {
  dawn: {
    sunColor: 0xffd0a2,
    sunIntensity: 1.65,
    sunOffset: [-14, 11, 16],
    hemiSky: 0xb9ccd9,
    hemiGround: 0x3d4630,
    hemiIntensity: 0.9,
    fillIntensity: 0.5,
    fog: 0xd8cfbd,
    fogDensity: 0.0155,
    exposure: 1.03,
    lantern: 0.75,
    shadow: true,
    env: 0.78,
    fireflies: 0,
    sky: {
      top: 0x557fa8,
      horizon: 0xf0c4a0,
      ground: 0x4b4b3b,
      sunColor: 0xffd0a2,
      sunPower: 0.95,
      stars: 0,
      moon: 0.08,
      constellations: 0.12,
    },
  },
  day: {
    sunColor: 0xfff2dc,
    sunIntensity: 3.0,
    // A lower sun throws long bamboo and eave shadows across the path; the old
    // near-noon angle flattened the whole grove into even fill light.
    sunOffset: [20, 19, 14],
    hemiSky: 0xc9dee4,
    hemiGround: 0x46502f,
    hemiIntensity: 0.85,
    fillIntensity: 0.5,
    fog: 0xc8d7c7,
    fogDensity: 0.0125,
    exposure: 0.95,
    lantern: 0.32,
    shadow: true,
    env: 0.92,
    fireflies: 0,
    sky: {
      top: 0x5c99cc,
      horizon: 0xdbe7e0,
      ground: 0x9ba98c,
      sunColor: 0xfff2d2,
      sunPower: 1.15,
      stars: 0,
      moon: 0,
      constellations: 0,
    },
  },
  dusk: {
    sunColor: 0xffb26e,
    sunIntensity: 1.95,
    sunOffset: [17, 10, -9],
    hemiSky: 0xa9b4b8,
    hemiGround: 0x3b3d2b,
    hemiIntensity: 0.78,
    fillIntensity: 0.36,
    fog: 0xd7b18c,
    fogDensity: 0.018,
    exposure: 1.07,
    lantern: 1.0,
    shadow: true,
    env: 0.68,
    fireflies: 0.35,
    sky: {
      top: 0x283b52,
      horizon: 0xe39a63,
      ground: 0x4f463c,
      sunColor: 0xffb06a,
      sunPower: 1.0,
      stars: 0.28,
      moon: 0.34,
      constellations: 0.4,
    },
  },
  night: {
    sunColor: 0x93b8e2,
    sunIntensity: 0.62,
    sunOffset: [-12, 24, -14],
    hemiSky: 0x728aa4,
    hemiGround: 0x1a2118,
    hemiIntensity: 0.42,
    fillIntensity: 0.16,
    fog: 0x0c161d,
    fogDensity: 0.025,
    exposure: 1.2,
    lantern: 1.35,
    shadow: false,
    env: 0.26,
    fireflies: 1,
    sky: {
      top: 0x040812,
      horizon: 0x102131,
      ground: 0x070b0c,
      sunColor: 0xa9c8f2,
      sunPower: 0,
      stars: 0.9,
      moon: 1,
      constellations: 1,
    },
  },
};

export const TIME_ORDER = ["dawn", "day", "dusk", "night"];

/* ------------------------------------------------------------------ */
/*  canvas helpers                                                    */
/* ------------------------------------------------------------------ */

function makeCanvas(size, draw) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  draw(c.getContext("2d"), size);
  return c;
}

function toTex(canvas, { srgb = true, repeat = [1, 1] } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  return t;
}

function makeGlowTexture() {
  return toTex(makeCanvas(64, (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, "rgba(255,246,214,1)");
    g.addColorStop(0.3, "rgba(255,226,160,.7)");
    g.addColorStop(1, "rgba(255,220,150,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  }));
}

function makeGrassTexture() {
  return toTex(makeCanvas(128, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    for (let i = 0; i < 22; i++) {
      const x = 8 + Math.random() * (s - 16);
      const h = 40 + Math.random() * 78;
      const lean = (Math.random() - 0.5) * 34;
      const grad = ctx.createLinearGradient(x, s, x + lean, s - h);
      grad.addColorStop(0, "rgba(46,62,26,.95)");
      grad.addColorStop(0.6, "rgba(88,112,42,.95)");
      grad.addColorStop(1, "rgba(150,172,92,.9)");
      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.2 + Math.random() * 1.6;
      ctx.beginPath();
      ctx.moveTo(x, s);
      ctx.quadraticCurveTo(x + lean * 0.4, s - h * 0.55, x + lean, s - h);
      ctx.stroke();
    }
  }));
}

function makeFernTexture() {
  return toTex(makeCanvas(256, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    ctx.save();
    ctx.translate(s / 2, s - 8);
    for (let f = 0; f < 5; f++) {
      const angle = -0.9 + f * 0.45;
      ctx.save();
      ctx.rotate(angle);
      const len = 120 + Math.random() * 90;
      const w = 14;
      for (let i = 0; i < 5; i++) {
        const y = -8 - (i / 14) * len;
        const lw = (1 - i / 14) * w + 2;
        const g = ctx.createLinearGradient(0, y, 0, y - 16);
        g.addColorStop(0, "#3c5a22");
        g.addColorStop(1, "#88ab4a");
        ctx.fillStyle = g;
        for (const sd of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(sd * lw * 0.55, y - 6, lw * 0.6, 9, sd * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.strokeStyle = "rgba(60,80,30,.6)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -len);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }));
}

function makeLitterTexture() {
  return toTex(makeCanvas(64, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    ctx.translate(s / 2, s / 2);
    ctx.rotate(0.4);
    const g = ctx.createLinearGradient(0, -20, 0, 20);
    g.addColorStop(0, "#8a7a3a");
    g.addColorStop(1, "#5f5426");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(0, 0, 22, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(50,40,18,.4)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-20, 0);
    ctx.lineTo(20, 0);
    ctx.stroke();
  }));
}

function makeCausticTexture() {
  return toTex(makeCanvas(256, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    ctx.strokeStyle = "rgba(220,245,230,.4)";
    ctx.lineCap = "round";
    for (let i = 0; i < 46; i++) {
      ctx.lineWidth = 1 + Math.random() * 2.4;
      const x = Math.random() * s;
      const y = Math.random() * s;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.bezierCurveTo(
        x + 30, y + (Math.random() - 0.5) * 40,
        x + 60, y + (Math.random() - 0.5) * 50,
        x + 90, y + (Math.random() - 0.5) * 30,
      );
      ctx.stroke();
    }
  }));
}

function makeDragonflyTexture() {  return toTex(makeCanvas(64, (ctx, s) => {
    ctx.clearRect(0, 0, s, s);
    const cx = s / 2, cy = s / 2;
    // wings
    ctx.fillStyle = "rgba(196,232,225,.42)";
    ctx.strokeStyle = "rgba(230,248,240,.75)";
    ctx.lineWidth = 1.2;
    for (const [dx, dy, rx, ry] of [[-17, -10, 16, 7], [17, -10, 16, 7], [-15, 8, 13, 6], [15, 8, 13, 6]]) {
      ctx.beginPath();
      ctx.ellipse(cx + dx, cy + dy, rx, ry, dx < 0 ? -0.25 : 0.25, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    // body
    ctx.strokeStyle = "#36575a";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cx - 4, cy + 22);
    ctx.lineTo(cx + 4, cy - 24);
    ctx.stroke();
    ctx.fillStyle = "#6fa6a0";
    ctx.beginPath();
    ctx.arc(cx + 4, cy - 25, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#dff5e7";
    ctx.beginPath();
    ctx.arc(cx + 2, cy - 26, 1.2, 0, Math.PI * 2);
    ctx.arc(cx + 6, cy - 26, 1.2, 0, Math.PI * 2);
    ctx.fill();
  }));
}

function scaleBoxUV(geo, w, h, d, tile) {
  const uv = geo.attributes.uv;
  if (!uv) return;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      uv.setXY(idx, uv.getX(idx) * dims[f][0] / tile, uv.getY(idx) * dims[f][1] / tile);
    }
  }
  uv.needsUpdate = true;
}

function makeInfoPlaque(M, title, sub) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.1, 0.1), M.woodDark);
  post.position.y = 0.55;
  post.castShadow = true;
  g.add(post);

  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#2c2418";
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = "#9c7a44";
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, 492, 236);
  ctx.fillStyle = "#f0d7a0";
  ctx.font = "44px 'Songti SC', 'STSong', serif";
  ctx.textAlign = "center";
  ctx.fillText(title, 256, 104);
  ctx.fillStyle = "rgba(240,225,190,.72)";
  ctx.font = "24px 'Segoe UI', 'Microsoft YaHei', sans-serif";
  ctx.fillText(sub, 256, 160);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(1.0, 0.5, 0.06),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }),
  );
  board.position.y = 1.28;
  board.castShadow = true;
  g.add(board);
  g.rotation.y = 0.2;
  return g;
}

function makeSlip(M, glowTex) {
  const g = new THREE.Group();
  const slatMat = new THREE.MeshStandardMaterial({ color: 0xc8b178, roughness: 0.75 });
  const cordMat = new THREE.MeshStandardMaterial({ color: 0x8f2f26, roughness: 0.9 });
  for (let i = 0; i < 4; i++) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.36, 0.012), slatMat);
    slat.position.set((i - 1.5) * 0.05, 0.18, 0);
    slat.rotation.z = (Math.random() - 0.5) * 0.03;
    slat.castShadow = true;
    g.add(slat);
  }
  for (const y of [0.09, 0.27]) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.22, 5), cordMat);
    cord.rotation.z = Math.PI / 2;
    cord.position.set(0, y, 0.012);
    g.add(cord);
  }
  const paper = new THREE.Mesh(
    new THREE.PlaneGeometry(0.18, 0.3),
    new THREE.MeshStandardMaterial({ color: 0xefe4c8, roughness: 0.9, side: THREE.DoubleSide }),
  );
  paper.position.set(0, 0.18, -0.012);
  g.add(paper);

  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0x9fe6cf, transparent: true, opacity: 0.35,
    depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  glow.scale.setScalar(0.55);
  glow.position.y = 0.18;
  g.add(glow);
  g.rotation.y = Math.random() * Math.PI;
  return g;
}

/* ------------------------------------------------------------------ */
/*  world                                                             */
/* ------------------------------------------------------------------ */

export function createWorld(scene, renderer, M, {
  camera, player, interactions, audio, quest, onCollectShoot, onExplosion, onEntry, onFlash, groundHoles = [],
}) {
  scene.fog = new THREE.FogExp2(0xd8d3b6, 0.016);

  const viewCamera = camera || player?.camera;
  if (viewCamera?.layers) viewCamera.layers.enable(1);

  const obstacles = [];
  const lanterns = [];
  const pond = { x: 8.6, z: 6.8, r: 3.2 };
  const sky = createSky(scene);
  // The visible sky opens on the current season; the armillary sphere can
  // turn it to any other quarter of the year.
  sky.setSeason(seasonFromDate());
  const skyLanterns = createSkyLanterns(scene, { count: 8 });

  // The pond is not a perfect circle: a low-frequency radius wobble keeps the
  // shoreline organic, and the bank profile below carries the ground down
  // into the water instead of ending in a flat green ring.
  function pondEdge(a) {
    return pond.r * (0.985 +
      0.026 * Math.sin(a * 3 + 0.4) +
      0.017 * Math.sin(a * 5 + 2.0) +
      0.010 * Math.sin(a * 9 + 4.2));
  }
  const bankProfile = [
    [-0.35, -0.33], [0.00, -0.06], [0.18, 0.058],
    [0.42, 0.088], [0.80, 0.048], [1.18, -0.012],
  ];
  function bankYAt(off) {
    for (let i = 1; i < bankProfile.length; i++) {
      const [o1, y1] = bankProfile[i];
      if (off <= o1) {
        const [o0, y0] = bankProfile[i - 1];
        const t = (off - o0) / (o1 - o0);
        return y0 + (y1 - y0) * t;
      }
    }
    return bankProfile[bankProfile.length - 1][1];
  }
  function pondRadiusAt(x, z) {
    return pondEdge(Math.atan2(z - pond.z, x - pond.x));
  }

  // Keep instanced ground cover and rocks out of the buildings and their
  // porches; otherwise a rock can end up inside a room.
  function insidePond(x, z, pad = 0.7) {
    return Math.hypot(x - pond.x, z - pond.z) < pondRadiusAt(x, z) + 0.95 + pad;
  }

  function insideBuilding(x, z) {
    if (Math.abs(x + 13) < 4.5 && Math.abs(z + 2.5) < 4.8) return true;
    if (Math.abs(x) < 5.2 && z < -6.4) return true;
    if (Math.abs(x) < 1.5 && z < -3.6 && z > -7.5) return true;
    if (Math.abs(x) < 2.0 && Math.abs(z - 9.8) < 2.0) return true;
    return false;
  }

  // The tea cellar cuts a stairwell and a skywell out of the terrain. Ground
  // cover has no business floating over either opening.
  function insideGroundHole(x, z, pad = 0) {
    for (const h of groundHoles) {
      if (h.kind === "circle") {
        if (Math.hypot(x - h.x, z - h.z) < h.r + pad) return true;
      } else {
        const x1 = Math.min(h.x1, h.x2) - pad;
        const x2 = Math.max(h.x1, h.x2) + pad;
        const z1 = Math.min(h.z1, h.z2) - pad;
        const z2 = Math.max(h.z1, h.z2) + pad;
        if (x >= x1 && x <= x2 && z >= z1 && z <= z2) return true;
      }
    }
    return false;
  }

  // Stricter test for lighting/ambience: balconies and the open gallery are
  // outdoors even though they sit inside the generous vegetation footprint.
  function insideRoom(x, z) {
    if (Math.abs(x + 13) < 3.15 && Math.abs(z + 2.5) < 3.55) return true;
    if (Math.abs(x) < 4.15 && z < -10.85 && z > -17.1) return true;
    if (Math.abs(x) < 2.9 && z > -9.6 && z < -7.0) return true;
    return false;
  }

  /* ---------------- lights ---------------- */
  const hemi = new THREE.HemisphereLight(0xc8ddd2, 0x3c4527, 0.85);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffd8a8, 2.2);
  sun.position.set(18, 24, 12);
  sun.castShadow = true;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 90;
  sun.shadow.mapSize.set(2048, 2048);
  scene.add(sun, sun.target);

  const fill = new THREE.DirectionalLight(0x9fc2b8, 0.38);
  fill.position.set(-16, 9, -14);
  scene.add(fill);

  const sunOffset = new THREE.Vector3(17, 10, -9);
  const skyPos = new THREE.Vector3();
  let lanternScale = 1;
  let timeName = "dusk";
  let fireflyTarget = 0;
  let baseEnv = 1;
  let baseHemi = 1;
  let baseFogDensity = 0.0155;
  let baseFill = 0.38;
  let raining = false;

  function applyRain(preset) {
    sun.intensity = preset.sunIntensity * 0.32;
    hemi.intensity = preset.hemiIntensity * 0.78;
    fill.intensity = preset.fillIntensity * 0.8;
    scene.environmentIntensity = preset.env * 0.64;
    if (scene.fog) {
      scene.fog.color.copy(new THREE.Color(preset.fog)).lerp(new THREE.Color(0x76838a), 0.38);
      scene.fog.density = baseFogDensity * 1.55;
    }
    sky.setOvercast(1);
    skyLanterns.setActive(false);
    fireflyTarget = 0;
  }

  function setRain(on) {
    raining = !!on;
    if (raining) applyRain(TIME_PRESETS[timeName] || TIME_PRESETS.dusk);
    else applyTime(timeName);
  }

  /* ---------------- time of day ---------------- */
  function applyTime(name) {
    const preset = TIME_PRESETS[name] || TIME_PRESETS.dusk;
    timeName = TIME_PRESETS[name] ? name : "dusk";

    sun.color.set(preset.sunColor);
    sun.intensity = preset.sunIntensity;
    sun.castShadow = true;
    sun.shadow.intensity = preset.shadow === false ? 0 : 1;
    sunOffset.set(...preset.sunOffset);

    hemi.color.set(preset.hemiSky);
    hemi.groundColor.set(preset.hemiGround);
    hemi.intensity = preset.hemiIntensity;
    fill.intensity = preset.fillIntensity;

    if (scene.fog) {
      scene.fog.color.set(preset.fog);
      scene.fog.density = preset.fogDensity;
      baseFogDensity = preset.fogDensity;
    }
    scene.environmentIntensity = preset.env;
    baseEnv = preset.env;
    baseHemi = preset.hemiIntensity;
    baseFill = preset.fillIntensity;
    if (M.ground) M.ground.envMapIntensity = preset.env * 0.35;
    lanternScale = preset.lantern;
    fireflyTarget = preset.fireflies || 0;

    const sunDir = new THREE.Vector3(...preset.sunOffset).normalize();
    sky.setPreset({ ...preset.sky, sunDir });
    sky.setOvercast(raining ? 1 : 0);
    skyLanterns.setActive(!raining && (timeName === "dusk" || timeName === "night"));
    for (const fl of floatingLanterns) {
      fl.shadeMat.emissiveIntensity = 0.05 + lanternScale * 0.36;
      fl.light.intensity = 0.18 + lanternScale * 0.55;
    }
    if (raining) applyRain(preset);
    return preset;
  }

  /* ---------------- ground ---------------- */
  // Cut the pond out of the terrain. The old continuous disc sat at y=0,
  // inside the basin, and hid the entire water volume behind a grass floor.
  const groundShape = new THREE.Shape();
  groundShape.absarc(0, 0, 140, 0, Math.PI * 2, false);
  const pondHole = new THREE.Path();
  const holeSegments = 160;
  for (let i = 0; i <= holeSegments; i++) {
    const a = (i / holeSegments) * Math.PI * 2;
    const r = pondEdge(a) + 1.08;
    const px = pond.x + Math.cos(a) * r;
    const py = -(pond.z + Math.sin(a) * r);
    if (i === 0) pondHole.moveTo(px, py);
    else pondHole.lineTo(px, py);
  }
  pondHole.closePath();
  groundShape.holes.push(pondHole);

  // Extra openings for the tea cellar stair and its skywell shaft.
  for (const h of groundHoles) {
    const p = new THREE.Path();
    if (h.kind === "rect") {
      p.moveTo(h.x1, -h.z1);
      p.lineTo(h.x2, -h.z1);
      p.lineTo(h.x2, -h.z2);
      p.lineTo(h.x1, -h.z2);
      p.closePath();
    } else {
      p.absarc(h.x, -h.z, h.r, 0, Math.PI * 2, true);
    }
    groundShape.holes.push(p);
  }
  const groundGeo = new THREE.ShapeGeometry(groundShape, 96);
  {
    // ShapeGeometry UVs are world units; normalise them so the existing
    // 55x ground texture keeps the same scale as the old circle.
    const uv = groundGeo.attributes.uv;
    const pos = groundGeo.attributes.position;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (pos.getX(i) + 140) / 280, (pos.getY(i) + 140) / 280);
    }
    uv.needsUpdate = true;
  }
  const ground = new THREE.Mesh(groundGeo, M.ground);
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.layers.set(1); // main camera sees it; planar reflection camera excludes it
  scene.add(ground);

  /* ---------------- stone path ---------------- */
  const pathPts = [
    [[0, 15], [0.3, 10], [-0.3, 5], [0, -1.4], [0, -4.0]],
    [[0, -1.4], [-3, -2], [-6, -2.2], [-8.6, -2.4], [-10.0, -2.5]],
    [[0, -4.0], [0, -9.0]],
    [[0, 2], [3.6, 4.2], [4.1, 4.8]],
  ];
  {
    const geos = [];
    for (const line of pathPts) {
      for (let i = 0; i < line.length - 1; i++) {
        const [ax, az] = line[i];
        const [bx, bz] = line[i + 1];
        const len = Math.hypot(bx - ax, bz - az);
        const n = Math.ceil(len / 1.05);
        for (let k = 0; k < n; k++) {
          const tt = (k + 0.5) / n;
          const x = ax + (bx - ax) * tt + (Math.random() - 0.5) * 0.25;
          const z = az + (bz - az) * tt + (Math.random() - 0.5) * 0.25;
          const w = 0.9 + Math.random() * 0.5;
          const d = 0.55 + Math.random() * 0.4;
          const geo = new THREE.BoxGeometry(w, 0.07, d);
          scaleBoxUV(geo, w, 0.07, d, 1.1);
          geo.applyMatrix4(new THREE.Matrix4().compose(
            new THREE.Vector3(x, 0.035 + Math.random() * 0.01, z),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.random() * 0.3 - 0.15, 0)),
            new THREE.Vector3(1, 1, 1),
          ));
          geos.push(geo);
        }
      }
    }
    if (geos.length) {
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      const mesh = new THREE.Mesh(merged, M.stone);
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      scene.add(mesh);
    }
  }

  /* ---------------- grass / ferns / litter ---------------- */
  const grassTex = makeGrassTexture();
  const grassMat = new THREE.MeshStandardMaterial({
    map: grassTex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9, color: 0x8a9a66,
  });
  const grassGeoPlane = new THREE.PlaneGeometry(0.7, 0.5);
  grassGeoPlane.translate(0, 0.25, 0);
  const grassGeoB = grassGeoPlane.clone();
  grassGeoB.rotateY(Math.PI / 2);
  const grassGeo = mergeGeometries([grassGeoPlane, grassGeoB], false);
  const grassCount = 620;
  const grass = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
  const dummy = new THREE.Object3D();
  let placedGrass = 0;
  while (placedGrass < grassCount) {
    const a = Math.random() * Math.PI * 2;
    const r = 4 + Math.pow(Math.random(), 0.7) * 42;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (insideBuilding(x, z) || insidePond(x, z) || insideGroundHole(x, z, 0.65)) continue;
    dummy.position.set(x, 0, z);
    dummy.rotation.set(0, Math.random() * Math.PI, 0);
    const s = 0.6 + Math.random() * 0.9;
    dummy.scale.set(s, s * (0.8 + Math.random() * 0.5), s);
    dummy.updateMatrix();
    grass.setMatrixAt(placedGrass++, dummy.matrix);
  }
  grass.instanceMatrix.needsUpdate = true;
  grass.frustumCulled = false;
  scene.add(grass);

  const fernTex = makeFernTexture();
  const fernMat = new THREE.MeshStandardMaterial({
    map: fernTex, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.85, color: 0x7f9258,
  });
  const fernPlane = new THREE.PlaneGeometry(1.3, 1.0);
  fernPlane.translate(0, 0.5, 0);
  const fernPlaneB = fernPlane.clone();
  fernPlaneB.rotateY(Math.PI / 2);
  const fernGeo = mergeGeometries([fernPlane, fernPlaneB], false);
  const fernCount = 220;
  const ferns = new THREE.InstancedMesh(fernGeo, fernMat, fernCount);
  let placedFerns = 0;
  while (placedFerns < fernCount) {
    const a = Math.random() * Math.PI * 2;
    const r = 6 + Math.pow(Math.random(), 0.65) * 40;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (insideBuilding(x, z) || insidePond(x, z) || insideGroundHole(x, z, 0.65)) continue;
    dummy.position.set(x, 0, z);
    dummy.rotation.set(0, Math.random() * Math.PI, 0);
    const s = 0.55 + Math.random() * 0.8;
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    ferns.setMatrixAt(placedFerns++, dummy.matrix);
  }
  ferns.instanceMatrix.needsUpdate = true;
  ferns.frustumCulled = false;
  scene.add(ferns);

  const litterTex = makeLitterTexture();
  const litterMat = new THREE.MeshStandardMaterial({
    map: litterTex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1,
  });
  const litterGeo = new THREE.PlaneGeometry(0.3, 0.16);
  const litterCount = 900;
  const litter = new THREE.InstancedMesh(litterGeo, litterMat, litterCount);
  let placedLitter = 0;
  while (placedLitter < litterCount) {
    const a = Math.random() * Math.PI * 2;
    const r = 2 + Math.pow(Math.random(), 0.6) * 44;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (insideBuilding(x, z) || insidePond(x, z) || insideGroundHole(x, z, 0.6)) continue;
    dummy.position.set(x, 0.012, z);
    dummy.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2);
    dummy.scale.setScalar(0.7 + Math.random() * 0.9);
    dummy.updateMatrix();
    litter.setMatrixAt(placedLitter, dummy.matrix);
    const c = new THREE.Color().setHSL(0.11 + Math.random() * 0.06, 0.35, 0.28 + Math.random() * 0.2);
    litter.setColorAt(placedLitter++, c);
  }
  litter.instanceMatrix.needsUpdate = true;
  if (litter.instanceColor) litter.instanceColor.needsUpdate = true;
  litter.frustumCulled = false;
  scene.add(litter);

  /* ---------------- rocks ---------------- */
  const rockGeo = new THREE.IcosahedronGeometry(1, 1);
  const rockCount = 54;
  const rocks = new THREE.InstancedMesh(rockGeo, M.rock, rockCount);
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  let placedRocks = 0;
  while (placedRocks < rockCount) {
    const a = Math.random() * Math.PI * 2;
    const pondSide = placedRocks < 12;
    const r = pondSide ? 4.9 + Math.random() * 1.7 : 7 + Math.random() * 38;
    const x = pondSide ? pond.x + Math.cos(a) * r : Math.cos(a) * r;
    const z = pondSide ? pond.z + Math.sin(a) * r : Math.sin(a) * r;
    if (insideBuilding(x, z)) continue;
    if (!pondSide && insidePond(x, z, 0.4)) continue;
    if (insideGroundHole(x, z, 0.8)) continue;
    const nearPond = Math.hypot(x - pond.x, z - pond.z) < pond.r + 2.8;
    const s = pondSide ? 0.12 + Math.random() * 0.18 : (nearPond ? 0.18 + Math.random() * 0.22 : 0.2 + Math.random() * 0.55);
    dummy.position.set(x, s * 0.3, z);
    dummy.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    dummy.scale.set(s * (1.2 + Math.random() * 0.6), s * (0.55 + Math.random() * 0.4), s * (1.1 + Math.random() * 0.5));
    dummy.updateMatrix();
    rocks.setMatrixAt(placedRocks++, dummy.matrix);
    if (!pondSide && s > 0.36) obstacles.push({ x, z, r: s * 1.15 });
  }
  rocks.instanceMatrix.needsUpdate = true;
  scene.add(rocks);

  /* ---------------- pond ---------------- */
  obstacles.push({ x: pond.x, z: pond.z, r: pond.r + 1.15 });

  const POND_SEG = 160;
  function makePondFanGeometry(off, y = 0) {
    const pos = [pond.x, y, pond.z];
    const uv = [0.5, 0.5];
    const idx = [];
    for (let i = 0; i < POND_SEG; i++) {
      const a = (i / POND_SEG) * Math.PI * 2;
      const r = pondEdge(a) + off;
      pos.push(pond.x + Math.cos(a) * r, y, pond.z + Math.sin(a) * r);
      uv.push(Math.cos(a) * 0.5 + 0.5, Math.sin(a) * 0.5 + 0.5);
    }
    for (let i = 0; i < POND_SEG; i++) {
      idx.push(0, 1 + ((i + 1) % POND_SEG), 1 + i);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  // A sloping, irregular bank: the ground turns down into the water instead
  // of stopping at a flat green ring, with a damp soil band and a pebble lip.
  {
    const rings = bankProfile;
    const pos = [];
    const uv = [];
    const color = [];
    const idx = [];
    const palette = [0x68634b, 0x7d7658, 0xa08d68, 0xb3a17a, 0xa4a274, 0x8d9863];
    const c = new THREE.Color();
    for (let ri = 0; ri < rings.length; ri++) {
      const [off, y] = rings[ri];
      for (let i = 0; i < POND_SEG; i++) {
        const a = (i / POND_SEG) * Math.PI * 2;
        const wob = 0.010 * Math.sin(a * 7 + ri * 1.9) + 0.006 * Math.sin(a * 13 + ri);
        const r = pondEdge(a) + off + wob;
        pos.push(pond.x + Math.cos(a) * r, y + wob * 0.4, pond.z + Math.sin(a) * r);
        uv.push((i / POND_SEG) * 7, ri * 0.38);
        c.setHex(palette[ri]);
        const v = 0.92 + Math.random() * 0.13;
        color.push(c.r * v, c.g * v, c.b * v);
      }
    }
    for (let ri = 0; ri < rings.length - 1; ri++) {
      for (let i = 0; i < POND_SEG; i++) {
        const next = (i + 1) % POND_SEG;
        const a = ri * POND_SEG + i;
        const b = ri * POND_SEG + next;
        const cIdx = (ri + 1) * POND_SEG + i;
        const d = (ri + 1) * POND_SEG + next;
        idx.push(a, b, cIdx, b, d, cIdx);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const bankTex = M.ground.map.clone();
    bankTex.repeat.set(1, 1);
    bankTex.needsUpdate = true;
    const bankMat = new THREE.MeshStandardMaterial({
      map: bankTex,
      vertexColors: true,
      color: 0xffffff,
      roughness: 1,
      metalness: 0,
      envMapIntensity: 0.25,
    });
    const bank = new THREE.Mesh(geo, bankMat);
    bank.receiveShadow = true;
    bank.castShadow = false;
    scene.add(bank);
  }

  // Boulders, pebbles and grass clumps sit on the slope and hide the polygon
  // seam. Several stones are deliberately half-submerged at the waterline.
  {
    const rimMat = M.rock;
    const rim = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.3, 0), rimMat, 46);
    const d = new THREE.Object3D();
    const c = new THREE.Color();
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * Math.PI * 2;
      const off = -0.02 + Math.random() * 0.46;
      const r = pondEdge(a) + off;
      d.position.set(pond.x + Math.cos(a) * r, bankYAt(off) + 0.005, pond.z + Math.sin(a) * r);
      d.rotation.set(Math.random() * 0.35, Math.random() * Math.PI, Math.random() * 0.35);
      d.scale.set(0.32 + Math.random() * 0.62, 0.16 + Math.random() * 0.24, 0.32 + Math.random() * 0.62);
      d.updateMatrix();
      rim.setMatrixAt(i, d.matrix);
      c.setHSL(0.09 + Math.random() * 0.03, 0.05 + Math.random() * 0.07, 0.64 + Math.random() * 0.18);
      rim.setColorAt(i, c);
    }
    rim.instanceMatrix.needsUpdate = true;
    rim.instanceColor.needsUpdate = true;
    rim.receiveShadow = true;
    rim.castShadow = false;
    scene.add(rim);

    const boulders = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), M.rock, 5);
    for (let i = 0; i < 5; i++) {
      const a = Math.PI * (0.80 + Math.random() * 0.85);
      const off = 0.55 + Math.random() * 0.45;
      const r = pondEdge(a) + off;
      const sc = 0.16 + Math.random() * 0.19;
      d.position.set(pond.x + Math.cos(a) * r, bankYAt(off) + sc * 0.15, pond.z + Math.sin(a) * r);
      d.rotation.set(Math.random() * 0.6, Math.random() * Math.PI * 2, Math.random() * 0.6);
      d.scale.set(sc * (1.1 + Math.random() * 0.5), sc * (0.55 + Math.random() * 0.35), sc * (1.0 + Math.random() * 0.4));
      d.updateMatrix();
      boulders.setMatrixAt(i, d.matrix);
    }
    boulders.instanceMatrix.needsUpdate = true;
    boulders.receiveShadow = true;
    boulders.castShadow = true;
    scene.add(boulders);

    // A gravel fringe breaks the dark wet band at the waterline.
    const pebbleMat = M.rock;
    const pebbles = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.1, 0), pebbleMat, 220);
    for (let i = 0; i < 220; i++) {
      const a = Math.random() * Math.PI * 2;
      const off = 0.01 + Math.random() * 0.92;
      const r = pondEdge(a) + off;
      d.position.set(pond.x + Math.cos(a) * r, bankYAt(off) + 0.012, pond.z + Math.sin(a) * r);
      d.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      const sc = 0.35 + Math.random() * 0.75;
      d.scale.set(sc, sc * (0.45 + Math.random() * 0.3), sc);
      d.updateMatrix();
      pebbles.setMatrixAt(i, d.matrix);
      c.setHSL(0.09, 0.04 + Math.random() * 0.06, 0.52 + Math.random() * 0.16);
      pebbles.setColorAt(i, c);
    }
    pebbles.instanceMatrix.needsUpdate = true;
    pebbles.instanceColor.needsUpdate = true;
    pebbles.receiveShadow = true;
    pebbles.castShadow = false;
    scene.add(pebbles);

    // A denser band of wet pebbles right at the waterline hides the seam
    // between the moving surface and the soil slope.
    const shorePebbles = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.1, 0), pebbleMat, 120);
    for (let i = 0; i < 120; i++) {
      const a = Math.random() * Math.PI * 2;
      const off = 0.005 + Math.random() * 0.20;
      const r = pondEdge(a) + off;
      d.position.set(pond.x + Math.cos(a) * r, bankYAt(off) + 0.008, pond.z + Math.sin(a) * r);
      d.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      const sc = 0.28 + Math.random() * 0.55;
      d.scale.set(sc, sc * (0.4 + Math.random() * 0.25), sc);
      d.updateMatrix();
      shorePebbles.setMatrixAt(i, d.matrix);
      c.setHSL(0.09, 0.04 + Math.random() * 0.06, 0.44 + Math.random() * 0.14);
      shorePebbles.setColorAt(i, c);
    }
    shorePebbles.instanceMatrix.needsUpdate = true;
    shorePebbles.instanceColor.needsUpdate = true;
    shorePebbles.receiveShadow = true;
    shorePebbles.castShadow = false;
    scene.add(shorePebbles);

    // Low moss cushions tie the outer bank back into the meadow.
    const mossGeo = new THREE.SphereGeometry(1, 6, 4, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const mossMat = new THREE.MeshStandardMaterial({ color: 0x4b6a37, roughness: 1 });
    const moss = new THREE.InstancedMesh(mossGeo, mossMat, 130);
    for (let i = 0; i < 130; i++) {
      const a = Math.random() * Math.PI * 2;
      const off = 0.38 + Math.random() * 0.62;
      const r = pondEdge(a) + off;
      d.position.set(pond.x + Math.cos(a) * r, bankYAt(off) - 0.004, pond.z + Math.sin(a) * r);
      d.rotation.set(0, Math.random() * Math.PI * 2, 0);
      const sc = 0.028 + Math.random() * 0.045;
      d.scale.set(sc * (1.2 + Math.random() * 0.6), sc * 0.32, sc * (0.8 + Math.random() * 0.5));
      d.updateMatrix();
      moss.setMatrixAt(i, d.matrix);
    }
    moss.instanceMatrix.needsUpdate = true;
    moss.receiveShadow = true;
    moss.castShadow = false;
    scene.add(moss);

    const tufts = new THREE.InstancedMesh(grassGeo, grassMat, 160);
    for (let i = 0; i < 160; i++) {
      const a = Math.random() * Math.PI * 2;
      const off = 0.50 + Math.random() * 0.64;
      const r = pondEdge(a) + off;
      d.position.set(pond.x + Math.cos(a) * r, bankYAt(off) - 0.01, pond.z + Math.sin(a) * r);
      d.rotation.set(0, Math.random() * Math.PI, 0);
      const sc = 0.28 + Math.random() * 0.34;
      d.scale.set(sc, sc * (0.7 + Math.random() * 0.5), sc);
      d.updateMatrix();
      tufts.setMatrixAt(i, d.matrix);
    }
    tufts.instanceMatrix.needsUpdate = true;
    tufts.castShadow = false;
    scene.add(tufts);
  }

  // Pond floor, irregular like the bank above it. The bank itself closes the
  // side wall down to the floor, so no cylinder can poke through the shore.
  const pondBottom = new THREE.Mesh(
    makePondFanGeometry(-0.36, -0.322),
    new THREE.MeshStandardMaterial({ color: 0x101a15, roughness: 1, side: THREE.DoubleSide }),
  );
  pondBottom.layers.set(1);
  scene.add(pondBottom);

  // Shallow water tint. All surface reflection, refraction distortion, sun
  // glints and ripple shading come from the Water-derived shader below.
  const water = new THREE.Mesh(
    makePondFanGeometry(0.26, 0),
    new THREE.MeshBasicMaterial({
      color: 0x123f39,
      transparent: true,
      opacity: 0.46,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  water.position.y = 0.055;
  water.layers.set(1);
  scene.add(water);

  /* ---------------- planar water reflection ---------------- */
  // A half-resolution mirror pass. Underwater objects (fish, bottom, caustics,
  // ground) live on layer 1 and are excluded from the mirrored
  // camera. The water shader samples this target with a Fresnel weight and a
  // ripple-normal distortion, so the fish stay visible through the surface.
  const reflectionRT = new THREE.WebGLRenderTarget(1, 1, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
    stencilBuffer: false,
    generateMipmaps: false,
  });
  reflectionRT.texture.colorSpace = THREE.SRGBColorSpace;
  const reflectionCam = new THREE.PerspectiveCamera(viewCamera?.fov ?? 62, 1, viewCamera?.near ?? 0.08, viewCamera?.far ?? 180);
  reflectionCam.layers.set(0);

  /* ---------------- GPU ripple height field ---------------- */
  // Adapted from the MIT-licensed three.js `webgl_gpgpu_water` example:
  // https://github.com/mrdoob/three.js/blob/dev/examples/webgl_gpgpu_water.html
  // A half-float height/velocity field is ping-ponged through a damped wave
  // equation, then its gradient perturbs the water normal. Ripples therefore
  // expand, cross and fade as real surface waves instead of animated rings.
  // The reflection/Fresnel/distortion model follows three.js `Water` and
  // `Reflector` (MIT): examples/jsm/objects/Water.js and Reflector.js.
  const RIPPLE_SIZE = 256;
  function makeRippleTarget() {
    const rt = new THREE.WebGLRenderTarget(RIPPLE_SIZE, RIPPLE_SIZE, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
    });
    rt.texture.colorSpace = THREE.NoColorSpace;
    return rt;
  }
  const rippleRT = [makeRippleTarget(), makeRippleTarget()];
  const rippleScene = new THREE.Scene();
  const rippleCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const rippleUniforms = {
    tPrev: { value: rippleRT[0].texture },
    uTexel: { value: new THREE.Vector2(1 / RIPPLE_SIZE, 1 / RIPPLE_SIZE) },
    uDrip: { value: new THREE.Vector2(0.5, 0.5) },
    uDripStrength: { value: 0 },
  };
  const rippleSimMat = new THREE.ShaderMaterial({
    uniforms: rippleUniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D tPrev;
      uniform vec2 uTexel, uDrip;
      uniform float uDripStrength;
      varying vec2 vUv;
      void main() {
        vec4 info = texture2D(tPrev, vUv);
        float h = info.r;
        float v = info.g;
        float hL = texture2D(tPrev, vUv - vec2(uTexel.x, 0.0)).r;
        float hR = texture2D(tPrev, vUv + vec2(uTexel.x, 0.0)).r;
        float hD = texture2D(tPrev, vUv - vec2(0.0, uTexel.y)).r;
        float hU = texture2D(tPrev, vUv + vec2(0.0, uTexel.y)).r;
        float lap = (hL + hR + hD + hU) * 0.25 - h;
        v += lap * 1.35;
        v *= 0.985;
        float nh = h + v;
        // The bank absorbs the wave instead of reflecting it off the square
        // simulation border, which would print a visible box in the pond.
        vec2 edge = smoothstep(vec2(0.0), vec2(0.055), vUv) *
          smoothstep(vec2(0.0), vec2(0.055), 1.0 - vUv);
        nh *= mix(0.965, 1.0, edge.x * edge.y);
        if (uDripStrength > 0.0) {
          vec2 d = vUv - uDrip;
          nh -= uDripStrength * exp(-dot(d, d) * 12000.0);
        }
        gl_FragColor = vec4(clamp(nh, -1.2, 1.2), clamp(v, -1.2, 1.2), 0.0, 1.0);
      }
    `,
  });
  const rippleQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), rippleSimMat);
  rippleQuad.frustumCulled = false;
  rippleScene.add(rippleQuad);
  let rippleRead = 0;
  const rippleQueue = [];
  const RIPPLE_WORLD = pond.r * 2.0;
  function queueRipple(x, z, strength = 1.25) {
    const u = (x - (pond.x - pond.r)) / RIPPLE_WORLD;
    const v = (z - (pond.z - pond.r)) / RIPPLE_WORLD;
    if (u < 0.02 || u > 0.98 || v < 0.02 || v > 0.98) return;
    rippleQueue.push({ u, v, strength });
    if (rippleQueue.length > 16) rippleQueue.shift();
  }
  function spawnRipple(x, z) {
    queueRipple(x, z, 1.25 + Math.random() * 0.35);
  }
  function stepRipples() {
    const drip = rippleQueue.shift();
    rippleUniforms.tPrev.value = rippleRT[rippleRead].texture;
    if (drip) {
      rippleUniforms.uDrip.value.set(drip.u, drip.v);
      rippleUniforms.uDripStrength.value = drip.strength;
    } else {
      rippleUniforms.uDripStrength.value = 0;
    }
    const next = 1 - rippleRead;
    const oldTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(rippleRT[next]);
    renderer.render(rippleScene, rippleCamera);
    renderer.setRenderTarget(oldTarget);
    rippleRead = next;
    waterUniforms.tRipple.value = rippleRT[rippleRead].texture;
  }

  /* ---------------- water surface overlay ---------------- */
  // The reflection layer follows the three.js `Water` shader model: sample a
  // planar mirror, distort it with a water normal, mix by the Fresnel
  // reflectance, add the sun glint, and tint the scatter with water colour.
  // The normal combines the scrolling water normal map with the live ripple
  // height-field gradient. MIT, examples/jsm/objects/Water.js.
  const waterUniforms = {
    tReflection: { value: reflectionRT.texture },
    tRipple: { value: rippleRT[0].texture },
    tNormal: { value: M.waterNormal },
    uResolution: { value: new THREE.Vector2(1, 1) },
    uCamera: { value: new THREE.Vector3() },
    uCenter: { value: new THREE.Vector2(pond.x, pond.z) },
    uTime: { value: 0 },
    uRadius: { value: pond.r },
    uStrength: { value: 1.0 },
    uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.2) },
    uSunColor: { value: new THREE.Color(0xfff2dc) },
    uSunPower: { value: 0.7 },
    uWaterColor: { value: new THREE.Color(0x1f4b43) },
    uRippleScale: { value: 30.0 },
    uHasReflection: { value: 1 },
    uReflectionGain: { value: 1 },
  };
  const reflectionMat = new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D tReflection, tRipple, tNormal;
      uniform vec2 uResolution, uCenter;
      uniform vec3 uCamera, uSunDir, uSunColor, uWaterColor;
      uniform float uTime, uRadius, uStrength, uSunPower, uRippleScale, uHasReflection, uReflectionGain;
      varying vec3 vWorld;
      void main() {
        vec2 ruv = (vWorld.xz - uCenter) / (2.0 * uRadius) + 0.5;
        float texel = 1.0 / 256.0;
        float hL = texture2D(tRipple, ruv - vec2(texel, 0.0)).r;
        float hR = texture2D(tRipple, ruv + vec2(texel, 0.0)).r;
        float hD = texture2D(tRipple, ruv - vec2(0.0, texel)).r;
        float hU = texture2D(tRipple, ruv + vec2(0.0, texel)).r;
        float h = texture2D(tRipple, ruv).r;
        float lap = (hL + hR + hD + hU) - 4.0 * h;
        vec2 slope = vec2(hR - hL, hU - hD) * uRippleScale;
        vec2 micro = texture2D(tNormal, ruv * 3.2 + vec2(uTime * 0.017, -uTime * 0.011)).rg * 2.0 - 1.0;
        vec3 N = normalize(vec3(-slope.x + micro.x * 0.16, 1.0, -slope.y + micro.y * 0.16));
        vec3 V = normalize(uCamera - vWorld);
        float theta = clamp(dot(V, N), 0.0, 1.0);
        // Three.js Water: rf0=0.3 Fresnel reflectance.
        float reflectance = 0.30 + 0.70 * pow(1.0 - theta, 5.0);
        vec2 uv = gl_FragCoord.xy / uResolution;
        uv += N.xz * (0.0065 + 0.0130 * (1.0 - theta));
        vec3 refl = texture2D(tReflection, clamp(uv, 0.002, 0.998)).rgb;
        refl = mix(vec3(0.09, 0.15, 0.14), refl, uHasReflection) * uReflectionGain;
        vec3 H = normalize(V + normalize(uSunDir));
        float spec = pow(max(dot(N, H), 0.0), 280.0) * 1.5;
        float ring = smoothstep(0.010, 0.060, abs(h));
        float foam = smoothstep(0.015, 0.120, abs(lap));
        float waveEdge = smoothstep(0.025, 0.110, length(vec2(hR - hL, hU - hD)));
        vec3 scatter = uWaterColor * (0.58 + 0.42 * theta);
        vec3 surface = vec3(0.06) + refl * 0.80 + uWaterColor * 0.34 + uSunColor * spec * uSunPower;
        vec3 col = mix(scatter, surface, reflectance * uStrength);
        float crestFade = 0.30 + 0.70 * clamp(uSunPower, 0.0, 1.0);
        float crest = (ring * 0.012 + foam * 0.008 + waveEdge * 0.020)
          * crestFade * (0.78 + 0.22 * micro.x);
        col += vec3(0.44, 0.58, 0.51) * crest;
        float alpha = mix(0.38, 0.80, reflectance * uStrength);
        alpha += (ring * 0.006 + foam * 0.004 + waveEdge * 0.010) * crestFade;
        // Let the surface dissolve into the pebble bank instead of ending on a
        // bright transparent rim.
        float edgeFade = 1.0 - smoothstep(uRadius - 0.30, uRadius + 0.20,
          length(vWorld.xz - uCenter)) * 0.98;
        gl_FragColor = vec4(col, clamp(alpha * edgeFade, 0.0, 0.84));
      }
    `,
  });
  const reflectionMesh = new THREE.Mesh(makePondFanGeometry(0.28, 0), reflectionMat);
  reflectionMesh.position.y = 0.058;
  reflectionMesh.renderOrder = 10;
  reflectionMesh.layers.set(1);
  scene.add(reflectionMesh);
  let reflectionScale = 0.55;
  let reflectionEvery = 1;
  let reflectionFrame = 0;
  let reflectionDirty = true;
  let pondWasVisible = true;
  const reflectionSize = new THREE.Vector2();
  const reflectionDir = new THREE.Vector3();
  const reflectionTarget = new THREE.Vector3();
  const pondFrustum = new THREE.Frustum();
  const pondProjection = new THREE.Matrix4();
  const pondSphere = new THREE.Sphere(new THREE.Vector3(pond.x, 0.18, pond.z), pond.r + 2.2);

  function pondVisible() {
    if (!viewCamera) return false;
    viewCamera.updateMatrixWorld();
    pondProjection.multiplyMatrices(viewCamera.projectionMatrix, viewCamera.matrixWorldInverse);
    pondFrustum.setFromProjectionMatrix(pondProjection);
    return pondFrustum.intersectsSphere(pondSphere);
  }

  function renderReflection(time) {
    if (reflectionScale <= 0 || !viewCamera) return;
    // A full scene render for a mirror nobody is looking at is wasted; skip
    // it entirely when the pond is outside the camera frustum. Mark the next
    // visible frame dirty so the reflection is fresh the moment it returns.
    const visible = pondVisible();
    if (!visible) {
      pondWasVisible = false;
      reflectionDirty = true;
      return;
    }
    if (!pondWasVisible) {
      pondWasVisible = true;
      reflectionDirty = true;
    }
    reflectionFrame++;
    if (!reflectionDirty && reflectionFrame % reflectionEvery !== 0) return;
    reflectionDirty = false;
    renderer.getDrawingBufferSize(reflectionSize);
    const rw = Math.max(256, Math.floor(reflectionSize.x * reflectionScale));
    const rh = Math.max(144, Math.floor(reflectionSize.y * reflectionScale));
    if (reflectionRT.width !== rw || reflectionRT.height !== rh) reflectionRT.setSize(rw, rh);
    reflectionCam.aspect = reflectionSize.x / Math.max(1, reflectionSize.y);
    reflectionCam.fov = viewCamera.fov;
    reflectionCam.near = viewCamera.near;
    reflectionCam.far = viewCamera.far;
    reflectionCam.updateProjectionMatrix();
    const waterY = 0.058;
    const p = viewCamera.position;
    viewCamera.getWorldDirection(reflectionDir);
    reflectionTarget.set(p.x + reflectionDir.x * 12, 2 * waterY - (p.y + reflectionDir.y * 12), p.z + reflectionDir.z * 12);
    reflectionCam.position.set(p.x, 2 * waterY - p.y, p.z);
    reflectionCam.up.set(0, -1, 0);
    reflectionCam.lookAt(reflectionTarget);
    reflectionCam.updateMatrixWorld(true);
    const oldTarget = renderer.getRenderTarget();
    renderer.setRenderTarget(reflectionRT);
    renderer.clear();
    renderer.render(scene, reflectionCam);
    renderer.setRenderTarget(oldTarget);
    waterUniforms.uResolution.value.copy(reflectionSize);
    waterUniforms.uCamera.value.copy(p);
    waterUniforms.uTime.value = time;
  }

  const causticTex = makeCausticTexture();
  causticTex.repeat.set(2.2, 2.2);
  const caustic = new THREE.Mesh(
    new THREE.PlaneGeometry(pond.r * 1.7, pond.r * 1.7),
    new THREE.MeshBasicMaterial({
      map: causticTex, transparent: true, opacity: 0.045,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }),
  );
  caustic.rotation.x = -Math.PI / 2;
  caustic.position.set(pond.x, -0.305, pond.z);
  caustic.layers.set(1);
  scene.add(caustic);

  // Reeds around the bank. Keep them low and thin, and leave the south bank
  // (where the bench is) clear so the pond reads open.
  const reedMat = new THREE.MeshStandardMaterial({ color: 0x6f8a45, roughness: 0.9 });
  const reedGeo = new THREE.CylinderGeometry(0.008, 0.014, 1, 4);
  reedGeo.translate(0, 0.5, 0);
  const reedCount = 26;
  const reeds = new THREE.InstancedMesh(reedGeo, reedMat, reedCount);
  const reedHeadGeo = new THREE.CylinderGeometry(0.018, 0.026, 0.13, 6);
  reedHeadGeo.translate(0, 0.065, 0);
  const reedHeads = new THREE.InstancedMesh(reedHeadGeo, new THREE.MeshStandardMaterial({
    color: 0x5d3f26, roughness: 0.96,
  }), reedCount);
  for (let i = 0; i < reedCount; i++) {
    let a = Math.random() * Math.PI * 2;
    let guard = 0;
    while (Math.sin(a) > 0.35 && guard++ < 12) a = Math.random() * Math.PI * 2;
    const off = 0.22 + Math.random() * 0.68;
    const r = pondEdge(a) + off;
    const x = pond.x + Math.cos(a) * r;
    const z = pond.z + Math.sin(a) * r;
    const baseY = bankYAt(off);
    const h = 0.45 + Math.random() * 0.55;
    dummy.position.set(x, baseY, z);
    dummy.rotation.set((Math.random() - 0.5) * 0.18, Math.random() * 3, (Math.random() - 0.5) * 0.18);
    dummy.scale.set(1, h, 1);
    dummy.updateMatrix();
    reeds.setMatrixAt(i, dummy.matrix);
    dummy.position.y = baseY + h - 0.04;
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    reedHeads.setMatrixAt(i, dummy.matrix);
  }
  reeds.instanceMatrix.needsUpdate = true;
  reedHeads.instanceMatrix.needsUpdate = true;
  reeds.castShadow = false;
  scene.add(reeds, reedHeads);

  // A few iris flowers on the far bank add colour without another draw call
  // per bloom. A five-petal cluster reads as a flower at pond distance, where
  // the old single lavender cone read as a traffic cone.
  {
    const irisCount = 9;
    const stemGeo = new THREE.CylinderGeometry(0.008, 0.012, 0.5, 4);
    stemGeo.translate(0, 0.25, 0);
    const stems = new THREE.InstancedMesh(stemGeo, reedMat, irisCount);
    const petalGeos = [];
    for (let p = 0; p < 5; p++) {
      const g = new THREE.ConeGeometry(0.032, 0.105, 4);
      g.translate(0, 0.052, 0);
      g.rotateX(0.92);
      g.rotateY((p / 5) * Math.PI * 2);
      petalGeos.push(g);
    }
    const bloomGeo = mergeGeometries(petalGeos, false);
    petalGeos.forEach((g) => g.dispose());
    const blooms = new THREE.InstancedMesh(bloomGeo, new THREE.MeshStandardMaterial({
      color: 0x9a86c7, roughness: 0.72, emissive: 0x1c1034, emissiveIntensity: 0.22,
      side: THREE.DoubleSide,
    }), irisCount);
    const centers = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.022, 6, 4),
      new THREE.MeshStandardMaterial({ color: 0xe8c76a, roughness: 0.6, emissive: 0x3a2606, emissiveIntensity: 0.3 }),
      irisCount,
    );
    for (let i = 0; i < irisCount; i++) {
      const a = Math.PI * (0.85 + Math.random() * 0.80);
      const off = 0.28 + Math.random() * 0.38;
      const r = pondEdge(a) + off;
      const x = pond.x + Math.cos(a) * r;
      const z = pond.z + Math.sin(a) * r;
      const baseY = bankYAt(off);
      const hs = 0.8 + Math.random() * 0.45;
      dummy.position.set(x, baseY, z);
      dummy.rotation.set(0, Math.random() * 3, 0);
      dummy.scale.set(1, hs, 1);
      dummy.updateMatrix();
      stems.setMatrixAt(i, dummy.matrix);
      dummy.position.y = baseY + 0.5 * hs + 0.012;
      dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
      dummy.scale.setScalar(0.9 + Math.random() * 0.25);
      dummy.updateMatrix();
      blooms.setMatrixAt(i, dummy.matrix);
      dummy.position.y = baseY + 0.5 * hs + 0.018;
      dummy.updateMatrix();
      centers.setMatrixAt(i, dummy.matrix);
    }
    stems.instanceMatrix.needsUpdate = true;
    blooms.instanceMatrix.needsUpdate = true;
    centers.instanceMatrix.needsUpdate = true;
    scene.add(stems, blooms, centers);
  }

  // Lily pads: one InstancedMesh instead of 14 separate meshes.
  const lotusSpots = [];
  {
    const padGeo = new THREE.CircleGeometry(0.19, 14, 0.3, Math.PI * 2 - 0.6);
    const padMat = new THREE.MeshStandardMaterial({ color: 0x86a25e, roughness: 1, envMapIntensity: 0.25, side: THREE.DoubleSide });
    const padCount = 18;
    const pads = new THREE.InstancedMesh(padGeo, padMat, padCount);
    const d = new THREE.Object3D();
    const c = new THREE.Color();
    for (let i = 0; i < padCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 0.55 + Math.random() * 1.95;
      const x = pond.x + Math.cos(a) * r;
      const z = pond.z + Math.sin(a) * r;
      d.position.set(x, 0.064, z);
      d.rotation.set(-Math.PI / 2, 0, Math.random() * Math.PI * 2);
      d.scale.setScalar(0.75 + Math.random() * 0.7);
      d.updateMatrix();
      pads.setMatrixAt(i, d.matrix);
      c.setHSL(0.22 + Math.random() * 0.04, 0.42, 0.18 + Math.random() * 0.06);
      pads.setColorAt(i, c);
      if (i < 4) lotusSpots.push([x, z, Math.random() * Math.PI * 2]);
    }
    pads.instanceMatrix.needsUpdate = true;
    pads.instanceColor.needsUpdate = true;
    scene.add(pads);
  }

  // Lotus blooms: 8 instanced petals per flower plus an instanced centre.
  {
    const petals = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.05, 0.15, 5),
      new THREE.MeshStandardMaterial({ color: 0xf0c6d0, roughness: 0.65, emissive: 0x3a1015, emissiveIntensity: 0.15 }),
      lotusSpots.length * 8,
    );
    const centers = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.035, 8, 6),
      new THREE.MeshStandardMaterial({ color: 0xe8b44e, roughness: 0.45, emissive: 0x4a2a05, emissiveIntensity: 0.3 }),
      lotusSpots.length,
    );
    const d = new THREE.Object3D();
    let k = 0;
    lotusSpots.forEach(([x, z, base], li) => {
      for (let p = 0; p < 8; p++) {
        const a = base + (p / 8) * Math.PI * 2;
        d.position.set(x + Math.cos(a) * 0.055, 0.075, z + Math.sin(a) * 0.055);
        d.rotation.set(Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55);
        d.scale.setScalar(0.85 + Math.random() * 0.3);
        d.updateMatrix();
        petals.setMatrixAt(k++, d.matrix);
      }
      d.position.set(x, 0.085, z);
      d.rotation.set(0, 0, 0);
      d.scale.setScalar(1);
      d.updateMatrix();
      centers.setMatrixAt(li, d.matrix);
    });
    petals.instanceMatrix.needsUpdate = true;
    centers.instanceMatrix.needsUpdate = true;
    scene.add(petals, centers);
  }

  // Two floating paper lanterns give the pond a warm focal point at night.
  const floatingLanterns = [];
  {
    const shadeMat = new THREE.MeshStandardMaterial({
      color: 0xd6c3a4, emissive: new THREE.Color(0xffb46a), emissiveIntensity: 0.4,
      roughness: 0.9, side: THREE.DoubleSide,
    });
    const glowTex = makeGlowTexture();
    for (const [ox, oz, phase] of [[-1.5, 1.5, 0.4], [1.7, -1.1, 2.6]]) {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.34), M.woodDark);
      base.position.y = 0.02;
      g.add(base);
      const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.24, 8, 1, true), shadeMat);
      shade.position.y = 0.17;
      g.add(shade);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.22), M.woodDark);
      cap.position.y = 0.3;
      g.add(cap);
      const light = new THREE.PointLight(0xffb066, 0.8, 4.2, 2);
      light.position.y = 0.2;
      g.add(light);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, color: 0xffb46a, transparent: true, opacity: 0.035,
        depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      halo.scale.setScalar(0.6);
      halo.position.y = 0.16;
      g.add(halo);
      g.position.set(pond.x + ox, 0.065, pond.z + oz);
      scene.add(g);
      floatingLanterns.push({ group: g, light, halo, phase, shadeMat });
    }
  }

  // Dragonflies hover over the water during the day.
  const pondBugs = [];
  {
    const tex = makeDragonflyTexture();
    for (let i = 0; i < 3; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: tex, transparent: true, depthWrite: false, opacity: 0.9,
      }));
      sprite.scale.setScalar(0.14);
      sprite.position.set(pond.x, 0.8, pond.z);
      scene.add(sprite);
      pondBugs.push({
        sprite,
        phase: Math.random() * Math.PI * 2,
        r: 1.1 + Math.random() * 1.6,
        speed: 0.28 + Math.random() * 0.22,
      });
    }
  }

  /* ---------------- koi / fish ---------------- */
  const fishSchool = createFishSchool({ scene, M, pond, count: 5 });
  fishSchool.group.traverse((o) => o.layers.set(1));
  // The GLTF clones are created asynchronously, so layer them again once
  // the school is ready; otherwise the planar reflection sees ghost koi.
  fishSchool.ready.then(() => fishSchool.group.traverse((o) => o.layers.set(1)));
  const koi = fishSchool.fish;

  /* ---------------- bamboo ---------------- */
  const leafTime = { value: 0 };
  const leafMats = M.leaves.map((mat, idx) => {
    const m = mat.clone();
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = leafTime;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uTime;")
        .replace("#include <begin_vertex>", /* glsl */`
          #include <begin_vertex>
          #ifdef USE_INSTANCING
            float wx = instanceMatrix[3].x;
            float wz = instanceMatrix[3].z;
            float sway = sin(uTime * 1.2 + wx * 0.32 + wz * 0.21);
            transformed.x += sway * position.y * 0.1;
            transformed.z += cos(uTime * 0.95 + wx * 0.27) * position.y * 0.07;
          #endif
        `);
    };
    m.customProgramCacheKey = () => `leaf-wind-${idx}`;
    return m;
  });

  // crossed leaf card
  const leafA = new THREE.PlaneGeometry(1.7, 1.25);
  leafA.translate(0, 0.62, 0);
  const leafB = leafA.clone();
  leafB.rotateY(Math.PI / 2);
  const leafGeo = mergeGeometries([leafA, leafB], false);

  const stalkVariants = [
    { h: 8.5, r: 0.055, repeatY: 1.2 },
    { h: 11.0, r: 0.07, repeatY: 1.55 },
    { h: 13.5, r: 0.085, repeatY: 1.9 },
  ];
  const stalkMats = stalkVariants.map((v) => {
    const m = M.bambooPole.clone();
    for (const key of ["map", "normalMap", "roughnessMap"]) {
      const tex = m[key].clone();
      tex.repeat.set(1 / 9, v.repeatY);
      tex.needsUpdate = true;
      m[key] = tex;
    }
    return m;
  });
  const stalkGeos = stalkVariants.map((v) => {
    const g = new THREE.CylinderGeometry(v.r * 0.66, v.r, v.h, 6, 3, true);
    g.translate(0, v.h / 2, 0);
    return g;
  });

  const bambooGroup = new THREE.Group();
  scene.add(bambooGroup);
  let bambooState = null;
  const bambooMap = [];
  const bambooObstacles = [];

  function buildBamboo(preset) {
    if (bambooState) {
      bambooState.dispose();
      bambooState = null;
    }
    bambooMap.length = 0;
    for (const o of bambooObstacles) {
      const i = obstacles.indexOf(o);
      if (i >= 0) obstacles.splice(i, 1);
    }
    bambooObstacles.length = 0;

    const buckets = [[], [], []];
    const leafBuckets = [[], [], []];
    const clumps = preset.clumps;

    for (let c = 0; c < clumps; c++) {
      const a = Math.random() * Math.PI * 2;
      const outer = Math.random() < 0.45;
      const r = outer
        ? 56 + Math.random() * 34
        : 20 + Math.pow(Math.random(), 0.8) * 36;
      const cx = Math.cos(a) * r;
      const cz = Math.sin(a) * r;
      if (Math.hypot(cx - pond.x, cz - pond.z) < pond.r + 2.5) continue;
      if (insideBuilding(cx, cz) || insideGroundHole(cx, cz, 2.2)) continue;
      if (r < 40) {
        const obstacle = { x: cx, z: cz, r: 0.5 };
        obstacles.push(obstacle);
        bambooObstacles.push(obstacle);
      }
      if (r < 52) bambooMap.push([cx, cz, 0.55 + Math.random() * 0.45]);

      const n = 4 + ((Math.random() * 4) | 0);
      for (let i = 0; i < n; i++) {
        const vi = (Math.random() * 3) | 0;
        const ox = (Math.random() - 0.5) * 1.5;
        const oz = (Math.random() - 0.5) * 1.5;
        const scale = 0.78 + Math.random() * 0.35;
        dummy.position.set(cx + ox, 0, cz + oz);
        dummy.rotation.set((Math.random() - 0.5) * 0.05, Math.random() * 6.28, (Math.random() - 0.5) * 0.05);
        dummy.scale.set(scale, scale * (0.92 + Math.random() * 0.2), scale);
        dummy.updateMatrix();
        buckets[vi].push(dummy.matrix.clone());

        const v = stalkVariants[vi];
        const count = outer ? 3 : 7 + ((Math.random() * 3) | 0);
        for (let l = 0; l < count; l++) {
          const hf = 0.42 + Math.random() * 0.58;
          const ang = Math.random() * Math.PI * 2;
          const off = 0.15 + Math.random() * 1.05;
          const m = new THREE.Matrix4();
          const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(
            (Math.random() - 0.5) * 0.7,
            Math.random() * 6.28,
            (Math.random() - 0.5) * 0.55,
          ));
          const s = 0.5 + Math.random() * 0.6;
          m.compose(
            new THREE.Vector3(
              cx + ox + Math.cos(ang) * off,
              v.h * scale * hf,
              cz + oz + Math.sin(ang) * off,
            ),
            q,
            new THREE.Vector3(s, s, s),
          );
          leafBuckets[(Math.random() * 3) | 0].push(m);
        }
      }
    }

    const meshes = [];
    buckets.forEach((arr, i) => {
      if (!arr.length) return;
      const im = new THREE.InstancedMesh(stalkGeos[i], stalkMats[i], arr.length);
      arr.forEach((m, k) => im.setMatrixAt(k, m));
      im.instanceMatrix.needsUpdate = true;
      im.frustumCulled = false;
      im.castShadow = false;
      im.receiveShadow = false;
      bambooGroup.add(im);
      meshes.push(im);
    });

    const leafMeshes = [];
    leafBuckets.forEach((arr, i) => {
      if (!arr.length) return;
      const im = new THREE.InstancedMesh(leafGeo, leafMats[i], arr.length);
      arr.forEach((m, k) => {
        im.setMatrixAt(k, m);
        const col = new THREE.Color().setHSL(0.22 + Math.random() * 0.04, 0.3, 0.5 + Math.random() * 0.22);
        im.setColorAt(k, col);
      });
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.frustumCulled = false;
      im.castShadow = false;
      im.receiveShadow = false;
      bambooGroup.add(im);
      leafMeshes.push(im);
    });

    bambooState = {
      dispose() {
        meshes.forEach((m) => { bambooGroup.remove(m); m.dispose(); });
        leafMeshes.forEach((m) => { bambooGroup.remove(m); m.dispose(); });
      },
    };
  }

  /* ---------------- particles ---------------- */
  const glowTex = makeGlowTexture();
  const particlesGroup = new THREE.Group();
  scene.add(particlesGroup);
  let particles = null;
  let pBase = null;
  let pPhase = null;

  function buildParticles(count) {
    if (particles) {
      particlesGroup.remove(particles);
      particles.geometry.dispose();
      particles.material.dispose();
    }
    const pos = new Float32Array(count * 3);
    pBase = new Float32Array(count * 3);
    pPhase = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      let a, r, x, z, guard = 0;
      do {
        a = Math.random() * Math.PI * 2;
        r = 2 + Math.random() * 22;
        x = Math.cos(a) * r;
        z = Math.sin(a) * r;
      } while ((insideBuilding(x, z) || insidePond(x, z, 0.2)) && guard++ < 12);
      const y = 0.4 + Math.random() * 5.5;
      pos.set([x, y, z], i * 3);
      pBase.set([x, y, z], i * 3);
      pPhase[i] = Math.random() * Math.PI * 2;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      map: glowTex, size: 0.05, transparent: true, opacity: 0.28,
      depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffedb8,
    });
    particles = new THREE.Points(geo, mat);
    particles.frustumCulled = false;
    particlesGroup.add(particles);
  }

  /* ---------------- fireflies (dusk / night) ---------------- */
  const fireflyCount = 110;
  const fireflyBase = new Float32Array(fireflyCount * 3);
  const fireflyPhase = new Float32Array(fireflyCount);
  const fireflyPos = new Float32Array(fireflyCount * 3);
  for (let i = 0; i < fireflyCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 4 + Math.pow(Math.random(), 0.7) * 30;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const y = 0.35 + Math.random() * 2.1;
    fireflyBase.set([x, y, z], i * 3);
    fireflyPos.set([x, y, z], i * 3);
    fireflyPhase[i] = Math.random() * Math.PI * 2;
  }
  const fireflyGeo = new THREE.BufferGeometry();
  fireflyGeo.setAttribute("position", new THREE.BufferAttribute(fireflyPos, 3));
  const fireflyMat = new THREE.PointsMaterial({
    map: glowTex,
    size: 0.115,
    color: 0xd8eda0,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const fireflies = new THREE.Points(fireflyGeo, fireflyMat);
  fireflies.frustumCulled = false;
  fireflies.visible = false;
  scene.add(fireflies);
  let fireflyOpacity = 0;

  /* ---------------- props / interactables ---------------- */
  const lanternA = makeStoneLantern(M, 1.0);
  lanternA.group.position.set(3.4, 0, -6.0);
  scene.add(lanternA.group);
  lanterns.push(lanternA);
  obstacles.push({ x: 3.4, z: -6.0, r: 0.75 });

  const lanternB = makeStoneLantern(M, 0.9);
  lanternB.group.position.set(8.4, 0, 1.8);
  lanternB.group.rotation.y = 0.4;
  scene.add(lanternB.group);
  lanterns.push(lanternB);
  obstacles.push({ x: 8.4, z: 1.8, r: 0.7 });

  const well = makeWell(M);
  well.group.position.set(-3.2, 0, 5.6);
  scene.add(well.group);
  obstacles.push({ x: -3.2, z: 5.6, r: 1.15 });

  const bench = makeBench(M);
  // Keep the bench on the outer bank, clear of the pond's water collider.
  bench.position.set(4.2, 0, 10.6);
  bench.rotation.y = 2.35;
  scene.add(bench);
  obstacles.push({ x: 4.2, z: 10.6, r: 0.85 });

  const sign = makeSignpost(M);
  sign.position.set(1.9, 0, 10.8);
  sign.rotation.y = -0.25;
  scene.add(sign);
  obstacles.push({ x: 1.9, z: 10.8, r: 0.82 });

  /* firecrackers */
  const firecracker = createFirecracker(scene, M, audio, onExplosion, onFlash);
  obstacles.push({ x: 3.8, z: 9.6, r: 0.35 });

  /* educational plaques */
  const infoA = makeInfoPlaque(M, "竹 · BAMBOO", "禾本科草本 / a grass, not a tree");
  infoA.position.set(-5.2, 0, 9.2);
  infoA.rotation.y = 0.55;
  scene.add(infoA);
  obstacles.push({ x: -5.2, z: 9.2, r: 0.45 });

  const infoB = makeInfoPlaque(M, "木构 · TIMBER", "榫卯相扣 / joined without nails");
  infoB.position.set(9.0, 0, -1.6);
  infoB.rotation.y = -0.72;
  scene.add(infoB);
  obstacles.push({ x: 9.0, z: -1.6, r: 0.45 });

  /* bamboo slips for the riddle */
  const slipData = [];
  const slipGroups = [];
  const slipSpots = [
    { id: "one", x: 3.9, z: 6.0, entry: "bamboo", line: "line.slip.one" },
    { id: "three", x: 5.9, z: -5.4, entry: "house", line: "line.slip.three" },
  ];
  for (const spot of slipSpots) {
    const g = makeSlip(M, glowTex);
    g.position.set(spot.x, 0, spot.z);
    scene.add(g);
    const data = { ...spot, active: true };
    slipData.push(data);
    slipGroups.push({ g, data });
  }

  /* shoots */
  const shoots = [];
  const shootSpots = [[-2.4, 4.4], [4.7, 3.7], [-4.9, -3.9], [-4.6, 2.4]];
  shootSpots.forEach(([x, z]) => {
    const g = new THREE.Group();
    const green = new THREE.MeshStandardMaterial({ color: 0x4f6a2a, roughness: 0.95 });
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.5, 7), green);
    stem.position.y = 0.25;
    stem.castShadow = true;
    g.add(stem);
    for (let i = 0; i < 3; i++) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.34, 4), green);
      leaf.position.set(Math.cos(i * 2.1) * 0.1, 0.5 + i * 0.03, Math.sin(i * 2.1) * 0.1);
      leaf.rotation.set(0.7, i * 2.1, 0.5);
      g.add(leaf);
    }
    g.position.set(x, 0, z);
    scene.add(g);
    shoots.push(g);
  });

  /* ---------------- quality ---------------- */
  function setQuality(name) {
    const preset = QUALITY[name] || QUALITY.medium;
    reflectionScale = preset.reflection ?? 0.55;
    reflectionEvery = preset.reflectEvery ?? 2;
    // Keep the surface shader on every quality tier: with no mirror texture
    // it falls back to a sky-tinted scatter, so ripples and sun glints still
    // survive on low instead of flattening to a plain teal disc.
    reflectionMesh.visible = true;
    waterUniforms.uHasReflection.value = reflectionScale > 0 ? 1 : 0;
    reflectionDirty = true;
    buildBamboo(preset);
    buildParticles(preset.particles);
    sun.shadow.mapSize.set(preset.shadow, preset.shadow);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    const s = preset.span;
    sun.shadow.camera.left = -s;
    sun.shadow.camera.right = s;
    sun.shadow.camera.top = s;
    sun.shadow.camera.bottom = -s;
    sun.shadow.camera.updateProjectionMatrix();
  }

  let koiFeedUntil = 0;
  let ambientRippleTimer = 1.2;
  let koiWakeTimer = 2.4;
  let wellT = 0;

  /* ---------------- interactables ---------------- */
  const addItem = (item) => interactions.add(item);

  lanterns.forEach((lan, i) => {
    let on = true;
    addItem({
      position: lan.group.position.clone().setY(1.0),
      anchor: lan.group.position.clone().setY(1.75),
      radius: 2.0,
      whoKey: null,
      label: () => {
        if (i === 0 && quest?.isReady && !quest.solved) return t("int.puzzle");
        if (i === 0 && quest?.solved) return t("int.lanternSolved");
        return t(on ? "int.lanternOff" : "int.lanternOn");
      },
      action: () => {
        if (i === 0 && quest?.isReady && !quest.solved) {
          quest.openQuiz();
          return null;
        }
        if (i === 0 && quest?.solved) return null;
        on = !on;
        lan.light.intensity = on ? 4 : 0;
        lan.glowMat.emissiveIntensity = on ? 1.2 : 0.05;
        if (on) onEntry?.("lantern");
        return on ? "line.lantern.on" : "line.lantern.off";
      },
    });
  });

  addItem({
    position: new THREE.Vector3(7.4, 0.3, 10.4),
    anchor: new THREE.Vector3(7.4, 0.8, 10.4),
    radius: 2.6,
    label: () => t("int.feedKoi"),
    action: () => {
      koiFeedUntil = performance.now() / 1000 + 10;
      const fx = pond.x;
      const fz = pond.z + pond.r * 0.72;
      for (let i = 0; i < 6; i++) {
        spawnRipple(fx + (Math.random() - 0.5) * 1.4, fz + (Math.random() - 0.5) * 0.9);
      }
      onEntry?.("koi");
      return "line.koi";
    },
  });

  shoots.forEach((g, i) => {
    let taken = false;
    const item = addItem({
      position: g.position.clone(),
      anchor: g.position.clone().setY(0.7),
      radius: 2.0,
      label: () => t("int.collect"),
      enabled: () => !taken,
      action: () => {
        taken = true;
        g.visible = false;
        onCollectShoot?.();
        return "line.shoot";
      },
    });
    g.userData.item = item;
  });

  addItem({
    position: new THREE.Vector3(5.4, 0.2, 9.6),
    anchor: new THREE.Vector3(5.4, 0.9, 9.6),
    radius: 2.0,
    label: () => t("int.sit"),
    action: () => {
      player.sitAt(new THREE.Vector3(5.4, 0.53, 9.6), -0.85, 1.02);
      return "line.sit";
    },
  });

  addItem({
    position: new THREE.Vector3(-3.2, 0.3, 5.6),
    anchor: new THREE.Vector3(-3.2, 1.6, 5.6),
    radius: 2.2,
    label: () => t("int.drawWater"),
    action: () => {
      wellT = 2.4;
      return "line.well";
    },
  });

  addItem({
    position: new THREE.Vector3(1.9, 0.4, 10.8),
    anchor: new THREE.Vector3(1.9, 1.6, 10.8),
    radius: 2.2,
    label: () => t("int.read"),
    action: () => { onEntry?.("bamboo"); return "line.sign"; },
  });

  addItem({
    position: firecracker.position.clone().setY(1.2),
    anchor: firecracker.position.clone().setY(2.6),
    radius: 2.6,
    label: () => t("int.firecracker"),
    action: () => {
      if (!firecracker.setOff()) return null;
      onEntry?.("firecracker");
      return "line.firecracker";
    },
  });

  addItem({
    position: infoA.position.clone().setY(1.0),
    anchor: infoA.position.clone().setY(1.6),
    radius: 2.1,
    label: () => t("int.info"),
    action: () => { onEntry?.("bamboo"); return "line.info.bamboo"; },
  });

  addItem({
    position: infoB.position.clone().setY(1.0),
    anchor: infoB.position.clone().setY(1.6),
    radius: 2.1,
    label: () => t("int.info"),
    action: () => { onEntry?.("house"); return "line.info.house"; },
  });

  for (const { g, data } of slipGroups) {
    addItem({
      position: g.position.clone().setY(0.3),
      anchor: g.position.clone().setY(0.8),
      radius: 2.0,
      label: () => t("int.slip"),
      enabled: () => data.active,
      action: () => {
        data.active = false;
        g.visible = false;
        quest?.collectSlip(data.id, data.entry);
        return data.line;
      },
    });
  }

  const pondOutline = [];
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    const r = pondEdge(a) + 0.2;
    pondOutline.push([pond.x + Math.cos(a) * r, pond.z + Math.sin(a) * r]);
  }
  const mapData = {
    pond: { ...pond, outline: pondOutline },
    path: pathPts,
    bamboo: bambooMap,
    slips: slipData,
    landmarks: [
      { x: 3.4, z: -6.0, type: "lantern", label: { zh: "石灯 · 谜题", en: "Stone Lantern · Riddle" } },
      { x: -3.2, z: 5.6, type: "well", label: { zh: "古井", en: "Old Well" } },
      { x: 1.9, z: 10.8, type: "sign", label: { zh: "竹径", en: "Bamboo Path" } },
      { x: 3.8, z: 9.6, type: "firecracker", label: { zh: "鞭炮", en: "Firecrackers" } },
    ],
  };

  function lightPuzzleLantern() {
    const l = lanterns[0];
    l.glowMat.color.set(0xffd08a);
    l.glowMat.emissiveIntensity = 2.6;
    l.light.color.set(0xffc46a);
    l.light.intensity = 14;
    l.light.userData.base = 14;
  }

  /** Re-apply a saved run: collected slips disappear, solved lantern stays lit. */
  function restoreProgress(progress) {
    if (!progress) return;
    const slips = new Set(progress.slips || []);
    for (const { g, data } of slipGroups) {
      if (slips.has(data.id)) {
        data.active = false;
        g.visible = false;
      }
    }
    if (progress.solved) lightPuzzleLantern();
  }

  /* ---------------- update ---------------- */
  function update(dt, time) {
    leafTime.value = time;

    // Keep the sun and its shadow camera fixed over the central clearing.
    // The light direction is unchanged, and the shadow map can refresh at a
    // low rate instead of every frame while the player walks around.
    sun.position.set(sunOffset.x, sunOffset.y, sunOffset.z);
    sun.target.position.set(0, 0, 0);
    sun.target.updateMatrixWorld();

    // Thin the fog above the treetops so the lift's high deck can still see
    // the roofs and pond below.
    if (scene.fog) {
      const altitude = Math.max(0, player.position.y - 6);
      scene.fog.density = baseFogDensity * (raining ? 1.55 : 1) * Math.max(0.3, 1 - altitude / 100);
    }
    skyPos.set(player.position.x, player.position.y + 1.64, player.position.z);
    sky.update(time, skyPos, dt, player.yaw);
    skyLanterns.update(dt, time);
    renderReflection(time);

    // Exterior IBL is deliberately bright, but indoors it reflects a clear
    // sky through the whole room and washes pale plaster and wood to white.
    // Rebalance toward warm hemisphere/fill light while the player is inside.
    const inside = insideRoom(player.position.x, player.position.z);
    const targetEnv = inside ? Math.max(0.2, baseEnv * 0.3) : baseEnv;
    const targetHemi = inside ? baseHemi * 2.0 + 0.45 : baseHemi;
    const targetFill = inside ? baseFill * 1.5 + 0.25 : baseFill;
    const lightK = Math.min(1, dt * 3.5);
    scene.environmentIntensity += (targetEnv - scene.environmentIntensity) * lightK;
    hemi.intensity += (targetHemi - hemi.intensity) * lightK;
    fill.intensity += (targetFill - fill.intensity) * lightK;

    M.waterNormal.offset.x = (M.waterNormal.offset.x + dt * 0.008) % 1;
    M.waterNormal.offset.y = (M.waterNormal.offset.y + dt * 0.005) % 1;
    caustic.material.opacity = timeName === "night" ? 0.015 : 0.045;
    // The night reflection camera sees the bright moonlit sky/plaza and made
    // the pond read as a milky panel. Dim the mirror and the surface blend at
    // night while keeping the ripples and lantern glints readable.
    waterUniforms.uReflectionGain.value = timeName === "night" ? 0.42 : timeName === "dusk" ? 0.62 : 1.0;
    waterUniforms.uStrength.value = timeName === "night" ? 0.72 : timeName === "dusk" ? 0.82 : 1.0;
    if (viewCamera) waterUniforms.uCamera.value.copy(viewCamera.position);
    renderer.getDrawingBufferSize(reflectionSize);
    waterUniforms.uResolution.value.copy(reflectionSize);
    waterUniforms.uTime.value = time;
    waterUniforms.uWaterColor.value.setHex(
      timeName === "night" ? 0x0e3029 : timeName === "dusk" ? 0x173d35 : 0x1f4b43,
    );
    waterUniforms.uSunDir.value.copy(sun.position).normalize();
    waterUniforms.uSunColor.value.copy(sun.color);
    waterUniforms.uSunPower.value = Math.min(1.4, sun.intensity * 0.32);
    stepRipples();
    causticTex.offset.x = (causticTex.offset.x + dt * 0.012) % 1;
    causticTex.offset.y = (causticTex.offset.y + dt * 0.007) % 1;

    fishSchool.update(dt, time, performance.now() / 1000 < koiFeedUntil);

    // A koi rolling near the surface leaves a small wake of its own.
    koiWakeTimer -= dt;
    if (koiWakeTimer <= 0) {
      const fish = koi[(Math.random() * koi.length) | 0];
      if (fish?.root) {
        queueRipple(fish.root.position.x, fish.root.position.z, 0.22 + Math.random() * 0.12);
      }
      koiWakeTimer = 2.6 + Math.random() * 3.6;
    }

    // Constant low-level rings keep the pond alive even when nobody is
    // feeding the koi; the ring meshes are short-lived and self-dispose.
    ambientRippleTimer -= dt;
    if (ambientRippleTimer <= 0) {
      const ra = Math.random() * Math.PI * 2;
      const rr = Math.sqrt(Math.random()) * pond.r * 0.82;
      spawnRipple(pond.x + Math.cos(ra) * rr, pond.z + Math.sin(ra) * rr);
      // A second, smaller ring a moment later makes the disturbance read as
      // a droplet rather than a single expanding hoop.
      const ra2 = ra + 0.4 + Math.random() * 0.8;
      const rr2 = rr + (Math.random() - 0.5) * 0.4;
      spawnRipple(pond.x + Math.cos(ra2) * rr2, pond.z + Math.sin(ra2) * rr2);
      ambientRippleTimer = 0.9 + Math.random() * 2.0;
    }

    if (particles) {
      // Interior rooms should not look like a starfield. Dust motes are an
      // outdoor volume effect; hide the whole system once the player is inside.
      particles.visible = !insideRoom(player.position.x, player.position.z);
      const arr = particles.geometry.attributes.position.array;
      for (let i = 0; i < pPhase.length; i++) {
        const ph = pPhase[i];
        arr[i * 3] = pBase[i * 3] + Math.sin(time * 0.3 + ph) * 0.6;
        arr[i * 3 + 1] = pBase[i * 3 + 1] + Math.sin(time * 0.22 + ph * 1.7) * 0.3;
        arr[i * 3 + 2] = pBase[i * 3 + 2] + Math.cos(time * 0.28 + ph) * 0.6;
      }
      particles.geometry.attributes.position.needsUpdate = true;
    }

    fireflyOpacity += (fireflyTarget - fireflyOpacity) * Math.min(1, dt * 1.6);
    // Fireflies are an outdoor layer; do not let them bleed into rooms.
    fireflies.visible = fireflyOpacity > 0.01 && !insideRoom(player.position.x, player.position.z);
    if (fireflies.visible) {
      const arr = fireflyGeo.attributes.position.array;
      for (let i = 0; i < fireflyCount; i++) {
        const ph = fireflyPhase[i];
        arr[i * 3] = fireflyBase[i * 3] + Math.sin(time * 0.42 + ph) * 0.7;
        arr[i * 3 + 1] = fireflyBase[i * 3 + 1] + Math.sin(time * 0.31 + ph * 1.9) * 0.32;
        arr[i * 3 + 2] = fireflyBase[i * 3 + 2] + Math.cos(time * 0.36 + ph) * 0.7;
      }
      fireflyGeo.attributes.position.needsUpdate = true;
      fireflyMat.opacity = fireflyOpacity * (0.5 + Math.sin(time * 2.1) * 0.12 + Math.sin(time * 5.3) * 0.05);
    }

    for (let i = 0; i < lanterns.length; i++) {
      const l = lanterns[i];
      const base = l.light.userData.base ?? (l.light.userData.base = l.light.intensity);
      l.light.intensity = base * lanternScale * (0.94 + Math.sin(time * 6.7 + i) * 0.06);
    }

    if (wellT > 0) {
      wellT = Math.max(0, wellT - dt);
      const k = Math.sin((2.4 - wellT) / 2.4 * Math.PI);
      well.bucket.position.y = 1.2 - k * 0.75;
      well.rope.position.y = 1.6 - k * 0.375;
    }

    shoots.forEach((g, i) => {
      if (!g.visible) return;
      g.position.y = Math.sin(time * 1.4 + i) * 0.008;
    });

    for (const fl of floatingLanterns) {
      fl.group.position.y = 0.065 + Math.sin(time * 1.3 + fl.phase) * 0.012;
      fl.group.rotation.y += dt * 0.06;
      fl.light.intensity = 0.8 * lanternScale;
      fl.halo.material.opacity = 0.1 + 0.2 * Math.min(1, lanternScale);
    }

    const showBugs = timeName !== "night";
    for (const b of pondBugs) {
      b.sprite.visible = showBugs;
      if (!showBugs) continue;
      const a = time * b.speed + b.phase;
      b.sprite.position.set(
        pond.x + Math.cos(a) * b.r,
        0.68 + Math.sin(time * 2.3 + b.phase) * 0.12,
        pond.z + Math.sin(a) * b.r * 0.72,
      );
      b.sprite.material.rotation = Math.sin(time * 3 + b.phase) * 0.18;
    }

    firecracker.update(dt);
  }

  function refreshShadowBases() {
    for (const l of lanterns) l.light.userData.base = l.light.intensity;
  }

  // A bank-side sky-lantern release; it only appears at dusk/night.
  interactions.add({
    position: new THREE.Vector3(pond.x, 0.7, pond.z + 3.8),
    anchor: new THREE.Vector3(pond.x, 1.35, pond.z + 3.8),
    radius: 2.4,
    label: () => t("int.skyLantern"),
    enabled: () => skyLanterns.ready && (timeName === "dusk" || timeName === "night"),
    action: () => {
      const ok = skyLanterns.launch(pond.x, pond.z);
      if (!ok) return null;
      audio?.chime?.();
      quest?.addEntry("sky");
      return "line.skyLantern";
    },
  });

  setQuality("high");
  applyTime("dusk");
  refreshShadowBases();

  return {
    update,
    setQuality,
    setTimeOfDay: applyTime,
    getTimeName: () => timeName,
    setSkySeason: (name) => sky.setSeason(name),
    getSkySeason: () => sky.getSeason(),
    setMoonPhase: (phase) => sky.setMoonPhase(phase),
    getMoonPhase: () => sky.getMoonPhase(),
    startMeteorShower: (seconds) => sky.startMeteorShower(seconds),
    isMeteorShower: () => sky.isMeteorShower(),
    setRain,
    isRaining: () => raining,
    restoreProgress,
    obstacles,
    pond,
    water,
    reflectionMesh,
    lanterns,
    koi,
    ground,
    sun,
    hemi,
    fill,
    sky,
    skyLanterns,
    fireflies,
    mapData,
    slipData,
    firecracker,
    lightPuzzleLantern,
  };
}
