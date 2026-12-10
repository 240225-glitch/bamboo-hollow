import { ct, setCombatLang, getCombatLang } from "./i18n.js?v=20261210-skytea6";

/**
 * Ember Watch / 岁火守卫 — combat UI.
 *
 * One self-contained overlay tree is appended to <body>. The walking-mode HUD
 * is hidden by `body.combat-mode` (see combat.css); every id in this file is
 * prefixed `cw-` to avoid collisions with the main interface.
 *
 * Touch buttons emit a bubbling `combat-touch-action` CustomEvent on the root:
 *   detail = { action: "fire"|"aim"|"reload"|"weapon"|"grenade"|"pause",
 *              active?: boolean }
 * They also synthesise the matching mouse/keyboard gesture (LMB/RMB, R, G,
 * wheel) so an existing input layer can pick them up without extra wiring.
 */

const CN_NUMERALS = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];

const INTRO_CONTROLS = [
  ["key.move", "ctrl.move"],
  ["key.look", "ctrl.look"],
  ["key.fire", "ctrl.fire"],
  ["key.aim", "ctrl.aim"],
  ["key.reload", "ctrl.reload"],
  ["key.weapons", "ctrl.weapons"],
  ["key.grenade", "ctrl.grenade"],
  ["key.melee", "ctrl.melee"],
  ["key.dash", "ctrl.dash"],
  ["key.pause", "ctrl.pause"],
];

const INTRO_TOUCH_CONTROLS = [
  ["◉", "ctrl.moveTouch"],
  ["↔", "ctrl.lookTouch"],
  ["火", "ctrl.fireTouch"],
  ["准", "ctrl.aimTouch"],
  ["装", "ctrl.reloadTouch"],
  ["换", "ctrl.weaponTouch"],
  ["雷", "ctrl.grenadeTouch"],
  ["闪", "ctrl.dashTouch"],
  ["Ⅱ", "ctrl.pauseTouch"],
];

const KILL_TONES = new Set([
  "normal", "crit", "kill", "boss", "elite", "pickup", "damage", "heal", "armor",
]);
const BANNER_TONES = new Set(["normal", "boss", "clear", "victory", "intermission"]);
const RARITIES = new Set(["common", "rare", "epic"]);

const clamp = (value, min, max) => (value < min ? min : value > max ? max : value);

function numberOr(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Resolve bilingual data ({zh,en}) or a plain string. */
function pickText(value, lang) {
  if (value == null) return "";
  if (typeof value === "object") {
    return String(value[lang] ?? value.zh ?? value.en ?? "");
  }
  return String(value);
}

function fmtInt(value) {
  const n = Math.round(Number(value) || 0);
  if (Math.abs(n) >= 10000) return n.toLocaleString("en-US");
  return String(n);
}

function fmtClock(value) {
  const total = Math.max(0, Math.ceil(Number(value) || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function fmtAccuracy(value) {
  const n = numberOr(value);
  if (n == null) return "—";
  const pct = n <= 1 ? n * 100 : n;
  return `${Math.round(clamp(pct, 0, 100))}%`;
}

const TEMPLATE = `
<div id="cw-hud" class="cw-hud">
  <div id="cw-lowhp" class="cw-lowhp" aria-hidden="true"></div>
  <div id="cw-flash" class="cw-flash" aria-hidden="true"></div>
  <div id="cw-dmg-layer" class="cw-dmg-layer" aria-hidden="true"></div>

  <div id="cw-crosshair" class="cw-crosshair" style="--spread: 0.24" aria-hidden="true">
    <span class="cw-leaf cw-leaf-t"></span>
    <span class="cw-leaf cw-leaf-r"></span>
    <span class="cw-leaf cw-leaf-b"></span>
    <span class="cw-leaf cw-leaf-l"></span>
    <span class="cw-ch-dot"></span>
  </div>
  <div id="cw-hitmarker" class="cw-hitmarker" aria-hidden="true">
    <span></span><span></span><span></span><span></span>
  </div>

  <section id="cw-score" class="cw-score">
    <span class="cw-score-accent" aria-hidden="true"></span>
    <div class="cw-score-head">
      <span class="cw-label" id="cw-score-label"></span>
      <span class="cw-score-best"><span class="cw-label" id="cw-best-label"></span><b id="cw-best">0</b></span>
    </div>
    <div class="cw-score-main">
      <b class="cw-score-val" id="cw-score-val">0</b>
      <div class="cw-combo" id="cw-combo">
        <span class="cw-combo-label" id="cw-combo-label"></span>
        <b class="cw-combo-val" id="cw-combo-val"></b>
        <span class="cw-combo-hatch" aria-hidden="true"></span>
        <i class="cw-combo-meter" id="cw-combo-meter" aria-hidden="true"></i>
      </div>
    </div>
    <div class="cw-killfeed" id="cw-killfeed" aria-live="polite"></div>
  </section>

  <section id="cw-wave" class="cw-wave">
    <div class="cw-wave-kicker"><i aria-hidden="true"></i><span id="cw-wave-kicker"></span><i aria-hidden="true"></i></div>
    <div class="cw-wave-line">
      <span class="cw-wave-prefix" id="cw-wave-prefix"></span>
      <b class="cw-wave-number" id="cw-wave-number"></b>
      <span class="cw-wave-suffix" id="cw-wave-suffix"></span>
    </div>
    <div class="cw-wave-meta">
      <span id="cw-wave-info"></span>
      <span id="cw-wave-clock"></span>
    </div>
  </section>

  <section id="cw-bossbar" class="cw-bossbar" hidden>
    <div class="cw-boss-seal" id="cw-boss-seal" aria-hidden="true"></div>
    <div class="cw-boss-main">
      <div class="cw-boss-head">
        <span class="cw-boss-name" id="cw-boss-name"></span>
        <span class="cw-boss-phase" id="cw-boss-phase"></span>
      </div>
      <div class="cw-boss-track">
        <div class="cw-boss-fill" id="cw-boss-fill"></div>
        <div class="cw-boss-segments" aria-hidden="true"></div>
      </div>
    </div>
  </section>

  <section id="cw-health" class="cw-health">
    <div class="cw-portrait" aria-hidden="true">
      <span class="cw-portrait-glyph" id="cw-seal-guard"></span>
      <span class="cw-portrait-mark"></span>
    </div>
    <div class="cw-vitals">
      <div class="cw-vital-row">
        <span class="cw-label" id="cw-hp-label"></span>
        <span class="cw-vital-num"><b id="cw-hp-now">100</b><i>/</i><span id="cw-hp-max">100</span></span>
      </div>
      <div class="cw-bar cw-hp-bar"><i class="cw-bar-fill" id="cw-hp-fill"></i><span class="cw-bar-ticks" aria-hidden="true"></span></div>
      <div class="cw-vital-row cw-vital-row-armor">
        <span class="cw-label" id="cw-armor-label"></span>
        <span class="cw-vital-num"><b id="cw-armor-now">0</b><i>/</i><span id="cw-armor-max">0</span></span>
      </div>
      <div class="cw-bar cw-armor-bar"><i class="cw-bar-fill" id="cw-armor-fill"></i></div>
      <div class="cw-chips">
        <div class="cw-chip" id="cw-chip-dash">
          <span class="cw-chip-glyph" data-glyph="glyph.dash"></span>
          <span class="cw-chip-text" id="cw-dash-text"></span>
          <i class="cw-chip-meter" id="cw-dash-meter"></i>
        </div>
        <div class="cw-chip" id="cw-chip-nade">
          <span class="cw-chip-glyph" data-glyph="glyph.grenade"></span>
          <b id="cw-nade-count">0</b>
          <span class="cw-chip-text" id="cw-nade-text"></span>
        </div>
        <div class="cw-chip cw-chip-low" id="cw-chip-low" hidden>
          <span class="cw-chip-glyph" data-glyph="glyph.low"></span>
          <span class="cw-chip-text" id="cw-low-text"></span>
        </div>
      </div>
    </div>
  </section>

  <section id="cw-weapons" class="cw-weapons">
    <div class="cw-slip-row" id="cw-slip-row"></div>
    <div class="cw-ammo-block" id="cw-ammo-block">
      <div class="cw-ammo-top">
        <div class="cw-weapon-mark">
          <span id="cw-weapon-icon"></span>
          <i class="cw-reload-sweep" id="cw-reload-sweep" aria-hidden="true"></i>
        </div>
        <div class="cw-weapon-id">
          <span class="cw-weapon-name" id="cw-weapon-name"></span>
          <span class="cw-ammo-label" id="cw-ammo-label"></span>
        </div>
      </div>
      <div class="cw-ammo-line">
        <b id="cw-ammo">0</b><span class="cw-ammo-slash">/</span><span id="cw-reserve">0</span>
      </div>
      <div class="cw-reload-line">
        <div class="cw-reload-track"><i class="cw-reload-fill" id="cw-reload-fill"></i></div>
        <span class="cw-reload-text" id="cw-reload-text"></span>
      </div>
      <div class="cw-reload-prompt" id="cw-reload-prompt" hidden>
        <kbd id="cw-reload-key">R</kbd><span id="cw-reload-prompt-text"></span>
      </div>
    </div>
  </section>

  <div id="cw-toast" class="cw-toast" role="status" aria-live="polite" hidden></div>
  <div id="cw-prompt" class="cw-prompt" role="status" hidden><i class="cw-prompt-mark" aria-hidden="true"></i><span id="cw-prompt-text"></span></div>
  <div id="cw-floating" class="cw-floating" aria-hidden="true"></div>
</div>

<div id="cw-banner" class="cw-banner" role="status" aria-live="polite" hidden>
  <div class="cw-banner-ink" aria-hidden="true"></div>
  <div class="cw-banner-inner">
    <p class="cw-banner-kicker" id="cw-banner-kicker"></p>
    <div class="cw-banner-title-wrap">
      <span class="cw-banner-seal" id="cw-banner-seal" aria-hidden="true"></span>
      <h2 class="cw-banner-title" id="cw-banner-title"></h2>
    </div>
    <p class="cw-banner-sub" id="cw-banner-sub"></p>
  </div>
</div>

<div id="cw-intro" class="cw-intro" role="dialog" aria-modal="true" hidden>
  <div class="cw-intro-scene" aria-hidden="true">
    <div class="cw-moon"></div>
    <div class="cw-cloud cw-cloud-1"></div>
    <div class="cw-cloud cw-cloud-2"></div>
    <div class="cw-cloud cw-cloud-3"></div>
    <div class="cw-ridge cw-ridge-far"></div>
    <div class="cw-ridge cw-ridge-mid"></div>
    <div class="cw-ridge cw-ridge-near"></div>
    <div class="cw-bamboo cw-bamboo-left">
      <i class="cw-stalk cw-stalk-a"><b class="cw-frond cw-frond-a"></b><b class="cw-frond cw-frond-b"></b><b class="cw-frond cw-frond-c"></b></i>
      <i class="cw-stalk cw-stalk-b"><b class="cw-frond cw-frond-a"></b><b class="cw-frond cw-frond-b"></b></i>
      <i class="cw-stalk cw-stalk-c"><b class="cw-frond cw-frond-a"></b><b class="cw-frond cw-frond-b"></b><b class="cw-frond cw-frond-c"></b></i>
      <i class="cw-stalk cw-stalk-d"><b class="cw-frond cw-frond-a"></b></i>
    </div>
    <div class="cw-bamboo cw-bamboo-right">
      <i class="cw-stalk cw-stalk-a"><b class="cw-frond cw-frond-a"></b><b class="cw-frond cw-frond-b"></b></i>
      <i class="cw-stalk cw-stalk-b"><b class="cw-frond cw-frond-a"></b><b class="cw-frond cw-frond-b"></b><b class="cw-frond cw-frond-c"></b></i>
      <i class="cw-stalk cw-stalk-c"><b class="cw-frond cw-frond-a"></b><b class="cw-frond cw-frond-b"></b></i>
    </div>
    <div class="cw-embers">
      <i style="--x: 5%; --t: 12s; --d: -2s; --s: 2px"></i>
      <i style="--x: 13%; --t: 16s; --d: -9s; --s: 3px"></i>
      <i style="--x: 22%; --t: 10s; --d: -5s; --s: 2px"></i>
      <i style="--x: 34%; --t: 18s; --d: -12s; --s: 2px"></i>
      <i style="--x: 47%; --t: 14s; --d: -1s; --s: 3px"></i>
      <i style="--x: 58%; --t: 11s; --d: -7s; --s: 2px"></i>
      <i style="--x: 69%; --t: 17s; --d: -4s; --s: 2px"></i>
      <i style="--x: 77%; --t: 13s; --d: -11s; --s: 3px"></i>
      <i style="--x: 86%; --t: 19s; --d: -6s; --s: 2px"></i>
      <i style="--x: 94%; --t: 15s; --d: -14s; --s: 2px"></i>
    </div>
    <div class="cw-intro-grain"></div>
  </div>

  <div class="cw-intro-frame">
    <header class="cw-intro-head">
      <div class="cw-intro-brand">
        <span class="cw-intro-brand-mark" id="cw-intro-brand-mark" aria-hidden="true"></span>
        <div>
          <p id="cw-intro-kicker"></p>
          <span id="cw-intro-mode"></span>
        </div>
      </div>
      <button type="button" class="cw-lang-btn" id="cw-lang-btn"></button>
    </header>

    <div class="cw-intro-body">
      <div class="cw-intro-main">
        <div class="cw-intro-stamp" id="cw-intro-stamp" aria-hidden="true"></div>
        <h1 class="cw-intro-title" id="cw-intro-title"></h1>
        <p class="cw-intro-latin" id="cw-intro-latin"></p>
        <p class="cw-intro-blurb" id="cw-intro-blurb"></p>
        <div class="cw-intro-meta">
          <div><span id="cw-intro-hs-label"></span><b id="cw-intro-hs">0</b></div>
          <i class="cw-intro-meta-sep" aria-hidden="true"></i>
          <div><span id="cw-intro-bw-label"></span><b id="cw-intro-bw">0</b></div>
        </div>
        <button type="button" class="cw-start-btn" id="cw-start-btn">
          <span id="cw-start-text"></span><i aria-hidden="true">→</i>
        </button>
        <p class="cw-start-hint" id="cw-start-hint"></p>
      </div>

      <aside class="cw-controls-card">
        <span class="cw-controls-seal" id="cw-controls-seal" aria-hidden="true"></span>
        <p class="cw-controls-title" id="cw-controls-title"></p>
        <div class="cw-controls" id="cw-controls"></div>
      </aside>
    </div>

    <footer class="cw-intro-foot">
      <span id="cw-intro-foot"></span><i class="cw-intro-foot-line" aria-hidden="true"></i>
    </footer>
    <p class="cw-intro-vertical" id="cw-intro-vertical"></p>
  </div>
</div>

<div id="cw-upgrade" class="cw-upgrade" role="dialog" aria-modal="true" hidden>
  <div class="cw-upgrade-head">
    <p class="cw-upgrade-kicker" id="cw-upgrade-kicker"></p>
    <h2 class="cw-upgrade-title" id="cw-upgrade-title"></h2>
    <p class="cw-upgrade-sub" id="cw-upgrade-sub"></p>
    <span class="cw-upgrade-wave" id="cw-upgrade-wave"></span>
  </div>
  <div class="cw-upgrade-cards" id="cw-upgrade-cards"></div>
  <p class="cw-upgrade-hint" id="cw-upgrade-hint"></p>
</div>

<div id="cw-pause" class="cw-pause" role="dialog" aria-modal="true" hidden>
  <div class="cw-pause-panel">
    <span class="cw-pause-seal" id="cw-pause-seal" aria-hidden="true"></span>
    <p class="cw-pause-kicker" id="cw-pause-kicker"></p>
    <h2 class="cw-pause-title" id="cw-pause-title"></h2>
    <p class="cw-pause-sub" id="cw-pause-sub"></p>
    <div class="cw-pause-stats">
      <span><i id="cw-pause-wave-label"></i><b id="cw-pause-wave">1</b></span>
      <span><i id="cw-pause-score-label"></i><b id="cw-pause-score">0</b></span>
    </div>
    <div class="cw-pause-actions">
      <button type="button" class="cw-btn cw-btn-primary" id="cw-resume-btn"></button>
      <button type="button" class="cw-btn" id="cw-pause-restart-btn"></button>
      <button type="button" class="cw-btn cw-btn-ghost" id="cw-pause-exit-btn"></button>
    </div>
    <p class="cw-pause-hint" id="cw-pause-hint"></p>
  </div>
</div>

<div id="cw-over" class="cw-over" role="dialog" aria-modal="true" hidden>
  <div class="cw-over-panel">
    <span class="cw-over-seal" id="cw-over-seal" aria-hidden="true"></span>
    <div class="cw-over-head">
      <p class="cw-over-kicker" id="cw-over-kicker"></p>
      <h2 class="cw-over-title" id="cw-over-title"></h2>
      <p class="cw-over-sub" id="cw-over-sub"></p>
      <span class="cw-newbest" id="cw-newbest" hidden></span>
    </div>
    <div class="cw-stats">
      <div class="cw-stat"><span id="cw-stat-label-wave"></span><b id="cw-stat-wave">0</b></div>
      <div class="cw-stat"><span id="cw-stat-label-kills"></span><b id="cw-stat-kills">0</b></div>
      <div class="cw-stat"><span id="cw-stat-label-headshots"></span><b id="cw-stat-headshots">0</b></div>
      <div class="cw-stat"><span id="cw-stat-label-accuracy"></span><b id="cw-stat-accuracy">0%</b></div>
      <div class="cw-stat"><span id="cw-stat-label-score"></span><b id="cw-stat-score">0</b></div>
      <div class="cw-stat"><span id="cw-stat-label-best"></span><b id="cw-stat-best">0</b></div>
    </div>
    <div class="cw-over-actions">
      <button type="button" class="cw-btn cw-btn-primary" id="cw-over-restart"></button>
      <button type="button" class="cw-btn cw-btn-ghost" id="cw-over-exit"></button>
    </div>
    <p class="cw-over-foot" id="cw-over-foot"></p>
  </div>
</div>

<div id="cw-touch" class="cw-touch" role="group">
  <button type="button" class="cw-touch-btn cw-touch-pause" id="cw-touch-pause"><span id="cw-touch-pause-label"></span></button>
  <button type="button" class="cw-touch-btn cw-touch-grenade" id="cw-touch-grenade"><span id="cw-touch-grenade-label"></span></button>
  <button type="button" class="cw-touch-btn cw-touch-dash" id="cw-touch-dash"><span id="cw-touch-dash-label"></span></button>
  <button type="button" class="cw-touch-btn cw-touch-weapon" id="cw-touch-weapon"><span id="cw-touch-weapon-label"></span></button>
  <button type="button" class="cw-touch-btn cw-touch-reload" id="cw-touch-reload"><span id="cw-touch-reload-label"></span></button>
  <button type="button" class="cw-touch-btn cw-touch-aim" id="cw-touch-aim"><span id="cw-touch-aim-label"></span></button>
  <button type="button" class="cw-touch-btn cw-touch-fire" id="cw-touch-fire">
    <span class="cw-touch-fire-ring" aria-hidden="true"></span>
    <span id="cw-touch-fire-label"></span>
  </button>
</div>
`;

export class CombatUI {
  constructor(callbacks = {}) {
    this.cb = callbacks && typeof callbacks === "object" ? callbacks : {};
    this.audio = this.cb.audio || null;
    this._lang = getCombatLang();
    this._disposed = false;
    this._timers = new Set();
    this._c = {};
    this._view = {};
    this._lastFrame = 0;

    this._introOpen = false;
    this._upgradeOpen = false;
    this._pauseOpen = false;
    this._overOpen = false;
    this._upgradeChoices = null;
    this._upgradeWave = 1;
    this._upgradeLocked = false;
    this._pickedUpgradeId = null;
    this._lastOver = null;
    this._bannerArgs = null;
    this._boss = null;
    this._bossPhaseShown = null;
    this._bossSignature = "";

    this._introHighScore = 0;
    this._introBestWave = 0;

    this._hpTarget = null;
    this._hpShown = null;
    this._armorTarget = null;
    this._armorShown = null;
    this._lastHpValue = null;

    this._killEntries = [];
    this._floats = [];
    this._damageArcs = [];

    this._isCoarse = typeof window !== "undefined" &&
      (window.matchMedia?.("(pointer: coarse)").matches || (navigator.maxTouchPoints || 0) > 0);
    this._touchMode = !!this._isCoarse;
    this.touchState = { fire: false, aim: false };

    document.getElementById("combatRoot")?.remove();
    const root = document.createElement("div");
    root.id = "combatRoot";
    root.className = "cw-root";
    root.dataset.lang = this._lang;
    root.setAttribute("lang", this._lang === "zh" ? "zh-CN" : "en");
    root.innerHTML = TEMPLATE;
    document.body.appendChild(root);
    this.root = root;

    const q = (id) => root.querySelector(`#cw-${id}`);
    this.el = {
      hud: q("hud"),
      lowhp: q("lowhp"),
      flash: q("flash"),
      dmgLayer: q("dmg-layer"),
      crosshair: q("crosshair"),
      hitmarker: q("hitmarker"),

      score: q("score"),
      scoreLabel: q("score-label"),
      bestLabel: q("best-label"),
      best: q("best"),
      scoreVal: q("score-val"),
      combo: q("combo"),
      comboLabel: q("combo-label"),
      comboVal: q("combo-val"),
      comboMeter: q("combo-meter"),
      killfeed: q("killfeed"),

      wave: q("wave"),
      waveKicker: q("wave-kicker"),
      wavePrefix: q("wave-prefix"),
      waveNumber: q("wave-number"),
      waveSuffix: q("wave-suffix"),
      waveInfo: q("wave-info"),
      waveClock: q("wave-clock"),

      bossbar: q("bossbar"),
      bossSeal: q("boss-seal"),
      bossName: q("boss-name"),
      bossPhase: q("boss-phase"),
      bossFill: q("boss-fill"),

      health: q("health"),
      sealGuard: q("seal-guard"),
      hpLabel: q("hp-label"),
      hpNow: q("hp-now"),
      hpMax: q("hp-max"),
      hpFill: q("hp-fill"),
      armorLabel: q("armor-label"),
      armorNow: q("armor-now"),
      armorMax: q("armor-max"),
      armorFill: q("armor-fill"),
      chipDash: q("chip-dash"),
      dashText: q("dash-text"),
      dashMeter: q("dash-meter"),
      chipNade: q("chip-nade"),
      nadeCount: q("nade-count"),
      nadeText: q("nade-text"),
      chipLow: q("chip-low"),
      lowText: q("low-text"),

      weapons: q("weapons"),
      slipRow: q("slip-row"),
      ammoBlock: q("ammo-block"),
      weaponIcon: q("weapon-icon"),
      reloadSweep: q("reload-sweep"),
      weaponName: q("weapon-name"),
      ammoLabel: q("ammo-label"),
      ammo: q("ammo"),
      reserve: q("reserve"),
      reloadFill: q("reload-fill"),
      reloadText: q("reload-text"),
      reloadPrompt: q("reload-prompt"),
      reloadKey: q("reload-key"),
      reloadPromptText: q("reload-prompt-text"),

      toast: q("toast"),
      prompt: q("prompt"),
      promptText: q("prompt-text"),
      floating: q("floating"),

      banner: q("banner"),
      bannerKicker: q("banner-kicker"),
      bannerSeal: q("banner-seal"),
      bannerTitle: q("banner-title"),
      bannerSub: q("banner-sub"),

      intro: q("intro"),
      introBrandMark: q("intro-brand-mark"),
      introKicker: q("intro-kicker"),
      introMode: q("intro-mode"),
      langBtn: q("lang-btn"),
      introStamp: q("intro-stamp"),
      introTitle: q("intro-title"),
      introLatin: q("intro-latin"),
      introBlurb: q("intro-blurb"),
      introHsLabel: q("intro-hs-label"),
      introHs: q("intro-hs"),
      introBwLabel: q("intro-bw-label"),
      introBw: q("intro-bw"),
      controlsTitle: q("controls-title"),
      controlsSeal: q("controls-seal"),
      controls: q("controls"),
      startBtn: q("start-btn"),
      startText: q("start-text"),
      startHint: q("start-hint"),
      introFoot: q("intro-foot"),
      introVertical: q("intro-vertical"),

      upgrade: q("upgrade"),
      upgradeKicker: q("upgrade-kicker"),
      upgradeTitle: q("upgrade-title"),
      upgradeSub: q("upgrade-sub"),
      upgradeWave: q("upgrade-wave"),
      upgradeCards: q("upgrade-cards"),
      upgradeHint: q("upgrade-hint"),

      pause: q("pause"),
      pauseSeal: q("pause-seal"),
      pauseKicker: q("pause-kicker"),
      pauseTitle: q("pause-title"),
      pauseSub: q("pause-sub"),
      pauseWaveLabel: q("pause-wave-label"),
      pauseWave: q("pause-wave"),
      pauseScoreLabel: q("pause-score-label"),
      pauseScore: q("pause-score"),
      resumeBtn: q("resume-btn"),
      pauseRestartBtn: q("pause-restart-btn"),
      pauseExitBtn: q("pause-exit-btn"),
      pauseHint: q("pause-hint"),

      over: q("over"),
      overSeal: q("over-seal"),
      overKicker: q("over-kicker"),
      overTitle: q("over-title"),
      overSub: q("over-sub"),
      newBest: q("newbest"),
      statLabels: {
        wave: q("stat-label-wave"),
        kills: q("stat-label-kills"),
        headshots: q("stat-label-headshots"),
        accuracy: q("stat-label-accuracy"),
        score: q("stat-label-score"),
        best: q("stat-label-best"),
      },
      statValues: {
        wave: q("stat-wave"),
        kills: q("stat-kills"),
        headshots: q("stat-headshots"),
        accuracy: q("stat-accuracy"),
        score: q("stat-score"),
        best: q("stat-best"),
      },
      overRestart: q("over-restart"),
      overExit: q("over-exit"),
      overFoot: q("over-foot"),

      touch: q("touch"),
      touchPause: q("touch-pause"),
      touchPauseLabel: q("touch-pause-label"),
      touchGrenade: q("touch-grenade"),
      touchGrenadeLabel: q("touch-grenade-label"),
      touchDash: q("touch-dash"),
      touchDashLabel: q("touch-dash-label"),
      touchWeapon: q("touch-weapon"),
      touchWeaponLabel: q("touch-weapon-label"),
      touchReload: q("touch-reload"),
      touchReloadLabel: q("touch-reload-label"),
      touchAim: q("touch-aim"),
      touchAimLabel: q("touch-aim-label"),
      touchFire: q("touch-fire"),
      touchFireLabel: q("touch-fire-label"),
    };

    this._slips = [];
    this._buildIntroControls();
    this._buildWeaponSlots();
    this._bindEvents();
    this._applyStaticText();
    this._renderWaveNumber(undefined);
    this._renderOverSeal("gameover");
  }

  /* ================================================================== */
  /* Public API                                                          */
  /* ================================================================== */

  /** @returns {boolean} */
  get introOpen() {
    return this._introOpen;
  }

  /** Show the full-screen night composition / start screen. */
  showIntro({ highScore = 0, bestWave = 0 } = {}) {
    this._cancelTimer(this._introHideTimer);
    this._introHideTimer = null;
    this._introHighScore = Number(highScore) || 0;
    this._introBestWave = Number(bestWave) || 0;
    this._introOpen = true;
    this.el.intro.hidden = false;
    this.el.intro.classList.remove("is-out");
    this._renderIntroStats();
    this.root.classList.add("is-intro");
    document.body.classList.add("combat-intro");
    // Force a frame with the overlay laid out before fading it in.
    void this.el.intro.offsetWidth;
    cancelAnimationFrame(this._introRaf);
    this._introRaf = requestAnimationFrame(() => {
      if (!this._introOpen || this._disposed) return;
      this.el.intro.classList.add("is-on");
      this.el.startBtn.focus?.({ preventScroll: true });
    });
  }

  /** Fade out and hide the intro. */
  hideIntro() {
    this._introOpen = false;
    this._blurWithin(this.el.intro);
    document.body.classList.remove("combat-intro");
    this.root.classList.remove("is-intro");
    this.el.intro.classList.remove("is-on");
    this.el.intro.classList.add("is-out");
    this._cancelTimer(this._introHideTimer);
    this._introHideTimer = this._later(() => {
      this.el.intro.hidden = true;
      this.el.intro.classList.remove("is-out", "is-on");
    }, 460);
  }

  /** Enter the combat HUD and hide the walking-mode interface. */
  enterCombat() {
    document.body.classList.add("combat-mode");
    document.body.classList.remove("combat-paused", "combat-over");
    document.body.classList.toggle("combat-touch", this._touchMode);
    this.root.classList.add("is-combat");
    this.root.classList.remove("is-paused", "is-upgrade", "is-over");
    this.root.classList.toggle("is-intro", this._introOpen);
    this.root.classList.toggle("is-touch", this._touchMode);
    this.hideUpgrade();
    this.showPause(false);
    this._hideOver();
    this.el.banner.hidden = true;
    this.el.banner.className = "cw-banner";
    this._boss = null;
    this._bossPhaseShown = null;
    this._bossSignature = "";
    this._setHidden(this.el.bossbar, true);
    this._c = {};
    this._view = {};
    this._hpShown = null;
    this._armorShown = null;
    this._lastHpValue = null;
    this._lastFrame = 0;
    this._clearKillfeed();
    this._clearFloats();
    this._clearDamageArcs();
    this._hideTransient();
  }

  /** Leave combat: strip every combat class and hide every overlay. */
  exitCombat() {
    this._releaseTouchInput();
    document.body.classList.remove("combat-mode", "combat-intro", "combat-paused", "combat-touch", "combat-over");
    this.root.classList.remove("is-combat", "is-intro", "is-paused", "is-upgrade", "is-over", "is-touch");
    this._introOpen = false;
    this._pauseOpen = false;
    this._upgradeOpen = false;
    this._overOpen = false;
    this._clearTimers();
    this.el.intro.hidden = true;
    this.el.intro.classList.remove("is-on", "is-out");
    this.el.upgrade.hidden = true;
    this.el.pause.hidden = true;
    this.el.over.hidden = true;
    this.el.banner.hidden = true;
    this.el.banner.className = "cw-banner";
    this._hideTransient();
    this._clearKillfeed();
    this._clearFloats();
    this._clearDamageArcs();
    this._boss = null;
    this._bossPhaseShown = null;
    this._bossSignature = "";
    this.el.bossbar.hidden = true;
    this._c = {};
    this._view = {};
    this._hpShown = null;
    this._armorShown = null;
    this._lastFrame = 0;
  }

  /** Change the interface language (does not fire onLangChange). */
  setLang(lang) {
    this._lang = setCombatLang(lang);
    this.root.dataset.lang = this._lang;
    this.root.setAttribute("lang", this._lang === "zh" ? "zh-CN" : "en");
    this._applyStaticText();
    this._renderWaveNumber(this._c.wave);
    this._renderIntroStats();
    if (this._boss) this._applyBoss(this._boss, true);
    if (this._upgradeOpen) {
      this._setText(this.el.upgradeWave, ct("upgrade.afterWave", { n: this._waveGlyph(this._upgradeWave) }));
      this._renderUpgradeCards();
    }
    if (this._lastOver) {
      this._renderOverText();
      this._renderOverStats(true);
    }
    if (this._view && Object.keys(this._view).length) this.update(this._view);
    if (this._pauseOpen) this._renderPauseStats();
    return this._lang;
  }

  /**
   * Per-frame HUD update. Every field is optional; missing fields keep their
   * previous value so the UI can be driven by a partial view while paused.
   */
  update(view) {
    if (!view || typeof view !== "object") return;
    this._view = view;
    const c = this._c;

    const now = performance.now();
    if (!this._lastFrame) this._lastFrame = now;
    const dt = clamp((now - this._lastFrame) / 1000, 0, 0.05);
    this._lastFrame = now;

    /* ---------------- health / armour ---------------- */
    const maxHpValue = numberOr(view.maxHp);
    const maxHp = maxHpValue != null ? Math.max(0, maxHpValue) : (c.maxHp ?? 100);
    if (maxHpValue != null) c.maxHp = maxHp;
    const hpValue = numberOr(view.hp);
    const hpRaw = hpValue != null ? hpValue : (c.hpRaw ?? maxHp);
    if (hpValue != null) c.hpRaw = hpRaw;
    const hp = clamp(hpRaw, 0, Math.max(1, maxHp));
    const hpRatio = maxHp > 0 ? hp / maxHp : 0;
    if (this._hpShown == null) this._hpShown = hpRatio;
    this._hpTarget = hpRatio;

    const maxArmorValue = numberOr(view.maxArmor);
    const maxArmor = maxArmorValue != null
      ? Math.max(0, maxArmorValue)
      : (c.maxArmor ?? 0);
    if (maxArmorValue != null) c.maxArmor = maxArmor;
    const armorValue = numberOr(view.armor);
    const armorRaw = armorValue != null ? armorValue : (c.armorRaw ?? 0);
    if (armorValue != null) c.armorRaw = armorRaw;
    const armor = clamp(armorRaw, 0, Math.max(0, maxArmor));
    const armorRatio = maxArmor > 0 ? armor / maxArmor : 0;
    if (this._armorShown == null) this._armorShown = armorRatio;
    this._armorTarget = armorRatio;

    const hpSpeed = 1 - Math.exp(-dt * 10);
    const armorSpeed = 1 - Math.exp(-dt * 12);
    this._hpShown += (this._hpTarget - this._hpShown) * hpSpeed;
    this._armorShown += (this._armorTarget - this._armorShown) * armorSpeed;
    if (Math.abs(this._hpShown - this._hpTarget) < 0.0004) this._hpShown = this._hpTarget;
    if (Math.abs(this._armorShown - this._armorTarget) < 0.0004) this._armorShown = this._armorTarget;
    this._style(this.el.hpFill, "transform", `scaleX(${this._hpShown.toFixed(4)})`);
    this._style(this.el.armorFill, "transform", `scaleX(${this._armorShown.toFixed(4)})`);

    this._setText(this.el.hpNow, String(Math.round(hp)));
    this._setText(this.el.hpMax, String(Math.round(maxHp)));
    this._setText(this.el.armorNow, String(Math.round(armor)));
    this._setText(this.el.armorMax, String(Math.round(maxArmor)));

    if (this._lastHpValue != null && hp < this._lastHpValue - 0.01) {
      this._restartAnim(this.el.health, "is-hit");
      this._cancelTimer(this._hpFlashTimer);
      this._hpFlashTimer = this._later(() => this.el.health.classList.remove("is-hit"), 260);
    }
    this._lastHpValue = hp;

    const lowHealth = view.lowHealth != null ? !!view.lowHealth : hpRatio <= 0.3;
    const critical = hpRatio <= 0.15;
    this._toggle(this.el.lowhp, "is-on", lowHealth);
    this._toggle(this.el.health, "is-low", lowHealth);
    this._toggle(this.el.health, "is-critical", critical && lowHealth);
    this._setHidden(this.el.chipLow, !lowHealth);

    /* ---------------- wave / phase ---------------- */
    if (view.wave != null) {
      const wave = Math.max(0, Math.round(Number(view.wave) || 0));
      if (wave !== c.wave) {
        c.wave = wave;
        this._renderWaveNumber(wave);
        this._restartAnim(this.el.waveNumber, "is-rise");
      }
    }
    if (view.phase != null) {
      const phase = String(view.phase);
      if (phase !== c.phase) {
        c.phase = phase;
        this.root.dataset.phase = phase;
      }
    }
    const kicker = c.phase === "boss"
      ? ct("hud.waveBossKicker")
      : c.phase === "intermission"
        ? ct("hud.waveInterKicker")
        : c.phase === "idle"
          ? ct("hud.waveIdleKicker")
          : ct("hud.waveKicker");
    this._setText(this.el.waveKicker, kicker);

    const intermission = view.intermission != null
      ? !!view.intermission
      : c.phase === "intermission";
    this._toggle(this.el.wave, "is-intermission", intermission);

    let waveInfo = "";
    if (intermission) {
      const countdown = view.nextWaveIn != null ? view.nextWaveIn : view.waveTimer;
      if (countdown != null && Number(countdown) > 0) {
        waveInfo = ct("hud.nextWaveIn", { s: Math.max(0, Math.ceil(Number(countdown) || 0)) });
      } else {
        waveInfo = ct("hud.intermission");
      }
    } else if (view.enemiesLeft != null || c.enemiesLeft != null) {
      if (view.enemiesLeft != null) c.enemiesLeft = view.enemiesLeft;
      waveInfo = ct("hud.enemiesLeft", {
        n: Math.max(0, Math.round(Number(c.enemiesLeft) || 0)),
      });
    }
    this._setText(this.el.waveInfo, waveInfo);
    const clock = !intermission && view.waveTimer != null && Number(view.waveTimer) > 0
      ? fmtClock(view.waveTimer)
      : "";
    this._setText(this.el.waveClock, clock);

    /* ---------------- boss ---------------- */
    if (Object.prototype.hasOwnProperty.call(view, "boss")) {
      const b = view.boss;
      const changed = b !== c.bossRef ||
        (b && (
          b.hp !== c.bossHp ||
          b.maxHp !== c.bossMaxHp ||
          b.phase !== c.bossPhase ||
          b.name !== c.bossName
        ));
      if (changed) {
        c.bossRef = b;
        c.bossHp = b ? b.hp : null;
        c.bossMaxHp = b ? b.maxHp : null;
        c.bossPhase = b ? b.phase : null;
        c.bossName = b ? b.name : null;
        this._applyBoss(b);
      }
    }

    /* ---------------- score / combo ---------------- */
    if (view.score != null && view.score !== c.scoreRaw) {
      c.scoreRaw = view.score;
      this._setText(this.el.scoreVal, fmtInt(view.score));
    }
    if (view.bestScore != null && view.bestScore !== c.bestRaw) {
      c.bestRaw = view.bestScore;
      this._setText(this.el.best, fmtInt(view.bestScore));
    }
    if (view.kills != null) c.kills = view.kills;
    if (view.headshots != null) c.headshots = view.headshots;
    if (view.accuracy != null) c.accuracy = view.accuracy;

    if (view.combo != null) {
      const combo = Math.max(0, Math.round(Number(view.combo) || 0));
      const prev = c.combo ?? 0;
      if (combo !== prev) {
        c.combo = combo;
        this._toggle(this.el.combo, "is-on", combo > 1);
        this._setText(this.el.comboVal, `×${combo}`);
        if (combo > prev && combo > 1) this._restartAnim(this.el.combo, "is-pop");
      }
    }
    const comboTime = view.comboTime != null ? view.comboTime : view.comboTimer;
    if (comboTime != null) {
      const remaining = clamp(Number(comboTime) || 0, 0, 1);
      this._style(this.el.comboMeter, "transform", `scaleX(${remaining.toFixed(3)})`);
      this._toggle(this.el.combo, "is-fading", remaining < 0.22);
    }

    /* ---------------- weapon / ammo ---------------- */
    const ammoDefined = view.ammo != null || c.ammoDefined;
    if (view.ammo != null) {
      c.ammoDefined = true;
      c.ammoRaw = Number(view.ammo) || 0;
    }
    const ammo = ammoDefined ? Math.max(0, Number(c.ammoRaw) || 0) : 0;
    if (view.reserve != null) c.reserveRaw = view.reserve;
    const reserve = c.reserveRaw != null ? c.reserveRaw : 0;
    if (view.mag != null) c.mag = Math.max(0, Math.round(numberOr(view.mag) ?? 0));
    const reloading = view.reloading != null ? !!view.reloading : !!c.reloading;
    if (view.reloading != null) c.reloading = reloading;

    this._setText(this.el.ammoLabel, this._ammoLabelText());
    this._setText(this.el.ammo, fmtInt(ammo));
    this._setText(this.el.reserve, reserve === Infinity || Number(reserve) < 0 ? "∞" : fmtInt(reserve));
    const empty = ammoDefined && ammo <= 0 && !reloading;
    this._toggle(this.el.ammoBlock, "is-reloading", reloading);
    this._toggle(this.el.ammoBlock, "is-empty", empty);
    this._toggle(this.el.weapons, "is-empty", empty);

    const reloadProgress = clamp(Number(view.reloadProgress) || 0, 0, 1);
    this._style(this.el.reloadFill, "transform", `scaleX(${reloadProgress.toFixed(3)})`);
    this._style(this.el.reloadSweep, "--cw-reload-deg", `${Math.round(reloadProgress * 360)}deg`);
    this._setText(this.el.reloadText, reloading ? ct("hud.reloading") : "");
    this._setHidden(this.el.reloadPrompt, !empty);
    if (empty) this._setText(this.el.reloadPromptText, ct("hud.reload"));

    if (view.weaponName != null) c.weaponNameRaw = view.weaponName;
    if (view.weaponIcon != null) c.weaponIconRaw = view.weaponIcon;
    if (view.weaponId != null) c.weaponId = view.weaponId;
    if (view.weaponIndex != null) c.weaponIndex = Number(view.weaponIndex);
    const currentName = pickText(c.weaponNameRaw, this._lang);
    this._setText(this.el.weaponName, currentName || "—");
    this._setText(this.el.weaponIcon, c.weaponIconRaw != null ? String(c.weaponIconRaw) : "—");
    this._updateWeaponSlots(view);

    /* ---------------- movement / aim / crosshair ---------------- */
    const aiming = view.aiming != null ? !!view.aiming : !!c.aiming;
    if (view.aiming != null) c.aiming = aiming;
    const sprinting = view.sprinting != null ? !!view.sprinting : !!c.sprinting;
    if (view.sprinting != null) c.sprinting = sprinting;
    const crouching = view.crouching != null ? !!view.crouching : !!c.crouching;
    if (view.crouching != null) c.crouching = crouching;

    this._toggle(this.el.crosshair, "is-aim", aiming);
    this._toggle(this.el.crosshair, "is-sprint", sprinting && !aiming);
    this._toggle(this.el.crosshair, "is-crouch", crouching);
    this._toggle(this.el.crosshair, "is-reload", reloading);

    let spread = view.spread;
    if (typeof spread !== "number" || !Number.isFinite(spread)) {
      spread = c.spread != null ? c.spread : (aiming ? 0.12 : sprinting ? 0.58 : 0.28);
    }
    // The contract allows world-space radians (usually < 0.1). Map those to
    // the same 0..1 range as an already-normalised value.
    if (spread > 1) spread /= 0.1;
    spread = clamp(spread, 0, 1);
    if (spread !== c.spread) {
      c.spread = spread;
      this._style(this.el.crosshair, "--spread", spread.toFixed(3));
      this._toggle(this.el.crosshair, "is-wide", spread > 0.66);
    }

    /* ---------------- grenade / dash / flash ---------------- */
    if (view.grenades != null) {
      const grenades = Math.max(0, Math.floor(Number(view.grenades) || 0));
      this._setText(this.el.nadeCount, String(grenades));
      this._toggle(this.el.chipNade, "is-empty", grenades <= 0);
    }
    if (view.dashCd != null) {
      const dashCd = clamp(Number(view.dashCd) || 0, 0, 1);
      c.dashCd = dashCd;
      const ready = dashCd <= 0.02;
      this._toggle(this.el.chipDash, "is-ready", ready);
      this._toggle(this.el.touchDash, "is-cooling", !ready);
      this._setText(this.el.dashText, ct(ready ? "hud.dashReady" : "hud.dash"));
      this._style(this.el.dashMeter, "transform", `scaleX(${(1 - dashCd).toFixed(2)})`);
    }
    if (view.flash != null) {
      const flash = clamp(Number(view.flash) || 0, 0, 1);
      this._style(this.el.flash, "opacity", (Math.round(flash * 100) / 100).toFixed(2));
    }

    if (this._pauseOpen) this._renderPauseStats();
  }

  /** Flash the crosshair hit marker. Gold implies a crit or kill. */
  hitmarker({ crit = false, kill = false, shield = false } = {}) {
    const el = this.el.hitmarker;
    if (!el) return;
    el.classList.remove("is-on", "is-crit", "is-kill", "is-shield");
    void el.offsetWidth;
    if (crit || kill) el.classList.add("is-crit");
    if (kill) el.classList.add("is-kill");
    if (shield) el.classList.add("is-shield");
    el.classList.add("is-on");
  }

  /** Show a directional damage arc around the screen centre. */
  damage(worldPos, camera) {
    if (!worldPos || !camera || !camera.matrixWorldInverse) return;
    const e = camera.matrixWorldInverse.elements;
    const x = Number(worldPos.x) || 0;
    const y = Number(worldPos.y) || 0;
    const z = Number(worldPos.z) || 0;
    const vx = e[0] * x + e[4] * y + e[8] * z + e[12];
    const vz = e[2] * x + e[6] * y + e[10] * z + e[14];
    const angle = Math.atan2(vx, -vz);

    const arc = document.createElement("i");
    arc.className = "cw-dmg";
    arc.style.transform = `rotate(${angle}rad)`;
    const glow = document.createElement("b");
    glow.className = "cw-dmg-arc";
    arc.appendChild(glow);
    this.el.dmgLayer.appendChild(arc);
    const entry = { el: arc, timer: 0 };
    entry.timer = this._later(() => {
      arc.remove();
      const index = this._damageArcs.indexOf(entry);
      if (index >= 0) this._damageArcs.splice(index, 1);
    }, 900);
    this._damageArcs.push(entry);
    while (this._damageArcs.length > 6) {
      const old = this._damageArcs.shift();
      this._cancelTimer(old.timer);
      old.el.remove();
    }
  }

  /** Add a kill-feed line; the feed keeps the five most recent entries. */
  killfeed(text, { icon = "✕", tone = "normal" } = {}) {
    const safeTone = KILL_TONES.has(tone) ? tone : "normal";
    const message = typeof text === "object" && text !== null ? ct(text.key, text.vars || {}) : String(text ?? "");
    const entryEl = document.createElement("div");
    entryEl.className = `cw-kill cw-kill--${safeTone}`;
    const iconEl = document.createElement("span");
    iconEl.className = "cw-kill-icon";
    iconEl.textContent = icon;
    const textEl = document.createElement("span");
    textEl.className = "cw-kill-text";
    textEl.textContent = message;
    entryEl.append(iconEl, textEl);
    this.el.killfeed.prepend(entryEl);

    const entry = { el: entryEl, fadeId: 0, removeId: 0 };
    entry.fadeId = this._later(() => entryEl.classList.add("is-out"), 4000);
    entry.removeId = this._later(() => this._removeKill(entry), 4340);
    this._killEntries.unshift(entry);

    while (this._killEntries.length > 5) {
      this._removeKill(this._killEntries[this._killEntries.length - 1]);
    }
  }

  /** Full-screen wave / boss / clear banner. */
  banner({ kicker = "", title = "", subtitle = "", tone = "normal", duration = 2.6 } = {}) {
    const safeTone = BANNER_TONES.has(tone) ? tone : "normal";
    const el = this.el.banner;
    this._cancelTimer(this._bannerOutTimer);
    this._cancelTimer(this._bannerHideTimer);

    const kickerText = pickText(kicker, this._lang);
    const titleText = pickText(title, this._lang);
    const subtitleText = pickText(subtitle, this._lang);
    this._setText(this.el.bannerKicker, kickerText);
    this._setText(this.el.bannerTitle, titleText);
    this._setText(this.el.bannerSub, subtitleText);
    this._setHidden(this.el.bannerKicker, !kickerText);
    this._setHidden(this.el.bannerTitle, !titleText);
    this._setHidden(this.el.bannerSub, !subtitleText);

    const seal = safeTone === "boss"
      ? ct("seal.boss")
      : safeTone === "clear"
        ? ct("seal.clear")
        : safeTone === "victory" || safeTone === "intermission"
          ? ct("seal.victory")
          : ct("seal.ember");
    this._setText(this.el.bannerSeal, seal);

    el.className = "cw-banner";
    el.hidden = false;
    void el.offsetWidth;
    el.classList.add("is-in", `tone-${safeTone}`);
    this._bannerArgs = { kicker, title, subtitle, tone: safeTone, duration };
    const total = Math.max(0.8, Number(duration) || 2.6);
    this._bannerOutTimer = this._later(() => el.classList.add("is-out"), Math.max(360, total * 1000 - 420));
    this._bannerHideTimer = this._later(() => {
      el.hidden = true;
      el.className = "cw-banner";
    }, total * 1000);
  }

  /** Present three upgrade slips. The overlay stays until hideUpgrade(). */
  showUpgrade(choices, { wave = 1 } = {}) {
    this._releaseTouchInput(false);
    this._upgradeChoices = Array.isArray(choices) ? choices.slice(0, 3) : [];
    this._upgradeWave = Math.max(1, Math.round(Number(wave) || 1));
    this._upgradeOpen = true;
    this._upgradeLocked = false;
    this._pickedUpgradeId = null;
    this._setText(this.el.upgradeKicker, ct("upgrade.kicker"));
    this._setText(this.el.upgradeTitle, ct("upgrade.title"));
    this._setText(this.el.upgradeSub, ct("upgrade.sub"));
    this._setText(this.el.upgradeWave, ct("upgrade.afterWave", { n: this._waveGlyph(this._upgradeWave) }));
    this._setText(this.el.upgradeHint, ct("upgrade.hint"));
    this._renderUpgradeCards();
    this._hideOver();
    this.showPause(false);
    this.el.upgrade.hidden = false;
    this.root.classList.add("is-upgrade");
    this.el.upgrade.classList.remove("is-on");
    void this.el.upgrade.offsetWidth;
    this.el.upgrade.classList.add("is-on");
    this._cancelTimer(this._upgradeFocusTimer);
    this._upgradeFocusTimer = this._later(() => {
      if (this._upgradeOpen) this.el.upgradeCards.querySelector(".cw-upgrade-card")?.focus({ preventScroll: true });
    }, 80);
  }

  /** Dismiss the upgrade overlay. */
  hideUpgrade() {
    this._upgradeOpen = false;
    this._upgradeLocked = false;
    this._pickedUpgradeId = null;
    this._blurWithin(this.el.upgrade);
    this.el.upgrade.hidden = true;
    this.el.upgrade.classList.remove("is-on");
    this.root.classList.remove("is-upgrade");
    this._cancelTimer(this._upgradeFocusTimer);
    this._upgradeChoices = null;
    this.el.upgradeCards.replaceChildren();
  }

  /** Show / hide the pause panel and the `combat-paused` body class. */
  showPause(show) {
    const on = !!show;
    this._pauseOpen = on;
    this.el.pause.hidden = !on;
    document.body.classList.toggle("combat-paused", on);
    this.root.classList.toggle("is-paused", on);
    if (on) {
      this._releaseTouchInput(false);
      this._renderPauseStats();
      this.el.pause.classList.remove("is-on");
      void this.el.pause.offsetWidth;
      this.el.pause.classList.add("is-on");
      this._later(() => {
        if (this._pauseOpen) this.el.resumeBtn.focus?.({ preventScroll: true });
      }, 60);
    } else {
      this._blurWithin(this.el.pause);
      this.el.pause.classList.remove("is-on");
    }
  }

  /** Show the death summary. */
  showGameOver(stats, { highScore = 0, newBest = false } = {}) {
    this._showOver("gameover", stats, { highScore, newBest });
  }

  /** Show the victory summary. */
  showVictory(stats, { highScore = 0, newBest = false } = {}) {
    this._showOver("victory", stats, { highScore, newBest });
  }

  /** Hide a game-over/victory summary without firing its callbacks. */
  hideGameOver() { this._hideOver(); }

  /** Hide a victory summary without firing its callbacks. */
  hideVictory() { this._hideOver(); }

  /** Show a contextual interaction prompt. Empty / null hides it. */
  showPrompt(text) {
    if (text == null || text === "") {
      this.el.prompt.hidden = true;
      return;
    }
    const message = typeof text === "object" && text !== null ? ct(text.key, text.vars || {}) : String(text);
    this._setText(this.el.promptText, message);
    this.el.prompt.hidden = false;
    this.el.prompt.classList.remove("is-on");
    void this.el.prompt.offsetWidth;
    this.el.prompt.classList.add("is-on");
  }

  /** Replace the single toast line. */
  toast(text, seconds = 2.4) {
    const message = typeof text === "object" && text !== null ? ct(text.key, text.vars || {}) : String(text ?? "");
    const el = this.el.toast;
    this._cancelTimer(this._toastTimer);
    this._setText(el, message);
    el.hidden = false;
    el.classList.remove("is-on");
    void el.offsetWidth;
    el.classList.add("is-on");
    this._toastTimer = this._later(() => {
      el.classList.remove("is-on");
      el.hidden = true;
    }, Math.max(0.6, Number(seconds) || 2.4) * 1000);
  }

  /** Set or clear the boss bar. Accepts {name,hp,maxHp,phase}. */
  setBoss(boss) {
    if (!boss) {
      this._boss = null;
      this._bossSignature = "";
      this._setHidden(this.el.bossbar, true);
      return;
    }
    this._applyBoss(boss);
  }

  /** Add a pooled floating damage number at a world-space position. */
  addFloatingText(worldPos, text, opts = {}) {
    if (!worldPos) return;
    const now = performance.now();
    let item = this._floats.find((f) => !f.active);
    if (!item && this._floats.length < 24) {
      const el = document.createElement("div");
      el.className = "cw-float";
      el.hidden = true;
      const inner = document.createElement("span");
      inner.className = "cw-float-inner";
      el.appendChild(inner);
      this.el.floating.appendChild(el);
      item = { el, inner, active: false, until: 0, x: 0, y: 0, z: 0, placed: false };
      this._floats.push(item);
    }
    if (!item) {
      // Pool exhausted: recycle the oldest active label.
      item = this._floats.reduce((a, b) => (a.until <= b.until ? a : b));
    }

    const message = typeof text === "object" && text !== null ? ct(text.key, text.vars || {}) : String(text ?? "");
    let cls = "cw-float";
    if (opts.crit || opts.tone === "crit") cls += " is-crit";
    if (opts.headshot || opts.tone === "headshot") cls += " is-headshot";
    if (opts.kill || opts.tone === "kill") cls += " is-kill";
    if (opts.heal || opts.tone === "heal") cls += " is-heal";
    if (opts.armor || opts.tone === "armor") cls += " is-armor";
    item.el.className = cls;
    item.el.hidden = false;
    item.el.classList.remove("is-placed", "is-on");
    item.inner.textContent = message;
    const tint = opts.color === "gold"
      ? "var(--cw-brass)"
      : opts.color === "cream"
        ? "var(--cw-paper)"
        : opts.color;
    item.inner.style.color = tint ? String(tint) : "";
    item.inner.style.setProperty("--cw-float-dx", `${Math.round((Math.random() * 2 - 1) * 12)}px`);
    if (opts.scale) item.inner.style.setProperty("--cw-float-scale", String(opts.scale));
    else item.inner.style.removeProperty("--cw-float-scale");

    item.x = Number(worldPos.x) || 0;
    item.y = Number(worldPos.y) || 0;
    item.z = Number(worldPos.z) || 0;
    item.until = now + (opts.life != null ? Math.max(0.2, Number(opts.life) || 0.95) * 1000 : 950);
    item.active = true;
    item.placed = false;
    void item.el.offsetWidth;
    item.el.classList.add("is-on");
  }

  /** Project active floating labels for this frame. Cheap DOM transforms only. */
  updateFloating(camera) {
    if (!camera || !camera.matrixWorldInverse || !camera.projectionMatrix || !this._floats.length) return;
    const now = performance.now();
    const w = window.innerWidth;
    const h = window.innerHeight;
    const viewM = camera.matrixWorldInverse.elements;
    const projM = camera.projectionMatrix.elements;

    for (const item of this._floats) {
      if (!item.active) continue;
      if (now > item.until) {
        item.active = false;
        item.el.hidden = true;
        item.el.classList.remove("is-placed", "is-on");
        continue;
      }
      const x = item.x;
      const y = item.y;
      const z = item.z;
      const vx = viewM[0] * x + viewM[4] * y + viewM[8] * z + viewM[12];
      const vy = viewM[1] * x + viewM[5] * y + viewM[9] * z + viewM[13];
      const vz = viewM[2] * x + viewM[6] * y + viewM[10] * z + viewM[14];
      const vw = viewM[3] * x + viewM[7] * y + viewM[11] * z + viewM[15];

      const cx = projM[0] * vx + projM[4] * vy + projM[8] * vz + projM[12] * vw;
      const cy = projM[1] * vx + projM[5] * vy + projM[9] * vz + projM[13] * vw;
      const cw = projM[3] * vx + projM[7] * vy + projM[11] * vz + projM[15] * vw;
      if (cw <= 0.0001) {
        item.el.classList.remove("is-placed");
        continue;
      }
      const sx = (cx / cw * 0.5 + 0.5) * w;
      const sy = (-cy / cw * 0.5 + 0.5) * h;
      if (sx < -80 || sx > w + 80 || sy < -80 || sy > h + 80) {
        item.el.classList.remove("is-placed");
        continue;
      }
      this._style(item.el, "transform", `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0)`);
      if (!item.placed) {
        item.placed = true;
        item.el.classList.add("is-placed");
      }
    }
  }

  /** Enable/disable the right-side touch controls. */
  setTouchMode(on) {
    const next = !!on;
    const changed = next !== this._touchMode;
    this._touchMode = next;
    this.root.classList.toggle("is-touch", this._touchMode);
    document.body.classList.toggle("combat-touch", this._touchMode);
    if (!this._touchMode) this._releaseTouchInput(true);
    if (changed) {
      this._buildIntroControls();
      this._applyStaticText();
    }
  }

  /** Remove the UI, listeners, timers and body classes. */
  dispose() {
    if (this._disposed) return;
    this._releaseTouchInput(false);
    this._disposed = true;
    document.removeEventListener("keydown", this._onKeyDownBound);
    this._clearTimers();
    cancelAnimationFrame(this._introRaf);
    for (const item of this._floats) {
      item.active = false;
      item.el.remove();
    }
    this._floats.length = 0;
    this._clearKillfeed();
    this._damageArcs.length = 0;
    this.root.remove();
    document.body.classList.remove("combat-mode", "combat-intro", "combat-paused", "combat-touch", "combat-over");
  }

  /* ================================================================== */
  /* Construction / binding                                              */
  /* ================================================================== */

  _buildIntroControls() {
    this.el.controls.replaceChildren();
    const rows = this._touchMode ? INTRO_TOUCH_CONTROLS : INTRO_CONTROLS;
    for (const [keyKey, labelKey] of rows) {
      const row = document.createElement("div");
      row.className = "cw-control";
      const kbd = document.createElement("kbd");
      kbd.className = "cw-kbd";
      kbd.dataset.key = keyKey;
      const label = document.createElement("span");
      label.dataset.label = labelKey;
      row.append(kbd, label);
      this.el.controls.appendChild(row);
    }
  }

  _buildWeaponSlots() {
    this.el.slipRow.replaceChildren();
    this._slips = [];
    for (let i = 0; i < 4; i++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cw-slip";
      btn.dataset.index = String(i);
      btn.innerHTML =
        `<span class="cw-slip-key">${i + 1}</span>` +
        `<span class="cw-slip-icon"></span>` +
        `<span class="cw-slip-name"></span>` +
        `<span class="cw-slip-live" aria-hidden="true"></span>`;
      btn.addEventListener("click", () => this.cb.onSelectWeapon?.(i));
      this.el.slipRow.appendChild(btn);
      this._slips.push({
        el: btn,
        icon: btn.querySelector(".cw-slip-icon"),
        name: btn.querySelector(".cw-slip-name"),
        cacheIcon: null,
        cacheName: null,
        cacheActive: null,
      });
    }
  }

  _bindEvents() {
    this.el.startBtn.addEventListener("click", () => {
      if (!this._introOpen) return;
      this.hideIntro();
      this.cb.onStart?.();
    });
    this.el.langBtn.addEventListener("click", () => {
      const next = this._lang === "zh" ? "en" : "zh";
      this.setLang(next);
      this.cb.onLangChange?.(next);
    });
    // Intro Enter/Space starts the run at the game-loop level. Keep those
    // keys local when the language switch itself has focus.
    this.el.langBtn.addEventListener("keydown", (event) => {
      if (event.code !== "Enter" && event.code !== "Space") return;
      event.preventDefault();
      event.stopPropagation();
      this.el.langBtn.click();
    });
    this.el.resumeBtn.addEventListener("click", () => {
      if (!this._pauseOpen) return;
      this.showPause(false);
      this.cb.onResume?.();
    });
    this.el.pauseRestartBtn.addEventListener("click", () => {
      if (!this._pauseOpen) return;
      this.showPause(false);
      this.cb.onRestart?.();
    });
    this.el.pauseExitBtn.addEventListener("click", () => {
      if (!this._pauseOpen) return;
      this.showPause(false);
      this.cb.onExit?.();
    });
    // Enter/Space are also the game loop's resume keys. If a pause button is
    // focused, activate that button instead of quietly resuming.
    for (const button of [this.el.resumeBtn, this.el.pauseRestartBtn, this.el.pauseExitBtn]) {
      button.addEventListener("keydown", (event) => {
        if (event.code !== "Enter" && event.code !== "Space") return;
        event.preventDefault();
        event.stopPropagation();
        button.click();
      });
    }
    this.el.overRestart.addEventListener("click", () => {
      if (!this._overOpen) return;
      this._hideOver();
      this.cb.onRestart?.();
    });
    this.el.overExit.addEventListener("click", () => {
      if (!this._overOpen) return;
      this._hideOver();
      this.cb.onExit?.();
    });

    this._onKeyDownBound = (event) => this._onKeyDown(event);
    document.addEventListener("keydown", this._onKeyDownBound);

    this._bindTouch();
  }

  _bindTouch() {
    const fire = this.el.touchFire;
    fire.addEventListener("pointerdown", (event) => {
      if (event.button != null && event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      try { fire.setPointerCapture?.(event.pointerId); } catch { /* synthetic pointers */ }
      this._setTouchFire(true);
    });
    const stopFire = (event) => {
      event?.preventDefault?.();
      event?.stopPropagation?.();
      this._setTouchFire(false);
    };
    fire.addEventListener("pointerup", stopFire);
    fire.addEventListener("pointercancel", stopFire);
    fire.addEventListener("lostpointercapture", () => this._setTouchFire(false));
    fire.addEventListener("contextmenu", (event) => event.preventDefault());

    this.el.touchAim.addEventListener("click", (event) => {
      event.stopPropagation();
      this._setTouchAim(!this.touchState.aim);
    });
    this.el.touchReload.addEventListener("click", () => {
      this._pulseTouch(this.el.touchReload);
      this._emitTouch("reload");
      this._synthKey("KeyR", "r");
    });
    this.el.touchGrenade.addEventListener("click", () => {
      this._pulseTouch(this.el.touchGrenade);
      this._emitTouch("grenade");
      this._synthKey("KeyG", "g");
    });
    this.el.touchDash.addEventListener("click", () => {
      this._pulseTouch(this.el.touchDash);
      this._emitTouch("dash");
      this._synthKey("KeyQ", "q");
    });
    this.el.touchWeapon.addEventListener("click", () => {
      this._pulseTouch(this.el.touchWeapon);
      this._emitTouch("weapon");
      this._synthKey("KeyF", "f");
    });
    this.el.touchPause.addEventListener("click", () => {
      this._emitTouch("pause");
      if (this.cb.onPause) this.cb.onPause();
      else this.showPause(true);
    });
    this.el.touch.addEventListener("contextmenu", (event) => event.preventDefault());
    this.el.touch.addEventListener("pointerdown", (event) => event.stopPropagation());
  }

  _onKeyDown(event) {
    if (!this._upgradeOpen || this._upgradeLocked) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
    let index = -1;
    if (event.key === "1" || event.code === "Digit1" || event.code === "Numpad1") index = 0;
    else if (event.key === "2" || event.code === "Digit2" || event.code === "Numpad2") index = 1;
    else if (event.key === "3" || event.code === "Digit3" || event.code === "Numpad3") index = 2;

    // Enter / Space on a focused card should pick that card, not silently fall
    // through to the combat mode's default first choice.
    if (index < 0 && (event.code === "Space" || event.code === "Enter")) {
      const focused = document.activeElement?.closest?.(".cw-upgrade-card");
      if (focused && this.el.upgradeCards.contains(focused)) {
        event.preventDefault();
        event.stopPropagation();
        this._chooseUpgrade(Number(focused.dataset.index));
      }
      return;
    }
    if (index < 0) return;
    event.preventDefault();
    // The main loop also maps 1/2/3 while an upgrade is open. Stop the event
    // here so a pick cannot resolve twice (or fall through to weapon select).
    event.stopPropagation();
    this._chooseUpgrade(index);
  }

  /* ================================================================== */
  /* Static text                                                         */
  /* ================================================================== */

  _applyStaticText() {
    const el = this.el;
    el.intro.setAttribute("aria-label", ct("intro.aria"));
    el.upgrade.setAttribute("aria-label", ct("upgrade.aria"));
    el.pause.setAttribute("aria-label", ct("pause.aria"));
    el.over.setAttribute("aria-label", ct("over.aria"));
    el.bossbar.setAttribute("aria-label", ct("boss.aria"));
    el.health.setAttribute("aria-label", ct("hud.health"));
    el.weapons.setAttribute("aria-label", ct("hud.weapons"));
    el.score.setAttribute("aria-label", ct("hud.score"));
    el.touch.setAttribute("aria-label", ct("touch.aria"));

    /* intro */
    this._setText(el.introBrandMark, ct("seal.bamboo"));
    this._setText(el.introKicker, ct("intro.kicker"));
    this._setText(el.introMode, ct("intro.mode"));
    this._setText(el.langBtn, ct("intro.lang"));
    el.langBtn.setAttribute("aria-label", ct("intro.langLabel"));
    this._setText(el.introStamp, ct("seal.year"));
    this._setText(el.introTitle, ct("intro.title"));
    this._setText(el.introLatin, ct("intro.titleLatin"));
    this._setText(el.introBlurb, ct("intro.blurb"));
    this._setText(el.introHsLabel, ct("intro.highScore"));
    this._setText(el.introBwLabel, ct("intro.bestWave"));
    this._setText(el.controlsTitle, ct("intro.controls"));
    this._setText(el.controlsSeal, ct("seal.manual"));
    this._setText(el.startText, ct("intro.start"));
    this._setText(el.startHint, ct("intro.startHint"));
    this._setText(el.introFoot, ct("intro.footer"));
    this._setText(el.introVertical, ct("intro.vertical"));
    for (const node of el.controls.querySelectorAll("[data-key]")) {
      this._setText(node, ct(node.dataset.key));
    }
    for (const node of el.controls.querySelectorAll("[data-label]")) {
      this._setText(node, ct(node.dataset.label));
    }

    /* HUD labels */
    this._setText(el.scoreLabel, ct("hud.score"));
    this._setText(el.bestLabel, ct("hud.best"));
    this._setText(el.comboLabel, ct("hud.combo"));
    this._setText(el.wavePrefix, ct("hud.wavePrefix"));
    this._setText(el.waveSuffix, ct("hud.waveSuffix"));
    this._setText(el.hpLabel, ct("hud.health"));
    this._setText(el.armorLabel, ct("hud.armor"));
    this._setText(el.sealGuard, ct("seal.guard"));
    this._setText(el.ammoLabel, this._ammoLabelText());
    this._setText(el.reloadKey, ct("key.reload"));
    this._setText(el.reloadPromptText, ct("hud.reload"));
    this._setText(el.nadeText, ct("hud.grenade"));
    this._setText(el.lowText, ct("hud.lowHealth"));
    this._setText(el.dashText, ct(this._c.dashCd == null || this._c.dashCd <= 0.02 ? "hud.dashReady" : "hud.dash"));
    this._toggle(el.chipDash, "is-ready", this._c.dashCd == null || this._c.dashCd <= 0.02);
    this._setText(el.bossSeal, ct("seal.boss"));
    this._setText(el.pauseSeal, ct("seal.pause"));
    for (const node of el.health.querySelectorAll("[data-glyph]")) {
      this._setText(node, ct(node.dataset.glyph));
    }

    /* pause */
    this._setText(el.pauseKicker, ct("pause.kicker"));
    this._setText(el.pauseTitle, ct("pause.title"));
    this._setText(el.pauseSub, ct("pause.sub"));
    this._setText(el.pauseWaveLabel, ct("pause.wave"));
    this._setText(el.pauseScoreLabel, ct("pause.score"));
    this._setText(el.resumeBtn, ct("pause.resume"));
    this._setText(el.pauseRestartBtn, ct("pause.restart"));
    this._setText(el.pauseExitBtn, ct("pause.exit"));
    this._setText(el.pauseHint, ct("pause.hint"));

    /* game over / victory */
    for (const key of ["wave", "kills", "headshots", "accuracy", "score", "best"]) {
      this._setText(el.statLabels[key], ct(`over.${key}`));
    }
    this._setText(el.overRestart, ct("over.restart"));
    this._setText(el.overExit, ct("over.exit"));
    this._setText(el.newBest, ct("over.newBest"));

    /* upgrade */
    this._setText(el.upgradeKicker, ct("upgrade.kicker"));
    this._setText(el.upgradeTitle, ct("upgrade.title"));
    this._setText(el.upgradeSub, ct("upgrade.sub"));
    this._setText(el.upgradeHint, ct("upgrade.hint"));

    /* touch */
    this._setText(el.touchPauseLabel, ct("touch.pause"));
    this._setText(el.touchGrenadeLabel, ct("touch.grenade"));
    this._setText(el.touchDashLabel, ct("touch.dash"));
    this._setText(el.touchWeaponLabel, ct("touch.weapon"));
    this._setText(el.touchReloadLabel, ct("touch.reload"));
    this._setText(el.touchAimLabel, ct("touch.aim"));
    this._setText(el.touchFireLabel, ct("touch.fire"));
    el.touchPause.setAttribute("aria-label", ct("touch.pauseAria"));
    el.touchGrenade.setAttribute("aria-label", ct("touch.grenadeAria"));
    el.touchDash.setAttribute("aria-label", ct("touch.dashAria"));
    el.touchWeapon.setAttribute("aria-label", ct("touch.weaponAria"));
    el.touchReload.setAttribute("aria-label", ct("touch.reloadAria"));
    el.touchAim.setAttribute("aria-label", ct("touch.aimAria"));
    el.touchFire.setAttribute("aria-label", ct("touch.fireAria"));
  }

  _renderIntroStats() {
    this._setText(this.el.introHs, fmtInt(this._introHighScore));
    this._setText(this.el.introBw, this._waveGlyph(this._introBestWave));
  }

  _renderPauseStats() {
    this._setText(this.el.pauseWave, this._waveGlyph(this._c.wave));
    this._setText(this.el.pauseScore, fmtInt(this._c.scoreRaw));
  }

  _waveGlyph(wave) {
    const n = Math.round(Number(wave) || 0);
    if (n <= 0) return "—";
    if (this._lang === "zh" && n >= 1 && n <= 9) return CN_NUMERALS[n];
    return String(n);
  }

  _ammoLabelText() {
    const mag = Number(this._c.mag) || 0;
    return mag > 0 ? `${ct("hud.ammo")} · ${mag}` : ct("hud.ammo");
  }

  _renderWaveNumber(wave) {
    this._setText(this.el.waveNumber, this._waveGlyph(wave));
  }

  /* ================================================================== */
  /* Sub-systems                                                         */
  /* ================================================================== */

  _updateWeaponSlots(view) {
    const c = this._c;
    const list = Array.isArray(view.weapons) ? view.weapons : null;
    if (list) c.weaponsRef = view.weapons;
    const currentIndex = c.weaponIndex;
    const currentId = c.weaponId;

    for (let i = 0; i < this._slips.length; i++) {
      const slot = this._slips[i];
      const data = list ? list[i] : null;
      this._setHidden(slot.el, list ? !data : false);
      if (list && !data) continue;

      const nameRaw = data ? data.name : (i === currentIndex ? c.weaponNameRaw : null);
      const iconRaw = data ? data.icon : (i === currentIndex ? c.weaponIconRaw : null);
      const name = pickText(nameRaw, this._lang);
      const icon = iconRaw != null ? String(iconRaw) : "";
      let active;
      if (data && data.active != null) active = !!data.active;
      else if (currentId != null && data && data.id != null) active = data.id === currentId;
      else active = currentIndex != null ? i === currentIndex : false;

      if (slot.cacheIcon !== icon) {
        slot.cacheIcon = icon;
        this._setText(slot.icon, icon || "—");
      }
      if (slot.cacheName !== name) {
        slot.cacheName = name;
        this._setText(slot.name, name || "—");
      }
      if (slot.cacheActive !== active) {
        slot.cacheActive = active;
        slot.el.classList.toggle("is-active", active);
        slot.el.setAttribute("aria-pressed", active ? "true" : "false");
      }
      const label = name ? `${i + 1} · ${name}` : `${i + 1}`;
      if (slot.el.getAttribute("aria-label") !== label) slot.el.setAttribute("aria-label", label);
    }
  }

  _applyBoss(boss, force = false) {
    if (!boss) {
      this._boss = null;
      this._bossSignature = "";
      this._setHidden(this.el.bossbar, true);
      return;
    }
    const maxHpValue = numberOr(boss.maxHp);
    const hpValue = numberOr(boss.hp);
    const maxHp = Math.max(1, maxHpValue ?? hpValue ?? 1);
    const hp = clamp(hpValue ?? 0, 0, maxHp);
    const ratio = hp / maxHp;
    const phase = Math.max(1, Math.round(numberOr(boss.phase) ?? 1));
    const name = pickText(boss.name, this._lang) || ct("boss.defaultName");
    const signature = `${name}|${hp}|${maxHp}|${phase}|${this._lang}`;
    if (!force && signature === this._bossSignature) return;
    this._bossSignature = signature;
    let phaseLabel;
    if (hp <= 0) {
      phaseLabel = ct("boss.slain");
    } else {
      const phaseName = phase <= 1 ? ct("boss.phase1") : phase === 2 ? ct("boss.phase2") : ct("boss.phase3");
      phaseLabel = ct("boss.phaseLabel", { n: this._waveGlyph(phase), name: phaseName });
    }

    this._setHidden(this.el.bossbar, false);
    this._setText(this.el.bossName, name);
    this._setText(this.el.bossPhase, phaseLabel);
    this._setText(this.el.bossSeal, ct("seal.boss"));
    this._style(this.el.bossFill, "transform", `scaleX(${ratio.toFixed(4)})`);
    this._toggle(this.el.bossbar, "is-slain", hp <= 0);

    if (!force && this._bossPhaseShown != null && this._bossPhaseShown !== phase) {
      this._restartAnim(this.el.bossbar, "is-shift");
    }
    this._bossPhaseShown = phase;
    this._boss = boss;
  }

  _renderOverSeal(kind) {
    this._setText(this.el.overSeal, ct(kind === "victory" ? "seal.victory" : "seal.over"));
  }

  _renderOverText() {
    if (!this._lastOver) return;
    const victory = this._lastOver.kind === "victory";
    this._renderOverSeal(victory ? "victory" : "gameover");
    this._setText(this.el.overKicker, ct(victory ? "over.victoryKicker" : "over.kicker"));
    this._setText(this.el.overTitle, ct(victory ? "over.victoryTitle" : "over.title"));
    this._setText(this.el.overSub, ct(victory ? "over.victorySub" : "over.sub"));
    this._setText(this.el.overFoot, ct(victory ? "over.victoryFoot" : "over.foot"));
    this._setText(this.el.overRestart, ct("over.restart"));
    this._setText(this.el.overExit, ct("over.exit"));
    this._setText(this.el.newBest, ct("over.newBest"));
  }

  _showOver(kind, stats, { highScore = 0, newBest = false } = {}) {
    const victory = kind === "victory";
    this._lastOver = {
      kind: victory ? "victory" : "gameover",
      stats: stats && typeof stats === "object" ? stats : {},
      highScore: Number(highScore) || 0,
      newBest: !!newBest,
    };
    this.hideUpgrade();
    this.showPause(false);
    this._releaseTouchInput(false);
    this._overOpen = true;
    this.el.over.hidden = false;
    this.el.over.classList.toggle("is-victory", victory);
    this.el.over.classList.remove("is-on");
    this.root.classList.add("is-over");
    this._renderOverText();
    this._renderOverStats(true);
    void this.el.over.offsetWidth;
    this.el.over.classList.add("is-on");
    this._later(() => {
      if (this._overOpen) this.el.overRestart.focus?.({ preventScroll: true });
    }, 100);
  }

  _hideOver() {
    this._overOpen = false;
    this._blurWithin(this.el.over);
    this.el.over.hidden = true;
    this.el.over.classList.remove("is-on");
    this.root.classList.remove("is-over");
  }

  _renderOverStats(force = false) {
    if (!this._lastOver) return;
    const { stats, highScore, newBest } = this._lastOver;
    const wave = stats.wave != null ? stats.wave : this._c.wave;
    const kills = stats.kills != null ? stats.kills : this._c.kills;
    const headshots = stats.headshots != null ? stats.headshots : this._c.headshots;
    const accuracy = stats.accuracy != null ? stats.accuracy : this._c.accuracy;
    const score = stats.score != null ? stats.score : this._c.scoreRaw;
    const best = highScore || stats.bestScore || stats.highScore || this._c.bestRaw || 0;
    this._setText(this.el.statValues.wave, fmtInt(wave));
    this._setText(this.el.statValues.kills, fmtInt(kills));
    this._setText(this.el.statValues.headshots, fmtInt(headshots));
    this._setText(this.el.statValues.accuracy, fmtAccuracy(accuracy));
    this._setText(this.el.statValues.score, fmtInt(score));
    this._setText(this.el.statValues.best, fmtInt(best));
    this._setHidden(this.el.newBest, !newBest);
    if (force) {
      this._setText(this.el.statLabels.wave, ct("over.wave"));
      this._setText(this.el.statLabels.kills, ct("over.kills"));
      this._setText(this.el.statLabels.headshots, ct("over.headshots"));
      this._setText(this.el.statLabels.accuracy, ct("over.accuracy"));
      this._setText(this.el.statLabels.score, ct("over.score"));
      this._setText(this.el.statLabels.best, ct("over.best"));
    }
  }

  _renderUpgradeCards() {
    const cards = this.el.upgradeCards;
    cards.replaceChildren();
    const choices = this._upgradeChoices || [];
    for (let i = 0; i < choices.length; i++) {
      const choice = choices[i] || {};
      const rarity = RARITIES.has(choice.rarity) ? choice.rarity : "common";
      const card = document.createElement("button");
      card.type = "button";
      card.className = `cw-upgrade-card cw-rarity-${rarity}`;
      card.dataset.index = String(i);
      const picked = this._pickedUpgradeId != null && choice.id === this._pickedUpgradeId;
      const dim = this._upgradeLocked && !picked;
      if (picked) card.classList.add("is-picked");
      if (dim) card.classList.add("is-dim");
      card.disabled = dim;
      const name = pickText(choice.name, this._lang) || "—";
      const desc = pickText(choice.desc, this._lang) || "";
      const icon = pickText(choice.icon, this._lang) || ct("upgrade.defaultIcon");
      const level = Math.max(0, Math.round(Number(choice.level ?? choice.owned ?? 0) || 0));

      const kbd = document.createElement("span");
      kbd.className = "cw-upcard-key";
      kbd.textContent = String(i + 1);

      const rarityTag = document.createElement("span");
      rarityTag.className = "cw-upcard-rarity";
      rarityTag.textContent = ct(`upgrade.rarity.${rarity}`);

      const iconEl = document.createElement("span");
      iconEl.className = "cw-upcard-icon";
      iconEl.textContent = icon;

      const nameEl = document.createElement("span");
      nameEl.className = "cw-upcard-name";
      nameEl.textContent = name;

      const descEl = document.createElement("span");
      descEl.className = "cw-upcard-desc";
      descEl.textContent = desc;

      const levelEl = document.createElement("span");
      levelEl.className = "cw-upcard-level";
      levelEl.textContent = level > 0 ? ct("upgrade.level", { n: level }) : ct("upgrade.unowned");

      const pickedEl = document.createElement("span");
      pickedEl.className = "cw-upcard-picked";
      pickedEl.textContent = picked ? ct("upgrade.selected") : "";

      card.append(kbd, rarityTag, iconEl, nameEl, descEl, levelEl, pickedEl);
      card.setAttribute("aria-label", `${name}. ${desc}`);
      card.addEventListener("click", () => this._chooseUpgrade(i));
      cards.appendChild(card);
    }
    this._setText(this.el.upgradeHint, ct("upgrade.hint"));
  }

  _chooseUpgrade(index) {
    if (!this._upgradeOpen || this._upgradeLocked) return;
    const choice = this._upgradeChoices?.[index];
    if (!choice) return;
    this._upgradeLocked = true;
    this._pickedUpgradeId = choice.id;
    this._renderUpgradeCards();
    this.cb.onPickUpgrade?.(choice.id);
  }

  _hideTransient() {
    this._cancelTimer(this._toastTimer);
    this.el.toast.hidden = true;
    this.el.toast.classList.remove("is-on");
    this.el.prompt.hidden = true;
    this.el.prompt.classList.remove("is-on");
  }

  _clearKillfeed() {
    for (const entry of this._killEntries) {
      this._cancelTimer(entry.fadeId);
      this._cancelTimer(entry.removeId);
      entry.el.remove();
    }
    this._killEntries.length = 0;
  }

  _removeKill(entry) {
    this._cancelTimer(entry.fadeId);
    this._cancelTimer(entry.removeId);
    entry.el.remove();
    const index = this._killEntries.indexOf(entry);
    if (index >= 0) this._killEntries.splice(index, 1);
  }

  _clearFloats() {
    for (const item of this._floats) {
      item.active = false;
      item.el.hidden = true;
      item.el.classList.remove("is-placed", "is-on");
    }
  }

  _clearDamageArcs() {
    for (const entry of this._damageArcs) {
      this._cancelTimer(entry.timer);
      entry.el.remove();
    }
    this._damageArcs.length = 0;
  }

  /* ================================================================== */
  /* Touch input plumbing                                                */
  /* ================================================================== */

  _setTouchFire(down) {
    const on = !!down;
    if (this.touchState.fire === on) return;
    this.touchState.fire = on;
    this._toggle(this.el.touchFire, "is-down", on);
    this.el.touchFire.setAttribute("aria-pressed", on ? "true" : "false");
    this._emitTouch("fire", on);
    this._synthMouse(0, on);
  }

  _setTouchAim(on) {
    const next = !!on;
    if (this.touchState.aim === next) return;
    this.touchState.aim = next;
    this._toggle(this.el.touchAim, "is-active", next);
    this.el.touchAim.setAttribute("aria-pressed", next ? "true" : "false");
    this._emitTouch("aim", next);
    this._synthMouse(2, next);
  }

  _releaseTouchInput(emit) {
    if (this.touchState.fire) {
      this.touchState.fire = false;
      this._toggle(this.el.touchFire, "is-down", false);
      this.el.touchFire.setAttribute("aria-pressed", "false");
      if (emit !== false) this._emitTouch("fire", false);
      this._synthMouse(0, false);
    }
    if (this.touchState.aim) {
      this.touchState.aim = false;
      this._toggle(this.el.touchAim, "is-active", false);
      this.el.touchAim.setAttribute("aria-pressed", "false");
      if (emit !== false) this._emitTouch("aim", false);
      this._synthMouse(2, false);
    }
  }

  _emitTouch(action, active) {
    const detail = active === undefined ? { action } : { action, active: !!active };
    try {
      this.root.dispatchEvent(new CustomEvent("combat-touch-action", {
        detail,
        bubbles: true,
        composed: true,
      }));
    } catch {
      /* CustomEvent is universally available in supported browsers. */
    }
  }

  _synthMouse(button, down) {
    if (typeof MouseEvent === "undefined") return;
    const target = document.getElementById("app") || document.body;
    if (!target) return;
    const buttons = down ? (button === 0 ? 1 : 2) : 0;
    target.dispatchEvent(new MouseEvent(down ? "mousedown" : "mouseup", {
      button,
      buttons,
      bubbles: true,
      cancelable: true,
      view: window,
    }));
  }

  _synthKey(code, key) {
    if (typeof KeyboardEvent === "undefined") return;
    const down = new KeyboardEvent("keydown", {
      code,
      key,
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(down);
    this._later(() => {
      document.dispatchEvent(new KeyboardEvent("keyup", {
        code,
        key,
        bubbles: true,
        cancelable: true,
      }));
    }, 90);
  }

  _synthWheel() {
    if (typeof WheelEvent === "undefined") return;
    const target = document.getElementById("app") || document.body;
    target?.dispatchEvent(new WheelEvent("wheel", {
      deltaY: 120,
      bubbles: true,
      cancelable: true,
    }));
  }

  _pulseTouch(el) {
    this._restartAnim(el, "is-fire");
    this._cancelTimer(el.__cwPulseTimer);
    el.__cwPulseTimer = this._later(() => el.classList.remove("is-fire"), 180);
  }

  /* ================================================================== */
  /* Utilities                                                           */
  /* ================================================================== */

  _blurWithin(container) {
    const active = document.activeElement;
    if (container && active && active !== document.body && container.contains(active)) {
      active.blur?.();
    }
  }

  _setText(el, value) {
    if (!el) return;
    const text = value == null ? "" : String(value);
    if (el.textContent !== text) el.textContent = text;
  }

  _setHidden(el, hidden) {
    if (!el || el.hidden === !!hidden) return;
    el.hidden = !!hidden;
  }

  _toggle(el, className, on) {
    if (!el) return;
    if (el.classList.contains(className) !== !!on) el.classList.toggle(className, !!on);
  }

  _style(el, property, value) {
    if (!el) return;
    if (!el.__cwStyleCache) el.__cwStyleCache = Object.create(null);
    const cache = el.__cwStyleCache;
    if (cache[property] === value) return;
    cache[property] = value;
    if (property.startsWith("--")) el.style.setProperty(property, value);
    else el.style[property] = value;
  }

  _restartAnim(el, className) {
    if (!el) return;
    el.classList.remove(className);
    void el.offsetWidth;
    el.classList.add(className);
  }

  _later(fn, ms) {
    const id = setTimeout(() => {
      this._timers.delete(id);
      if (!this._disposed) fn();
    }, ms);
    this._timers.add(id);
    return id;
  }

  _cancelTimer(id) {
    if (!id) return;
    clearTimeout(id);
    this._timers.delete(id);
  }

  _clearTimers() {
    for (const id of this._timers) clearTimeout(id);
    this._timers.clear();
  }
}
