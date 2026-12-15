import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

/*
 * Night sky lanterns.
 *
 * The CC0 Grab3D lantern is a single 0.96 m paper lamp. A handful of clones
 * are spread over the pond / east garden and drift upward; one extra lantern
 * can be released from a bank-side interaction. They are invisible by day and
 * fade in for dusk and night, so they cost nothing during the daylight walk.
 */

function makeGlowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 1, 64, 64, 62);
  g.addColorStop(0, "rgba(255,193,95,.42)");
  g.addColorStop(0.35, "rgba(255,155,55,.18)");
  g.addColorStop(1, "rgba(255,120,20,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSkyLanterns(scene, { count = 8 } = {}) {
  const group = new THREE.Group();
  group.name = "sky-lanterns";
  group.visible = false;
  scene.add(group);

  const lanterns = [];
  const glowTex = makeGlowTexture();
  const glowMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xffb25f,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  let template = null;
  let active = false;
  let ready = false;
  let ambientCount = count;

  const randomSpot = () => {
    if (Math.random() < 0.55) {
      const a = Math.random() * Math.PI * 2;
      const r = 3.4 + Math.random() * 8.0;
      return [8.6 + Math.cos(a) * r, 6.8 + Math.sin(a) * r];
    }
    return [-7 + Math.random() * 24, -5 + Math.random() * 18];
  };

  function addLantern(x, z, y, scale = 1) {
    if (!template) return null;
    const object = template.clone(true);
    object.position.set(x, y, z);
    object.scale.multiplyScalar(scale);
    object.rotation.y = Math.random() * Math.PI * 2;
    object.traverse((child) => {
      if (!child.isMesh) return;
      child.castShadow = false;
      child.receiveShadow = false;
    });
    const glow = new THREE.Sprite(glowMat);
    glow.position.set(0, 0.5, 0);
    glow.scale.setScalar(1.0);
    object.add(glow);
    group.add(object);
    const lantern = {
      object,
      baseX: x,
      baseZ: z,
      phase: Math.random() * Math.PI * 2,
      speed: 0.10 + Math.random() * 0.16,
      sway: 0.08 + Math.random() * 0.18,
    };
    lanterns.push(lantern);
    return lantern;
  }

  function placeAmbient() {
    for (let i = 0; i < ambientCount; i++) {
      const [x, z] = randomSpot();
      addLantern(x, z, 2.0 + Math.random() * 8.0, 0.46 + Math.random() * 0.26);
    }
  }

  function setActive(on) {
    active = !!on;
    group.visible = active && ready;
  }

  function launch(x, z) {
    if (!ready) return false;
    // Keep a few in reserve for multiple wishes; recycle the oldest launched
    // lanterns once the pool gets large.
    addLantern(x + (Math.random() - 0.5) * 0.7, z + (Math.random() - 0.5) * 0.7, 1.8, 0.82);
    if (lanterns.length > ambientCount + 8) {
      const oldest = lanterns.shift();
      if (oldest) group.remove(oldest.object);
    }
    return true;
  }

  function update(dt, time) {
    if (!active || !ready) return;
    for (const lantern of lanterns) {
      const object = lantern.object;
      object.position.y += lantern.speed * dt;
      object.position.x = lantern.baseX + Math.sin(time * 0.34 + lantern.phase) * lantern.sway;
      object.position.z = lantern.baseZ + Math.cos(time * 0.28 + lantern.phase) * lantern.sway;
      object.rotation.y += dt * 0.10;
      if (object.position.y > 12.5) {
        const [x, z] = randomSpot();
        lantern.baseX = x;
        lantern.baseZ = z;
        object.position.y = 0.9 + Math.random() * 1.4;
      }
    }
  }

  const loader = new GLTFLoader();
  loader.load(
    new URL("../assets/models/sky-lantern/sky-lantern.glb", import.meta.url).href,
    (gltf) => {
      const src = gltf.scene;
      src.updateMatrixWorld(true);
      let box = new THREE.Box3().setFromObject(src);
      let size = box.getSize(new THREE.Vector3());
      src.scale.multiplyScalar(0.78 / Math.max(size.y, 0.001));
      src.updateMatrixWorld(true);
      box = new THREE.Box3().setFromObject(src);
      size = box.getSize(new THREE.Vector3());
      src.position.x -= (box.min.x + box.max.x) / 2;
      src.position.z -= (box.min.z + box.max.z) / 2;
      src.position.y -= box.min.y;
      src.updateMatrixWorld(true);

      src.traverse((child) => {
        if (!child.isMesh) return;
        child.castShadow = false;
        child.receiveShadow = false;
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        for (const material of materials) {
          if (!material) continue;
          if (material.emissive) {
            material.emissive.setHex(0xffa84d);
            material.emissiveIntensity = Math.max(1.0, material.emissiveIntensity || 0);
            material.toneMapped = false;
          }
          material.roughness = Math.max(0.72, material.roughness ?? 0.8);
        }
      });
      // The paper body is open at the bottom. A warm card closes the hole so
      // the lantern does not read as a floating ring when seen from below.
      const bottom = new THREE.Mesh(
        new THREE.CircleGeometry(0.19, 16),
        new THREE.MeshBasicMaterial({
          color: 0xffb35a, transparent: true, opacity: 0.9,
          side: THREE.DoubleSide, depthWrite: false, fog: false,
        }),
      );
      bottom.rotation.x = -Math.PI / 2;
      bottom.position.y = 0.035;
      bottom.renderOrder = 2;
      src.add(bottom);

      template = src;
      ready = true;
      placeAmbient();
      group.visible = active;
    },
    undefined,
    (err) => console.warn("[sky-lanterns] load failed", err),
  );

  return {
    group,
    get ready() { return ready; },
    setActive,
    update,
    launch,
  };
}
