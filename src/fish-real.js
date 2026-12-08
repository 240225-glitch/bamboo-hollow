import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/* ------------------------------------------------------------------ */
/*  Realistic koi school                                              */
/*                                                                    */
/*  createFishSchool({ scene, M, pond, count })                       */
/*                                                                    */
/*  Loads a single CC0, textured, 18.8k-triangle koi scan (Mint),      */
/*  clones it into a small school, and animates a travelling body     */
/*  wave in a vertex shader. The source mesh is static, so the sway   */
/*  is authored here instead of coming from a skeleton.               */
/*                                                                    */
/*  Source model: assets/models/fish-real/koi-mint.glb                */
/*  Credit: "Koi Fish" by Mint, CC0 1.0                               */
/*  https://mint.gg/free-3d-models/koi-fish                           */
/*                                                                    */
/*  Model space: +Z is the head, +Y is up, 1.91 model units long.     */
/*  A 0.34-0.44 m fish is ~0.18-0.23 scale.                           */
/* ------------------------------------------------------------------ */

const WATER_Y = 0.055;
const MAX_DT = 0.05;
const MODEL_URL = new URL("../assets/models/fish-real/koi-mint.glb", import.meta.url).href;

/* Subtle colour grades only: the diffuse texture supplies the koi pattern,
   eyes and fin markings. Multiplying by values near 1 keeps it intact. */
const TINTS = [
  { name: "showa", tint: new THREE.Color(1.00, 1.00, 1.00) },
  { name: "ogon", tint: new THREE.Color(1.05, 0.95, 0.82) },
  { name: "pearl", tint: new THREE.Color(0.94, 0.98, 1.03) },
];

const SEGMENTS = 3.0;      // phase lag down the body, radians
const SWAY_RATE_MIN = 4.4; // rad/s, a slow cruising tail beat
const SWAY_RATE_MAX = 6.2;

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function damp(current, target, lambda, dt) {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function makeKoiMaterial(sourceMaterial, tint, config) {
  const material = sourceMaterial.clone();
  if (material.color) material.color.set(0xd2e0d6);
  material.metalness = 0;
  material.roughness = 1; // preserve the ORM texture's variation
  material.envMapIntensity = 0.55;
  if (material.normalMap) material.normalScale.set(0.75, 0.75);

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = { value: 0 };
    shader.uniforms.uPhase = { value: config.phase };
    shader.uniforms.uRate = { value: config.rate };
    shader.uniforms.uAmp = { value: config.amp };
    shader.uniforms.uHeadZ = { value: config.headZ };
    shader.uniforms.uBodyLen = { value: config.bodyLen };
    shader.uniforms.uTint = { value: tint };

    shader.vertexShader = shader.vertexShader.replace(
      "#include <common>",
      `#include <common>
       uniform float uTime;
       uniform float uPhase;
       uniform float uRate;
       uniform float uAmp;
       uniform float uHeadZ;
       uniform float uBodyLen;`,
    );

    /* A travelling wave that is zero at the head and grows toward the tail.
       The source pose is already bent mid-stroke, so a modest lateral
       displacement reads as a slow koi flex rather than a cartoon wiggle. */
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
       float fishU = clamp((uHeadZ - transformed.z) / uBodyLen, 0.0, 1.0);
       float fishW = fishU * fishU;
       float fishWave = sin(uTime * uRate + uPhase - fishU * 3.0);
       transformed.x += fishWave * uAmp * fishW;
       transformed.y += cos(uTime * uRate * 0.62 + uPhase) * uAmp * 0.055 * fishW;`,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <common>",
      `#include <common>
       uniform vec3 uTint;`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <map_fragment>",
      `#include <map_fragment>
       diffuseColor.rgb *= uTint;`,
    );

    material.userData.swayUniforms = shader.uniforms;
  };
  material.customProgramCacheKey = () => "koi-real-body-sway-v1";

  return material;
}

export function createFishSchool({ scene, M: _materials, pond, count = 6 }) {
  if (!scene) throw new Error("createFishSchool needs a scene");
  if (!pond) throw new Error("createFishSchool needs the pond {x,z,r}");

  const surfaceY = pond.waterY ?? WATER_Y;
  const total = Math.max(0, Math.min(24, Math.floor(count)));
  const group = new THREE.Group();
  group.name = "fish-school-real";
  scene.add(group);

  // +Z is the south bank here; pond.feedPoint can override this.
  const feedPoint = pond.feedPoint ?? { x: pond.x, z: pond.z + pond.r * 0.72 };

  const fishes = [];
  for (let i = 0; i < total; i++) {
    const root = new THREE.Group();
    root.name = `koi-${i}`;
    root.rotation.order = "YXZ";
    group.add(root);

    const angle = Math.random() * Math.PI * 2;
    const offsetAngle = Math.random() * Math.PI * 2;
    const offsetMag = Math.random() * pond.r * 0.16;
    const a = pond.r * (0.4 + Math.random() * 0.32);
    const b = a * (0.55 + Math.random() * 0.3);
    const dir = Math.random() < 0.5 ? -1 : 1;
    const gatherAngle = i * 2.399963;
    const gatherRadius = 0.3 + (i % 5) * 0.16;
    const tint = TINTS[i % TINTS.length];

    const length = 0.52 + Math.random() * 0.16; // 0.52-0.68 m incl. tail
    const speed = 0.10 + Math.random() * 0.075;

    fishes.push({
      index: i,
      root,
      tint,
      length,
      model: null,
      inner: null,
      material: null,
      loaded: false,
      cx: pond.x + Math.cos(offsetAngle) * offsetMag,
      cz: pond.z + Math.sin(offsetAngle) * offsetMag,
      a,
      b,
      angle,
      dir,
      speed,
      baseSpeed: speed,
      heading: angle + (dir > 0 ? Math.PI / 2 : -Math.PI / 2),
      phase: Math.random() * Math.PI * 2,
      tailPhase: Math.random() * Math.PI * 2,
      tailRate: SWAY_RATE_MIN + Math.random() * (SWAY_RATE_MAX - SWAY_RATE_MIN),
      swayAmp: 0.060 + Math.random() * 0.030,
      bobAmp: 0.0035 + Math.random() * 0.0035,
      pitchPhase: Math.random() * Math.PI * 2,
      turnRate: 0,
      baseY: surfaceY - 0.035,
      cruise: surfaceY - 0.035,
      feed: 0,
      feedX: feedPoint.x + Math.cos(gatherAngle) * gatherRadius * 1.5,
      feedZ: feedPoint.z + Math.sin(gatherAngle) * gatherRadius * 0.9,
      scale: 1,
    });
  }

  let timeAcc = 0;
  let loadedModels = 0;
  let resolveReady;
  const ready = new Promise((resolve) => { resolveReady = resolve; });

  const loader = new GLTFLoader();
  const loadPromise = loader.loadAsync(MODEL_URL).then((gltf) => {
    const template = gltf.scene;
    template.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(template);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());

    // The model is 1.91 units nose-to-tail on +Z; clamp extreme files.
    const unitLength = Math.max(size.z, 0.001);

    let sourceMaterial = null;
    template.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false;
      o.receiveShadow = false;
      o.frustumCulled = false;
      if (!sourceMaterial) sourceMaterial = Array.isArray(o.material) ? o.material[0] : o.material;
    });
    if (!sourceMaterial) throw new Error("koi model has no material");

    for (const fish of fishes) {
      const scale = fish.length / unitLength;
      fish.scale = scale;

      const clone = template.clone(true);
      const material = makeKoiMaterial(sourceMaterial, fish.tint.tint, {
        phase: fish.tailPhase,
        rate: fish.tailRate,
        amp: fish.swayAmp,
        headZ: box.max.z,
        bodyLen: unitLength,
      });

      clone.traverse((o) => {
        if (!o.isMesh) return;
        o.material = material;
        o.castShadow = false;
        o.receiveShadow = false;
        o.frustumCulled = false;
      });

      const inner = new THREE.Group();
      clone.position.set(-center.x, -center.y, -center.z);
      inner.add(clone);
      inner.scale.setScalar(scale);
      fish.root.add(inner);

      // Measure the loaded mesh rather than trusting a hand-authored body
      // height: keep the whole fish, including the dorsal fin, 1.2 cm below
      // the waterline so it reads as submerged and not as a sticker.
      fish.root.position.y = 0;
      fish.root.updateMatrixWorld(true);
      const bodyBox = new THREE.Box3().setFromObject(inner);
      const topLocal = bodyBox.max.y - fish.root.position.y;
      // The body-wave shader and the pitch/roll pose lift the extremities
      // beyond the bind-pose box, so sink a little further than the static
      // top measurement. This keeps the dorsal ridge under the waterline.
      fish.baseY = surfaceY - 0.085 - topLocal;
      fish.cruise = fish.baseY;
      fish.root.position.y = fish.baseY;

      fish.model = clone;
      fish.inner = inner;
      fish.material = material;
      fish.loaded = true;
    }

    loadedModels = fishes.length;
    return loadedModels;
  }).catch((err) => {
    console.warn("[fish-real] koi model unavailable:", err);
    return 0;
  });

  loadPromise.then((n) => resolveReady(n));

  function update(dt, time, feeding = false) {
    const step = Math.min(Math.max(dt || 0, 0), MAX_DT);
    timeAcc += step;
    const t = typeof time === "number" ? time : timeAcc;
    const wantsFood = feeding ? 1 : 0;

    for (const fish of fishes) {
      fish.feed += (wantsFood - fish.feed) * Math.min(1, step * 0.9);
      const feed = fish.feed * fish.feed * (3 - 2 * fish.feed);

      // Slow, breathing orbit instead of a fixed rail.
      const radiusWobble = 1 + Math.sin(t * 0.19 + fish.phase * 1.6) * 0.06;
      const speedWobble = 1 + Math.sin(t * 0.33 + fish.phase) * 0.18;
      fish.speed = damp(fish.speed, fish.baseSpeed * (1 + feed * 0.22), 1.4, step);
      fish.angle += step * fish.speed * speedWobble * fish.dir * (1 - feed * 0.55);

      const orbitX = fish.cx + Math.cos(fish.angle) * fish.a * radiusWobble;
      const orbitZ = fish.cz + Math.sin(fish.angle) * fish.b * radiusWobble;

      const gatherX = fish.feedX + Math.sin(t * 1.05 + fish.phase) * 0.032;
      const gatherZ = fish.feedZ + Math.cos(t * 0.86 + fish.phase) * 0.020;

      let x = orbitX + (gatherX - orbitX) * feed;
      let z = orbitZ + (gatherZ - orbitZ) * feed;
      // Keep feeding fish from stacking on top of each other.
      for (const other of fishes) {
        if (other === fish) continue;
        const ox = other.root.position.x;
        const oz = other.root.position.z;
        const ddx = x - ox;
        const ddz = z - oz;
        const dd = Math.hypot(ddx, ddz);
        if (dd > 0.001 && dd < 0.36) {
          const push = (0.36 - dd) / 0.36 * 0.16;
          x += (ddx / dd) * push;
          z += (ddz / dd) * push;
        }
      }
      const bob = Math.sin(t * 1.18 + fish.phase) * fish.bobAmp
        + Math.sin(t * 0.47 + fish.phase * 2.1) * fish.bobAmp * 0.55
        + Math.sin(t * 2.7 + fish.phase) * 0.003 * feed;
      const y = fish.baseY + bob + feed * 0.006;

      fish.root.position.set(x, y, z);

      // Aim at a point ahead on the same curve, then ease the heading.
      const ahead = fish.angle + fish.dir * 0.09;
      const aheadX = fish.cx + Math.cos(ahead) * fish.a * radiusWobble;
      const aheadZ = fish.cz + Math.sin(ahead) * fish.b * radiusWobble;
      const lookX = aheadX + (feedPoint.x - aheadX) * feed;
      const lookZ = aheadZ + (feedPoint.z - aheadZ) * feed;
      const desired = Math.atan2(lookX - x, lookZ - z);
      const prev = fish.heading;
      fish.heading += wrapAngle(desired - fish.heading) * (1 - Math.exp(-5.5 * step));

      // Bank into the turn plus a gentle idle roll. Roll is local Z.
      const yawRate = wrapAngle(fish.heading - prev) / Math.max(step, 1e-4);
      fish.turnRate = damp(fish.turnRate, yawRate, 3.0, step);
      const roll = THREE.MathUtils.clamp(-fish.turnRate * 7.5, -0.30, 0.30)
        + Math.sin(t * 0.61 + fish.phase) * 0.035;
      const pitch = Math.sin(t * 0.83 + fish.pitchPhase) * 0.012
        - feed * 0.28;

      fish.root.rotation.set(pitch, fish.heading, roll);

      if (fish.material) {
        const uniforms = fish.material.userData.swayUniforms;
        if (uniforms) {
          uniforms.uTime.value = t;
          uniforms.uPhase.value = fish.tailPhase;
          uniforms.uRate.value = fish.tailRate * (1 + feed * 0.32);
          uniforms.uAmp.value = fish.swayAmp * (1 + feed * 0.30);
        }
      }
    }
  }

  function dispose() {
    scene.remove(group);
    const geos = new Set();
    const mats = new Set();
    const texs = new Set();
    group.traverse((o) => {
      if (!o.isMesh) return;
      if (o.geometry) geos.add(o.geometry);
      const list = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of list) {
        if (!m) continue;
        mats.add(m);
        for (const key of ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap"]) {
          if (m[key]) texs.add(m[key]);
        }
      }
    });
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
    for (const tex of texs) tex.dispose();
    fishes.length = 0;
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
