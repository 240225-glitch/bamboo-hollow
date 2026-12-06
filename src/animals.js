import * as THREE from "three";

/* ------------------------------------------------------------------ */
/*  materials / helpers                                               */
/* ------------------------------------------------------------------ */

const matCache = new Map();
function paint(hex, rough = 0.88, metal = 0.0) {
  const key = `${hex}-${rough}-${metal}`;
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({
      color: hex, roughness: rough, metalness: metal,
    }));
  }
  return matCache.get(key);
}

function addMesh(parent, geo, material, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1]) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(...pos);
  m.rotation.set(...rot);
  m.scale.set(...scale);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

const SPHERE = new THREE.SphereGeometry(1, 18, 12);
const SPHERE_LO = new THREE.SphereGeometry(1, 12, 8);
const capsule = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 10);

function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/* ------------------------------------------------------------------ */
/*  heart sprite texture                                              */
/* ------------------------------------------------------------------ */

let heartTexture = null;
function getHeartTexture() {
  if (heartTexture) return heartTexture;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d");
  ctx.translate(32, 32);
  ctx.beginPath();
  ctx.moveTo(0, 18);
  ctx.bezierCurveTo(-26, -2, -18, -24, 0, -12);
  ctx.bezierCurveTo(18, -24, 26, -2, 0, 18);
  ctx.fillStyle = "#e8607a";
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,.55)";
  ctx.lineWidth = 2;
  ctx.stroke();
  heartTexture = new THREE.CanvasTexture(c);
  heartTexture.colorSpace = THREE.SRGBColorSpace;
  return heartTexture;
}

let smokeTexture = null;
function getSmokeTexture() {
  if (smokeTexture) return smokeTexture;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, "rgba(214,219,212,.92)");
  g.addColorStop(0.45, "rgba(200,205,199,.42)");
  g.addColorStop(1, "rgba(190,196,190,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  smokeTexture = new THREE.CanvasTexture(c);
  smokeTexture.colorSpace = THREE.SRGBColorSpace;
  return smokeTexture;
}

const culmTexCache = new Map();
function getCulmTexture(kind) {
  if (culmTexCache.has(kind)) return culmTexCache.get(kind);
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext("2d");
  const fresh = kind === 0;
  ctx.fillStyle = fresh ? "#687f37" : "#a5814c";
  ctx.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * 64;
    ctx.strokeStyle = fresh
      ? (Math.random() < 0.5 ? "rgba(58,78,28,.35)" : "rgba(166,181,102,.28)")
      : (Math.random() < 0.5 ? "rgba(120,88,46,.32)" : "rgba(202,167,104,.3)");
    ctx.lineWidth = 0.6 + Math.random() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + (Math.random() - 0.5) * 5, 256);
    ctx.stroke();
  }
  for (let i = 0; i < 140; i++) {
    ctx.fillStyle = fresh ? "rgba(42,58,24,.28)" : "rgba(92,66,34,.26)";
    ctx.fillRect(Math.random() * 64, Math.random() * 256, 1 + Math.random() * 2, 1 + Math.random() * 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  culmTexCache.set(kind, tex);
  return tex;
}

/* ------------------------------------------------------------------ */
/*  low-poly stand-ins                                                */
/* ------------------------------------------------------------------ */

function buildPanda() {
  const g = new THREE.Group();
  const white = paint(0xf2eee2, 0.92);
  const black = paint(0x26261f, 0.94);
  const eye = paint(0x0b0c0a, 0.25, 0.1);

  const body = addMesh(g, SPHERE, white, [0, 0.62, 0], [0, 0, 0], [0.58, 0.5, 0.5]);
  body.name = "body";

  // legs stretched forward
  for (const s of [-1, 1]) {
    addMesh(g, capsule(0.14, 0.34), black, [s * 0.24, 0.19, 0.34], [Math.PI / 2, 0, 0]);
    addMesh(g, SPHERE_LO, black, [s * 0.24, 0.13, 0.66], [0, 0, 0], [0.17, 0.11, 0.16]);
    // arms resting down and slightly forward
    addMesh(g, capsule(0.115, 0.34), black, [s * 0.42, 0.69, 0.12], [-0.22, 0, s * -0.16]);
    addMesh(g, SPHERE_LO, black, [s * 0.47, 0.46, 0.24], [0, 0, 0], [0.13, 0.12, 0.13]);
  }

  const head = new THREE.Group();
  head.position.set(0, 1.16, 0.06);
  g.add(head);

  addMesh(head, SPHERE, white, [0, 0, 0], [0, 0, 0], [0.42, 0.39, 0.4]);
  const eyes = [];
  const ears = [];
  for (const s of [-1, 1]) {
    ears.push(addMesh(head, SPHERE_LO, black, [s * 0.3, 0.3, -0.02], [0, 0, 0], [0.15, 0.15, 0.1]));
    // eye patch
    addMesh(head, SPHERE_LO, black, [s * 0.155, 0.045, 0.33], [0, 0, s * 0.25], [0.1, 0.13, 0.055]);
    const pupil = addMesh(head, SPHERE_LO, eye, [s * 0.155, 0.045, 0.385], [0, 0, 0], [0.037, 0.042, 0.03]);
    const glint = addMesh(head, SPHERE_LO, paint(0xffffff, 0.2), [s * 0.143, 0.062, 0.404], [0, 0, 0], [0.012, 0.012, 0.012]);
    pupil.userData.baseScaleY = pupil.scale.y;
    glint.userData.baseScaleY = glint.scale.y;
    eyes.push(pupil, glint);
  }
  // nose
  addMesh(head, SPHERE_LO, black, [0, -0.1, 0.4], [0, 0, 0], [0.06, 0.045, 0.045]);

  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { group: g, parts: { head, body, eyes, ears } };
}

function buildMonkey() {
  const g = new THREE.Group();
  const fur = paint(0x6d4a2e, 0.95);
  const furDark = paint(0x50331f, 0.96);
  const skin = paint(0xb98a68, 0.9);
  const eye = paint(0x0a0a09, 0.25);

  addMesh(g, SPHERE, fur, [0, 0.66, 0], [0, 0, 0], [0.3, 0.36, 0.26]);
  addMesh(g, SPHERE_LO, skin, [0, 0.62, 0.14], [0, 0, 0], [0.2, 0.24, 0.16]);
  addMesh(g, SPHERE_LO, furDark, [0, 0.42, -0.02], [0, 0, 0], [0.26, 0.2, 0.22]);

  const head = new THREE.Group();
  head.position.set(0, 1.04, 0.02);
  g.add(head);
  addMesh(head, SPHERE, fur, [0, 0, 0], [0, 0, 0], [0.24, 0.235, 0.23]);
  addMesh(head, SPHERE_LO, skin, [0, -0.05, 0.16], [0, 0, 0], [0.15, 0.135, 0.12]);
  addMesh(head, SPHERE_LO, furDark, [0, 0.03, 0.2], [0, 0, 0], [0.17, 0.1, 0.06]);
  for (const s of [-1, 1]) {
    addMesh(head, SPHERE_LO, furDark, [s * 0.235, 0.0, -0.01], [0, 0, 0], [0.07, 0.09, 0.045]);
    addMesh(head, SPHERE_LO, paint(0xf6f1e6, 0.5), [s * 0.09, 0.05, 0.18], [0, 0, 0], [0.045, 0.05, 0.03]);
    addMesh(head, SPHERE_LO, eye, [s * 0.09, 0.05, 0.205], [0, 0, 0], [0.022, 0.026, 0.018]);
    addMesh(head, SPHERE_LO, paint(0xffffff, 0.2), [s * 0.083, 0.062, 0.218], [0, 0, 0], [0.007, 0.007, 0.007]);
  }
  addMesh(head, SPHERE_LO, furDark, [0, -0.04, 0.27], [0, 0, 0], [0.045, 0.03, 0.025]);

  // limbs
  for (const s of [-1, 1]) {
    addMesh(g, capsule(0.055, 0.4), fur, [s * 0.28, 0.7, 0.02], [0.1, 0, s * -0.42]);
    addMesh(g, SPHERE_LO, skin, [s * 0.37, 0.44, 0.04], [0, 0, 0], [0.07, 0.09, 0.065]);
    addMesh(g, capsule(0.06, 0.33), fur, [s * 0.15, 0.27, 0], [0.12, 0, s * -0.1]);
    addMesh(g, SPHERE_LO, furDark, [s * 0.17, 0.06, 0.06], [0, 0, 0], [0.075, 0.05, 0.11]);
  }

  // tail: chain of spheres, animated
  const tail = new THREE.Group();
  tail.position.set(0, 0.6, -0.18);
  g.add(tail);
  const tailSegs = [];
  const tailPts = [
    [0, 0, 0], [0.02, 0.12, -0.14], [0.05, 0.28, -0.22], [0.1, 0.42, -0.18],
    [0.16, 0.5, -0.05], [0.2, 0.52, 0.1], [0.22, 0.48, 0.22],
  ];
  tailPts.forEach((p, i) => {
    const s = addMesh(tail, SPHERE_LO, furDark, p, [0, 0, 0], [0.055, 0.055, 0.055]);
    tailSegs.push({ mesh: s, base: new THREE.Vector3(...p), phase: i * 0.6 });
  });

  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { group: g, parts: { head, body: null, tail, tailSegs } };
}

/* ------------------------------------------------------------------ */
/*  Animal                                                           */
/* ------------------------------------------------------------------ */

export class Animal {
  constructor(type, { position = new THREE.Vector3(), home = position.clone() } = {}) {
    this.type = type;
    this.group = new THREE.Group();
    this.group.position.copy(position);
    this.home = home.clone();

    this.visual = new THREE.Group();
    this.group.add(this.visual);

    this.targetHeight = type === "panda" ? 1.34 : 0.94;
    this.proxy = type === "panda" ? buildPanda() : buildMonkey();
    this.visual.add(this.proxy.group);
    this.parts = this.proxy.parts;

    this.modelRoot = null;
    this.mixer = null;
    this.triangles = 0;

    this.state = "idle";
    this.stateUntil = 0;
    this.stateStarted = 0;
    this.nextIdleTalk = 0;
    this.facing = 0;
    this.headLook = new THREE.Vector2();
    this.jumpY = 0;
    this.jumpV = 0;
    this.wanderTarget = null;
    this.wanderAt = 0;
    this.hearts = [];
    this.ring = null;

    this.ui = null;
    this.audio = null;
    this.nextTalk = 6 + Math.random() * 8;
    this.blinkTimer = 2 + Math.random() * 4;
    this.blinkLeft = 0;
    this.chewTimer = 0;
    this.spin = 0;
    this.followUntil = 0;
    this.returning = false;
    this.colliders = null;
    this.obstacles = null;

    this.snackVariants = [];
    this.snackVariant = 0;
    this.snack = this.buildSnack();
    this.snackVariant = this.snackVariants.length - 1;
    this.visual.add(this.snack);
    this.cigarette = null;
    this.smokePuffs = [];
    this.dragUntil = 0;
    this.dragTimer = 3 + Math.random() * 4;
    if (type === "monkey") {
      this.cigarette = this.buildCigarette();
      // Parent to the visual so the cigarette travels with flips and hops.
      this.visual.add(this.cigarette);
      this.buildSmoke();
    }
    this.buildRing();
  }

  buildSnack() {
    const g = new THREE.Group();
    // Held at the mouth, leaning out to the panda's left so the leaves never
    // cover its eyes.
    g.position.set(0.02, 0.88, 0.46);
    g.rotation.set(0.12, 0.22, -1.22);
    this.snackVariants = [
      this.buildSnackVariant(0),
      this.buildSnackVariant(1),
    ];
    for (const variant of this.snackVariants) {
      variant.visible = false;
      g.add(variant);
    }
    g.visible = false;
    return g;
  }

  /** A clean low-poly bamboo sprig reads better in the hand than the
   *  photogrammetry billboard, which turns into a fuzzy card at this scale. */
  buildSnackVariant(kind) {
    const fresh = kind === 0;
    const g = new THREE.Group();
    const culmMat = new THREE.MeshStandardMaterial({
      map: getCulmTexture(kind),
      color: 0xffffff,
      roughness: 0.84,
    });
    const nodeMat = paint(fresh ? 0xa4b266 : 0xd4b57b, 0.9);
    const cutMat = paint(0xe4dcae, 0.85);
    const leafMats = [
      new THREE.MeshStandardMaterial({
        color: fresh ? 0x4e7a32 : 0x9b7f3e, roughness: 0.92, side: THREE.DoubleSide,
      }),
      new THREE.MeshStandardMaterial({
        color: fresh ? 0x6f9a45 : 0xb39855, roughness: 0.92, side: THREE.DoubleSide,
      }),
    ];

    const heights = [0, 0.13, 0.26, 0.39];
    const radii = [0.021, 0.0195, 0.018, 0.016];
    const bendX = [0, 0.005, 0.014];
    const bendZ = [0, 0.003, 0.009];
    const tiltZ = [0.03, 0.05, 0.08];
    for (let i = 0; i < 3; i++) {
      const len = heights[i + 1] - heights[i];
      const seg = new THREE.Mesh(
        new THREE.CylinderGeometry(radii[i + 1], radii[i], len, 9),
        culmMat,
      );
      seg.position.set(bendX[i], heights[i] + len / 2, bendZ[i]);
      seg.rotation.z = tiltZ[i];
      seg.castShadow = true;
      g.add(seg);
      const ring = new THREE.Mesh(
        new THREE.CylinderGeometry(radii[i + 1] * 1.16, radii[i + 1] * 1.16, 0.011, 9),
        nodeMat,
      );
      ring.position.set(bendX[i] + Math.sin(tiltZ[i]) * len, heights[i + 1], bendZ[i]);
      ring.castShadow = true;
      g.add(ring);
    }
    const cap = new THREE.Mesh(new THREE.CircleGeometry(radii[3] * 1.01, 9), cutMat);
    cap.rotation.x = -Math.PI / 2;
    cap.position.set(bendX[2] + Math.sin(tiltZ[2]) * 0.13, heights[3] + 0.002, bendZ[2]);
    g.add(cap);

    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, 0);
    leafShape.bezierCurveTo(0.014, 0.025, 0.016, 0.075, 0, 0.105);
    leafShape.bezierCurveTo(-0.016, 0.075, -0.014, 0.025, 0, 0);
    const leafGeo = new THREE.ShapeGeometry(leafShape, 4);
    const leaves = fresh
      ? [
        [0.004, 0.30, 0.006, 0.95, 0.4],
        [-0.005, 0.27, 0.004, 1.15, 2.6],
        [0.01, 0.34, 0.01, 0.75, 4.0],
        [-0.003, 0.36, 0.002, 0.9, 5.1],
      ]
      : [
        [0.004, 0.31, 0.006, 1.0, 0.7],
        [-0.004, 0.35, 0.003, 0.8, 4.2],
      ];
    leaves.forEach(([x, y, z, tilt, yaw], i) => {
      const leaf = new THREE.Mesh(leafGeo, leafMats[i % 2]);
      leaf.position.set(x, y, z);
      leaf.rotation.set(tilt, yaw, (i % 2 ? 1 : -1) * 0.18);
      leaf.castShadow = true;
      g.add(leaf);
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0035, 0.0045, 0.055, 5),
        culmMat,
      );
      stem.position.set(x * 0.6, y - 0.015, z * 0.6);
      stem.rotation.set(tilt * 0.35, yaw, (i % 2 ? 1 : -1) * 0.3);
      g.add(stem);
    });
    if (fresh) g.scale.setScalar(1);
    else g.scale.setScalar(0.9);
    return g;
  }

  buildCigarette() {
    const g = new THREE.Group();
    // A small hand-rolled cigarette resting in the corner of the macaque's
    // mouth, angled up and out so the ember and smoke clear the muzzle.
    g.position.set(-0.015, 0.75, 0.30);
    g.rotation.set(-0.3, 0.6, 0.08);
    g.scale.setScalar(0.6);
    const paper = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.17, 8), paint(0xe8e0cc, 0.9));
    paper.rotation.x = Math.PI / 2;
    paper.position.z = 0.07;
    g.add(paper);
    const filter = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.05, 8), paint(0x8a5a34, 0.9));
    filter.rotation.x = Math.PI / 2;
    filter.position.z = -0.015;
    g.add(filter);
    const emberMat = new THREE.MeshStandardMaterial({
      color: 0xff7a2a, emissive: 0xff3a08, emissiveIntensity: 1.6, roughness: 0.35,
    });
    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), emberMat);
    ember.position.z = 0.16;
    g.add(ember);
    g.userData.ember = ember;
    return g;
  }

  buildSmoke() {
    const tex = getSmokeTexture();
    const count = 12;
    for (let i = 0; i < count; i++) {
      const material = new THREE.SpriteMaterial({
        map: tex, color: 0x9aa39c, transparent: true, depthWrite: false, depthTest: false, opacity: 0,
      });
      const sprite = new THREE.Sprite(material);
      sprite.scale.setScalar(0.08);
      sprite.position.set(0, 0.03, 0.17);
      this.cigarette.add(sprite);
      const life = 1.6 + Math.random() * 0.8;
      this.smokePuffs.push({
        sprite,
        age: (i / count) * life,
        life,
        drift: (Math.random() - 0.5) * 0.18,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  updateSmoke(dt, time) {
    if (!this.cigarette) return;
    const ember = this.cigarette.userData.ember;
    if (ember) ember.material.emissiveIntensity = 1.2 + Math.sin(time * 6.3) * 0.35;
    for (const puff of this.smokePuffs) {
      puff.age += dt;
      if (puff.age > puff.life) {
        puff.age = 0;
        puff.life = 1.5 + Math.random() * 1.0;
        puff.drift = (Math.random() - 0.5) * 0.18;
      }
      const t = puff.age / puff.life;
      puff.sprite.position.set(
        Math.sin(time * 1.3 + puff.phase) * 0.035 + puff.drift * t,
        0.03 + t * 0.55,
        0.17 + t * 0.12,
      );
      puff.sprite.scale.set(0.07 + t * 0.13, 0.17 + t * 0.3, 1);
      puff.sprite.material.opacity = Math.sin(Math.PI * t) * (this.dragUntil > time ? 0.7 : 0.55);
    }
  }

  buildRing() {
    const geo = new THREE.RingGeometry(0.62, 0.78, 40);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xdfae5e, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false,
    });
    const ring = new THREE.Mesh(geo, mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    this.group.add(ring);
    this.ring = ring;
  }

  setTargeted(on) {
    this.targeted = on;
  }

  /** Keep the follower out of walls, furniture and the pond. */
  tryMove(nx, nz) {
    const r = 0.3;
    const cols = this.colliders || [];
    for (const c of cols) {
      if (c.disabled || c.walkable || !c.solid) continue;
      const cos = Math.cos(c.ry || 0);
      const sin = Math.sin(c.ry || 0);
      const dx = nx - c.x;
      const dz = nz - c.z;
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      if (Math.abs(lx) < c.w / 2 + r && Math.abs(lz) < c.d / 2 + r) return false;
    }
    for (const o of this.obstacles || []) {
      if (Math.hypot(nx - o.x, nz - o.z) < (o.r || 0) + r) return false;
    }
    this.group.position.x = nx;
    this.group.position.z = nz;
    return true;
  }

  moveBy(dx, dz) {
    const gp = this.group.position;
    if (this.tryMove(gp.x + dx, gp.z + dz)) return true;
    if (!this.tryMove(gp.x + dx, gp.z)) {
      return this.tryMove(gp.x, gp.z + dz);
    }
    return true;
  }

  get nameKey() { return this.type === "panda" ? "name.panda" : "name.monkey"; }
  get whoKey() { return this.type === "panda" ? "who.panda" : "who.monkey"; }

  getAnchor() {
    return new THREE.Vector3(
      this.group.position.x,
      this.group.position.y + this.targetHeight * 0.92 + this.jumpY,
      this.group.position.z,
    );
  }

  getTriangleCount() {
    let n = this.triangles;
    if (!this.modelRoot) {
      this.proxy.group.traverse((o) => {
        if (o.isMesh && o.geometry?.index) n += o.geometry.index.count / 3;
        else if (o.isMesh && o.geometry?.attributes?.position) n += o.geometry.attributes.position.count / 3;
      });
    }
    return Math.round(n);
  }

  /* ---------- import a real model over the stand-in ---------- */
  setModel(object, name) {
    this.clearModel();
    this.proxy.group.visible = false;

    const holder = new THREE.Group();
    holder.add(object);
    // The Sketchfab macaque faces -Z; our Animal class treats +Z as forward.
    if (this.type === "monkey") holder.rotation.y = Math.PI;
    this.visual.add(holder);
    this.modelRoot = holder;
    this.modelName = name;

    // normalize height + rest on ground + center
    let box = new THREE.Box3().setFromObject(object);
    let size = box.getSize(new THREE.Vector3());
    const s = this.targetHeight / Math.max(size.y, 0.0001);
    object.scale.multiplyScalar(s);
    object.updateMatrixWorld(true);
    box = new THREE.Box3().setFromObject(object);
    size = box.getSize(new THREE.Vector3());
    object.position.x -= (box.min.x + box.max.x) / 2;
    object.position.z -= (box.min.z + box.max.z) / 2;
    object.position.y -= box.min.y;

    let tris = 0;
    object.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      const g = o.geometry;
      if (g?.index) tris += g.index.count / 3;
      else if (g?.attributes?.position) tris += g.attributes.position.count / 3;

      // Imported fur textures are usually pure white-ish. Tame the highlight
      // response a little so sunlit animals keep their texture detail.
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const mat of mats) {
        if (!mat || !mat.isMeshStandardMaterial) continue;
        mat.color?.multiplyScalar(0.6);
        mat.metalness = 0;
        mat.roughness = Math.max(0.84, mat.roughness ?? 0.8);
        mat.envMapIntensity = Math.min(mat.envMapIntensity ?? 1, 0.45);
      }
    });
    this.triangles = Math.round(tris);

    if (object.userData.animations?.length) {
      this.mixer = new THREE.AnimationMixer(object);
      this.mixer.clipAction(object.userData.animations[0]).play();
    }
    return this.triangles;
  }

  clearModel() {
    if (this.modelRoot) {
      this.visual.remove(this.modelRoot);
      disposeTree(this.modelRoot);
      this.modelRoot = null;
    }
    this.mixer = null;
    this.triangles = 0;
    this.proxy.group.visible = true;
  }

  /* ---------- interaction ---------- */
  interact(mode = "pet") {
    if (this.type === "panda" && (this.state === "eat" || this.state === "pet")) {
      return null;
    }
    const now = this.now ?? 0;
    this.stateStarted = now;
    this.nextTalk = now + 10;

    if (this.type === "panda") {
      if (mode === "feed") {
        this.state = "eat";
        this.stateUntil = now + 4.4;
        this.chewTimer = 0.12;
        this.snack.visible = true;
        if (this.snackVariants.length) {
          this.snackVariant = (this.snackVariant + 1) % this.snackVariants.length;
          this.snackVariants.forEach((model, i) => { model.visible = i === this.snackVariant; });
        }
        this.headLook.set(0, 0);
        this.spawnHearts(7);
        this.audio?.pandaMunch();
        return "line.panda.feed";
      }
      this.state = "pet";
      this.stateUntil = now + 2.6;
      this.snack.visible = false;
      this.spawnHearts(4);
      this.audio?.pandaChuff();
      return "line.panda.pet";
    }

    // The macaque performs a flip, then follows for a while.
    this.state = "play";
    this.stateUntil = now + 1.5;
    this.followUntil = now + 22;
    this.returning = false;
    this.jumpV = 4.4;
    this.spin = 0;
    this.spawnHearts(4);
    this.audio?.monkeyChirp();
    const lines = ["line.monkey.1", "line.monkey.2", "line.monkey.smoke", "line.monkey.follow"];
    return lines[(Math.random() * lines.length) | 0];
  }

  spawnHearts(n) {
    for (let i = 0; i < n; i++) {
      const mat = new THREE.SpriteMaterial({
        map: getHeartTexture(), transparent: true, depthWrite: false, opacity: 0.95,
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set(
        (Math.random() - 0.5) * 0.5,
        this.targetHeight * 0.95 + Math.random() * 0.2,
        (Math.random() - 0.5) * 0.3,
      );
      sp.scale.setScalar(0.16);
      sp.userData.life = 0;
      sp.userData.vx = (Math.random() - 0.5) * 0.25;
      sp.userData.vy = 0.55 + Math.random() * 0.3;
      this.group.add(sp);
      this.hearts.push(sp);
    }
  }

  /* ---------- per-frame ---------- */
  update(dt, time, player, lang) {
    this.now = time;
    if (this.mixer) this.mixer.update(dt);

    const gp = this.group.position;
    const dx = player.x - gp.x;
    const dz = player.z - gp.z;
    const dist = Math.hypot(dx, dz);

    // Facing and movement. Follow ends by walking home rather than simply
    // snapping to idle next to the player.
    if (this.state === "follow") {
      const want = Math.atan2(dx, dz);
      this.facing = lerpAngle(this.facing, want, 1 - Math.pow(0.01, dt));
      if (time > this.followUntil) {
        this.state = "return";
        this.returning = true;
        this.wanderTarget = this.home.clone();
        this.ui?.say(this, "line.monkey.bye", 3.6);
        this.audio?.monkeyChirp();
      } else {
        const stop = 2.0;
        // The macaque cannot climb the interior stair; wait outside while the
        // player is on an upper floor instead of following under the boards.
        const upstairs = (player.y || 0) > 1.15;
        if (dist > stop && !upstairs) {
          const sp = Math.min(dist > 7 ? 4.2 : 2.6, (dist - stop) * 2.2);
          this.moveBy((dx / dist) * sp * dt, (dz / dist) * sp * dt);
        }
      }
    } else if (this.state === "return") {
      const hx = this.home.x - gp.x;
      const hz = this.home.z - gp.z;
      const hd = Math.hypot(hx, hz);
      if (hd < 0.45) {
        this.state = "idle";
        this.returning = false;
        this.wanderTarget = null;
      } else {
        const sp = Math.min(1.8, hd * 2.2);
        this.moveBy((hx / hd) * sp * dt, (hz / hd) * sp * dt);
        this.facing = lerpAngle(this.facing, Math.atan2(hx, hz), 1 - Math.pow(0.02, dt));
      }
    } else if (dist < 7) {
      const want = Math.atan2(dx, dz);
      this.facing = lerpAngle(this.facing, want, 1 - Math.pow(0.001, dt));
    }
    this.group.rotation.y = this.facing;

    // ------------------------------------------------ panda pose
    if (this.type === "panda") {
      const eating = this.state === "eat";
      const petting = this.state === "pet";
      if ((eating || petting) && time > this.stateUntil) {
        this.state = "idle";
        this.stateUntil = 0;
        this.snack.visible = false;
      }

      const bob = Math.sin(time * 1.15) * 0.012;
      const chew = eating ? Math.sin(time * 10) * 0.006 : 0;
      this.visual.position.y = bob + chew;
      const breathe = 1 + Math.sin(time * 1.15) * 0.006;
      this.visual.scale.set(1, breathe, 1);
      this.visual.rotation.z += (((petting ? 0.07 : 0)) - this.visual.rotation.z) * Math.min(1, dt * 4);
      const nod = eating ? 0.012 + Math.sin(time * 10) * 0.01 : 0;
      this.visual.rotation.x += (nod - this.visual.rotation.x) * Math.min(1, dt * 5);

      if (this.parts.head) {
        const targetX = eating
          ? 0.50 + Math.sin(time * 12) * 0.08
          : petting ? 0.16 + Math.sin(time * 3.5) * 0.03
            : -0.02 + Math.sin(time * 0.7) * 0.02;
        this.parts.head.rotation.x += (targetX - this.parts.head.rotation.x) * Math.min(1, dt * 8);
        if (dist < 6 && !eating) {
          const yaw = Math.atan2(dx, dz) - this.facing;
          const clamped = Math.max(-0.7, Math.min(0.7, yaw));
          this.parts.head.rotation.y += (clamped - this.parts.head.rotation.y) * Math.min(1, dt * 4);
        } else {
          this.parts.head.rotation.y += (0 - this.parts.head.rotation.y) * Math.min(1, dt * 3);
        }
        if (eating) {
          this.chewTimer -= dt;
          if (this.chewTimer <= 0) {
            this.audio?.pandaMunch();
            this.chewTimer = 0.48 + Math.random() * 0.26;
          }
        }
      }
      this.snack.visible = eating;
      if (eating) {
        this.snack.rotation.z = -1.22 + Math.sin(time * 14) * 0.035;
        this.snack.rotation.x = 0.12 + Math.cos(time * 11) * 0.02;
      } else {
        this.snack.rotation.z = -1.22;
        this.snack.rotation.x = 0.12;
      }
    }

    // ------------------------------------------------ monkey pose
    if (this.type === "monkey") {
      // jump arc
      if (this.jumpV !== 0 || this.jumpY > 0) {
        this.jumpV -= 9.8 * dt;
        this.jumpY += this.jumpV * dt;
        if (this.jumpY <= 0) {
          this.jumpY = 0;
          this.jumpV = 0;
        }
      }
      this.visual.position.y = Math.abs(Math.sin(time * 1.6)) * 0.02 + this.jumpY;
      if (this.jumpY > 0) {
        this.spin = Math.min(Math.PI * 2, this.spin + dt * 13);
        this.visual.rotation.y = this.spin;
      } else {
        this.visual.rotation.y += (0 - this.visual.rotation.y) * Math.min(1, dt * 12);
        if (Math.abs(this.visual.rotation.y) < 0.01) this.visual.rotation.y = 0;
      }

      if (this.state === "play" && time > this.stateUntil) {
        this.state = "follow";
        this.stateUntil = this.followUntil;
      }

      // tail sway
      if (this.parts.tailSegs) {
        const speed = this.state === "follow" || this.state === "play" ? 7 : 2.2;
        this.parts.tailSegs.forEach((seg) => {
          seg.mesh.position.x = seg.base.x + Math.sin(time * speed + seg.phase) * 0.03;
          seg.mesh.position.y = seg.base.y + Math.sin(time * speed * 0.8 + seg.phase) * 0.015;
        });
      }

      // idle wander near home
      if (this.state === "idle" && dist > 6) {
        if (time > this.wanderAt) {
          const a = Math.random() * Math.PI * 2;
          const r = 1 + Math.random() * 3.5;
          this.wanderTarget = new THREE.Vector3(
            this.home.x + Math.cos(a) * r, 0, this.home.z + Math.sin(a) * r,
          );
          this.wanderAt = time + 3 + Math.random() * 3;
        }
        if (this.wanderTarget) {
          const wx = this.wanderTarget.x - gp.x;
          const wz = this.wanderTarget.z - gp.z;
          const wd = Math.hypot(wx, wz);
          if (wd > 0.25) {
            const sp = 0.75;
            this.moveBy((wx / wd) * sp * dt, (wz / wd) * sp * dt);
            const want = Math.atan2(wx, wz);
            this.facing = lerpAngle(this.facing, want, 1 - Math.pow(0.02, dt));
          } else {
            this.wanderTarget = null;
          }
        }
      }

      if (this.parts.head) {
        if (dist < 6) {
          const yaw = Math.atan2(dx, dz) - this.facing;
          const clamped = Math.max(-0.8, Math.min(0.8, yaw));
          this.parts.head.rotation.y += (clamped - this.parts.head.rotation.y) * Math.min(1, dt * 5);
        } else {
          this.parts.head.rotation.y += (Math.sin(time * 0.8) * 0.25 - this.parts.head.rotation.y) * Math.min(1, dt * 2);
        }
        this.parts.head.rotation.x = Math.sin(time * 1.3) * 0.04;
      }
      // Every few seconds the macaque takes a drag: a small lean back and a
      // thicker curl of smoke, instead of a permanently frozen cigarette.
      this.dragTimer -= dt;
      if (this.dragTimer <= 0) {
        this.dragUntil = time + 1.1;
        this.dragTimer = 5 + Math.random() * 5;
      }
      const drag = this.dragUntil > time;
      this.visual.rotation.x += (((drag ? -0.07 : 0)) - this.visual.rotation.x) * Math.min(1, dt * 6);
      this.updateSmoke(dt, time);
    }

    // ------------------------------------------------ face detail / idle talk
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkLeft = 0.13;
      this.blinkTimer = 2.6 + Math.random() * 4.2;
    }
    if (this.blinkLeft > 0) this.blinkLeft -= dt;
    if (this.parts.eyes) {
      const squint = this.blinkLeft > 0 ? 0.12 : (this.state === "pet" ? 0.46 : 1);
      for (const eye of this.parts.eyes) {
        const base = eye.userData.baseScaleY ?? eye.scale.y;
        eye.scale.y = base * squint;
      }
    }
    if (this.parts.ears) {
      this.parts.ears.forEach((ear, i) => {
        ear.rotation.z = Math.sin(time * 1.3 + i * 2.4) * 0.035;
      });
    }

    if (this.ui && this.state === "idle" && dist < 4.8 && time > this.nextTalk) {
      const keys = this.type === "panda"
        ? ["line.panda.idle1", "line.panda.idle2", "line.panda.idle3"]
        : ["line.monkey.idle1", "line.monkey.idle2", "line.monkey.idle3"];
      this.ui.say(this, keys[(Math.random() * keys.length) | 0], 4.2);
      this.nextTalk = time + 14 + Math.random() * 11;
    }

    // ------------------------------------------------ ring
    if (this.ring) {
      const target = this.targeted ? 0.72 : 0;
      const m = this.ring.material;
      m.opacity += (target - m.opacity) * Math.min(1, dt * 8);
      this.ring.scale.setScalar(1 + Math.sin(time * 3.2) * 0.04);
      this.ring.visible = m.opacity > 0.02;
    }

    // ------------------------------------------------ hearts
    for (let i = this.hearts.length - 1; i >= 0; i--) {
      const h = this.hearts[i];
      h.userData.life += dt;
      h.position.y += h.userData.vy * dt;
      h.position.x += h.userData.vx * dt;
      const t = h.userData.life / 1.5;
      h.material.opacity = Math.max(0, 1 - t);
      h.scale.setScalar(0.16 + t * 0.1);
      if (t >= 1) {
        this.group.remove(h);
        h.material.dispose();
        this.hearts.splice(i, 1);
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/*  dispose helpers                                                  */
/* ------------------------------------------------------------------ */

export function disposeTree(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry?.dispose?.();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m) continue;
      for (const k of Object.keys(m)) {
        const v = m[k];
        if (v && v.isTexture) v.dispose();
      }
      m.dispose?.();
    }
  });
}
