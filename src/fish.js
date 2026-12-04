import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/* ------------------------------------------------------------------ */
/*  Koi school                                                        */
/*                                                                    */
/*  createFishSchool({ scene, M, pond, count })                        */
/*                                                                    */
/*  Streams three CC0 Quaternius fish (koi / goldfish / betta),        */
/*  replaces the procedural stand-ins as each file arrives, and        */
/*  keeps the stand-ins if a file cannot be loaded.                    */
/* ------------------------------------------------------------------ */

const WATER_Y = 0.055;
const FALLBACK_LENGTH = 1.24;
const MAX_DT = 0.05;

const MODEL_DEFS = [
  {
    key: "koi",
    label: "Koi",
    url: new URL("../assets/models/fish/koi.glb", import.meta.url).href,
    length: 0.34,
    speed: [0.15, 0.26],
    variants: [
      { name: "hi", colors: { Koi_Main: 0xc8401f, Koi_Fins: 0xd8c39a, Koi_Light: 0xf2eee2, Koi_Dark: 0x201c18 } },
      { name: "shiro", colors: { Koi_Main: 0xf2eee2, Koi_Fins: 0xf0e6d2, Koi_Light: 0xe06024, Koi_Dark: 0x22201c } },
      { name: "ogon", colors: { Koi_Main: 0xd9a12a, Koi_Fins: 0xe8c06a, Koi_Light: 0xf6d98a, Koi_Dark: 0x4a3010 } },
    ],
  },
  {
    key: "goldfish",
    label: "Goldfish",
    url: new URL("../assets/models/fish/goldfish.glb", import.meta.url).href,
    length: 0.30,
    speed: [0.17, 0.30],
    variants: [
      { name: "orange", colors: { Goldfish_Main: 0xe8641c, Goldfish_Light: 0xf2b45a, Goldfish_Fins: 0xe8b060, "Material.016": 0xd8b078 } },
      { name: "calico", colors: { Goldfish_Main: 0xf2ead8, Goldfish_Light: 0xe07a24, Goldfish_Fins: 0xf0dcc0, "Material.016": 0xe8c8a0 } },
    ],
  },
  {
    key: "betta",
    label: "Betta",
    url: new URL("../assets/models/fish/betta.glb", import.meta.url).href,
    length: 0.26,
    speed: [0.20, 0.34],
    variants: [
      { name: "blue", colors: { Betta_Main: 0x2448c8, Betta_Fins: 0xd03422 } },
      { name: "violet", colors: { Betta_Main: 0x5a2aa8, Betta_Fins: 0x2a8ad8 } },
    ],
  },
];

const FALLBACK_MORPHS = [
  { name: "kohaku", base: 0xd9551f, warm: 0xf6ead2, accent: 0xc8401f, fin: 0xf1d6b7, dark: 0x2a2420, darkMix: 0.0 },
  { name: "sanke", base: 0xf4ead6, warm: 0xd0451c, accent: 0xe9a03a, fin: 0xf6e7cc, dark: 0x26221e, darkMix: 0.55 },
  { name: "ogon", base: 0xe9b84a, warm: 0xf6d98a, accent: 0xd99a2e, fin: 0xf0cb74, dark: 0x8a5c1c, darkMix: 0.15 },
];

/* SkeletonUtils.clone, inlined so the module has no extra vendor file. */
function cloneSkinned(source) {
  const sourceLookup = new Map();
  const cloneLookup = new Map();
  const clone = source.clone();

  (function parallelTraverse(a, b, callback) {
    callback(a, b);
    for (let i = 0; i < a.children.length; i++) {
      parallelTraverse(a.children[i], b.children[i], callback);
    }
  })(source, clone, (sourceNode, clonedNode) => {
    sourceLookup.set(clonedNode, sourceNode);
    cloneLookup.set(sourceNode, clonedNode);
  });

  clone.traverse((node) => {
    if (!node.isSkinnedMesh) return;
    const sourceMesh = sourceLookup.get(node);
    const sourceBones = sourceMesh.skeleton.bones;
    node.skeleton = sourceMesh.skeleton.clone();
    node.bindMatrix.copy(sourceMesh.bindMatrix);
    node.skeleton.bones = sourceBones.map((bone) => cloneLookup.get(bone));
    node.bind(node.skeleton, node.bindMatrix);
  });

  return clone;
}

/* ------------------------------------------------------------------ */
/*  procedural fallback                                               */
/* ------------------------------------------------------------------ */

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0 || 1));
  return t * t * (3 - 2 * t);
}

function finGeometry(points, indices, color) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const colors = new Float32Array(points.length);
  for (let i = 0; i < points.length / 3; i++) color.toArray(colors, i * 3);
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return geo;
}

function paintBody(geo, morph) {
  const base = new THREE.Color(morph.base);
  const warm = new THREE.Color(morph.warm);
  const accent = new THREE.Color(morph.accent);
  const dark = new THREE.Color(morph.dark);
  const belly = new THREE.Color(0xfff7e4);
  const c = new THREE.Color();
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    // Two soft noise fields make irregular koi patches instead of stripes.
    const n = Math.sin(z * 11 + x * 15) * Math.cos(z * 6 - y * 12)
      + 0.55 * Math.sin(x * 21 + y * 17 + z * 5);
    const patch = smoothstep(-0.08, 0.48, n);
    const spot = smoothstep(0.82, 1.02, Math.sin(z * 23 - x * 19 + y * 7) * 0.5 + 0.5);

    c.copy(base).lerp(warm, patch * 0.95);
    c.lerp(accent, smoothstep(0.55, 0.95, n) * 0.30);
    if (morph.darkMix > 0) c.lerp(dark, spot * morph.darkMix);
    c.lerp(belly, smoothstep(-0.02, -0.2, y) * 0.38);
    c.toArray(colors, i * 3);
  }
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
}

function makeFallbackGeometry(morph) {
  const body = new THREE.SphereGeometry(0.5, 34, 22);
  body.scale(0.36, 0.30, 1.0);
  body.deleteAttribute("uv");
  paintBody(body, morph);

  const finColor = new THREE.Color(morph.fin);
  const finColor2 = new THREE.Color(morph.accent);
  const parts = [body];

  // Dorsal fin: a broad, slightly swept sail along the back.
  parts.push(finGeometry(
    [
      0, 0.13, 0.22,
      0, 0.27, -0.04,
      0, 0.13, -0.32,
      0, 0.10, -0.26,
    ],
    [0, 1, 2, 0, 2, 3],
    finColor,
  ));

  // Pectoral fins, one on each flank.
  for (const s of [-1, 1]) {
    parts.push(finGeometry(
      [
        s * 0.13, 0.02, 0.28,
        s * 0.31, -0.03, 0.04,
        s * 0.13, -0.07, 0.09,
      ],
      [0, 1, 2],
      finColor2,
    ));
  }

  // Eyes, merged into the body mesh so they cost no extra draw call.
  for (const s of [-1, 1]) {
    const eye = new THREE.SphereGeometry(0.037, 10, 8);
    eye.scale(0.55, 1, 1);
    eye.translate(s * 0.158, 0.055, 0.36);
    eye.deleteAttribute("uv");
    eye.computeVertexNormals();
    const black = new THREE.Color(0x10100e);
    paintBody(eye, { ...morph, base: 0x10100e, warm: 0x10100e, accent: 0x10100e, dark: 0x10100e, darkMix: 0, fin: 0x10100e });
    parts.push(eye);
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

function makeTailGeometry(morph) {
  const finColor = new THREE.Color(morph.fin);
  const tail = finGeometry(
    [
      0, 0.04, -0.02,
      0, 0.21, -0.31,
      0, 0.015, -0.20,
      0, -0.20, -0.31,
      0, -0.045, -0.02,
    ],
    [0, 1, 2, 0, 2, 3, 0, 3, 4],
    finColor,
  );
  return tail;
}

function buildFallback(morph, material, geoCache, targetLength = 0.34) {
  if (!geoCache.has(morph.name)) {
    geoCache.set(morph.name, {
      body: makeFallbackGeometry(morph),
      tail: makeTailGeometry(morph),
    });
  }
  const geo = geoCache.get(morph.name);

  const root = new THREE.Group();
  const visual = new THREE.Group();
  root.add(visual);

  const body = new THREE.Mesh(geo.body, material);
  body.castShadow = false;
  body.receiveShadow = false;
  visual.add(body);

  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0, -0.43);
  const tail = new THREE.Mesh(geo.tail, material);
  tail.castShadow = false;
  tail.receiveShadow = false;
  tailPivot.add(tail);
  visual.add(tailPivot);

  visual.scale.setScalar(targetLength / FALLBACK_LENGTH);
  return { root, visual, tailPivot };
}

/* Build one shared material set per colour variety. Clones stay cheap and
   the whole school still shares geometry and most materials. */
function buildVariantMaterials(source, variant, owned) {
  const map = new Map();
  source.traverse((o) => {
    if (!o.isMesh || !o.material) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const mat of mats) {
      if (!mat || map.has(mat)) continue;
      if (/eyes?/i.test(mat.name || "")) {
        map.set(mat, mat);
        continue;
      }
      const tinted = mat.clone();
      const hex = variant.colors[mat.name];
      if (hex !== undefined) tinted.color.setHex(hex);
      tinted.metalness = 0;
      tinted.roughness = Math.max(tinted.roughness ?? 0.5, 0.45);
      map.set(mat, tinted);
      owned.add(tinted);
    }
  });
  return map;
}

/* ------------------------------------------------------------------ */
/*  school                                                            */
/* ------------------------------------------------------------------ */

export function createFishSchool({ scene, M: _materials, pond, count = 7 }) {
  if (!scene) throw new Error("createFishSchool needs a scene");
  if (!pond) throw new Error("createFishSchool needs the pond {x,z,r}");

  const surfaceY = pond.waterY ?? WATER_Y;
  const total = Math.max(0, Math.min(24, Math.floor(count)));
  const group = new THREE.Group();
  group.name = "fish-school";
  scene.add(group);

  // +Z is the south bank here; pond.feedPoint can override this for another layout.
  const feedPoint = pond.feedPoint ?? { x: pond.x, z: pond.z + pond.r * 0.72 };

  const geoCache = new Map();
  const ownedMaterials = new Set();
  const materials = FALLBACK_MORPHS.map((morph) => new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: morph.name === "ogon" ? 0.38 : 0.52,
    metalness: 0.03,
    side: THREE.DoubleSide,
  }));

  const variantCounts = new Map();
  const fishes = [];
  for (let i = 0; i < total; i++) {
    const def = MODEL_DEFS[i % MODEL_DEFS.length];
    const instance = variantCounts.get(def.key) || 0;
    variantCounts.set(def.key, instance + 1);
    const variantIndex = instance % def.variants.length;
    const morphIndex = i % FALLBACK_MORPHS.length;
    const fallback = buildFallback(FALLBACK_MORPHS[morphIndex], materials[morphIndex], geoCache, def.length);

    const root = new THREE.Group();
    root.name = `fish-${i}`;
    root.add(fallback.root);
    group.add(root);

    const offsetAngle = Math.random() * Math.PI * 2;
    const offsetMag = Math.random() * pond.r * 0.13;
    const a = pond.r * (0.30 + Math.random() * 0.30);
    const b = a * (0.68 + Math.random() * 0.30);
    const dir = Math.random() < 0.5 ? -1 : 1;
    const gatherAngle = i * 2.399963;
    const gatherRadius = 0.15 + (i % 4) * 0.11;

    const fish = {
      index: i,
      def,
      morph: FALLBACK_MORPHS[morphIndex],
      variant: def.variants[variantIndex],
      variantIndex,
      root,
      fallback,
      mightUseModel: true,
      model: null,
      mixer: null,
      action: null,
      sway: fallback.visual,
      tailPivot: fallback.tailPivot,
      cx: pond.x + Math.cos(offsetAngle) * offsetMag,
      cz: pond.z + Math.sin(offsetAngle) * offsetMag,
      a,
      b,
      angle: Math.random() * Math.PI * 2,
      dir,
      speed: def.speed[0] + Math.random() * (def.speed[1] - def.speed[0]),
      phase: Math.random() * Math.PI * 2,
      bobAmp: 0.006 + Math.random() * 0.007,
      cruise: surfaceY - 0.004 + Math.random() * 0.014,
      tailRate: 5.2 + Math.random() * 2.2,
      bank: dir * (0.10 + Math.random() * 0.10),
      feed: 0,
      feedX: feedPoint.x + Math.cos(gatherAngle) * gatherRadius * 1.7,
      feedZ: feedPoint.z + Math.sin(gatherAngle) * gatherRadius * 0.55,
      usingFallback: true,
    };
    fishes.push(fish);
  }

  let timeAcc = 0;
  let loadedModels = 0;
  let resolveReady;
  const ready = new Promise((resolve) => { resolveReady = resolve; });

  const loader = new GLTFLoader();

  function attachModel(gltf, def, targets) {
    const source = gltf.scene;
    const box = new THREE.Box3().setFromObject(source);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const scale = def.length / Math.max(size.z, 0.001);

    let clip = gltf.animations?.find((a) => /Swimming_Normal/i.test(a.name));
    if (!clip) clip = gltf.animations?.find((a) => /Swim/i.test(a.name));
    if (!clip) clip = gltf.animations?.[0];

    source.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false;
      o.receiveShadow = false;
      o.frustumCulled = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const mat of mats) {
        if (!mat) continue;
        mat.metalness = Math.min(mat.metalness ?? 0, 0.05);
        mat.roughness = Math.max(mat.roughness ?? 0.55, 0.42);
        if (/fin/i.test(mat.name || "")) mat.side = THREE.DoubleSide;
      }
    });

    const variantMaps = def.variants.map((variant) =>
      buildVariantMaterials(source, variant, ownedMaterials));

    for (const fish of targets) {
      const clone = cloneSkinned(source);
      const materialMap = variantMaps[fish.variantIndex % variantMaps.length];
      clone.traverse((o) => {
        if (!o.isMesh) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        const tinted = mats.map((mat) => materialMap.get(mat) || mat);
        o.material = Array.isArray(o.material) ? tinted : tinted[0];
        o.castShadow = false;
        o.receiveShadow = false;
        o.frustumCulled = false;
      });

      const inner = new THREE.Group();
      clone.position.set(-center.x, -center.y, -center.z);
      inner.add(clone);
      inner.scale.setScalar(scale * (0.93 + Math.random() * 0.14));

      // Preserve a tiny whole-body sway on top of the skeletal swim cycle.
      const mixer = clip ? new THREE.AnimationMixer(clone) : null;
      let action = null;
      if (clip) {
        action = mixer.clipAction(clip);
        action.setLoop(THREE.LoopRepeat, Infinity);
        action.timeScale = 0.82 + Math.random() * 0.36;
        action.time = Math.random() * clip.duration;
        action.play();
        mixer.setTime(action.time);
      }

      fish.root.remove(fish.fallback.root);
      fish.root.add(inner);
      fish.fallback = null;
      fish.model = clone;
      fish.mixer = mixer;
      fish.action = action;
      fish.sway = inner;
      fish.tailPivot = null;
      fish.usingFallback = false;
    }
  }

  const loads = MODEL_DEFS.map(async (def) => {
    const targets = fishes.filter((f) => f.def === def);
    if (!targets.length) return false;
    try {
      const gltf = await loader.loadAsync(def.url);
      attachModel(gltf, def, targets);
      loadedModels++;
      return true;
    } catch (err) {
      console.warn(`[fish] ${def.label} model unavailable, keeping procedural koi`, err);
      return false;
    }
  });

  Promise.allSettled(loads).then(() => resolveReady(loadedModels));

  function update(dt, time, feeding = false) {
    const step = Math.min(Math.max(dt || 0, 0), MAX_DT);
    timeAcc += step;
    const t = typeof time === "number" ? time : timeAcc;
    const wantsFood = feeding ? 1 : 0;

    for (const fish of fishes) {
      fish.feed += (wantsFood - fish.feed) * Math.min(1, step * 2.4);
      const feed = fish.feed * fish.feed * (3 - 2 * fish.feed);

      // The orbit slowly breathes in and out, so the loops do not read as rails.
      const radiusWobble = 1 + Math.sin(t * 0.23 + fish.phase * 1.7) * 0.055;
      const speedWobble = 1 + Math.sin(t * 0.41 + fish.phase) * 0.22;
      fish.angle += step * fish.speed * speedWobble * fish.dir * (1 - feed * 0.58);

      const orbitX = fish.cx + Math.cos(fish.angle) * fish.a * radiusWobble;
      const orbitZ = fish.cz + Math.sin(fish.angle) * fish.b * radiusWobble;

      // Gather at the south bank, milling just below the feeding point.
      const gatherX = fish.feedX + Math.sin(t * 1.15 + fish.phase) * 0.035;
      const gatherZ = fish.feedZ + Math.cos(t * 0.92 + fish.phase) * 0.022;

      const x = orbitX + (gatherX - orbitX) * feed;
      const z = orbitZ + (gatherZ - orbitZ) * feed;
      const bob = Math.sin(t * 1.45 + fish.phase) * fish.bobAmp
        + Math.sin(t * 0.67 + fish.phase * 2.3) * fish.bobAmp * 0.55
        + Math.sin(t * 3.4 + fish.phase) * 0.005 * feed;
      const y = fish.cruise + bob;

      fish.root.position.set(x, y, z);

      const ahead = fish.angle + fish.dir * 0.10;
      const orbitTx = fish.cx + Math.cos(ahead) * fish.a * radiusWobble;
      const orbitTz = fish.cz + Math.sin(ahead) * fish.b * radiusWobble;
      const lookX = orbitTx + (feedPoint.x - orbitTx) * feed;
      const lookZ = orbitTz + (feedPoint.z - orbitTz) * feed;
      fish.root.lookAt(lookX, y, lookZ);

      // Bank into the circle plus a gentle roll, applied in local space.
      const roll = fish.bank + Math.sin(t * 0.83 + fish.phase) * 0.035;
      fish.root.rotateZ(roll * (1 - feed * 0.65));
      fish.root.rotateX(Math.sin(t * 1.1 + fish.phase) * 0.018 + feed * 0.055);
      if (feed > 0.01) {
        fish.root.rotateY(Math.sin(t * 1.7 + fish.phase) * 0.18 * feed);
      }

      if (fish.sway) {
        fish.sway.rotation.y = Math.sin(t * fish.tailRate * 0.55 + fish.phase) * 0.030;
      }

      if (fish.tailPivot) {
        const tailWave = Math.sin(t * fish.tailRate * (1 + feed * 0.35) + fish.phase);
        fish.tailPivot.rotation.y = tailWave * (0.38 + fish.speed * 0.35);
        fish.tailPivot.rotation.z = Math.sin(t * fish.tailRate * 0.5 + fish.phase) * 0.05;
      }

      if (fish.mixer) fish.mixer.update(step);
    }
  }

  function dispose() {
    for (const fish of fishes) {
      if (fish.mixer) fish.mixer.stopAllAction();
    }
    scene.remove(group);
    for (const entry of geoCache.values()) {
      entry.body.dispose();
      entry.tail.dispose();
    }
    geoCache.clear();
    for (const mat of materials) mat.dispose();
    for (const mat of ownedMaterials) mat.dispose();
    ownedMaterials.clear();
  }

  return {
    group,
    fish: fishes,
    count: total,
    ready,
    update,
    dispose,
    get loaded() { return loadedModels; },
  };
}
