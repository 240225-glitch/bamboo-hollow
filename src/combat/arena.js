import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/* ------------------------------------------------------------------ */
/*  Ember Watch — courtyard defence set                               */
/*                                                                    */
/*  Everything is procedural and merges down to a handful of static   */
/*  draw calls. The arena lives at the clearing around (0, 4), with   */
/*  the pond, well, drum, sign, bench and pavilion left untouched.    */
/* ------------------------------------------------------------------ */

const TAU = Math.PI * 2;
const ARENA_CENTER = { x: 0, z: 4 };
const POND = { x: 8.6, z: 6.8, r: 3.2 };
const PLAYER_START = { x: 0, z: 15 };

const MOODS = {
  dusk: {
    flame: 0.86,
    ember: 0.85,
    coal: 0.55,
    ward: 0.48,
    lantern: 0.62,
    halo: 0.7,
  },
  night: {
    flame: 1.12,
    ember: 1.15,
    coal: 1.05,
    ward: 1.0,
    lantern: 1.0,
    halo: 1.0,
  },
};

/* Solid cover slabs. `ry` is the mesh rotation; the wall/banner faces
   local +Z, while barricades and the cart are roughly tangential. */
const COVER_LAYOUT = [
  { id: "barricadeSW", x: -4.4, z: -4.8, ry: 0.46, w: 2.78, h: 1.0, d: 0.58 },
  { id: "barricadeE", x: 4.9, z: 1.0, ry: -1.02, w: 2.78, h: 1.0, d: 0.58 },
  { id: "stoneWallW", x: -6.6, z: 2.8, ry: 1.39, w: 3.5, h: 1.2, d: 0.7 },
  { id: "sandbagsNW", x: -3.1, z: 8.6, ry: 2.55, w: 2.35, h: 0.95, d: 0.95 },
  { id: "cartSE", x: 3.6, z: -3.3, ry: -0.46, w: 2.15, h: 1.2, d: 1.15 },
  { id: "ammoCrate", x: -2.3, z: 12.4, ry: 0.72, w: 0.98, h: 0.62, d: 0.7 },
];

/* Player positions in the lee of each cover. Several pieces offer a
   point on either face so the player can flank or fall back. */
const COVER_POINTS = [
  { x: -4.0, z: -4.0, height: 1.0 },
  { x: -4.8, z: -5.6, height: 1.0 },
  { x: 4.1, z: 1.5, height: 1.0 },
  { x: 5.7, z: 0.5, height: 1.0 },
  { x: -5.6, z: 3.0, height: 1.2 },
  { x: -7.6, z: 2.6, height: 1.2 },
  { x: -2.5, z: 7.7, height: 0.95 },
  { x: -3.6, z: 9.35, height: 0.95 },
  { x: 3.16, z: -2.4, height: 1.2 },
];

const BRAZIERS = [
  { x: 3.6, z: 6.0, phase: 0.0 },
  { x: -7.6, z: 6.1, phase: 1.7 },
  { x: -1.3, z: -6.1, phase: 3.3 },
  { x: 6.6, z: -2.8, phase: 5.1 },
];

const BANNER_SPECS = [
  { x: -10.0, z: 8.9, phase: 0.4 },
  { x: 11.7, z: 10.8, phase: 2.2 },
  { x: -5.6, z: -8.6, phase: 4.1 },
];

const LANTERN_POLES = [
  { x: -7.0, z: 10.9 },
  { x: -3.9, z: 11.1 },
];

const SPAWN_CANDIDATES = [
  { x: 0, z: 30 },
  { x: -20, z: 26 },
  { x: 20, z: 26 },
  { x: -31, z: 10 },
  { x: 31, z: 8 },
  { x: -25, z: -18 },
  { x: 25, z: -20 },
  { x: 0, z: -31 },
  { x: -38, z: -6 },
  { x: 38, z: -4 },
  { x: -12, z: 38 },
  { x: 12, z: 38 },
];

const BUILDING_FOOTPRINTS = [
  { x: -13, z: -2.5, w: 7.4, d: 6.2, ry: Math.PI / 2 },
  { x: 0, z: -14, w: 8.6, d: 6.4, ry: 0 },
];

/* ------------------------------------------------------------------ */
/*  small helpers                                                     */
/* ------------------------------------------------------------------ */

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function scaleBoxUV(geo, w, h, d, tile) {
  const uv = geo.attributes.uv;
  if (!uv || !tile) return;
  const dims = [
    [d, h], [d, h],
    [w, d], [w, d],
    [w, h], [w, h],
  ];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      uv.setXY(idx, uv.getX(idx) * dims[f][0] / tile, uv.getY(idx) * dims[f][1] / tile);
    }
  }
  uv.needsUpdate = true;
}

function addMesh(parent, geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  parent.add(mesh);
  return mesh;
}

function addBox(parent, material, w, h, d, x = 0, y = 0, z = 0, opts = {}) {
  const geo = new THREE.BoxGeometry(w, h, d);
  if (opts.tile) scaleBoxUV(geo, w, h, d, opts.tile);
  return addMesh(parent, geo, material, x, y, z, opts.rx || 0, opts.ry || 0, opts.rz || 0);
}

function addCyl(parent, material, rt, rb, h, seg = 8, x = 0, y = 0, z = 0, opts = {}) {
  const geo = new THREE.CylinderGeometry(rt, rb, h, seg, 1, !!opts.open);
  return addMesh(parent, geo, material, x, y, z, opts.rx || 0, opts.ry || 0, opts.rz || 0);
}

function addSphere(parent, material, radius, x = 0, y = 0, z = 0, opts = {}) {
  const geo = new THREE.SphereGeometry(radius, opts.ws || 9, opts.hs || 6);
  return addMesh(parent, geo, material, x, y, z, opts.rx || 0, opts.ry || 0, opts.rz || 0);
}

function addTorus(parent, material, radius, tube, x = 0, y = 0, z = 0, opts = {}) {
  const geo = new THREE.TorusGeometry(
    radius, tube, opts.radial || 5, opts.tubular || 12, opts.arc || TAU,
  );
  return addMesh(parent, geo, material, x, y, z, opts.rx || 0, opts.ry || 0, opts.rz || 0);
}

/** Build a UV strip geometry for one hanging banner (three paper slips). */
function makeBannerPaperGeometry() {
  const strips = [
    { x: -0.31, w: 0.25, len: 1.32, sag: 0.028 },
    { x: 0.0, w: 0.27, len: 1.48, sag: 0.036 },
    { x: 0.31, w: 0.24, len: 1.26, sag: 0.024 },
  ];
  const geos = [];
  strips.forEach((strip, col) => {
    const geo = new THREE.PlaneGeometry(strip.w, strip.len, 1, 3);
    geo.translate(strip.x, -strip.len / 2, 0);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const down = Math.min(1, Math.max(0, -y / strip.len));
      pos.setZ(i, Math.sin(down * Math.PI) * strip.sag + col * 0.003);
      uv.setX(i, uv.getX(i) / 3 + col / 3);
    }
    uv.needsUpdate = true;
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    geos.push(geo);
  });
  const merged = mergeGeometries(geos, false);
  geos.forEach((g) => g.dispose());
  return merged;
}

function distanceToBoxXZ(x, z, c) {
  const cos = Math.cos(c.ry || 0);
  const sin = Math.sin(c.ry || 0);
  const dx = x - c.x;
  const dz = z - c.z;
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  const ox = Math.max(Math.abs(lx) - c.w / 2, 0);
  const oz = Math.max(Math.abs(lz) - c.d / 2, 0);
  return Math.hypot(ox, oz);
}

function pointInBoxXZ(x, z, c, pad = 0) {
  const cos = Math.cos(c.ry || 0);
  const sin = Math.sin(c.ry || 0);
  const dx = x - c.x;
  const dz = z - c.z;
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  return Math.abs(lx) <= c.w / 2 + pad && Math.abs(lz) <= c.d / 2 + pad;
}

/* ------------------------------------------------------------------ */
/*  procedural canvas textures                                        */
/* ------------------------------------------------------------------ */

function canvasTexture(width, height, draw, { srgb = true, wrap = false } = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  draw(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  if (wrap) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  return tex;
}

function makeFlameTexture() {
  return canvasTexture(128, 256, (ctx, w, h) => {
    const rnd = mulberry32(0xf1a3e);
    const cx = w / 2;
    ctx.clearRect(0, 0, w, h);

    const outer = ctx.createRadialGradient(cx, h * 0.78, 3, cx, h * 0.7, h * 0.62);
    outer.addColorStop(0, "rgba(255,250,224,1)");
    outer.addColorStop(0.2, "rgba(255,220,138,.96)");
    outer.addColorStop(0.48, "rgba(255,142,52,.72)");
    outer.addColorStop(0.78, "rgba(226,64,10,.24)");
    outer.addColorStop(1, "rgba(120,16,0,0)");
    ctx.fillStyle = outer;
    ctx.beginPath();
    ctx.moveTo(cx, h * 0.03);
    ctx.bezierCurveTo(cx + w * 0.17, h * 0.22, cx + w * 0.38, h * 0.5, cx + w * 0.17, h * 0.86);
    ctx.bezierCurveTo(cx + w * 0.08, h * 0.97, cx - w * 0.08, h * 0.97, cx - w * 0.19, h * 0.86);
    ctx.bezierCurveTo(cx - w * 0.38, h * 0.5, cx - w * 0.15, h * 0.22, cx, h * 0.03);
    ctx.closePath();
    ctx.fill();

    const inner = ctx.createRadialGradient(cx, h * 0.82, 2, cx, h * 0.79, h * 0.4);
    inner.addColorStop(0, "rgba(255,255,242,1)");
    inner.addColorStop(0.3, "rgba(255,240,183,.95)");
    inner.addColorStop(0.68, "rgba(255,177,74,.52)");
    inner.addColorStop(1, "rgba(255,110,20,0)");
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.moveTo(cx, h * 0.3);
    ctx.bezierCurveTo(cx + w * 0.1, h * 0.46, cx + w * 0.19, h * 0.66, cx + w * 0.08, h * 0.9);
    ctx.bezierCurveTo(cx + w * 0.02, h * 0.97, cx - w * 0.03, h * 0.97, cx - w * 0.09, h * 0.9);
    ctx.bezierCurveTo(cx - w * 0.2, h * 0.66, cx - w * 0.11, h * 0.46, cx, h * 0.3);
    ctx.closePath();
    ctx.fill();

    // A second licking tongue makes the silhouette less symmetrical.
    ctx.fillStyle = "rgba(255,170,70,.34)";
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.02, h * 0.42);
    ctx.bezierCurveTo(cx - w * 0.3, h * 0.5, cx - w * 0.24, h * 0.7, cx - w * 0.16, h * 0.76);
    ctx.bezierCurveTo(cx - w * 0.04, h * 0.62, cx - w * 0.01, h * 0.56, cx - w * 0.02, h * 0.42);
    ctx.fill();

    // Warm base bloom.
    const base = ctx.createRadialGradient(cx, h * 0.94, 2, cx, h * 0.94, 58);
    base.addColorStop(0, "rgba(255,190,100,.5)");
    base.addColorStop(1, "rgba(255,90,20,0)");
    ctx.fillStyle = base;
    ctx.fillRect(0, h * 0.78, w, h * 0.22);

    // Sooty stray sparks.
    for (let i = 0; i < 10; i++) {
      ctx.fillStyle = `rgba(255,${170 + (rnd() * 50) | 0},90,${0.16 + rnd() * 0.25})`;
      ctx.beginPath();
      ctx.arc(cx + (rnd() - 0.5) * w * 0.34, h * (0.18 + rnd() * 0.6), 1 + rnd() * 2.2, 0, TAU);
      ctx.fill();
    }
  });
}

function makeEmberTexture() {
  return canvasTexture(64, 64, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2);
    g.addColorStop(0, "rgba(255,255,236,1)");
    g.addColorStop(0.25, "rgba(255,226,150,.95)");
    g.addColorStop(0.55, "rgba(255,140,50,.44)");
    g.addColorStop(1, "rgba(255,80,10,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

function makeBannerTexture() {
  return canvasTexture(384, 512, (ctx, w, h) => {
    const rnd = mulberry32(0xb4a9e);
    ctx.clearRect(0, 0, w, h);
    const columns = [
      { text: "岁火长明", bottom: 492 },
      { text: "守土安民", bottom: 470 },
      { text: "竹影藏锋", bottom: 486 },
    ];
    columns.forEach((col, ci) => {
      const left = ci * 128 + 7;
      const right = ci * 128 + 121;
      const mid = (left + right) / 2;
      const bottom = col.bottom;
      const grad = ctx.createLinearGradient(0, 0, 0, bottom);
      grad.addColorStop(0, "#b5342a");
      grad.addColorStop(0.55, "#a92d23");
      grad.addColorStop(1, "#8e241c");
      ctx.beginPath();
      ctx.moveTo(left + 2, 8);
      ctx.lineTo(right - 1, 6);
      ctx.lineTo(right, bottom - 8);
      for (let i = 7; i >= 0; i--) {
        const x = left + (right - left) * (i / 8);
        ctx.lineTo(x, bottom + (i % 2 ? 3 : -8) + (ci * 4));
      }
      ctx.lineTo(left, bottom - 8);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.strokeStyle = "rgba(92,20,14,.55)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Paper fibres and water stains.
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = `rgba(${210 + (rnd() * 30) | 0},${120 + (rnd() * 40) | 0},80,${0.025 + rnd() * 0.06})`;
        ctx.fillRect(left + 3 + rnd() * (right - left - 6), 10 + rnd() * (bottom - 22), 1, 3 + rnd() * 12);
      }
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = `rgba(70,12,8,${0.04 + rnd() * 0.06})`;
        ctx.beginPath();
        ctx.ellipse(
          left + 10 + rnd() * (right - left - 20),
          20 + rnd() * (bottom - 40),
          6 + rnd() * 18, 3 + rnd() * 9, rnd() * TAU, 0, TAU,
        );
        ctx.fill();
      }

      // Dark top binding and a worn gold pin.
      ctx.fillStyle = "rgba(58,16,12,.7)";
      ctx.fillRect(left + 1, 8, right - left - 1, 5);
      ctx.fillStyle = "#d8b25e";
      ctx.beginPath();
      ctx.arc(mid, 14, 3.2, 0, TAU);
      ctx.fill();

      // Black calligraphy, four characters per slip.
      ctx.fillStyle = "#171009";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = 'bold 82px "Songti SC", "STSong", "Noto Serif CJK SC", serif';
      const chars = [...col.text];
      chars.forEach((ch, i) => {
        ctx.save();
        ctx.translate(mid + (rnd() - 0.5) * 2.2, 77 + i * 104 + (rnd() - 0.5) * 2);
        ctx.rotate((rnd() - 0.5) * 0.018);
        ctx.fillText(ch, 0, 0);
        ctx.restore();
      });

      // A tiny vermillion seal at the foot of the middle slip.
      if (ci === 1) {
        ctx.fillStyle = "rgba(28,12,8,.9)";
        ctx.fillRect(mid - 9, bottom - 42, 18, 18);
        ctx.strokeStyle = "rgba(185,60,38,.9)";
        ctx.lineWidth = 1;
        ctx.strokeRect(mid - 9, bottom - 42, 18, 18);
      }
    });
  });
}

function makeAmmoLabelTexture() {
  return canvasTexture(256, 160, (ctx, w, h) => {
    const rnd = mulberry32(0xa11ce);
    ctx.fillStyle = "#f1e6cb";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 80; i++) {
      ctx.fillStyle = `rgba(120,96,60,${0.02 + rnd() * 0.05})`;
      ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 3, 1);
    }
    ctx.strokeStyle = "#6b2b22";
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.strokeStyle = "rgba(107,43,34,.5)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(15, 15, w - 30, h - 30);

    ctx.fillStyle = "#261d15";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = 'bold 56px "Songti SC", "STSong", serif';
    ctx.fillText("岁火", w / 2 - 16, 55);
    ctx.font = '26px "Songti SC", "STSong", serif';
    ctx.fillText("弹药 · AMMO", w / 2, 101);
    ctx.font = '13px "Helvetica Neue", sans-serif';
    ctx.fillStyle = "rgba(38,29,21,.62)";
    ctx.fillText("SEALED BY THE WATCH", w / 2, 130);

    ctx.fillStyle = "#b5342a";
    ctx.fillRect(w - 58, h - 58, 38, 38);
    ctx.fillStyle = "#f1e6cb";
    ctx.font = 'bold 26px "Songti SC", "STSong", serif';
    ctx.fillText("守", w - 39, h - 37);
  });
}

function makePlaqueTexture() {
  return canvasTexture(256, 160, (ctx, w, h) => {
    ctx.fillStyle = "#1b1a17";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#d8b25e";
    ctx.lineWidth = 4;
    ctx.strokeRect(9, 9, w - 18, h - 18);
    ctx.strokeStyle = "rgba(216,178,94,.45)";
    ctx.lineWidth = 1.3;
    ctx.strokeRect(16, 16, w - 32, h - 32);
    ctx.fillStyle = "#e6c87b";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = 'bold 92px "Songti SC", "STSong", serif';
    ctx.fillText("镇", w / 2, 78);
    ctx.font = '14px "Songti SC", "STSong", serif';
    ctx.fillStyle = "rgba(230,200,123,.72)";
    ctx.fillText("岁火守卫", w / 2, 138);
  });
}

function makeWardTexture() {
  return canvasTexture(512, 512, (ctx, w, h) => {
    const rnd = mulberry32(0x3a9d);
    const cx = w / 2;
    const cy = h / 2;
    ctx.clearRect(0, 0, w, h);
    ctx.lineCap = "round";

    const circle = (r, lw, alpha, dash = null) => {
      ctx.beginPath();
      ctx.strokeStyle = `rgba(255,233,191,${alpha})`;
      ctx.lineWidth = lw;
      if (dash) ctx.setLineDash(dash);
      ctx.arc(cx, cy, r, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
    };

    circle(235, 2.2, 0.8);
    circle(226, 0.9, 0.34);
    circle(176, 1.5, 0.62, [12, 9]);
    circle(162, 0.8, 0.3);
    circle(96, 1.2, 0.48);
    circle(84, 0.7, 0.26);

    // Eight gates, each a pair of broken strokes.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU - Math.PI / 2;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * 199, cy + Math.sin(a) * 199);
      ctx.rotate(a + Math.PI / 2);
      ctx.strokeStyle = "rgba(255,220,160,.7)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-9, 0);
      ctx.lineTo(-3, 0);
      ctx.moveTo(4, 0);
      ctx.lineTo(9, 0);
      ctx.moveTo(0, -7);
      ctx.lineTo(0, 7);
      ctx.stroke();
      ctx.restore();
    }

    // Ticks between the rings.
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      const inner = i % 3 === 0 ? 208 : 216;
      ctx.strokeStyle = `rgba(255,224,168,${i % 3 === 0 ? 0.6 : 0.3})`;
      ctx.lineWidth = i % 3 === 0 ? 1.8 : 1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * 222, cy + Math.sin(a) * 222);
      ctx.stroke();
    }

    // Four characters around the seal.
    const chars = ["岁", "火", "镇", "安"];
    chars.forEach((ch, i) => {
      const a = (i / 4) * TAU - Math.PI / 2;
      ctx.save();
      ctx.translate(cx + Math.cos(a) * 126, cy + Math.sin(a) * 126);
      ctx.rotate(a + Math.PI / 2);
      ctx.fillStyle = "rgba(255,228,176,.62)";
      ctx.font = '42px "Songti SC", "STSong", serif';
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(ch, 0, 0);
      ctx.restore();
    });

    // Central seal and cross-hairs.
    ctx.strokeStyle = "rgba(255,224,168,.55)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx - 31, cy - 31, 62, 62);
    ctx.beginPath();
    ctx.moveTo(cx - 57, cy); ctx.lineTo(cx - 38, cy);
    ctx.moveTo(cx + 38, cy); ctx.lineTo(cx + 57, cy);
    ctx.moveTo(cx, cy - 57); ctx.lineTo(cx, cy - 38);
    ctx.moveTo(cx, cy + 38); ctx.lineTo(cx, cy + 57);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,224,168,.32)";
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, TAU);
    ctx.fill();

    // Sparse ink grit so the ring feels painted, not printed.
    for (let i = 0; i < 70; i++) {
      const a = rnd() * TAU;
      const r = 70 + rnd() * 168;
      ctx.fillStyle = `rgba(255,210,150,${0.05 + rnd() * 0.11})`;
      ctx.fillRect(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 1 + rnd() * 2.5, 1 + rnd() * 1.5);
    }
  });
}

function makeBurlapTexture() {
  return canvasTexture(64, 64, (ctx, w, h) => {
    const rnd = mulberry32(0x5ac);
    ctx.fillStyle = "#a88c63";
    ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 3) {
      ctx.fillStyle = `rgba(70,52,32,${0.08 + rnd() * 0.06})`;
      ctx.fillRect(x, 0, 1, h);
    }
    for (let y = 0; y < h; y += 3) {
      ctx.fillStyle = `rgba(225,206,164,${0.07 + rnd() * 0.08})`;
      ctx.fillRect(0, y, w, 1);
    }
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(${50 + rnd() * 40 | 0},${38 + rnd() * 30 | 0},24,${0.08 + rnd() * 0.12})`;
      ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1);
    }
    ctx.strokeStyle = "rgba(70,50,30,.25)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 18);
    ctx.lineTo(w, 22);
    ctx.stroke();
  }, { wrap: true });
}

/* ------------------------------------------------------------------ */
/*  arena factory                                                     */
/* ------------------------------------------------------------------ */

/**
 * Build the Ember Watch courtyard defence set.
 *
 * @param {Object} opts
 * @param {THREE.Scene} opts.scene
 * @param {Object} opts.M materials from src/assets.js
 * @param {Object} opts.player Player instance (position/start)
 * @param {Array} opts.colliders shared solid-box array
 * @param {Array} opts.obstacles shared circle-obstacle array
 * @param {number} [opts.bounds=56]
 * @returns {{
 *   group: THREE.Group,
 *   blockers: Array<{x:number,y:number,z:number,w:number,h:number,d:number,ry:number}>,
 *   spawnPoints: Array<{x:number,z:number}>,
 *   coverPoints: Array<{x:number,z:number,height:number}>,
 *   update: (dt:number,time:number)=>void,
 *   setActive: (on:boolean)=>void,
 *   setMood: (mood:"dusk"|"night")=>void,
 *   dispose: ()=>void
 * }}
 */
export function createCombatArena({
  scene,
  M,
  player,
  colliders = [],
  obstacles = [],
  bounds = 56,
}) {
  const group = new THREE.Group();
  group.name = "ember-watch-arena";
  group.visible = false;
  scene.add(group);

  const rand = mulberry32(0x5ea1f0);

  /* ---------------- owned resources ---------------- */
  const ownedTextures = new Set();
  const ownedMaterials = new Set();
  const ownedGeometries = new Set();

  const ownTexture = (tex) => {
    ownedTextures.add(tex);
    return tex;
  };
  const ownMaterial = (mat) => {
    ownedMaterials.add(mat);
    return mat;
  };

  const flameTex = ownTexture(makeFlameTexture());
  const emberTex = ownTexture(makeEmberTexture());
  const bannerTex = ownTexture(makeBannerTexture());
  const ammoLabelTex = ownTexture(makeAmmoLabelTexture());
  const plaqueTex = ownTexture(makePlaqueTexture());
  const wardTex = ownTexture(makeWardTexture());
  const burlapTex = ownTexture(makeBurlapTexture());
  burlapTex.repeat.set(2.4, 1.5);

  /* ---------------- materials ---------------- */
  const sandbagMat = ownMaterial(new THREE.MeshStandardMaterial({
    map: burlapTex,
    color: 0x9d8157,
    roughness: 1,
    metalness: 0,
    flatShading: true,
  }));
  const sandbagDarkMat = ownMaterial(sandbagMat.clone());
  sandbagDarkMat.color.set(0x826844);
  const mossMat = ownMaterial(new THREE.MeshStandardMaterial({
    color: 0x46552b,
    roughness: 1,
    metalness: 0,
  }));
  const coalMat = ownMaterial(new THREE.MeshStandardMaterial({
    color: 0x150b07,
    roughness: 0.92,
    metalness: 0.05,
    emissive: new THREE.Color(0xff4b12),
    emissiveIntensity: 0.8,
  }));
  const lanternPaperMat = ownMaterial(new THREE.MeshStandardMaterial({
    color: 0xf2e4c4,
    roughness: 0.92,
    metalness: 0,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(0xffb25e),
    emissiveIntensity: 0.7,
  }));
  const bannerMat = ownMaterial(new THREE.MeshStandardMaterial({
    map: bannerTex,
    roughness: 0.88,
    metalness: 0,
    side: THREE.DoubleSide,
    alphaTest: 0.32,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: bannerTex,
    emissiveIntensity: 0.14,
  }));
  const ammoLabelMat = ownMaterial(new THREE.MeshStandardMaterial({
    map: ammoLabelTex,
    roughness: 0.92,
    metalness: 0,
  }));
  const plaqueMat = ownMaterial(new THREE.MeshStandardMaterial({
    map: plaqueTex,
    roughness: 0.6,
    metalness: 0.15,
    emissive: new THREE.Color(0x201305),
    emissiveIntensity: 0.28,
  }));
  const wardMat = ownMaterial(new THREE.MeshBasicMaterial({
    map: wardTex,
    color: 0xffc46a,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  }));

  const flameOuterMat = ownMaterial(new THREE.SpriteMaterial({
    map: flameTex,
    color: 0xffb466,
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }));
  const flameInnerMat = ownMaterial(new THREE.SpriteMaterial({
    map: flameTex,
    color: 0xffe0a0,
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }));
  const haloMat = ownMaterial(new THREE.SpriteMaterial({
    map: emberTex,
    color: 0xff8a36,
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }));
  const lanternGlowMat = ownMaterial(new THREE.SpriteMaterial({
    map: emberTex,
    color: 0xffb25e,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  }));
  const emberMat = ownMaterial(new THREE.PointsMaterial({
    map: emberTex,
    size: 0.062,
    sizeAttenuation: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
    color: 0xffffff,
    toneMapped: false,
  }));
  const groundGlowMat = ownMaterial(new THREE.MeshBasicMaterial({
    map: emberTex,
    color: 0xff7226,
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  }));

  /* ---------------- static prop construction ---------------- */
  const staticRoots = [];

  function stageStatic(propGroup, x, z, ry = 0) {
    propGroup.position.set(x, 0, z);
    propGroup.rotation.y = ry;
    staticRoots.push(propGroup);
    return propGroup;
  }

  function buildBarricade(seed) {
    const g = new THREE.Group();
    const r = mulberry32(seed);
    const bamboo = M.bambooPole;
    const rope = M.cloth;
    const redCord = M.silk;

    // A-frame trestles at both ends.
    for (const sx of [-1.06, 1.06]) {
      for (const sz of [-1, 1]) {
        addCyl(g, bamboo, 0.055, 0.075, 1.18, 6, sx, 0.55, 0, {
          rx: sz * 0.52,
          rz: sx * 0.05,
        });
      }
      addTorus(g, rope, 0.108, 0.019, 0, 0.92, 0, { ry: Math.PI / 2, radial: 4, tubular: 9 });
      addTorus(g, redCord, 0.11, 0.012, 0, 0.9, 0, { ry: Math.PI / 2, radial: 4, tubular: 9 });
    }

    // Three lashed cross rails.
    for (const [y, z] of [[0.32, 0.02], [0.6, 0], [0.89, -0.02]]) {
      addCyl(g, bamboo, 0.05, 0.055, 2.5, 7, 0, y, z, { rz: Math.PI / 2 });
    }

    // A long diagonal brace and sharpened stakes on both faces, so the
    // barricade reads from either side of the courtyard.
    addCyl(g, bamboo, 0.034, 0.04, 2.2, 6, 0, 0.56, 0.17, { rz: 0.62 });
    for (const x of [-0.88, -0.44, 0.02, 0.46, 0.9]) {
      const jitter = (r() - 0.5) * 0.16;
      addCyl(g, bamboo, 0.045, 0.058, 0.8, 5, x, 0.42, 0.12, {
        rx: 0.82,
        rz: jitter,
      });
      addMesh(g, new THREE.ConeGeometry(0.05, 0.17, 5), bamboo, x, 0.7, 0.41, 0.82, 0, 0);
      addCyl(g, bamboo, 0.045, 0.058, 0.8, 5, x, 0.42, -0.12, {
        rx: -0.82,
        rz: -jitter,
      });
      addMesh(g, new THREE.ConeGeometry(0.05, 0.17, 5), bamboo, x, 0.7, -0.41, -0.82, 0, 0);
    }

    // Small lashings on the rails and the brace.
    for (const [x, y, z] of [[-0.55, 0.6, 0.06], [0.5, 0.6, 0.06], [0, 0.89, 0.05]]) {
      addTorus(g, rope, 0.062, 0.013, x, y, z, { rx: Math.PI / 2, radial: 4, tubular: 8 });
    }

    // Paper talismans and a red cloth streamer caught on the top rail.
    addMesh(g, new THREE.PlaneGeometry(0.18, 0.36), M.paper, 0.55, 0.64, 0.16, 0, 0.08, 0.08);
    addMesh(g, new THREE.PlaneGeometry(0.055, 0.055), M.silk, 0.55, 0.55, 0.163, 0, 0.08, 0.08);
    addMesh(g, new THREE.PlaneGeometry(0.14, 0.3), M.paper, -0.52, 0.6, 0.17, 0, -0.12, -0.07);
    addMesh(g, new THREE.PlaneGeometry(0.045, 0.045), M.silk, -0.52, 0.53, 0.173, 0, -0.12, -0.07);
    addCyl(g, redCord, 0.012, 0.012, 0.22, 4, 0.55, 0.87, 0.16);
    addMesh(g, new THREE.PlaneGeometry(0.44, 0.09), redCord, 0.3, 0.94, 0.02, 0, 0, -0.08);

    return g;
  }

  function buildStoneWall(seed) {
    const g = new THREE.Group();
    const r = mulberry32(seed);
    const stone = M.stone;
    const dark = M.stoneDark;

    // Footing.
    addBox(g, dark, 3.68, 0.16, 0.84, 0, 0.08, 0, { tile: 1.4 });

    // Three courses of slightly irregular blocks.
    const rows = [
      { y: 0.3, h: 0.32, n: 7, span: 3.36 },
      { y: 0.6, h: 0.3, n: 6, span: 3.3 },
      { y: 0.88, h: 0.28, n: 5, span: 3.22 },
    ];
    rows.forEach((row, ri) => {
      const bw = row.span / row.n;
      for (let i = 0; i < row.n; i++) {
        const jitter = (r() - 0.5) * 0.035;
        const x = -row.span / 2 + bw * (i + 0.5) + (ri % 2 ? bw * 0.28 : 0);
        addBox(
          g,
          (i + ri) % 2 ? stone : dark,
          bw * (0.86 + r() * 0.12),
          row.h * (0.9 + r() * 0.16),
          0.6 + r() * 0.07,
          x,
          row.y + jitter,
          (r() - 0.5) * 0.045,
          { ry: (r() - 0.5) * 0.05, tile: 1.25 },
        );
      }
    });

    // Uneven capstones keep the wall from reading as a plain box.
    let x = -1.58;
    for (let i = 0; i < 6; i++) {
      const w = 0.38 + r() * 0.24;
      const h = 0.13 + r() * 0.1;
      addBox(g, i % 2 ? stone : dark, w, h, 0.66 + r() * 0.1, x + w / 2, 1.06 + h / 2, 0, {
        ry: (r() - 0.5) * 0.08,
        rz: (r() - 0.5) * 0.035,
        tile: 1.2,
      });
      x += w + 0.015;
    }

    // The seal plaque faces local +Z (the courtyard side).
    addBox(g, dark, 0.88, 0.58, 0.1, 0, 0.75, 0.32, { tile: 0.8 });
    addMesh(g, new THREE.PlaneGeometry(0.68, 0.42), plaqueMat, 0, 0.75, 0.375);
    addBox(g, stone, 1.02, 0.11, 0.5, 0, 1.08, 0.17, { tile: 1.2 });
    for (const sx of [-0.38, 0.38]) {
      addSphere(g, M.gold, 0.028, sx, 0.75, 0.385, { ws: 7, hs: 5 });
    }

    // A few mossy chips at the foot.
    for (let i = 0; i < 6; i++) {
      const m = addMesh(
        g,
        new THREE.SphereGeometry(1, 7, 4),
        mossMat,
        (r() - 0.5) * 3.2,
        0.035,
        0.48 + r() * 0.14,
      );
      m.scale.set(0.1 + r() * 0.12, 0.035, 0.07 + r() * 0.1);
    }

    return g;
  }

  function buildSandbags(seed) {
    const g = new THREE.Group();
    const r = mulberry32(seed);
    const bagGeo = new THREE.CapsuleGeometry(0.16, 0.26, 3, 7);
    const rows = [
      { y: 0.15, n: 4, span: 1.76, z: 0 },
      { y: 0.37, n: 3, span: 1.2, z: 0.02 },
      { y: 0.58, n: 2, span: 0.62, z: -0.02 },
      { y: 0.77, n: 1, span: 0, z: 0.01 },
    ];
    rows.forEach((row, ri) => {
      for (let i = 0; i < row.n; i++) {
        const t = row.n === 1 ? 0.5 : i / (row.n - 1);
        const x = row.span === 0 ? 0 : -row.span / 2 + row.span * t;
        const bag = addMesh(
          g,
          bagGeo,
          ri === 2 || (ri === 1 && i === 1) ? sandbagDarkMat : sandbagMat,
          x + (r() - 0.5) * 0.06,
          row.y,
          row.z + (r() - 0.5) * 0.08,
          (r() - 0.5) * 0.08,
          r() * TAU,
          Math.PI / 2 + (r() - 0.5) * 0.09,
        );
        bag.scale.set(
          0.74 + r() * 0.09,
          0.94 + r() * 0.12,
          0.84 + r() * 0.12,
        );
      }
    });

    // One burst bag spilling onto the grass.
    const spill = addMesh(g, bagGeo, sandbagMat, 1.0, 0.075, 0.46, 0, 1.1, Math.PI / 2 + 0.14);
    spill.scale.set(0.7, 0.82, 0.7);
    const pile = addMesh(g, new THREE.SphereGeometry(1, 8, 5), sandbagMat, 0.82, 0.025, 0.52);
    pile.scale.set(0.32, 0.05, 0.24);

    // Two bamboo stakes pin the stack, plus a red watch ribbon.
    for (const sx of [-1.18, 1.18]) {
      addCyl(g, M.bambooPole, 0.035, 0.05, 1.72, 6, sx, 0.76, 0.08, {
        rz: sx > 0 ? -0.12 : 0.12,
      });
      addMesh(g, new THREE.ConeGeometry(0.055, 0.14, 5), M.bambooPole, sx, 1.62, 0.08);
    }
    addMesh(g, new THREE.PlaneGeometry(0.3, 0.1), M.silk, 0.5, 0.92, 0.02, 0, 0, -0.18);

    // A fold of paper tucked between two bags.
    addMesh(g, new THREE.PlaneGeometry(0.16, 0.28), M.paper, -0.72, 0.43, 0.18, 0.12, 0.25, 0.2);

    return g;
  }

  function buildCart(seed) {
    const g = new THREE.Group();
    const r = mulberry32(seed);
    const wood = M.wood;
    const dark = M.woodDark;
    const iron = M.darkMetal;

    // The bed has fallen onto its side.
    const bed = new THREE.Group();
    bed.position.set(0, 0.62, 0);
    bed.rotation.set(1.18, 0.05, 0.1);
    g.add(bed);
    addBox(bed, dark, 1.8, 0.12, 1.05, 0, 0, 0, { tile: 1.0 });
    for (let i = 0; i < 5; i++) {
      addBox(bed, wood, 1.74, 0.055, 0.17, 0, 0.09, -0.42 + i * 0.21, {
        tile: 0.8,
        ry: (r() - 0.5) * 0.02,
      });
    }
    for (const sz of [-1, 1]) {
      addBox(bed, dark, 1.82, 0.16, 0.08, 0, 0.15, sz * 0.52, { tile: 1.0 });
    }
    for (const sx of [-0.6, 0.6]) {
      addBox(bed, M.gold, 0.05, 0.03, 0.95, sx, 0.13, 0, { tile: 0 });
    }

    // Two tall wheels, one slightly toed-in.
    for (const sx of [-0.98, 0.98]) {
      const wheel = new THREE.Group();
      wheel.position.set(sx, 0.48, 0.18);
      wheel.rotation.set(0, Math.PI / 2, sx * 0.16);
      g.add(wheel);
      addTorus(wheel, dark, 0.46, 0.055, 0, 0, 0, { radial: 6, tubular: 16 });
      addCyl(wheel, iron, 0.065, 0.065, 0.18, 8, 0, 0, 0, { rx: Math.PI / 2 });
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * TAU;
        addCyl(wheel, wood, 0.022, 0.028, 0.42, 5, Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0, {
          rz: a + Math.PI / 2,
        });
      }
      addTorus(wheel, M.gold, 0.1, 0.016, 0, 0, 0, { radial: 4, tubular: 10 });
    }

    // Axle, one intact shaft and one snapped shaft.
    addCyl(g, iron, 0.045, 0.045, 2.1, 6, 0, 0.48, 0.18, { rz: Math.PI / 2 });
    addCyl(g, dark, 0.05, 0.07, 1.9, 6, 0.52, 0.36, 0.5, { rx: 1.05, rz: -0.08 });
    addCyl(g, dark, 0.05, 0.065, 0.82, 5, -0.55, 0.3, 0.42, { rx: 0.9, rz: 0.25 });
    addTorus(g, M.gold, 0.07, 0.014, 0.52, 0.64, 0.58, { rx: 0.3, radial: 4, tubular: 9 });

    // A spilled sack and a paper ward caught on the axle.
    const sackGeo = new THREE.CapsuleGeometry(0.16, 0.26, 3, 7);
    const sack = addMesh(g, sackGeo, sandbagMat, 1.05, 0.17, 0.55, 0.1, 0.7, Math.PI / 2 + 0.2);
    sack.scale.set(1.1, 1.15, 0.9);
    addMesh(g, new THREE.PlaneGeometry(0.2, 0.3), M.paper, -0.25, 0.84, 0.15, -1.1, 0.2, 0.15);

    return g;
  }

  function buildAmmoCrate() {
    const g = new THREE.Group();
    addBox(g, M.wood, 0.9, 0.48, 0.6, 0, 0.27, 0, { tile: 0.8 });
    addBox(g, M.woodDark, 0.96, 0.09, 0.66, 0, 0.545, 0, { tile: 1.0 });

    // Corner bindings.
    for (const sx of [-0.41, 0.41]) {
      addBox(g, M.woodDark, 0.06, 0.5, 0.62, sx, 0.28, 0, { tile: 0 });
    }
    for (const sz of [-0.28, 0.28]) {
      addBox(g, M.woodDark, 0.82, 0.06, 0.07, 0, 0.5, sz, { tile: 0 });
    }

    // Brass straps and studs.
    for (const sx of [-0.26, 0.26]) {
      addBox(g, M.gold, 0.055, 0.54, 0.63, sx, 0.29, 0, { tile: 0 });
      for (const sy of [0.11, 0.48]) {
        for (const sz of [-0.31, 0.31]) {
          addSphere(g, M.gold, 0.022, sx, sy, sz, { ws: 6, hs: 4 });
        }
      }
    }

    // Iron feet and rope handles.
    for (const sx of [-0.38, 0.38]) {
      for (const sz of [-0.24, 0.24]) {
        addBox(g, M.blackWood, 0.1, 0.08, 0.1, sx, 0.04, sz, { tile: 0 });
      }
    }
    for (const sx of [-0.48, 0.48]) {
      addTorus(g, M.cloth, 0.105, 0.02, sx, 0.35, 0, { ry: Math.PI / 2, radial: 4, tubular: 8 });
    }

    // Paper label on the +Z face.
    addMesh(g, new THREE.PlaneGeometry(0.5, 0.3), ammoLabelMat, 0, 0.32, 0.303);
    return g;
  }

  function buildBrazier() {
    const g = new THREE.Group();
    // Base, three feet and the flared bowl.
    addCyl(g, M.stoneDark, 0.48, 0.55, 0.1, 12, 0, 0.05, 0);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * TAU + 0.5;
      addCyl(
        g, M.stoneDark, 0.07, 0.095, 0.36, 6,
        Math.cos(a) * 0.3, 0.24, Math.sin(a) * 0.3,
        { rx: Math.sin(a) * 0.28, rz: -Math.cos(a) * 0.28 },
      );
    }
    addCyl(g, M.stoneDark, 0.18, 0.3, 0.4, 10, 0, 0.37, 0);
    addCyl(g, M.stoneDark, 0.47, 0.29, 0.34, 12, 0, 0.73, 0);
    addTorus(g, M.darkMetal, 0.47, 0.035, 0, 0.9, 0, { rx: Math.PI / 2, radial: 6, tubular: 16 });

    // Coal bed, broken into a few mounds so it never reads as an orange disc.
    const coal1 = addMesh(g, new THREE.SphereGeometry(0.37, 10, 6), coalMat, 0.05, 0.9, 0);
    coal1.scale.set(1, 0.24, 1);
    const coal2 = addMesh(g, new THREE.SphereGeometry(0.24, 9, 5), coalMat, -0.14, 0.93, 0.1);
    coal2.scale.set(1, 0.22, 0.9);
    const coal3 = addMesh(g, new THREE.SphereGeometry(0.2, 8, 5), coalMat, 0.16, 0.92, -0.12);
    coal3.scale.set(0.9, 0.2, 1);
    // Charred chunks and logs cover most of the ember glow.
    for (let k = 0; k < 11; k++) {
      const a = k * 0.72 + 0.3;
      const chunk = addMesh(
        g, new THREE.SphereGeometry(0.065 + (k % 4) * 0.012, 6, 4), M.blackWood,
        Math.cos(a) * (0.05 + (k % 5) * 0.065), 1.01 + (k % 3) * 0.018,
        Math.sin(a) * (0.05 + (k % 4) * 0.06), a, a * 0.7, 0,
      );
      chunk.scale.set(1.25, 0.6, 1);
    }
    for (let k = 0; k < 4; k++) {
      addCyl(g, M.blackWood, 0.032, 0.046, 0.55, 5, 0, 1.045 + k * 0.004, 0, {
        rz: 0.1 + k * 0.47,
        ry: k * 0.9,
      });
    }

    // A few cold stones set into the ash ring.
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU + 0.3;
      addBox(g, M.stoneDark, 0.1, 0.06, 0.08, Math.cos(a) * 0.42, 0.04, Math.sin(a) * 0.42, {
        ry: a,
        tile: 0,
      });
    }
    return g;
  }

  function buildBannerPole() {
    const g = new THREE.Group();
    addBox(g, M.stoneDark, 0.46, 0.18, 0.46, 0, 0.09, 0, { tile: 0.8 });
    addCyl(g, M.bambooPole, 0.06, 0.08, 3.2, 7, 0, 1.6, 0);
    addTorus(g, M.gold, 0.085, 0.018, 0, 2.62, 0, { rx: Math.PI / 2, radial: 4, tubular: 10 });
    addCyl(g, M.bambooPole, 0.035, 0.045, 0.9, 6, 0, 2.84, 0, { rz: Math.PI / 2 });
    for (const sx of [-0.45, 0.45]) {
      addSphere(g, M.gold, 0.052, sx, 2.84, 0, { ws: 7, hs: 5 });
    }
    addMesh(g, new THREE.ConeGeometry(0.09, 0.18, 6), M.gold, 0, 3.29, 0);
    // Three short silk ties for the paper slips.
    for (const sx of [-0.31, 0, 0.31]) {
      addCyl(g, M.silk, 0.012, 0.012, 0.15, 4, sx, 2.77, 0);
      addCyl(g, M.silk, 0.01, 0.01, 0.12, 4, sx, 2.76, 0.055, { rx: Math.PI / 2 });
    }
    return g;
  }

  function buildHangingLanterns() {
    const g = new THREE.Group();
    const p1 = new THREE.Vector3(LANTERN_POLES[0].x, 2.58, LANTERN_POLES[0].z);
    const p2 = new THREE.Vector3(LANTERN_POLES[1].x, 2.58, LANTERN_POLES[1].z);
    const mid = p1.clone().add(p2).multiplyScalar(0.5);
    mid.y -= 0.3;

    for (const pole of LANTERN_POLES) {
      addBox(g, M.stoneDark, 0.36, 0.14, 0.36, pole.x, 0.07, pole.z, { tile: 0.8 });
      addCyl(g, M.bambooPole, 0.05, 0.07, 2.75, 6, pole.x, 1.375, pole.z);
      addMesh(g, new THREE.ConeGeometry(0.085, 0.16, 5), M.gold, pole.x, 2.82, pole.z);
      addCyl(g, M.silk, 0.014, 0.014, 0.2, 4, pole.x, 2.68, pole.z);
    }

    const curve = new THREE.CatmullRomCurve3([p1, mid, p2]);
    addMesh(g, new THREE.TubeGeometry(curve, 14, 0.014, 4, false), M.cloth, 0, 0, 0);

    const glowSpots = [];
    for (const t of [0.16, 0.5, 0.84]) {
      const p = curve.getPoint(t);
      addCyl(g, M.silk, 0.012, 0.012, 0.16, 4, p.x, p.y - 0.08, p.z);
      const bodyY = p.y - 0.31;
      addCyl(g, lanternPaperMat, 0.15, 0.15, 0.3, 10, p.x, bodyY, p.z);
      addCyl(g, M.woodDark, 0.17, 0.17, 0.04, 10, p.x, bodyY + 0.17, p.z);
      addCyl(g, M.woodDark, 0.17, 0.17, 0.04, 10, p.x, bodyY - 0.17, p.z);
      addCyl(g, M.silk, 0.018, 0.012, 0.15, 4, p.x, bodyY - 0.27, p.z);
      addSphere(g, M.gold, 0.028, p.x, bodyY - 0.35, p.z, { ws: 6, hs: 4 });
      // Thin ink strokes on the paper: a suggestion of calligraphy.
      for (let k = 0; k < 3; k++) {
        addBox(g, M.blackWood, 0.008, 0.045, 0.006, p.x + 0.055, bodyY + 0.06 - k * 0.065, p.z + 0.152, {
          tile: 0,
        });
      }
      glowSpots.push({ x: p.x, y: bodyY, z: p.z, phase: t * 7.2 });
    }

    return { group: g, glowSpots };
  }

  function buildDebris(seed) {
    const g = new THREE.Group();
    const r = mulberry32(seed);
    const arrowSpots = [
      [4.9, 0.0, 0.6, 0.02],
      [5.4, -0.5, 1.4, -0.03],
      [3.1, -2.1, 0.2, 0.02],
      [2.5, -1.7, -0.8, 0.03],
      [-3.2, -3.7, 1.1, 0.02],
      [-4.7, 7.2, 0.4, 0.01],
      [-5.6, 1.6, 2.2, 0.02],
      [-2.1, 7.3, -0.5, 0.03],
    ];
    for (const [x, z, ry, tilt] of arrowSpots) {
      const a = new THREE.Group();
      a.position.set(x, 0.035, z);
      a.rotation.set(tilt, ry, 0.03);
      g.add(a);
      addCyl(a, M.bambooPole, 0.012, 0.016, 0.72, 4, 0, 0, 0, { rz: Math.PI / 2 });
      addMesh(a, new THREE.ConeGeometry(0.024, 0.09, 4), M.darkMetal, 0.38, 0, 0, 0, 0, -Math.PI / 2);
      addMesh(a, new THREE.PlaneGeometry(0.1, 0.06), M.silk, -0.3, 0.02, 0, -Math.PI / 2, 0, 0.2);
    }

    // Bamboo splinters.
    for (let i = 0; i < 9; i++) {
      const geo = new THREE.ConeGeometry(0.025 + r() * 0.025, 0.3 + r() * 0.45, 4);
      addMesh(
        g, geo, M.bambooPole,
        (r() - 0.5) * 10.4, 0.03 + r() * 0.03, 1.5 + r() * 8.5,
        Math.PI / 2, r() * TAU, 0,
      );
    }

    // Fallen paper wards.
    for (const [x, z, ry] of [[-2.9, -2.8, 0.4], [4.3, 2.6, -1.1], [-4.4, 6.3, 2.2]]) {
      addMesh(g, new THREE.PlaneGeometry(0.2, 0.38), M.paper, x, 0.022, z, -Math.PI / 2, ry, 0);
    }

    // A snapped red cord near the east barricade.
    addCyl(g, M.silk, 0.012, 0.012, 0.65, 4, 4.1, 0.03, 0.1, { rz: Math.PI / 2, ry: 0.5 });

    return g;
  }

  function buildWardStones() {
    const g = new THREE.Group();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      const x = ARENA_CENTER.x + Math.cos(a) * 4.38;
      const z = ARENA_CENTER.z + Math.sin(a) * 4.38;
      addBox(g, i % 2 ? M.stoneDark : M.stone, 0.34, 0.055, 0.19, x, 0.028, z, {
        ry: a + Math.PI / 2,
        rz: (rand() - 0.5) * 0.02,
        tile: 0,
      });
    }
    return g;
  }

  // --- place every static piece --------------------------------------
  stageStatic(buildBarricade(0xb411), -4.4, -4.8, 0.46);
  stageStatic(buildBarricade(0xb422), 4.9, 1.0, -1.02);
  stageStatic(buildStoneWall(0x5701), -6.6, 2.8, 1.39);
  stageStatic(buildSandbags(0x5a4d), -3.1, 8.6, 2.55);
  stageStatic(buildCart(0xca27), 3.6, -3.3, -0.46);
  stageStatic(buildAmmoCrate(), -2.3, 12.4, 0.72);
  for (const spec of BANNER_SPECS) {
    const ry = Math.atan2(ARENA_CENTER.x - spec.x, ARENA_CENTER.z - spec.z);
    stageStatic(buildBannerPole(), spec.x, spec.z, ry);
  }
  BRAZIERS.forEach((b) => stageStatic(buildBrazier(), b.x, b.z, 0));
  const lanternStatic = buildHangingLanterns();
  stageStatic(lanternStatic.group, 0, 0, 0);
  stageStatic(buildDebris(0xdeb1), 0, 0, 0);
  stageStatic(buildWardStones(), 0, 0, 0);

  // Bake static meshes into one mesh per material.
  function bakeStatic() {
    const buckets = new Map();
    for (const root of staticRoots) {
      root.updateMatrixWorld(true);
      root.traverse((obj) => {
        if (!obj.isMesh) return;
        const material = Array.isArray(obj.material) ? obj.material[0] : obj.material;
        if (!material) return;
        const geo = obj.geometry.clone();
        geo.applyMatrix4(obj.matrixWorld);
        const signature = `${material.uuid}|${Object.keys(geo.attributes).sort().join(",")}|${geo.index ? 1 : 0}`;
        let bucket = buckets.get(signature);
        if (!bucket) {
          bucket = { material, geos: [] };
          buckets.set(signature, bucket);
        }
        bucket.geos.push(geo);
      });
    }

    for (const { material, geos } of buckets.values()) {
      if (!geos.length) continue;
      let merged = null;
      if (geos.length === 1) {
        merged = geos[0];
      } else {
        merged = mergeGeometries(geos, false);
        if (merged) geos.forEach((g) => g.dispose());
      }
      if (!merged) {
        for (const geo of geos) {
          const mesh = new THREE.Mesh(geo, material);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          group.add(mesh);
          ownedGeometries.add(geo);
        }
        continue;
      }
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      ownedGeometries.add(merged);
    }
    staticRoots.length = 0;
  }

  bakeStatic();

  /* ---------------- dynamic pieces ---------------- */
  const dynamic = new THREE.Group();
  dynamic.name = "arena-dynamics";
  group.add(dynamic);

  const bannerRigs = [];
  for (const spec of BANNER_SPECS) {
    const paperGeo = makeBannerPaperGeometry();
    const paper = new THREE.Mesh(paperGeo, bannerMat);
    paper.castShadow = false;
    paper.receiveShadow = true;
    paper.frustumCulled = true;
    const yaw = Math.atan2(ARENA_CENTER.x - spec.x, ARENA_CENTER.z - spec.z);
    const pivot = new THREE.Group();
    // Hang the paper just in front of the bamboo so the pole never hides
    // the middle slip.
    pivot.position.set(
      spec.x + Math.sin(yaw) * 0.1,
      2.75,
      spec.z + Math.cos(yaw) * 0.1,
    );
    pivot.rotation.y = yaw;
    pivot.add(paper);
    dynamic.add(pivot);
    ownedGeometries.add(paperGeo);
    bannerRigs.push({ paper, phase: spec.phase });
  }

  // Warm pools of ground bounce: cheap stand-ins for the missing point lights.
  const glowGeos = [];
  for (const b of BRAZIERS) {
    const geo = new THREE.PlaneGeometry(3.8, 3.8);
    geo.rotateX(-Math.PI / 2);
    geo.translate(b.x, 0.014, b.z);
    glowGeos.push(geo);
  }
  const glowGeo = mergeGeometries(glowGeos, false);
  glowGeos.forEach((g) => g.dispose());
  if (glowGeo) {
    const pools = new THREE.Mesh(glowGeo, groundGlowMat);
    pools.renderOrder = 1;
    dynamic.add(pools);
    ownedGeometries.add(glowGeo);
  }

  const wardGeo = new THREE.PlaneGeometry(9.4, 9.4);
  const ward = new THREE.Mesh(wardGeo, wardMat);
  ward.rotation.x = -Math.PI / 2;
  ward.rotation.z = 0;
  ward.position.set(ARENA_CENTER.x, 0.085, ARENA_CENTER.z);
  ward.renderOrder = 1;
  dynamic.add(ward);
  ownedGeometries.add(wardGeo);

  const flameRigs = [];
  for (const b of BRAZIERS) {
    const outer = new THREE.Sprite(flameOuterMat);
    outer.center.set(0.5, 0.12);
    outer.position.set(b.x, 0.95, b.z);
    outer.scale.set(0.82, 1.48, 1);
    dynamic.add(outer);

    const inner = new THREE.Sprite(flameInnerMat);
    inner.center.set(0.5, 0.12);
    inner.position.set(b.x, 0.96, b.z);
    inner.scale.set(0.4, 0.84, 1);
    dynamic.add(inner);

    const halo = new THREE.Sprite(haloMat);
    halo.position.set(b.x, 1.28, b.z);
    halo.scale.set(2.05, 2.05, 1);
    dynamic.add(halo);

    flameRigs.push({
      x: b.x,
      z: b.z,
      phase: b.phase,
      outer,
      inner,
      halo,
      outerX: 0.82,
      outerY: 1.48,
      innerX: 0.4,
      innerY: 0.84,
      haloSize: 2.05,
    });
  }

  for (const spot of lanternStatic.glowSpots) {
    const glow = new THREE.Sprite(lanternGlowMat);
    glow.position.set(spot.x, spot.y, spot.z);
    glow.scale.set(0.72, 0.72, 1);
    glow.userData.phase = spot.phase;
    dynamic.add(glow);
  }

  // Ember particle pool, shared by all braziers.
  const EMBERS_PER_BRAZIER = 16;
  const EMBER_COUNT = BRAZIERS.length * EMBERS_PER_BRAZIER;
  const emberPos = new Float32Array(EMBER_COUNT * 3);
  const emberCol = new Float32Array(EMBER_COUNT * 3);
  const emberBaseX = new Float32Array(EMBER_COUNT);
  const emberBaseZ = new Float32Array(EMBER_COUNT);
  const emberY = new Float32Array(EMBER_COUNT);
  const emberLife = new Float32Array(EMBER_COUNT);
  const emberMaxLife = new Float32Array(EMBER_COUNT);
  const emberSpeed = new Float32Array(EMBER_COUNT);
  const emberPhase = new Float32Array(EMBER_COUNT);
  const emberSpread = new Float32Array(EMBER_COUNT);
  const emberBrazier = new Uint8Array(EMBER_COUNT);

  function resetEmber(i, advance) {
    const b = BRAZIERS[emberBrazier[i]];
    emberBaseX[i] = b.x + (Math.random() - 0.5) * 0.36;
    emberBaseZ[i] = b.z + (Math.random() - 0.5) * 0.36;
    emberSpeed[i] = 0.26 + Math.random() * 0.4;
    emberMaxLife[i] = 1.1 + Math.random() * 1.45;
    emberLife[i] = advance ? Math.random() * emberMaxLife[i] : 0;
    emberPhase[i] = Math.random() * TAU;
    emberSpread[i] = 0.04 + Math.random() * 0.1;
    emberY[i] = 1.0;
    const i3 = i * 3;
    emberPos[i3] = emberBaseX[i];
    emberPos[i3 + 1] = emberY[i];
    emberPos[i3 + 2] = emberBaseZ[i];
  }

  for (let i = 0; i < EMBER_COUNT; i++) {
    emberBrazier[i] = i % BRAZIERS.length;
    resetEmber(i, true);
  }

  const emberGeo = new THREE.BufferGeometry();
  emberGeo.setAttribute("position", new THREE.BufferAttribute(emberPos, 3).setUsage(THREE.DynamicDrawUsage));
  emberGeo.setAttribute("color", new THREE.BufferAttribute(emberCol, 3).setUsage(THREE.DynamicDrawUsage));
  const embers = new THREE.Points(emberGeo, emberMat);
  embers.frustumCulled = false;
  dynamic.add(embers);
  ownedGeometries.add(emberGeo);

  /* ---------------- collision / cover data ---------------- */
  const solidColliders = COVER_LAYOUT.map((c) => ({
    x: c.x,
    y: c.h / 2,
    z: c.z,
    w: c.w,
    h: c.h,
    d: c.d,
    ry: c.ry,
    solid: true,
  }));
  const blockers = solidColliders.map(({ solid, ...shape }) => shape);

  const propObstacles = [
    ...BANNER_SPECS.map((p) => ({ x: p.x, z: p.z, r: 0.32 })),
    ...LANTERN_POLES.map((p) => ({ x: p.x, z: p.z, r: 0.22 })),
    ...BRAZIERS.map((b) => ({ x: b.x, z: b.z, r: 0.55 })),
  ];

  const coverPoints = COVER_POINTS.filter((p) => {
    for (const c of solidColliders) {
      if (distanceToBoxXZ(p.x, p.z, c) < 0.4) return false;
    }
    for (const c of colliders) {
      if (!c || c.disabled || !c.solid) continue;
      if (distanceToBoxXZ(p.x, p.z, c) < 0.5) return false;
    }
    for (const o of obstacles) {
      if (!o) continue;
      if (Math.hypot(p.x - o.x, p.z - o.z) < o.r + 0.45) return false;
    }
    for (const o of propObstacles) {
      if (Math.hypot(p.x - o.x, p.z - o.z) < o.r + 0.45) return false;
    }
    return true;
  });

  /* ---------------- spawn points ---------------- */
  const playerStart = player?.start || player?.position || null;
  const spawnLimit = Math.min(50, Math.max(10, Math.abs(bounds) - 2));
  const spawnPoints = [];

  function nearExistingSpawn(x, z) {
    for (const p of spawnPoints) {
      if (Math.hypot(p.x - x, p.z - z) < 3.2) return true;
    }
    return false;
  }

  function isSpawnValid(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    if (Math.abs(x) > spawnLimit || Math.abs(z) > spawnLimit) return false;
    if (Math.hypot(x - POND.x, z - POND.z) < POND.r + 2.2) return false;

    for (const b of BUILDING_FOOTPRINTS) {
      if (pointInBoxXZ(x, z, b, 1.6)) return false;
    }
    for (const c of colliders) {
      if (!c || c.disabled || !c.solid) continue;
      if (distanceToBoxXZ(x, z, c) < 1.0) return false;
    }
    for (const o of obstacles) {
      if (!o) continue;
      if (Math.hypot(x - o.x, z - o.z) < o.r + 1.2) return false;
    }
    for (const c of solidColliders) {
      if (distanceToBoxXZ(x, z, c) < 3.0) return false;
    }
    for (const o of propObstacles) {
      if (Math.hypot(x - o.x, z - o.z) < o.r + 3.0) return false;
    }
    if (playerStart) {
      const px = playerStart.x ?? PLAYER_START.x;
      const pz = playerStart.z ?? PLAYER_START.z;
      if (Math.hypot(x - px, z - pz) < 12) return false;
    }
    return true;
  }

  function pushSpawn(x, z) {
    if (nearExistingSpawn(x, z)) return false;
    spawnPoints.push({ x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 });
    return true;
  }

  for (let ci = 0; ci < SPAWN_CANDIDATES.length && spawnPoints.length < 12; ci++) {
    const candidate = SPAWN_CANDIDATES[ci];
    if (isSpawnValid(candidate.x, candidate.z)) {
      pushSpawn(candidate.x, candidate.z);
      continue;
    }
    // Nudge a blocked candidate to the nearest clear ground.
    let placed = false;
    for (const radius of [2.5, 5, 7.5, 10, 13]) {
      for (let k = 0; k < 16 && !placed; k++) {
        const a = (k / 16) * TAU + ci * 0.61;
        const x = candidate.x + Math.cos(a) * radius;
        const z = candidate.z + Math.sin(a) * radius;
        if (isSpawnValid(x, z) && pushSpawn(x, z)) placed = true;
      }
      if (placed) break;
    }
  }

  // Dense bamboo can invalidate several fixed candidates; fill any gap
  // with a ring search so the arena always provides at least eight.
  if (spawnPoints.length < 12) {
    for (const radius of [21, 25, 29, 33, 37, 41, 45]) {
      for (let k = 0; k < 24 && spawnPoints.length < 12; k++) {
        const a = (k / 24) * TAU + radius * 0.11;
        const x = Math.cos(a) * radius;
        const z = Math.sin(a) * radius;
        if (isSpawnValid(x, z)) pushSpawn(x, z);
      }
      if (spawnPoints.length >= 12) break;
    }
  }

  // Last-resort cardinal points, still validated.
  if (spawnPoints.length < 8) {
    for (const [x, z] of [[0, 44], [44, 0], [0, -44], [-44, 0], [31, 31], [-31, 31], [31, -31], [-31, -31]]) {
      if (spawnPoints.length >= 8) break;
      if (isSpawnValid(x, z)) pushSpawn(x, z);
    }
  }

  /* ---------------- state / API ---------------- */
  let active = false;
  let moodTarget = 0;
  let moodBlend = 0;
  let disposed = false;

  /**
   * Show or hide the courtyard. While active, the solid cover boxes are
   * pushed into the shared collider list and the tall props into obstacles;
   * deactivation removes exactly those entries again.
   * @param {boolean} on
   */
  function setActive(on) {
    if (disposed) return;
    const next = !!on;
    if (next === active) return;
    active = next;
    group.visible = next;

    if (next) {
      for (const c of solidColliders) {
        if (!colliders.includes(c)) colliders.push(c);
      }
      for (const o of propObstacles) {
        if (!obstacles.includes(o)) obstacles.push(o);
      }
    } else {
      for (const c of solidColliders) {
        const i = colliders.indexOf(c);
        if (i >= 0) colliders.splice(i, 1);
      }
      for (const o of propObstacles) {
        const i = obstacles.indexOf(o);
        if (i >= 0) obstacles.splice(i, 1);
      }
    }
  }

  /**
   * Blend the arena lighting/life between the two night presets.
   * @param {"dusk"|"night"} mood
   */
  function setMood(mood) {
    moodTarget = mood === "night" ? 1 : 0;
    if (!active) moodBlend = moodTarget;
  }

  /**
   * Animate flames, embers, banners and the ward ring. Cheap enough to call
   * every frame; does nothing while the set is hidden.
   * @param {number} dt
   * @param {number} time
   */
  function update(dt = 0, time = 0) {
    if (!active || disposed) return;
    const step = Math.min(Math.max(dt || 0, 0), 0.1);
    moodBlend = THREE.MathUtils.damp(moodBlend, moodTarget, 2.4, step);

    const dusk = MOODS.dusk;
    const night = MOODS.night;
    const fireScale = THREE.MathUtils.lerp(dusk.flame, night.flame, moodBlend);
    const emberScale = THREE.MathUtils.lerp(dusk.ember, night.ember, moodBlend);
    const coalScale = THREE.MathUtils.lerp(dusk.coal, night.coal, moodBlend);
    const wardScale = THREE.MathUtils.lerp(dusk.ward, night.ward, moodBlend);
    const haloScale = THREE.MathUtils.lerp(dusk.halo, night.halo, moodBlend);
    const lanternScale = THREE.MathUtils.lerp(dusk.lantern, night.lantern, moodBlend);

    // Brazier flames: cheap sprite flicker with no new allocations.
    for (let i = 0; i < flameRigs.length; i++) {
      const rig = flameRigs[i];
      const p = rig.phase;
      const flick = 0.86 + 0.09 * Math.sin(time * 8.1 + p) + 0.045 * Math.sin(time * 17.3 + p * 2.1);
      const sway = Math.sin(time * 5.2 + p) * 0.018;
      rig.outer.position.x = rig.x + sway;
      rig.outer.position.y = 0.95 + Math.sin(time * 4.6 + p) * 0.012;
      rig.outer.scale.set(
        rig.outerX * fireScale * (0.94 + 0.06 * Math.sin(time * 6.7 + p)),
        rig.outerY * fireScale * flick,
        1,
      );
      rig.inner.position.x = rig.x - sway * 0.6;
      rig.inner.position.y = 0.96 + Math.sin(time * 5.1 + p * 1.3) * 0.008;
      rig.inner.scale.set(
        rig.innerX * fireScale * (0.9 + 0.1 * Math.sin(time * 9.3 + p)),
        rig.innerY * fireScale * (0.92 + 0.08 * Math.sin(time * 13.1 + p * 2.5)),
        1,
      );
      const halo = 0.94 + 0.06 * Math.sin(time * 3.1 + p);
      rig.halo.scale.set(rig.haloSize * haloScale * halo, rig.haloSize * haloScale * halo, 1);
      rig.halo.position.y = 1.25 + Math.sin(time * 2.7 + p) * 0.02;
    }

    // Coal glow and material intensities.
    coalMat.emissiveIntensity = coalScale * (0.9 + 0.07 * Math.sin(time * 7.1) + 0.035 * Math.sin(time * 13.3));
    flameOuterMat.opacity = 0.64 + 0.1 * moodBlend + 0.018 * Math.sin(time * 8.7);
    flameInnerMat.opacity = 0.82 + 0.08 * moodBlend + 0.015 * Math.sin(time * 11.9);
    haloMat.opacity = (0.12 + 0.09 * moodBlend) * (0.92 + 0.08 * Math.sin(time * 4.1));
    groundGlowMat.opacity = (0.06 + 0.1 * moodBlend) * (0.92 + 0.08 * Math.sin(time * 5.3));
    lanternPaperMat.emissiveIntensity = lanternScale * (1.02 + 0.06 * Math.sin(time * 3.4));
    lanternGlowMat.opacity = (0.13 + 0.11 * moodBlend) * (0.9 + 0.1 * Math.sin(time * 2.6));
    bannerMat.emissiveIntensity = 0.12 + 0.24 * moodBlend;

    // Hanging paper slips breathe in the night air.
    for (let i = 0; i < bannerRigs.length; i++) {
      const rig = bannerRigs[i];
      const p = rig.phase;
      rig.paper.rotation.z = 0.034 * Math.sin(time * 1.45 + p) + 0.012 * Math.sin(time * 3.7 + p * 1.7);
      rig.paper.rotation.x = 0.022 * Math.sin(time * 1.1 + p * 0.8);
      rig.paper.rotation.y = 0.018 * Math.sin(time * 0.9 + p * 1.3);
    }

    // Ward ring pulse.
    wardMat.opacity = wardScale * (0.32 + 0.035 * Math.sin(time * 0.95) + 0.012 * Math.sin(time * 2.2));
    ward.rotation.z = time * 0.008;
    ward.position.y = 0.085 + Math.sin(time * 0.8) * 0.0022;

    // Lantern halos.
    for (let i = dynamic.children.length - 1; i >= 0; i--) {
      const c = dynamic.children[i];
      const phase = c.userData?.phase;
      if (c.isSprite && phase !== undefined) {
        const pulse = 0.92 + 0.08 * Math.sin(time * 2.4 + phase);
        c.scale.set(0.72 * pulse, 0.72 * pulse, 1);
      }
    }

    // Ember pool.
    for (let i = 0; i < EMBER_COUNT; i++) {
      emberLife[i] += step;
      if (emberLife[i] >= emberMaxLife[i]) resetEmber(i, false);
      const life = emberLife[i];
      const maxLife = emberMaxLife[i];
      const t = life / maxLife;
      const i3 = i * 3;
      const p = emberPhase[i];
      emberPos[i3] = emberBaseX[i] + Math.sin(p + life * 2.4) * emberSpread[i] * life;
      emberPos[i3 + 1] = 1.0 + life * emberSpeed[i] + Math.sin(p + life * 5.1) * 0.018;
      emberPos[i3 + 2] = emberBaseZ[i] + Math.cos(p * 1.3 + life * 2.0) * emberSpread[i] * 0.75 * life;

      const fade = Math.max(0, 1 - t) * (0.72 + 0.28 * Math.sin(time * 10 + p));
      const warm = 0.8 + 0.2 * Math.sin(time * 7 + p);
      emberCol[i3] = fade * emberScale;
      emberCol[i3 + 1] = fade * emberScale * (0.44 + 0.2 * warm);
      emberCol[i3 + 2] = fade * emberScale * 0.12;
    }
    emberGeo.attributes.position.needsUpdate = true;
    emberGeo.attributes.color.needsUpdate = true;
    emberMat.size = 0.055 + 0.02 * moodBlend;
  }

  /** Remove colliders, free every owned resource, and detach the group. */
  function dispose() {
    if (disposed) return;
    setActive(false);
    disposed = true;
    group.removeFromParent();
    for (const geo of ownedGeometries) geo.dispose();
    for (const mat of ownedMaterials) mat.dispose();
    for (const tex of ownedTextures) tex.dispose();
    ownedGeometries.clear();
    ownedMaterials.clear();
    ownedTextures.clear();
    staticRoots.length = 0;
    bannerRigs.length = 0;
    flameRigs.length = 0;
    spawnPoints.length = 0;
    coverPoints.length = 0;
    blockers.length = 0;
    solidColliders.length = 0;
    propObstacles.length = 0;
    dynamic.clear();
    group.clear();
  }

  setMood("dusk");

  return {
    group,
    blockers,
    spawnPoints,
    coverPoints,
    update,
    setActive,
    setMood,
    dispose,
  };
}
