import * as THREE from "three";
import { t } from "./i18n.js?v=20261210-skytea7";

/*
 * 通天梯 / Sky Lift.
 *
 * A tall bamboo-and-brass lift behind the pavilion. It carries the player to
 * a small open deck at 72 m, where the grove becomes a map below. From the
 * top, a bamboo kite offers a scripted glide back down to the pond.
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

  // A few soft clouds below the deck make the height feel like a place,
  // rather than an empty camera above the grass.
  const clouds = new THREE.Group();
  const cloudMat = new THREE.SpriteMaterial({
    map: makeCloudTexture(), color: 0xc9d6de,
    transparent: true, opacity: 0.48, depthWrite: false, fog: false,
  });
  for (const [x, z, y, size] of [
    [-10, -4, 22, 24], [9, -7, 20, 21], [-4, 10, 17, 18],
    [13, 6, 24, 22], [-15, 9, 25, 20], [2, -14, 27, 25],
    [19, -11, 19, 20], [-20, -8, 20, 18],
  ]) {
    const cloud = new THREE.Sprite(cloudMat);
    cloud.position.set(x, y, z);
    cloud.scale.set(size, size * 0.48, 1);
    clouds.add(cloud);
  }
  group.add(clouds);

  // A small sign at the foot, facing the path from the pavilion.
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

  const car = new THREE.Group();
  car.name = "sky-lift-car";
  group.add(car);
  const floor = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.14, 3.3), M.woodDark);
  floor.position.y = -0.07;
  car.add(floor);
  for (const [x, z, w, d] of [
    [0, -1.67, 3.42, 0.08], [0, 1.67, 3.42, 0.08],
    [-1.67, 0, 0.08, 3.42], [1.67, 0, 0.08, 3.42],
  ]) {
    const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), M.gold);
    strip.position.set(x, 0.02, z);
    car.add(strip);
  }
  for (const [x, z] of [[-1.55, -1.55], [1.55, -1.55], [-1.55, 1.55], [1.55, 1.55]]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.12, 0.09), M.woodDark);
    post.position.set(x, 0.56, z);
    car.add(post);
  }
  for (const [x, z, w, d] of [
    [0, -1.56, 3.2, 0.07], [0, 1.56, 3.2, 0.07],
    [-1.56, 0, 0.07, 3.2], [1.56, 0, 0.07, 3.2],
  ]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.07, d), M.gold);
    rail.position.set(x, 1.08, z);
    car.add(rail);
  }

  const lanternLight = new THREE.PointLight(0xffc070, 1.25, 6, 1.7);
  lanternLight.position.set(0, 1.35, 0);
  car.add(lanternLight);

  // An open pergola frame and two small hanging lanterns turn the car into
  // a tiny sky pavilion rather than a bare wooden tray.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.07, 2.35, 0.07), M.woodDark);
      post.position.set(sx * 1.72, 1.17, sz * 1.72);
      car.add(post);
    }
  }
  for (const z of [-1.72, 1.72]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.07, 0.07), M.woodDark);
    beam.position.set(0, 2.35, z);
    car.add(beam);
  }
  for (const x of [-1.72, 1.72]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 3.5), M.woodDark);
    beam.position.set(x, 2.35, 0);
    car.add(beam);
  }
  const lanternMat = new THREE.MeshStandardMaterial({
    color: 0xffd7a1, transparent: true, opacity: 0.9,
    emissive: 0xff9b44, emissiveIntensity: 0.95,
  });
  for (const [lx, lz] of [[-1.25, 1.72], [1.25, -1.72]]) {
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.24, 0.16), lanternMat);
    lamp.position.set(lx, 1.92, lz);
    car.add(lamp);
  }
  const centerLamp = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.26), lanternMat);
  centerLamp.position.set(0, 2.02, 0);
  car.add(centerLamp);

  const rose = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.016, 6, 32), M.gold);
  rose.rotation.x = Math.PI / 2;
  rose.position.y = 0.015;
  car.add(rose);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.012, 0.018), M.gold);
    spoke.rotation.y = a;
    spoke.position.set(Math.cos(a) * 0.31, 0.015, Math.sin(a) * 0.31);
    car.add(spoke);
  }

  // A small brass telescope points out over the grove.
  const telescope = new THREE.Group();
  for (const [dx, dz] of [[-0.32, -0.12], [0.32, -0.12], [0, 0.34]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.9, 5), M.woodDark);
    leg.position.set(dx, 0.45, dz);
    leg.rotation.z = dx * 0.55;
    leg.rotation.x = -dz * 0.35;
    telescope.add(leg);
  }
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.085, 1.08, 10), M.gold);
  tube.position.set(0, 1.03, 0);
  tube.rotation.x = -0.6;
  tube.rotation.z = 0.12;
  telescope.add(tube);
  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(0.072, 12),
    new THREE.MeshBasicMaterial({ color: 0xa9d4e8, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
  );
  lens.position.set(0, 1.32, -0.43);
  lens.rotation.x = -0.6;
  telescope.add(lens);
  telescope.position.set(1.15, 0.02, -1.18);
  telescope.rotation.y = 0.8;
  car.add(telescope);

  // A folded bamboo kite waiting by the south rail.
  const kite = new THREE.Group();
  const paper = new THREE.Mesh(
    new THREE.PlaneGeometry(0.52, 0.38),
    new THREE.MeshStandardMaterial({
      color: 0xd9c08a, roughness: 0.86, side: THREE.DoubleSide,
      emissive: 0x2a1a08, emissiveIntensity: 0.2,
    }),
  );
  paper.rotation.x = -0.9;
  paper.position.y = 0.86;
  kite.add(paper);
  for (const rot of [0, Math.PI / 2]) {
    const spar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.62, 5), M.woodDark);
    spar.rotation.z = Math.PI / 2;
    spar.rotation.y = rot;
    spar.position.y = 0.86;
    kite.add(spar);
  }
  kite.position.set(-1.25, 0.02, 1.28);
  kite.scale.setScalar(0.82);
  car.add(kite);

  car.position.y = BASE_Y;
  group.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
  });

  return { group, car, clouds };
}

export class SkyLift {
  constructor({ scene, M, player, camera, interactions, audio, quest, ui, houseColliders, obstacles }) {
    this.player = player;
    this.camera = camera;
    this.interactions = interactions;
    this.audio = audio;
    this.quest = quest;
    this.ui = ui;
    this.mode = "idle";
    this.y = BASE_Y;
    this.glideT = 0;
    this.prevFov = camera.fov;

    const model = buildLiftModel(M);
    this.group = model.group;
    this.car = model.car;
    this.clouds = model.clouds;
    scene.add(this.group);

    // The moving car becomes a walkable deck at the top. Its rail colliders
    // only apply up there; at ground level their bottoms are far overhead.
    houseColliders.push(
      { x: BASE.x, y: TOP_Y - 0.06, z: BASE.z, w: 3.3, h: 0.12, d: 3.3, ry: 0, solid: false, walkable: true, disabled: false },
      { x: BASE.x, y: TOP_Y + 0.56, z: BASE.z - 1.7, w: 3.45, h: 1.12, d: 0.08, ry: 0, solid: true, walkable: false, disabled: false },
      { x: BASE.x, y: TOP_Y + 0.56, z: BASE.z + 1.7, w: 3.45, h: 1.12, d: 0.08, ry: 0, solid: true, walkable: false, disabled: false },
      { x: BASE.x - 1.7, y: TOP_Y + 0.56, z: BASE.z, w: 0.08, h: 1.12, d: 3.45, ry: 0, solid: true, walkable: false, disabled: false },
      { x: BASE.x + 1.7, y: TOP_Y + 0.56, z: BASE.z, w: 0.08, h: 1.12, d: 3.45, ry: 0, solid: true, walkable: false, disabled: false },
    );
    obstacles?.push({ x: BASE.x, z: BASE.z, r: 1.35, yMax: 1.5 });

    this.glideCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(BASE.x, TOP_Y, BASE.z),
      new THREE.Vector3(2, 28, -16),
      new THREE.Vector3(6, 23, -4),
      new THREE.Vector3(12, 15, 6),
      new THREE.Vector3(9, 5.5, 10),
      new THREE.Vector3(LANDING.x, 1.2, LANDING.z),
    ]);

    this.addInteractions();
  }

  addInteractions() {
    this.interactions.add({
      position: new THREE.Vector3(BASE.x, 0.9, BASE.z + 4.8),
      anchor: new THREE.Vector3(BASE.x, 1.55, BASE.z + 4.8),
      radius: 3.4,
      label: () => t("int.skyLift"),
      action: () => { this.startRide(1); return null; },
    });

    this.interactions.add({
      position: new THREE.Vector3(BASE.x, TOP_Y + 0.9, BASE.z - 0.8),
      anchor: new THREE.Vector3(BASE.x, TOP_Y + 1.55, BASE.z - 0.8),
      radius: 2.2,
      label: () => t("int.skyLiftDown"),
      action: () => { this.startRide(-1); return null; },
    });

    this.interactions.add({
      position: new THREE.Vector3(BASE.x, TOP_Y + 0.9, BASE.z + 1.5),
      anchor: new THREE.Vector3(BASE.x, TOP_Y + 1.55, BASE.z + 1.5),
      radius: 2.2,
      label: () => t("int.glide"),
      action: () => {
        if (!this.startGlide()) return null;
        return "line.glide";
      },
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
    this.player.sitAt(new THREE.Vector3(BASE.x, TOP_Y, BASE.z), Math.PI, 1.55);
    this.player.position.set(BASE.x, TOP_Y, BASE.z);
    this.prevFov = this.camera.fov;
    this.camera.fov = 70;
    this.camera.updateProjectionMatrix();
    this.audio?.chime?.();
    return true;
  }

  finishTop() {
    this.mode = "idle";
    this.player.riding = false;
    this.player.position.set(BASE.x, TOP_Y, BASE.z + 1.2);
    this.player.stand();
    this.player.yaw = -2.8;
    this.player.pitch = -0.55;
    const isNew = this.quest?.addEntry("lift");
    if (isNew) {
      this.audio?.chime?.();
      this.ui?.toast(t("lift.toast"), 4.5);
    }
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
    const dy = q.y - p.y;
    if (Math.abs(dx) + Math.abs(dz) > 0.0001) {
      this.player.yaw = Math.atan2(-dx, -dz);
    }
    // Keep the view near the horizon while the kite descends; following the
    // steep tangent would turn the whole flight into a top-down map.
    this.player.pitch = -0.18;
    if (this.glideT >= 1) this.finishGlide();
  }
}
