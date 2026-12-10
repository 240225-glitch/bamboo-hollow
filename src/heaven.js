import * as THREE from "three";
import { t } from "./i18n.js?v=20261210-skytea9";

/*
 * 天庭 / The Heavenly Court.
 *
 * The floating terrace reached by the sky lift. A marble square with a jade
 * balustrade, a southern gate, a small star pavilion, a pool and a welcome
 * stele. The lift's own arrival and glide interactions are wired here.
 */

export const HEAVEN = {
  y: 32,
  center: new THREE.Vector3(0, 32, -23),
  arrival: new THREE.Vector3(0, 32, -18.2),
  launch: new THREE.Vector3(0, 32, -14.2),
};

function makeMarbleTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#ece6d7";
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 18; i++) {
    ctx.strokeStyle = `rgba(150,145,128,${0.05 + Math.random() * 0.08})`;
    ctx.lineWidth = 0.5 + Math.random() * 1.2;
    ctx.beginPath();
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + 20, y + 50, x - 30, y + 110, x + 45, y + 170);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  tex.anisotropy = 4;
  return tex;
}

function makePlaqueTexture(title, sub) {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#17342f";
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = "rgba(223,174,94,.8)";
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 496, 112);
  ctx.fillStyle = "#f4dfad";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "500 46px 'Songti SC', 'STSong', serif";
  ctx.fillText(title, 256, 55);
  ctx.fillStyle = "rgba(230,210,168,.55)";
  ctx.font = "500 15px 'Segoe UI', sans-serif";
  ctx.fillText(sub, 256, 96);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeStarPoolTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, "#1a4b5a");
  g.addColorStop(0.7, "#0b2632");
  g.addColorStop(1, "#2d5964");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * 58;
    ctx.fillStyle = Math.random() > 0.75 ? "rgba(255,225,160,.9)" : "rgba(210,235,255,.7)";
    ctx.beginPath();
    ctx.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, Math.random() * 1.2 + 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCloudTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  for (const [x, y, r] of [[38, 66, 36], [72, 54, 42], [94, 74, 28], [55, 80, 24]]) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(255,252,245,.75)");
    g.addColorStop(0.55, "rgba(246,244,238,.32)");
    g.addColorStop(1, "rgba(240,238,230,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function addColumn(group, M, x, z, h, r, mat) {
  const col = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.12, h, 10), mat);
  col.position.set(x, h / 2, z);
  group.add(col);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.55, r * 1.65, 0.12, 10), M.gold);
  base.position.set(x, 0.06, z);
  group.add(base);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.45, r * 1.25, 0.1, 10), M.gold);
  cap.position.set(x, h - 0.05, z);
  group.add(cap);
}

export function createHeaven({
  scene, M, player, interactions, quest, audio, ui,
  houseColliders, obstacles, onDescend, onGlide,
}) {
  const group = new THREE.Group();
  group.name = "heavenly-court";
  group.position.copy(HEAVEN.center);
  scene.add(group);

  const marble = new THREE.MeshStandardMaterial({
    map: makeMarbleTexture(), color: 0xffffff, roughness: 0.6, metalness: 0.04,
  });
  const jade = new THREE.MeshStandardMaterial({ color: 0x4f7d70, roughness: 0.42, metalness: 0.18 });
  const cloud = new THREE.MeshStandardMaterial({ color: 0xdce5e4, roughness: 0.9, transparent: true, opacity: 0.6 });

  // A square floating terrace, big enough for the gate and the star pavilion.
  const deck = new THREE.Mesh(new THREE.BoxGeometry(19, 0.5, 19), marble);
  deck.position.y = -0.25;
  group.add(deck);
  for (const [x, z, w, d] of [
    [0, -9.55, 19.3, 0.12], [0, 9.55, 19.3, 0.12],
    [-9.55, 0, 0.12, 19.3], [9.55, 0, 0.12, 19.3],
  ]) {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), M.gold);
    trim.position.set(x, 0.02, z);
    group.add(trim);
  }

  // A pale stone underside and a skirt of cloud.
  const underside = new THREE.Mesh(
    new THREE.CylinderGeometry(13.2, 2.4, 5.0, 4),
    new THREE.MeshStandardMaterial({ color: 0xd8e1e0, roughness: 0.9, metalness: 0.02 }),
  );
  underside.rotation.y = Math.PI / 4;
  underside.position.y = -2.8;
  group.add(underside);
  const cloudMat = new THREE.SpriteMaterial({
    map: makeCloudTexture(), color: 0xf0f3f0,
    transparent: true, opacity: 0.55, depthWrite: false, fog: false,
  });
  for (const [x, z, y, size] of [
    [-8, -4, -1.6, 14], [8, -5, -1.9, 15], [-7, 7, -1.4, 12],
    [8, 7, -2.2, 13], [0, -9, -2.0, 16], [0, 9, -1.8, 15],
    [-10, 0, -2.6, 13], [10, 0, -2.4, 14],
  ]) {
    const puff = new THREE.Sprite(cloudMat);
    puff.position.set(x, y, z);
    puff.scale.set(size, size * 0.45, 1);
    puff.visible = false;
    group.add(puff);
  }

  // A simple jade rail around the whole terrace.
  for (const [x, z, w, d] of [
    [0, -9.25, 18.5, 0.08], [0, 9.25, 18.5, 0.08],
    [-9.25, 0, 0.08, 18.5], [9.25, 0, 0.08, 18.5],
  ]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.08, d), M.gold);
    rail.position.set(x, 0.92, z);
    group.add(rail);
    const jadeRail = new THREE.Mesh(new THREE.BoxGeometry(w * 0.98, 0.13, Math.max(d, 0.12)), jade);
    jadeRail.position.set(x, 0.62, z);
    group.add(jadeRail);
  }
  for (const x of [-9.25, -4.6, 0, 4.6, 9.25]) {
    for (const z of [-9.25, 9.25]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.02, 0.12), marble);
      post.position.set(x, 0.51, z);
      group.add(post);
    }
  }
  for (const z of [-4.6, 0, 4.6]) {
    for (const x of [-9.25, 9.25]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.02, 0.12), marble);
      post.position.set(x, 0.51, z);
      group.add(post);
    }
  }

  // Gold rings inlaid in the floor.
  for (const r of [6.2, 3.2]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.035, 6, 48), M.gold);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.01;
    group.add(ring);
  }

  // The southern gate: 南天门.
  const gateZ = 9.1;
  for (const x of [-2.4, 2.4]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.52, 3.3, 0.52), marble);
    post.position.set(x, 1.65, gateZ);
    group.add(post);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.14, 0.72), M.gold);
    cap.position.set(x, 3.35, gateZ);
    group.add(cap);
  }
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.34, 0.62), marble);
  lintel.position.set(0, 3.28, gateZ);
  group.add(lintel);
  const gatePlaque = new THREE.Mesh(
    new THREE.PlaneGeometry(2.3, 0.55),
    new THREE.MeshStandardMaterial({
      map: makePlaqueTexture("南天门", "THE SOUTHERN GATE"),
      roughness: 0.7, emissive: 0x1a2118, emissiveIntensity: 0.35,
    }),
  );
  gatePlaque.position.set(0, 3.0, gateZ + 0.32);
  group.add(gatePlaque);
  const gatePlaqueIn = gatePlaque.clone();
  gatePlaqueIn.position.set(0, 3.0, gateZ - 0.32);
  gatePlaqueIn.rotation.y = Math.PI;
  group.add(gatePlaqueIn);
  const gateCap = new THREE.Mesh(
    new THREE.ConeGeometry(3.1, 0.36, 4),
    new THREE.MeshStandardMaterial({ color: 0x6f9a8b, roughness: 0.45, metalness: 0.16 }),
  );
  gateCap.rotation.y = Math.PI / 4;
  gateCap.position.set(0, 3.58, gateZ);
  group.add(gateCap);

  // A small star pavilion at the north end.
  const pavX = 5.2;
  const pavZ = -7.7;
  const dais = new THREE.Mesh(new THREE.CylinderGeometry(3.3, 3.5, 0.22, 8), marble);
  dais.position.set(pavX, 0.11, pavZ);
  group.add(dais);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    addColumn(group, M, pavX + Math.cos(a) * 2.35, pavZ + Math.sin(a) * 2.35, 2.65, 0.13, marble);
  }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.45, 1.25, 6), jade);
  roof.position.set(pavX, 3.25, pavZ);
  group.add(roof);
  const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), M.gold);
  finial.position.set(pavX, 4.05, pavZ);
  group.add(finial);
  const altar = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.65, 0.6, 8), marble);
  altar.position.set(pavX, 0.5, pavZ);
  group.add(altar);
  const orb = new THREE.Mesh(
    new THREE.SphereGeometry(0.2, 16, 10),
    new THREE.MeshStandardMaterial({
      color: 0xffe6ad, roughness: 0.2, metalness: 0.1,
      emissive: 0xff9b44, emissiveIntensity: 1.0,
    }),
  );
  orb.position.set(pavX, 1.0, pavZ);
  group.add(orb);
  const pavLight = new THREE.PointLight(0xffd0a0, 1.7, 8, 1.6);
  pavLight.position.set(pavX, 1.6, pavZ);
  group.add(pavLight);

  // A star pool on the east side.
  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(2.15, 40),
    new THREE.MeshBasicMaterial({ map: makeStarPoolTexture(), transparent: true }),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(-5.6, 0.02, -2.4);
  group.add(pool);
  const poolRim = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.07, 6, 40), jade);
  poolRim.rotation.x = Math.PI / 2;
  poolRim.position.set(-5.6, 0.05, -2.4);
  group.add(poolRim);

  // Lantern posts at the four corners.
  for (const [x, z] of [[-8.2, -8.2], [8.2, -8.2], [-8.2, 8.2], [8.2, 8.2]]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.8, 6), M.woodDark);
    post.position.set(x, 0.9, z);
    group.add(post);
    const lamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.32, 0.24),
      new THREE.MeshStandardMaterial({
        color: 0xffedc0, transparent: true, opacity: 0.9,
        emissive: 0xffa444, emissiveIntensity: 0.9,
      }),
    );
    lamp.position.set(x, 1.92, z);
    group.add(lamp);
  }

  // The arrival stele, facing the lift exit.
  const stele = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.35, 0.18), marble);
  stele.position.set(-3.2, 0.675, 3.8);
  group.add(stele);
  const steleCap = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.14, 0.24), M.gold);
  steleCap.position.set(-3.2, 1.41, 3.8);
  group.add(steleCap);
  const stelePlaque = new THREE.Mesh(
    new THREE.PlaneGeometry(0.82, 0.42),
    new THREE.MeshStandardMaterial({
      map: makePlaqueTexture("天梯到达", "SKY LIFT ARRIVAL"),
      roughness: 0.75, emissive: 0x1a2118, emissiveIntensity: 0.3,
    }),
  );
  stelePlaque.position.set(-3.2, 0.82, 3.71);
  group.add(stelePlaque);

  group.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
  });

  // The deck and edge rails exist for the player's feet.
  houseColliders.push(
    { x: 0, y: HEAVEN.y - 0.08, z: -23, w: 18.4, h: 0.16, d: 18.4, ry: 0, solid: false, walkable: true, disabled: false },
    { x: 0, y: HEAVEN.y + 0.55, z: -9.3, w: 18.5, h: 1.1, d: 0.1, ry: 0, solid: true, walkable: false, disabled: false },
    { x: 0, y: HEAVEN.y + 0.55, z: 9.3, w: 18.5, h: 1.1, d: 0.1, ry: 0, solid: true, walkable: false, disabled: false },
    { x: -9.3, y: HEAVEN.y + 0.55, z: -23, w: 0.1, h: 1.1, d: 18.5, ry: 0, solid: true, walkable: false, disabled: false },
    { x: 9.3, y: HEAVEN.y + 0.55, z: -23, w: 0.1, h: 1.1, d: 18.5, ry: 0, solid: true, walkable: false, disabled: false },
    { x: -2.4, y: HEAVEN.y + 1.65, z: -13.9, w: 0.55, h: 3.3, d: 0.55, ry: 0, solid: true, walkable: false, disabled: false },
    { x: 2.4, y: HEAVEN.y + 1.65, z: -13.9, w: 0.55, h: 3.3, d: 0.55, ry: 0, solid: true, walkable: false, disabled: false },
  );
  // The cab's glass shell is a visual marker, not a walk-in room.
  obstacles?.push(
    { x: 0, z: -23, r: 1.35, yMin: 31.5, yMax: 36.5 },
    { x: -5.6, z: -25.4, r: 2.3, yMin: 31.5, yMax: 33.0 },
  );

  // Interactions.
  interactions.add({
    position: new THREE.Vector3(0, HEAVEN.y + 0.9, -21.0),
    anchor: new THREE.Vector3(0, HEAVEN.y + 1.55, -21.0),
    radius: 2.4,
    label: () => t("int.skyLiftDown"),
    action: () => { onDescend?.(); return null; },
  });
  interactions.add({
    position: new THREE.Vector3(0, HEAVEN.y + 0.9, -14.8),
    anchor: new THREE.Vector3(0, HEAVEN.y + 1.55, -14.8),
    radius: 2.4,
    label: () => t("int.glide"),
    action: () => {
      if (!onGlide?.()) return null;
      return "line.glide";
    },
  });
  interactions.add({
    position: new THREE.Vector3(-3.2, HEAVEN.y + 0.8, -19.2),
    anchor: new THREE.Vector3(-3.2, HEAVEN.y + 1.35, -19.2),
    radius: 4.0,
    label: () => t("int.heavenStele"),
    action: () => {
      const isNew = quest?.addEntry("heaven");
      if (isNew) { audio?.chime?.(); ui?.toast(t("heaven.toast"), 4.5); }
      return "line.heaven.arrive";
    },
  });

  return { group, update: () => {} };
}
