import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "../vendor/meshopt_decoder.module.js";

/*
 * Free CC0 furniture from Poly Haven, packed by the local Sangshi
 * architecture/room importers. The GLBs are Meshopt-compressed, so the
 * loader must install the decoder before parsing.
 *
 * bed       — https://polyhaven.com/a/vintage_day_bed
 * cabinet   — https://polyhaven.com/a/painted_wooden_cabinet_02
 * chair     — https://polyhaven.com/a/dining_chair_02
 * table     — https://polyhaven.com/a/dining_table
 * bookshelf — https://polyhaven.com/a/wooden_bookshelf_worn
 */
const FILES = {
  bed: new URL("../assets/models/furniture/bed.glb", import.meta.url).href,
  cabinet: new URL("../assets/models/furniture/cabinet.glb", import.meta.url).href,
  chair: new URL("../assets/models/furniture/chair.glb", import.meta.url).href,
  table: new URL("../assets/models/furniture/table.glb", import.meta.url).href,
  bookshelf: new URL("../assets/models/furniture/bookshelf.glb", import.meta.url).href,
  teaTable: new URL("../assets/models/chinese_tea_table/chinese_tea_table.gltf", import.meta.url).href,
  teaSet: new URL("../assets/models/tea_set_01/tea_set_01.gltf", import.meta.url).href,
  pot: new URL("../assets/models/ceramic_pot/ceramic_pot.gltf", import.meta.url).href,
  lantern: new URL("../assets/models/wooden_lantern_01/wooden_lantern_01.gltf", import.meta.url).href,
};

let templatesPromise = null;

export function loadFurnitureTemplates() {
  if (templatesPromise) return templatesPromise;
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  templatesPromise = (async () => {
    const entries = await Promise.all(Object.entries(FILES).map(async ([key, url]) => {
      try {
        const gltf = await loader.loadAsync(url);
        const scene = gltf.scene;
        scene.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(scene);
        return [key, { scene, size: box.getSize(new THREE.Vector3()) }];
      } catch (err) {
        console.warn(`[furniture] ${key} unavailable:`, err);
        return [key, null];
      }
    }));
    return Object.fromEntries(entries.filter(([, value]) => value));
  })();
  return templatesPromise;
}

/**
 * Clone and place one furniture template inside a house-local group.
 * Slots use [x, y, z] local floor coordinates, an optional local yaw and a
 * scale that can be a scalar or a per-axis array. Returns the local AABB so
 * the caller can add a collision box.
 */
export function placeFurniture(template, parent, slot) {
  if (!template) return null;
  const object = template.scene.clone(true);
  object.name = `furniture-${slot.type}`;
  object.userData.furniture = slot.type;
  const tint = slot.tint ? new THREE.Color(slot.tint) : null;

  object.traverse((child) => {
    if (!child.isMesh) return;
    child.castShadow = true;
    child.receiveShadow = true;
    if (tint) {
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      const tinted = materials.map((material) => {
        if (!material) return material;
        const copy = material.clone();
        copy.color.multiply(tint);
        return copy;
      });
      child.material = Array.isArray(child.material) ? tinted : tinted[0];
    }
  });

  const scale = Array.isArray(slot.scale) ? slot.scale : [slot.scale, slot.scale, slot.scale];
  object.scale.set(scale[0], scale[1], scale[2]);
  object.rotation.y = slot.ry || 0;
  object.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(object);
  const center = box.getCenter(new THREE.Vector3());
  object.position.set(
    slot.x - center.x,
    slot.y - box.min.y,
    slot.z - center.z,
  );

  parent.add(object);
  object.updateMatrixWorld(true);

  // World AABB is enough for the player collider and avoids recomputing a
  // rotated house matrix by hand.
  const worldBox = new THREE.Box3().setFromObject(object);
  return { object, worldBox };
}
