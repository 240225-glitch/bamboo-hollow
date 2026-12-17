import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { placeFurniture } from "./furniture.js?v=20261210-skytea9";
import { t } from "./i18n.js?v=20261210-skytea9";

/*
 * A compact tea cellar under the east garden, built as a prototype for the
 * "天井—茶窖—星图" vertical slice.
 *
 * - Entrance: open stone stair from the garden down to -3.0 m.
 * - Room: 6.4 x 5.0 m, rock face feature walls, stone floor / ceiling.
 * - Skywell: a 1.05 m shaft through the ceiling up to a stone wellhead; the
 *   ground mesh is cut open by world.js using CELLAR.holes.
 * - Caisson: an octagonal star-map ring around the shaft, using the Suzhou
 *   star chart (public domain).
 */

export const CELLAR = {
  room: { x: 6.4, z: -11.0, w: 6.4, d: 5.0, floor: -3.0, ceil: -0.15 },
  stair: { x: 6.4, z0: -5.4, w: 1.9, steps: 12, rise: 0.25, run: 0.283 },
  shaft: { x: 6.4, z: -11.0, r: 0.72, top: 0.55 },
  holes: [
    { kind: "rect", x1: 5.35, z1: -5.35, x2: 7.45, z2: -8.5 },
    { kind: "circle", x: 6.4, z: -11.0, r: 0.86 },
  ],
  obstacles: [
    // The wellhead blocks walking at ground level, but the shaft is overhead
    // in the cellar: the same circle must not become an invisible wall around
    // the light shaft below.
    { x: 6.4, z: -11.0, r: 1.15, yMin: -0.75 },
    // Star-atlas desk below ground: keep the player from walking through it.
    { x: 8.35, z: -12.96, r: 0.58, yMax: -0.2 },
  ],
};

function scaleBoxUV(geo, w, h, d, tile = 1.2) {
  const uv = geo.attributes.uv;
  if (!uv) return;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      uv.setXY(idx, uv.getX(idx) * dims[f][0] / tile, uv.getY(idx) * dims[f][1] / tile);
    }
  }
  uv.needsUpdate = true;
}

export function createCellar(scene, M, { interactions, audio, quest, player, obstacles = [], onStarAtlas }) {
  const R = CELLAR.room;
  const S = CELLAR.stair;
  const group = new THREE.Group();
  group.name = "tea-cellar";
  scene.add(group);

  const colliders = [];
  const buckets = new Map();

  const box = (w, h, d, x, y, z, mat, { tile = 1.2, collider = null, ry = 0, cast = true } = {}) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    if (tile > 0) scaleBoxUV(geo, w, h, d, tile);
    geo.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)),
      new THREE.Vector3(1, 1, 1),
    ));
    if (!buckets.has(mat)) buckets.set(mat, []);
    buckets.get(mat).push(geo);
    if (collider) {
      colliders.push({
        x, y, z, w, h, d, ry,
        solid: collider.solid !== false,
        walkable: !!collider.walkable,
        ceiling: !!collider.ceiling,
        disabled: false,
      });
    }
  };

  const flushStatic = () => {
    for (const [mat, geos] of buckets) {
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    buckets.clear();
  };

  /* ---------------- floor / walls / ceiling ---------------- */
  const fy = R.floor;
  const cy = R.ceil;
  const roomH = cy - fy;
  const midY = (fy + cy) / 2;

  box(R.w + 0.5, 0.3, R.d + 0.5, R.x, fy - 0.15, R.z, M.stone, {
    tile: 1.1, collider: { walkable: true },
  });

  // north wall (behind the star scroll)
  box(R.w, roomH, 0.32, R.x, midY, R.z - R.d / 2 - 0.16, M.stoneDark, {
    tile: 1.4, collider: {},
  });
  // west / east
  box(0.32, roomH, R.d, R.x - R.w / 2 - 0.16, midY, R.z, M.stoneDark, {
    tile: 1.4, collider: {},
  });
  box(0.32, roomH, R.d, R.x + R.w / 2 + 0.16, midY, R.z, M.stoneDark, {
    tile: 1.4, collider: {},
  });
  // south wall, with the stair opening on the east side
  const southZ = R.z + R.d / 2 + 0.16;
  const openHalf = S.w / 2 + 0.1;
  const southLeft = (R.w / 2 - openHalf);
  box(southLeft, roomH, 0.32, R.x - openHalf - southLeft / 2, midY, southZ, M.stoneDark, {
    tile: 1.3, collider: {},
  });
  box(southLeft, roomH, 0.32, R.x + openHalf + southLeft / 2, midY, southZ, M.stoneDark, {
    tile: 1.3, collider: {},
  });
  // A slim header closes the strip between the raised cellar ceiling and
  // grade. Without it the stairwell looked up at the underside of the
  // garden plane; the old low lintel was a different bug (it hit the head).

  // ceiling with a circular shaft opening
  {
    const shape = new THREE.Shape();
    shape.moveTo(-R.w / 2, -R.d / 2);
    shape.lineTo(R.w / 2, -R.d / 2);
    shape.lineTo(R.w / 2, R.d / 2);
    shape.lineTo(-R.w / 2, R.d / 2);
    shape.closePath();
    const hole = new THREE.Path();
    hole.absarc(0, 0, CELLAR.shaft.r, 0, Math.PI * 2, true);
    shape.holes.push(hole);
    const geo = new THREE.ShapeGeometry(shape, 64);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, M.stoneDark);
    mesh.position.set(R.x, cy, R.z);
    mesh.material.side = THREE.DoubleSide;
    mesh.receiveShadow = true;
    group.add(mesh);
    colliders.push({
      x: R.x, y: cy, z: R.z, w: R.w, h: 0.1, d: R.d, ry: 0,
      solid: false, walkable: false, ceiling: true, disabled: false,
    });
  }

  /* ---------------- entrance stair ---------------- */
  // landing at ground level, inside the cut in the terrain
  box(S.w, 0.2, 0.62, S.x, -0.1, S.z0 - 0.31, M.stone, {
    tile: 1.0, collider: { walkable: true },
  });

  for (let i = 0; i < S.steps; i++) {
    const top = -S.rise * (i + 1);
    const z = S.z0 - 0.62 - S.run * (i + 0.5);
    box(S.w, 0.26, S.run + 0.02, S.x, top - 0.13, z, M.stone, {
      tile: 1.0, collider: { walkable: true },
    });
  }

  // Stone side walls line the open stairwell from the garden down to the
  // cellar; without them the cut in the terrain exposed the empty underside
  // of the ground plane.
  const rimMat = M.stoneDark;
  box(0.22, 3.0, 3.1, 5.28, -1.5, -6.95, rimMat, { tile: 1.0, collider: {} });
  box(0.22, 3.0, 3.1, 7.52, -1.5, -6.95, rimMat, { tile: 1.0, collider: {} });
  // low surface curbs around the stair hole (south side left open)
  box(0.22, 0.34, 3.15, 5.28, 0.17, -6.925, rimMat, { tile: 1.0, collider: {} });
  box(0.22, 0.34, 3.15, 7.52, 0.17, -6.925, rimMat, { tile: 1.0, collider: {} });

  // entrance posts + plaque
  for (const s of [-1, 1]) {
    box(0.18, 2.2, 0.18, S.x + s * 1.08, 1.1, S.z0 + 0.05, M.woodDark, { tile: 0.8 });
  }
  box(2.4, 0.18, 0.22, S.x, 2.2, S.z0 + 0.05, M.woodDark, { tile: 0.8 });
  {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 96;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#2b2418"; ctx.fillRect(0, 0, 256, 96);
    ctx.strokeStyle = "#b38a4c"; ctx.lineWidth = 4; ctx.strokeRect(6, 6, 244, 84);
    ctx.fillStyle = "#e8cf96"; ctx.font = "52px 'Songti SC','STSong',serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText("茶窖", 128, 50);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.42, 0.06),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
    plaque.position.set(S.x, 1.95, S.z0 + 0.16);
    group.add(plaque);
  }

  /* ---------------- skywell + caisson ---------------- */
  const sh = CELLAR.shaft;
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(sh.r, sh.r, 0.9, 28, 1, true),
    new THREE.MeshStandardMaterial({ color: 0x96927d, roughness: 0.98, side: THREE.DoubleSide }),
  );
  shaft.position.set(sh.x, 0.1, sh.z);
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  group.add(shaft);

  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(sh.r + 0.3, sh.r + 0.42, 0.38, 28, 1, true),
    M.stone,
  );
  rim.position.set(sh.x, 0.19, sh.z);
  rim.castShadow = true;
  rim.receiveShadow = true;
  group.add(rim);
  const rimTop = new THREE.Mesh(new THREE.TorusGeometry(sh.r + 0.31, 0.05, 8, 28), M.stone);
  rimTop.rotation.x = Math.PI / 2;
  rimTop.position.set(sh.x, 0.38, sh.z);
  group.add(rimTop);

  // A soft visible shaft under the skywell. The old beam was as wide as the
  // room and read as a dome; this one follows the narrower shaft and fades out
  // before it reaches the floor.
  {
    const c = document.createElement("canvas");
    c.width = 64; c.height = 256;
    const ctx = c.getContext("2d");
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, "rgba(255,238,200,.85)");
    g.addColorStop(0.55, "rgba(255,225,170,.28)");
    g.addColorStop(1, "rgba(255,220,160,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(sh.r, sh.r * 1.55, 2.65, 24, 1, true),
      new THREE.MeshBasicMaterial({
        map: tex, transparent: true, opacity: 0.055,
        blending: THREE.AdditiveBlending, depthWrite: false,
        side: THREE.DoubleSide, color: 0xffe6c0, fog: false,
      }),
    );
    beam.position.set(sh.x, -1.675, sh.z);
    beam.renderOrder = 3;
    group.add(beam);
  }

  // octagonal caisson rings around the shaft
  const ring = (inner, outer, y, mat, seg = 8) => {
    const g = new THREE.RingGeometry(inner, outer, seg, 1);
    const m = new THREE.Mesh(g, mat);
    m.rotation.x = Math.PI / 2;
    m.position.set(sh.x, y, sh.z);
    group.add(m);
    return m;
  };
  ring(sh.r + 0.06, sh.r + 0.34, cy - 0.02, M.gold);
  ring(sh.r + 0.38, sh.r + 0.66, cy - 0.09, M.woodDark);
  ring(sh.r + 0.7, sh.r + 0.98, cy - 0.16, M.gold);

  let starTex = null;
  try {
    starTex = new THREE.TextureLoader().load(
      new URL("../assets/textures/star/suzhou.webp", import.meta.url).href,
    );
    starTex.colorSpace = THREE.SRGBColorSpace;
    starTex.anisotropy = 8;
    const starRing = new THREE.Mesh(
      new THREE.RingGeometry(sh.r + 1.02, sh.r + 1.42, 64, 1),
      new THREE.MeshStandardMaterial({
        map: starTex, side: THREE.DoubleSide, roughness: 0.9,
        emissive: new THREE.Color(0x3a260e), emissiveIntensity: 0.25,
      }),
    );
    starRing.rotation.x = Math.PI / 2;
    starRing.position.set(sh.x, cy - 0.22, sh.z);
    group.add(starRing);
  } catch (err) { console.warn("[cellar] star texture", err); }

  const shaftLight = new THREE.PointLight(0xffd9a0, 1.6, 6, 1.6);
  shaftLight.position.set(sh.x, cy - 0.55, sh.z);
  group.add(shaftLight);

  const skySpot = new THREE.SpotLight(0xffe0b0, 3.5, 8, 0.28, 0.9, 1.4);
  skySpot.position.set(sh.x, 2.6, sh.z);
  skySpot.target.position.set(sh.x, fy, sh.z);
  group.add(skySpot, skySpot.target);

  /* ---------------- star scroll wall ---------------- */
  {
    const tex = new THREE.TextureLoader().load(
      new URL("../assets/textures/star/dunhuang.webp", import.meta.url).href,
    );
    tex.colorSpace = THREE.SRGBColorSpace;
    const scroll = new THREE.Mesh(
      new THREE.PlaneGeometry(1.45, 2.2),
      new THREE.MeshStandardMaterial({
        map: tex, roughness: 0.92, side: THREE.DoubleSide,
        emissive: new THREE.Color(0x2a1c0c), emissiveIntensity: 0.2,
      }),
    );
    scroll.position.set(R.x - 0.4, fy + 1.35, R.z - R.d / 2 + 0.02);
    group.add(scroll);
    for (const sx of [-1, 1]) {
      box(0.06, 2.35, 0.07, R.x - 0.4 + sx * 0.77, fy + 1.35, R.z - R.d / 2 + 0.08, M.gold, { tile: 0 });
    }
    box(1.6, 0.07, 0.07, R.x - 0.4, fy + 2.52, R.z - R.d / 2 + 0.08, M.gold, { tile: 0 });
  }
  /* ---------------- star-atlas desk ---------------- */
  {
    const dx = 8.35;
    const dz = -12.96;
    const topY = fy + 0.73;
    box(1.3, 0.09, 0.78, dx, topY, dz, M.woodDark, { tile: 0.8 });
    for (const [ox, oz] of [[-0.54, -0.28], [0.54, -0.28], [-0.54, 0.28], [0.54, 0.28]]) {
      box(0.08, 0.7, 0.08, dx + ox, fy + 0.35, dz + oz, M.woodDark, { tile: 0.5 });
    }
    // A low rail keeps scrolls from rolling off the back edge.
    box(1.3, 0.09, 0.05, dx, topY + 0.08, dz - 0.37, M.woodDark, { tile: 0 });

    const chart = document.createElement("canvas");
    chart.width = 256;
    chart.height = 148;
    const ctx = chart.getContext("2d");
    const soil = ctx.createLinearGradient(0, 0, 256, 148);
    soil.addColorStop(0, "#ddc795");
    soil.addColorStop(0.55, "#cbb07a");
    soil.addColorStop(1, "#b79962");
    ctx.fillStyle = soil;
    ctx.fillRect(0, 0, 256, 148);
    // Alt-azimuth rings and a pale star grid.
    ctx.strokeStyle = "rgba(84,60,30,.2)";
    ctx.lineWidth = 1;
    for (let i = 1; i <= 4; i++) {
      ctx.beginPath();
      ctx.arc(108, 76, i * 18, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(8, 76); ctx.lineTo(244, 76);
    ctx.moveTo(108, 12); ctx.lineTo(108, 140);
    ctx.stroke();
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(8, 14 + i * 19);
      ctx.bezierCurveTo(70, 10 + i * 20, 184, 22 + i * 18, 248, 13 + i * 19);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(61,45,25,.72)";
    ctx.font = "bold 17px 'Songti SC', 'STSong', serif";
    ctx.fillText("星圖", 18, 28);
    ctx.font = "8px 'Songti SC', serif";
    ctx.fillStyle = "rgba(61,45,25,.5)";
    ctx.fillText("觀星 · 三垣", 18, 40);
    ctx.strokeStyle = "rgba(61,45,25,.78)";
    ctx.fillStyle = "rgba(48,37,21,.88)";
    const charts = [
      [[30, 40], [52, 46], [78, 50], [104, 55], [112, 77], [138, 78], [150, 60]],
      [[168, 104], [188, 112], [180, 84], [188, 78], [196, 72], [168, 50], [198, 43]],
      [[202, 118], [214, 102], [226, 86], [238, 68], [250, 60], [246, 84]],
    ];
    for (const pts of charts) {
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
      for (const [x, y] of pts) {
        ctx.beginPath();
        ctx.arc(x, y, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // A few red seal marks in the lower corner.
    ctx.strokeStyle = "rgba(142,42,31,.72)";
    ctx.lineWidth = 2;
    ctx.strokeRect(212, 118, 20, 20);
    ctx.fillStyle = "rgba(142,42,31,.62)";
    ctx.font = "13px 'Songti SC', serif";
    ctx.fillText("星", 217, 134);
    const chartTex = new THREE.CanvasTexture(chart);
    chartTex.colorSpace = THREE.SRGBColorSpace;
    chartTex.anisotropy = 4;
    const sheet = new THREE.Mesh(
      new THREE.PlaneGeometry(1.02, 0.56),
      new THREE.MeshStandardMaterial({
        map: chartTex, color: 0xd8bd8b, roughness: 0.82, side: THREE.DoubleSide,
        emissive: new THREE.Color(0x5c4724), emissiveIntensity: 0.22,
      }),
    );
    sheet.rotation.x = -Math.PI / 2;
    sheet.rotation.z = -0.05;
    sheet.position.set(dx - 0.06, topY + 0.055, dz + 0.01);
    sheet.receiveShadow = true;
    group.add(sheet);

    // Two small stone weights hold the chart flat at the corners.
    for (const [ox, oz] of [[-0.43, 0.2], [0.43, 0.2]]) {
      box(0.07, 0.045, 0.07, dx + ox, topY + 0.09, dz + oz, M.gold, { tile: 0 });
    }
  }

  flushStatic();

  /* ---------------- lights ---------------- */
  const lampPositions = [
    new THREE.Vector3(4.3, fy + 2.4, -9.2),
    new THREE.Vector3(8.8, fy + 2.4, -12.8),
  ];
  const lamps = lampPositions.map((p) => {
    const l = new THREE.PointLight(0xffb56a, 7.5, 7, 1.7);
    l.position.copy(p);
    group.add(l);
    return l;
  });
  const fill = new THREE.PointLight(0xffcf9a, 2.0, 6, 2);
  fill.position.set(R.x, fy + 1.8, R.z);
  group.add(fill);

  /* ---------------- rock face feature walls ---------------- */
  const rockLoader = new GLTFLoader();
  rockLoader.load(
    new URL("../assets/models/rock_face_01/rock_face_01.gltf", import.meta.url).href,
    (gltf) => {
      const src = gltf.scene;
      const fit = (obj, targetW, targetH) => {
        obj.updateMatrixWorld(true);
        const b = new THREE.Box3().setFromObject(obj);
        const s = b.getSize(new THREE.Vector3());
        const k = Math.min(targetW / Math.max(s.x, 0.001), targetH / Math.max(s.y, 0.001));
        obj.scale.multiplyScalar(k);
        obj.updateMatrixWorld(true);
        const b2 = new THREE.Box3().setFromObject(obj);
        obj.position.y -= b2.min.y;
      };
      const makePanel = () => {
        const obj = src.clone(true);
        fit(obj, 2.4, 2.0);
        obj.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = false;
          o.receiveShadow = true;
          // The scan's pale broken edges read as paper on the cellar floor.
          // Tint the rough stone to the same warm grey as the mosaic walls.
          o.material = o.material.clone();
          o.material.color.setHex(0x9a8b74);
          o.material.roughness = 0.96;
        });
        return obj;
      };
      const west = makePanel();
      west.position.set(R.x - R.w / 2 + 0.12, fy, R.z);
      west.rotation.y = Math.PI / 2;
      group.add(west);
      const east = makePanel();
      east.position.set(R.x + R.w / 2 - 0.12, fy, R.z + 0.4);
      east.rotation.y = -Math.PI / 2;
      group.add(east);
      const north = makePanel();
      north.position.set(R.x + 1.2, fy, R.z - R.d / 2 + 0.12);
      group.add(north);
    },
    undefined,
    (err) => console.warn("[cellar] rock face unavailable", err),
  );

  /* ---------------- interactions ---------------- */
  const item = (position, label, action, anchor = null, radius = 2.2) => {
    const it = {
      position, anchor: anchor || position.clone().setY(position.y + 0.55),
      radius, label, action,
    };
    interactions.add(it);
    return it;
  };

  item(
    new THREE.Vector3(4.3, fy + 0.8, -12.4),
    () => t("int.cellarTea"),
    () => { quest?.addEntry("cellar"); return "line.cellar.tea"; },
    new THREE.Vector3(4.3, fy + 1.4, -12.4),
  );

  item(
    new THREE.Vector3(R.x - 0.4, fy + 1.2, R.z - R.d / 2 + 0.4),
    () => t("int.starMap"),
    () => { quest?.addEntry("stars"); return "line.starMap"; },
    new THREE.Vector3(R.x - 0.4, fy + 1.8, R.z - R.d / 2 + 0.5),
  );

  item(
    new THREE.Vector3(8.35, fy + 0.86, -12.34),
    () => t("int.starAtlas"),
    () => { onStarAtlas?.(); return null; },
    new THREE.Vector3(8.35, fy + 1.2, -12.7),
    2.0,
  );

  item(
    new THREE.Vector3(sh.x, fy + 1.6, sh.z),
    () => t("int.skywell"),
    () => { quest?.addEntry("stars"); return "line.skywell"; },
    new THREE.Vector3(sh.x, fy + 2.2, sh.z),
  );

  let lit = true;
  item(
    new THREE.Vector3(4.3, fy + 1.2, -9.2),
    () => t(lit ? "int.lanternOff" : "int.lanternOn"),
    () => {
      lit = !lit;
      lamps.forEach((l) => { l.intensity = lit ? 7.5 : 0; });
      fill.intensity = lit ? 2.0 : 0;
      audio?.click?.();
      return lit ? "line.lantern.on" : "line.lantern.off";
    },
    new THREE.Vector3(4.3, fy + 2.0, -9.2),
    2.0,
  );

  /* ---------------- decoration (after templates load) ---------------- */
  function decorate(templates) {
    if (!templates) return;
    const pot = templates.pot;
    if (pot) {
      const h = 0.55;
      const s = h / Math.max(pot.size.y, 0.001);
      const spots = [
        [4.4, -12.7, 0.2], [4.0, -9.9, 0.6], [8.9, -9.3, -0.2],
      ];
      for (const [x, z, ry] of spots) {
        placeFurniture(pot, group, { type: "pot", x, y: fy, z, ry, scale: s });
      }
    }
    const lantern = templates.lantern;
    if (lantern) {
      const s = 1.45 / Math.max(lantern.size.y, 0.001);
      for (const [x, z, ry] of [[4.3, -9.2, 0.5], [9.0, -10.15, -0.4]]) {
        placeFurniture(lantern, group, { type: "lantern", x, y: fy, z, ry, scale: s });
      }
    }
    const shelf = templates.bookshelf;
    if (shelf) {
      const placed = placeFurniture(shelf, group, {
        type: "bookshelf", x: 3.7, y: fy, z: -11.8, ry: Math.PI / 2, scale: 0.95,
        tint: 0x6b5a45,
      });
      if (placed) {
        const b = placed.worldBox;
        const c = b.getCenter(new THREE.Vector3());
        const size = b.getSize(new THREE.Vector3());
        colliders.push({
          x: c.x, y: c.y, z: c.z, w: size.x, h: size.y, d: size.z,
          ry: 0, solid: true, walkable: false, disabled: false,
        });
      }
    }
  }

  function update(dt, time) {
    const dist = Math.hypot(player.position.x - R.x, player.position.z - R.z);
    const near = player.position.y < 0.2 || dist < 24;
    const flicker = 0.94 + Math.sin(time * 6.3) * 0.04 + Math.sin(time * 11.7) * 0.02;
    lamps.forEach((l) => { l.intensity = near && lit ? 7.5 * flicker : 0; });
    fill.intensity = near && lit ? 2.0 : 0;
    shaftLight.intensity = near ? 1.6 : 0;
    skySpot.intensity = near ? 3.5 : 0;
    skySpot.visible = near;
    group.visible = player.position.y < -0.2 || dist < 22;
  }

  return {
    group,
    colliders,
    holes: CELLAR.holes,
    obstacles: CELLAR.obstacles,
    decorate,
    update,
    anchorPoint(x, y, z) { return new THREE.Vector3(x, y, z); },
  };
}
