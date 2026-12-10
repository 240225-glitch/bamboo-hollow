import { getLang } from "./i18n.js?v=20261210-skytea7";

function hash(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export class MapView {
  constructor({ mini, big, getData }) {
    this.mini = mini;
    this.big = big;
    this.getData = getData;
    this.acc = 1;
    this.range = 48;

    this.bamboo = [];
    for (let i = 0; i < 520; i++) {
      const a = hash(i) * Math.PI * 2;
      const t = hash(i + 0.37);
      const r = 20 + Math.pow(t, 0.75) * 26;
      this.bamboo.push([Math.cos(a) * r, Math.sin(a) * r, 0.55 + hash(i + 2) * 0.45]);
    }
    this.outer = [];
    for (let i = 0; i < 260; i++) {
      const a = hash(i + 50) * Math.PI * 2;
      const r = 48 + hash(i + 70) * 32;
      this.outer.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
  }

  project(x, z, size) {
    const s = size / (this.range * 2);
    return [size / 2 + x * s, size / 2 + z * s];
  }

  drawTo(canvas, size, big) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== size * dpr) {
      canvas.width = size * dpr;
      canvas.height = size * dpr;
    }
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    const data = this.getData();
    const lang = getLang();

    // paper background
    const bg = ctx.createRadialGradient(size * 0.5, size * 0.45, 8, size * 0.5, size * 0.5, size * 0.75);
    bg.addColorStop(0, "rgba(28,42,30,.92)");
    bg.addColorStop(1, "rgba(10,17,12,.96)");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    // grove dots
    const bambooPoints = data.bamboo && data.bamboo.length ? data.bamboo : this.bamboo;
    for (const [x, z, a] of bambooPoints) {
      const [px, py] = this.project(x, z, size);
      ctx.fillStyle = `rgba(120,158,82,${0.1 + (a ?? 0.7) * 0.18})`;
      ctx.beginPath();
      ctx.arc(px, py, big ? 1.4 : 1.0, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const [x, z] of this.outer) {
      const [px, py] = this.project(x, z, size);
      ctx.fillStyle = "rgba(90,120,62,.10)";
      ctx.beginPath();
      ctx.arc(px, py, 1, 0, Math.PI * 2);
      ctx.fill();
    }

    // path
    ctx.strokeStyle = "rgba(196,182,140,.55)";
    ctx.lineWidth = big ? 4 : 2.5;
    ctx.lineCap = "round";
    for (const line of data.path || []) {
      ctx.beginPath();
      line.forEach(([x, z], i) => {
        const [px, py] = this.project(x, z, size);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // pond: follow the irregular shoreline when the world provides it
    if (data.pond) {
      const [px, py] = this.project(data.pond.x, data.pond.z, size);
      const pr = data.pond.r * size / (this.range * 2);
      ctx.fillStyle = "rgba(70,112,120,.55)";
      ctx.strokeStyle = "rgba(160,210,205,.55)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (data.pond.outline?.length) {
        data.pond.outline.forEach(([x, z], i) => {
          const [ox, oy] = this.project(x, z, size);
          if (i === 0) ctx.moveTo(ox, oy);
          else ctx.lineTo(ox, oy);
        });
        ctx.closePath();
      } else {
        ctx.arc(px, py, pr, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.stroke();
    }

    const placedLabels = [];
    const placeLabel = (text, x, y, color, font = "11px 'Segoe UI', 'Microsoft YaHei', sans-serif", align = "left", force = false) => {
      ctx.font = font;
      ctx.textAlign = "left";
      ctx.fillStyle = color;
      const w = ctx.measureText(text).width;
      const h = 13;
      const candidates = align === "center"
        ? [[x - w / 2, y], [x - w / 2, y - 15], [x - w / 2, y + 15], [x + 8, y - 5], [x - w - 8, y - 5]]
        : [[x, y], [x, y - 15], [x, y + 15], [x - w, y], [x - w, y - 15], [x - w, y + 15], [x - w / 2, y - 16], [x - w / 2, y + 16]];
      for (const [lx, ly] of candidates) {
        const r = { l: lx - 2, t: ly - h, r: lx + w + 2, b: ly + 3 };
        if (!placedLabels.some((p) => !(r.r < p.l || r.l > p.r || r.b < p.t || r.t > p.b))) {
          placedLabels.push(r);
          ctx.fillText(text, lx, ly);
          return true;
        }
      }
      if (force) ctx.fillText(text, candidates[0][0], candidates[0][1]);
      return false;
    };

    // houses
    for (const h of data.houses || []) {
      const [px, py] = this.project(h.x, h.z, size);
      const s = size / (this.range * 2);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(-h.ry);
      ctx.fillStyle = "rgba(126,95,60,.85)";
      ctx.strokeStyle = "rgba(232,204,152,.85)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.rect(-h.w * s / 2, -h.d * s / 2, h.w * s, h.d * s);
      ctx.fill();
      ctx.stroke();
      // roof ridge
      ctx.strokeStyle = "rgba(40,30,20,.8)";
      ctx.beginPath();
      ctx.moveTo(-h.w * s / 2, 0);
      ctx.lineTo(h.w * s / 2, 0);
      ctx.stroke();
      ctx.restore();

      if (big && h.name) {
        const full = h.name[lang] || h.name.zh;
        placeLabel(full, px, py - h.d * s / 2 - 8, "rgba(255,240,210,.92)", "10px 'Segoe UI', 'Microsoft YaHei', sans-serif", "center");
      }
    }

    // landmarks
    for (const l of data.landmarks || []) {
      const [px, py] = this.project(l.x, l.z, size);
      const color = l.type === "lantern" ? "#ffd27a"
        : l.type === "firecracker" || l.type === "nian" ? "#ff6b52"
          : l.type === "well" ? "#7fb0c0"
            : l.type === "sign" ? "#d9c9a0"
              : l.type === "cellar" ? "#9fc4b0"
                : l.type === "observatory" ? "#9fd6df"
                  : l.type === "wish" ? "#e7c8ff"
                    : l.type === "lift" ? "#ffd27a"
                    : l.type === "npc" ? "#e0a96d" : "#c9b279";
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(px, py, big ? 4 : 2.6, 0, Math.PI * 2);
      ctx.fill();
      if (big && l.label && l.type !== "sign" && l.type !== "firecracker") {
        placeLabel(l.label[lang] || l.label.zh, px + 7, py + 3, "rgba(247,240,223,.8)");
      }
    }

    // bamboo slips
    for (const s of data.slips || []) {
      if (!s.active) continue;
      const [px, py] = this.project(s.x, s.z, size);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = "#7fd7c4";
      ctx.shadowColor = "rgba(110,240,210,.9)";
      ctx.shadowBlur = 8;
      ctx.fillRect(-3, -3, 6, 6);
      ctx.restore();
    }

    // animals
    for (const a of data.animals || []) {
      const [px, py] = this.project(a.x, a.z, size);
      ctx.beginPath();
      ctx.arc(px, py, big ? 4 : 2.6, 0, Math.PI * 2);
      ctx.fillStyle = a.type === "panda" ? "#f4f1e8" : "#a9764e";
      ctx.fill();
      ctx.strokeStyle = "rgba(20,26,18,.8)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // player
    if (data.player) {
      const [px, py] = this.project(data.player.x, data.player.z, size);
      const yaw = data.player.yaw;
      const r = big ? 9 : 6;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(-yaw);
      // view cone
      const cone = ctx.createLinearGradient(0, 0, 0, -r * 5);
      cone.addColorStop(0, "rgba(255,220,150,.35)");
      cone.addColorStop(1, "rgba(255,220,150,0)");
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r * 5, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
      ctx.closePath();
      ctx.fill();
      // arrow
      ctx.fillStyle = "#ffd88d";
      ctx.strokeStyle = "rgba(40,30,15,.9)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.lineTo(r * 0.7, r * 0.8);
      ctx.lineTo(0, r * 0.35);
      ctx.lineTo(-r * 0.7, r * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      // The gold arrow is self-explanatory; the label would collide with the
      // clustered Nian drum / path markers at this map size.
    }

    // compass
    ctx.fillStyle = "rgba(247,240,223,.65)";
    ctx.font = `600 ${big ? 13 : 10}px 'Segoe UI', sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("N", size - (big ? 22 : 14), big ? 26 : 18);
    ctx.strokeStyle = "rgba(247,240,223,.35)";
    ctx.beginPath();
    ctx.moveTo(size - (big ? 22 : 14), big ? 30 : 22);
    ctx.lineTo(size - (big ? 22 : 14), big ? 44 : 32);
    ctx.stroke();

    // frame
    ctx.strokeStyle = "rgba(223,174,94,.5)";
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, size - 1, size - 1);

    if (big) {
      // scale bar 10m
      const s10 = 10 * size / (this.range * 2);
      ctx.strokeStyle = "rgba(247,240,223,.6)";
      ctx.lineWidth = 2;
      const bx = 24;
      const by = size - 24;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + s10, by);
      ctx.stroke();
      ctx.fillStyle = "rgba(247,240,223,.7)";
      ctx.font = "11px 'Segoe UI', sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("10 m", bx, by - 6);
    }
  }

  update(dt) {
    this.acc += dt;
    if (this.acc < 0.1) return;
    this.acc = 0;
    this.drawTo(this.mini, this.mini.clientWidth || 210, false);
    if (this.big && this.big.offsetParent) {
      this.drawTo(this.big, this.big.clientWidth || 720, true);
    }
  }
}
