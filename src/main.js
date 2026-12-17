import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createMaterials, loadHDRI } from "./assets.js?v=20261210-skytea9";
import { createWorld, QUALITY, TIME_PRESETS, TIME_ORDER } from "./world.js?v=20261210-skytea9";
import { buildHouse, buildPavilion } from "./houses.js?v=20261210-skytea9";
import { loadFurnitureTemplates, placeFurniture } from "./furniture.js?v=20261210-skytea9";
import { CELLAR, createCellar } from "./cellar.js?v=20261210-skytea9";
import { Animal } from "./animals.js?v=20261208-1";
import { createNpcs } from "./npc.js?v=20261210-skytea9";
import { TeaGame } from "./tea-game.js?v=20261210-skytea9";
import { StarAtlas } from "./star-atlas.js?v=20261210-skytea9";
import { createArmillary, SkyObservatory } from "./observatory.js?v=20261210-skytea9";
import { createWishingStone } from "./wishing-stone.js?v=20261210-skytea9";
import { SkyLift } from "./sky-lift.js?v=20261210-skytea9";
import { createWeather } from "./weather.js?v=20261210-skytea9";
import { HEAVEN, createHeaven } from "./heaven.js?v=20261210-skytea9";
import { Player } from "./controls.js?v=20261210-skytea9";
import { Interactions } from "./interact.js?v=20261210-skytea9";
import { createPostFX } from "./postfx.js?v=20261210-skytea9";
import { UI } from "./ui.js?v=20261210-skytea9";
import { Quest } from "./quest.js?v=20261210-skytea9";
import { MapView } from "./map.js?v=20261210-skytea9";
import { AudioFX } from "./audio.js?v=20261210-skytea9";
import { NianFight } from "./nian.js?v=20261210-skytea9";
import { t } from "./i18n.js?v=20261210-skytea9";
import {
  loadProgress, saveProgress, clearProgress,
  saveModel, loadModels, deleteModel, clearModels,
} from "./store.js?v=20261210-skytea9";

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
// Static-ish scene: refresh the sun shadow at ~10 Hz instead of every frame.
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.needsUpdate = true;
// Keep renderer.info across the post-processing passes and capture it at the
// start of the next frame; otherwise the HUD only sees the final fullscreen pass.
renderer.info.autoReset = false;
let lastTriangles = 0;
let lastCalls = 0;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.08, 180);
camera.position.set(0, 1.64, 15);
// Layer 1 holds the water and underwater objects so the planar reflection
// camera (layer 0) does not recursively render them.
camera.layers.enable(1);

/* ------------------------------------------------------------------ */
/*  state                                                             */
/* ------------------------------------------------------------------ */

const savedProgress = loadProgress();
const storedTime = savedProgress?.time || localStorage.getItem("bh-time");
const storedSeason = ["spring", "summer", "autumn", "winter"].includes(savedProgress?.season)
  ? savedProgress.season
  : null;
const storedMoonPhase = Number.isFinite(savedProgress?.moonPhase) ? savedProgress.moonPhase : null;

const QUALITY_KEY = "bh-quality-v3";

const state = {
  started: false,
  paused: false,
  quality: QUALITY[localStorage.getItem(QUALITY_KEY)]
    ? localStorage.getItem(QUALITY_KEY)
    : "medium",
  time: TIME_PRESETS[storedTime] ? storedTime : "dusk",
  season: storedSeason,
  moonPhase: storedMoonPhase,
  weather: savedProgress?.weather === "rain" ? "rain" : "clear",
  photo: false,
  importing: false,
  everLocked: false,
  ready: false,
};

const coarse = window.matchMedia("(pointer: coarse)").matches;
let inventory = savedProgress?.inventory || 0;

let M = null;
let world = null;
let player = null;
let interactions = null;
let postfx = null;
let panda = null;
let monkey = null;
let npcs = [];
let teaGame = null;
let starAtlas = null;
let skyObservatory = null;
let skyLift = null;
let heaven = null;
let weather = null;
let heroBamboo = null;
let mapView = null;
let cellar = null;
let nian = null;
let combat = null;
let combatLoadPromise = null;
let nianDrumGroup = null;
let nianDrumObstacle = null;
let shake = 0;
let flash = 0;
let captureRequested = false;
let qualityGraceUntil = 0;
const flashEl = document.getElementById("flash");
const houses = [];
const houseColliders = [];
const houseInfo = [];
const audio = new AudioFX();

/* ------------------------------------------------------------------ */
/*  ui                                                                */
/* ------------------------------------------------------------------ */

const ui = new UI({
  onStart: () => enterWorld(),
  onResume: resume,
  onCycleQuality: cycleQuality,
  onCycleTime: cycleTime,
  onCycleWeather: () => cycleWeather(),
  onTogglePhoto: (force) => togglePhoto(force),
  onShootPhoto: () => shootPhoto(),
  onLangChange: () => { quest?.setLang(); starAtlas?.refresh(); skyObservatory?.refresh(); },
  onFile: (slot, file) => loadModelFile(slot, file),
  onDrop: handleDrop,
  onClear: (slot) => resetSlot(slot),
});

const quest = new Quest({
  ui,
  audio,
  onChange: () => saveAll(),
  onSolve: () => {
    world?.lightPuzzleLantern();
    world?.firecracker?.setOff();
    ui.toast(t("line.puzzleSolved"), 5);
    shake = 0.5;
  },
});

quest.restore(savedProgress);
starAtlas = new StarAtlas({ ui, quest, audio });
skyObservatory = new SkyObservatory({
  ui,
  quest,
  audio,
  onSeason: (season) => {
    if (!world) return;
    world.setSkySeason(season);
    state.season = season;
    saveAll();
  },
  getSeason: () => world?.getSkySeason?.() ?? "spring",
  onMoonPhase: (phase) => {
    if (!world) return;
    world.setMoonPhase(phase);
    state.moonPhase = phase;
    saveAll();
  },
  getMoonPhase: () => world?.getMoonPhase?.() ?? { phase: 0.5, illumination: 1 },
  onMeteorShower: () => {
    if (!world) return;
    const skyTime = world.getTimeName();
    if (skyTime !== "dusk" && skyTime !== "night") {
      ui.toast(t("meteor.day"), 4.2);
      return;
    }
    if (!world.isMeteorShower()) {
      world.startMeteorShower(180);
      audio.chime?.();
      ui.toast(t("meteor.toast"), 5);
    }
  },
});

const TIME_ICONS = { dawn: "◐", day: "☀", dusk: "◑", night: "☾" };

function saveAll() {
  if (!quest) return;
  saveProgress({
    ...quest.snapshot(), inventory, time: state.time,
    season: world?.getSkySeason?.() ?? state.season,
    moonPhase: world?.getMoonPhase?.().phase ?? state.moonPhase,
    weather: state.weather,
  });
}

function setWeather(name, { silent = false } = {}) {
  state.weather = name === "rain" ? "rain" : "clear";
  weather?.setRain(state.weather === "rain");
  world?.setRain(state.weather === "rain");
  if (state.started) audio?.rain(state.weather === "rain");
  ui?.setWeatherLabel(state.weather);
  if (!silent) saveAll();
  return state.weather;
}

function cycleWeather() {
  return setWeather(state.weather === "rain" ? "clear" : "rain");
}

function isSheltered(pos) {
  if (pos.y < -0.15 || pos.y > 18) return true;
  for (const h of houseInfo) {
    const dx = pos.x - h.x;
    const dz = pos.z - h.z;
    const cos = Math.cos(h.ry || 0);
    const sin = Math.sin(h.ry || 0);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (Math.abs(lx) <= h.w / 2 && Math.abs(lz) <= h.d / 2) return true;
  }
  return false;
}

function applyTime(name, notify = false) {
  if (!world) return;
  const key = TIME_PRESETS[name] ? name : "dusk";
  const preset = world.setTimeOfDay(key);
  state.time = key;
  renderer.toneMappingExposure = preset?.exposure ?? 1;
  ui.setTimeLabel(key, TIME_ICONS[key]);
  localStorage.setItem("bh-time", key);
  if (notify) {
    const cap = key[0].toUpperCase() + key.slice(1);
    ui.toast(t("ui.toastTime", { t: t(`ui.time${cap}`) }), 2.4);
  }
  saveAll();
}

function cycleTime() {
  const i = TIME_ORDER.indexOf(state.time);
  const next = TIME_ORDER[(i + 1) % TIME_ORDER.length];
  applyTime(next, true);
  return next;
}

function togglePhoto(force) {
  if (!state.started) return;
  const on = typeof force === "boolean" ? force : !state.photo;
  if (on === state.photo) return;
  state.photo = on;
  ui.setPhoto(on);
  if (on) {
    ui.closePanels();
    ui.setPrompt(null);
    if (interactions) interactions.marker.visible = false;
    ui.toast(t("ui.photoOn"), 2.8);
  } else {
    ui.setPrompt(null);
    if (state.started && !state.paused) lockPointer();
  }
}

function shootPhoto() {
  if (!state.photo) return;
  captureRequested = true;
}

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
document.getElementById("codexReset")?.addEventListener("click", () => resetProgress());

async function resetProgress() {
  if (!window.confirm(t("ui.resetConfirm"))) return;
  clearProgress();
  await clearModels();
  location.reload();
}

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

function enterWorld({ lock = true } = {}) {
  if (!state.ready) return;
  const first = !state.started;
  state.started = true;
  state.paused = false;
  qualityGraceUntil = performance.now() + 14000;
  ui.start();
  ui.pause(false);
  audio.start();
  audio.resume();
  audio.rain(state.weather === "rain");
  if (lock) lockPointer();
  if (first) {
    setTimeout(() => ui.toast(t("sys.ready"), 2.4), 500);
    // Boss model / combat assets are only needed once the player has entered.
    setTimeout(() => {
      const preload = (c) => c?.preload?.();
      if (combat) preload(combat);
      else loadCombat().then(preload).catch(() => {});
    }, 2500);
  }
}

function setCombatWorld(on) {
  if (nianDrumGroup) nianDrumGroup.visible = !on;
  // Keep the grove animals out of the battle: they are spectators, not targets,
  // and their scans cost draw calls in the busiest frame.
  if (panda?.group) panda.group.visible = !on;
  if (monkey?.group) monkey.group.visible = !on;
  if (nianDrumObstacle) {
    if (on) {
      const i = world?.obstacles?.indexOf(nianDrumObstacle) ?? -1;
      if (i >= 0) world.obstacles.splice(i, 1);
    } else if (world && !world.obstacles.includes(nianDrumObstacle)) {
      world.obstacles.push(nianDrumObstacle);
    }
  }
}

/* ------------------------------------------------------------------ */
/*  combat module (loaded on demand so the grove opens faster)         */
/* ------------------------------------------------------------------ */

function ensureCombatCss() {
  if (document.getElementById("combat-css")) return Promise.resolve();
  return new Promise((resolve) => {
    const link = document.createElement("link");
    link.id = "combat-css";
    link.rel = "stylesheet";
    link.href = "./src/combat/combat.css";
    link.onload = resolve;
    link.onerror = resolve;
    document.head.appendChild(link);
  });
}

/** Resolves with the CombatMode singleton, importing its bundle on first use. */
function loadCombat() {
  if (combat) return Promise.resolve(combat);
  if (combatLoadPromise) return combatLoadPromise;
  combatLoadPromise = (async () => {
    const [, mod] = await Promise.all([
      ensureCombatCss(),
      import("./combat/combat.js?v=20261210-skytea9"),
    ]);
    const instance = new mod.CombatMode({
      scene,
      camera,
      canvas,
      renderer,
      player,
      world,
      M,
      audio,
      walkUI: ui,
      quest,
      colliders: houseColliders,
      obstacles: world.obstacles,
      callbacks: {
        getTime: () => state.time,
        setTime: (name) => { applyTime(name, false); },
        enterWorld: () => {
          if (!state.started) enterWorld({ lock: false });
        },
        requestLock: () => lockPointer(),
        exitPointerLock: () => document.exitPointerLock?.(),
        onShake: (v) => { shake = Math.max(shake, v); },
        onFlash: (v) => { flash = Math.max(flash, v); },
        toggleLang: () => document.getElementById("langBtn")?.click(),
        onExit: () => {
          setCombatWorld(false);
          state.paused = false;
          ui.pause(false);
          if (!coarse) lockPointer();
          ui.toast(t("ui.combatExit"), 2.2);
        },
      },
    });
    combat = instance;
    return instance;
  })().catch((err) => {
    combatLoadPromise = null;
    console.warn("[combat] load failed", err);
    throw err;
  });
  return combatLoadPromise;
}

function scheduleCombatBackgroundLoad() {
  const run = () => { loadCombat().catch(() => {}); };
  if ("requestIdleCallback" in window) {
    requestIdleCallback(() => setTimeout(run, 1200), { timeout: 10000 });
  } else {
    setTimeout(run, 4000);
  }
}

async function enterCombat() {
  if (!state.ready || combat?.active) return;
  if (nian?.active) {
    ui.toast(t("nian.drumBusy"), 2.6);
    return;
  }
  if (!state.started) enterWorld({ lock: false });
  togglePhoto(false);
  setCombatWorld(true);
  try {
    const c = await loadCombat();
    c.openIntro();
  } catch (err) {
    setCombatWorld(false);
    ui.toast(t("ui.toastBad"), 4);
  }
}

/** The drum is the canonical, in-world entrance to Ember Watch. */
function enterCombatFromDrum() {
  if (!state.ready || combat?.active) return false;
  togglePhoto(false);
  if (combat) {
    setCombatWorld(true);
    return combat.startFromDrum?.() || false;
  }
  // Combat bundle is still streaming in: start as soon as it arrives.
  setCombatWorld(true);
  loadCombat().then((c) => {
    if (!c.startFromDrum?.()) setCombatWorld(false);
  }).catch(() => {
    setCombatWorld(false);
    ui.toast(t("ui.toastBad"), 4);
  });
  return true;
}

function resume() {
  state.paused = false;
  ui.pause(false);
  lockPointer();
}

document.getElementById("touchPause")?.addEventListener("click", () => {
  if (!state.started || state.photo) return;
  if (combat?.active) {
    combat.pauseGame();
    audio?.click?.();
    return;
  }
  state.paused = true;
  ui.pause(true);
  audio?.click?.();
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && state.started && !state.paused && !state.photo) {
    if (combat?.active) {
      combat.pauseGame();
    } else {
      state.paused = true;
      ui.pause(true);
    }
  }
});

document.addEventListener("pointerlockchange", () => {
  const locked = document.pointerLockElement === canvas;
  if (combat?.active) {
    if (locked) {
      state.everLocked = true;
      state.paused = false;
      ui.pause(false);
    }
    combat.onPointerLockChange(locked);
    return;
  }
  if (locked) {
    state.everLocked = true;
    state.paused = false;
    ui.pause(false);
  } else if (state.everLocked && state.started && !coarse && !ui.panelOpen && !state.photo) {
    state.paused = true;
    ui.pause(true);
  }
});

canvas.addEventListener("click", () => {
  if (!state.started || ui.panelOpen) return;
  if (combat?.active) {
    if (!coarse && !document.pointerLockElement && !combat.blocksGameplay) lockPointer();
    return;
  }
  if (state.photo) {
    if (document.pointerLockElement === canvas) shootPhoto();
    else if (!coarse) lockPointer();
    return;
  }
  if (nian?.active) {
    if (document.pointerLockElement === canvas) nian.shoot();
    else if (!coarse) lockPointer();
    return;
  }
  if (document.pointerLockElement === canvas) interact();
  else if (!coarse) lockPointer();
});

/* ------------------------------------------------------------------ */
/*  quality                                                           */
/* ------------------------------------------------------------------ */

const QORDER = ["low", "medium", "high"];

function applyQuality(name, notify = false, persist = true) {
  if (!world || !postfx) return;
  state.quality = name;
  const preset = QUALITY[name] || QUALITY.medium;
  world.setQuality(name);
  postfx.setQuality(name);
  renderer.shadowMap.needsUpdate = true;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, preset.dpr) * (preset.renderScale ?? 1);
  renderer.setPixelRatio(pixelRatio);
  postfx.setPixelRatio(pixelRatio);
  ui.setQualityLabel(name);
  if (persist) localStorage.setItem(QUALITY_KEY, name);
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
  if (combat?.active && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (combat.handleKey(e)) {
      e.preventDefault();
      return;
    }
    // Keep native browser keys and the performance panel; swallow the rest of
    // the walking-simulator hotkeys so combat cannot accidentally open panels.
    if (e.code !== "Escape" && e.code !== "KeyP" && e.code !== "F11") return;
  }
  if (state.photo) {
    if (e.code === "KeyF" || e.code === "Escape") { togglePhoto(false); e.preventDefault(); return; }
    if (e.code === "Enter") { shootPhoto(); e.preventDefault(); return; }
  }
  const quizPanel = document.getElementById("quizPanel");
  if (quizPanel && !quizPanel.hidden) {
    if (e.code === "Digit1") { quest.answer(0); return; }
    if (e.code === "Digit2") { quest.answer(1); return; }
    if (e.code === "Digit3") { quest.answer(2); return; }
  }
  switch (e.code) {
    case "KeyL": document.getElementById("langBtn").click(); break;
    case "KeyQ": cycleQuality(); break;
    case "KeyT": cycleTime(); break;
    case "KeyF": togglePhoto(true); break;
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
  const pixelRatio = Math.min(window.devicePixelRatio || 1, preset.dpr) * (preset.renderScale ?? 1);
  renderer.setPixelRatio(pixelRatio);
  postfx?.setPixelRatio(pixelRatio);
  renderer.setSize(w, h, false);
  postfx?.setSize(w, h);
}
window.addEventListener("resize", resize);

/* ------------------------------------------------------------------ */
/*  interaction                                                       */
/* ------------------------------------------------------------------ */

function interact() {
  if (!state.started || state.paused || ui.panelOpen || state.photo) return;
  if (combat?.active) {
    combat.interact();
    return;
  }
  if (nian?.active) {
    nian.shoot();
    return;
  }
  if (player.seated) {
    if (player.riding) return;
    player.stand();
    return;
  }
  if (interactions) interactions.trigger();
}

/* ------------------------------------------------------------------ */
/*  model import                                                      */
/* ------------------------------------------------------------------ */

const loader = new GLTFLoader();

const BUNDLED_MODELS = {
  panda: { url: "./assets/models/panda.glb", name: "panda.glb" },
  monkey: { url: "./assets/models/monkey.glb", name: "monkey.glb" },
  bamboo: { url: "./assets/models/bamboo.glb", name: "bamboo.glb", autoLoad: false },
};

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

/**
 * The scanned bamboo arrives as 33 separate meshes. Merge them by material
 * (and attribute layout) so the hero plant costs a handful of draw calls
 * instead of three dozen.
 */
function mergeModelByMaterial(object) {
  object.updateMatrixWorld(true);
  const buckets = new Map();
  object.traverse((o) => {
    if (!o.isMesh) return;
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!mat) return;
    const geo = o.geometry.clone();
    geo.applyMatrix4(o.matrixWorld);
    const signature = `${mat.uuid}|${Object.keys(geo.attributes).sort().join(",")}|${geo.index ? 1 : 0}`;
    if (!buckets.has(signature)) buckets.set(signature, { mat, geos: [] });
    buckets.get(signature).geos.push(geo);
  });
  const out = new THREE.Group();
  for (const { mat, geos } of buckets.values()) {
    if (geos.length === 1) {
      const mesh = new THREE.Mesh(geos[0], mat);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      out.add(mesh);
      continue;
    }
    const merged = mergeGeometries(geos, false);
    if (!merged) {
      for (const g of geos) {
        const mesh = new THREE.Mesh(g, mat);
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        out.add(mesh);
      }
      continue;
    }
    geos.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}

async function parseGLB(file) {
  const buffer = await file.arrayBuffer();
  const gltf = await loader.parseAsync(buffer, "");
  gltf.scene.userData.animations = gltf.animations || [];
  return gltf;
}

const HERO_BAMBOO = { height: 6.0, x: 13.4, z: -9.5, radius: 1.2 };
let heroBambooObstacle = null;

function setHeroBamboo(object) {
  clearHeroBamboo();
  const holder = new THREE.Group();
  holder.add(object);
  object.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  const s = HERO_BAMBOO.height / Math.max(size.y, 0.001);
  object.scale.multiplyScalar(s);
  object.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(object);
  object.position.x += HERO_BAMBOO.x - (box.min.x + box.max.x) / 2;
  object.position.z += HERO_BAMBOO.z - (box.min.z + box.max.z) / 2;
  object.position.y -= box.min.y;
  object.traverse((o) => {
    if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; }
  });
  scene.add(holder);
  heroBamboo = holder;
  if (world && !heroBambooObstacle) {
    heroBambooObstacle = { x: HERO_BAMBOO.x, z: HERO_BAMBOO.z, r: HERO_BAMBOO.radius };
    world.obstacles.push(heroBambooObstacle);
  }
}

function clearHeroBamboo() {
  if (!heroBamboo) return;
  if (heroBambooObstacle && world) {
    const i = world.obstacles.indexOf(heroBambooObstacle);
    if (i >= 0) world.obstacles.splice(i, 1);
    heroBambooObstacle = null;
  }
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

function applyModel(slot, gltf, name) {
  const object = gltf.scene;
  object.userData.animations = gltf.animations || [];
  if (slot === "bamboo") {
    const merged = mergeModelByMaterial(object);
    // The original primitives are no longer needed once merged.
    object.traverse((o) => { if (o.isMesh) o.geometry?.dispose?.(); });
    const tris = countTriangles(merged);
    setHeroBamboo(merged);
    return tris;
  }
  const animal = slot === "panda" ? panda : monkey;
  animal.setModel(object, name);
  return animal.triangles || 0;
}

async function loadBundledModel(slot) {
  const info = BUNDLED_MODELS[slot];
  if (!info) return false;
  const gltf = await loader.loadAsync(info.url);
  applyModel(slot, gltf, info.name);
  ui.setSlot(slot, info.name);
  return true;
}

async function loadBundledModels() {
  const slots = Object.keys(BUNDLED_MODELS).filter((slot) => {
    if (BUNDLED_MODELS[slot].autoLoad === false) return false;
    if (slot === "bamboo") return !heroBamboo;
    const animal = slot === "panda" ? panda : monkey;
    return animal && !animal.modelRoot;
  });
  if (!slots.length) return;
  await Promise.allSettled(slots.map(async (slot) => {
    try {
      await loadBundledModel(slot);
    } catch (err) {
      console.warn("[bundled model]", slot, err);
    }
  }));
}

async function loadModelFile(slot, file, opts = {}) {
  const { persist = true, silent = false } = opts;
  if (!["panda", "monkey", "bamboo"].includes(slot)) return false;
  if (state.importing) return false;
  if (/\.zip$/i.test(file.name)) { ui.toast(t("ui.toastZip")); return false; }
  if (!/\.(glb|gltf)$/i.test(file.name)) { ui.toast(t("ui.toastBad")); return false; }

  state.importing = true;
  ui.showLoading(t("ui.loading"));
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 40)));

  try {
    const gltf = await parseGLB(file);
    const tris = applyModel(slot, gltf, file.name);
    if (slot === "bamboo" && tris > 500000 && !silent) {
      ui.toast(t("ui.toastHighPoly", { n: Math.round(tris / 1000) }), 4.5);
    }
    ui.setSlot(slot, file.name);
    if (!silent) ui.toast(t("ui.toastLoaded", { name: file.name }));

    if (persist) {
      try {
        const stored = await saveModel(slot, file);
        if (!stored && /\.glb$/i.test(file.name) && !silent) {
          ui.toast(t("ui.toastModelPersistFail"), 4.2);
        }
      } catch (err) {
        console.warn("[model store]", err);
        if (!silent) ui.toast(t("ui.toastModelPersistFail"), 4.2);
      }
    }
    return true;
  } catch (err) {
    console.error("[import]", err);
    if (!silent) ui.toast(t("ui.toastBad"), 4);
    return false;
  } finally {
    ui.hideLoading();
    state.importing = false;
  }
}

async function restoreSavedModels() {
  try {
    const entries = await loadModels();
    if (!entries.length) return;
    const restored = [];
    for (const { slot, file } of entries) {
      const ok = await loadModelFile(slot, file, { persist: false, silent: true });
      if (ok) restored.push(file.name);
    }
    if (restored.length) {
      ui.toast(t("ui.toastRestored", { name: restored.join(" · ") }), 3.6);
    }
  } catch (err) {
    console.warn("[model restore]", err);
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

async function resetSlot(slot) {
  deleteModel(slot);
  if (slot === "bamboo") {
    clearHeroBamboo();
  } else {
    const animal = slot === "panda" ? panda : monkey;
    animal.clearModel();
  }
  if (BUNDLED_MODELS[slot]) {
    try {
      await loadBundledModel(slot);
      ui.toast(t("ui.toastReset", { name: t(`ui.${slot}`) }));
      return;
    } catch (err) {
      console.warn("[bundled model]", slot, err);
    }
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
    x: 0, z: -14, rotY: 0, w: 9.2, d: 7.2,
    name: "凌云阁", nameEn: "Cloud Pavilion",
  };
  const h = buildPavilion(M, {
    player,
    audio,
    onLuxuryEntry: () => quest.addEntry("lacquer"),
  });
  return registerHouse(h, spec);
}

function setupTeaCorner(templates) {
  const pav = houses.find((h) => h.name === "凌云阁");
  if (!pav || !templates || !templates.teaTable || !templates.teaSet) return;

  const tableT = templates.teaTable;
  const setT = templates.teaSet;
  const scale = 1.35 / Math.max(tableT.size.x, tableT.size.z);
  const placed = placeFurniture(tableT, pav.group, {
    type: "teaTable", x: -2.75, y: 0.34, z: 1.35, ry: 0.35, scale,
  });
  if (!placed) return;

  const top = placed.worldBox.max.y;
  const center = placed.worldBox.getCenter(new THREE.Vector3());
  const setScale = 0.55 / Math.max(setT.size.x, setT.size.z);
  placeFurniture(setT, pav.group, {
    type: "teaSet",
    x: center.x - pav.group.position.x,
    y: top - pav.group.position.y,
    z: center.z - pav.group.position.z,
    ry: 0.35,
    scale: setScale,
  });

  if (templates.pot) {
    const s = 0.44 / Math.max(templates.pot.size.y, 0.001);
    placeFurniture(templates.pot, pav.group, {
      type: "pot", x: -3.55, y: 0.34, z: 2.45, ry: 0.25, scale: s,
    });
  }

  if (templates.lantern) {
    const s = 0.95 / Math.max(templates.lantern.size.y, 0.001);
    placeFurniture(templates.lantern, pav.group, {
      type: "lantern", x: -3.6, y: 0.34, z: 0.55, ry: 0.2, scale: s,
    });
    const light = new THREE.PointLight(0xffb066, 1.6, 5, 2);
    light.position.set(-3.6, 1.35, 0.55);
    pav.group.add(light);
  }

  // two silk floor cushions on the near side of the low table
  for (const dx of [-0.78, 0.78]) {
    const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.1, 0.55), M.silk);
    cushion.position.set(-2.75 + dx, 0.39, 2.15);
    cushion.rotation.y = 0.35;
    cushion.castShadow = true;
    cushion.receiveShadow = true;
    pav.group.add(cushion);
  }

  const size = placed.worldBox.getSize(new THREE.Vector3());
  houseColliders.push({
    x: center.x, y: center.y, z: center.z,
    w: size.x, h: size.y, d: size.z,
    ry: 0, solid: true, walkable: false, disabled: false,
  });

  interactions.add({
    position: pav.anchorPoint(new THREE.Vector3(-2.75, 1.0, 1.35)),
    anchor: pav.anchorPoint(new THREE.Vector3(-2.75, 1.45, 1.35)),
    radius: 2.0,
    label: () => t("int.tea"),
    action: () => {
      const p = pav.anchorPoint(new THREE.Vector3(-2.75, 0.34, 2.25));
      player.sitAt(p, pav.group.rotation.y, 1.02);
      audio?.chime?.();
      return "line.tea";
    },
  });
}

function addAnimalInteractions() {
  const pandaItem = {
    position: panda.group.position,
    anchor: () => panda.getAnchor(),
    radius: 4.2,
    animal: panda,
    whoKey: "who.panda",
    label: () => t(inventory > 0 ? "int.feedPanda" : "int.petPanda"),
    action: () => {
      quest.addEntry("panda");
      const feeding = inventory > 0;
      const key = panda.interact(feeding ? "feed" : "pet");
      if (feeding && key) {
        inventory--;
        ui.setInventory(inventory);
        saveAll();
      }
      return key;
    },
  };
  interactions.add(pandaItem);

  interactions.add({
    position: monkey.group.position,
    anchor: () => monkey.getAnchor(),
    radius: 4.4,
    animal: monkey,
    whoKey: "who.monkey",
    label: () => t("int.playMonkey"),
    action: () => {
      quest.addEntry("monkey");
      return monkey.interact();
    },
  });
}

function addNianDrum() {
  const x = 0;
  const z = 9.8;
  const group = new THREE.Group();
  group.position.set(x, 0, z);

  const redMat = new THREE.MeshStandardMaterial({
    color: 0xa5251c, roughness: 0.62, emissive: new THREE.Color(0x220402), emissiveIntensity: 0.35,
  });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xdcc79b, roughness: 0.82 });
  const woodMat = M.woodDark;

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.95, 20), redMat);
  body.rotation.x = Math.PI / 2;
  body.position.y = 0.92;
  body.castShadow = true;
  group.add(body);

  for (const s of [-1, 1]) {
    const head = new THREE.Mesh(new THREE.CircleGeometry(0.46, 20), skinMat);
    head.position.set(0, 0.92, s * 0.481);
    head.rotation.y = s > 0 ? 0 : Math.PI;
    group.add(head);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.035, 8, 28), M.gold);
    rim.position.set(0, 0.92, s * 0.49);
    group.add(rim);
  }
  for (const s of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, 0.14), woodMat);
    post.position.set(s * 0.6, 0.525, 0);
    post.castShadow = true;
    group.add(post);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.7), woodMat);
    foot.position.set(s * 0.6, 0.06, 0);
    group.add(foot);
  }
  const cross = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.1), woodMat);
  cross.position.y = 1.5;
  group.add(cross);

  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.7, 6), woodMat);
  stick.position.set(0.42, 1.12, 0.32);
  group.add(stick);
  const stickHead = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), skinMat);
  stickHead.position.set(0.42, 1.45, 0.32);
  group.add(stickHead);
  const stickLoop = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.009, 5, 10), M.gold);
  stickLoop.position.set(0.42, 1.49, 0.32);
  stickLoop.rotation.x = Math.PI / 2;
  group.add(stickLoop);

  const tagCanvas = document.createElement("canvas");
  tagCanvas.width = 128;
  tagCanvas.height = 160;
  const tagCtx = tagCanvas.getContext("2d");
  tagCtx.fillStyle = "#a5251c";
  tagCtx.fillRect(0, 0, 128, 160);
  tagCtx.strokeStyle = "#e8c477";
  tagCtx.lineWidth = 5;
  tagCtx.strokeRect(7, 7, 114, 146);
  tagCtx.fillStyle = "#f2d79a";
  tagCtx.font = "88px 'Songti SC', 'STSong', serif";
  tagCtx.textAlign = "center";
  tagCtx.textBaseline = "middle";
  tagCtx.fillText("年", 64, 84);
  const tagTex = new THREE.CanvasTexture(tagCanvas);
  tagTex.colorSpace = THREE.SRGBColorSpace;
  const tag = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.52),
    new THREE.MeshStandardMaterial({ map: tagTex, roughness: 0.8, side: THREE.DoubleSide }),
  );
  tag.position.set(0, 0.62, 0.5);
  group.add(tag);

  scene.add(group);
  nianDrumGroup = group;
  nianDrumObstacle = { x, z, r: 0.8 };
  world.obstacles.push(nianDrumObstacle);
  world.mapData.landmarks.push({
    x, z, type: "nian",
    label: { zh: "岁火鼓", en: "Ember Drum" },
  });

  interactions.add({
    position: new THREE.Vector3(x, 0.9, z),
    anchor: new THREE.Vector3(x, 1.55, z),
    radius: 2.5,
    enabled: () => !combat?.active && !nian?.active,
    label: () => {
      if (combat?.active || nian?.active) return t("nian.drumBusy");
      if (state.time === "night") return t("nian.drum");
      return state.time === "dusk" ? t("nian.drumDusk") : t("nian.drumDay");
    },
    action: () => {
      if (combat?.active || nian?.active) return null;
      if (state.time !== "night") {
        ui.toast(t("nian.needNight"), 3.4);
        return null;
      }
      if (!enterCombatFromDrum()) {
        // Legacy fallback if the combat director is unavailable.
        nian.start();
      }
      return "line.nian.summon";
    },
  });
}

/* ------------------------------------------------------------------ */
/*  boot                                                              */
/* ------------------------------------------------------------------ */

const mark = (name) => { try { performance.mark("bh:" + name); (window.__bhMarks ||= []).push([name, Math.round(performance.now()), renderer.info.programs?.length ?? -1]); } catch {} };

async function boot() {
  mark("boot-start");
  ui.showLoading(t("ui.preparing"));

  try {
    const hdri = await loadHDRI(renderer);
    scene.environment = hdri.env;
    // The visible sky is drawn by src/sky.js so time-of-day can change it.
    scene.background = null;
    scene.environmentIntensity = 0.9;
  } catch (err) {
    console.warn("[hdri]", err);
    scene.environment = null;
  }

  mark("hdri-done");
  M = createMaterials();
  mark("materials-done");

  player = new Player(camera, canvas, { start: new THREE.Vector3(0, 0, 15) });
  player.onInteract = interact;

  interactions = new Interactions(scene, camera, player, ui);

  world = createWorld(scene, renderer, M, {
    camera,
    player,
    interactions,
    audio,
    quest,
    groundHoles: CELLAR.holes,
    onCollectShoot: () => {
      inventory++;
      ui.setInventory(inventory);
      saveAll();
    },
    onExplosion: () => { shake = Math.max(shake, 0.55); },
    onFlash: (v) => { flash = Math.max(flash, v); },
    onEntry: (id) => quest.addEntry(id),
  });

  mark("world-done");
  if (state.season) world.setSkySeason(state.season);
  if (Number.isFinite(state.moonPhase)) world.setMoonPhase(state.moonPhase);

  addHouse({
    M,
    x: -13.0, z: -2.5, rotY: Math.PI / 2,
    w: 7.4, d: 6.2, stairX: 1.7, roofRise: 1.15,
    name: "竹隐居", nameEn: "Bamboo Retreat",
  });
  addPavilion();

  const pavilion = houses.find((h) => h.name === "凌云阁");
  if (pavilion) {
    const armillary = createArmillary(M);
    armillary.group.position.set(-3.2, 3.4, 4.28);
    pavilion.group.add(armillary.group);
    world.obstacles.push({ x: -3.2, z: -9.72, r: 0.5, yMin: 3.2, yMax: 4.1 });
    world.mapData.landmarks.push({
      x: -3.2, z: -9.72, type: "observatory",
      label: { zh: "观星台", en: "Star Observatory" },
    });
    interactions.add({
      position: new THREE.Vector3(-3.2, 3.95, -9.9),
      anchor: new THREE.Vector3(-3.2, 4.72, -9.72),
      radius: 2.0,
      label: () => (world.getTimeName() === "day" ? t("int.armillaryDay") : t("int.armillary")),
      action: () => {
        if (world.getTimeName() === "day") return "line.armillary.day";
        skyObservatory.open();
        return null;
      },
    });
  }

  const wishStone = createWishingStone(M);
  wishStone.position.set(5.2, 0, 11.6);
  scene.add(wishStone);
  world.obstacles.push({ x: 5.2, z: 11.6, r: 0.5 });
  world.mapData.landmarks.push({
    x: 5.2, z: 11.6, type: "wish",
    label: { zh: "许愿石", en: "Wishing Stone" },
  });
  interactions.add({
    position: new THREE.Vector3(5.2, 0.9, 11.6),
    anchor: new THREE.Vector3(5.2, 1.6, 11.6),
    radius: 2.4,
    label: () => t("int.wish"),
    action: () => {
      const skyTime = world.getTimeName();
      if (skyTime !== "dusk" && skyTime !== "night") return "line.wish.day";
      if (!world.isMeteorShower()) return "line.wish.noMeteor";
      const isNew = quest.addEntry("wish");
      if (isNew) audio.chime?.();
      return "line.wish.made";
    },
  });

  interactions.add({
    position: new THREE.Vector3(4.2, 0.85, 10.6),
    anchor: new THREE.Vector3(4.8, 1.45, 9.9),
    radius: 2.0,
    label: () => t("int.moonView"),
    action: () => {
      const skyTime = world.getTimeName();
      if (skyTime !== "dusk" && skyTime !== "night") return "line.moonView.day";
      const seat = new THREE.Vector3(4.2, 0.48, 10.6);
      player.sitAt(seat, -0.86, 1.02);
      audio.chime?.();
      const { illumination } = world.getMoonPhase();
      if (illumination < 0.12) return "line.moonView.new";
      return illumination > 0.85 ? "line.moonView.full" : "line.moonView.moon";
    },
  });

  skyLift = new SkyLift({
    scene, M, player, camera, interactions, audio, quest, ui,
    houseColliders, obstacles: world.obstacles,
    topArrival: HEAVEN.arrival, glideLaunch: HEAVEN.launch,
  });
  heaven = createHeaven({
    scene, M, player, interactions, quest, audio, ui,
    houseColliders, obstacles: world.obstacles,
    onDescend: () => skyLift?.startRide(-1),
    onGlide: () => skyLift?.startGlide(),
  });
  world.mapData.landmarks.push({
    x: 0, z: -23, type: "lift",
    label: { zh: "通天梯", en: "Sky Lift" },
  });

  cellar = createCellar(scene, M, {
    interactions, audio, quest, player, obstacles: world.obstacles,
    onStarAtlas: () => starAtlas?.open(),
  });
  houseColliders.push(...cellar.colliders);
  CELLAR.obstacles.forEach((o) => world.obstacles.push(o));
  player.groundHoles = CELLAR.holes;
  world.mapData.landmarks.push({
    x: CELLAR.stair.x,
    z: CELLAR.stair.z0 + 1.0,
    type: "cellar",
    label: { zh: "茶窖", en: "Tea Cellar" },
  });

  panda = new Animal("panda", { position: new THREE.Vector3(-5.8, 0, 0.8) });
  panda.facing = Math.atan2(5.8, 14.2);
  panda.ui = ui;
  panda.audio = audio;
  // The sitting panda is a real body, not a hologram: keep the player from
  // walking straight through it.
  const pandaObstacle = {
    x: panda.group.position.x,
    z: panda.group.position.z,
    r: 0.55,
  };
  world.obstacles.push(pandaObstacle);
  panda.obstacle = pandaObstacle;
  monkey = new Animal("monkey", {
    position: new THREE.Vector3(5.4, 0, -1.2),
    home: new THREE.Vector3(5.4, 0, -1.2),
  });
  monkey.facing = Math.atan2(-5.4, 16.2);
  monkey.ui = ui;
  monkey.audio = audio;
  monkey.colliders = houseColliders;
  monkey.obstacles = world.obstacles;
  scene.add(panda.group, monkey.group);
  addAnimalInteractions();

  nian = new NianFight({
    scene, camera, player, ui, audio, renderer,
    onPlayerHit: () => {
      shake = Math.max(shake, 0.72);
      flash = Math.max(flash, 0.28);
    },
    onDefeat: () => {
      quest.addEntry("nian");
      // Sound-only celebration: the visual firecracker burst is a frame spike
      // at the exact moment the player is already in a heavy scene.
      audio.firecrackers();
    },
    onStart: () => {
      ui.setPrompt(t("nian.fire"));
      if (nianDrumGroup) nianDrumGroup.visible = false;
      if (nianDrumObstacle) {
        const i = world.obstacles.indexOf(nianDrumObstacle);
        if (i >= 0) world.obstacles.splice(i, 1);
      }
    },
    onEnd: () => {
      ui.setPrompt(null);
      if (interactions) interactions.marker.visible = false;
      if (nianDrumGroup) nianDrumGroup.visible = true;
      if (nianDrumObstacle && !world.obstacles.includes(nianDrumObstacle)) {
        world.obstacles.push(nianDrumObstacle);
      }
    },
  });
  addNianDrum();

  player.setColliders(houseColliders);
  player.setObstacles(world.obstacles);

  pointLights = [];
  scene.traverse((o) => { if (o.isPointLight && !o.userData.viewLight) pointLights.push(o); });
  // Limit the active point lights BEFORE compiling shaders / the warmup render.
  // Otherwise three.js builds a shader variant with all ~44 point lights at
  // once, only for the first tick to hide most of them and force a recompile.
  updatePointLightBudget();

  // Free CC0 furniture is loaded after the houses are registered. Slots are
  // in house-local coordinates, so the same bed/table/chair set can dress
  // both the retreat and the rebuilt pavilion.
  loadFurnitureTemplates().then((templates) => {
    for (const h of houses) {
      for (const slot of h.furnitureSlots || []) {
        const placed = placeFurniture(templates[slot.type], h.group, slot);
        if (!placed) continue;
        if (slot.type === "chair") continue;
        const box = placed.worldBox;
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        houseColliders.push({
          x: center.x, y: center.y, z: center.z,
          w: size.x, h: size.y, d: size.z,
          ry: 0, solid: true, walkable: false,
        });
      }
    }
    setupTeaCorner(templates);
    cellar?.decorate(templates);
  }).catch((err) => console.warn("[furniture] load failed", err));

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
      bamboo: world.mapData.bamboo,
      landmarks: world.mapData.landmarks,
      animals: [
        { x: panda.group.position.x, z: panda.group.position.z, type: "panda" },
        { x: monkey.group.position.x, z: monkey.group.position.z, type: "monkey" },
      ],
      slips: chestSlip ? [...world.mapData.slips, chestSlip] : world.mapData.slips,
    }),
  });

  postfx = createPostFX(renderer, scene, camera);

  applyQuality(state.quality, false, false);
  applyTime(state.time, false);
  weather = createWeather({ scene, count: coarse ? 650 : 1000 });
  setWeather(state.weather, { silent: true });
  ui.setInventory(inventory);
  updatePointLightBudget();
  mark("scene-built");

  world.restoreProgress(savedProgress);
  if (savedProgress && houses[0]?.state && quest.hasSlip("two")) {
    houses[0].state.chestOpen = true;
  }

  await restoreSavedModels();
  mark("models-restored");
  const [, loadedNpcs] = await Promise.all([
    loadBundledModels(),
    createNpcs({ scene, interactions, ui, quest, player }).catch((err) => {
      console.warn("[npc] load failed", err);
      return [];
    }),
  ]);
  npcs = loadedNpcs;
  for (const npc of npcs) {
    world.mapData.landmarks.push({
      x: npc.group.position.x,
      z: npc.group.position.z,
      type: "npc",
      label: npc.def.mapLabel,
    });
  }
  const teaMaster = npcs.find((npc) => npc.id === "npc.teaMaster");
  teaGame = new TeaGame({
    ui,
    quest,
    audio,
    onStart: () => teaMaster?.gesture(),
    onFinish: () => teaMaster?.gesture(),
    onClose: () => teaMaster?.say("line.teaMaster.tea", 5),
  });
  interactions.add({
    position: new THREE.Vector3(-2.75, 1.28, -12.65),
    anchor: new THREE.Vector3(-2.75, 1.52, -12.65),
    radius: 2.2,
    label: () => t("int.teaCeremony"),
    action: () => {
      teaGame.openPanel();
      return null;
    },
  });

  mark("models-npcs-done");

  state.ready = true;
  ui.hideLoading();
  ui.startBtn?.focus?.();
  mark("ready");

  bootLoop();
  scheduleWarmup();
  if (params.get("play") === "1") {
    enterWorld({ lock: false });
    const p = params.get("pos");
    if (p) {
      const [x, z] = p.split(",").map(Number);
      const y = params.has("y") ? Number(params.get("y")) : 0;
      if (Number.isFinite(x) && Number.isFinite(z)) {
        player.position.set(x, Number.isFinite(y) ? y : 0, z);
      }
    }
    if (params.has("yaw")) player.setLook(Number(params.get("yaw")), Number(params.get("pitch") ?? "-0.03"));
    if (params.has("q")) {
      const q = params.get("q");
      if (["low", "medium", "high"].includes(q)) applyQuality(q, false, false);
    }
    if (params.has("time")) applyTime(params.get("time"), false);
    if (params.get("mode") === "combat") enterCombat();
  }
  scheduleCombatBackgroundLoad();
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
let shadowTimer = 0;
let lightBudgetTimer = 0;
let pointLights = [];
const tmpLightPos = new THREE.Vector3();

// High quality keeps every lamp and ceiling wash in a room alive; lower tiers
// shed the furthest lights first to protect the frame budget (and to keep the
// shader's light loop short).
function updatePointLightBudget() {
  if (!pointLights.length) return;
  const active = [];
  for (const light of pointLights) {
    if (light.intensity <= 0.01) { light.visible = false; continue; }
    light.getWorldPosition(tmpLightPos);
    active.push({ light, d: player.position.distanceToSquared(tmpLightPos) });
  }
  active.sort((a, b) => a.d - b.d);
  for (const { light } of active) light.visible = false;
  const lightCap = state.quality === "high" ? 12 : state.quality === "medium" ? 7 : 4;
  for (let i = 0; i < Math.min(lightCap, active.length); i++) active[i].light.visible = true;
}

let warmupDone = false;

// Show the title screen first, then compile the render-target shader variants
// (and draw one warmup frame) in the background so entering the grove is
// smooth without holding up the loading overlay. If the player clicks before
// this runs, the first regular frame simply does the same work.
function scheduleWarmup() {
  let armed = false;
  const arm = () => {
    if (armed) return;
    armed = true;
    setTimeout(() => {
      if (warmupDone) return;
      try {
        postfx?.render(0);
      } catch (err) {
        console.warn("[warmup]", err);
      }
      warmupDone = true;
      mark("postfx-warm-done");
    }, 0);
  };
  // Wait two frames when the tab is visible so the title screen paints first;
  // the timer fallback still fires if rAF is paused (background/hidden tab).
  requestAnimationFrame(() => requestAnimationFrame(arm));
  setTimeout(arm, 150);
}

function bootLoop() {
  requestAnimationFrame(tick);
}

function tick() {
  requestAnimationFrame(tick);
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;
  lastTriangles = renderer.info.render.triangles;
  lastCalls = renderer.info.render.calls;
  renderer.info.reset();

  const uiOpen = !!ui.panelOpen;
  const combatActive = !!combat?.active;
  const combatBlocked = !!combat?.blocksGameplay;
  if (!state.paused && state.started && !uiOpen) {
    if (combatActive) {
      if (!combatBlocked) player.update(dt);
      if (interactions) interactions.marker.visible = false;
      ui.setPrompt(null);
    } else {
      skyLift?.update(dt);
      player.update(dt);
      if (state.photo) {
        if (interactions) interactions.marker.visible = false;
        ui.setPrompt(null);
      } else if (nian?.active) {
        if (interactions) interactions.marker.visible = false;
        ui.setPrompt(coarse ? null : (nian.ready ? t("nian.fire") : null));
      } else if (player.seated) {
        ui.setPrompt(player.riding ? null : t("int.stand"));
        interactions.update(dt, time);
      } else {
        interactions.update(dt, time);
      }
      if (!state.photo && nian) nian.update(dt, time);
      for (const h of houses) h.update(dt);
    }
    for (const a of [panda, monkey]) {
      if (a) a.update(dt, time, player.position, ui.langCode);
    }
    for (const npc of npcs) npc.update(dt, time, player.position, combatActive);
  }

  if (combatActive) {
    combat.update(dt, time);
    if (interactions) interactions.marker.visible = false;
    ui.setPrompt(null);
  }

  if ((uiOpen || state.photo) && interactions) {
    interactions.marker.visible = false;
    if (uiOpen) ui.setPrompt(null);
  }

  if (world) world.update(dt, time);
  if (weather) weather.update(dt, player.position, isSheltered(player.position));
  if (cellar) cellar.update(dt, time);
  if (mapView) mapView.update(dt);
  if (state.ready && !combatActive) ui.updateBubbles(camera);

  if (shake > 0.002 && !uiOpen && !state.photo) {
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

  shadowTimer += dt;
  if (shadowTimer > 0.33) {
    if (world?.sun?.shadow.intensity > 0.01) renderer.shadowMap.needsUpdate = true;
    shadowTimer = 0;
  }

  lightBudgetTimer += dt;
  if (lightBudgetTimer > 0.2 && pointLights.length) {
    lightBudgetTimer = 0;
    updatePointLightBudget();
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
      ui.setStats(fps, lastTriangles, lastCalls, info.memory.geometries, info.memory.textures);
    }
  }
  if (state.started && !state.paused && autoTimer >= 2.5) {
    autoTimer = 0;
    if (performance.now() < qualityGraceUntil) {
      lowCount = 0;
    } else {
      if (fps < 34) lowCount++; else lowCount = 0;
      if (lowCount >= 3 && state.quality !== "low" && !state.importing) {
        const i = QORDER.indexOf(state.quality);
        const next = QORDER[Math.max(0, i - 1)];
        applyQuality(next, false, false);
        qualityGraceUntil = performance.now() + 10000;
        const cap = next[0].toUpperCase() + next.slice(1);
        ui.toast(t("ui.toastAutoQuality", { q: t(`ui.quality${cap}`) }), 3.4);
        lowCount = 0;
      }
    }
  }

  if (postfx) {
    // While the title screen is up, wait for the deferred warmup frame before
    // rendering at full rate (skipping this keeps the title screen instant).
    if (state.started || warmupDone) postfx.render(time);
  } else {
    renderer.render(scene, camera);
  }

  if (captureRequested) {
    captureRequested = false;
    capturePhotoNow();
  }
}

function capturePhotoNow() {
  try {
    const url = canvas.toDataURL("image/png");
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    const a = document.createElement("a");
    a.href = url;
    a.download = `bamboo-hollow-${stamp}.png`;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
    ui.toast(t("ui.photoSaved"), 2.4);
    audio.click();
  } catch (err) {
    console.warn("[photo]", err);
    ui.toast(t("ui.toastBad"), 4);
  }
  flash = Math.max(flash, 0.35);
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
  get npcs() { return npcs; },
  get teaGame() { return teaGame; },
  get starAtlas() { return starAtlas; },
  get skyObservatory() { return skyObservatory; },
  get skyLift() { return skyLift; },
  get heaven() { return heaven; },
  get weather() { return weather; },
  get heroBamboo() { return heroBamboo; },
  get state() { return state; },
  get postfx() { return postfx; },
  get mapView() { return mapView; },
  get quest() { return quest; },
  get nian() { return nian; },
  get nianDrum() { return nianDrumGroup; },
  get combat() { return combat; },
  startNian: () => nian?.start(),
  startCombat: () => enterCombat(),
  applyQuality,
  applyTime,
  cycleTime,
  togglePhoto,
  shootPhoto,
  saveAll,
  resetSlot,
  loadBundledModels,
};

const params = new URLSearchParams(location.search);
if (params.get("play") === "1") {
  // Debug/screenshot entry: skip the intro overlay even if the ready handshake
  // is still in flight under a virtual-time budget.
  const startEl = document.getElementById("start");
  if (startEl) { startEl.classList.add("gone"); startEl.style.display = "none"; }
  const loadingEl = document.getElementById("loading");
  if (loadingEl) loadingEl.style.display = "none";
}

boot();
