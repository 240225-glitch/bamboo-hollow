import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { t } from "./i18n.js?v=20261210-skytea2";

/*
 * Two human NPCs for the tea corner and the cellar:
 *
 * - 茶博士 stands behind the tea table in 凌云阁.
 * - 守星人 waits by the star scroll under the skywell.
 *
 * The models are the CC0 Quaternius "Adventurer" and "Woman in Dress"
 * characters from Poly Pizza. They arrive as a full low-poly character with
 * a skeleton and 10+ animation clips. We only need idle + one greeting
 * gesture, so the unused actions stay in the file but never enter a mixer.
 */

const NPC_DEFS = [
  {
    id: "npc.teaMaster",
    model: new URL("../assets/models/npc/woman-dress.glb", import.meta.url).href,
    position: new THREE.Vector3(-2.75, 0.3, -13.55),
    facing: 0,
    height: 1.66,
    idle: /Female_Idle/,
    gesture: /Female_Clapping/,
    label: "int.talkTeaMaster",
    who: "who.teaMaster",
    mapLabel: { zh: "茶博士", en: "Tea Master" },
    entry: "teaMaster",
    radius: 2.8,
    tints: {
      Dress: 0x6f3b45,
      Shoes: 0x2b1c16,
      Hair: 0x1d1712,
      Skin: 0xc79472,
      Eyes: 0x141210,
    },
    lines: ["line.teaMaster.1", "line.teaMaster.2", "line.teaMaster.3"],
  },
  {
    id: "npc.starKeeper",
    model: new URL("../assets/models/npc/adventurer.glb", import.meta.url).href,
    position: new THREE.Vector3(7.55, -3.0, -10.95),
    facing: -0.61,
    height: 1.76,
    idle: /CharacterArmature\|Idle$/,
    gesture: /CharacterArmature\|Interact/,
    label: "int.talkStarKeeper",
    who: "who.starKeeper",
    mapLabel: { zh: "守星人", en: "Star Keeper" },
    entry: "starKeeper",
    radius: 2.6,
    tints: {
      Green: 0x2f504a,
      LightGreen: 0x487066,
      Brown: 0x342d24,
      Brown2: 0x242019,
      Gold: 0x8a6838,
      Hair: 0x201812,
      Skin: 0xc79472,
    },
    lines: ["line.starKeeper.1", "line.starKeeper.2", "line.starKeeper.3"],
  },
];

function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

function findClip(animations, pattern) {
  return animations.find((clip) => pattern.test(clip.name)) || animations[0] || null;
}

function tintMaterials(root, tints) {
  const cache = new Map();
  root.traverse((object) => {
    if (!object.isMesh) return;
    object.castShadow = true;
    object.receiveShadow = true;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    const next = materials.map((material) => {
      if (!material) return material;
      if (cache.has(material)) return cache.get(material);
      const copy = material.clone();
      copy.roughness = Math.max(0.82, copy.roughness ?? 0.8);
      copy.metalness = 0;
      copy.envMapIntensity = Math.min(copy.envMapIntensity ?? 1, 0.42);
      const base = material.name.split(".")[0];
      if (tints[base] !== undefined) copy.color.setHex(tints[base]);
      cache.set(material, copy);
      return copy;
    });
    object.material = Array.isArray(object.material) ? next : next[0];
  });
}

function normalizeModel(root, height) {
  root.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(root);
  let size = box.getSize(new THREE.Vector3());
  const scale = height / Math.max(size.y, 0.001);
  root.scale.multiplyScalar(scale);
  root.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(root);
  size = box.getSize(new THREE.Vector3());
  root.position.x -= (box.min.x + box.max.x) / 2;
  root.position.z -= (box.min.z + box.max.z) / 2;
  root.position.y -= box.min.y;
  root.updateMatrixWorld(true);
  return size.multiplyScalar(scale);
}

class HumanNpc {
  constructor(def, gltf, { scene, interactions, ui, quest, player }) {
    this.def = def;
    this.id = def.id;
    this.whoKey = def.who;
    this.ui = ui;
    this.quest = quest;
    this.player = player;
    this.interactions = interactions;
    this.facing = def.facing;
    this.now = 0;
    this.greeted = false;
    this.nextTalk = 8 + Math.random() * 8;
    this.lineIndex = 0;
    this.gestureUntil = 0;

    const root = gltf.scene;
    // The Quaternius GLTFs ship with a tiny helper sphere far above the
    // character. It makes bounding-box normalisation unusable, so drop it.
    const helpers = [];
    root.traverse((object) => {
      if (object.name?.startsWith("Icosphere")) helpers.push(object);
    });
    for (const helper of helpers) helper.parent?.remove(helper);

    tintMaterials(root, def.tints);
    normalizeModel(root, def.height);

    this.group = new THREE.Group();
    this.group.name = def.id;
    this.group.position.copy(def.position);
    this.group.rotation.y = def.facing;
    this.group.add(root);
    scene.add(this.group);

    this.anchor = new THREE.Vector3(
      def.position.x,
      def.position.y + def.height * 0.93,
      def.position.z,
    );

    this.mixer = new THREE.AnimationMixer(root);
    this.idleClip = findClip(gltf.animations, def.idle);
    this.gestureClip = findClip(gltf.animations, def.gesture);
    if (this.idleClip) {
      this.idleAction = this.mixer.clipAction(this.idleClip);
      this.idleAction.play();
    }
    if (this.gestureClip) {
      this.gestureAction = this.mixer.clipAction(this.gestureClip);
      this.gestureAction.setLoop(THREE.LoopOnce, 1);
      this.gestureAction.clampWhenFinished = true;
      this.gestureAction.enabled = true;
    }

    this.item = interactions.add({
      // Raycast from the chest, not the feet: the tea table sits between the
      // visitor and the tea master, and a floor-level line would hit it.
      position: new THREE.Vector3(
        def.position.x,
        def.position.y + def.height * 0.55,
        def.position.z,
      ),
      anchor: this.anchor,
      radius: def.radius,
      label: () => t(def.label),
      action: () => this.talk(),
      whoKey: def.who,
      id: def.id,
    });
  }

  talk() {
    this.quest?.addEntry(this.def.entry);
    this.gesture();
    const line = this.def.lines[this.lineIndex % this.def.lines.length];
    this.lineIndex++;
    return line;
  }

  gesture() {
    if (!this.gestureAction || !this.idleAction) return;
    this.gestureAction.reset();
    this.gestureAction.enabled = true;
    this.gestureAction.setEffectiveWeight(1);
    this.gestureAction.fadeIn(0.16).play();
    this.idleAction.fadeOut(0.16);
    this.gestureUntil = this.now + Math.min(2.4, this.gestureAction.getClip().duration);
  }

  say(key, seconds = 4.4) {
    this.ui?.sayAt(this.anchor, t(this.whoKey), t(key), seconds, this.id);
  }

  hasLineOfSight(player) {
    if (!this.interactions?.segmentBlocked) return true;
    const eye = new THREE.Vector3(player.x, (player.y || 0) + 1.5, player.z);
    return !this.interactions.segmentBlocked(eye, this.anchor);
  }

  update(dt, time, player, combatActive) {
    this.now = time;
    // A cellar NPC seen from the garden stairwell otherwise shows only a pair
    // of floating legs under the ground plane. Reveal them once the player is
    // actually below grade.
    const undergroundNpc = this.def.position.y < -1;
    const playerBelowGrade = (player.y || 0) < -0.4;
    this.group.visible = !combatActive && (!undergroundNpc || playerBelowGrade);
    if (combatActive) return;

    this.mixer.update(dt);
    if (this.gestureUntil && time > this.gestureUntil) {
      this.gestureUntil = 0;
      this.gestureAction?.fadeOut(0.28);
      this.idleAction?.reset().fadeIn(0.28).play();
    }

    const x = this.group.position.x;
    const z = this.group.position.z;
    const dx = player.x - x;
    const dz = player.z - z;
    const dist = Math.hypot(dx, dz);
    const sameFloor = Math.abs((player.y || 0) - this.def.position.y) < 2.1;

    if (dist < 5.5 && sameFloor) {
      const want = Math.atan2(dx, dz);
      this.facing = lerpAngle(this.facing, want, 1 - Math.pow(0.001, dt));
    } else {
      this.facing = lerpAngle(this.facing, this.def.facing, 1 - Math.pow(0.02, dt));
    }
    this.group.rotation.y = this.facing;

    if (!sameFloor) return;
    if (!this.hasLineOfSight(player)) return;
    if (!this.greeted && dist < 3.8) {
      this.greeted = true;
      this.say(this.def.lines[0], 4.8);
      this.nextTalk = time + 23 + Math.random() * 8;
      return;
    }
    if (dist < 4.6 && time > this.nextTalk && !this.gestureUntil) {
      this.say(this.def.lines[1 + (this.lineIndex % Math.max(1, this.def.lines.length - 1))], 4.4);
      this.lineIndex++;
      this.nextTalk = time + 18 + Math.random() * 10;
    }
  }
}

export async function createNpcs(options) {
  const loader = new GLTFLoader();
  const loaded = [];
  await Promise.allSettled(NPC_DEFS.map(async (def) => {
    try {
      const gltf = await loader.loadAsync(def.model);
      loaded.push(new HumanNpc(def, gltf, options));
    } catch (err) {
      console.warn("[npc]", def.id, err);
    }
  }));
  return loaded;
}
