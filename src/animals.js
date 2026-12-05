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
  for (const s of [-1, 1]) {
    addMesh(head, SPHERE_LO, black, [s * 0.3, 0.3, -0.02], [0, 0, 0], [0.15, 0.15, 0.1]);
    // eye patch
    addMesh(head, SPHERE_LO, black, [s * 0.155, 0.045, 0.33], [0, 0, s * 0.25], [0.1, 0.13, 0.055]);
    addMesh(head, SPHERE_LO, eye, [s * 0.155, 0.045, 0.385], [0, 0, 0], [0.037, 0.042, 0.03]);
    addMesh(head, SPHERE_LO, paint(0xffffff, 0.2), [s * 0.143, 0.062, 0.404], [0, 0, 0], [0.012, 0.012, 0.012]);
  }
  // nose
  addMesh(head, SPHERE_LO, black, [0, -0.1, 0.4], [0, 0, 0], [0.06, 0.045, 0.045]);

  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { group: g, parts: { head, body } };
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

    this.buildRing();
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
  interact() {
    const now = performance.now() / 1000;
    this.stateStarted = now;
    if (this.type === "panda") {
      this.state = "eat";
      this.stateUntil = now + 3.0;
      this.spawnHearts(5);
      this.headLook.set(0, 0);
      const keys = ["line.panda.1", "line.panda.2", "line.panda.3", "line.panda.feed"];
      return keys[(Math.random() * keys.length) | 0];
    }
    // monkey
    this.state = "play";
    this.stateUntil = now + 1.0;
    this.jumpV = 3.6;
    this.spawnHearts(3);
    return Math.random() > 0.45 ? "line.monkey.follow" : "line.monkey.2";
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
    if (this.mixer) this.mixer.update(dt);

    const gp = this.group.position;
    const dx = player.x - gp.x;
    const dz = player.z - gp.z;
    const dist = Math.hypot(dx, dz);

    // face the player when close
    if (this.state !== "follow" && dist < 7) {
      const want = Math.atan2(dx, dz);
      this.facing = lerpAngle(this.facing, want, 1 - Math.pow(0.001, dt));
    } else if (this.state === "follow") {
      const want = Math.atan2(dx, dz);
      this.facing = lerpAngle(this.facing, want, 1 - Math.pow(0.01, dt));
      const stop = 2.1;
      if (dist > stop) {
        const sp = Math.min(2.4, (dist - stop) * 2.0);
        gp.x += (dx / dist) * sp * dt;
        gp.z += (dz / dist) * sp * dt;
      }
      if (time > this.stateUntil) {
        this.state = "idle";
        this.stateUntil = 0;
        this.wanderTarget = this.home.clone();
      }
    }
    this.group.rotation.y = this.facing;

    // ------------------------------------------------ panda pose
    if (this.type === "panda") {
      const eating = this.state === "eat";
      if (eating && time > this.stateUntil) this.state = "idle";

      const bob = Math.sin(time * 1.15) * 0.012;
      this.visual.position.y = bob;
      this.visual.scale.setScalar(1 + Math.sin(time * 1.15) * 0.006);

      if (this.parts.head) {
        const targetX = eating ? 0.42 + Math.sin(time * 9) * 0.07 : -0.02 + Math.sin(time * 0.7) * 0.02;
        this.parts.head.rotation.x += (targetX - this.parts.head.rotation.x) * Math.min(1, dt * 8);
        // look toward player
        if (dist < 6 && !eating) {
          const yaw = Math.atan2(dx, dz) - this.facing;
          const clamped = Math.max(-0.7, Math.min(0.7, yaw));
          this.parts.head.rotation.y += (clamped - this.parts.head.rotation.y) * Math.min(1, dt * 4);
        } else {
          this.parts.head.rotation.y += (0 - this.parts.head.rotation.y) * Math.min(1, dt * 3);
        }
      }
    }

    // ------------------------------------------------ monkey pose
    if (this.type === "monkey") {
      // jump arc
      if (this.jumpV !== 0 || this.jumpY > 0) {
        this.jumpV -= 9.8 * dt;
        this.jumpY += this.jumpV * dt;
        if (this.jumpY <= 0) { this.jumpY = 0; this.jumpV = 0; }
      }
      this.visual.position.y = Math.abs(Math.sin(time * 1.6)) * 0.02 + this.jumpY;
      if (this.jumpY > 0) this.visual.rotation.y += dt * 9;

      if (this.state === "play" && time > this.stateUntil) {
        this.state = "follow";
        this.stateUntil = time + 10;
      }

      // tail sway
      if (this.parts.tailSegs) {
        const speed = this.state === "follow" ? 7 : 2.2;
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
            gp.x += (wx / wd) * sp * dt;
            gp.z += (wz / wd) * sp * dt;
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
