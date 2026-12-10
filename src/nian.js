import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { t } from "./i18n.js?v=20261210-skytea7";

const NIAN_URL = "./assets/models/nian.glb";
const GUN_URL = "./assets/models/nian_gun.glb";

function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

function makeGlowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,250,225,1)");
  g.addColorStop(0.22, "rgba(255,200,110,.9)");
  g.addColorStop(0.6, "rgba(255,110,40,.28)");
  g.addColorStop(1, "rgba(255,70,20,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSleeveTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#5a5342";
  ctx.fillRect(0, 0, 128, 128);
  // Fine woven linen instead of camouflage blotches.
  for (let i = 0; i < 128; i += 3) {
    ctx.fillStyle = i % 6 === 0 ? "rgba(28,26,19,0.22)" : "rgba(214,204,176,0.06)";
    ctx.fillRect(i, 0, 1, 128);
    ctx.fillRect(0, i, 128, 1);
  }
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = i % 2 ? "rgba(35,32,24,0.12)" : "rgba(232,220,190,0.05)";
    ctx.beginPath();
    ctx.ellipse(Math.random() * 128, Math.random() * 128, 3 + Math.random() * 9, 2 + Math.random() * 5, Math.random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

/**
 * A small, self-contained "Nian beast" easter-egg fight.
 * It lives outside the walking simulation: the player still moves normally,
 * but clicks/shoots at the beast and can be knocked around by its charges.
 */
export class NianFight {
  constructor({ scene, camera, player, ui, audio, renderer, onPlayerHit, onDefeat, onStart, onEnd }) {
    this.scene = scene;
    this.camera = camera;
    this.player = player;
    this.ui = ui;
    this.audio = audio;
    this.renderer = renderer;
    this.onPlayerHit = onPlayerHit;
    this.onDefeat = onDefeat;
    this.onStart = onStart;
    this.onEnd = onEnd;

    this.loader = new GLTFLoader();
    this.assetsPromise = null;
    this.active = false;
    this.phase = "idle";
    this.hp = 0;
    this.maxHp = 240;
    this.playerHp = 5;
    this.maxPlayerHp = 5;
    this.cooldown = 0;
    this.invuln = 0;
    this.attackTimer = 0;
    this.phaseTimer = 0;
    this.chargeDir = new THREE.Vector3();
    this.chargeHit = false;
    this.group = null;
    this.model = null;
    this.hitMeshes = [];
    this.modelHeight = 1.55;
    this.mixer = null;
    this.tracers = [];
    this.sparks = [];
    this.hitFlash = 0;
    this.recoil = 0;
    this.muzzleTimer = 0;
    this.obstacle = null;

    this.raycaster = new THREE.Raycaster();
    this.tmp = new THREE.Vector3();
    this.tmp2 = new THREE.Vector3();
    this.glowTex = makeGlowTexture();

    this._buildGun();
  }

  get busy() {
    return this.active;
  }

  get ready() {
    return !!this.model && !!this.group;
  }

  preload() {
    return this._loadAssets().then((ok) => {
      if (ok) this._precompile();
      return ok;
    });
  }

  _precompile() {
    if (!this.renderer || this._precompiled) return;
    this._precompiled = true;
    const gunWasVisible = this.gunRig.visible;
    const lightWasVisible = this.viewLight?.visible;
    const groupWasVisible = this.group?.visible;
    // compileAsync does not draw, but the objects need to be in the graph.
    this.gunRig.visible = true;
    if (this.viewLight) this.viewLight.visible = true;
    if (this.group) this.group.visible = true;
    const done = () => {
      if (this.active) {
        this.gunRig.visible = true;
        if (this.viewLight) this.viewLight.visible = true;
        if (this.group) this.group.visible = true;
        return;
      }
      this.gunRig.visible = gunWasVisible;
      if (this.viewLight) this.viewLight.visible = lightWasVisible;
      if (this.group) this.group.visible = groupWasVisible;
    };
    const jobs = [this.renderer.compileAsync(this.gunRig, this.camera, this.scene)];
    if (this.group) jobs.push(this.renderer.compileAsync(this.group, this.camera, this.scene));
    Promise.all(jobs).then(done).catch(done);
  }

  /* ------------------------------------------------------------ */
  /*  view model                                                   */
  /* ------------------------------------------------------------ */

  _buildGun() {
    this.gunRig = new THREE.Group();
    this.gunRig.visible = false;
    this.gunBase = new THREE.Vector3(0.17, -0.12, -0.62);
    this.gunRig.position.copy(this.gunBase);
    this.gunRig.rotation.set(0, 0.08, 0.03);
    this.gunRaise = 0;
    this.camera.add(this.gunRig);
    this._buildArms();

    // A short-range fill light keeps the weapon and gloves readable against a
    // night background without adding to the scene's light budget.
    this.viewLight = new THREE.PointLight(0xffd9a8, 0.32, 2.2, 0);
    this.viewLight.position.set(0.42, 0.05, -0.5);
    this.viewLight.userData.viewLight = true;
    this.viewLight.visible = false;
    this.camera.add(this.viewLight);
    if (!this.camera.parent) this.scene.add(this.camera);

    this.muzzle = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.glowTex,
      color: 0xffd08a,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    }));
    this.muzzle.renderOrder = 8;
    this.muzzle.scale.setScalar(0.5);
    this.muzzle.position.set(0, 0.09, -1.02);
    this.muzzle.visible = false;
    this.gunRig.add(this.muzzle);
  }

  _buildArms() {
    const sleeveTex = makeSleeveTexture();
    const sleeveMat = new THREE.MeshStandardMaterial({
      map: sleeveTex, color: 0x3f392d, roughness: 1, metalness: 0,
      emissive: new THREE.Color(0x0c0b08), emissiveIntensity: 0.5,
    });
    const gloveMat = new THREE.MeshStandardMaterial({
      color: 0x2c1d15, roughness: 0.62, metalness: 0.02,
      emissive: new THREE.Color(0x120a06), emissiveIntensity: 0.6,
    });
    const gloveHi = new THREE.MeshStandardMaterial({
      color: 0x452e20, roughness: 0.56, metalness: 0.03,
      emissive: new THREE.Color(0x150c07), emissiveIntensity: 0.55,
    });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x392318, roughness: 0.82 });
    const cordMat = new THREE.MeshStandardMaterial({
      color: 0x8e2a20, roughness: 0.85, emissive: 0x2a0603, emissiveIntensity: 0.45,
    });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xb08a45, roughness: 0.38, metalness: 0.6 });
    const arm = new THREE.Group();
    this.armGroup = arm;
    this.gunRig.add(arm);

    const capsule = (r, len, mat) => new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 3, 8), mat);

    const makeHand = (pos, yaw, roll, s = 1) => {
      const g = new THREE.Group();
      g.position.copy(pos);
      g.rotation.set(-0.08, yaw, roll);
      g.scale.setScalar(s);
      arm.add(g);

      const palm = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 9), gloveMat);
      palm.scale.set(0.9, 1.25, 1.55);
      palm.position.set(0.012, -0.005, 0.004);
      g.add(palm);

      // Padded back of the glove, facing the camera.
      const back = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 7), gloveHi);
      back.scale.set(0.7, 1.0, 1.2);
      back.position.set(0.034, 0.012, 0.0);
      g.add(back);

      // Four fingers crossing the top of the stock and curling over the far side.
      for (let i = 0; i < 4; i++) {
        const z = 0.055 - i * 0.03;
        const f = capsule(0.0105, 0.042, gloveMat);
        f.rotation.z = Math.PI / 2 - 0.2;
        f.rotation.y = 0.18;
        f.position.set(-0.018, 0.043 - Math.abs(i - 1.5) * 0.002, z);
        g.add(f);
        const tip = capsule(0.0095, 0.026, gloveMat);
        tip.rotation.z = 0.75;
        tip.position.set(-0.048, 0.024, z - 0.004);
        g.add(tip);
      }
      const thumb = capsule(0.0125, 0.038, gloveHi);
      thumb.rotation.x = Math.PI / 2 - 0.3;
      thumb.rotation.z = -0.35;
      thumb.position.set(0.043, 0.002, -0.035);
      g.add(thumb);
      return g;
    };

    makeHand(new THREE.Vector3(0.045, -0.045, 0.07), -0.28, -0.15, 1.0);
    makeHand(new THREE.Vector3(0.0, -0.035, -0.53), 0.25, 0.2, 0.92);

    const limb = (from, to, r0, r1, mat, radial = 10) => {
      const dir = new THREE.Vector3().subVectors(to, from);
      const len = dir.length();
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, len, radial, 1, false), mat);
      mesh.position.copy(from).addScaledVector(dir, 0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      arm.add(mesh);
      return mesh;
    };

    // Forearms run out of frame at the lower corners.
    limb(new THREE.Vector3(0.055, -0.075, 0.12), new THREE.Vector3(0.36, -0.50, 0.10), 0.030, 0.048, sleeveMat);
    limb(new THREE.Vector3(-0.01, -0.072, -0.49), new THREE.Vector3(-0.36, -0.48, -0.06), 0.026, 0.044, sleeveMat);
    // Cuff bands at the wrists.
    limb(new THREE.Vector3(0.052, -0.077, 0.10), new THREE.Vector3(0.064, -0.095, 0.14), 0.043, 0.044, leatherMat, 12);
    limb(new THREE.Vector3(-0.012, -0.074, -0.48), new THREE.Vector3(-0.022, -0.09, -0.44), 0.04, 0.041, leatherMat, 12);
    limb(new THREE.Vector3(0.054, -0.08, 0.11), new THREE.Vector3(0.058, -0.086, 0.122), 0.0455, 0.0455, cordMat, 12);
    limb(new THREE.Vector3(-0.014, -0.078, -0.473), new THREE.Vector3(-0.01, -0.082, -0.463), 0.0425, 0.0425, cordMat, 12);

    // Elliptical leather bands hug the stock instead of sitting on it as
    // floating slabs.
    for (const [z, y] of [[0.235, -0.062], [0.30, -0.086]]) {
      const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.028, 14, 1, false), leatherMat);
      wrap.position.set(0.002, y, z);
      wrap.rotation.x = Math.PI / 2 + 0.34;
      wrap.scale.x = 0.48;
      arm.add(wrap);
      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.006, 6, 5), goldMat);
      stud.position.set(0.031, y + 0.01, z);
      arm.add(stud);
    }

    // A knotted red charm hangs from the lever loop.
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), cordMat);
    knot.position.set(-0.004, -0.118, 0.02);
    arm.add(knot);
    for (const dx of [-0.013, 0.0, 0.012]) {
      const strand = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.105, 0.007), cordMat);
      strand.position.set(-0.004 + dx, -0.178, 0.02);
      strand.rotation.z = dx * 5.5;
      arm.add(strand);
    }
    const bead = new THREE.Mesh(new THREE.SphereGeometry(0.011, 7, 5), goldMat);
    bead.position.set(-0.004, -0.122, 0.02);
    arm.add(bead);

    arm.visible = false;
  }

  _setGunModel(object) {
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const length = Math.max(size.x, size.y, size.z, 0.001);
    const s = 1.42 / length;
    object.scale.multiplyScalar(s);
    // The model points along -Z. Put the butt at z = +0.42 so the grip and
    // trigger sit inside the frame, then scale to a view-model length.
    object.position.set(
      -center.x * s,
      -center.y * s,
      0.42 - (box.max.z - center.z) * s,
    );
    object.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false;
      o.receiveShadow = false;
      o.frustumCulled = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const mat of mats) {
        if (!mat) continue;
        mat.envMapIntensity = Math.min(mat.envMapIntensity ?? 1, 0.75);
        mat.roughness = Math.max(mat.roughness ?? 0.5, 0.72);
        mat.metalness = Math.min(mat.metalness ?? 0, 0.25);
        if (mat.color) mat.color.multiplyScalar(0.82);
        if (mat.emissive) { mat.emissive = new THREE.Color(0x1a1814); mat.emissiveIntensity = 0.5; }
      }
    });
    this.gunRig.add(object);
    this.gunModel = object;
    this.muzzle.position.set(0, 0.09, 0.42 - length * s - 0.015);
    if (this.armGroup) this.armGroup.visible = true;
  }

  /* ------------------------------------------------------------ */
  /*  assets                                                       */
  /* ------------------------------------------------------------ */

  async _loadAssets() {
    if (this.assetsPromise) return this.assetsPromise;
    this.assetsPromise = Promise.all([
      this.loader.loadAsync(NIAN_URL),
      this.loader.loadAsync(GUN_URL),
    ]).then(([nian, gun]) => {
      this._buildNian(nian);
      this._setGunModel(gun.scene);
      return true;
    }).catch((err) => {
      console.warn("[nian] model load", err);
      this.assetsPromise = null;
      return false;
    });
    return this.assetsPromise;
  }

  _buildNian(gltf) {
    const object = gltf.scene;
    // Remove the baked shadow-card plane from the scan.
    const remove = [];
    object.traverse((o) => {
      if (!o.isMesh) return;
      const name = `${o.name} ${o.material?.name || ""}`.toLowerCase();
      if (name.includes("sombra") || name.includes("shadow") || name.includes("plane")) {
        remove.push(o);
      }
    });
    for (const o of remove) o.parent?.remove(o);

    object.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false;
      o.receiveShadow = true;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const mat of mats) {
        if (!mat) continue;
        mat.metalness = 0;
        mat.roughness = Math.max(0.72, mat.roughness ?? 0.8);
        mat.envMapIntensity = Math.min(mat.envMapIntensity ?? 1, 0.55);
        if (mat.emissive) {
          mat.emissive = new THREE.Color(0x180302);
          mat.emissiveIntensity = 0.45;
        }
      }
      this.hitMeshes.push(o);
    });

    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    const s = 1.55 / Math.max(size.y, 0.001);
    object.scale.multiplyScalar(s);
    this.modelBaseScale = object.scale.x;
    object.updateMatrixWorld(true);
    const box2 = new THREE.Box3().setFromObject(object);
    object.position.x -= (box2.min.x + box2.max.x) / 2;
    object.position.z -= (box2.min.z + box2.max.z) / 2;
    object.position.y -= box2.min.y;
    // Lift the mask off the ground so the legs and body read below it,
    // the way a lion-dance head is carried at chest height.
    object.position.y += 0.9;
    this.modelBaseY = object.position.y;
    this.modelHeight = 1.55;

    this.group = new THREE.Group();
    this.group.add(object);
    this.model = object;

    // The scan is only the lion head. Give it a draped body, legs, tail and
    // contact shadow so it reads as a lion-dance beast, not a floating mask.
    this._buildNianBody();

    // A red ground ring makes the beast readable at night.
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.3, 1.55, 48),
      new THREE.MeshBasicMaterial({
        color: 0xc93a26,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    this.ring = ring;
    this.group.add(ring);
    this.group.visible = false;
    this.scene.add(this.group);

    if (gltf.animations?.length) {
      this.mixer = new THREE.AnimationMixer(object);
      this.mixer.clipAction(gltf.animations[0]).play();
    }
  }

  _buildNianBody() {
    const root = new THREE.Group();
    root.name = "nian-body";
    const red = new THREE.MeshStandardMaterial({
      color: 0x9c2f27, roughness: 0.9, metalness: 0.02,
      emissive: 0x280705, emissiveIntensity: 0.4,
    });
    const redDark = new THREE.MeshStandardMaterial({
      color: 0x6f1d19, roughness: 0.94, metalness: 0.01,
      emissive: 0x1d0504, emissiveIntensity: 0.35,
    });
    const gold = new THREE.MeshStandardMaterial({
      color: 0xc99b45, roughness: 0.72, metalness: 0.08,
      emissive: 0x3a2407, emissiveIntensity: 0.35,
    });
    const cream = new THREE.MeshStandardMaterial({
      color: 0xe6d4ad, roughness: 0.9, metalness: 0,
      emissive: 0x241d12, emissiveIntensity: 0.25,
    });
    const dark = new THREE.MeshStandardMaterial({ color: 0x2b2018, roughness: 0.95 });
    const add = (geo, mat, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.rotation.x = rx;
      m.rotation.z = rz;
      m.castShadow = false;
      m.receiveShadow = true;
      root.add(m);
      return m;
    };

    // Broad contact shadow in front of the feet, clearly visible from the
    // player's low viewpoint.
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(64, 64, 8, 64, 64, 62);
    grad.addColorStop(0, "rgba(0,0,0,0.66)");
    grad.addColorStop(0.55, "rgba(0,0,0,0.3)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 3.6),
      new THREE.MeshBasicMaterial({
        map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0.62,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, 0.018, -0.15);
    root.add(shadow);

    // Upright torso carried under the mask, so the player sees a chest and
    // legs below the chin instead of a head sitting directly on the ground.
    add(new THREE.SphereGeometry(0.7, 18, 14), red, 0, 0.72, -0.04, 1.34, 0.92, 0.78);
    add(new THREE.SphereGeometry(0.6, 16, 12), redDark, 0, 0.38, 0.02, 1.18, 0.56, 0.82);
    add(new THREE.SphereGeometry(0.52, 14, 10), gold, 0, 0.57, 0.19, 1.12, 0.5, 0.45);
    add(new THREE.BoxGeometry(1.02, 0.07, 0.06), gold, 0, 0.52, 0.52);
    add(new THREE.TorusGeometry(0.58, 0.035, 6, 24), gold, 0, 0.72, -0.04, 1.18, 0.85, 0.78, Math.PI / 2);

    // Shoulder mass and mane sit behind the mask but peek out at both sides.
    for (const sx of [-1, 1]) {
      add(new THREE.SphereGeometry(0.5, 14, 10), red, sx * 0.86, 1.08, -0.58, 1.0, 0.78, 1.15);
      add(new THREE.TorusGeometry(0.33, 0.035, 6, 18), gold, sx * 0.86, 0.86, -0.55, 1.0, 0.7, 1.0, Math.PI / 2);
      for (let i = 0; i < 4; i++) {
        add(new THREE.ConeGeometry(0.075, 0.28, 4), i % 2 ? gold : redDark,
          sx * (0.92 + i * 0.07), 0.5 - i * 0.05, -0.7 + i * 0.18, 1, 1, 1, Math.PI, sx * 0.1);
      }
    }

    // Front legs are set wide under the chest and read below the jaw.
    for (const [x, z, front] of [
      [-0.6, 0.14, 1], [0.6, 0.14, 1],
      [-0.72, -1.15, 0], [0.72, -1.15, 0],
    ]) {
      add(new THREE.CylinderGeometry(front ? 0.17 : 0.15, 0.13, 0.68, 8), red, x, 0.34, z);
      add(new THREE.TorusGeometry(0.15, 0.025, 6, 14), gold, x, 0.56, z, 1, 1, 1, Math.PI / 2);
      add(new THREE.SphereGeometry(0.15, 10, 8), redDark, x, 0.13, z + 0.08, 1.1, 0.7, 1.2);
      add(new THREE.BoxGeometry(0.23, 0.07, 0.29), gold, x, 0.04, z + 0.13);
      for (const cx of [-0.065, 0, 0.065]) {
        add(new THREE.ConeGeometry(0.022, 0.09, 4), cream, x + cx, 0.03, z + 0.28, 1, 1, 1, Math.PI / 2);
      }
    }

    // Lion-dance performers' feet below the cloth.
    for (const [x, z] of [[-0.25, -0.2], [0.25, -0.2], [-0.27, -0.95], [0.27, -0.95]]) {
      add(new THREE.CylinderGeometry(0.07, 0.06, 0.3, 6), cream, x, 0.17, z);
      add(new THREE.BoxGeometry(0.15, 0.06, 0.22), dark, x, 0.03, z + 0.03);
    }

    // Curling tail, offset so it is visible beside the body.
    add(new THREE.CylinderGeometry(0.07, 0.1, 0.78, 7), redDark, 0.72, 0.9, -1.5, 1, 1, 1, -0.65);
    add(new THREE.SphereGeometry(0.17, 10, 8), gold, 0.9, 1.22, -1.72, 1, 1.1, 1);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      add(new THREE.ConeGeometry(0.06, 0.22, 4), red,
        Math.cos(a) * 0.12 + 0.9, 1.22 + Math.sin(a) * 0.12, -1.76, 1, 1, 1, a);
    }

    // Gold spine ridge along the back.
    for (let i = 0; i < 5; i++) {
      add(new THREE.ConeGeometry(0.08, 0.18, 4), gold, 0, 1.22 - i * 0.04, -0.5 - i * 0.25, 1, 1, 1, 0.35);
    }

    // Count body hits too, but the head still does double damage.
    root.traverse((o) => { if (o.isMesh && o !== shadow) this.hitMeshes.push(o); });
    this.group.add(root);
  }

  /* ------------------------------------------------------------ */
  /*  fight lifecycle                                              */
  /* ------------------------------------------------------------ */

  async start() {
    if (this.active) return false;
    this.active = true;
    this.phase = "wake";
    this.phaseTimer = 0;
    this.attackTimer = 0;
    this.hp = this.maxHp;
    this.playerHp = this.maxPlayerHp;
    this.cooldown = 0;
    this.invuln = 0;
    this.hitFlash = 0;
    this.gunRaise = 0;
    this.gunRig.visible = true;
    if (this.viewLight) this.viewLight.visible = true;
    this.ui.showNian(true);
    this.ui.setBossHp(1, t("nian.state.wake"));
    this.ui.setNianHearts(this.playerHp, this.maxPlayerHp);
    this.ui.toast(t("nian.waking"), 2.8);
    this.audio.roar();

    const ok = await this._loadAssets();
    if (!ok) {
      this._finish(false);
      this.ui.toast(t("nian.loadFail"), 3.4);
      return false;
    }
    this._spawn();
    this.phase = "stalk";
    this.phaseTimer = 0;
    this.attackTimer = 2.2;
    this.ui.setBossHp(1, t("nian.state.stalk"));
    this.ui.toast(t("nian.start"), 4.0);
    this.onStart?.();
    return true;
  }

  _spawn() {
    if (!this.group) return;
    const spawn = this.tmp.set(0, 0, 2.0);
    this.group.position.copy(spawn);
    this.group.visible = true;
    if (this.model) this.model.position.y = this.modelBaseY || 0;
    if (this.ring) this.ring.scale.setScalar(1);
    this.group.scale.setScalar(1);
    if (!this.obstacle) {
      this.obstacle = { x: spawn.x, z: spawn.z, r: 2.4 };
      this.player.obstacles.push(this.obstacle);
    }
    this.obstacle.x = spawn.x;
    this.obstacle.z = spawn.z;
    const dx = this.player.position.x - spawn.x;
    const dz = this.player.position.z - spawn.z;
    this.group.rotation.y = Math.atan2(dx, dz);
  }

  _finish(victory) {
    const wasActive = this.active;
    this.active = false;
    this.phase = "idle";
    this.gunRig.visible = false;
    if (this.viewLight) this.viewLight.visible = false;
    this.muzzle.visible = false;
    if (this.group) this.group.visible = false;
    if (this.obstacle) {
      const i = this.player.obstacles.indexOf(this.obstacle);
      if (i >= 0) this.player.obstacles.splice(i, 1);
      this.obstacle = null;
    }
    this.ui.showNian(false);
    this.ui.setPrompt(null);
    if (wasActive) this.onEnd?.(victory);
  }

  _lose() {
    this.ui.toast(t("nian.lost"), 4.2);
    this.audio.roar();
    this._finish(false);
  }

  defeat() {
    if (!this.active || this.phase === "defeat") return;
    this.phase = "defeat";
    this.phaseTimer = 0;
    this.ui.setBossHp(0, t("nian.state.defeat"));
    this.audio.chime();
    this.onDefeat?.();
  }

  /* ------------------------------------------------------------ */
  /*  shooting                                                     */
  /* ------------------------------------------------------------ */

  shoot() {
    if (!this.active || !this.model || this.cooldown > 0) return false;
    this.cooldown = 0.34;
    this.muzzleTimer = 0.085;
    this.muzzle.visible = true;
    this.muzzle.material.rotation = Math.random() * Math.PI;
    this.recoil = 1;
    this.audio.shot();

    this.raycaster.setFromCamera({ x: 0, y: 0 }, this.camera);
    const hits = this.raycaster.intersectObjects(this.hitMeshes, false);
    const hit = hits[0];
    const end = hit
      ? hit.point.clone()
      : this.raycaster.ray.at(45, new THREE.Vector3());
    this._tracer(this.muzzle.getWorldPosition(new THREE.Vector3()), end, !!hit);

    if (hit) {
      const head = hit.point.y - this.group.position.y > this.modelHeight * 0.62;
      const damage = head ? 26 : 12;
      this.hp = Math.max(0, this.hp - damage);
      this.hitFlash = 1;
      this._spark(hit.point, head ? 0xffd27a : 0xff7a4a, head ? 0.38 : 0.26);
      this.audio.hit();
      this.ui.setBossHp(this.hp / this.maxHp, t(head ? "nian.state.head" : "nian.state.hit"));
      if (this.hp <= 0) this.defeat();
    }
    return true;
  }

  _tracer(from, to, hit) {
    const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
    const mat = new THREE.LineBasicMaterial({
      color: hit ? 0xffd08a : 0xffb36b,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    this.scene.add(line);
    this.tracers.push({ line, life: 0 });
  }

  _spark(position, color, size) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.glowTex,
      color,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    sprite.position.copy(position);
    sprite.scale.setScalar(size);
    this.scene.add(sprite);
    this.sparks.push({ sprite, life: 0, base: size });
  }

  /* ------------------------------------------------------------ */
  /*  boss brain                                                   */
  /* ------------------------------------------------------------ */

  _damagePlayer() {
    if (this.invuln > 0 || this.playerHp <= 0) return;
    this.invuln = 1.4;
    this.playerHp--;
    this.ui.setNianHearts(this.playerHp, this.maxPlayerHp);
    this.onPlayerHit?.();
    this.audio.hit();
    if (this.playerHp <= 0) this._lose();
  }

  _beginCharge() {
    const gp = this.group.position;
    const dx = this.player.position.x - gp.x;
    const dz = this.player.position.z - gp.z;
    const d = Math.hypot(dx, dz) || 1;
    this.chargeDir.set(dx / d, 0, dz / d);
    this.chargeHit = false;
    this.phase = "charge";
    this.phaseTimer = 0;
    this.ui.setBossHp(this.hp / this.maxHp, t("nian.state.charge"));
    this.audio.roar();
  }

  _beginStomp() {
    this.phase = "stomp";
    this.phaseTimer = 0;
    this.chargeHit = false;
    this.ui.setBossHp(this.hp / this.maxHp, t("nian.state.stomp"));
    this.audio.drum();
  }

  update(dt, time) {
    // Fade tracers and sparks even when the fight is over.
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life += dt;
      tr.line.material.opacity = Math.max(0, 0.9 * (1 - tr.life / 0.18));
      if (tr.life >= 0.18) {
        this.scene.remove(tr.line);
        tr.line.geometry.dispose();
        tr.line.material.dispose();
        this.tracers.splice(i, 1);
      }
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life += dt;
      const k = s.life / 0.34;
      s.sprite.material.opacity = Math.max(0, 1 - k);
      s.sprite.scale.setScalar(s.base * (1 + k * 1.8));
      if (k >= 1) {
        this.scene.remove(s.sprite);
        s.sprite.material.dispose();
        this.sparks.splice(i, 1);
      }
    }
    if (!this.active) return;

    this.cooldown = Math.max(0, this.cooldown - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.muzzleTimer = Math.max(0, this.muzzleTimer - dt);
    this.hitFlash = Math.max(0, this.hitFlash - dt * 3);
    this.muzzle.visible = this.muzzleTimer > 0;

    // Gun raise, idle sway and recoil.
    this.recoil += (0 - this.recoil) * Math.min(1, dt * 16);
    this.gunRaise = Math.min(1, this.gunRaise + dt * 4.2);
    const raise = 1 - Math.pow(1 - this.gunRaise, 3);
    const bob = Math.sin(time * 1.7) * 0.004 + Math.sin(time * 0.9 + 1.3) * 0.002;
    // Portrait phones have much less horizontal room; shrink and move the
    // weapon down so it does not cover the beast or the fire button.
    const phone = this.camera.aspect < 0.9;
    if (this.gunRig.scale.x !== (phone ? 0.72 : 1)) {
      this.gunRig.scale.setScalar(phone ? 0.72 : 1);
    }
    this.gunRig.position.set(
      this.gunBase.x + (phone ? 0.045 : 0),
      this.gunBase.y + (phone ? -0.012 : 0) + bob - this.recoil * 0.012 - (1 - raise) * 0.26,
      this.gunBase.z - this.recoil * 0.05 + (1 - raise) * 0.08,
    );
    this.gunRig.rotation.set(
      -0.22 * (1 - raise) + this.recoil * 0.055,
      0.08 - this.recoil * 0.02,
      0.03 - this.recoil * 0.018,
    );

    if (!this.model || !this.group) return;
    if (this.mixer) this.mixer.update(dt);

    const gp = this.group.position;
    const dx = this.player.position.x - gp.x;
    const dz = this.player.position.z - gp.z;
    const dist = Math.hypot(dx, dz);
    if (this.obstacle) { this.obstacle.x = gp.x; this.obstacle.z = gp.z; }
    // Keep the beast from swallowing the camera; it attacks at arm's length.
    if (dist < 4.05 && dist > 0.001) {
      const k = 4.05 - dist;
      gp.x -= (dx / dist) * k;
      gp.z -= (dz / dist) * k;
    }
    const wantYaw = Math.atan2(dx, dz);
    this.group.rotation.y = lerpAngle(this.group.rotation.y, wantYaw, 1 - Math.pow(0.002, dt));
    this.model.position.y = (this.modelBaseY || 0) + Math.sin(time * 2.2) * 0.022 + (this.phase === "defeat" ? -this.phaseTimer * 0.35 : 0);
    if (this.ring) {
      this.ring.material.opacity = 0.24 + Math.sin(time * 3.2) * 0.08;
      this.ring.scale.setScalar(1 + Math.sin(time * 2.1) * 0.04);
    }
    const baseScale = this.modelBaseScale || 1;
    if (this.hitFlash > 0) {
      const k = 1 + this.hitFlash * 0.035;
      this.model.scale.setScalar(baseScale * k);
    } else {
      this.model.scale.setScalar(baseScale);
    }

    this.phaseTimer += dt;
    if (this.phase === "defeat") {
      this.group.rotation.y += dt * 0.7;
      this.group.scale.multiplyScalar(Math.max(0.2, 1 - dt * 0.85));
      if (this.phaseTimer > 1.6) {
        this.group.visible = false;
        this.ui.toast(t("nian.defeated"), 5.0);
        this.audio.chime();
        this._finish(true);
      }
      return;
    }

    if (this.phase === "stalk") {
      if (dist > 5.8) {
        const sp = 0.85;
        gp.x += (dx / Math.max(dist, 0.001)) * sp * dt;
        gp.z += (dz / Math.max(dist, 0.001)) * sp * dt;
      }
      this.attackTimer -= dt;
      if (this.attackTimer <= 0) {
        if (dist < 4.2) this._beginStomp();
        else this._beginCharge();
      }
    } else if (this.phase === "stomp") {
      if (!this.chargeHit && this.phaseTimer > 0.42) {
        this.chargeHit = true;
        this.audio.drum();
        if (dist < 4.2) this._damagePlayer();
      }
      if (this.phaseTimer > 0.9) {
        this.phase = "rest";
        this.phaseTimer = 0;
        this.ui.setBossHp(this.hp / this.maxHp, t("nian.state.rest"));
      }
    } else if (this.phase === "charge") {
      if (dist > 5.0) {
        const sp = 5.4;
        gp.x += this.chargeDir.x * sp * dt;
        gp.z += this.chargeDir.z * sp * dt;
      }
      if (!this.chargeHit && dist < 5.3) {
        this.chargeHit = true;
        this._damagePlayer();
      }
      if (this.phaseTimer > 0.95) {
        this.phase = "rest";
        this.phaseTimer = 0;
        this.ui.setBossHp(this.hp / this.maxHp, t("nian.state.rest"));
      }
    } else if (this.phase === "rest") {
      if (this.phaseTimer > 1.0) {
        this.phase = "stalk";
        this.phaseTimer = 0;
        this.attackTimer = 2.3 + Math.random() * 1.2;
        this.ui.setBossHp(this.hp / this.maxHp, t("nian.state.stalk"));
      }
    }
  }
}
