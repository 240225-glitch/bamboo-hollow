import { t } from "./i18n.js?v=20261210-skytea7";

/*
 * 星图 / Star Atlas.
 *
 * A small reading table for the three constellation groups that are actually
 * drawn in the night sky. Opening a group shows its pattern on a dark chart
 * and a real-world note; reading all three unlocks the star-atlas codex note.
 */

const PATTERNS = {
  dipper: {
    stars: [[0.16, 0.38], [0.28, 0.44], [0.42, 0.46], [0.55, 0.53], [0.62, 0.68], [0.77, 0.71], [0.86, 0.58]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6]],
  },
  orion: {
    stars: [[0.32, 0.76], [0.67, 0.79], [0.43, 0.52], [0.51, 0.49], [0.59, 0.46], [0.35, 0.22], [0.68, 0.19]],
    lines: [[0, 2], [2, 3], [3, 4], [4, 1], [0, 5], [1, 6]],
  },
  heart: {
    stars: [[0.23, 0.70], [0.37, 0.58], [0.50, 0.45], [0.62, 0.28], [0.76, 0.20], [0.84, 0.31]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]],
  },
  qixi: {
    stars: [
      [0.24, 0.30], [0.34, 0.20], [0.44, 0.28], [0.38, 0.42],
      [0.62, 0.64], [0.70, 0.55], [0.80, 0.60], [0.76, 0.72], [0.86, 0.76],
    ],
    lines: [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 8], [8, 4]],
    band: true,
    labels: [{ x: 0.28, y: 0.48, zh: "织女", en: "Vega" }, { x: 0.76, y: 0.82, zh: "牵牛", en: "Altair" }],
  },
};

function drawPattern(canvas, pattern) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const bg = ctx.createRadialGradient(w * 0.5, h * 0.52, 8, w * 0.5, h * 0.52, w * 0.58);
  bg.addColorStop(0, "rgba(33,48,43,.92)");
  bg.addColorStop(1, "rgba(7,13,12,.96)");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // A faint celestial grid.
  ctx.strokeStyle = "rgba(223,190,140,.08)";
  ctx.lineWidth = 1;
  for (let i = 1; i < 5; i++) {
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, (i / 5) * w * 0.42, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(w / 2, 12);
  ctx.lineTo(w / 2, h - 12);
  ctx.moveTo(12, h / 2);
  ctx.lineTo(w - 12, h / 2);
  ctx.stroke();

  // The summer Milky Way runs between Vega and Altair.
  if (pattern.band) {
    ctx.save();
    ctx.strokeStyle = "rgba(176,198,236,.14)";
    ctx.lineWidth = 54;
    ctx.beginPath();
    ctx.moveTo(36, h - 34);
    ctx.lineTo(w - 34, 34);
    ctx.stroke();
    ctx.strokeStyle = "rgba(232,240,255,.18)";
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.fillStyle = "rgba(232,240,255,.42)";
    for (let i = 0; i < 34; i++) {
      const t = i / 34;
      const x = 36 + (w - 70) * t + Math.sin(i * 2.7) * 22;
      const y = h - 34 - (h - 68) * t + Math.cos(i * 1.9) * 18;
      ctx.beginPath();
      ctx.arc(x, y, i % 5 === 0 ? 1.4 : 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  const points = pattern.stars.map(([x, y]) => [20 + x * (w - 40), 20 + y * (h - 40)]);
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(232, 203, 146, .62)";
  ctx.lineWidth = 1.8;
  for (const [a, b] of pattern.lines) {
    ctx.beginPath();
    ctx.moveTo(points[a][0], points[a][1]);
    ctx.lineTo(points[b][0], points[b][1]);
    ctx.stroke();
  }

  for (const [x, y] of points) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, 15);
    g.addColorStop(0, "rgba(255,255,242,1)");
    g.addColorStop(0.2, "rgba(225,239,255,.9)");
    g.addColorStop(0.65, "rgba(170,202,255,.2)");
    g.addColorStop(1, "rgba(150,180,240,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fffbe8";
    ctx.beginPath();
    ctx.arc(x, y, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const label of pattern.labels || []) {
    const x = 20 + label.x * (w - 40);
    const y = 20 + label.y * (h - 40);
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(255,232,188,.8)";
    ctx.font = "500 12px 'Songti SC', 'STSong', serif";
    ctx.fillText(label.zh, x, y);
    ctx.fillStyle = "rgba(210,225,242,.46)";
    ctx.font = "500 8px 'Segoe UI', sans-serif";
    ctx.fillText(label.en, x, y + 11);
  }
}

export class StarAtlas {
  constructor({ ui, quest, audio }) {
    this.ui = ui;
    this.quest = quest;
    this.audio = audio;
    this.visited = new Set();
    if (quest?.entries?.has("constellations")) this.visited.add("dipper").add("orion").add("heart");
    if (quest?.entries?.has("qixi")) this.visited.add("qixi");
    this.current = "dipper";
    this.panel = document.getElementById("starPanel");
    this.canvas = document.getElementById("starCanvas");
    this.el = {
      tabs: [...this.panel.querySelectorAll("[data-star]")],
      name: document.getElementById("starName"),
      text: document.getElementById("starText"),
      look: document.getElementById("starLook"),
      note: document.getElementById("starNote"),
    };
    for (const tab of this.el.tabs) {
      tab.addEventListener("click", () => this.select(tab.getAttribute("data-star")));
    }
  }

  open() {
    this.audio?.click?.();
    this.ui.openPanel(this.panel);
    document.exitPointerLock?.();
    this.select(this.current);
  }

  setTabLabels() {
    for (const tab of this.el.tabs) {
      tab.textContent = t(`star.${tab.getAttribute("data-star")}.tab`);
    }
  }

  refresh() {
    this.setTabLabels();
    if (!this.panel.hidden) this.select(this.current);
  }

  select(id) {
    if (!PATTERNS[id]) return;
    this.current = id;
    this.visited.add(id);
    this.setTabLabels();
    for (const tab of this.el.tabs) {
      tab.classList.toggle("on", tab.getAttribute("data-star") === id);
    }
    drawPattern(this.canvas, PATTERNS[id]);
    this.el.name.textContent = t(`star.${id}.name`);
    this.el.text.textContent = t(`star.${id}.text`);
    this.el.look.textContent = t(`star.${id}.look`);

    const coreDone = ["dipper", "orion", "heart"].every((key) => this.visited.has(key));
    if (coreDone) {
      const isNew = this.quest?.addEntry("constellations");
      if (isNew) {
        this.audio?.chime?.();
        this.ui.toast(t("star.toast"), 4.2);
      }
    }
    if (id === "qixi") {
      const isNew = this.quest?.addEntry("qixi");
      if (isNew) {
        this.audio?.chime?.();
        this.ui.toast(t("star.qixi.toast"), 4.2);
      }
    }
    if (this.visited.size >= 4) this.el.note.textContent = t("star.unlocked");
    else if (coreDone) this.el.note.textContent = t("star.noteQixi");
    else if (id === "qixi") this.el.note.textContent = t("star.noteQixiFirst");
    else this.el.note.textContent = t("star.note");
  }

  close() {
    this.ui.closePanels();
  }
}
