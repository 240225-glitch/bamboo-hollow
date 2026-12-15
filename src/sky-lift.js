import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { t } from "./i18n.js?v=20261210-skytea9";

/*
 * 通天梯 / Sky Lift.
 *
 * A bamboo-and-brass mast behind the pavilion, carrying an open-source
 * Grab3D elevator cabin up to the floating heavenly court. The cabin is the
 * only moving piece; the island, gate and guest interactions live in
 * src/heaven.js.
 */

const BASE = { x: 0, z: -23 };
const BASE_Y = 0.22;
const TOP_Y = 32;
const SPEED = 8.4;
const GLIDE_SECONDS = 10;
const LANDING = new THREE.Vector3(4.2, 0, 12.2);

function makeCloudTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  for (const [x, y, r] of [[40, 64, 38], [74, 54, 44], [94, 72, 30], [58, 78, 26]]) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(255,250,238,.9)");
    g.addColorStop(0.55, "rgba(244,242,232,.48)");
    g.addColorStop(1, "rgba(240,238,230,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSignTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#2d2418";
  ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = "rgba(223,174,94,.7)";
  ctx.lineWidth = 2;
  ctx.strokeRect(5, 5, 246, 54);
  ctx.fillStyle = "#f2d79a";
  ctx.font = "500 30px 'Songti SC', 'STSong', serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("通天梯", 128, 25);
  ctx.fillStyle = "rgba(225,202,154,.55)";
  ctx.font = "500 11px 'Segoe UI', sans-serif";
  ctx.fillText("S K Y   L I F T", 128, 49);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildLiftModel(M) {
  const group = new THREE.Group();
  group.name = "sky-lift";
  group.position.set(BASE.x, 0, BASE.z);

  const stone = new THREE.Mesh(new THREE.CylinderGeometry(2.15, 2.35, 0.2, 12), M.stone);
  stone.position.y = 0.1;
  group.add(stone);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.06, 8, 40), M.gold);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.22;
  group.add(ring);

  // Two bamboo guide rails and a brass ladder up the back.
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x8b7b4a,
    roughness: 0.76,
    metalness: 0.08,
  });
  const mastH = TOP_Y + 4;
  for (const sx of [-1.95, 1.95]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, mastH, 7), poleMat);
    pole.position.set(sx, mastH / 2, 0);
    group.add(pole);
  }
  for (let y = 5; y < TOP_Y + 1; y += 6) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.06, 0.06), M.gold);
    step.position.set(0, y, -1.92);
    group.add(step);
  }
  const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, mastH, 5), M.gold);
  cable.position.set(0, mastH / 2, -2.05);
  group.add(cable);

  const beacon = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.24, 0),
    new THREE.MeshStandardMaterial({
      color: 0xffd48a, metalness: 0.5, roughness: 0.26,
      emissive: 0x7a3d0d, emissiveIntensity: 0.9,
    }),
  );
  beacon.position.y = TOP_Y + 3.4;
  group.add(beacon);

  // A few soft clouds below the island make the height feel like a place.
  const clouds = new THREE.Group();
  const cloudMat = new THREE.SpriteMaterial({
    map: makeCloudTexture(), color: 0xc9d6de,
    transparent: true, opacity: 0.48, depthWrite: false, fog: false,
  });
  for (const [x, z, y, size] of [
    [-10, -4, 22, 24], [9, -7, 20, 21], [-4, 10, 17, 18],
    [13, 6, 24, 22], [-15, 9, 25, 20], [2, -14, 27, 25],
    [19, -11, 19, 18], [-20, -8, 20, 18],
  ]) {
    const cloud = new THREE.Sprite(cloudMat);
    cloud.position.set(x, y, z);
    cloud.scale.set(size, size * 0.48, 1);
    clouds.add(cloud);
  }
  // The old floating cloud puffs read as glowing blobs from the grove at
  // night; keep the object in the model for future use but do not render it.
  clouds.visible = false;
  group.add(clouds);

  // A small sign at the foot, to the right of the car.
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.45, 0.36),
    new THREE.MeshStandardMaterial({
      map: makeSignTexture(), roughness: 0.8, side: THREE.DoubleSide,
      emissive: 0x281504, emissiveIntensity: 0.35,
    }),
  );
  sign.position.set(2.05, 1.2, 2.35);
  group.add(sign);
  for (const sx of [1.43, 2.67]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.4, 6), M.woodDark);
    post.position.set(sx, 0.7, 2.35);
    group.add(post);
  }

  group.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
  });

  return { group, clouds };
}

export class SkyLift {
  constructor({ scene, M, player, camera, interactions, audio, quest, ui, obstacles, topArrival, glideLaunch }) {
    this.player = player;
    this.camera = camera;
    this.audio = audio;
    this.quest = quest;
    this.ui = ui;
    this.mode = "idle";
    this.y = BASE_Y;
    this.glideT = 0;
    this.prevFov = camera.fov;
    this.topArrival = topArrival ? topArrival.clone() : new THREE.Vector3(0, TOP_Y, -19.6);
    this.glideLaunch = glideLaunch ? glideLaunch.clone() : new THREE.Vector3(0, TOP_Y, -14.2);

    const model = buildLiftModel(M);
    this.group = model.group;
    this.clouds = model.clouds;
    scene.add(this.group);

    this.car = new THREE.Group();
    this.car.name = "sky-lift-car";
    this.car.position.y = BASE_Y;
    this.group.add(this.car);

    // The moving cab is the open-source Grab3D elevator model. The rest of
    // the tower stays as a bamboo/brass scaffold, so the glass cab reads as
    // the actual machine.
    const loader = new GLTFLoader();
    loader.load(
      new URL("../assets/models/elevator/elevator.glb", import.meta.url).href,
      (gltf) => {
        const source = gltf.scene.getObjectByName("elevator_cabin");
        if (!source) return;
        // The Grab3D PBR is very bright under the grove's exposure; warm it
        // down so the white cab sits inside the bamboo palette.
        gltf.scene.traverse((obj) => {
          if (!obj.isMesh) return;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const mat of mats) {
            if (!mat || mat.userData.bhTinted) continue;
            mat.userData.bhTinted = true;
            if (!mat.transparent && mat.color) mat.color.multiplyScalar(0.74);
            if (mat.roughness !== undefined) mat.roughness = Math.max(0.55, mat.roughness);
            if (mat.envMapIntensity !== undefined) mat.envMapIntensity = 0.65;
          }
        });
        const cabin = source.clone(true);
        cabin.traverse((obj) => {
          if (!obj.isMesh) return;
          obj.castShadow = false;
          obj.receiveShadow = true;
        });
        cabin.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(cabin);
        const size = box.getSize(new THREE.Vector3());
        const k = 2.15 / Math.max(size.y, 0.001);
        cabin.scale.multiplyScalar(k);
        cabin.updateMatrixWorld(true);
        const b2 = new THREE.Box3().setFromObject(cabin);
        const c = b2.getCenter(new THREE.Vector3());
        cabin.position.x -= c.x;
        cabin.position.z -= c.z;
        cabin.position.y -= b2.min.y;
        cabin.rotation.y = Math.PI;
        this.car.add(cabin);
        this.cabin = cabin;

        // One open-source landing module at the foot and one at the top make
        // the glass cab read as a real elevator rather than a floating box.
        const portal = new THREE.Group();
        for (const name of ["elevator_body", "elevator_glass_shaft", "elevator_glow_arrows"]) {
          const part = gltf.scene.getObjectByName(name);
          if (!part) continue;
          const copy = part.clone(true);
          copy.scale.multiplyScalar(k);
          copy.rotation.y = Math.PI;
          portal.add(copy);
        }
        const basePortal = portal.clone(true);
        basePortal.position.set(0, BASE_Y, 0);
        this.group.add(basePortal);
      },
      undefined,
      (err) => console.warn("[sky-lift] elevator model failed", err),
    );

    // The stone base blocker is ground-only. The island has its own blocker
    // around the open cab, so the player never gets pushed off the deck.
    obstacles?.push({ x: BASE.x, z: BASE.z, r: 1.35, yMax: 1.5 });

    this.glideCurve = new THREE.CatmullRomCurve3([
      this.glideLaunch.clone(),
      new THREE.Vector3(2, 28, -8),
      new THREE.Vector3(6, 23, 0),
      new THREE.Vector3(12, 15, 7),
      new THREE.Vector3(9, 5.5, 10),
      new THREE.Vector3(LANDING.x, 1.2, LANDING.z),
    ]);

    interactions.add({
      position: new THREE.Vector3(BASE.x, 0.9, BASE.z + 4.8),
      anchor: new THREE.Vector3(BASE.x, 1.55, BASE.z + 4.8),
      radius: 3.4,
      label: () => t("int.skyLift"),
      action: () => { this.startRide(1); return null; },
    });
  }

  startRide(dir) {
    if (this.mode !== "idle") return false;
    if (dir > 0 && this.y >= TOP_Y - 0.5) return false;
    if (dir < 0 && this.y <= BASE_Y + 0.5) return false;
    this.mode = dir > 0 ? "up" : "down";
    this.player.riding = true;
    this.player.sitAt(new THREE.Vector3(BASE.x, this.y, BASE.z), Math.PI, 1.55);
    this.player.position.set(BASE.x, this.y, BASE.z);
    this.audio?.chime?.();
    return true;
  }

  startGlide() {
    if (this.mode !== "idle" || this.y < TOP_Y - 1) return false;
    this.mode = "glide";
    this.glideT = 0;
    this.player.riding = true;
    this.player.sitAt(this.glideLaunch.clone(), Math.PI, 1.55);
    this.player.position.copy(this.glideLaunch);
    this.prevFov = this.camera.fov;
    this.camera.fov = 70;
    this.camera.updateProjectionMatrix();
    this.audio?.chime?.();
    return true;
  }

  finishTop() {
    this.mode = "idle";
    this.player.riding = false;
    this.player.position.copy(this.topArrival);
    this.player.stand();
    this.player.yaw = 0;
    this.player.pitch = -0.05;
    const isNew = this.quest?.addEntry("lift");
    if (isNew) this.audio?.chime?.();
    this.ui?.toast(t("heaven.arrive"), 4.5);
  }

  finishBottom() {
    this.mode = "idle";
    this.player.riding = false;
    this.player.position.set(BASE.x, 0, BASE.z + 4.8);
    this.player.stand();
    this.player.yaw = 0;
    this.player.pitch = -0.05;
  }

  finishGlide() {
    this.mode = "idle";
    this.player.riding = false;
    this.camera.fov = this.prevFov;
    this.camera.updateProjectionMatrix();
    this.player.position.set(LANDING.x, 0, LANDING.z);
    this.player.stand();
    this.player.pitch = -0.05;
    this.y = BASE_Y;
    this.car.position.y = this.y;
  }

  update(dt) {
    if (this.clouds) this.clouds.rotation.y += dt * 0.006;

    if (this.mode === "up" || this.mode === "down") {
      const dir = this.mode === "up" ? 1 : -1;
      this.y = THREE.MathUtils.clamp(this.y + dir * SPEED * dt, BASE_Y, TOP_Y);
      this.car.position.y = this.y;
      this.player.position.set(BASE.x, this.y, BASE.z);
      if (this.player.seated) this.player.seated.pos.set(BASE.x, this.y, BASE.z);
      if (this.mode === "up" && this.y >= TOP_Y) this.finishTop();
      else if (this.mode === "down" && this.y <= BASE_Y) this.finishBottom();
      return;
    }

    if (this.mode !== "glide") return;
    this.glideT = Math.min(1, this.glideT + dt / GLIDE_SECONDS);
    const p = this.glideCurve.getPointAt(this.glideT);
    const q = this.glideCurve.getPointAt(Math.min(1, this.glideT + 0.012));
    this.player.position.copy(p);
    if (this.player.seated) this.player.seated.pos.copy(p);
    const dx = q.x - p.x;
    const dz = q.z - p.z;
    if (Math.abs(dx) + Math.abs(dz) > 0.0001) {
      this.player.yaw = Math.atan2(-dx, -dz);
    }
    // Stay near the horizon while the kite descends; following the steep
    // tangent would turn the flight into a top-down map.
    this.player.pitch = -0.18;
    if (this.glideT >= 1) this.finishGlide();
  }
}
