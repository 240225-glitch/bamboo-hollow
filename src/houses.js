import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { t } from "./i18n.js";

/* ------------------------------------------------------------------ */
/*  helpers                                                           */
/* ------------------------------------------------------------------ */

function scaleBoxUV(geo, w, h, d, tile = 1) {
  const uv = geo.attributes.uv;
  if (!uv) return;
  const dims = [
    [d, h], [d, h], // +x -x
    [w, d], [w, d], // +y -y
    [w, h], [w, h], // +z -z
  ];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      uv.setXY(idx, uv.getX(idx) * dims[f][0] / tile, uv.getY(idx) * dims[f][1] / tile);
    }
  }
  uv.needsUpdate = true;
}

class Builder {
  constructor(mats) {
    this.mats = mats;
    this.buckets = new Map();
    this.colliders = [];
  }

  geo(mat, geometry) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    if (!this.buckets.has(mat)) this.buckets.set(mat, []);
    this.buckets.get(mat).push(g);
  }

  box(mat, w, h, d, x, y, z, opts = {}) {
    const {
      rx = 0, ry = 0, rz = 0, tile = 1, collider = null,
    } = opts;
    const geo = new THREE.BoxGeometry(w, h, d);
    if (tile > 0) scaleBoxUV(geo, w, h, d, tile);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
    geo.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1),
    ));
    this.geo(mat, geo);
    if (collider) {
      this.colliders.push({
        x, y, z, w, h, d, ry,
        solid: collider.solid !== false,
        walkable: !!collider.walkable,
      });
    }
    return this;
  }

  gable(mat, width, rise, thickness, x, y, tile = 2) {
    const shape = new THREE.Shape();
    shape.moveTo(-width / 2, 0);
    shape.lineTo(width / 2, 0);
    shape.lineTo(0, rise);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
    geo.rotateY(Math.PI / 2);
    geo.translate(x, y, 0);
    this.geo(mat, geo);
  }

  build(group) {
    for (const [matName, geos] of this.buckets) {
      if (!geos.length) continue;
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, this.mats[matName]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    this.buckets.clear();
  }
}

function makeCalligraphy(text, sub) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#e8dcc0";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = "rgba(90,80,55,.12)";
  for (let i = 0; i < 120; i++) ctx.fillRect(Math.random() * 256, Math.random() * 512, 2, 2);
  ctx.fillStyle = "#2a241b";
  ctx.textAlign = "center";
  ctx.font = "150px 'Songti SC', 'STSong', serif";
  ctx.fillText(text, 128, 200);
  ctx.font = "60px 'Songti SC', 'STSong', serif";
  ctx.fillText(sub, 128, 330);
  // red seal
  ctx.fillStyle = "#a63a2a";
  ctx.fillRect(170, 380, 46, 46);
  ctx.fillStyle = "#f0e6d0";
  ctx.font = "28px serif";
  ctx.fillText("竹", 193, 414);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makePlankTexture() {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#4a3a28";
  ctx.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 80; i++) {
    ctx.strokeStyle = `rgba(${30 + Math.random() * 40 | 0},${20 + Math.random() * 30 | 0},${12 + Math.random() * 20 | 0},.5)`;
    ctx.lineWidth = 1 + Math.random() * 3;
    ctx.beginPath();
    const y = Math.random() * 128;
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(170, y + 6, 340, y - 6, 512, y);
    ctx.stroke();
  }
  ctx.fillStyle = "#d9c59b";
  ctx.font = "44px 'Songti SC', serif";
  ctx.fillText("竹 隐", 60, 82);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/* ------------------------------------------------------------------ */
/*  house                                                             */
/* ------------------------------------------------------------------ */

export function buildHouse(opts) {
  const {
    M, w = 7.4, d = 6.2, wallTop = 3.0, secondTop = 5.55,
    roofRise = 1.15, stairX = 1.7, stairWidth = 1.35,
    woodMat = "wood", roofMat = "roof", ctx,
  } = opts;

  const group = new THREE.Group();
  const B = new Builder(M);
  const T = 0.14;
  const y0 = 0.34;
  const doorW = 2.1;
  const doorH = 2.15;

  /* foundation + floors */
  B.box("stone", w + 0.8, 0.34, d + 0.8, 0, 0.17, 0, { tile: 1.2, collider: { walkable: true } });
  B.box("woodFloor", w - 0.2, 0.05, d - 0.2, 0, y0 - 0.02, 0, { tile: 1.2 });
  B.box("woodFloor", w + 0.2, 0.18, d + 0.2, 0, wallTop - 0.09, 0, {
    tile: 1.2, collider: { walkable: true },
  });

  /* ground floor walls */
  const frontZ = d / 2;
  const backZ = -d / 2;

  // front (door opening)
  const sideW = (w - doorW) / 2;
  B.box(woodMat, sideW, wallTop - y0, T, -(doorW / 2 + sideW / 2), (wallTop + y0) / 2, frontZ, {
    tile: 1.4, collider: {},
  });
  B.box(woodMat, sideW, wallTop - y0, T, doorW / 2 + sideW / 2, (wallTop + y0) / 2, frontZ, {
    tile: 1.4, collider: {},
  });
  B.box("woodDark", doorW, wallTop - y0 - doorH, T, 0, (y0 + doorH + wallTop) / 2, frontZ, { tile: 1.4 });

  // back + sides
  B.box("plaster", w, wallTop - y0, T, 0, (wallTop + y0) / 2, backZ, { tile: 2, collider: {} });
  B.box("plaster", T, wallTop - y0, d, -w / 2, (wallTop + y0) / 2, 0, { tile: 2, collider: {} });
  B.box("plaster", T, wallTop - y0, d, w / 2, (wallTop + y0) / 2, 0, { tile: 2, collider: {} });

  // corner posts + beams (dark wood, reads as timber frame)
  const post = 0.18;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      B.box("woodDark", post, wallTop - y0, post, sx * (w / 2 - post / 2), (wallTop + y0) / 2, sz * (d / 2 - post / 2), { tile: 0.9 });
      B.box("woodDark", post, secondTop - wallTop, post, sx * (w / 2 - post / 2), (secondTop + wallTop) / 2, sz * (d / 2 - post / 2), { tile: 0.9 });
    }
  }
  for (const y of [y0 + 0.02, wallTop - 0.12, secondTop - 0.12]) {
    B.box("woodDark", w + 0.18, 0.14, 0.16, 0, y, frontZ, { tile: 1.2 });
    B.box("woodDark", w + 0.18, 0.14, 0.16, 0, y, backZ, { tile: 1.2 });
  }

  /* second floor front wall (balcony door) */
  const d2W = 1.7;
  const d2H = 2.0;
  const side2 = (w - d2W) / 2;
  B.box(woodMat, side2, secondTop - wallTop, T, -(d2W / 2 + side2 / 2), (secondTop + wallTop) / 2, frontZ, {
    tile: 1.4, collider: {},
  });
  B.box(woodMat, side2, secondTop - wallTop, T, d2W / 2 + side2 / 2, (secondTop + wallTop) / 2, frontZ, {
    tile: 1.4, collider: {},
  });
  B.box("woodDark", d2W, secondTop - wallTop - d2H, T, 0, (wallTop + d2H + secondTop) / 2, frontZ, { tile: 1.4 });
  B.box("plaster", w, secondTop - wallTop, T, 0, (secondTop + wallTop) / 2, backZ, { tile: 2, collider: {} });
  B.box("plaster", T, secondTop - wallTop, d, -w / 2, (secondTop + wallTop) / 2, 0, { tile: 2, collider: {} });
  B.box("plaster", T, secondTop - wallTop, d, w / 2, (secondTop + wallTop) / 2, 0, { tile: 2, collider: {} });

  /* balcony */
  const balD = 1.3;
  const balZ = frontZ + 0.05 + balD / 2;
  B.box("woodFloor", w, 0.14, balD, 0, wallTop - 0.07, balZ, {
    tile: 1.1, collider: { walkable: true },
  });
  // balcony railing
  const railH = 1.0;
  B.box("woodDark", w, 0.09, 0.09, 0, wallTop + railH, frontZ + balD, { tile: 1.2 });
  for (let i = 0; i <= 8; i++) {
    const x = -w / 2 + (w / 8) * i;
    B.box("woodDark", 0.07, railH, 0.07, x, wallTop + railH / 2, frontZ + balD, { tile: 1 });
  }
  B.box("woodDark", 0.09, 0.09, balD, -w / 2 + 0.05, wallTop + railH, balZ, { tile: 1 });
  B.box("woodDark", 0.09, 0.09, balD, w / 2 - 0.05, wallTop + railH, balZ, { tile: 1 });

  /* external staircase */
  const steps = 15;
  const rise = wallTop / steps;
  const run = 0.32;
  const stairStartZ = frontZ + 0.05 + balD;
  for (let i = 0; i < steps; i++) {
    const top = rise * (i + 1);
    B.box(woodMat, stairWidth, 0.18, run, stairX, top - 0.09, stairStartZ + run * (i + 0.5), {
      tile: 1.0, collider: { walkable: true },
    });
  }
  // stringers
  const slope = Math.atan2(wallTop, steps * run);
  const len = Math.hypot(steps * run, wallTop);
  for (const s of [-1, 1]) {
    B.box(woodMat, 0.08, 0.24, len, stairX + s * (stairWidth / 2 + 0.05),
      wallTop / 2 - 0.02, stairStartZ + (steps * run) / 2, { rx: -slope, tile: 1.4 });
  }
  // stair railing posts
  for (let i = 0; i <= 5; i++) {
    const k = (i / 5) * (steps - 1);
    const y = rise * (k + 1);
    for (const s of [-1, 1]) {
      B.box("woodDark", 0.07, 0.95, 0.07, stairX + s * (stairWidth / 2 + 0.03),
        y + 0.45, stairStartZ + run * (k + 0.5), { tile: 1 });
    }
  }
  // sloped handrail
  for (const s of [-1, 1]) {
    B.box("woodDark", 0.07, 0.09, len, stairX + s * (stairWidth / 2 + 0.03),
      wallTop / 2 + 0.9, stairStartZ + (steps * run) / 2, { rx: -slope, tile: 1.4 });
  }

  /* roof */
  const eave = secondTop + 0.18;
  const halfD = d / 2 + 0.95;
  const angle = Math.atan2(roofRise, halfD);
  const slopeLen = Math.hypot(halfD, roofRise) + 0.15;
  for (const s of [-1, 1]) {
    B.box(roofMat, w + 1.9, 0.16, slopeLen, 0, eave + roofRise / 2, s * (halfD / 2), {
      rx: s * angle, tile: 1.1,
    });
  }
  B.box("woodDark", w + 2.0, 0.22, 0.4, 0, eave + roofRise + 0.02, 0, { tile: 1.2 });
  // gable ends
  B.gable("plaster", d, roofRise, T, -w / 2 + T / 2, eave, 2);
  B.gable("plaster", d, roofRise, T, w / 2 - T / 2, eave, 2);

  /* eaves / rafters */
  for (let i = 0; i < 10; i++) {
    const x = -w / 2 + (w / 9) * i;
    B.box("woodDark", 0.08, 0.08, d + 1.9, x, eave - 0.05, 0, { tile: 1 });
  }

  /* shoji window panels (2F and 1F sides) */
  const windowGroups = [];
  function shojiWindow(px, py, pz, ry, ww = 1.25, wh = 1.15) {
    const g = new THREE.Group();
    g.position.set(px, py, pz);
    g.rotation.y = ry;
    const frameMat = M.woodDark;
    const addBar = (bw, bh, bd, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), frameMat);
      m.position.set(x, y, z);
      m.castShadow = true;
      g.add(m);
    };
    addBar(ww + 0.12, 0.09, 0.07, 0, wh / 2 + 0.03, 0);
    addBar(ww + 0.12, 0.09, 0.07, 0, -wh / 2 - 0.03, 0);
    addBar(0.09, wh, 0.07, -ww / 2, 0, 0);
    addBar(0.09, wh, 0.07, ww / 2, 0, 0);
    for (let i = 1; i < 3; i++) {
      addBar(0.045, wh, 0.05, -ww / 2 + (ww / 3) * i, 0, 0);
    }
    for (let i = 1; i < 3; i++) {
      addBar(ww, 0.045, 0.05, 0, -wh / 2 + (wh / 3) * i, 0);
    }
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(ww, wh), M.paper);
    paper.position.z = -0.015;
    g.add(paper);
    group.add(g);
    windowGroups.push(g);
    return g;
  }

  shojiWindow(-w / 2 - 0.01, 1.75, -0.9, -Math.PI / 2, 1.3, 1.1);
  shojiWindow(w / 2 + 0.01, 1.75, 0.9, Math.PI / 2, 1.3, 1.1);
  shojiWindow(-w / 2 - 0.01, 4.35, 0.9, -Math.PI / 2, 1.3, 1.1);
  shojiWindow(w / 2 + 0.01, 4.35, -0.9, Math.PI / 2, 1.3, 1.1);

  /* door frames + sliding leaves */
  const doorSets = [];

  function addDoorFrame(x, yBase, z, width, height) {
    B.box("woodDark", 0.16, height + 0.14, 0.26, x - width / 2 - 0.06, yBase + height / 2, z, { tile: 0.9 });
    B.box("woodDark", 0.16, height + 0.14, 0.26, x + width / 2 + 0.06, yBase + height / 2, z, { tile: 0.9 });
    B.box("woodDark", width + 0.3, 0.16, 0.26, x, yBase + height + 0.06, z, { tile: 0.9 });
    B.box("stone", width + 0.36, 0.09, 0.5, x, yBase + 0.045, z + 0.2, { tile: 0.8 });
  }

  function makeWoodLeaf(width, height) {
    const g = new THREE.Group();
    const panel = new THREE.Mesh(new THREE.BoxGeometry(width - 0.04, height - 0.04, 0.07), M.wood);
    panel.castShadow = true;
    panel.receiveShadow = true;
    g.add(panel);
    for (let i = 1; i < 3; i++) {
      const seam = new THREE.Mesh(new THREE.BoxGeometry(0.012, height - 0.12, 0.076), M.woodDark);
      seam.position.x = -width / 2 + (width / 3) * i;
      g.add(seam);
    }
    for (const yy of [-height / 2 + 0.18, height / 2 - 0.18]) {
      const batten = new THREE.Mesh(new THREE.BoxGeometry(width - 0.02, 0.12, 0.09), M.woodDark);
      batten.position.set(0, yy, 0.01);
      batten.castShadow = true;
      g.add(batten);
    }
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const stud = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), M.darkMetal);
        stud.position.set(sx * (width / 2 - 0.13), sy * (height / 2 - 0.32), 0.055);
        g.add(stud);
      }
    }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.013, 6, 14), M.darkMetal);
    ring.position.set(width / 2 - 0.18, 0, 0.065);
    g.add(ring);
    return g;
  }

  function makeShojiLeaf(width, height) {
    const g = new THREE.Group();
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.1, height - 0.1), M.paper);
    paper.position.z = -0.015;
    g.add(paper);
    const add = (bw, bh, bd, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), M.woodDark);
      m.position.set(x, y, z);
      m.castShadow = true;
      g.add(m);
    };
    add(width, 0.07, 0.07, 0, height / 2 - 0.035, 0);
    add(width, 0.07, 0.07, 0, -height / 2 + 0.035, 0);
    add(0.07, height, 0.07, -width / 2 + 0.035, 0, 0);
    add(0.07, height, 0.07, width / 2 - 0.035, 0, 0);
    for (let i = 1; i < 3; i++) add(0.028, height - 0.1, 0.05, -width / 2 + (width / 3) * i, 0, 0.012);
    for (let i = 1; i < 4; i++) add(width - 0.1, 0.028, 0.05, 0, -height / 2 + (height / 4) * i, 0.012);
    return g;
  }

  function addDoorGroup(cx, yBase, cz, width, height, stateKey, kind) {
    const g = new THREE.Group();
    g.position.set(cx, yBase + height / 2, cz);
    const panels = [];
    for (const s of [-1, 1]) {
      const leafW = width / 2 - 0.02;
      const leaf = kind === "wood" ? makeWoodLeaf(leafW, height - 0.06) : makeShojiLeaf(leafW, height - 0.06);
      const closed = s * width / 4;
      const open = s * width * 0.78;
      leaf.position.set(closed, 0, 0);
      g.add(leaf);
      panels.push({ panel: leaf, closed, open });
    }
    group.add(g);
    const col = {
      x: cx, y: yBase + height / 2, z: cz,
      w: width, h: height, d: 0.18, ry: 0, solid: true, walkable: false, disabled: false,
    };
    B.colliders.push(col);
    doorSets.push({ panels, stateKey, col });
    return g;
  }

  addDoorFrame(0, y0, frontZ, doorW, doorH);
  addDoorFrame(0, wallTop, frontZ, d2W, d2H);
  addDoorGroup(0, y0, frontZ, doorW, doorH, "doorOpen", "wood");
  addDoorGroup(0, wallTop, frontZ, d2W, d2H, "door2Open", "shoji");

  /* covered veranda in front of the ground floor */
  B.box("woodFloor", w, 0.14, 0.95, 0, 0.27, frontZ + 0.55, {
    tile: 1.1, collider: { walkable: true },
  });
  for (const sx of [-1, 1]) {
    B.box("woodDark", 0.16, wallTop - 0.34, 0.16, sx * (w / 2 - 0.22), (wallTop + 0.34) / 2, frontZ + 0.92, {
      tile: 0.9, collider: {},
    });
  }

  /* house name plaque */
  {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 128;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#2d2419";
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = "#8a6a3a";
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, 496, 112);
    ctx.fillStyle = "#e8cf96";
    ctx.font = "64px 'Songti SC', 'STSong', serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(opts.name || "竹隐", 256, 70);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const plaque = new THREE.Mesh(
      new THREE.BoxGeometry(1.35, 0.34, 0.06),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, metalness: 0.05 }),
    );
    plaque.position.set(0, y0 + doorH + 0.2, frontZ + 0.09);
    plaque.castShadow = true;
    group.add(plaque);
  }

  /* door noren curtain */
  const norenMat = new THREE.MeshStandardMaterial({ color: 0x2f3c2a, roughness: 0.95, side: THREE.DoubleSide });
  for (let i = 0; i < 3; i++) {
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.5), norenMat);
    cloth.position.set(-0.66 + i * 0.66, y0 + doorH - 0.26, frontZ + 0.18);
    group.add(cloth);
  }

  /* interior: tatami + furniture */
  const matW = 0.9;
  const matL = 1.8;
  for (let ix = 0; ix < 4; ix++) {
    for (let iz = 0; iz < 3; iz++) {
      const x = -w / 2 + 0.9 + ix * (matL + 0.02);
      const z = -d / 2 + 0.55 + iz * (matW + 0.02);
      B.box("tatami", matL, 0.04, matW, x, y0 + 0.02, z, { tile: 0.9 });
      B.box("tatamiBorder", matL + 0.02, 0.045, 0.03, x, y0 + 0.022, z - matW / 2, { tile: 0 });
      B.box("tatamiBorder", matL + 0.02, 0.045, 0.03, x, y0 + 0.022, z + matW / 2, { tile: 0 });
    }
  }

  // low table
  const tableY = y0 + 0.17;
  B.box("woodFloor", 1.15, 0.08, 0.72, 0, tableY + 0.28, 0.2, { tile: 0.8 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    B.box("woodDark", 0.07, 0.3, 0.07, sx * 0.48, tableY + 0.15, 0.2 + sz * 0.27, { tile: 0.6 });
  }
  // cushions
  for (const [x, z] of [[-0.75, 0.2], [0.75, 0.2]]) {
    B.box("cloth", 0.55, 0.09, 0.55, x, y0 + 0.09, z, { tile: 0.8 });
  }
  // tea set
  const teapot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 16, 12), M.ceramic);
  teapot.scale.set(1, 0.75, 1);
  teapot.position.set(0, tableY + 0.39, 0.2);
  teapot.castShadow = true;
  group.add(teapot);
  for (const [x, z] of [[-0.22, 0.05], [0.22, 0.05]]) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.035, 0.06, 12), M.ceramic);
    cup.position.set(x, tableY + 0.36, z);
    cup.castShadow = true;
    group.add(cup);
  }

  // hanging scroll
  const scroll = new THREE.Mesh(
    new THREE.PlaneGeometry(0.72, 1.44),
    new THREE.MeshStandardMaterial({ map: makeCalligraphy("静", "竹影入帘"), roughness: 0.9 }),
  );
  scroll.position.set(0, 2.1, backZ + 0.085);
  group.add(scroll);
  B.box("woodDark", 0.84, 0.05, 0.06, 0, 2.85, backZ + 0.09, { tile: 0 });
  B.box("woodDark", 0.84, 0.05, 0.06, 0, 1.38, backZ + 0.09, { tile: 0 });

  // hanging lantern
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xf2e4c2, emissive: new THREE.Color(0xffb46a), emissiveIntensity: 1.1,
    roughness: 0.9, side: THREE.DoubleSide,
  });
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.45, 12, 1, true), lanternMat);
  lantern.position.set(-w / 2 + 0.9, 2.35, 0.2);
  group.add(lantern);
  const lanternLight = new THREE.PointLight(0xffb066, 4.5, 7, 2);
  lanternLight.position.copy(lantern.position);
  group.add(lanternLight);

  // second floor room
  for (let ix = 0; ix < 3; ix++) {
    B.box("tatami", matL, 0.04, matW, -w / 2 + 1.8 + ix * (matL + 0.02), wallTop + 0.02, -0.9, { tile: 0.9 });
  }
  // chest
  const chest = new THREE.Group();
  chest.position.set(w / 2 - 1.0, wallTop + 0.03, -d / 2 + 1.0);
  const chestBody = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.55, 0.62), M.woodDark);
  chestBody.position.y = 0.275;
  chestBody.castShadow = true;
  chest.add(chestBody);
  const lid = new THREE.Group();
  lid.position.set(0, 0.55, -0.31);
  const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.08, 0.64), M.woodDark);
  lidMesh.position.set(0, 0.04, 0.31);
  lidMesh.castShadow = true;
  lid.add(lidMesh);
  chest.add(lid);
  group.add(chest);

  /* build merged house */
  B.build(group);

  /* ---------------- interaction anchors ---------------- */
  const local = (x, y, z) => new THREE.Vector3(x, y, z);
  const items = [];
  const state = { doorOpen: false, door2Open: false, lit: true, chestOpen: false };

  const doorItem = {
    id: "door",
    local: local(0, 1.3, frontZ + 0.4),
    radius: 2.3,
    label: () => t(state.doorOpen ? "int.doorClose" : "int.doorOpen"),
    action: () => {
      state.doorOpen = !state.doorOpen;
      ctx.audio?.door?.();
      return state.doorOpen ? "line.door.open" : "line.door.close";
    },
  };
  items.push(doorItem);

  items.push({
    id: "door2",
    local: local(0, wallTop + 1.2, frontZ + 0.4),
    radius: 2.2,
    label: () => t(state.door2Open ? "int.doorClose" : "int.doorOpen"),
    action: () => {
      state.door2Open = !state.door2Open;
      ctx.audio?.door?.();
      return state.door2Open ? "line.door.open" : "line.door.close";
    },
  });

  items.push({
    id: "lantern",
    local: local(-w / 2 + 0.9, 2.3, 0.2),
    radius: 2.0,
    label: () => t(state.lit ? "int.lanternOff" : "int.lanternOn"),
    action: () => {
      state.lit = !state.lit;
      lanternMat.emissiveIntensity = state.lit ? 1.1 : 0.05;
      lanternLight.intensity = state.lit ? 4.5 : 0;
      ctx.audio?.click?.();
      return state.lit ? "line.lantern.on" : "line.lantern.off";
    },
  });

  items.push({
    id: "sit",
    local: local(0, y0 + 0.6, 0.2),
    radius: 2.0,
    label: () => t("int.sit"),
    anchorLocal: local(0, 1.2, 0.2),
    action: () => {
      const p = new THREE.Vector3();
      group.localToWorld(p.copy(local(0, y0, 1.35)));
      ctx.player.sitAt(p, group.rotation.y + Math.PI, 1.0);
      return "line.sit";
    },
  });

  items.push({
    id: "scroll",
    local: local(0, 2.0, backZ + 0.3),
    radius: 2.1,
    label: () => t("int.read"),
    action: () => {
      ctx.onHouseEntry?.();
      return "line.scroll";
    },
  });

  const chestItem = {
    id: "chest",
    local: local(w / 2 - 1.0, wallTop + 0.6, -d / 2 + 1.0),
    radius: 1.9,
    label: () => t(state.chestOpen ? "int.closeChest" : "int.openChest"),
    action: () => {
      const was = state.chestOpen;
      state.chestOpen = !state.chestOpen;
      ctx.audio?.click?.();
      if (!was && state.chestOpen) {
        const key = ctx.onChestOpened?.();
        if (key) return key;
      }
      return state.chestOpen ? "line.chest.open" : "line.chest.close";
    },
  };
  items.push(chestItem);

  /* ---------------- animation ---------------- */
  function update(dt) {
    const k = 1 - Math.pow(0.001, dt);
    for (const set of doorSets) {
      const open = !!state[set.stateKey];
      set.col.disabled = open;
      for (const p of set.panels) {
        const target = open ? p.open : p.closed;
        p.panel.position.x += (target - p.panel.position.x) * k;
      }
    }
    lid.rotation.x += ((state.chestOpen ? -1.35 : 0) - lid.rotation.x) * k;
  }

  return {
    group, colliders: B.colliders, items, update, state,
    anchorPoint(localVec) {
      const p = new THREE.Vector3();
      group.localToWorld(p.copy(localVec));
      return p;
    },
  };
}

/* ------------------------------------------------------------------ */
/*  grand pavilion with a room in the middle of the stair             */
/* ------------------------------------------------------------------ */

export function buildPavilion(M, ctx) {
  const group = new THREE.Group();
  const B = new Builder(M);

  const W = 8.6;
  const D = 6.4;
  const frontZ = D / 2;
  const backZ = -D / 2;
  const y0 = 0.36;
  const y1 = 3.2;
  const y2 = 5.5;
  const T = 0.14;

  /* foundation + ground floor */
  B.box("stone", W + 0.9, 0.36, D + 0.9, 0, 0.18, 0, { tile: 1.3, collider: { walkable: true } });
  B.box("woodFloor", W - 0.2, 0.06, D - 0.2, 0, y0 - 0.02, 0, { tile: 1.2 });

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      B.box("woodDark", 0.28, y1 - y0, 0.28, sx * (W / 2 - 0.3), (y1 + y0) / 2, sz * (D / 2 - 0.3), {
        tile: 0.9, collider: {},
      });
      B.box("gold", 0.36, 0.1, 0.36, sx * (W / 2 - 0.3), y1 - 0.25, sz * (D / 2 - 0.3), { tile: 0 });
    }
  }
  for (const z of [backZ + 0.1, 0, frontZ - 0.1]) {
    B.box("woodDark", W + 0.2, 0.16, 0.18, 0, y1 - 0.08, z, { tile: 1.2 });
    B.box("gold", W + 0.24, 0.04, 0.2, 0, y1 - 0.15, z, { tile: 0 });
  }

  /* upper floor */
  B.box("woodFloor", W, 0.18, D, 0, y1 - 0.09, 0, { tile: 1.2, collider: { walkable: true } });
  const balD = 1.3;
  B.box("woodFloor", W, 0.14, balD, 0, y1 - 0.07, frontZ + balD / 2, {
    tile: 1.1, collider: { walkable: true },
  });

  // 2F walls (door opening on the balcony side)
  const d2W = 2.0;
  const d2H = 2.0;
  const side2 = (W - d2W) / 2;
  B.box("plaster", side2, y2 - y1, T, -(d2W / 2 + side2 / 2), (y2 + y1) / 2, frontZ, {
    tile: 2, collider: {},
  });
  B.box("plaster", side2, y2 - y1, T, d2W / 2 + side2 / 2, (y2 + y1) / 2, frontZ, {
    tile: 2, collider: {},
  });
  B.box("woodDark", d2W, y2 - y1 - d2H, T, 0, (y1 + d2H + y2) / 2, frontZ, { tile: 1.4 });
  B.box("plaster", W, y2 - y1, T, 0, (y2 + y1) / 2, backZ, { tile: 2, collider: {} });
  B.box("plaster", T, y2 - y1, D, -W / 2, (y2 + y1) / 2, 0, { tile: 2, collider: {} });
  B.box("plaster", T, y2 - y1, D, W / 2, (y2 + y1) / 2, 0, { tile: 2, collider: {} });

  // 2F rail
  B.box("woodDark", W, 0.09, 0.09, 0, y1 + 0.95, frontZ + balD, { tile: 1.2 });
  for (let i = 0; i <= 9; i++) {
    B.box("woodDark", 0.07, 0.95, 0.07, -W / 2 + (W / 9) * i, y1 + 0.475, frontZ + balD, { tile: 1 });
  }
  B.box("gold", W, 0.035, 0.1, 0, y1 + 1.0, frontZ + balD, { tile: 0 });

  /* roof */
  const eave = y2 + 0.16;
  const halfD = D / 2 + 1.05;
  const angle = Math.atan2(1.25, halfD);
  const slopeLen = Math.hypot(halfD, 1.25) + 0.15;
  for (const s of [-1, 1]) {
    B.box("roof", W + 2.2, 0.16, slopeLen, 0, eave + 1.25 / 2, s * (halfD / 2), {
      rx: s * angle, tile: 1.1,
    });
  }
  B.box("gold", W + 2.3, 0.16, 0.32, 0, eave + 1.28, 0, { tile: 0 });
  B.gable("plaster", D, 1.25, T, -W / 2 + T / 2, eave, 2);
  B.gable("plaster", D, 1.25, T, W / 2 - T / 2, eave, 2);

  /* 2F interior */
  for (let ix = 0; ix < 3; ix++) {
    B.box("tatami", 1.8, 0.04, 0.9, -W / 2 + 1.7 + ix * 1.82, y1 + 0.02, -1.0, { tile: 0.9 });
  }
  B.box("lacquer", 1.1, 0.32, 0.7, 0, y1 + 0.2, 0.1, { tile: 0.8 });
  B.box("gold", 1.16, 0.03, 0.76, 0, y1 + 0.37, 0.1, { tile: 0 });

  /* ---------------- grand stair ---------------- */
  const stepH = 0.2;
  const lowerStart = 10.0;
  const lowerRun = 0.3625;
  const lowerW = 1.8;
  for (let i = 0; i < 8; i++) {
    const top = stepH * (i + 1);
    const z = lowerStart - lowerRun * (i + 0.5);
    B.box("woodFloor", lowerW, 0.18, lowerRun, 0, top - 0.09, z, {
      tile: 1.0, collider: { walkable: true },
    });
    B.box("gold", lowerW + 0.04, 0.02, 0.04, 0, top + 0.01, z - lowerRun / 2, { tile: 0 });
  }
  // lower stair rails
  for (const s of [-1, 1]) {
    for (let i = 0; i <= 4; i++) {
      const k = i * 2;
      const y = stepH * (k + 1);
      B.box("gold", 0.06, 0.9, 0.06, s * (lowerW / 2 + 0.04), y + 0.45, lowerStart - lowerRun * (k + 0.5), { tile: 0 });
    }
    const slope = Math.atan2(1.6, 2.9);
    B.box("gold", 0.07, 0.07, Math.hypot(1.6, 2.9), s * (lowerW / 2 + 0.04), 0.95, lowerStart - 1.45, {
      rx: -slope, tile: 0,
    });
  }

  /* mid-landing room at 1.6 m */
  const fy = 1.6;
  const roomW = 6.0;
  const roomFront = 7.1;
  const roomBack = 4.3;
  const roomH = 3.4;
  const roomTop = fy + roomH;

  // floor around the upper stair opening
  B.box("woodFloor", 2.1, 0.18, 2.8, -1.95, fy - 0.09, 5.7, { tile: 1.1, collider: { walkable: true } });
  B.box("woodFloor", 2.1, 0.18, 2.8, 1.95, fy - 0.09, 5.7, { tile: 1.1, collider: { walkable: true } });
  B.box("woodFloor", 1.8, 0.18, 1.35, 0, fy - 0.09, 6.425, { tile: 1.1, collider: { walkable: true } });

  // room walls
  B.box("plaster", T, roomH, 2.8, -3.0, fy + roomH / 2, 5.7, { tile: 2, collider: {} });
  B.box("plaster", T, roomH, 2.8, 3.0, fy + roomH / 2, 5.7, { tile: 2, collider: {} });
  // front (door to lower stair)
  B.box("plaster", 2.1, roomH, T, -1.95, fy + roomH / 2, roomFront, { tile: 2, collider: {} });
  B.box("plaster", 2.1, roomH, T, 1.95, fy + roomH / 2, roomFront, { tile: 2, collider: {} });
  B.box("woodDark", 1.9, roomH - 2.2, T, 0, fy + 2.2 + (roomH - 2.2) / 2, roomFront, { tile: 1.2 });
  // back (full-height opening for the upper stair)
  B.box("plaster", 2.2, roomH, T, -1.9, fy + roomH / 2, roomBack, { tile: 2, collider: {} });
  B.box("plaster", 2.2, roomH, T, 1.9, fy + roomH / 2, roomBack, { tile: 2, collider: {} });

  // gold trim + corner posts
  for (const s of [-1, 1]) {
    B.box("woodDark", 0.16, roomH, 0.16, s * 2.96, fy + roomH / 2, roomBack + 0.1, { tile: 0.9, collider: {} });
    B.box("gold", 0.2, 0.05, 0.2, s * 2.96, fy + roomH - 0.08, roomBack + 0.1, { tile: 0 });
  }
  B.box("gold", roomW, 0.04, 0.08, 0, fy + 0.02, roomFront - 0.04, { tile: 0 });
  B.box("gold", roomW, 0.04, 0.08, 0, fy + roomH - 0.06, roomBack + 0.05, { tile: 0 });

  // support posts
  for (const sx of [-1, 1]) {
    for (const z of [roomBack + 0.15, roomFront - 0.15]) {
      B.box("woodDark", 0.18, fy, 0.18, sx * 2.82, fy / 2, z, { tile: 0.9, collider: {} });
    }
  }

  // room roof (gable)
  const re = roomTop + 0.12;
  const rHalf = 2.9;
  const rAngle = Math.atan2(0.9, rHalf);
  const rSlope = Math.hypot(rHalf, 0.9) + 0.1;
  for (const s of [-1, 1]) {
    B.box("roof", 6.8, 0.12, rSlope, 0, re + 0.45, 5.7 + s * (rHalf / 2), { rx: s * rAngle, tile: 1 });
  }
  B.box("gold", 6.9, 0.12, 0.24, 0, re + 0.92, 5.7, { tile: 0 });
  B.gable("plaster", 2.8, 0.9, T, -3.0 + T / 2, re, 2);
  B.gable("plaster", 2.8, 0.9, T, 3.0 - T / 2, re, 2);

  // upper stair through the room
  const upperStart = 5.75;
  const upperRun = 0.19;
  const upperW = 1.6;
  for (let i = 0; i < 8; i++) {
    const top = fy + stepH * (i + 1);
    const z = upperStart - upperRun * (i + 0.5);
    B.box("woodFloor", upperW, 0.18, upperRun, 0, top - 0.09, z, {
      tile: 0.9, collider: { walkable: true },
    });
    B.box("gold", upperW + 0.04, 0.02, 0.03, 0, top + 0.01, z - upperRun / 2, { tile: 0 });
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i <= 3; i++) {
      const z = upperStart - upperRun * (i * 2.4 + 0.5);
      const y = fy + stepH * (i * 2.4 + 1);
      B.box("gold", 0.04, 0.85, 0.04, s * (upperW / 2 + 0.04), y + 0.42, z, { tile: 0 });
    }
  }

  /* luxury interior */
  // tatami pieces
  for (const [mx, mz] of [[-2.4, 6.1], [-1.2, 6.1], [1.2, 6.1], [2.4, 6.1], [-2.4, 4.9], [2.4, 4.9]]) {
    B.box("tatami", 1.15, 0.04, 1.05, mx, fy + 0.02, mz, { tile: 0.9 });
    B.box("tatamiBorder", 1.17, 0.045, 0.03, mx, fy + 0.022, mz - 0.525, { tile: 0 });
  }
  // low lacquer table
  B.box("lacquer", 1.35, 0.36, 0.8, -1.55, fy + 0.2, 6.25, { tile: 0.8 });
  B.box("gold", 1.4, 0.03, 0.85, -1.55, fy + 0.39, 6.25, { tile: 0 });
  for (const [cx, cz] of [[-2.15, 6.25], [-0.95, 6.25]]) {
    B.box("silk", 0.52, 0.11, 0.52, cx, fy + 0.09, cz, { tile: 0.8 });
    B.box("gold", 0.54, 0.02, 0.54, cx, fy + 0.15, cz, { tile: 0 });
  }
  // tokonoma scroll + vase
  B.box("gold", 0.05, 1.5, 1.35, -2.94, fy + 1.05, 6.6, { tile: 0 });
  const scroll = new THREE.Mesh(
    new THREE.PlaneGeometry(0.7, 1.3),
    new THREE.MeshStandardMaterial({ map: makeCalligraphy("逸", "凌云之阁"), roughness: 0.9 }),
  );
  scroll.position.set(-2.91, fy + 1.12, 6.6);
  scroll.rotation.y = Math.PI / 2;
  group.add(scroll);
  const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.32, 12), M.ceramic);
  vase.position.set(-2.6, fy + 0.17, 5.75);
  vase.castShadow = true;
  group.add(vase);
  B.box("gold", 0.32, 0.05, 0.32, -2.6, fy + 0.02, 5.75, { tile: 0 });

  // big lantern
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xf6e6c2, emissive: new THREE.Color(0xffb46a), emissiveIntensity: 1.15,
    roughness: 0.9, side: THREE.DoubleSide,
  });
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.55, 14, 1, true), lanternMat);
  lantern.position.set(0.9, fy + 1.5, 6.2);
  group.add(lantern);
  const lanternLight = new THREE.PointLight(0xffb066, 6.5, 9, 2);
  lanternLight.position.copy(lantern.position);
  group.add(lanternLight);
  B.box("gold", 0.34, 0.05, 0.34, 0.9, fy + 1.8, 6.2, { tile: 0 });
  B.box("gold", 0.34, 0.05, 0.34, 0.9, fy + 1.2, 6.2, { tile: 0 });

  // music box
  B.box("gold", 0.3, 0.2, 0.22, 2.15, fy + 0.12, 6.45, { tile: 0 });
  B.box("lacquer", 0.26, 0.04, 0.18, 2.15, fy + 0.22, 6.45, { tile: 0 });

  // incense burner
  const incense = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.16, 12), M.ceramic);
  incense.position.set(1.8, fy + 0.08, 5.3);
  group.add(incense);

  /* build merged pavilion */
  B.build(group);

  /* ---------------- interactions ---------------- */
  const local = (x, y, z) => new THREE.Vector3(x, y, z);
  const items = [];
  const state = { lit: true, music: false };

  items.push({
    id: "pavilion-sit",
    local: local(-1.55, fy + 0.5, 6.25),
    radius: 2.2,
    label: () => t("int.sit"),
    action: () => {
      const p = new THREE.Vector3();
      group.localToWorld(p.copy(local(-1.55, fy, 7.0)));
      ctx.player.sitAt(p, group.rotation.y + Math.PI, 1.05);
      return "line.sit";
    },
  });

  items.push({
    id: "pavilion-scroll",
    local: local(-2.7, fy + 1.2, 6.6),
    radius: 2.0,
    label: () => t("int.read"),
    action: () => {
      ctx.onLuxuryEntry?.();
      return "line.scroll.luxury";
    },
  });

  items.push({
    id: "pavilion-lantern",
    local: local(0.9, fy + 1.5, 6.2),
    radius: 2.2,
    label: () => t(state.lit ? "int.lanternOff" : "int.lanternOn"),
    action: () => {
      state.lit = !state.lit;
      lanternMat.emissiveIntensity = state.lit ? 1.15 : 0.04;
      lanternLight.intensity = state.lit ? 6.5 : 0;
      ctx.audio?.click?.();
      return state.lit ? "line.lantern.on" : "line.lantern.off";
    },
  });

  items.push({
    id: "pavilion-music",
    local: local(2.15, fy + 0.3, 6.45),
    radius: 1.8,
    label: () => t("int.music"),
    action: () => {
      ctx.audio?.chime?.();
      return "line.music";
    },
  });

  function update(dt) {
    // subtle lantern breathing
    const k = 0.94 + Math.sin(performance.now() * 0.004) * 0.06;
    if (state.lit) lanternLight.intensity = 6.5 * k;
  }

  return {
    group, colliders: B.colliders, items, update, state, name: "凌云阁",
    anchorPoint(localVec) {
      const p = new THREE.Vector3();
      group.localToWorld(p.copy(localVec));
      return p;
    },
  };
}

/* ------------------------------------------------------------------ */
/*  small garden props                                                */
/* ------------------------------------------------------------------ */

export function makeStoneLantern(M, scale = 1) {
  const g = new THREE.Group();
  const stone = M.stoneDark;
  const add = (w, h, d, y, mat = stone) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.y = y;
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  };
  add(0.9, 0.16, 0.9, 0.08);
  add(0.26, 0.85, 0.26, 0.56);
  add(0.72, 0.14, 0.72, 1.02);
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0x7a6a4c, emissive: new THREE.Color(0xffab55), emissiveIntensity: 1.2, roughness: 0.7,
  });
  add(0.45, 0.4, 0.45, 1.3, glowMat);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(0.65, 0.38, 4), stone);
  roof.position.y = 1.68;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  g.add(roof);
  const light = new THREE.PointLight(0xffb066, 4, 6, 2);
  light.position.set(0, 1.35, 0);
  g.add(light);
  g.scale.setScalar(scale);
  return { group: g, light, glowMat };
}

export function makeWell(M) {
  const g = new THREE.Group();
  const stone = M.stone;
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.7, 20, 1, true), stone);
  ring.position.y = 0.35;
  ring.castShadow = true;
  ring.receiveShadow = true;
  g.add(ring);
  const water = new THREE.Mesh(new THREE.CircleGeometry(0.72, 20), M.water);
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.42;
  g.add(water);
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.0, 0.12), M.woodDark);
    post.position.set(s * 0.95, 1.0, 0);
    post.castShadow = true;
    g.add(post);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.12), M.woodDark);
  beam.position.y = 2.0;
  g.add(beam);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(1.35, 0.55, 4), M.roof);
  roof.position.y = 2.3;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  g.add(roof);
  const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.26, 12), M.woodDark);
  bucket.position.set(0, 1.2, 0);
  g.add(bucket);
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.7, 4), M.cloth);
  rope.position.set(0, 1.6, 0);
  g.add(rope);
  return { group: g, bucket, rope };
}

export function makeBench(M) {
  const g = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.1, 0.5), M.wood);
  seat.position.y = 0.48;
  seat.castShadow = true;
  g.add(seat);
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.48, 0.42), M.woodDark);
    leg.position.set(s * 0.75, 0.24, 0);
    leg.castShadow = true;
    g.add(leg);
  }
  return g;
}

export function makeSignpost(M) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.8, 0.12), M.woodDark);
  post.position.y = 0.9;
  post.castShadow = true;
  g.add(post);
  const board = new THREE.Mesh(
    new THREE.BoxGeometry(1.35, 0.52, 0.07),
    new THREE.MeshStandardMaterial({ map: makePlankTexture(), roughness: 0.85 }),
  );
  board.position.y = 1.45;
  board.castShadow = true;
  g.add(board);
  return g;
}
