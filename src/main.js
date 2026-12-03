import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createMaterials, loadHDRI } from "./assets.js";
import { createWorld, QUALITY } from "./world.js";
import { buildHouse, buildPavilion } from "./houses.js";
import { Animal } from "./animals.js";
import { Player } from "./controls.js";
import { Interactions } from "./interact.js";
import { createPostFX } from "./postfx.js";
import { UI } from "./ui.js";
import { Quest } from "./quest.js";
import { MapView } from "./map.js";
import { AudioFX } from "./audio.js";
import { t } from "./i18n.js";

/* ------------------------------------------------------------------ */
/*  renderer                                                          */
/* ------------------------------------------------------------------ */

const canvas = document.getElementById("app");
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: "high-performance",
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.08, 180);
camera.position.set(0, 1.64, 15);

/* ------------------------------------------------------------------ */
/*  state                                                             */
/* ------------------------------------------------------------------ */

const state = {
  started: false,
  paused: false,
  quality: QUALITY[localStorage.getItem("bh-quality")]
    ? localStorage.getItem("bh-quality")
    : "high",
  importing: false,
  everLocked: false,
  ready: false,
};

const coarse = window.matchMedia("(pointer: coarse)").matches;
let inventory = 0;

let M = null;
let world = null;
let player = null;
let interactions = null;
let postfx = null;
let panda = null;
let monkey = null;
let heroBamboo = null;
let mapView = null;
let shake = 0;
let flash = 0;
const flashEl = document.getElementById("flash");
const houses = [];
const houseColliders = [];
const houseInfo = [];
const audio = new AudioFX();

/* ------------------------------------------------------------------ */
/*  ui                                                                */
/* ------------------------------------------------------------------ */

const ui = new UI({
  onStart: enterWorld,
  onResume: resume,
  onCycleQuality: cycleQuality,
  onLangChange: () => quest?.setLang(),
  onFile: (slot, file) => loadModelFile(slot, file),
  onDrop: handleDrop,
  onClear: (slot) => resetSlot(slot),
});

const quest = new Quest({
  ui,
  audio,
  onSolve: () => {
    world?.lightPuzzleLantern();
    world?.firecracker?.setOff();
    ui.toast(t("line.puzzleSolved"), 5);
    shake = 0.5;
  },
});

function openPanel(el) {
  ui.openPanel(el);
  ui.setPrompt(null);
  if (interactions) interactions.marker.visible = false;
  document.exitPointerLock?.();
}

document.getElementById("mapBtn")?.addEventListener("click", () => {
  openPanel(document.getElementById("mapPanel"));
});
document.getElementById("minimapWrap")?.addEventListener("click", () => {
  openPanel(document.getElementById("mapPanel"));
});
document.getElementById("codexBtn")?.addEventListener("click", () => {
  quest.openCodex();
});

let muted = false;
document.getElementById("soundBtn")?.addEventListener("click", () => {
  muted = !muted;
  audio.setMuted(muted);
  const label = document.getElementById("soundLabel");
  if (label) label.textContent = muted ? "✕" : "♪";
  if (!muted) { audio.start(); audio.click(); }
});

document.querySelectorAll("[data-close]").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (state.started && !state.paused) lockPointer();
  });
});

function lockPointer() {
  if (coarse) return;
  const p = canvas.requestPointerLock?.();
  if (p && typeof p.catch === "function") p.catch(() => {});
}

function enterWorld() {
  if (!state.ready) return;
  state.started = true;
  state.paused = false;
  ui.start();
  ui.pause(false);
  audio.start();
  audio.resume();
  lockPointer();
  setTimeout(() => ui.toast(t("sys.ready"), 2.4), 500);
}

function resume() {
  state.paused = false;
  ui.pause(false);
  lockPointer();
}

document.addEventListener("pointerlockchange", () => {
  const locked = document.pointerLockElement === canvas;
  if (locked) {
    state.everLocked = true;
    state.paused = false;
    ui.pause(false);
  } else if (state.everLocked && state.started && !coarse && !ui.panelOpen) {
    state.paused = true;
    ui.pause(true);
  }
});

canvas.addEventListener("click", () => {
  if (!state.started || ui.panelOpen) return;
  if (document.pointerLockElement === canvas) interact();
  else if (!coarse) lockPointer();
});

/* ------------------------------------------------------------------ */
/*  quality                                                           */
/* ------------------------------------------------------------------ */

const QORDER = ["low", "medium", "high"];

function applyQuality(name, notify = false) {
  if (!world || !postfx) return;
  state.quality = name;
  const preset = QUALITY[name] || QUALITY.medium;
  world.setQuality(name);
  postfx.setQuality(name);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.dpr));
  ui.setQualityLabel(name);
  localStorage.setItem("bh-quality", name);
  resize();
  if (notify) {
    const cap = name[0].toUpperCase() + name.slice(1);
    ui.toast(t("ui.toastQuality", { q: t(`ui.quality${cap}`) }));
  }
}

function cycleQuality() {
  const i = QORDER.indexOf(state.quality);
  const next = QORDER[(i + 1) % QORDER.length];
  applyQuality(next, true);
  return next;
}

/* ------------------------------------------------------------------ */
/*  keyboard                                                          */
/* ------------------------------------------------------------------ */

window.addEventListener("keydown", (e) => {
  if (e.repeat) return;
  const quizPanel = document.getElementById("quizPanel");
  if (quizPanel && !quizPanel.hidden) {
    if (e.code === "Digit1") { quest.answer(0); return; }
    if (e.code === "Digit2") { quest.answer(1); return; }
    if (e.code === "Digit3") { quest.answer(2); return; }
  }
  switch (e.code) {
    case "KeyL": document.getElementById("langBtn").click(); break;
    case "KeyQ": cycleQuality(); break;
    case "KeyP": document.getElementById("statsBtn").click(); break;
    case "KeyH": document.getElementById("helpBtn").click(); break;
    case "KeyM": {
      const panel = document.getElementById("mapPanel");
      if (panel.hidden) openPanel(panel);
      else { ui.closePanels(); lockPointer(); }
      break;
    }
    case "KeyC": quest.openCodex(); break;
    case "KeyR": player?.reset(); ui.closePanels(); break;
  }
});

/* ------------------------------------------------------------------ */
/*  resize                                                            */
/* ------------------------------------------------------------------ */

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const preset = QUALITY[state.quality] || QUALITY.medium;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.dpr));
  renderer.setSize(w, h, false);
  postfx?.setSize(w, h);
}
window.addEventListener("resize", resize);

/* ------------------------------------------------------------------ */
/*  interaction                                                       */
/* ------------------------------------------------------------------ */

function interact() {
  if (!state.started || state.paused || ui.panelOpen) return;
  if (player.seated) {
    player.stand();
    return;
  }
  if (interactions) interactions.trigger();
}

/* ------------------------------------------------------------------ */
/*  model import                                                      */
/* ------------------------------------------------------------------ */

const loader = new GLTFLoader();

function countTriangles(object) {
  let tris = 0;
  object.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry;
    if (g?.index) tris += g.index.count / 3;
    else if (g?.attributes?.position) tris += g.attributes.position.count / 3;
  });
  return Math.round(tris);
}

async function parseGLB(file) {
  const buffer = await file.arrayBuffer();
  const gltf = await loader.parseAsync(buffer, "");
  gltf.scene.userData.animations = gltf.animations || [];
  return gltf;
}

function setHeroBamboo(object) {
  clearHeroBamboo();
  const holder = new THREE.Group();
  holder.add(object);
  object.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  const s = 10.5 / Math.max(size.y, 0.001);
  object.scale.multiplyScalar(s);
  object.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(object);
  object.position.x += 5.6 - (box.min.x + box.max.x) / 2;
  object.position.z += -6.6 - (box.min.z + box.max.z) / 2;
  object.position.y -= box.min.y;
  object.traverse((o) => {
    if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; }
  });
  scene.add(holder);
  heroBamboo = holder;
}

function clearHeroBamboo() {
  if (!heroBamboo) return;
  scene.remove(heroBamboo);
  heroBamboo.traverse((o) => {
    if (!o.isMesh) return;
    o.geometry?.dispose?.();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => {
      if (!m) return;
      for (const k of Object.keys(m)) if (m[k]?.isTexture) m[k].dispose();
      m.dispose?.();
    });
  });
  heroBamboo = null;
}

async function loadModelFile(slot, file) {
  if (state.importing) return;
  if (/\.zip$/i.test(file.name)) { ui.toast(t("ui.toastZip")); return; }
  if (!/\.(glb|gltf)$/i.test(file.name)) { ui.toast(t("ui.toastBad")); return; }

  state.importing = true;
  ui.showLoading(t("ui.loading"));
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 40)));

  try {
    const gltf = await parseGLB(file);
    if (slot === "bamboo") {
      const tris = countTriangles(gltf.scene);
      setHeroBamboo(gltf.scene);
      if (tris > 500000) {
        ui.toast(t("ui.toastHighPoly", { n: Math.round(tris / 1000) }), 4.5);
      }
    } else {
      const animal = slot === "panda" ? panda : monkey;
      animal.setModel(gltf.scene, file.name);
    }
    ui.setSlot(slot, file.name);
    ui.toast(t("ui.toastLoaded", { name: file.name }));
  } catch (err) {
    console.error("[import]", err);
    ui.toast(t("ui.toastBad"), 4);
  } finally {
    ui.hideLoading();
    state.importing = false;
  }
}

function classifyFile(name) {
  const n = name.toLowerCase();
  if (/panda|熊猫/.test(n)) return "panda";
  if (/monkey|macaque|chimp|猴/.test(n)) return "monkey";
  if (/bamboo|phyllostachys|竹|sasa|bambusa/.test(n)) return "bamboo";
  return null;
}

async function handleDrop(files) {
  const glbs = files.filter((f) => /\.(glb|gltf)$/i.test(f.name));
  if (!glbs.length) {
    if (files.some((f) => /\.zip$/i.test(f.name))) ui.toast(t("ui.toastZip"), 4);
    else ui.toast(t("ui.toastBad"), 4);
    return;
  }
  for (const file of glbs) {
    const slot = classifyFile(file.name);
    if (slot) await loadModelFile(slot, file);
    else ui.toast(`${file.name} → ${t("ui.choose")}`, 4);
  }
}

function resetSlot(slot) {
  if (slot === "bamboo") {
    clearHeroBamboo();
  } else {
    const animal = slot === "panda" ? panda : monkey;
    animal.clearModel();
  }
  ui.setSlot(slot, null);
  ui.toast(t("ui.toastReset", { name: t(`ui.${slot}`) }));
}

/* ------------------------------------------------------------------ */
/*  world setup                                                       */
/* ------------------------------------------------------------------ */

function registerHouse(h, spec) {
  const gx = spec.x;
  const gz = spec.z;
  const ry = spec.rotY;
  h.group.position.set(gx, 0, gz);
  h.group.rotation.y = ry;
  scene.add(h.group);
  h.group.updateMatrixWorld(true);
  houseInfo.push({
    x: gx, z: gz, w: spec.w, d: spec.d, ry,
    name: { zh: spec.name, en: spec.nameEn || spec.name },
  });

  const cos = Math.cos(ry);
  const sin = Math.sin(ry);
  for (const c of h.colliders) {
    // mutate the same objects the door logic holds, so disabled/doors stay in sync
    const lx = c.x;
    const lz = c.z;
    c.x = gx + lx * cos + lz * sin;
    c.z = gz - lx * sin + lz * cos;
    c.ry = ry + (c.ry || 0);
    houseColliders.push(c);
  }

  for (const it of h.items) {
    it.position = h.anchorPoint(it.local);
    it.anchor = it.anchorLocal ? h.anchorPoint(it.anchorLocal) : it.position.clone();
    interactions.add(it);
  }
  houses.push(h);
  return h;
}

function addHouse(spec) {
  const h = buildHouse({
    M,
    ...spec,
    ctx: {
      player,
      audio,
      onHouseEntry: () => quest.addEntry("house"),
      onChestOpened: () => {
        if (quest.hasSlip("two")) return null;
        quest.collectSlip("two", "panda");
        return "line.slip.two";
      },
    },
  });
  return registerHouse(h, spec);
}

function addPavilion() {
  const spec = {
    x: 0, z: -14, rotY: 0, w: 8.6, d: 6.4,
    name: "凌云阁", nameEn: "Cloud Pavilion",
  };
  const h = buildPavilion(M, {
    player,
    audio,
    onLuxuryEntry: () => quest.addEntry("lacquer"),
  });
  return registerHouse(h, spec);
}

function addAnimalInteractions() {
  const pandaItem = {
    position: panda.group.position.clone(),
    anchor: panda.group.position.clone().setY(1.55),
    radius: 4.4,
    animal: panda,
    label: () => t(inventory > 0 ? "int.feedPanda" : "int.petPanda"),
    action: () => {
      quest.addEntry("panda");
      const key = panda.interact();
      if (inventory > 0) {
        inventory--;
        ui.setInventory(inventory);
        return "line.panda.feed";
      }
      return key;
    },
  };
  interactions.add(pandaItem);

  interactions.add({
    position: monkey.group.position.clone(),
    anchor: monkey.group.position.clone().setY(1.35),
    radius: 4.6,
    animal: monkey,
    label: () => t("int.playMonkey"),
    action: () => {
      quest.addEntry("monkey");
      return monkey.interact();
    },
  });
}

/* ------------------------------------------------------------------ */
/*  boot                                                              */
/* ------------------------------------------------------------------ */

async function boot() {
  ui.showLoading(t("ui.preparing"));

  try {
    const hdri = await loadHDRI(renderer);
    scene.environment = hdri.env;
    scene.background = hdri.source;
    scene.backgroundBlurriness = 0.15;
    scene.backgroundIntensity = 1.0;
    scene.environmentIntensity = 0.9;
  } catch (err) {
    console.warn("[hdri]", err);
    scene.background = new THREE.Color(0xc9d3b4);
  }

  M = createMaterials();

  player = new Player(camera, canvas, { start: new THREE.Vector3(0, 0, 15) });
  player.onInteract = interact;

  interactions = new Interactions(scene, camera, player, ui);

  world = createWorld(scene, renderer, M, {
    player,
    interactions,
    audio,
    quest,
    onCollectShoot: () => {
      inventory++;
      ui.setInventory(inventory);
    },
    onExplosion: () => { shake = Math.max(shake, 0.55); },
    onFlash: (v) => { flash = Math.max(flash, v); },
    onEntry: (id) => quest.addEntry(id),
  });

  addHouse({
    M,
    x: -11.8, z: -2.5, rotY: Math.PI / 2,
    w: 7.4, d: 6.2, stairX: 1.7, roofRise: 1.15,
    name: "竹隐居", nameEn: "Bamboo Retreat",
  });
  addHouse({
    M,
    x: 11.8, z: -3.5, rotY: -Math.PI / 2,
    w: 6.6, d: 5.6, stairX: -1.3, roofRise: 1.0, secondTop: 5.2,
    name: "听风阁", nameEn: "Wind Pavilion",
  });

  addPavilion();

  panda = new Animal("panda", { position: new THREE.Vector3(-5.8, 0, 0.8) });
  panda.facing = Math.atan2(5.8, 14.2);
  monkey = new Animal("monkey", {
    position: new THREE.Vector3(5.4, 0, -1.2),
    home: new THREE.Vector3(5.4, 0, -1.2),
  });
  monkey.facing = Math.atan2(-5.4, 16.2);
  scene.add(panda.group, monkey.group);
  addAnimalInteractions();

  player.setColliders(houseColliders);
  player.setObstacles(world.obstacles);

  const chestItem = houses[0]?.items.find((i) => i.id === "chest");
  const chestSlip = chestItem
    ? {
        x: chestItem.anchor.x,
        z: chestItem.anchor.z,
        get active() { return !quest.hasSlip("two"); },
      }
    : null;

  mapView = new MapView({
    mini: document.getElementById("minimap"),
    big: document.getElementById("bigMap"),
    getData: () => ({
      player: { x: player.position.x, z: player.position.z, yaw: player.yaw },
      houses: houseInfo,
      pond: world.mapData.pond,
      path: world.mapData.path,
      landmarks: world.mapData.landmarks,
      animals: [
        { x: panda.group.position.x, z: panda.group.position.z, type: "panda" },
        { x: monkey.group.position.x, z: monkey.group.position.z, type: "monkey" },
      ],
      slips: chestSlip ? [...world.mapData.slips, chestSlip] : world.mapData.slips,
    }),
  });

  postfx = createPostFX(renderer, scene, camera);

  applyQuality(state.quality, false);
  ui.setInventory(0);

  state.ready = true;
  ui.hideLoading();
  ui.startBtn?.focus?.();

  bootLoop();
}

/* ------------------------------------------------------------------ */
/*  loop                                                              */
/* ------------------------------------------------------------------ */

const clock = new THREE.Clock();
let frames = 0;
let fpsAccum = 0;
let fps = 60;
let statTimer = 0;
let autoTimer = 0;
let lowCount = 0;

function bootLoop() {
  requestAnimationFrame(tick);
}

function tick() {
  requestAnimationFrame(tick);
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;

  const uiOpen = !!ui.panelOpen;
  if (!state.paused && state.started && !uiOpen) {
    player.update(dt);
    if (player.seated) {
      ui.setPrompt(t("int.stand"));
      interactions.update(dt, time);
    } else {
      interactions.update(dt, time);
    }
    for (const a of [panda, monkey]) {
      if (a) a.update(dt, time, player.position, ui.langCode);
    }
    for (const h of houses) h.update(dt);
  }

  if (uiOpen && interactions) {
    interactions.marker.visible = false;
    ui.setPrompt(null);
  }

  if (world) world.update(dt, time);
  if (mapView) mapView.update(dt);
  if (state.ready) ui.updateBubbles(camera);

  if (shake > 0.002 && !uiOpen) {
    camera.position.x += (Math.random() - 0.5) * shake * 0.12;
    camera.position.y += (Math.random() - 0.5) * shake * 0.1;
    camera.position.z += (Math.random() - 0.5) * shake * 0.12;
    shake *= Math.exp(-dt * 6);
  }

  if (flashEl) {
    if (flash > 0.002) {
      flashEl.style.opacity = String(Math.min(0.7, flash * 1.4));
      flash *= Math.exp(-dt * 7);
    } else if (flashEl.style.opacity !== "0") {
      flashEl.style.opacity = "0";
    }
  }

  frames++;
  fpsAccum += dt;
  statTimer += dt;
  autoTimer += dt;
  if (fpsAccum >= 0.5) {
    fps = frames / fpsAccum;
    frames = 0;
    fpsAccum = 0;
  }
  if (statTimer >= 0.35) {
    statTimer = 0;
    if (!ui.el.stats.hidden) {
      const info = renderer.info;
      ui.setStats(fps, info.render.triangles, info.render.calls, info.memory.geometries, info.memory.textures);
    }
  }
  if (state.started && !state.paused && autoTimer >= 2.0) {
    autoTimer = 0;
    if (fps < 40) lowCount++; else lowCount = 0;
    if (lowCount >= 3 && state.quality !== "low" && !state.importing) {
      const i = QORDER.indexOf(state.quality);
      const next = QORDER[Math.max(0, i - 1)];
      applyQuality(next, false);
      const cap = next[0].toUpperCase() + next.slice(1);
      ui.toast(t("ui.toastAutoQuality", { q: t(`ui.quality${cap}`) }), 3.4);
      lowCount = 0;
    }
  }

  if (postfx) postfx.render(time);
  else renderer.render(scene, camera);
}

/* ------------------------------------------------------------------ */
/*  debug                                                             */
/* ------------------------------------------------------------------ */

window.__grove = {
  scene, camera, renderer, animals: [],
  get player() { return player; },
  get world() { return world; },
  get houses() { return houses; },
  get interactions() { return interactions; },
  get ui() { return ui; },
  get panda() { return panda; },
  get monkey() { return monkey; },
  get state() { return state; },
  get postfx() { return postfx; },
  get mapView() { return mapView; },
  get quest() { return quest; },
  applyQuality,
};

const params = new URLSearchParams(location.search);
if (params.get("play") === "1") {
  const tryStart = () => {
    if (!state.ready) { setTimeout(tryStart, 120); return; }
    enterWorld();
    const p = params.get("pos");
    if (p) {
      const [x, z] = p.split(",").map(Number);
      if (Number.isFinite(x) && Number.isFinite(z)) player.position.set(x, 0, z);
    }
    if (params.has("yaw")) player.setLook(Number(params.get("yaw")), Number(params.get("pitch") ?? "-0.03"));
  };
  setTimeout(tryStart, 150);
}

boot();
