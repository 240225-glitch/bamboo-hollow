import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { t } from "./i18n.js";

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
  ctx.fillStyle = "#4b4a35";
  ctx.fillRect(0, 0, 128, 128);
  const colors = ["#343a29", "#5e5c40", "#2d2d22", "#72704f"];
  for (let i = 0; i < 26; i++) {
    ctx.fillStyle = colors[i % colors.length];
    ctx.beginPath();
    ctx.ellipse(
      Math.random() * 128, Math.random() * 128,
      5 + Math.random() * 16, 3 + Math.random() * 10,
      Math.random() * Math.PI, 0, Math.PI * 2,
    );
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.5, 3);
  return tex;
}

/**
 * A small, self-contained "Nian beast" easter-egg fight.
 * It lives outside the walking simulation: the player still moves normally,
 * but clicks/shoots at the beast and can be knocked around by its charges.
 */
export class NianFight {
  constructor({ scene, camera, player, ui, audio, onPlayerHit, onDefeat, onStart, onEnd }) {
    this.scene = scene;
    this.camera = camera;
    this.player = player;
    this.ui = ui;
    this.audio = audio;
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
    this.modelHeight = 1.95;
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
    return this._loadAssets();
  }

  /* ------------------------------------------------------------ */
  /*  view model                                                   */
  /* ------------------------------------------------------------ */

  _buildGun() {
    this.gunRig = new THREE.Group();
    this.gunRig.visible = false;
    this.gunRig.position.set(0.17, -0.20, -0.50);
    this.camera.add(this.gunRig);
    this._buildArms();
    this.viewLight = new THREE.PointLight(0xffe0b0, 0.65, 1.05, 2);
    this.viewLight.position.set(0.22, -0.12, -0.38);
    this.viewLight.userData.viewLight = true;
    this.viewLight.visible = false;
    this.camera.add(this.viewLight);
    if (!this.camera.parent) this.scene.add(this.camera);

    this.muzzle = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.glowTex,
      color: 0xffd08a,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }));
    this.muzzle.scale.setScalar(0.55);
    this.muzzle.position.set(0, 0, -0.84);
    this.muzzle.visible = false;
    this.gunRig.add(this.muzzle);
  }

  _buildArms() {
    const sleeveTex = makeSleeveTexture();
    const sleeveMat = new THREE.MeshStandardMaterial({
      map: sleeveTex, color: 0xb0a886, roughness: 0.92, metalness: 0,
      emissive: new THREE.Color(0x14140f), emissiveIntensity: 0.5,
    });
    const gloveMat = new THREE.MeshStandardMaterial({
      color: 0x35251a, roughness: 0.78,
      emissive: new THREE.Color(0x160b06), emissiveIntensity: 0.5,
    });
    const cuffMat = new THREE.MeshStandardMaterial({ color: 0x2b2a21, roughness: 0.9 });
    const arm = new THREE.Group();
    this.armGroup = arm;
    this.gunRig.add(arm);

    const glove = (pos, rot, sx, sy, sz) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz, 2, 2, 2), gloveMat);
      mesh.position.copy(pos);
      mesh.rotation.set(rot[0], rot[1], rot[2]);
      arm.add(mesh);
      for (let i = 0; i < 3; i++) {
        const finger = new THREE.Mesh(new THREE.BoxGeometry(sx * 0.28, sy * 0.2, sz * 0.5), gloveMat);
        finger.position.set(pos.x - sx * 0.6, pos.y + (i - 1) * sy * 0.2, pos.z + sz * 0.3);
        finger.rotation.set(rot[0], rot[1], rot[2]);
        arm.add(finger);
      }
      const thumb = new THREE.Mesh(new THREE.BoxGeometry(sx * 0.4, sy * 0.28, sz * 0.55), gloveMat);
      thumb.position.set(pos.x + sx * 0.55, pos.y + sy * 0.1, pos.z - sz * 0.04);
      thumb.rotation.set(rot[0], rot[1], rot[2]);
      arm.add(thumb);
    };

    const rightHand = new THREE.Vector3(0.015, -0.058, 0.08);
    const leftHand = new THREE.Vector3(0.012, -0.086, -0.36);
    glove(rightHand, [0.12, 0.06, 0.06], 0.07, 0.09, 0.12);
    glove(leftHand, [0.06, -0.04, -0.04], 0.062, 0.082, 0.13);

    const cuff = (hand) => {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.048, 0.07, 8), sleeveMat);
      c.position.copy(hand);
      c.position.y -= 0.075;
      c.rotation.x = Math.PI / 2;
      arm.add(c);
    };
    cuff(rightHand);
    cuff(leftHand);

    // A small red charm ties the weapon to the New Year theme.
    const ribbon = new THREE.Mesh(
      new THREE.BoxGeometry(0.075, 0.18, 0.018),
      new THREE.MeshStandardMaterial({ color: 0xa5251c, roughness: 0.85, emissive: 0x3a0805, emissiveIntensity: 0.4 }),
    );
    ribbon.position.set(0.06, -0.13, 0.2);
    arm.add(ribbon);

    arm.visible = false;
  }

  _setGunModel(object) {
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    const s = 1.2 / Math.max(size.x, size.y, size.z, 0.001);
    object.scale.multiplyScalar(s);
    object.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false;
      o.receiveShadow = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const mat of mats) {
        if (!mat) continue;
        mat.envMapIntensity = Math.min(mat.envMapIntensity ?? 1, 0.75);
        if (mat.emissive) { mat.emissive = new THREE.Color(0x1a1814); mat.emissiveIntensity = 0.5; }
      }
    });
    this.gunRig.add(object);
    this.gunModel = object;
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
    const s = 1.95 / Math.max(size.y, 0.001);
    object.scale.multiplyScalar(s);
    this.modelBaseScale = object.scale.x;
    object.updateMatrixWorld(true);
    const box2 = new THREE.Box3().setFromObject(object);
    object.position.x -= (box2.min.x + box2.max.x) / 2;
    object.position.z -= (box2.min.z + box2.max.z) / 2;
    object.position.y -= box2.min.y;
    this.modelBaseY = object.position.y;
    this.modelHeight = 1.95;

    this.group = new THREE.Group();
    this.group.add(object);
    this.model = object;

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
    this.muzzleTimer = 0.065;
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

    // Gun sway and recoil.
    this.recoil += (0 - this.recoil) * Math.min(1, dt * 16);
    this.gunRig.position.y = -0.20 + Math.sin(time * 1.7) * 0.004 - this.recoil * 0.012;
    this.gunRig.position.z = -0.50 - this.recoil * 0.05;
    this.gunRig.rotation.x = this.recoil * 0.055;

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
