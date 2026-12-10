import * as THREE from "three";
import { t } from "./i18n.js?v=20261210-skytea8";

/*
 * 观星台 / The star observatory.
 *
 * A brass armillary sphere on the Cloud Pavilion balcony. Turning it to one
 * of the four seasons rotates the actual night sky and opens a small seasonal
 * star wheel; visiting all four adds a codex note.
 */

const SEASONS = ["spring", "summer", "autumn", "winter"];
const SEASON_META = {
  spring: { zh: "春", en: "Spring", angle: 0, dirZh: "东", dirEn: "E" },
  summer: { zh: "夏", en: "Summer", angle: Math.PI / 2, dirZh: "南", dirEn: "S" },
  autumn: { zh: "秋", en: "Autumn", angle: Math.PI, dirZh: "西", dirEn: "W" },
  winter: { zh: "冬", en: "Winter", angle: -Math.PI / 2, dirZh: "北", dirEn: "N" },
};

/* ------------------------------------------------------------------ */
/*  armillary sphere                                                  */
/* ------------------------------------------------------------------ */

export function createArmillary(M) {
  const group = new THREE.Group();
  group.name = "armillary-sphere";

  const brass = new THREE.MeshStandardMaterial({
    color: 0xb98b4b,
    metalness: 0.82,
    roughness: 0.34,
    emissive: 0x2a1a08,
    emissiveIntensity: 0.25,
  });
  const darkBrass = new THREE.MeshStandardMaterial({
    color: 0x6e5532,
    metalness: 0.7,
    roughness: 0.46,
  });

  // Stone foot, timber post, brass cradle.
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.12, 12), M.stoneDark);
  foot.position.y = 0.06;
  group.add(foot);

  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 0.48, 10), M.woodDark);
  post.position.y = 0.36;
  group.add(post);

  const cradle = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.14, 0.06, 12), darkBrass);
  cradle.position.y = 0.62;
  group.add(cradle);

  const centerY = 0.98;
  const ring = (radius, tube, rotation, material = brass) => {
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 10, 56), material);
    mesh.rotation.set(...rotation);
    mesh.position.y = centerY;
    group.add(mesh);
    return mesh;
  };

  // Horizon, meridian and ecliptic rings.
  ring(0.46, 0.018, [Math.PI / 2, 0, 0]);
  ring(0.44, 0.018, [0, Math.PI / 2, 0]);
  ring(0.38, 0.015, [Math.PI / 2 - 0.41, 0, 0], darkBrass);
  ring(0.3, 0.013, [0, 0, Math.PI / 2], darkBrass);

  // The small earth / star globe at the centre.
  const globe = new THREE.Mesh(
    new THREE.SphereGeometry(0.075, 18, 12),
    new THREE.MeshStandardMaterial({
      color: 0x274e5a, metalness: 0.5, roughness: 0.32,
      emissive: 0x0f2a30, emissiveIntensity: 0.6,
    }),
  );
  globe.position.y = centerY;
  group.add(globe);

  // Polar axis, tilted like the real thing.
  const axis = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.02, 6), brass);
  axis.position.y = centerY;
  axis.rotation.z = 0.41;
  group.add(axis);

  // Four little feet and a halo of tick marks around the foot.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const toe = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), M.gold);
    toe.position.set(Math.cos(a) * 0.3, 0.018, Math.sin(a) * 0.3);
    group.add(toe);
  }

  group.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
  });

  return { group, centerY: centerY + 0.46 };
}

/* ------------------------------------------------------------------ */
/*  seasonal star wheel                                               */
/* ------------------------------------------------------------------ */

const DIPPER = {
  stars: [[0.16, 0.38], [0.28, 0.44], [0.42, 0.46], [0.55, 0.53], [0.62, 0.68], [0.77, 0.71], [0.86, 0.58]],
  lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6]],
};

function drawSeasonWheel(canvas, season) {
  const meta = SEASON_META[season] || SEASON_META.spring;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h * 0.49;
  const R = Math.min(w, h) * 0.36;

  ctx.clearRect(0, 0, w, h);
  const bg = ctx.createRadialGradient(cx, cy, 8, cx, cy, R * 1.35);
  bg.addColorStop(0, "rgba(30,45,42,.96)");
  bg.addColorStop(1, "rgba(6,12,11,.98)");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Compass rings.
  ctx.strokeStyle = "rgba(223,190,140,.16)";
  ctx.lineWidth = 1;
  for (const r of [R, R * 0.66, R * 0.33]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const inner = i % 6 === 0 ? R - 10 : R - 5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
    ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
    ctx.stroke();
  }

  // Cardinal directions, drawn in both scripts.
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const [dx, dy, zh, en] of [[1, 0, "东", "E"], [0, 1, "南", "S"], [-1, 0, "西", "W"], [0, -1, "北", "N"]]) {
    const x = cx + dx * (R + 22);
    const y = cy + dy * (R + 22);
    ctx.fillStyle = "rgba(255,226,170,.65)";
    ctx.font = "500 12px 'Songti SC', 'STSong', serif";
    ctx.fillText(zh, x, y - 5);
    ctx.fillStyle = "rgba(205,216,226,.3)";
    ctx.font = "500 9px 'Segoe UI', sans-serif";
    ctx.fillText(en, x, y + 6);
  }

  // Summer gets the Milky Way running between Vega and Altair.
  if (season === "summer") {
    ctx.save();
    ctx.strokeStyle = "rgba(180,202,240,.13)";
    ctx.lineWidth = 38;
    ctx.beginPath();
    ctx.moveTo(cx - R * 0.9, cy + R * 0.5);
    ctx.lineTo(cx + R * 0.9, cy - R * 0.55);
    ctx.stroke();
    ctx.strokeStyle = "rgba(238,245,255,.22)";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = "rgba(235,242,255,.55)";
    for (let i = 0; i < 24; i++) {
      const k = i / 24;
      ctx.beginPath();
      ctx.arc(cx - R * 0.9 + 1.8 * R * k + Math.sin(i * 2.4) * 10, cy + R * 0.5 - 1.05 * R * k + Math.cos(i * 1.7) * 8, i % 4 ? 0.7 : 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = "rgba(255,232,188,.6)";
    ctx.font = "11px 'Songti SC', serif";
    ctx.fillText("织女", cx + R * 0.56, cy - R * 0.48);
    ctx.fillText("牵牛", cx - R * 0.5, cy + R * 0.44);
  }

  // The Dipper, rotated so its handle points to the season.
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(meta.angle);
  const scale = R * 1.18;
  const pts = DIPPER.stars.map(([x, y]) => [(x - 0.5) * scale, (y - 0.5) * scale]);
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(232,203,146,.66)";
  ctx.lineWidth = 1.5;
  for (const [a, b] of DIPPER.lines) {
    ctx.beginPath();
    ctx.moveTo(pts[a][0], pts[a][1]);
    ctx.lineTo(pts[b][0], pts[b][1]);
    ctx.stroke();
  }
  for (const [x, y] of pts) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, 13);
    g.addColorStop(0, "rgba(255,255,245,1)");
    g.addColorStop(0.24, "rgba(229,243,255,.9)");
    g.addColorStop(0.66, "rgba(170,202,255,.18)");
    g.addColorStop(1, "rgba(160,190,240,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fffbe8";
    ctx.beginPath();
    ctx.arc(x, y, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.fillStyle = "rgba(255,232,188,.58)";
  ctx.font = "500 12px 'Songti SC', 'STSong', serif";
  ctx.fillText("北斗", cx, cy + 3);

  // A red seal in the corner with the season character.
  ctx.fillStyle = "rgba(137,42,31,.82)";
  ctx.fillRect(22, 20, 27, 27);
  ctx.strokeStyle = "rgba(238,194,150,.72)";
  ctx.lineWidth = 1;
  ctx.strokeRect(25, 23, 21, 21);
  ctx.fillStyle = "rgba(255,224,184,.92)";
  ctx.font = "18px 'Songti SC', 'STSong', serif";
  ctx.fillText(meta.zh, 35.5, 35);

  ctx.fillStyle = "rgba(247,240,223,.42)";
  ctx.font = "11px 'Segoe UI', sans-serif";
  ctx.fillText(`${meta.en} · handle ${meta.dirEn}`, cx, h - 10);
}

/* ------------------------------------------------------------------ */
/*  moon phase wheel                                                  */
/* ------------------------------------------------------------------ */

const MOON_KEYS = [
  "new", "waxingCrescent", "firstQuarter", "waxingGibbous",
  "full", "waningGibbous", "lastQuarter", "waningCrescent",
];

function smoothstep(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function drawMoonWheel(canvas, phase) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const r = Math.min(w, h) * 0.4;
  ctx.clearRect(0, 0, w, h);

  // Soft reflected halo around the disc.
  const halo = ctx.createRadialGradient(cx, cy, r * 0.7, cx, cy, r * 1.5);
  halo.addColorStop(0, "rgba(255,224,160,.10)");
  halo.addColorStop(0.55, "rgba(255,210,140,.035)");
  halo.addColorStop(1, "rgba(255,200,120,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, w, h);

  const img = ctx.createImageData(w, h);
  const data = img.data;
  const lx = Math.sin((phase - 0.5) * Math.PI * 2);
  const lz = Math.cos((phase - 0.5) * Math.PI * 2);
  const litCol = [242, 229, 196];
  const darkCol = [9, 18, 22];
  const earthshine = 0.055;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (x + 0.5 - cx) / r;
      const dy = (y + 0.5 - cy) / r;
      const d2 = dx * dx + dy * dy;
      if (d2 > 1) continue;
      const nz = Math.sqrt(1 - d2);
      const lit = dx * lx + nz * lz;
      const shade = smoothstep(-0.06, 0.1, lit);
      const light = earthshine + shade * (1 - earthshine);
      // A little mottling keeps the disc from reading as a flat coin.
      const mottle = 0.92 + 0.08 * Math.sin(dx * 19 + dy * 13) * Math.sin(dy * 17 - dx * 7);
      const k = light * mottle;
      const i = (y * w + x) * 4;
      data[i] = Math.round(darkCol[0] + (litCol[0] - darkCol[0]) * k);
      data[i + 1] = Math.round(darkCol[1] + (litCol[1] - darkCol[1]) * k);
      data[i + 2] = Math.round(darkCol[2] + (litCol[2] - darkCol[2]) * k);
      data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  ctx.strokeStyle = "rgba(223,174,94,.26)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 0.5, 0, Math.PI * 2);
  ctx.stroke();
}

/* ------------------------------------------------------------------ */
/*  panel                                                             */
/* ------------------------------------------------------------------ */

export class SkyObservatory {
  constructor({ ui, quest, audio, onSeason, getSeason, onMoonPhase, getMoonPhase, onMeteorShower }) {
    this.ui = ui;
    this.quest = quest;
    this.audio = audio;
    this.onSeason = onSeason;
    this.getSeason = getSeason;
    this.onMoonPhase = onMoonPhase;
    this.getMoonPhase = getMoonPhase;
    this.onMeteorShower = onMeteorShower;
    this.visited = new Set(quest?.entries?.has("seasons") ? SEASONS : []);
    this.moonVisited = new Set(
      quest?.entries?.has("moon") ? MOON_KEYS.map((_, index) => index) : [],
    );
    this.current = "spring";
    this.moonPhase = 0.5;
    this.panel = document.getElementById("skyPanel");
    this.canvas = document.getElementById("skyWheel");
    this.moonCanvas = document.getElementById("moonWheel");
    this.el = {
      tabs: [...this.panel.querySelectorAll("[data-season]")],
      name: document.getElementById("skySeasonName"),
      text: document.getElementById("skySeasonText"),
      look: document.getElementById("skySeasonLook"),
      note: document.getElementById("skyNote"),
      moonName: document.getElementById("moonPhaseName"),
      moonPct: document.getElementById("moonPhasePct"),
      moonText: document.getElementById("moonPhaseText"),
      moonNote: document.getElementById("moonNote"),
    };
    for (const tab of this.el.tabs) {
      tab.addEventListener("click", () => this.select(tab.getAttribute("data-season"), true));
    }
    document.getElementById("moonTurnBtn").addEventListener("click", () => this.turnMoon());
  }

  setTabLabels() {
    for (const tab of this.el.tabs) {
      tab.textContent = t(`sky.tab.${tab.getAttribute("data-season")}`);
    }
  }

  open() {
    this.audio?.click?.();
    this.ui.openPanel(this.panel);
    document.exitPointerLock?.();
    this.select(this.getSeason?.() || "spring");
    this.syncMoon(true);
  }

  refresh() {
    this.setTabLabels();
    if (!this.panel.hidden) {
      this.select(this.current);
      this.syncMoon(false);
    }
  }

  turnMoon() {
    // Advance to the next eighth of the cycle, starting from the nearest one.
    const next = (Math.round(this.moonPhase * 8) / 8 + 0.125) % 1;
    this.onMoonPhase?.(next);
    this.audio?.click?.();
    this.syncMoon(true);
  }

  syncMoon(addVisited = false) {
    const data = this.getMoonPhase?.() || { phase: this.moonPhase, illumination: (1 - Math.cos(this.moonPhase * Math.PI * 2)) / 2 };
    this.moonPhase = data.phase;
    const illumination = data.illumination;
    const index = Math.round(data.phase * 8) % 8;
    if (addVisited) this.moonVisited.add(index);
    drawMoonWheel(this.moonCanvas, data.phase);
    const key = MOON_KEYS[index];
    this.el.moonName.textContent = t(`moon.phase.${key}.name`);
    this.el.moonText.textContent = t(`moon.phase.${key}.text`);
    this.el.moonPct.textContent = t("moon.illum", { n: Math.round(illumination * 100) });

    if (this.moonVisited.size === 8) {
      const isNew = this.quest?.addEntry("moon");
      if (isNew) {
        this.audio?.chime?.();
        this.ui.toast(t("moon.toast"), 4.2);
      }
      this.el.moonNote.textContent = t("moon.unlocked");
    } else {
      this.el.moonNote.textContent = t("moon.progress", { n: this.moonVisited.size });
    }
  }

  select(season, interactive = false) {
    if (!SEASONS.includes(season)) return;
    this.current = season;
    this.visited.add(season);
    this.onSeason?.(season);
    if (interactive && season === "summer") this.onMeteorShower?.();
    this.setTabLabels();
    for (const tab of this.el.tabs) {
      tab.classList.toggle("on", tab.getAttribute("data-season") === season);
    }
    drawSeasonWheel(this.canvas, season);
    this.el.name.textContent = t(`sky.season.${season}.name`);
    this.el.text.textContent = t(`sky.season.${season}.text`);
    this.el.look.textContent = t(`sky.season.${season}.look`);

    if (this.visited.size === 4) {
      const isNew = this.quest?.addEntry("seasons");
      if (isNew) {
        this.audio?.chime?.();
        this.ui.toast(t("sky.toast"), 4.2);
      }
      this.el.note.textContent = t("sky.unlocked");
    } else {
      this.el.note.textContent = t("sky.progress", { n: this.visited.size });
    }
  }

  close() {
    this.ui.closePanels();
  }
}
