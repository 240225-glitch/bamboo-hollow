import * as THREE from "three";
import { t } from "./i18n.js";

function makeMarkerTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  g.addColorStop(0, "rgba(255,236,180,1)");
  g.addColorStop(0.25, "rgba(223,174,94,.95)");
  g.addColorStop(0.62, "rgba(223,174,94,.25)");
  g.addColorStop(1, "rgba(223,174,94,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = "rgba(255,246,220,.95)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(64, 64, 30, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#fff6dc";
  ctx.beginPath();
  ctx.arc(64, 64, 7, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Interactions {
  constructor(scene, camera, player, ui) {
    this.scene = scene;
    this.camera = camera;
    this.player = player;
    this.ui = ui;
    this.items = [];
    this.current = null;
    this.lastPrompt = "";

    const mat = new THREE.SpriteMaterial({
      map: makeMarkerTexture(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      opacity: 0,
    });
    this.marker = new THREE.Sprite(mat);
    this.marker.scale.setScalar(0.28);
    this.marker.visible = false;
    scene.add(this.marker);
  }

  add(item) {
    item.enabled = item.enabled || (() => true);
    this.items.push(item);
    return item;
  }

  remove(item) {
    const i = this.items.indexOf(item);
    if (i >= 0) this.items.splice(i, 1);
    if (this.current === item) this.current = null;
  }

  findTarget() {
    const px = this.player.position.x;
    const pz = this.player.position.z;
    const py = this.player.position.y;
    const fwd = this.player.flatForward;
    let best = null;
    let bestScore = -Infinity;
    for (const it of this.items) {
      if (!it.enabled()) continue;
      const dx = it.position.x - px;
      const dz = it.position.z - pz;
      const d = Math.hypot(dx, dz);
      if (d > (it.radius || 2.2)) continue;
      // Asymmetric height band: tall hanging items above the player are fine
      // (scrolls, lanterns, the 2F door), but items below the current floor
      // must not leak through it. This also keeps the 2F balcony from selecting
      // the ground-floor door with the same x/z anchor.
      const dyItem = it.position.y - py;
      if (dyItem > 2.2 || dyItem < -0.6) continue;
      const dot = d > 0.001 ? (dx / d) * fwd.x + (dz / d) * fwd.z : 1;
      if (dot < 0.25 && d > 0.9) continue;
      const score = dot * 2 - d * 0.06;
      if (score > bestScore) { bestScore = score; best = it; }
    }
    return best;
  }

  update(dt, time) {
    if (this.player.seated) {
      if (this.current) { this.current = null; this.lastPrompt = ""; this.ui.setPrompt(null); }
      this.marker.visible = false;
      return;
    }

    const target = this.findTarget();
    this.current = target;

    if (target) {
      const label = target.label();
      if (label !== this.lastPrompt) {
        this.lastPrompt = label;
        this.ui.setPrompt(label);
      }
      const a = typeof target.anchor === "function" ? target.anchor() : (target.anchor || target.position);
      this.marker.position.set(a.x, a.y + 0.45 + Math.sin(time * 2.2) * 0.06, a.z);
      this.marker.visible = true;
      const m = this.marker.material;
      m.opacity += (0.58 - m.opacity) * Math.min(1, dt * 10);
      this.marker.scale.setScalar(0.26 + Math.sin(time * 2.4) * 0.012);
    } else {
      if (this.lastPrompt) { this.lastPrompt = ""; this.ui.setPrompt(null); }
      const m = this.marker.material;
      m.opacity += (0 - m.opacity) * Math.min(1, dt * 10);
      this.marker.visible = m.opacity > 0.02;
    }
  }

  trigger() {
    const it = this.current;
    if (!it) return false;
    const key = it.action();
    if (key) {
      const anchor = typeof it.anchor === "function" ? it.anchor() : (it.anchor || it.position);
      this.ui.sayAt(anchor, it.whoKey ? t(it.whoKey) : "", t(key));
    }
    // labels may have changed (open -> close)
    if (this.current === it) {
      this.lastPrompt = it.label();
      this.ui.setPrompt(this.lastPrompt);
    }
    return true;
  }
}
