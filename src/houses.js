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

  collider(w, h, d, x, y, z, opts = {}) {
    this.colliders.push({
      x, y, z, w, h, d, ry: opts.ry || 0,
      solid: opts.solid !== false,
      walkable: !!opts.walkable,
    });
  }

  gable(mat, width, rise, thickness, x, y, tile = 2) {
    this.gableAt(mat, width, rise, thickness, x, y, 0);
  }

  gableAt(mat, width, rise, thickness, x, y, zCenter) {
    const shape = new THREE.Shape();
    shape.moveTo(-width / 2, 0);
    shape.lineTo(width / 2, 0);
    shape.lineTo(0, rise);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
    geo.rotateY(Math.PI / 2);
    geo.translate(x, y, zCenter);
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
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("竹 隐", 256, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/* ------------------------------------------------------------------ */
/*  small interior props                                              */
/* ------------------------------------------------------------------ */

function mergeGroupByMaterial(root) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!mat) return;
    const geo = o.geometry.clone();
    geo.applyMatrix4(o.matrixWorld);
    const signature = `${mat.uuid}|${Object.keys(geo.attributes).sort().join(",")}|${geo.index ? 1 : 0}`;
    if (!buckets.has(signature)) buckets.set(signature, { mat, geos: [] });
    buckets.get(signature).geos.push(geo);
  });
  const out = new THREE.Group();
  for (const { mat, geos } of buckets.values()) {
    const merged = geos.length > 1 ? mergeGeometries(geos, false) : geos[0];
    if (!merged) {
      for (const g of geos) out.add(new THREE.Mesh(g, mat));
      continue;
    }
    if (merged !== geos[0]) geos.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  root.traverse((o) => { if (o.isMesh) o.geometry?.dispose?.(); });
  return out;
}

function mergeStaticMeshes(root) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  root.traverse((o) => {
    if (!o.isMesh || o.userData.dynamic) return;
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!mat) return;
    const geo = o.geometry.clone();
    geo.applyMatrix4(o.matrixWorld);
    const signature = `${mat.uuid}|${Object.keys(geo.attributes).sort().join(",")}|${geo.index ? 1 : 0}`;
    if (!buckets.has(signature)) buckets.set(signature, { mat, geos: [], origins: [] });
    const bucket = buckets.get(signature);
    bucket.geos.push(geo);
    bucket.origins.push(o);
  });
  for (const { mat, geos, origins } of buckets.values()) {
    if (geos.length < 2) {
      geos.forEach((g) => g.dispose());
      continue;
    }
    const merged = mergeGeometries(geos, false);
    if (!merged) {
      geos.forEach((g) => g.dispose());
      continue;
    }
    geos.forEach((g) => g.dispose());
    for (const o of origins) o.parent?.remove(o);
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
  }
}

function markDynamic(object) {
  object.traverse((o) => {
    if (o.isMesh) o.userData.dynamic = true;
  });
}

function makePottedBamboo(M, scale = 1) {
  const g = new THREE.Group();
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.18, 0.36, 12), M.ceramic);
  pot.position.y = 0.18;
  pot.castShadow = true;
  g.add(pot);
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 12), M.blackWood);
  soil.position.y = 0.35;
  g.add(soil);
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x7d9b48, roughness: 0.8 });
  for (let i = 0; i < 4; i++) {
    const h = 0.9 + i * 0.18;
    const x = (i - 1.5) * 0.06;
    const z = (i % 2 ? 0.04 : -0.04);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.019, h, 5), stemMat);
    stem.position.set(x, 0.36 + h / 2, z);
    stem.rotation.z = (i - 1.5) * 0.08;
    stem.castShadow = true;
    g.add(stem);
    for (let l = 0; l < 3; l++) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.26, 4), stemMat);
      leaf.position.set(x + (l - 1) * 0.09, 0.85 + l * 0.17 + i * 0.02, z);
      leaf.rotation.set(0.6, l * 2.1, 0.5);
      g.add(leaf);
    }
  }
  g.scale.setScalar(scale);
  return mergeGroupByMaterial(g);
}

function makePaperLamp(M, { height = 1.35, radius = 0.2, light = false } = {}) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.06, 12), M.woodDark);
  base.position.y = 0.03;
  base.castShadow = true;
  g.add(base);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, Math.max(0.2, height - 0.55), 6), M.woodDark);
  post.position.y = Math.max(0.2, height - 0.55) / 2;
  g.add(post);
  const shadeMat = new THREE.MeshStandardMaterial({
    color: 0xf6e6c2,
    emissive: new THREE.Color(0xffb46a),
    emissiveIntensity: 1.0,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.42, 16, 1, true), shadeMat);
  shade.position.y = height - 0.24;
  g.add(shade);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.9, radius * 0.9, 0.03, 16), M.woodDark);
  cap.position.y = height - 0.02;
  g.add(cap);
  const merged = mergeGroupByMaterial(g);
  if (light) {
    const point = new THREE.PointLight(0xffb066, 1.25, 5, 2);
    point.position.y = height - 0.24;
    merged.add(point);
  }
  return { group: merged };
}

function makeWallScroll(M, text, sub, width = 0.7, height = 1.3) {
  return new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({ map: makeCalligraphy(text, sub), roughness: 0.9 }),
  );
}

function makeNamePlaque(M, text) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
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
  ctx.fillText(text, 256, 70);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const plaque = new THREE.Mesh(
    new THREE.BoxGeometry(1.35, 0.34, 0.06),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, metalness: 0.05 }),
  );
  plaque.castShadow = true;
  return plaque;
}

function makeNorenMaterial(hex, crest = true) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d");
  const base = new THREE.Color(hex);
  g.fillStyle = `#${base.getHexString()}`;
  g.fillRect(0, 0, 256, 256);
  // Woven vertical threads and a darker hem give the cloth a fabric read.
  for (let x = 0; x < 256; x += 4) {
    g.fillStyle = x % 8 === 0 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.06)";
    g.fillRect(x, 0, 2, 256);
  }
  g.fillStyle = "rgba(0,0,0,0.22)";
  g.fillRect(0, 232, 256, 24);
  if (crest) {
    // A small bamboo-leaf mon, not a high-contrast bullseye.
    g.strokeStyle = "rgba(240,224,190,0.4)";
    g.lineWidth = 2;
    g.beginPath();
    g.arc(128, 106, 32, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = "rgba(240,224,190,0.58)";
    for (const [dx, dy, rot] of [[0, -6, 0], [-8, 7, -0.55], [8, 7, 0.55]]) {
      g.save();
      g.translate(128 + dx, 106 + dy);
      g.rotate(rot);
      g.beginPath();
      g.ellipse(0, 0, 5, 15, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return new THREE.MeshStandardMaterial({
    map: tex, roughness: 0.96, side: THREE.DoubleSide,
    emissive: 0x1a2018, emissiveIntensity: 0.45,
  });
}

function makeNorenPanel(width, height) {
  const geo = new THREE.PlaneGeometry(width, height, 4, 4);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / width + 0.5;
    pos.setZ(i, Math.sin(u * Math.PI * 3) * 0.014);
  }
  geo.computeVertexNormals();
  return geo;
}

function makeRedLantern(M) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0xb33a2a,
    emissive: new THREE.Color(0x5a0e08),
    emissiveIntensity: 0.42,
    roughness: 0.62,
  });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8), mat);
  body.scale.y = 1.25;
  g.add(body);
  const capGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.035, 10);
  for (const y of [0.23, -0.23]) {
    const cap = new THREE.Mesh(capGeo, M.gold);
    cap.position.y = y;
    g.add(cap);
  }
  const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.2, 4), M.gold);
  tassel.position.y = -0.36;
  g.add(tassel);
  for (const y of [-0.11, 0, 0.11]) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.0045, 4, 18), M.gold);
    rib.rotation.x = Math.PI / 2;
    rib.position.y = y;
    g.add(rib);
  }
  return mergeGroupByMaterial(g);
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

  // Internal stair along the right wall, with a real opening in the upper floor.
  const innerStairW = 1.3;
  const innerStairX = w / 2 - 0.75;
  const innerStairSteps = 15;
  const innerStairRise = (wallTop - y0) / innerStairSteps;
  const innerStairRun = 0.34;
  const innerStairStartZ = d / 2 - 0.3;
  const innerStairEndZ = innerStairStartZ - innerStairRun * innerStairSteps;
  const openW = innerStairW + 0.05;
  const openBack = innerStairEndZ - 0.04;
  const openFront = innerStairStartZ - 0.05;

  /* foundation + floors */
  B.box("stone", w + 0.8, 0.3, d + 0.8, 0, 0.15, 0, { tile: 1.2, collider: { walkable: true } });
  B.box("woodFloor", w - 0.2, 0.05, d - 0.2, 0, y0 - 0.025, 0, { tile: 1.2 });
  const leftStripMin = -w / 2 - 0.1;
  const leftStripMax = innerStairX - openW / 2;
  B.box("woodFloor", leftStripMax - leftStripMin, 0.18, d + 0.2,
    (leftStripMin + leftStripMax) / 2, wallTop - 0.09, 0, {
      tile: 1.2, collider: { walkable: true },
    });
  B.box("woodFloor", openW, 0.18, (d / 2 + 0.1) - openFront,
    innerStairX, wallTop - 0.09, (openFront + d / 2 + 0.1) / 2, {
      tile: 1.2, collider: { walkable: true },
    });
  B.box("woodFloor", openW, 0.18, openBack - (-d / 2 - 0.1),
    innerStairX, wallTop - 0.09, (openBack - d / 2 - 0.1) / 2, {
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
  for (const bx of [-w / 2 + 0.5, -w / 2 + 2.3, w / 2 - 2.3, w / 2 - 0.5]) {
    B.box("woodDark", 0.1, 0.12, balD, bx, wallTop - 0.18, balZ, { tile: 0.7 });
  }
  B.box("woodDark", w, 0.12, 0.08, 0, wallTop - 0.15, frontZ + balD, { tile: 0.8 });
  B.box("gold", w + 0.04, 0.03, 0.09, 0, wallTop - 0.07, frontZ + balD, { tile: 0 });
  for (const sx of [-1, 1]) {
    B.box("woodDark", 0.12, 0.12, balD, sx * (w / 2 - 0.05), wallTop - 0.15, balZ, { tile: 0.7 });
  }
  // balcony railing
  const railH = 1.0;
  B.box("woodDark", w, 0.09, 0.09, 0, wallTop + railH, frontZ + balD, { tile: 1.2 });
  for (let i = 0; i <= 8; i++) {
    const x = -w / 2 + (w / 8) * i;
    B.box("woodDark", 0.07, railH, 0.07, x, wallTop + railH / 2, frontZ + balD, { tile: 1 });
  }
  B.box("woodDark", 0.09, 0.09, balD, -w / 2 + 0.05, wallTop + railH, balZ, { tile: 1 });
  B.box("woodDark", 0.09, 0.09, balD, w / 2 - 0.05, wallTop + railH, balZ, { tile: 1 });
  // The balcony rail is visual-only unless it has collision; without this the
  // player can walk straight off the 3 m edge.
  B.collider(w, 1.0, 0.12, 0, wallTop + 0.5, frontZ + balD);
  B.collider(0.12, 1.0, balD, -w / 2 + 0.05, wallTop + 0.5, balZ);
  B.collider(0.12, 1.0, balD, w / 2 - 0.05, wallTop + 0.5, balZ);

  /* internal staircase (the upper floor has a matching opening) */
  for (let i = 0; i < innerStairSteps; i++) {
    const top = y0 + innerStairRise * (i + 1);
    const z = innerStairStartZ - innerStairRun * (i + 0.5);
    B.box("woodFloor", innerStairW, 0.18, innerStairRun, innerStairX, top - 0.09, z, {
      tile: 0.9, collider: { walkable: true },
    });
    B.box("woodDark", innerStairW + 0.04, 0.035, 0.04, innerStairX, top + 0.01,
      z - innerStairRun / 2, { tile: 0 });
    B.box("woodDark", innerStairW - 0.02, innerStairRise + 0.01, 0.035, innerStairX,
      top - innerStairRise / 2, z + innerStairRun / 2, { tile: 0.8 });
  }
  // A simple newel at the bottom keeps a furniture-like edge without a heavy
  // diagonal rail crossing the room.
  B.box("woodDark", 0.09, 1.0, 0.09, innerStairX - innerStairW / 2 - 0.04,
    y0 + 0.5, innerStairStartZ + 0.08, { tile: 0 });

  // Trim around the stairwell opening.
  for (const [x, z, ww, dd] of [
    [innerStairX - openW / 2, (openFront + openBack) / 2, 0.06, openFront - openBack],
    [innerStairX + openW / 2, (openFront + openBack) / 2, 0.06, openFront - openBack],
    [innerStairX, openFront, openW, 0.06],
    [innerStairX, openBack, openW, 0.06],
  ]) {
    B.box("woodDark", ww, 0.05, dd, x, wallTop + 0.03, z, { tile: 0.6 });
  }
  // A lamp hanging in the stairwell makes the climb readable and gives the
  // upper room a warm point of light.
  {
    const stairLampMat = new THREE.MeshStandardMaterial({
      color: 0xf6e6c2, emissive: new THREE.Color(0xffb46a), emissiveIntensity: 1.0,
      roughness: 0.92, side: THREE.DoubleSide,
    });
    const stairLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.32, 24, 1, true), stairLampMat);
    stairLamp.position.set(innerStairX - 0.1, wallTop + 1.95, innerStairEndZ + 2.5);
    group.add(stairLamp);
    const stairLight = new THREE.PointLight(0xffb066, 1.6, 5.2, 2);
    stairLight.position.copy(stairLamp.position);
    group.add(stairLight);
    B.box("gold", 0.22, 0.03, 0.22, stairLamp.position.x, stairLamp.position.y + 0.18, stairLamp.position.z, { tile: 0 });
    B.box("gold", 0.22, 0.03, 0.22, stairLamp.position.x, stairLamp.position.y - 0.18, stairLamp.position.z, { tile: 0 });
    B.box("woodDark", 0.014, 0.45, 0.014,
      stairLamp.position.x, stairLamp.position.y + 0.42, stairLamp.position.z, { tile: 0 });
  }
  // Low guard on the front and open left edge of the stairwell; the back end
  // stays open so the player can step off the stairs.
  const guardEnd = openBack + 0.45;
  B.box("woodDark", openW, 0.06, 0.06, innerStairX, wallTop + 0.62, openFront, { tile: 0 });
  B.box("woodDark", 0.06, 0.06, openFront - guardEnd, innerStairX - openW / 2,
    wallTop + 0.62, (openFront + guardEnd) / 2, { tile: 0 });
  for (const sx of [-1, 1]) {
    B.box("woodDark", 0.06, 0.58, 0.06, innerStairX + sx * (openW / 2 - 0.03), wallTop + 0.31, openFront, { tile: 0 });
  }
  B.box("woodDark", 0.06, 0.58, 0.06, innerStairX - openW / 2, wallTop + 0.31, guardEnd, { tile: 0 });
  // The low guard is a real barrier: without these the player can walk
  // straight through it and drop onto the stairs. Stop it at the top step so
  // the player can step off into the room instead of hitting a hidden rail.
  B.collider(openW, 0.9, 0.12, innerStairX, wallTop + 0.45, openFront);
  B.collider(0.12, 0.9, openFront - guardEnd, innerStairX - openW / 2,
    wallTop + 0.45, (openFront + guardEnd) / 2);
  // Storage cabinet tucked under the stairs: closes the dark void and gives
  // the lower room a useful piece of furniture.
  {
    const cz = innerStairEndZ + 1.25;
    B.box("woodDark", innerStairW, 0.95, 0.65, innerStairX, y0 + 0.475, cz, { tile: 0.8 });
    B.box("woodFloor", innerStairW + 0.04, 0.045, 0.69, innerStairX, y0 + 0.97, cz, { tile: 0.8 });
    for (const dz of [-0.17, 0.17]) {
      B.box("wood", 0.028, 0.72, innerStairW * 0.44, innerStairX - innerStairW / 2 - 0.014,
        y0 + 0.48, cz + dz, { tile: 0.7 });
      B.box("gold", 0.035, 0.035, 0.035, innerStairX - innerStairW / 2 - 0.035,
        y0 + 0.55, cz + dz + 0.02, { tile: 0 });
    }
    const shelfLamp = makePaperLamp(M, { height: 0.46, radius: 0.11, light: true });
    shelfLamp.group.position.set(innerStairX, y0 + 0.98, cz);
    group.add(shelfLamp.group);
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
  for (const sz of [-1, 1]) {
    B.box("woodDark", w + 2.0, 0.14, 0.1, 0, eave - 0.02, sz * (d / 2 + 0.92), { tile: 1 });
  }
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      B.box("woodDark", 0.08, 0.18, slopeLen,
        sx * (w / 2 + 0.92), eave + roofRise / 2, sz * (halfD / 2),
        { rx: sz * angle, tile: 1 });
    }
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
      addBar(0.045, wh, 0.05, -ww / 2 + (ww / 3) * i, 0, -0.034);
    }
    for (let i = 1; i < 3; i++) {
      addBar(ww, 0.045, 0.05, 0, -wh / 2 + (wh / 3) * i, 0);
      addBar(ww, 0.045, 0.05, 0, -wh / 2 + (wh / 3) * i, -0.034);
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
  // The panels above are fixed to the outside of the solid wall. Repeat them
  // on the room side, slightly proud of the plaster, so the interiors get
  // actual paper screens and lattice instead of blank wall.
  shojiWindow(-w / 2 + 0.13, 1.72, -0.9, Math.PI / 2, 1.3, 1.05);
  shojiWindow(w / 2 - 0.13, 1.72, 0.9, -Math.PI / 2, 1.3, 1.05);
  shojiWindow(-w / 2 + 0.13, 4.52, 0.9, Math.PI / 2, 1.3, 0.9);
  shojiWindow(w / 2 - 0.13, 4.52, -0.9, -Math.PI / 2, 1.3, 0.9);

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
    for (let i = 1; i < 3; i++) {
      add(0.028, height - 0.1, 0.05, -width / 2 + (width / 3) * i, 0, 0.012);
      add(0.028, height - 0.1, 0.05, -width / 2 + (width / 3) * i, 0, -0.034);
    }
    for (let i = 1; i < 4; i++) {
      add(width - 0.1, 0.028, 0.05, 0, -height / 2 + (height / 4) * i, 0.012);
      add(width - 0.1, 0.028, 0.05, 0, -height / 2 + (height / 4) * i, -0.034);
    }
    return g;
  }

  function addDoorGroup(cx, yBase, cz, width, height, stateKey, kind) {
    const g = new THREE.Group();
    g.position.set(cx, yBase + height / 2, cz);
    const panels = [];
    for (const s of [-1, 1]) {
      const leafW = width / 2 - 0.02;
      const rawLeaf = kind === "wood" ? makeWoodLeaf(leafW, height - 0.06) : makeShojiLeaf(leafW, height - 0.06);
      const leaf = mergeGroupByMaterial(rawLeaf);
      markDynamic(leaf);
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
  const norenMat = makeNorenMaterial(0x3f4d3b);
  for (let i = 0; i < 3; i++) {
    const cloth = new THREE.Mesh(makeNorenPanel(0.62, 0.5), norenMat);
    cloth.position.set(-0.66 + i * 0.66, y0 + doorH - 0.26, frontZ + 0.18);
    group.add(cloth);
  }

  // A pair of red porch lanterns and a warm porch light keep the front
  // facade readable when the house is in shadow (especially House B).
  for (const sx of [-1, 1]) {
    const red = makeRedLantern(M);
    red.position.set(sx * (doorW / 2 + 0.55), y0 + doorH + 0.1, frontZ + 0.32);
    group.add(red);
    B.box("woodDark", 0.05, 0.05, 0.42, sx * (doorW / 2 + 0.55), y0 + doorH + 0.52, frontZ + 0.15, { tile: 0 });
  }
  const porchLight = new THREE.PointLight(0xffb066, 0.4, 4.5, 2);
  porchLight.position.set(0, y0 + doorH + 0.45, frontZ + 0.55);
  group.add(porchLight);

  // Fixed shoji lights on the wood side panels of the entrance, so the lower
  // facade has human-scale detail between the door and the corner posts.
  for (const sx of [-1, 1]) {
    const wx = sx * (doorW / 2 + sideW / 2);
    B.box("paper", 0.98, 0.86, 0.02, wx, y0 + 1.52, frontZ + 0.075, { tile: 0 });
    B.box("woodDark", 1.1, 0.06, 0.09, wx, y0 + 1.98, frontZ + 0.1, { tile: 0.6 });
    B.box("woodDark", 1.1, 0.06, 0.09, wx, y0 + 1.06, frontZ + 0.1, { tile: 0.6 });
    for (const dx of [-0.52, -0.17, 0.17, 0.52]) {
      B.box("woodDark", 0.045, 0.92, 0.07, wx + dx, y0 + 1.52, frontZ + 0.1, { tile: 0 });
    }
    for (const dy of [-0.22, 0.22]) {
      B.box("woodDark", 1.0, 0.04, 0.07, wx, y0 + 1.52 + dy, frontZ + 0.1, { tile: 0 });
    }
  }
  B.box("stone", 2.9, 0.18, 0.9, 0, 0.09, frontZ + 1.35, { tile: 1.0 });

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
  // Continue the tatami toward the entrance; leave a timber genkan strip at
  // the door so the room reads as a lived-in washitsu.
  for (let ix = 0; ix < 3; ix++) {
    for (const z of [0.22, 1.14, 2.06]) {
      const x = -w / 2 + 0.9 + ix * (matL + 0.02);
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

  // darker inner plaster + wood wainscoting: breaks up the large white surfaces
  B.box("plasterInterior", w - 0.16, wallTop - y0 - 0.02, 0.02, 0, (wallTop + y0) / 2, backZ + 0.1, { tile: 2 });
  B.box("woodDark", w - 0.12, 1.05, 0.05, 0, y0 + 0.55, backZ + 0.12, { tile: 1.4 });
  B.box("woodDark", w - 0.12, 0.05, 0.09, 0, y0 + 1.09, backZ + 0.15, { tile: 0 });
  for (const sx of [-1, 1]) {
    B.box("woodDark", 0.05, 1.05, d - 0.12, sx * (w / 2 - 0.09), y0 + 0.55, 0, { tile: 1.4 });
    B.box("woodDark", 0.09, 0.05, d - 0.12, sx * (w / 2 - 0.1), y0 + 1.09, 0, { tile: 0 });
  }
  for (const x of [-w / 2 + 1.25, -w / 2 + 2.6, w / 2 - 2.6, w / 2 - 1.25]) {
    B.box("woodDark", 0.07, wallTop - y0 - 1.28, 0.035, x,
      y0 + 1.18 + (wallTop - y0 - 1.28) / 2, backZ + 0.1, { tile: 0.8 });
  }
  for (const z of [-d / 2 + 1.0, -d / 2 + 2.7, d / 2 - 2.7, d / 2 - 1.0]) {
    for (const sx of [-1, 1]) {
      B.box("woodDark", 0.035, wallTop - y0 - 1.28, 0.07, sx * (w / 2 - 0.1),
        y0 + 1.18 + (wallTop - y0 - 1.28) / 2, z, { tile: 0.8 });
    }
  }

  // Room-side plaster and a timber dado on the remaining walls close the
  // seams between the structural posts, wainscot and upper-floor slab.
  for (const sx of [-1, 1]) {
    B.box("plasterInterior", 0.02, wallTop - y0 - 0.08, d - 0.2,
      sx * (w / 2 - 0.1), (wallTop + y0) / 2, 0, { tile: 2 });
  }
  for (const sx of [-1, 1]) {
    const cx = sx * (doorW / 2 + sideW / 2);
    B.box("plasterInterior", sideW - 0.16, wallTop - y0 - 1.18, 0.02,
      cx, (y0 + 1.18 + wallTop) / 2, frontZ - 0.085, { tile: 2 });
    B.box("woodDark", sideW - 0.04, 0.06, 0.07,
      cx, y0 + 1.17, frontZ - 0.075, { tile: 0.8 });
  }
  B.box("woodDark", w - 0.24, 0.08, 0.05, 0, y0 + 0.04, backZ + 0.095, { tile: 0.8 });
  for (const sx of [-1, 1]) {
    B.box("woodDark", 0.05, 0.08, d - 0.24, sx * (w / 2 - 0.095), y0 + 0.04, 0, { tile: 0.8 });
    B.box("woodDark", sideW - 0.02, 0.08, 0.05, sx * (doorW / 2 + sideW / 2),
      y0 + 0.04, frontZ - 0.095, { tile: 0.7 });
  }

  // rug + extra floor cushions
  B.box("cloth", 2.7, 0.03, 1.9, 0, y0 + 0.05, 0.2, { tile: 1.2 });
  B.box("gold", 2.74, 0.015, 0.04, 0, y0 + 0.065, -0.74, { tile: 0 });
  B.box("gold", 2.74, 0.015, 0.04, 0, y0 + 0.065, 1.14, { tile: 0 });
  for (const [x, z] of [[0, -0.5], [0, 0.9]]) {
    B.box("cloth", 0.55, 0.08, 0.55, x, y0 + 0.085, z, { tile: 0.8 });
  }
  // Stone genkan strip inside the door hides the exposed timber floor and
  // gives the entrance a believable shoe-changing threshold.
  B.box("stoneDark", 3.0, 0.035, 0.86, 0, y0 + 0.04, frontZ - 0.53, { tile: 1.0 });
  B.box("woodDark", 3.05, 0.045, 0.08, 0, y0 + 0.045, frontZ - 0.97, { tile: 0 });

  // Low shoe cabinet beside the entrance, with a ceramic bowl on top.
  {
    const cx = -2.3;
    const cz = frontZ - 0.29;
    B.box("woodDark", 1.25, 0.52, 0.34, cx, y0 + 0.26, cz, { tile: 0.8 });
    B.box("woodFloor", 1.29, 0.045, 0.38, cx, y0 + 0.545, cz, { tile: 0.7 });
    for (const dx of [-0.31, 0.31]) {
      B.box("wood", 0.58, 0.38, 0.02, cx + dx, y0 + 0.27, cz + 0.18, { tile: 0.6 });
      B.box("gold", 0.03, 0.03, 0.03, cx + dx, y0 + 0.32, cz + 0.195, { tile: 0 });
    }
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.07, 12), M.ceramic);
    bowl.position.set(cx - 0.32, y0 + 0.605, cz);
    bowl.castShadow = true;
    group.add(bowl);
  }
  // A second potted bamboo and a narrow scroll keep the front-left wall from
  // reading as an empty dark plane.
  {
    const plant = makePottedBamboo(M, 0.78);
    plant.position.set(-w / 2 + 0.48, y0, 2.55);
    group.add(plant);
    const sideScroll = new THREE.Mesh(
      new THREE.PlaneGeometry(0.56, 1.08),
      new THREE.MeshStandardMaterial({ map: makeCalligraphy("风", "竹影入帘"), roughness: 0.9 }),
    );
    B.box("woodDark", 0.03, 1.18, 0.62, -w / 2 + 0.12, 2.02, 1.75, { tile: 0 });
    sideScroll.position.set(-w / 2 + 0.145, 2.02, 1.75);
    sideScroll.rotation.y = Math.PI / 2;
    group.add(sideScroll);
    B.box("woodDark", 0.06, 0.05, 0.58, -w / 2 + 0.13, 2.58, 1.75, { tile: 0 });
    B.box("woodDark", 0.06, 0.05, 0.58, -w / 2 + 0.13, 1.46, 1.75, { tile: 0 });
  }
  // low cabinet on the right back wall
  B.box("woodDark", 1.05, 0.55, 0.42, w / 2 - 0.8, y0 + 0.28, backZ + 0.35, { tile: 0.8 });
  B.box("gold", 1.1, 0.03, 0.45, w / 2 - 0.8, y0 + 0.57, backZ + 0.35, { tile: 0 });
  for (const x of [w / 2 - 1.1, w / 2 - 0.5]) {
    const vaseJar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.2, 10), M.ceramic);
    vaseJar.position.set(x, y0 + 0.68, backZ + 0.35);
    vaseJar.castShadow = true;
    group.add(vaseJar);
  }
  B.box("silk", 0.18, 0.12, 0.24, w / 2 - 1.45, y0 + 0.66, backZ + 0.35, { tile: 0 });
  // potted bamboo + paper floor lamp
  {
    const plant = makePottedBamboo(M, 0.95);
    plant.position.set(-w / 2 + 0.85, y0, backZ + 0.9);
    group.add(plant);
    const lamp = makePaperLamp(M, { height: 1.3, radius: 0.18 });
    lamp.group.position.set(-w / 2 + 0.85, y0, 1.45);
    group.add(lamp.group);
  }
  // wall shelf with tiny ceramics, braced back to the wall
  B.box("woodDark", 1.0, 0.07, 0.28, -w / 2 + 1.1, y0 + 1.72, backZ + 0.3, { tile: 0.7 });
  for (const x of [-w / 2 + 0.8, -w / 2 + 1.1, -w / 2 + 1.4]) {
    const cupShelf = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.12, 9), M.ceramic);
    cupShelf.position.set(x, y0 + 1.81, backZ + 0.3);
    cupShelf.castShadow = true;
    group.add(cupShelf);
  }
  for (const x of [-w / 2 + 0.76, -w / 2 + 1.44]) {
    B.box("woodDark", 0.04, 0.2, 0.3, x, y0 + 1.63, backZ + 0.22, { tile: 0 });
  }
  // Ceiling lining closes the bright slab seams above the 1F beams.
  B.box("ceiling", w - 0.15, 0.025, d - 0.15, 0, wallTop - 0.205, 0, { tile: 1.1 });
  {
    // Four soft ceiling washes spread the lantern bounce across the whole
    // underside of the floor slab; the houses are rotated, so lights need to
    // spread on both local axes or one half of the ceiling stays black.
    for (const [fx, fz] of [[-1.7, -1.4], [1.7, -1.4], [-1.7, 1.4], [1.7, 1.4]]) {
      const hallFill = new THREE.PointLight(0xffd2a0, 3.4, 6.0, 1.25);
      hallFill.position.set(fx, wallTop - 0.5, fz);
      group.add(hallFill);
    }
  }
  // ceiling beams: cross beams plus two lengthwise binders
  for (const z of [-1.6, 0, 1.6]) {
    B.box("ceilingDark", w - 0.3, 0.12, 0.12, 0, wallTop - 0.24, z, { tile: 1 });
  }
  for (const x of [-2.5, -0.15, 1.65]) {
    B.box("ceilingDark", 0.1, 0.1, d - 0.34, x, wallTop - 0.23, 0, { tile: 1 });
  }
  // cornice hides the join between the plaster walls and the floor slab
  for (const [cx, cz, cw, cd] of [
    [0, backZ + 0.085, w - 0.18, 0.05],
    [0, frontZ - 0.085, w - 0.18, 0.05],
    [-(w / 2 - 0.085), 0, 0.05, d - 0.18],
    [w / 2 - 0.085, 0, 0.05, d - 0.18],
  ]) {
    B.box("woodDark", cw, 0.07, cd, cx, wallTop - 0.18, cz, { tile: 0.9 });
  }

  // hanging scroll
  const scroll = new THREE.Mesh(
    new THREE.PlaneGeometry(0.72, 1.44),
    new THREE.MeshStandardMaterial({ map: makeCalligraphy("静", "竹影入帘"), roughness: 0.9 }),
  );
  B.box("woodDark", 0.9, 1.6, 0.03, 0, 2.1, backZ + 0.19, { tile: 0 });
  scroll.position.set(0, 2.1, backZ + 0.22);
  group.add(scroll);
  B.box("woodDark", 0.84, 0.05, 0.06, 0, 2.85, backZ + 0.23, { tile: 0 });
  B.box("woodDark", 0.84, 0.05, 0.06, 0, 1.38, backZ + 0.23, { tile: 0 });

  // hanging lantern
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xf2e4c2, emissive: new THREE.Color(0xffb46a), emissiveIntensity: 0.6,
    roughness: 0.9, side: THREE.DoubleSide,
  });
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.45, 24, 1, true), lanternMat);
  markDynamic(lantern);
  lantern.position.set(-w / 2 + 0.9, 2.35, 0.2);
  group.add(lantern);
  const lanternLight = new THREE.PointLight(0xffb066, 1.8, 8, 2);
  lanternLight.position.copy(lantern.position);
  group.add(lanternLight);
  const lanternDiffuser = new THREE.Mesh(new THREE.CircleGeometry(0.19, 20), lanternMat);
  lanternDiffuser.rotation.x = Math.PI / 2;
  lanternDiffuser.position.set(lantern.position.x, lantern.position.y - 0.22, lantern.position.z);
  group.add(lanternDiffuser);

  // second floor room
  for (let ix = 0; ix < 2; ix++) {
    for (const z of [-1.82, -0.9, 0.02, 0.94, 1.86]) {
      const x = -w / 2 + 1.8 + ix * (matL + 0.02);
      B.box("tatami", matL, 0.04, matW, x, wallTop + 0.02, z, { tile: 0.9 });
      B.box("tatamiBorder", matL + 0.02, 0.045, 0.03, x, wallTop + 0.022, z - matW / 2, { tile: 0 });
      B.box("tatamiBorder", matL + 0.02, 0.045, 0.03, x, wallTop + 0.022, z + matW / 2, { tile: 0 });
    }
  }
  // chest
  const chest = new THREE.Group();
  chest.position.set(-w / 2 + 1.2, wallTop + 0.03, d / 2 - 1.2);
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
  markDynamic(lid);
  chest.add(lid);
  group.add(chest);
  B.collider(1.0, 0.55, 0.62, chest.position.x, chest.position.y + 0.275, chest.position.z);

  // upper room: ceiling, futon, side table and a soft lamp
  B.box("wood", w + 0.04, 0.06, d + 0.04, 0, secondTop - 0.14, 0, { tile: 1.3 });
  B.box("ceiling", w - 0.15, 0.025, d - 0.15, 0, secondTop - 0.225, 0, { tile: 1.1 });
  B.colliders.push({ x: 0, y: secondTop - 0.11, z: 0, w: w - 0.1, h: 0.05, d: d - 0.1, ry: 0, solid: false, walkable: false, ceiling: true });
  for (const z of [-1.6, 0, 1.6]) {
    B.box("ceilingDark", w - 0.3, 0.12, 0.12, 0, secondTop - 0.26, z, { tile: 1 });
  }
  for (const sx of [-1, 1]) {
    B.box("woodDark", 0.06, 0.18, d, sx * (w / 2 - 0.08), secondTop - 0.18, 0, { tile: 0.8 });
  }
  B.box("woodDark", w, 0.18, 0.06, 0, secondTop - 0.18, backZ + 0.08, { tile: 0.8 });
  // futon on the left rear side
  B.box("cloth", 1.7, 0.16, 2.1, -w / 2 + 1.35, wallTop + 0.10, -d / 2 + 1.8, { tile: 1.0 });
  B.box("linen", 1.58, 0.08, 1.4, -w / 2 + 1.35, wallTop + 0.21, -d / 2 + 1.55, { tile: 0.9 });
  B.box("silk", 1.58, 0.1, 0.34, -w / 2 + 1.35, wallTop + 0.24, -d / 2 + 2.0, { tile: 0.9 });
  B.box("paper", 0.55, 0.12, 0.32, -w / 2 + 1.35, wallTop + 0.24, -d / 2 + 0.78, { tile: 0.6 });
  // low side table next to the futon
  B.box("woodFloor", 0.62, 0.07, 0.46, -w / 2 + 2.95, wallTop + 0.38, -d / 2 + 1.6, { tile: 0.6 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    B.box("woodDark", 0.06, 0.36, 0.06, sx * 0.22 - w / 2 + 2.95, wallTop + 0.18, sz * 0.14 - d / 2 + 1.6, { tile: 0.5 });
  }
  // a folded robe and a book on the table
  B.box("silk", 0.34, 0.05, 0.26, -w / 2 + 2.95, wallTop + 0.44, -d / 2 + 1.55, { tile: 0 });
  B.box("paper", 0.24, 0.04, 0.17, -w / 2 + 2.95, wallTop + 0.43, -d / 2 + 1.78, { tile: 0 });
  // upper wall scroll + low shelf
  const upperScroll = makeWallScroll(M, "眠", "竹风入梦", 0.62, 1.24);
  B.box("woodDark", 0.8, 1.4, 0.03, 0, wallTop + 1.72, backZ + 0.19, { tile: 0 });
  upperScroll.position.set(0, wallTop + 1.72, backZ + 0.22);
  group.add(upperScroll);
  // Narrow open shelf (the old solid block hid its own contents).
  {
    const sx = -w / 2 + 0.36;
    const sz = 2.0;
    for (const y of [0.02, 0.37, 0.72, 1.07]) {
      B.box("woodDark", 0.42, 0.035, 0.32, sx, wallTop + y, sz, { tile: 0.5 });
    }
    for (const dz of [-0.15, 0.15]) {
      B.box("woodDark", 0.42, 1.08, 0.035, sx, wallTop + 0.54, sz + dz, { tile: 0.6 });
    }
    B.box("silk", 0.26, 0.06, 0.18, sx, wallTop + 0.075, sz + 0.02, { tile: 0 });
    B.box("linen", 0.26, 0.06, 0.18, sx, wallTop + 0.425, sz - 0.02, { tile: 0 });
    B.box("silk", 0.24, 0.06, 0.16, sx, wallTop + 0.775, sz + 0.01, { tile: 0 });
    for (const [dz, h] of [[-0.07, 0.11], [0.06, 0.15]]) {
      const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, h, 9), M.ceramic);
      jar.position.set(sx - 0.08, wallTop + 0.04 + h / 2, sz + dz);
      group.add(jar);
    }
    const topJar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.17, 10), M.ceramic);
    topJar.position.set(sx, wallTop + 1.19, sz);
    group.add(topJar);
  }
  // Back-wall shoji window on the right of the scroll.
  {
    const bx = 1.9;
    const by = wallTop + 1.42;
    const bz = backZ + 0.09;
    B.box("paper", 1.55, 0.88, 0.02, bx, by, bz, { tile: 0 });
    for (const x of [bx - 0.78, bx - 0.26, bx + 0.26, bx + 0.78]) {
      B.box("woodDark", 0.04, 0.95, 0.04, x, by, bz + 0.03, { tile: 0 });
    }
    for (const y of [by - 0.47, by, by + 0.47]) {
      B.box("woodDark", 1.63, 0.04, 0.04, bx, y, bz + 0.03, { tile: 0 });
    }
  }
  // Ceiling lantern above the room centre.
  {
    const shadeMat = new THREE.MeshStandardMaterial({
      color: 0xf2e4c2, emissive: new THREE.Color(0xffb46a), emissiveIntensity: 0.75,
      roughness: 0.9, side: THREE.DoubleSide,
    });
    const lx = w / 2 - 1.2;
    const lz = -1.8;
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.32, 24, 1, true), shadeMat);
    shade.position.set(lx, secondTop - 0.4, lz);
    group.add(shade);
    B.box("gold", 0.23, 0.03, 0.23, lx, secondTop - 0.22, lz, { tile: 0 });
    B.box("gold", 0.23, 0.03, 0.23, lx, secondTop - 0.58, lz, { tile: 0 });
    const diffuser = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12), shadeMat);
    diffuser.rotation.x = Math.PI / 2;
    diffuser.position.set(lx, secondTop - 0.56, lz);
    group.add(diffuser);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 4), M.woodDark);
    cord.position.set(lx, secondTop - 0.16, lz);
    group.add(cord);
    const ceilLight = new THREE.PointLight(0xffb066, 1.7, 6.5, 1.4);
    ceilLight.position.copy(shade.position);
    group.add(ceilLight);
    // Ceiling washes: close to the boards, wide enough to read the whole
    // ceiling rather than a single bright spot around the shade.
    for (const [fx, fz] of [[-1.6, -1.3], [1.6, -1.3], [-1.6, 1.3], [1.6, 1.3]]) {
      const centreFill = new THREE.PointLight(0xffd2a0, 3.2, 6.0, 1.25);
      centreFill.position.set(fx, secondTop - 0.5, fz);
      group.add(centreFill);
    }
  }
  // paper lamp with a small warm point light
  {
    const lamp = makePaperLamp(M, { height: 1.3, radius: 0.19, light: true });
    lamp.group.position.set(-w / 2 + 0.9, wallTop + 0.02, 2.35);
    group.add(lamp.group);
  }
  // rug near the window
  B.box("cloth", 2.3, 0.03, 1.5, 0, wallTop + 0.02, 0.9, { tile: 1.2 });
  B.box("gold", 2.34, 0.015, 0.04, 0, wallTop + 0.035, 0.17, { tile: 0 });
  B.box("gold", 2.34, 0.015, 0.04, 0, wallTop + 0.035, 1.63, { tile: 0 });
  // Low writing desk under the side window, with paper, inkstone and brush.
  B.box("woodFloor", 0.52, 0.06, 1.3, -w / 2 + 0.33, wallTop + 0.35, 0.9, { tile: 0.6 });
  for (const [lx, lz] of [[-3.58, 0.32], [-3.16, 0.32], [-3.58, 1.48], [-3.16, 1.48]]) {
    B.box("woodDark", 0.06, 0.32, 0.06, lx, wallTop + 0.16, lz, { tile: 0.5 });
  }
  B.box("paper", 0.32, 0.03, 0.46, -3.35, wallTop + 0.395, 0.82, { tile: 0.4 });
  B.box("blackWood", 0.13, 0.035, 0.09, -3.2, wallTop + 0.4, 0.68, { tile: 0 });
  B.box("silk", 0.24, 0.05, 0.16, -3.4, wallTop + 0.405, 1.36, { tile: 0 });
  const brush = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.26, 5), M.woodDark);
  brush.position.set(-3.16, wallTop + 0.43, 0.98);
  brush.rotation.z = 0.5;
  group.add(brush);
  const waterPot = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.08, 10), M.ceramic);
  waterPot.position.set(-3.18, wallTop + 0.42, 1.22);
  group.add(waterPot);
  // stool in front of the desk
  B.box("woodDark", 0.34, 0.05, 0.34, -2.98, wallTop + 0.31, 0.9, { tile: 0.5 });
  for (const [sx2, sz2] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    B.box("woodDark", 0.045, 0.28, 0.045, -2.98 + sx2 * 0.13, wallTop + 0.14, 0.9 + sz2 * 0.13, { tile: 0.4 });
  }
  B.box("cloth", 0.3, 0.05, 0.3, -2.98, wallTop + 0.36, 0.9, { tile: 0.5 });
  // Tea table and two cushions in the centre of the rug.
  B.box("lacquer", 0.9, 0.06, 0.64, -0.15, wallTop + 0.32, 0.9, { tile: 0.6 });
  for (const [sx2, sz2] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    B.box("woodDark", 0.055, 0.28, 0.055, -0.15 + sx2 * 0.36, wallTop + 0.14, 0.9 + sz2 * 0.22, { tile: 0 });
  }
  for (const cz of [0.25, 1.55]) {
    B.box("cloth", 0.5, 0.08, 0.5, -0.15, wallTop + 0.06, cz, { tile: 0.6 });
  }
  const upperPot = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 10), M.ceramic);
  upperPot.scale.set(1, 0.72, 1);
  upperPot.position.set(-0.15, wallTop + 0.435, 0.9);
  group.add(upperPot);
  for (const dx of [-0.18, 0.18]) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.03, 0.055, 10), M.ceramic);
    cup.position.set(-0.15 + dx, wallTop + 0.38, 0.72);
    group.add(cup);
  }
  // Low headboard console tucked behind the futon.
  B.box("woodDark", 1.55, 0.42, 0.28, -w / 2 + 1.35, wallTop + 0.21, -d / 2 + 0.24, { tile: 0.7 });
  B.box("woodFloor", 1.6, 0.04, 0.32, -w / 2 + 1.35, wallTop + 0.43, -d / 2 + 0.24, { tile: 0.6 });
  for (const dx of [-0.45, 0, 0.45]) {
    B.box("gold", 0.03, 0.03, 0.03, -w / 2 + 1.35 + dx, wallTop + 0.31, -d / 2 + 0.39, { tile: 0 });
  }
  B.box("linen", 0.45, 0.06, 0.22, -w / 2 + 1.55, wallTop + 0.49, -d / 2 + 0.24, { tile: 0 });
  B.box("silk", 0.28, 0.05, 0.18, -w / 2 + 2.05, wallTop + 0.49, -d / 2 + 0.24, { tile: 0 });

  // upper-room inner plaster + wainscoting
  B.box("plasterInterior", w - 0.16, secondTop - wallTop - 0.02, 0.02, 0, (secondTop + wallTop) / 2, backZ + 0.1, { tile: 2 });
  B.box("woodDark", w - 0.12, 1.0, 0.05, 0, wallTop + 0.52, backZ + 0.12, { tile: 1.4 });
  for (const sx of [-1, 1]) {
    B.box("plasterInterior", 0.02, secondTop - wallTop - 0.08, d - 0.2,
      sx * (w / 2 - 0.1), (secondTop + wallTop) / 2, 0, { tile: 2 });
    B.box("woodDark", 0.05, 1.0, d - 0.12, sx * (w / 2 - 0.09), wallTop + 0.52, 0, { tile: 1.4 });
    B.box("woodDark", 0.09, 0.05, d - 0.12, sx * (w / 2 - 0.1), wallTop + 1.03, 0, { tile: 0 });
    B.box("woodDark", 0.05, 0.08, d - 0.24, sx * (w / 2 - 0.095), wallTop + 0.04, 0, { tile: 0.8 });
    const cx = sx * (d2W / 2 + side2 / 2);
    B.box("plasterInterior", side2 - 0.16, secondTop - wallTop - 1.12, 0.02,
      cx, (wallTop + 1.12 + secondTop) / 2, frontZ - 0.085, { tile: 2 });
    B.box("woodDark", side2 - 0.04, 0.06, 0.07, cx, wallTop + 1.11, frontZ - 0.075, { tile: 0.8 });
  }
  // cornice and a paired centre binder close the ceiling/wall seam
  for (const [cx, cz, cw, cd] of [
    [0, backZ + 0.085, w - 0.18, 0.05],
    [0, frontZ - 0.085, w - 0.18, 0.05],
    [-(w / 2 - 0.085), 0, 0.05, d - 0.18],
    [w / 2 - 0.085, 0, 0.05, d - 0.18],
  ]) {
    B.box("woodDark", cw, 0.07, cd, cx, secondTop - 0.19, cz, { tile: 0.9 });
  }
  B.box("woodDark", w - 0.3, 0.1, 0.1, 0, secondTop - 0.25, -2.25, { tile: 0.9 });
  B.box("woodDark", w - 0.3, 0.1, 0.1, 0, secondTop - 0.25, 2.25, { tile: 0.9 });

  /* build merged house */
  B.build(group);
  mergeStaticMeshes(group);

  /* ---------------- interaction anchors ---------------- */
  const local = (x, y, z) => new THREE.Vector3(x, y, z);
  const items = [];
  const state = { doorOpen: false, door2Open: false, lit: true, chestOpen: false };

  const doorItem = {
    id: "door",
    ignoreCollider: doorSets[0]?.col,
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
    ignoreCollider: doorSets[1]?.col,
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
      lanternMat.emissiveIntensity = state.lit ? 0.7 : 0.05;
      lanternLight.intensity = state.lit ? 2.4 : 0;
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
    local: local(-w / 2 + 1.2, wallTop + 0.6, d / 2 - 1.2),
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
  B.box("stone", W + 0.9, 0.32, D + 0.9, 0, 0.16, 0, { tile: 1.3, collider: { walkable: true } });
  B.box("stoneDark", W - 0.2, 0.06, D - 0.2, 0, y0 - 0.02, 0, { tile: 1.2 });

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

  // Ground-floor side railings make the undercroft read as a purposeful
  // open storey instead of an empty gap between stilts. Front/back stay open.
  for (const sx of [-1, 1]) {
    const rx = sx * (W / 2 - 0.3);
    B.box("woodDark", 0.1, 0.08, D - 1.2, rx, y0 + 0.12, 0, { tile: 1 });
    B.box("woodDark", 0.1, 0.08, D - 1.2, rx, y0 + 1.2, 0, { tile: 1 });
    B.box("woodDark", 0.1, 0.08, D - 1.2, rx, y0 + 2.55, 0, { tile: 1 });
    B.box("stoneDark", 0.28, 1.0, D - 1.4, sx * (W / 2 - 0.36), y0 + 0.5, 0, { tile: 1.1 });
    B.box("woodDark", 0.02, 1.05, D - 1.4, sx * (W / 2 - 0.38), y0 + 0.72, 0, { tile: 1.0 });
    for (let i = 0; i < 9; i++) {
      const z = -2.55 + i * 0.64;
      B.box("woodDark", 0.07, 2.5, 0.07, rx, y0 + 1.35, z, { tile: 0.7 });
    }
    B.collider(0.12, 2.6, D - 1.2, rx, y0 + 1.35, 0);
  }
  // Exposed joists under the 2F floor and a timber lattice screen across the
  // rear half, so the undercroft reads as a storeroom/veranda rather than an
  // empty parking deck.
  for (const z of [-2.35, -1.2, -0.05, 1.1, 2.25]) {
    B.box("woodDark", W - 0.25, 0.14, 0.12, 0, y1 - 0.26, z, { tile: 0.9 });
  }
  {
    const bz = backZ + 0.1;
    const bw = W - 1.5;
    B.box("stoneDark", bw, 1.0, 0.28, 0, y0 + 0.5, bz + 0.15, { tile: 1.1 });
    B.box("woodDark", bw, 0.1, 0.1, 0, y0 + 0.22, bz, { tile: 0.9 });
    B.box("woodDark", bw, 0.1, 0.1, 0, y0 + 2.55, bz, { tile: 0.9 });
    for (let i = 0; i <= 10; i++) {
      const x = -bw / 2 + (bw / 10) * i;
      B.box("woodDark", 0.07, 2.45, 0.07, x, y0 + 1.4, bz, { tile: 0.8 });
    }
    B.collider(bw, 2.6, 0.12, 0, y0 + 1.35, bz);
  }

  /* upper floor */
  B.box("woodFloor", W, 0.18, D, 0, y1 - 0.09, 0, { tile: 1.2, collider: { walkable: true } });
  const balD = 1.1;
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

  // Side rails close the balcony; invisible colliders stop the player from
  // walking off the drop. There is deliberately no rail across the front:
  // the side stair arrives there, and the mid-room gallery railing closes the
  // inner edge instead.
  for (const sx of [-1, 1]) {
    B.box("woodDark", 0.09, 0.09, balD, sx * (W / 2), y1 + 0.95, frontZ + balD / 2, { tile: 1 });
    B.box("woodDark", 0.07, 0.95, 0.07, sx * (W / 2), y1 + 0.475, frontZ + 0.22, { tile: 1 });
    B.box("woodDark", 0.07, 0.95, 0.07, sx * (W / 2), y1 + 0.475, frontZ + balD - 0.06, { tile: 1 });
  }
  B.collider(0.12, 1.0, balD, -W / 2, y1 + 0.5, frontZ + balD / 2);
  B.collider(0.12, 1.0, balD, W / 2, y1 + 0.5, frontZ + balD / 2);
  // Close the side gap above the balcony rails with shoji panels; this makes
  // the 1.1 m bridge read as a covered gallery connecting both roof volumes.
  for (const sx of [-1, 1]) {
    const gx = sx * (W / 2);
    B.box("paper", 0.02, 1.5, 1.0, gx, y1 + 1.35, frontZ + balD / 2, { tile: 0 });
    const barX = gx + sx * 0.035;
    for (const z of [frontZ + 0.14, frontZ + balD / 2, frontZ + balD - 0.14]) {
      B.box("woodDark", 0.05, 1.64, 0.05, barX, y1 + 1.35, z, { tile: 0 });
    }
    for (const gy of [y1 + 0.72, y1 + 1.35, y1 + 1.98]) {
      B.box("woodDark", 0.05, 0.045, 1.04, barX, gy, frontZ + balD / 2, { tile: 0 });
    }
    B.box("woodDark", 0.12, 0.1, balD, gx, y1 + 2.18, frontZ + balD / 2, { tile: 0.8 });
    B.collider(0.12, 2.2, balD, gx, y1 + 1.1, frontZ + balD / 2);
  }
  B.box("woodDark", W, 0.13, 0.08, 0, y1 - 0.16, frontZ + balD, { tile: 0.9 });
  B.box("gold", W + 0.04, 0.03, 0.1, 0, y1 - 0.09, frontZ + balD, { tile: 0 });

  /* one roof over the whole pavilion */
  const backEaveZ = backZ - 1.05;
  const frontEaveZ = 7.1 + 0.55;
  const ridgeZ = (backEaveZ + frontEaveZ) / 2;
  const roofDepth = frontEaveZ - backEaveZ;
  const eaveY = 5.55;
  const roofRise = 1.35;
  const halfRoof = roofDepth / 2;
  const roofAngle = Math.atan2(roofRise, halfRoof);
  const roofSlope = Math.hypot(halfRoof, roofRise) + 0.15;
  for (const s of [-1, 1]) {
    B.box("roof", W + 2.2, 0.16, roofSlope, 0, eaveY + roofRise / 2, ridgeZ + s * halfRoof / 2, {
      rx: s * roofAngle, tile: 1.1,
    });
  }
  B.box("gold", W + 2.3, 0.16, 0.32, 0, eaveY + roofRise + 0.02, ridgeZ, { tile: 0 });
  B.gableAt("plaster", roofDepth, roofRise, T, -W / 2 + T / 2, eaveY, ridgeZ);
  B.gableAt("plaster", roofDepth, roofRise, T, W / 2 - T / 2, eaveY, ridgeZ);
  for (let i = 0; i < 12; i++) {
    const x = -W / 2 + (W / 11) * i;
    B.box("woodDark", 0.08, 0.09, roofDepth + 0.2, x, eaveY - 0.08, ridgeZ, { tile: 1 });
  }
  for (const sz of [-1, 1]) {
    const z = sz < 0 ? backEaveZ : frontEaveZ;
    B.box("woodDark", W + 2.25, 0.14, 0.1, 0, eaveY - 0.02, z, { tile: 1 });
  }
  // Gold end caps sit on the ridge ends, not floating above the eaves.
  for (const sx of [-1, 1]) {
    B.box("gold", 0.32, 0.16, 0.36, sx * (W / 2 + 1.13), eaveY + roofRise + 0.02, ridgeZ, { tile: 0 });
  }
  // Heavy bargeboards frame the two big plaster gables.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      B.box("woodDark", 0.1, 0.2, roofSlope,
        sx * (W / 2 + 0.04), eaveY + roofRise / 2, ridgeZ + sz * halfRoof / 2,
        { rx: sz * roofAngle, tile: 0.8 });
    }
  }
  // Small lattice vents break up the two very large plaster gable ends.
  for (const sx of [-1, 1]) {
    const gx = sx * (W / 2 + 0.02);
    B.box("paper", 0.02, 0.62, 0.95, gx, 6.25, ridgeZ, { tile: 0 });
    for (const dz of [-0.42, -0.14, 0.14, 0.42]) {
      B.box("woodDark", 0.05, 0.7, 0.045, gx + sx * 0.02, 6.25, ridgeZ + dz, { tile: 0 });
    }
    for (const dy of [-0.25, 0, 0.25]) {
      B.box("woodDark", 0.05, 0.045, 1.0, gx + sx * 0.02, 6.25 + dy, ridgeZ, { tile: 0 });
    }
  }

  /* 2F interior */
  for (let ix = 0; ix < 3; ix++) {
    for (const z of [-1.92, -1.0, -0.08, 0.84, 1.76]) {
      const x = -W / 2 + 1.7 + ix * 1.82;
      B.box("tatami", 1.8, 0.04, 0.9, x, y1 + 0.02, z, { tile: 0.9 });
      B.box("tatamiBorder", 1.82, 0.045, 0.03, x, y1 + 0.022, z - 0.45, { tile: 0 });
      B.box("tatamiBorder", 1.82, 0.045, 0.03, x, y1 + 0.022, z + 0.45, { tile: 0 });
    }
  }
  B.box("woodDark", 1.1, 0.32, 0.7, 0, y1 + 0.16, 0.1, { tile: 0.8 });
  B.box("gold", 1.16, 0.03, 0.76, 0, y1 + 0.33, 0.1, { tile: 0 });
  B.box("woodFloor", 1.08, 0.025, 0.68, 0, y1 + 0.35, 0.1, { tile: 0.7 });
  {
    const tableLamp = makePaperLamp(M, { height: 0.45, radius: 0.09, light: true });
    tableLamp.group.position.set(0, y1 + 0.39, 0.1);
    group.add(tableLamp.group);
  }

  // Ceiling: close the roof cavity with a warm timber ceiling and beams.
  B.box("ceiling", W - 0.12, 0.03, D - 0.12, 0, y2 - 0.22, 0, { tile: 1.2 });
  // Frieze boards close the light slit between the flat ceiling and the wall
  // tops; otherwise the low sun draws hard white stripes across the room.
  for (const [fx, fz, fw, fd] of [
    [0, backZ + 0.1, W - 0.12, 0.12],
    [0, frontZ - 0.1, W - 0.12, 0.12],
    [-W / 2 + 0.1, 0, 0.12, D - 0.12],
    [W / 2 - 0.1, 0, 0.12, D - 0.12],
  ]) {
    B.box("woodDark", fw, 0.24, fd, fx, y2 - 0.08, fz, { tile: 0.8 });
  }
  B.colliders.push({ x: 0, y: y2 - 0.17, z: 0, w: W - 0.1, h: 0.06, d: D - 0.1, ry: 0, solid: false, walkable: false, ceiling: true });
  for (const z of [-2.3, -0.75, 0.75, 2.3]) {
    B.box("ceiling", W - 0.24, 0.14, 0.12, 0, y2 - 0.27, z, { tile: 0.8 });
  }
  for (const sx of [-1, 1]) {
    B.box("ceiling", 0.14, 0.14, D - 0.2, sx * (W / 2 - 0.14), y2 - 0.27, 0, { tile: 0.8 });
  }
  for (const [x, z, bw, bd] of [
    [0, -D / 2 + 0.08, W, 0.08], [0, D / 2 - 0.08, W, 0.08],
    [-W / 2 + 0.08, 0, 0.08, D], [W / 2 - 0.08, 0, 0.08, D],
  ]) {
    B.box("ceiling", bw, 0.24, bd, x, y2 - 0.22, z, { tile: 0.8 });
  }
  // Wainscoting and battens so the upper room matches the mid-level room.
  B.box("woodDark", W - 0.3, 1.0, 0.06, 0, y1 + 0.5, backZ + 0.1, { tile: 1.2 });
  B.box("woodDark", W - 0.3, 0.06, 0.1, 0, y1 + 1.02, backZ + 0.12, { tile: 0 });
  for (const sx of [-1, 1]) {
    B.box("woodDark", 0.06, 1.0, D - 0.3, sx * (W / 2 - 0.1), y1 + 0.5, 0, { tile: 1.2 });
    B.box("woodDark", 0.1, 0.06, D - 0.3, sx * (W / 2 - 0.12), y1 + 1.02, 0, { tile: 0 });
    B.box("woodDark", (W - 2.0) / 2 - 0.1, 1.0, 0.06, sx * 2.65, y1 + 0.5, frontZ - 0.1, { tile: 1.2 });
    B.box("woodDark", (W - 2.0) / 2 - 0.1, 0.06, 0.1, sx * 2.65, y1 + 1.02, frontZ - 0.12, { tile: 0 });
  }
  for (const x of [-3.35, -1.9, 1.9, 3.35]) {
    B.box("woodDark", 0.07, y2 - y1 - 1.24, 0.035, x, y1 + 1.15 + (y2 - y1 - 1.24) / 2, backZ + 0.09, { tile: 0.8 });
  }
  for (const z of [-1.75, 1.75]) {
    for (const sx of [-1, 1]) {
      B.box("woodDark", 0.035, y2 - y1 - 1.24, 0.07, sx * (W / 2 - 0.09), y1 + 1.15 + (y2 - y1 - 1.24) / 2, z, { tile: 0.8 });
    }
  }

  // Front-wall shoji windows either side of the balcony door.
  for (const sx of [-1, 1]) {
    B.box("paper", 1.45, 0.95, 0.02, sx * 2.35, y1 + 1.5, frontZ + 0.085, { tile: 0 });
    for (const dx of [-0.75, -0.25, 0.25, 0.75]) {
      B.box("woodDark", 0.045, 1.03, 0.045, sx * 2.35 + dx, y1 + 1.5, frontZ + 0.105, { tile: 0 });
    }
    for (const dy of [-0.51, 0, 0.51]) {
      B.box("woodDark", 1.55, 0.045, 0.045, sx * 2.35, y1 + 1.5 + dy, frontZ + 0.105, { tile: 0 });
    }
  }
  // Side-wall shoji windows bring a second source of daylight into the room.
  for (const sx of [-1, 1]) {
    B.box("paper", 0.02, 0.95, 1.55, sx * (W / 2 - 0.08), y1 + 1.55, -1.55, { tile: 0 });
    for (const dz of [-0.8, -0.27, 0.27, 0.8]) {
      B.box("woodDark", 0.045, 1.03, 0.045, sx * (W / 2 - 0.1), y1 + 1.55, -1.55 + dz, { tile: 0 });
    }
    for (const dy of [-0.51, 0, 0.51]) {
      B.box("woodDark", 0.045, 0.045, 1.65, sx * (W / 2 - 0.1), y1 + 1.55 + dy, -1.55, { tile: 0 });
    }
  }

  // Rear and side shoji lights on the 2F block, so the blank gable/back
  // plaster does not read as an unfinished box.
  for (const sx of [-1, 1]) {
    B.box("paper", 1.35, 0.85, 0.02, sx * 2.3, y1 + 1.5, backZ + 0.06, { tile: 0 });
    B.box("woodDark", 1.47, 0.055, 0.07, sx * 2.3, y1 + 1.97, backZ + 0.04, { tile: 0 });
    B.box("woodDark", 1.47, 0.055, 0.07, sx * 2.3, y1 + 1.03, backZ + 0.04, { tile: 0 });
    for (const dx of [-0.67, -0.22, 0.22, 0.67]) {
      B.box("woodDark", 0.045, 0.92, 0.07, sx * 2.3 + dx, y1 + 1.5, backZ + 0.04, { tile: 0 });
    }
    for (const dy of [-0.3, 0, 0.3]) {
      B.box("woodDark", 1.38, 0.04, 0.07, sx * 2.3, y1 + 1.5 + dy, backZ + 0.04, { tile: 0 });
    }
    B.box("paper", 1.35, 0.85, 0.02, sx * 2.3, y1 + 1.5, backZ - 0.09, { tile: 0 });
    B.box("woodDark", 1.47, 0.055, 0.07, sx * 2.3, y1 + 1.97, backZ - 0.11, { tile: 0 });
    B.box("woodDark", 1.47, 0.055, 0.07, sx * 2.3, y1 + 1.03, backZ - 0.11, { tile: 0 });
    for (const dx of [-0.67, -0.22, 0.22, 0.67]) {
      B.box("woodDark", 0.045, 0.92, 0.07, sx * 2.3 + dx, y1 + 1.5, backZ - 0.11, { tile: 0 });
    }
    for (const dy of [-0.3, 0, 0.3]) {
      B.box("woodDark", 1.38, 0.04, 0.07, sx * 2.3, y1 + 1.5 + dy, backZ - 0.11, { tile: 0 });
    }
    B.box("paper", 0.02, 0.95, 1.45, sx * (W / 2 + 0.085), y1 + 1.5, -1.55, { tile: 0 });
    B.box("paper", 0.02, 0.95, 1.45, sx * (W / 2 + 0.085), y1 + 1.5, 1.25, { tile: 0 });
    for (const wz of [-1.55, 1.25]) {
      for (const dz of [-0.72, -0.24, 0.24, 0.72]) {
        B.box("woodDark", 0.05, 1.03, 0.045, sx * (W / 2 + 0.105), y1 + 1.5, wz + dz, { tile: 0 });
      }
      for (const dy of [-0.48, 0, 0.48]) {
        B.box("woodDark", 0.05, 0.045, 1.55, sx * (W / 2 + 0.105), y1 + 1.5 + dy, wz, { tile: 0 });
      }
    }
  }
  for (const x of [-3.45, -1.15, 1.15, 3.45]) {
    B.box("woodDark", 0.07, 2.05, 0.06, x, y1 + 1.25, backZ - 0.07, { tile: 0.8 });
  }
  for (const sx of [-1, 1]) {
    for (const z of [-2.5, -0.4, 1.7]) {
      B.box("woodDark", 0.06, 2.05, 0.07, sx * (W / 2 + 0.09), y1 + 1.25, z, { tile: 0.8 });
    }
  }

  // Vertical battens and a shallow bracket course break up the large
  // plaster bays on the balcony facade.
  for (const sx of [-1, 1]) {
    for (const bx of [1.32, 3.5]) {
      B.box("woodDark", 0.07, 1.95, 0.07, sx * bx, y1 + 1.42, frontZ + 0.11, { tile: 0.8 });
    }
    B.box("woodDark", 2.35, 0.07, 0.07, sx * 2.4, y1 + 2.28, frontZ + 0.11, { tile: 0.8 });
    B.box("woodDark", 0.14, 0.34, 0.14, sx * 4.0, y1 - 0.38, frontZ + 0.16, { tile: 0.7 });
  }

  // Tokonoma on the back wall: low platform, scroll, vase and a branch.
  B.box("woodFloor", 2.5, 0.14, 0.48, 1.45, y1 + 0.07, backZ + 0.28, { tile: 1.1 });
  B.box("gold", 2.54, 0.03, 0.05, 1.45, y1 + 0.15, backZ + 0.5, { tile: 0 });
  B.box("woodDark", 2.45, 0.12, 0.07, 1.45, y1 + 1.72, backZ + 0.1, { tile: 0.9 });
  B.box("woodDark", 0.1, 1.7, 0.08, 0.25, y1 + 0.87, backZ + 0.12, { tile: 0.9 });
  B.box("woodDark", 0.1, 1.7, 0.08, 2.65, y1 + 0.87, backZ + 0.12, { tile: 0.9 });
  {
    const scroll2 = new THREE.Mesh(
      new THREE.PlaneGeometry(0.62, 1.2),
      new THREE.MeshStandardMaterial({ map: makeCalligraphy("远", "云深不知处"), roughness: 0.9 }),
    );
    scroll2.position.set(1.45, y1 + 1.1, backZ + 0.18);
    group.add(scroll2);
    const vase2 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 0.3, 12), M.ceramic);
    vase2.position.set(1.45, y1 + 0.29, backZ + 0.38);
    vase2.castShadow = true;
    group.add(vase2);
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.8, 6), M.woodDark);
    branch.position.set(1.45, y1 + 0.72, backZ + 0.38);
    branch.rotation.z = 0.25;
    group.add(branch);
    const leafMat = M.leaves?.[0] || M.bambooPole;
    for (const [bx, by, bz, rot] of [[1.55, y1 + 0.9, 0.36, 0.7], [1.33, y1 + 0.78, 0.41, -0.6]]) {
      const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.24, 4), leafMat);
      leaf.position.set(bx, by, backZ + bz);
      leaf.rotation.z = rot;
      group.add(leaf);
    }
  }

  // Tea table cushions, tea set, cabinet and a potted bamboo.
  for (const [x, z] of [[-0.9, 0.1], [0.9, 0.1], [0, 0.88], [0, -0.68]]) {
    B.box("silk", 0.55, 0.09, 0.55, x, y1 + 0.045, z, { tile: 0.8 });
    B.box("silk", 0.57, 0.012, 0.57, x, y1 + 0.10, z, { tile: 0.8 });
    B.box("gold", 0.57, 0.008, 0.04, x, y1 + 0.108, z - 0.265, { tile: 0 });
  }
  {
    const pot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), M.ceramic);
    pot.scale.set(1, 0.7, 1);
    pot.position.set(0, y1 + 0.42, 0.1);
    pot.castShadow = true;
    group.add(pot);
    for (const [x, z] of [[-0.23, 0.0], [0.22, 0.05]]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.032, 0.055, 10), M.ceramic);
      cup.position.set(x, y1 + 0.36, z);
      group.add(cup);
    }
  }
  B.box("woodDark", 0.5, 0.78, 1.45, W / 2 - 0.42, y1 + 0.39, 1.55, { tile: 0.8 });
  B.box("gold", 0.54, 0.03, 1.5, W / 2 - 0.42, y1 + 0.8, 1.55, { tile: 0 });
  for (const z of [1.1, 1.55, 2.0]) {
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.16, 9), M.ceramic);
    jar.position.set(W / 2 - 0.42, y1 + 0.9, z);
    group.add(jar);
  }
  {
    const plant2 = makePottedBamboo(M, 1.05);
    plant2.position.set(-W / 2 + 0.8, y1, 2.35);
    group.add(plant2);
  }

  // Hanging lamp in the centre of the room.
  {
    const upperLampMat = new THREE.MeshStandardMaterial({
      color: 0xf6e6c2, emissive: new THREE.Color(0xffb46a), emissiveIntensity: 0.8,
      roughness: 0.9, side: THREE.DoubleSide,
    });
    const lampX = -W / 2 + 1.0;
    const lampZ = -1.9;
    const upperLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.2, 24, 1, true), upperLampMat);
    upperLamp.position.set(lampX, y2 - 0.36, lampZ);
    group.add(upperLamp);
    const upperLight = new THREE.PointLight(0xffb066, 2.8, 10, 1.5);
    upperLight.position.copy(upperLamp.position);
    group.add(upperLight);
    B.box("gold", 0.28, 0.035, 0.28, lampX, y2 - 0.24, lampZ, { tile: 0 });
    B.box("gold", 0.28, 0.035, 0.28, lampX, y2 - 0.48, lampZ, { tile: 0 });
    const diffuser = new THREE.Mesh(new THREE.CircleGeometry(0.19, 12), upperLampMat);
    diffuser.rotation.x = Math.PI / 2;
    diffuser.position.set(lampX, y2 - 0.47, lampZ);
    group.add(diffuser);
    // Keep the centre of the room lit, but do not hang the visible shade in
    // the player's face on the direct door-to-tokonoma line.
    const centreFill = new THREE.PointLight(0xffd2a0, 4.6, 7.5, 1.2);
    centreFill.position.set(0, y2 - 0.48, 0.6);
    group.add(centreFill);
    const frontFill = new THREE.PointLight(0xffd2a0, 3.6, 7, 1.2);
    frontFill.position.set(0, y2 - 0.48, 2.15);
    group.add(frontFill);
    for (const fx of [-2.1, 2.1]) {
      const sideFill = new THREE.PointLight(0xffd2a0, 3.2, 7, 1.2);
      sideFill.position.set(fx, y2 - 0.48, -0.7);
      group.add(sideFill);
    }
  }

  // Floor lamp in the front-left corner, away from the walking line.
  {
    const floorLamp = makePaperLamp(M, { height: 1.25, radius: 0.17, light: true });
    floorLamp.group.position.set(-W / 2 + 0.8, y1, 1.15);
    group.add(floorLamp.group);
  }
  // A warm rear fill keeps the tokonoma/ceiling from going black when the
  // player looks away from the hanging lamp.
  {
    const roomFill = new THREE.PointLight(0xffcf9b, 4.2, 7.5, 1.2);
    roomFill.position.set(0, y2 - 0.48, -2.0);
    group.add(roomFill);
  }

  // Pair of sliding shoji leaves. Both panels close the 2.0 m opening; when
  // opened they stack to the left so the doorway is clear.
  function makePavilionLeaf() {
    const leaf = new THREE.Group();
    const leafPaper = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.86, 0.02), M.paper);
    leaf.add(leafPaper);
    for (const fz of [-0.1, 0.1]) {
      for (const x of [-0.49, 0, 0.49]) {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(0.045, 1.94, 0.045), M.woodDark);
        frame.position.set(x, 0, fz);
        leaf.add(frame);
      }
      for (const y of [-0.95, 0, 0.95]) {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.045, 0.045), M.woodDark);
        frame.position.set(0, y, fz);
        leaf.add(frame);
      }
    }
    markDynamic(leaf);
    return leaf;
  }
  const pavilionDoorLeaf = makePavilionLeaf();
  pavilionDoorLeaf.position.set(-0.51, y1 + 1.0, frontZ - 0.035);
  group.add(pavilionDoorLeaf);
  const pavilionDoorLeafR = makePavilionLeaf();
  pavilionDoorLeafR.position.set(0.51, y1 + 1.0, frontZ + 0.035);
  group.add(pavilionDoorLeafR);
  const pavilionDoorCol = {
    x: 0, y: y1 + 1.0, z: frontZ, w: 2.0, h: 1.86, d: 0.18,
    ry: 0, solid: true, walkable: false, disabled: false,
  };
  B.colliders.push(pavilionDoorCol);
  B.box("woodDark", 2.2, 0.06, 0.24, 0, y1 + 0.03, frontZ + 0.08, { tile: 0.8 });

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
    // A dark riser face gives the stair legible treads from the front.
    B.box("woodDark", lowerW - 0.02, stepH, 0.03, 0, top - stepH / 2, z + lowerRun / 2 - 0.015, { tile: 0.6 });
  }
  {
    const stairLen = lowerRun * 8;
    const stairSlope = Math.atan2(1.6, stairLen);
    for (const sx of [-1, 1]) {
      B.box("woodDark", 0.1, 0.26, Math.hypot(1.6, stairLen),
        sx * (lowerW / 2 + 0.02), 0.8 - 0.14, lowerStart - stairLen / 2,
        { rx: stairSlope, tile: 0.8 });
    }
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
      rx: slope, tile: 0,
    });
    B.colliders.push({
      x: s * (lowerW / 2 + 0.04), y: 0.8, z: lowerStart - 1.45,
      w: 0.06, h: 1.4, d: 2.9, ry: 0, solid: true, walkable: false,
    });
  }
  // A warm light at the foot of the grand stair keeps the entry readable at
  // night without adding another visible lantern to the facade.
  const entryLight = new THREE.PointLight(0xffb066, 1.25, 7, 2);
  entryLight.position.set(0, 1.8, 9.0);
  group.add(entryLight);

  /* mid-landing room at 1.6 m */
  const fy = 1.6;
  const roomW = 6.0;
  const roomFront = 7.1;
  const roomBack = 4.3;
  const roomH = 3.4;
  const roomTop = fy + roomH;

  // One full floor: the mid-level is a room, not just a stairwell.
  B.box("woodFloor", roomW, 0.18, 2.8, 0, fy - 0.09, 5.7, { tile: 1.1, collider: { walkable: true } });

  // room walls
  B.box("plaster", T, roomH, 2.8, -3.0, fy + roomH / 2, 5.7, { tile: 2, collider: {} });
  B.box("plaster", T, roomH, 2.8, 3.0, fy + roomH / 2, 5.7, { tile: 2, collider: {} });
  B.box("plasterInterior", 0.02, roomH - 0.1, 2.64, -2.9, fy + roomH / 2, 5.7, { tile: 2 });
  B.box("plasterInterior", 0.02, roomH - 0.1, 2.64, 2.9, fy + roomH / 2, 5.7, { tile: 2 });
  // front (door to lower stair)
  B.box("plaster", 2.1, roomH, T, -1.95, fy + roomH / 2, roomFront, { tile: 2, collider: {} });
  B.box("plaster", 2.1, roomH, T, 1.95, fy + roomH / 2, roomFront, { tile: 2, collider: {} });
  B.box("woodDark", 1.9, roomH - 2.2, T, 0, fy + 2.2 + (roomH - 2.2) / 2, roomFront, { tile: 1.2 });

  // Back wall: the lower half is the mid-room wall; above the 2F floor it
  // opens into a gallery railing so the balcony is not a blank passage.
  B.box("plaster", 4.5, 1.6, T, 0.85, fy + 0.8, roomBack, { tile: 2, collider: {} });
  B.box("woodDark", 4.5, 0.08, 0.2, 0.85, 3.24, roomBack, { tile: 1.2 });
  B.box("gold", 4.5, 0.03, 0.22, 0.85, 3.29, roomBack, { tile: 0 });
  B.box("woodDark", 0.16, roomH, 0.2, -1.4, fy + roomH / 2, roomBack, { tile: 0.9, collider: {} });
  for (const [cx, cw] of [[-3.55, 1.5], [1.35, 5.9]]) {
    B.box("woodDark", cw, 0.08, 0.08, cx, 3.2 + 0.95, roomBack, { tile: 1.2 });
    const n = Math.max(2, Math.round(cw / 1.2));
    for (let i = 0; i <= n; i++) {
      const x = cx - cw / 2 + (cw / n) * i;
      B.box("woodDark", 0.06, 0.95, 0.06, x, 3.2 + 0.475, roomBack, { tile: 1 });
    }
    B.collider(cw, 1.0, 0.12, cx, 3.2 + 0.5, roomBack);
  }

  // name plaque and noren at the entrance to the mid-level room
  {
    const plaque = makeNamePlaque(M, "凌云阁");
    plaque.position.set(0, fy + 2.5, roomFront + 0.1);
    group.add(plaque);
    const norenMat = makeNorenMaterial(0x394638);
    for (let i = 0; i < 3; i++) {
      const cloth = new THREE.Mesh(makeNorenPanel(0.6, 0.46), norenMat);
      cloth.position.set(-0.62 + i * 0.62, fy + 2.0, roomFront - 0.03);
      group.add(cloth);
    }
  }

  // Mid-room front windows either side of the noren, so the facade is not
  // two blank plaster bays.
  for (const sx of [-1, 1]) {
    const wx = sx * 2.15;
    B.box("paper", 1.25, 0.86, 0.02, wx, fy + 1.82, roomFront + 0.085, { tile: 0 });
    B.box("woodDark", 1.37, 0.055, 0.07, wx, fy + 2.28, roomFront + 0.1, { tile: 0.6 });
    B.box("woodDark", 1.37, 0.055, 0.07, wx, fy + 1.36, roomFront + 0.1, { tile: 0.6 });
    for (const dx of [-0.62, -0.2, 0.2, 0.62]) {
      B.box("woodDark", 0.045, 0.92, 0.07, wx + dx, fy + 1.82, roomFront + 0.1, { tile: 0 });
    }
    for (const dy of [-0.28, 0, 0.28]) {
      B.box("woodDark", 1.28, 0.04, 0.07, wx, fy + 1.82 + dy, roomFront + 0.1, { tile: 0 });
    }
  }

  // Lower mid-room facade battens frame the plaster bays below the windows.
  for (const sx of [-1, 1]) {
    for (const bx of [1.28, 2.92]) {
      B.box("woodDark", 0.07, 1.95, 0.07, sx * bx, fy + 0.92, roomFront + 0.11, { tile: 0.8 });
    }
    B.box("woodDark", 1.75, 0.07, 0.07, sx * 2.1, fy + 0.3, roomFront + 0.11, { tile: 0.8 });
    B.box("woodDark", 1.75, 0.07, 0.07, sx * 2.1, fy + 0.9, roomFront + 0.11, { tile: 0.8 });
  }

  // Layered bracket blocks under the big front eave give the roof a
  // supported, crafted edge instead of a flat board floating above the wall.
  for (const x of [-2.55, -1.0, 1.0, 2.55]) {
    B.box("woodDark", 0.42, 0.14, 0.34, x, 5.1, roomFront + 0.16, { tile: 0.7 });
    B.box("gold", 0.48, 0.035, 0.38, x, 5.19, roomFront + 0.16, { tile: 0 });
    B.box("woodDark", 0.12, 0.4, 0.12, x, 4.93, roomFront + 0.17, { tile: 0.6 });
  }

  // Front facade: timber framing, red lanterns and a stone foot to the stair.
  for (const x of [-2.9, -2.1, 2.1, 2.9]) {
    B.box("woodDark", 0.12, 2.35, 0.08, x, fy + 1.2, roomFront + 0.11, { tile: 0.8 });
  }
  B.box("woodDark", 5.9, 0.12, 0.08, 0, fy + 2.32, roomFront + 0.11, { tile: 1.2 });
  for (const x of [-2.45, 2.45]) {
    B.box("woodDark", 1.0, 0.1, 0.08, x, fy + 0.95, roomFront + 0.11, { tile: 1.0 });
  }
  for (const x of [-1.65, 1.65]) {
    B.box("woodDark", 0.05, 0.42, 0.05, x, fy + 2.55, roomFront + 0.2, { tile: 0 });
    const redLantern = makeRedLantern(M);
    redLantern.position.set(x, fy + 2.32, roomFront + 0.24);
    group.add(redLantern);
  }
  B.box("stone", 2.6, 0.1, 1.0, 0, 0.05, 10.45, { tile: 1.0 });
  B.box("stone", 2.2, 0.08, 0.5, 0, 0.04, 10.0, { tile: 1.0 });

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

  // Frieze around the mid-room top closes the band between the low walls
  // and the single main roof.
  B.box("woodDark", roomW, 0.55, 0.08, 0, 5.24, roomFront + 0.1, { tile: 0.8 });
  B.box("woodDark", roomW, 0.55, 0.08, 0, 5.24, roomBack - 0.05, { tile: 0.8 });
  for (const sx of [-1, 1]) {
    B.box("woodDark", 0.08, 0.55, 2.8, sx * 3.0, 5.24, 5.7, { tile: 0.8 });
  }

  // right-wall shoji window, to break up the plaster and bring in light
  {
    const wz = 5.75;
    const wy = fy + 1.55;
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.05), M.paper);
    paper.position.set(2.87, wy, wz);
    paper.rotation.y = -Math.PI / 2;
    group.add(paper);
    for (const px of [2.85, 3.1]) {
      B.box("woodDark", 0.06, 0.06, 1.34, px, wy + 0.55, wz, { tile: 0 });
      B.box("woodDark", 0.06, 0.06, 1.34, px, wy - 0.55, wz, { tile: 0 });
      B.box("woodDark", 0.06, 1.1, 0.06, px, wy, wz + 0.65, { tile: 0 });
      B.box("woodDark", 0.06, 1.1, 0.06, px, wy, wz - 0.65, { tile: 0 });
      for (const dz of [-0.22, 0.22]) {
        B.box("woodDark", 0.045, 1.04, 0.045, px, wy, wz + dz, { tile: 0 });
      }
      for (const dy of [-0.18, 0.18]) {
        B.box("woodDark", 0.045, 0.045, 1.2, px, wy + dy, wz, { tile: 0 });
      }
    }
    B.box("paper", 0.02, 1.02, 1.22, 3.08, wy, wz, { tile: 0 });
  }

  // Left-wall shoji matching the right side, visible from inside and out.
  {
    const wx = -2.87;
    const wy = fy + 1.55;
    const wz = 5.75;
    B.box("paper", 0.02, 1.02, 1.22, wx, wy, wz, { tile: 0 });
    B.box("paper", 0.02, 1.02, 1.22, -3.08, wy, wz, { tile: 0 });
    for (const x of [wx + 0.02, -3.11]) {
      B.box("woodDark", 0.05, 1.1, 0.05, x, wy, wz - 0.63, { tile: 0 });
      B.box("woodDark", 0.05, 1.1, 0.05, x, wy, wz + 0.63, { tile: 0 });
      for (const dz of [-0.25, 0.25]) B.box("woodDark", 0.045, 1.06, 0.045, x, wy, wz + dz, { tile: 0 });
      for (const dy of [-0.3, 0, 0.3]) B.box("woodDark", 0.045, 0.04, 1.26, x, wy + dy, wz, { tile: 0 });
    }
  }

  // Back-wall shoji window on the right of the stair opening. The lower
  // wall is only 1.6 m tall before the gallery rail, so keep the paper inside
  // it instead of letting the top bar float above the wall.
  {
    const bx = 0.85;
    const by = fy + 1.0;
    const bz = roomBack + 0.08;
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 1.0), M.paper);
    paper.position.set(bx, by, bz);
    group.add(paper);
    B.box("woodDark", 2.1, 0.06, 0.05, bx, by + 0.52, bz + 0.025, { tile: 0 });
    B.box("woodDark", 2.1, 0.06, 0.05, bx, by - 0.52, bz + 0.025, { tile: 0 });
    for (const x of [bx - 1.0, bx - 0.5, bx, bx + 0.5, bx + 1.0]) {
      B.box("woodDark", 0.05, 1.03, 0.05, x, by, bz + 0.025, { tile: 0 });
    }
    for (const y of [by - 0.25, by + 0.25]) {
      B.box("woodDark", 2.0, 0.04, 0.05, bx, y, bz + 0.025, { tile: 0 });
    }
  }

  // Side stair from the mid-room up to the upper walkway.
  // It hugs the left wall so the centre of the room stays usable.
  const stairX = -2.2;
  const stairW = 1.2;
  const stairRun = 0.4;
  const stairStart = 6.6;
  const stairSteps = 7;
  const stairRise = 1.6 / stairSteps;
  const stairLen = stairRun * stairSteps;
  const stairSlope = Math.atan2(1.6, stairLen);
  for (let i = 0; i < stairSteps; i++) {
    const top = fy + stairRise * (i + 1);
    const z = stairStart - stairRun * (i + 0.5);
    B.box("woodFloor", stairW, 0.18, stairRun, stairX, top - 0.09, z, {
      tile: 0.85, collider: { walkable: true },
    });
    B.box("gold", stairW + 0.03, 0.02, 0.03, stairX, top + 0.01, z - stairRun / 2, { tile: 0 });
  }
  // A pair of timber stringers carries the open treads, so they no longer
  // read as boards floating on the wall.
  for (const sx of [-1, 1]) {
    B.box("woodDark", 0.07, 0.24, Math.hypot(1.6, stairLen),
      stairX + sx * (stairW / 2 - 0.05), fy + 0.8 - 0.17, stairStart - stairLen / 2,
      { rx: stairSlope, tile: 0.8 });
  }
  // top landing, passing through the left side of the back wall
  B.box("woodFloor", 1.5, 0.18, 0.6, -2.2, fy + 1.6 - 0.09, 3.7, {
    tile: 0.9, collider: { walkable: true },
  });
  // Stair handrail on the open side. Start it one tread up so the bottom
  // step can be entered from the mid-room instead of being fenced off.
  const railStart = stairStart - stairRun;
  const railLen = stairLen - stairRun;
  for (let i = 0; i <= 3; i++) {
    const z = railStart - (railLen / 3) * i;
    const y = fy + stairRise * (i * 2 + 2);
    B.box("gold", 0.04, 0.9, 0.04, stairX + stairW / 2 + 0.05, y + 0.45, z, { tile: 0 });
  }
  B.box("gold", 0.045, 0.06, Math.hypot(1.6, railLen),
    stairX + stairW / 2 + 0.05, fy + 0.8 + 0.9, railStart - railLen / 2,
    { rx: stairSlope, tile: 0 });
  B.colliders.push({
    x: stairX + stairW / 2 + 0.05, y: fy + 0.8, z: railStart - railLen / 2,
    w: 0.06, h: 1.6, d: railLen, ry: 0, solid: true, walkable: false,
  });

  /* luxury interior */
  // Ceiling with an opening over the side stair, so the climb has headroom
  // instead of passing through the underside of the slab.
  B.box("wood", 4.45, 0.07, 2.7, 0.775, roomTop - 0.16, 5.7, { tile: 1.3 });
  B.box("wood", 1.55, 0.07, 1.85, -2.225, roomTop - 0.16, 6.125, { tile: 1.3 });
  B.box("ceiling", 5.8, 0.03, 2.62, 0, roomTop - 0.21, 5.7, { tile: 1.1 });
  for (const [x, z, bw, bd] of [
    [-2.95, 4.725, 0.09, 0.95], [-1.45, 4.725, 0.09, 0.95],
    [-2.2, 5.2, 1.5, 0.09],
  ]) {
    B.box("woodDark", bw, 0.16, bd, x, roomTop - 0.18, z, { tile: 0.8 });
  }
  for (const z of [4.55, 5.7, 6.85]) {
    const bw = z < 5.0 ? 4.4 : roomW - 0.2;
    const bx = z < 5.0 ? 0.8 : 0;
    B.box("wood", bw, 0.12, 0.12, bx, roomTop - 0.28, z, { tile: 0.8 });
  }
  // rug
  B.box("cloth", 2.2, 0.03, 1.55, 0.65, fy + 0.045, 6.25, { tile: 1.2 });
  B.box("gold", 2.24, 0.015, 0.04, 0.65, fy + 0.06, 5.48, { tile: 0 });
  B.box("gold", 2.24, 0.015, 0.04, 0.65, fy + 0.06, 7.02, { tile: 0 });
  // tatami pieces
  for (const [mx, mz] of [[-1.9, 4.9], [-1.9, 6.05], [1.9, 4.9], [1.9, 6.05]]) {
    B.box("tatami", 1.15, 0.04, 1.05, mx, fy + 0.02, mz, { tile: 0.9 });
    B.box("tatamiBorder", 1.17, 0.045, 0.03, mx, fy + 0.022, mz - 0.525, { tile: 0 });
  }
  // low lacquer table (moved clear of the stair)
  B.box("woodDark", 1.35, 0.36, 0.8, 1.55, fy + 0.18, 6.25, { tile: 0.8 });
  B.box("gold", 1.4, 0.03, 0.85, 1.55, fy + 0.37, 6.25, { tile: 0 });
  B.box("woodFloor", 1.32, 0.025, 0.77, 1.55, fy + 0.39, 6.25, { tile: 0.7 });
  {
    const pot = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 10), M.ceramic);
    pot.scale.set(1, 0.72, 1);
    pot.position.set(1.55, fy + 0.51, 6.25);
    pot.castShadow = true;
    group.add(pot);
    for (const [cx, cz] of [[1.35, 6.12], [1.75, 6.12]]) {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.029, 0.05, 10), M.ceramic);
      cup.position.set(cx, fy + 0.45, cz);
      group.add(cup);
    }
  }
  for (const [cx, cz] of [[0.9, 6.25], [2.2, 6.25], [1.55, 5.6], [1.55, 6.9]]) {
    B.box("silk", 0.52, 0.11, 0.52, cx, fy + 0.055, cz, { tile: 0.8 });
    B.box("cloth", 0.54, 0.012, 0.54, cx, fy + 0.112, cz, { tile: 0.8 });
  }
  // cabinet against the right wall
  B.box("woodDark", 0.48, 0.62, 1.45, 2.72, fy + 0.31, 5.35, { tile: 0.7 });
  B.box("gold", 0.5, 0.03, 1.48, 2.72, fy + 0.62, 5.35, { tile: 0 });
  for (const z of [4.85, 5.35, 5.85]) {
    B.box("gold", 0.5, 0.02, 0.02, 2.72, fy + 0.45, z, { tile: 0 });
  }
  // tokonoma scroll + vase on the right wall
  B.box("gold", 0.05, 1.5, 1.35, 2.94, fy + 1.05, 6.55, { tile: 0 });
  const scroll = new THREE.Mesh(
    new THREE.PlaneGeometry(0.7, 1.3),
    new THREE.MeshStandardMaterial({ map: makeCalligraphy("逸", "凌云之阁"), roughness: 0.9 }),
  );
  scroll.position.set(2.91, fy + 1.12, 6.55);
  scroll.rotation.y = -Math.PI / 2;
  group.add(scroll);
  const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.32, 12), M.ceramic);
  vase.position.set(2.7, fy + 0.795, 5.55);
  vase.castShadow = true;
  group.add(vase);
  B.box("gold", 0.32, 0.05, 0.32, 2.7, fy + 0.63, 5.55, { tile: 0 });
  // books/ceramics on the cabinet
  for (const [i, z] of [4.95, 5.15, 5.75].entries()) {
    const mat = ["cloth", "linen", "woodDark"][i % 3];
    B.box(mat, 0.18, 0.2, 0.05, 2.7, fy + 0.73, z, { tile: 0 });
    B.box("gold", 0.19, 0.018, 0.055, 2.7, fy + 0.72, z, { tile: 0 });
  }
  // potted bamboo in the front-right corner
  {
    const plant = makePottedBamboo(M, 1.0);
    plant.position.set(2.45, fy, 6.8);
    group.add(plant);
  }
  // Shelf and braces on the solid front wall (the old shelf floated in the
  // open gallery above the back wall).
  B.box("woodDark", 1.2, 0.08, 0.3, 1.95, fy + 1.9, roomFront - 0.17, { tile: 0.7 });
  for (const x of [1.45, 2.45]) {
    B.box("woodDark", 0.05, 0.18, 0.24, x, fy + 1.8, roomFront - 0.16, { tile: 0 });
  }
  for (const x of [1.6, 1.95, 2.3]) {
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.055, 0.14, 10), M.ceramic);
    cup.position.set(x, fy + 2.01, roomFront - 0.17);
    cup.castShadow = true;
    group.add(cup);
  }
  // small paper lamp over the right-hand cabinet, clear of the stair path
  {
    const shadeMat = new THREE.MeshStandardMaterial({
      color: 0xf2e4c2, emissive: new THREE.Color(0xffb46a), emissiveIntensity: 0.7,
      roughness: 0.9, side: THREE.DoubleSide,
    });
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.3, 12, 1, true), shadeMat);
    shade.position.set(2.2, roomTop - 0.55, 5.3);
    group.add(shade);
    B.box("gold", 0.2, 0.03, 0.2, 2.2, roomTop - 0.38, 5.3, { tile: 0 });
    B.box("gold", 0.2, 0.03, 0.2, 2.2, roomTop - 0.72, 5.3, { tile: 0 });
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.36, 4), M.woodDark);
    cord.position.set(2.2, roomTop - 0.21, 5.3);
    group.add(cord);
  }

  // big hanging lantern, high enough to walk under
  const lanternY = roomTop - 0.95;
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xf6e6c2, emissive: new THREE.Color(0xffb46a), emissiveIntensity: 0.8,
    roughness: 0.9, side: THREE.DoubleSide,
  });
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.42, 24, 1, true), lanternMat);
  markDynamic(lantern);
  lantern.position.set(0.9, lanternY, 6.2);
  group.add(lantern);
  const lanternLight = new THREE.PointLight(0xffb066, 2.2, 9, 1.5);
  lanternLight.position.copy(lantern.position);
  group.add(lanternLight);
  // Soft ceiling washes stop the mid-room roof from reading as a black void
  // when the player looks up from the stair or the tea table.
  for (const fx of [-1.9, 1.9]) {
    const midFill = new THREE.PointLight(0xffd2a0, 4.0, 6.5, 1.2);
    midFill.position.set(fx, roomTop - 0.48, 5.65);
    group.add(midFill);
  }
  B.box("gold", 0.3, 0.04, 0.3, 0.9, lanternY + 0.33, 6.2, { tile: 0 });
  B.box("gold", 0.3, 0.04, 0.3, 0.9, lanternY - 0.33, 6.2, { tile: 0 });
  const lanternDiffuser = new THREE.Mesh(new THREE.CircleGeometry(0.2, 14), lanternMat);
  lanternDiffuser.rotation.x = Math.PI / 2;
  lanternDiffuser.position.set(0.9, lanternY - 0.22, 6.2);
  group.add(lanternDiffuser);
  const lanternCord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.008, roomTop - 0.22 - (lanternY + 0.21), 4),
    M.woodDark,
  );
  lanternCord.position.set(0.9, (roomTop - 0.22 + lanternY + 0.21) / 2, 6.2);
  group.add(lanternCord);

  // music box on the lacquer table (previously buried in the table base)
  B.box("gold", 0.3, 0.2, 0.22, 2.0, fy + 0.505, 6.35, { tile: 0 });
  B.box("lacquer", 0.26, 0.04, 0.18, 2.0, fy + 0.625, 6.35, { tile: 0 });

  // incense burner
  const incense = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.16, 12), M.ceramic);
  incense.position.set(1.8, fy + 0.08, 5.3);
  group.add(incense);

  // Undercroft stores: firewood, jars and a crate, visible through the
  // lattice so the raised 2F no longer sits over an empty gray floor.
  for (let i = 0; i < 6; i++) {
    const log = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.9, 8), M.woodDark);
    log.rotation.z = Math.PI / 2;
    log.position.set(-2.55, y0 + 0.11 + i * 0.18, -0.9 + (i % 2) * 0.08);
    group.add(log);
  }
  for (const [x, z, h] of [[2.5, -1.25, 0.55], [2.72, -0.85, 0.62], [2.3, 1.1, 0.42]]) {
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, h, 12), M.ceramic);
    jar.position.set(x, y0 + h / 2, z);
    jar.castShadow = true;
    group.add(jar);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.04, 12), M.woodDark);
    lid.position.set(x, y0 + h + 0.02, z);
    group.add(lid);
  }
  {
    const storeLamp = makePaperLamp(M, { height: 0.85, radius: 0.13, light: true });
    storeLamp.group.position.set(2.3, y0 + 0.15, 0.1);
    group.add(storeLamp.group);
  }
  B.box("woodDark", 0.72, 0.5, 0.62, -2.5, y0 + 0.25, 1.15, { tile: 0.7 });
  B.box("wood", 0.76, 0.05, 0.66, -2.5, y0 + 0.52, 1.15, { tile: 0.6 });
  B.box("gold", 0.05, 0.05, 0.06, -2.14, y0 + 0.3, 1.15, { tile: 0 });
  {
    const ladder = new THREE.Group();
    for (const dx of [-0.24, 0.24]) {
      const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.1, 6), M.woodDark);
      rail.position.set(dx, 1.05, 0);
      ladder.add(rail);
    }
    for (let i = 0; i < 6; i++) {
      const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.52, 6), M.wood);
      rung.rotation.z = Math.PI / 2;
      rung.position.set(0, 0.2 + i * 0.34, 0);
      ladder.add(rung);
    }
    ladder.position.set(2.7, y0 + 0.02, 0.2);
    ladder.rotation.y = 0.1;
    group.add(ladder);
  }

  /* build merged pavilion */
  B.build(group);
  mergeStaticMeshes(group);

  /* ---------------- interactions ---------------- */
  const local = (x, y, z) => new THREE.Vector3(x, y, z);
  const items = [];
  const state = { lit: true, music: false, door2Open: false };

  items.push({
    id: "pavilion-sit",
    local: local(0.6, fy + 0.5, 6.25),
    radius: 2.2,
    label: () => t("int.sit"),
    action: () => {
      const p = new THREE.Vector3();
      group.localToWorld(p.copy(local(0.6, fy, 6.9)));
      ctx.player.sitAt(p, group.rotation.y + Math.PI, 1.05);
      return "line.sit";
    },
  });

  items.push({
    id: "pavilion-scroll",
    local: local(2.7, fy + 1.2, 6.55),
    radius: 2.0,
    label: () => t("int.read"),
    action: () => {
      ctx.onLuxuryEntry?.();
      return "line.scroll.luxury";
    },
  });

  items.push({
    id: "pavilion-lantern",
    local: local(0.9, lanternY, 6.2),
    radius: 2.2,
    label: () => t(state.lit ? "int.lanternOff" : "int.lanternOn"),
    action: () => {
      state.lit = !state.lit;
      lanternMat.emissiveIntensity = state.lit ? 0.8 : 0.04;
      lanternLight.intensity = state.lit ? 2.2 : 0;
      ctx.audio?.click?.();
      return state.lit ? "line.lantern.on" : "line.lantern.off";
    },
  });

  items.push({
    id: "pavilion-music",
    local: local(2.0, fy + 0.65, 6.35),
    radius: 1.8,
    label: () => t("int.music"),
    action: () => {
      ctx.audio?.chime?.();
      return "line.music";
    },
  });

  items.push({
    id: "pavilion-door2",
    ignoreCollider: pavilionDoorCol,
    local: local(0.0, y1 + 1.0, frontZ + 0.28),
    radius: 2.0,
    label: () => t(state.door2Open ? "int.doorClose" : "int.doorOpen"),
    action: () => {
      state.door2Open = !state.door2Open;
      ctx.audio?.door?.();
      return state.door2Open ? "line.door.open" : "line.door.close";
    },
  });

  function update(dt) {
    // subtle lantern breathing
    const k = 0.94 + Math.sin(performance.now() * 0.004) * 0.06;
    if (state.lit) lanternLight.intensity = 2.2 * k;
    const slide = 1 - Math.pow(0.001, dt);
    pavilionDoorLeaf.position.x += ((state.door2Open ? -1.55 : -0.51) - pavilionDoorLeaf.position.x) * slide;
    pavilionDoorLeafR.position.x += ((state.door2Open ? -0.50 : 0.51) - pavilionDoorLeafR.position.x) * slide;
    // Keep the collider over the stacked leaves when open, so the player
    // cannot walk through the paper panels that are still in the doorway.
    pavilionDoorCol.x = state.door2Open ? -1.5 : 0;
    pavilionDoorCol.w = state.door2Open ? 1.1 : 2.0;
    pavilionDoorCol.disabled = false;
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
