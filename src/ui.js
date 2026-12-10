import { t, getLang, setLang as setI18nLang, detectLang } from "./i18n.js?v=20261210-skytea9";

const $ = (sel) => document.querySelector(sel);

export class UI {
  constructor(callbacks = {}) {
    this.cb = callbacks;
    this.lang = setI18nLang(detectLang());
    this.bubbles = [];
    this.toastTimer = 0;
    this.panel = null;

    this.el = {
      hud: $("#hud"),
      start: $("#start"),
      startBtn: $("#startBtn"),
      pause: $("#pause"),
      resumeBtn: $("#resumeBtn"),
      prompt: $("#prompt"),
      promptText: $("#promptText"),
      bubbleLayer: $("#bubbles"),
      toast: $("#toast"),
      stats: $("#stats"),
      statFps: $("#statFps"),
      statTri: $("#statTri"),
      statCalls: $("#statCalls"),
      statMem: $("#statMem"),
      crosshair: $("#crosshair"),
      langLabel: $("#langLabel"),
      qualityLabel: $("#qualityLabel"),
      helpPanel: $("#helpPanel"),
      importPanel: $("#importPanel"),
      loading: $("#loading"),
      loadingText: $("#loadingText"),
      dropMask: $("#dropMask"),
      fileInput: $("#fileInput"),
      inventory: $("#inventory"),
      invCount: $("#invCount"),
      timeLabel: $("#timeLabel"),
      timeIcon: $("#timeIcon"),
      bossBar: $("#bossBar"),
      bossState: $("#bossState"),
      bossFill: $("#bossFill"),
      fightHearts: $("#fightHearts"),
      touchInteract: $("#touchInteract"),
      photoBar: $("#photoBar"),
      photoBtn: $("#photoBtn"),
      weatherLabel: $("#weatherLabel"),
      weatherIcon: $("#weatherIcon"),
    };
    this.weatherName = "clear";

    this.bind();
    this.refreshLang();
  }

  bind() {
    const { el } = this;

    el.startBtn.addEventListener("click", () => this.cb.onStart?.());
    el.resumeBtn.addEventListener("click", () => this.cb.onResume?.());

    $("#langBtn").addEventListener("click", () => {
      this.lang = setI18nLang(this.lang === "zh" ? "en" : "zh");
      this.refreshLang();
      this.setWeatherLabel(this.weatherName);
    this.cb.onLangChange?.(this.lang);
    });

    $("#qualityBtn").addEventListener("click", () => {
      const next = this.cb.onCycleQuality?.();
      if (next) this.setQualityLabel(next);
    });

    $("#timeBtn").addEventListener("click", () => this.cb.onCycleTime?.());
    $("#weatherBtn").addEventListener("click", () => this.cb.onCycleWeather?.());
    $("#photoBtn").addEventListener("click", () => this.cb.onTogglePhoto?.());
    $("#photoShoot").addEventListener("click", () => this.cb.onShootPhoto?.());
    $("#photoExit").addEventListener("click", () => this.cb.onTogglePhoto?.(false));

    $("#statsBtn").addEventListener("click", () => {
      const on = el.stats.hidden;
      el.stats.hidden = !on;
      this.cb.onStatsToggle?.(on);
    });

    $("#importBtn").addEventListener("click", () => this.openPanel(el.importPanel));
    $("#helpBtn").addEventListener("click", () => this.openPanel(el.helpPanel));

    document.querySelectorAll("[data-close]").forEach((btn) => {
      btn.addEventListener("click", () => this.closePanels());
    });

    el.importPanel.querySelectorAll("[data-pick]").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.pickSlot = btn.getAttribute("data-pick");
        el.fileInput.value = "";
        el.fileInput.click();
      });
    });

    el.fileInput.addEventListener("change", () => {
      const file = el.fileInput.files?.[0];
      if (file) this.cb.onFile?.(this.pickSlot || "panda", file);
      el.fileInput.value = "";
    });

    el.importPanel.querySelectorAll("[data-clear]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const slot = btn.getAttribute("data-clear");
        this.cb.onClear?.(slot);
      });
    });

    // drag & drop
    let dragDepth = 0;
    window.addEventListener("dragenter", (e) => {
      if (!e.dataTransfer?.types?.includes("Files")) return;
      e.preventDefault();
      dragDepth++;
      el.dropMask.classList.add("show");
    });
    window.addEventListener("dragover", (e) => {
      if (!e.dataTransfer?.types?.includes("Files")) return;
      e.preventDefault();
    });
    window.addEventListener("dragleave", (e) => {
      e.preventDefault();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) el.dropMask.classList.remove("show");
    });
    window.addEventListener("drop", (e) => {
      e.preventDefault();
      dragDepth = 0;
      el.dropMask.classList.remove("show");
      const files = Array.from(e.dataTransfer?.files || []);
      if (files.length) this.cb.onDrop?.(files);
    });

    window.addEventListener("keydown", (e) => {
      if (e.code === "Escape") {
        this.closePanels();
      }
    });
  }

  refreshLang() {
    this.el.langLabel.textContent = this.lang === "zh" ? "中文" : "EN";
    if (this.qualityName) this.setQualityLabel(this.qualityName);
    if (this.timeName) this.setTimeLabel(this.timeName, this.timeIconValue);
    this.setWeatherLabel(this.weatherName);
  }

  setWeatherLabel(name) {
    this.weatherName = name === "rain" ? "rain" : "clear";
    const rain = this.weatherName === "rain";
    if (this.el.weatherIcon) this.el.weatherIcon.textContent = rain ? "☂" : "☀";
    if (this.el.weatherLabel) this.el.weatherLabel.textContent = t(rain ? "ui.weatherRain" : "ui.weatherClear");
  }

  start() {
    this.el.start.classList.add("gone");
    this.el.hud.classList.remove("hidden-by-start");
  }

  pause(show) {
    this.el.pause.hidden = !show;
  }

  setPrompt(text) {
    if (!text) {
      this.el.prompt.hidden = true;
      this.el.crosshair.classList.remove("near");
      return;
    }
    this.el.prompt.hidden = false;
    this.el.promptText.textContent = text;
    this.el.crosshair.classList.add("near");
  }

  setQualityLabel(name) {
    this.qualityName = name;
    const cap = name[0].toUpperCase() + name.slice(1);
    this.el.qualityLabel.textContent = t(`ui.quality${cap}`);
  }

  setTimeLabel(name, icon) {
    const cap = name[0].toUpperCase() + name.slice(1);
    this.timeName = name;
    if (icon) this.timeIconValue = icon;
    if (this.el.timeLabel) this.el.timeLabel.textContent = t(`ui.time${cap}`);
    if (this.el.timeIcon && this.timeIconValue) this.el.timeIcon.textContent = this.timeIconValue;
  }

  setPhoto(on) {
    document.body.classList.toggle("photo-mode", on);
    if (this.el.photoBar) this.el.photoBar.hidden = !on;
    this.el.photoBtn?.classList.toggle("on", on);
  }

  /* ---------- nian fight ---------- */
  showNian(show) {
    document.body.classList.toggle("nian-fight", show);
    if (this.el.bossBar) this.el.bossBar.hidden = !show;
    this.el.crosshair?.classList.toggle("fight", show);
    if (this.el.touchInteract) this.el.touchInteract.textContent = show ? t("nian.fire") : t("ui.interactShort");
    if (!show) this.el.fightHearts.textContent = "";
  }

  setBossHp(ratio, state) {
    const r = Math.max(0, Math.min(1, ratio));
    if (this.el.bossFill) this.el.bossFill.style.width = `${(r * 100).toFixed(1)}%`;
    if (this.el.bossState && state) this.el.bossState.textContent = state;
  }

  setNianHearts(n, max) {
    if (!this.el.fightHearts) return;
    const hearts = [];
    for (let i = 0; i < max; i++) hearts.push(i < n ? "♥" : "♡");
    this.el.fightHearts.textContent = hearts.join(" ");
  }

  /* ---------- speech bubbles ---------- */
  say(animal, key, seconds = 3.4) {
    this.sayAt(animal.getAnchor(), t(animal.whoKey), t(key), seconds, animal.type);
  }

  sayAt(anchor, who, text, seconds = 3.6, id = null) {
    const el = document.createElement("div");
    el.className = "bubble";
    if (who) {
      const w = document.createElement("span");
      w.className = "who";
      w.textContent = who;
      el.appendChild(w);
    }
    const body = document.createElement("span");
    body.textContent = text;
    el.appendChild(body);
    this.el.bubbleLayer.appendChild(el);

    const key = id || `${who}|${text}`;
    this.bubbles = this.bubbles.filter((b) => {
      if (b.key === key) { b.el.remove(); return false; }
      return true;
    });

    this.bubbles.push({
      el, key, anchor: anchor.clone(), until: performance.now() + seconds * 1000,
    });
    requestAnimationFrame(() => el.classList.add("show"));
  }

  updateBubbles(camera) {
    const now = performance.now();
    const w = window.innerWidth;
    const h = window.innerHeight;
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      if (now > b.until) {
        b.el.classList.remove("show");
        setTimeout(() => b.el.remove(), 260);
        this.bubbles.splice(i, 1);
        continue;
      }
      const p = b.anchor.clone().project(camera);
      if (p.z > 1) { b.el.style.opacity = "0"; continue; }
      b.el.style.opacity = "";
      const x = Math.max(162, Math.min(w - 162, (p.x * 0.5 + 0.5) * w));
      const y = Math.max(150, Math.min(h - 74, (-p.y * 0.5 + 0.5) * h));
      b.el.style.left = `${x}px`;
      b.el.style.top = `${y}px`;
    }
  }

  setInventory(n) {
    if (!this.el.inventory) return;
    this.el.inventory.hidden = n <= 0;
    if (this.el.invCount) this.el.invCount.textContent = String(n);
  }

  /* ---------- stats ---------- */
  setStats(fps, tris, calls, geo, tex) {
    this.el.statFps.textContent = fps.toFixed(0);
    this.el.statTri.textContent = tris > 999999
      ? `${(tris / 1e6).toFixed(2)}M`
      : `${(tris / 1000).toFixed(1)}k`;
    this.el.statCalls.textContent = calls;
    this.el.statMem.textContent = `${geo} / ${tex}`;
  }

  /* ---------- toast ---------- */
  toast(msg, seconds = 3.2) {
    const el = this.el.toast;
    el.textContent = msg;
    el.hidden = false;
    el.style.animation = "none";
    void el.offsetHeight;
    el.style.animation = "";
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { el.hidden = true; }, seconds * 1000);
  }

  /* ---------- panels ---------- */
  openPanel(panel) {
    this.closePanels();
    this.panel = panel;
    panel.hidden = false;
  }

  closePanels() {
    if (this.panel) this.panel.hidden = true;
    this.panel = null;
    this.el.helpPanel.hidden = true;
    this.el.importPanel.hidden = true;
  }

  get panelOpen() { return !!this.panel; }

  /* ---------- import slots ---------- */
  setSlot(slot, name) {
    const row = document.querySelector(`.import-row[data-slot="${slot}"]`);
    if (!row) return;
    row.classList.toggle("loaded", !!name);
    const f = row.querySelector("[data-slot-file]");
    if (f) f.textContent = name || "—";
  }

  showLoading(text) {
    this.el.loadingText.textContent = text || t("ui.loading");
    this.el.loading.hidden = false;
  }

  hideLoading() {
    this.el.loading.hidden = true;
  }

  /* ---------- pointer lock helpers ---------- */
  requestLock(canvas) {
    if (document.pointerLockElement === canvas) return;
    canvas.requestPointerLock?.();
  }

  get langCode() { return getLang(); }
}
