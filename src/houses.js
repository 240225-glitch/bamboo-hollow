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
    woodMat = "wood", roofMat = "roof",
    scrollText = ["静", "竹影入帘"],
    upperScrollText = ["眠", "竹风入梦"],
    norenColor = 0x3f4d3b,
    ctx,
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
  const norenMat = makeNorenMaterial(norenColor);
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
  B.box("ceiling", w - 0.04, 0.03, d - 0.04, 0, wallTop - 0.205, 0, { tile: 1.1 });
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
    new THREE.MeshStandardMaterial({ map: makeCalligraphy(scrollText[0], scrollText[1]), roughness: 0.9 }),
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
  B.box("ceiling", w - 0.04, 0.03, d - 0.04, 0, secondTop - 0.225, 0, { tile: 1.1 });
  // A heavier inner crown covers the ceiling/wall seam; the thin cornice
  // alone could leave a bright sawtooth against the roof cavity.
  for (const [cx, cz, cw, cd] of [
    [0, backZ + 0.10, w - 0.10, 0.12],
    [0, frontZ - 0.10, w - 0.10, 0.12],
    [-(w / 2 - 0.10), 0, 0.12, d - 0.10],
    [w / 2 - 0.10, 0, 0.12, d - 0.10],
  ]) {
    B.box("woodDark", cw, 0.16, cd, cx, secondTop - 0.30, cz, { tile: 0.7 });
  }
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
  const upperScroll = makeWallScroll(M, upperScrollText[0], upperScrollText[1], 0.62, 1.24);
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

/* ------------------------------------------------------------------ */
/*  central pavilion — built from the proven house shell               */
/* ------------------------------------------------------------------ */

/**
 * Rebuild 凌云阁 on top of the house builder instead of maintaining a second,
 * bespoke two-storey structure. The old pavilion carried a raised mid-room,
 * a floating rear gallery and a hand-built grand stair; the replacement uses
 * the same tested floors, internal stair, doors and room lighting as the
 * retreat, then adds the pavilion's plaque, noren and red lanterns.
 */
export function buildPavilion(M, ctx) {
  const W = 9.2;
  const D = 7.2;
  const wallTop = 3.4;
  const secondTop = 5.9;

  const h = buildHouse({
    M,
    w: W,
    d: D,
    wallTop,
    secondTop,
    roofRise: 1.55,
    stairX: 2.15,
    stairWidth: 1.45,
    woodMat: "plaster",
    roofMat: "roof",
    name: "凌云阁",
    norenColor: 0x2e3a46,
    scrollText: ["逸", "凌云之阁"],
    upperScrollText: ["云", "手可摘星"],
    ctx: {
      player: ctx.player,
      audio: ctx.audio,
      // The scroll and the interior entry count as the pavilion discovery.
      onHouseEntry: () => ctx.onLuxuryEntry?.(),
      // The pavilion chest is a storage prop, not the 竹隐居 slip chest.
      onChestOpened: () => null,
    },
  });

  h.name = "凌云阁";

  // The larger shell outgrows the standard house's four corner washes;
  // two central ceiling fills per floor keep the middle of 凌云阁 readable.
  for (const ly of [wallTop - 0.45, secondTop - 0.45]) {
    const wash = new THREE.PointLight(0xffd2a0, 10.0, 6.5, 1.2);
    wash.position.set(0, ly, 0);
    h.group.add(wash);
  }

  // A dark timber wainscot along the lower facade separates 凌云阁 from the
  // white retreat without touching the doors or shoji windows.
  const front = D / 2;
  const doorW = 2.1;
  const bandH = 0.78;
  const bandW = W / 2 - doorW / 2;
  for (const sx of [-1, 1]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(bandW, bandH, 0.035), M.woodDark);
    band.position.set(sx * (doorW / 2 + bandW / 2), 0.34 + bandH / 2, front + 0.10);
    band.receiveShadow = true;
    h.group.add(band);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(bandW + 0.04, 0.035, 0.05), M.gold);
    trim.position.set(sx * (doorW / 2 + bandW / 2), 0.34 + bandH + 0.02, front + 0.115);
    h.group.add(trim);
  }

  // Break up the blank rear elevation with a pair of shoji windows. The
  // house shell only decorates its front, so the pavilion needs its own.
  {
    const zBack = -D / 2 - 0.085;
    const rearWindows = [[0.34 + 1.45, 1.75, 0.95], [wallTop + 1.45, 1.55, 0.9]];
    for (const [cy, ww, hh] of rearWindows) {
      const paper = new THREE.Mesh(new THREE.BoxGeometry(ww, hh, 0.02), M.paper);
      paper.position.set(0, cy, zBack);
      h.group.add(paper);
      for (const dx of [-ww / 2, -ww / 4, 0, ww / 4, ww / 2]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.045, hh + 0.06, 0.06), M.woodDark);
        bar.position.set(dx, cy, zBack - 0.02);
        h.group.add(bar);
      }
      for (const dy of [-hh / 2, 0, hh / 2]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(ww + 0.08, 0.045, 0.06), M.woodDark);
        bar.position.set(0, cy + dy, zBack - 0.02);
        h.group.add(bar);
      }
    }
  }

  // Use the pavilion-specific scroll line while keeping the shared entrance
  // discovery callback.
  const scrollItem = h.items.find((item) => item.id === "scroll");
  if (scrollItem) {
    const baseScroll = scrollItem.action;
    scrollItem.action = () => {
      baseScroll();
      return "line.scroll.luxury";
    };
  }

  // Keep the old pavilion's music-box interaction on the tea table.
  const y0 = 0.34;
  const musicBox = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.18, 0.22), M.gold);
  musicBox.position.set(0.45, y0 + 0.54, 0.2);
  musicBox.castShadow = true;
  h.group.add(musicBox);
  h.items.push({
    id: "pavilion-music",
    local: new THREE.Vector3(0.45, y0 + 0.62, 0.2),
    radius: 1.8,
    label: () => t("int.music"),
    action: () => {
      ctx.audio?.chime?.();
      return "line.music";
    },
  });

  return h;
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
