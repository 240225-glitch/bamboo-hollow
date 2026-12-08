/**
 * Ember Watch / 岁火守卫 — combat-mode localisation.
 *
 * This dictionary is deliberately self-contained: the walking simulation has
 * its own `src/i18n.js`, and the two modes can be switched independently.
 * Add new player-facing copy here, never inline in ui.js.
 */

export const COMBAT_STRINGS = {
  zh: {
    /* ---- intro ------------------------------------------------------- */
    "intro.kicker": "竹影秘境 · 夜战",
    "intro.mode": "无尽夜战",
    "intro.aria": "岁火守卫夜战介绍",
    "intro.lang": "EN",
    "intro.langLabel": "切换语言 / Switch language",
    "intro.title": "岁火守卫",
    "intro.titleLatin": "EMBER WATCH",
    "intro.blurb": "长夜压境，竹影化妖。执一杆岁火铳，守一座旧庭院。每熬过一夜，火便旺一分；每退一步，身后便少一寸人间。",
    "intro.highScore": "最高功勋",
    "intro.bestWave": "最远夜次",
    "intro.controls": "夜战要诀",
    "intro.start": "点燃岁火",
    "intro.startHint": "点击开始 · 环顾四周 · 活过今夜",
    "intro.footer": "岁火不熄，长夜可渡。",
    "intro.vertical": "长夜未央 · 岁火当守",

    /* ---- seals / glyphs --------------------------------------------- */
    "seal.bamboo": "竹",
    "seal.year": "岁",
    "seal.guard": "守",
    "seal.boss": "煞",
    "seal.clear": "尽",
    "seal.victory": "明",
    "seal.pause": "止",
    "seal.over": "熄",
    "seal.ember": "火",
    "seal.manual": "诀",

    /* ---- controls ---------------------------------------------------- */
    "key.move": "WASD",
    "key.look": "鼠标",
    "key.fire": "左键",
    "key.aim": "右键",
    "key.reload": "R",
    "key.weapons": "1–4",
    "key.grenade": "G",
    "key.melee": "V",
    "key.dash": "Q",
    "key.pause": "Esc",
    "ctrl.move": "移动 / Move",
    "ctrl.look": "环顾 / Look",
    "ctrl.fire": "开火 / Fire",
    "ctrl.aim": "瞄准 / Aim",
    "ctrl.reload": "装填 / Reload",
    "ctrl.weapons": "切换兵器 / Weapons",
    "ctrl.grenade": "投掷震雷 / Grenade",
    "ctrl.melee": "近战 / Melee",
    "ctrl.dash": "闪身 / Dash",
    "ctrl.moveTouch": "左侧摇杆：移动",
    "ctrl.lookTouch": "右侧拖动：环顾",
    "ctrl.fireTouch": "右下火键：按住射击",
    "ctrl.aimTouch": "准：切换瞄准",
    "ctrl.reloadTouch": "装：装填",
    "ctrl.weaponTouch": "换：切换兵器",
    "ctrl.grenadeTouch": "雷：投掷震雷",
    "ctrl.dashTouch": "闪：向移动方向闪身",
    "ctrl.pauseTouch": "Ⅱ：暂停",
    "ctrl.pause": "暂停 / Pause",

    /* ---- HUD --------------------------------------------------------- */
    "hud.score": "功勋",
    "hud.best": "最高",
    "hud.combo": "连斩",
    "hud.weapons": "兵器",
    "hud.waveKicker": "岁火未熄",
    "hud.waveBossKicker": "妖王现世",
    "hud.waveInterKicker": "整备",
    "hud.waveIdleKicker": "长夜将至",
    "hud.wavePrefix": "第",
    "hud.waveSuffix": "夜",
    "hud.enemiesLeft": "余敌 {n}",
    "hud.intermission": "整备",
    "hud.nextWaveIn": "下一夜 {s}秒",
    "hud.health": "气血",
    "hud.armor": "护体",
    "hud.dash": "闪身",
    "hud.dashReady": "就绪",
    "hud.grenade": "震雷",
    "hud.ammo": "弹药",
    "hud.reload": "装填",
    "hud.reloading": "装填中",
    "hud.lowHealth": "气血将尽",
    "glyph.dash": "闪",
    "glyph.grenade": "雷",
    "glyph.low": "危",

    /* ---- boss -------------------------------------------------------- */
    "boss.defaultName": "年兽",
    "boss.label": "妖王",
    "boss.aria": "妖王气血",
    "boss.phase": "第 {n} 阶",
    "boss.phaseLabel": "第 {n} 阶 · {name}",
    "boss.phase1": "初醒",
    "boss.phase2": "狂怒",
    "boss.phase3": "濒死",
    "boss.slain": "已伏诛",

    /* ---- touch ------------------------------------------------------- */
    "touch.aria": "触屏战斗操作",
    "touch.fire": "火",
    "touch.fireAria": "按住开火",
    "touch.aim": "瞄",
    "touch.aimAria": "切换瞄准",
    "touch.reload": "装",
    "touch.reloadAria": "装填弹药",
    "touch.weapon": "换",
    "touch.weaponAria": "切换兵器",
    "touch.grenade": "雷",
    "touch.dash": "闪",
    "touch.grenadeAria": "投掷震雷",
    "touch.dashAria": "闪身",
    "touch.pause": "停",
    "touch.pauseAria": "暂停夜战",

    /* ---- pause ------------------------------------------------------- */
    "pause.kicker": "岁火暂歇",
    "pause.title": "已暂停",
    "pause.sub": "长夜在此刻停住，火还在烧。",
    "pause.resume": "继续",
    "pause.restart": "重燃",
    "pause.exit": "退出夜战",
    "pause.hint": "Esc 继续 · 点击按钮亦可",
    "pause.wave": "当前夜次",
    "pause.score": "功勋",
    "pause.aria": "夜战暂停菜单",

    /* ---- game over / victory ---------------------------------------- */
    "over.kicker": "岁火将熄",
    "over.title": "长夜吞没了你",
    "over.sub": "火种还在灰里。再燃一次。",
    "over.victoryKicker": "长夜已尽",
    "over.victoryTitle": "岁火守住了这一夜",
    "over.victorySub": "竹影重归寂静，天光落在庭院。",
    "over.wave": "夜次",
    "over.kills": "斩杀",
    "over.headshots": "破煞",
    "over.accuracy": "命中",
    "over.score": "功勋",
    "over.best": "最高",
    "over.restart": "再燃岁火",
    "over.exit": "归返竹林",
    "over.newBest": "新纪录",
    "over.foot": "长夜无尽，火亦无尽。",
    "over.victoryFoot": "岁火不熄，长夜可渡。",
    "over.aria": "夜战结束",

    /* ---- upgrade ----------------------------------------------------- */
    "upgrade.kicker": "岁火馈赠",
    "upgrade.title": "择简",
    "upgrade.sub": "一竹简，一命数。",
    "upgrade.afterWave": "第 {n} 夜之后",
    "upgrade.level": "升至 {n} 阶",
    "upgrade.unowned": "未持",
    "upgrade.hint": "点击或按 1 / 2 / 3 选择",
    "upgrade.rarity.common": "常",
    "upgrade.rarity.rare": "珍",
    "upgrade.rarity.epic": "秘",
    "upgrade.defaultIcon": "简",
    "upgrade.selected": "已择",
    "upgrade.aria": "选择岁火强化",

    /* ---- banners ----------------------------------------------------- */
    "banner.waveTitle": "第 {n} 夜",
    "banner.waveSub": "岁火未熄",
    "banner.bossKicker": "林深处",
    "banner.bossTitle": "妖王现世",
    "banner.bossSub": "退无可退",
    "banner.clearTitle": "夜尽",
    "banner.clearSub": "竹影重归寂静",
    "banner.interTitle": "整备",
    "banner.interSub": "下一夜即将来临",
    "banner.victoryTitle": "长夜已尽",
    "banner.victorySub": "岁火长明",
    "banner.phaseTitle": "妖王 · 第 {n} 阶",
    "banner.phaseSub": "怒焰更盛",

    /* ---- enemies / kill feed ---------------------------------------- */
    "kill.stalker": "竹魈",
    "kill.guard": "守灯傀",
    "kill.brute": "石魈",
    "kill.bomber": "火魈",
    "kill.wisp": "鬼火",
    "kill.elite": "精英",
    "kill.headshot": "破煞",
    "kill.crit": "会心",
    "kill.combo": "连斩 ×{n}",
    "kill.boss": "妖王伏诛",

    /* ---- pickups ----------------------------------------------------- */
    "pickup.health": "血符 +{n}",
    "pickup.armor": "玉甲 +{n}",
    "pickup.ammo": "竹弹 +{n}",
    "pickup.grenade": "震雷 +{n}",
    "pickup.full": "已满",

    /* ---- prompts / toasts ------------------------------------------- */
    "prompt.pickup": "拾取",
    "prompt.reload": "装填",
    "prompt.upgrade": "择简",
    "toast.waveStart": "第 {n} 夜 · 敌潮将至",
    "toast.waveClear": "第 {n} 夜已清",
    "toast.combo": "连斩 ×{n}",
    "toast.noGrenade": "震雷已尽",
    "toast.dashCooldown": "闪身未复",
    "toast.lowHealth": "气血将尽，稳住。",
    "toast.bossPhase": "妖王进入第 {n} 阶",
    "toast.bossNear": "林深处传来低吼",
    "toast.newBest": "新的最高功勋",
    "toast.pickup": "拾取 {item}",
    "toast.upgrade": "择一竹简，续燃岁火",
    "toast.intermission": "整备片刻，下一夜将至",
    "toast.bossDown": "妖王伏诛",
    "toast.armorBreak": "护体已破",
    "toast.lowAmmo": "弹药将尽",
    "toast.elite": "精英现世",
  },

  en: {
    /* ---- intro ------------------------------------------------------- */
    "intro.kicker": "BAMBOO HOLLOW · NIGHT SIEGE",
    "intro.mode": "ENDLESS NIGHT",
    "intro.aria": "Ember Watch night siege introduction",
    "intro.lang": "中文",
    "intro.langLabel": "Switch language / 切换语言",
    "intro.title": "EMBER WATCH",
    "intro.titleLatin": "岁火守卫",
    "intro.blurb": "The long night presses in, and the bamboo shadows turn to spirits. Take up the ember rifle; hold the old courtyard. Every night survived feeds the flame — every step back costs a little more of the world.",
    "intro.highScore": "HIGH SCORE",
    "intro.bestWave": "BEST NIGHT",
    "intro.controls": "FIELD MANUAL",
    "intro.start": "LIGHT THE EMBER",
    "intro.startHint": "Click to begin · look sharp · survive the night",
    "intro.footer": "While the ember burns, the night can be crossed.",
    "intro.vertical": "THE NIGHT IS LONG · KEEP THE EMBER",

    /* ---- seals / glyphs --------------------------------------------- */
    "seal.bamboo": "竹",
    "seal.year": "岁",
    "seal.guard": "守",
    "seal.boss": "煞",
    "seal.clear": "尽",
    "seal.victory": "明",
    "seal.pause": "止",
    "seal.over": "熄",
    "seal.ember": "火",
    "seal.manual": "诀",

    /* ---- controls ---------------------------------------------------- */
    "key.move": "WASD",
    "key.look": "MOUSE",
    "key.fire": "LMB",
    "key.aim": "RMB",
    "key.reload": "R",
    "key.weapons": "1–4",
    "key.grenade": "G",
    "key.melee": "V",
    "key.dash": "Q",
    "key.pause": "ESC",
    "ctrl.move": "Move",
    "ctrl.look": "Look",
    "ctrl.fire": "Fire",
    "ctrl.aim": "Aim",
    "ctrl.reload": "Reload",
    "ctrl.weapons": "Switch weapon",
    "ctrl.grenade": "Grenade",
    "ctrl.melee": "Melee",
    "ctrl.dash": "Dash",
    "ctrl.moveTouch": "Left stick · Move",
    "ctrl.lookTouch": "Drag right · Look",
    "ctrl.fireTouch": "Fire button · Hold to shoot",
    "ctrl.aimTouch": "Aim · Toggle",
    "ctrl.reloadTouch": "Reload · Ammo",
    "ctrl.weaponTouch": "Swap · Weapon",
    "ctrl.grenadeTouch": "Throw · Grenade",
    "ctrl.dashTouch": "Dash · Dodge",
    "ctrl.pauseTouch": "Pause · Menu",
    "ctrl.pause": "Pause",

    /* ---- HUD --------------------------------------------------------- */
    "hud.score": "MERIT",
    "hud.best": "BEST",
    "hud.combo": "COMBO",
    "hud.weapons": "WEAPONS",
    "hud.waveKicker": "THE EMBER HOLDS",
    "hud.waveBossKicker": "THE BEAST COMES",
    "hud.waveInterKicker": "MAKE READY",
    "hud.waveIdleKicker": "NIGHT FALLS",
    "hud.wavePrefix": "WAVE",
    "hud.waveSuffix": "",
    "hud.enemiesLeft": "{n} HOSTILES",
    "hud.intermission": "INTERMISSION",
    "hud.nextWaveIn": "NEXT NIGHT {s}s",
    "hud.health": "VITALITY",
    "hud.armor": "WARD",
    "hud.dash": "DASH",
    "hud.dashReady": "READY",
    "hud.grenade": "THUNDER",
    "hud.ammo": "AMMO",
    "hud.reload": "RELOAD",
    "hud.reloading": "RELOADING",
    "hud.lowHealth": "VITALITY LOW",
    "glyph.dash": "»",
    "glyph.grenade": "◉",
    "glyph.low": "!",

    /* ---- boss -------------------------------------------------------- */
    "boss.defaultName": "NIAN",
    "boss.label": "BEAST",
    "boss.aria": "Beast vitality",
    "boss.phase": "PHASE {n}",
    "boss.phaseLabel": "PHASE {n} · {name}",
    "boss.phase1": "WAKING",
    "boss.phase2": "FURY",
    "boss.phase3": "AGONY",
    "boss.slain": "SLAIN",

    /* ---- touch ------------------------------------------------------- */
    "touch.aria": "Touch combat controls",
    "touch.fire": "FIRE",
    "touch.fireAria": "Hold to fire",
    "touch.aim": "AIM",
    "touch.aimAria": "Toggle aim",
    "touch.reload": "LOAD",
    "touch.reloadAria": "Reload ammunition",
    "touch.weapon": "SWAP",
    "touch.weaponAria": "Switch weapon",
    "touch.grenade": "THROW",
    "touch.dash": "DASH",
    "touch.grenadeAria": "Throw grenade",
    "touch.dashAria": "Dash",
    "touch.pause": "PAUSE",
    "touch.pauseAria": "Pause the night siege",

    /* ---- pause ------------------------------------------------------- */
    "pause.kicker": "THE EMBER RESTS",
    "pause.title": "PAUSED",
    "pause.sub": "The night holds its breath. The ember still burns.",
    "pause.resume": "RESUME",
    "pause.restart": "RESTART",
    "pause.exit": "LEAVE",
    "pause.hint": "Esc to resume · or tap a button",
    "pause.wave": "NIGHT",
    "pause.score": "MERIT",
    "pause.aria": "Combat pause menu",

    /* ---- game over / victory ---------------------------------------- */
    "over.kicker": "THE EMBER FADES",
    "over.title": "THE NIGHT TAKES YOU",
    "over.sub": "The ember still sleeps in the ash. Light it again.",
    "over.victoryKicker": "DAWN AT LAST",
    "over.victoryTitle": "THE EMBER HELD",
    "over.victorySub": "The grove falls quiet. Dawn reaches the courtyard.",
    "over.wave": "NIGHT",
    "over.kills": "KILLS",
    "over.headshots": "HEADSHOTS",
    "over.accuracy": "ACCURACY",
    "over.score": "MERIT",
    "over.best": "BEST",
    "over.restart": "RISE AGAIN",
    "over.exit": "RETURN TO THE GROVE",
    "over.newBest": "NEW HIGH SCORE",
    "over.foot": "The night is endless; so is the ember.",
    "over.victoryFoot": "While the ember burns, the night can be crossed.",
    "over.aria": "Combat results",

    /* ---- upgrade ----------------------------------------------------- */
    "upgrade.kicker": "A GIFT OF EMBER",
    "upgrade.title": "CHOOSE A SLIP",
    "upgrade.sub": "One slip, one fate.",
    "upgrade.afterWave": "AFTER NIGHT {n}",
    "upgrade.level": "LEVEL {n}",
    "upgrade.unowned": "NEW",
    "upgrade.hint": "CLICK OR PRESS 1 / 2 / 3",
    "upgrade.rarity.common": "COMMON",
    "upgrade.rarity.rare": "RARE",
    "upgrade.rarity.epic": "EPIC",
    "upgrade.defaultIcon": "SLIP",
    "upgrade.selected": "CHOSEN",
    "upgrade.aria": "Choose an ember upgrade",

    /* ---- banners ----------------------------------------------------- */
    "banner.waveTitle": "NIGHT {n}",
    "banner.waveSub": "THE EMBER HOLDS",
    "banner.bossKicker": "FROM THE DEEP GROVE",
    "banner.bossTitle": "THE BEAST COMES",
    "banner.bossSub": "NOWHERE LEFT TO RUN",
    "banner.clearTitle": "NIGHT CLEARED",
    "banner.clearSub": "THE GROVE FALLS QUIET",
    "banner.interTitle": "INTERMISSION",
    "banner.interSub": "THE NEXT NIGHT GATHERS",
    "banner.victoryTitle": "DAWN AT LAST",
    "banner.victorySub": "THE EMBER ENDURES",
    "banner.phaseTitle": "BEAST · PHASE {n}",
    "banner.phaseSub": "THE FURY DEEPENS",

    /* ---- enemies / kill feed ---------------------------------------- */
    "kill.stalker": "Bamboo Stalker",
    "kill.guard": "Lantern Warden",
    "kill.brute": "Stone Brute",
    "kill.bomber": "Ember Bomber",
    "kill.wisp": "Wisp",
    "kill.elite": "ELITE",
    "kill.headshot": "HEADSHOT",
    "kill.crit": "CRIT",
    "kill.combo": "COMBO ×{n}",
    "kill.boss": "BEAST SLAIN",

    /* ---- pickups ----------------------------------------------------- */
    "pickup.health": "Blood Talisman +{n}",
    "pickup.armor": "Jade Ward +{n}",
    "pickup.ammo": "Bamboo Ammo +{n}",
    "pickup.grenade": "Thunder Gourd +{n}",
    "pickup.full": "FULL",

    /* ---- prompts / toasts ------------------------------------------- */
    "prompt.pickup": "PICK UP",
    "prompt.reload": "RELOAD",
    "prompt.upgrade": "CHOOSE",
    "toast.waveStart": "NIGHT {n} · THE TIDE COMES",
    "toast.waveClear": "NIGHT {n} CLEARED",
    "toast.combo": "COMBO ×{n}",
    "toast.noGrenade": "NO THUNDER GOURDS LEFT",
    "toast.dashCooldown": "DASH NOT READY",
    "toast.lowHealth": "VITALITY LOW — HOLD.",
    "toast.bossPhase": "THE BEAST ENTERS PHASE {n}",
    "toast.bossNear": "A LOW ROAR ROLLS THROUGH THE GROVE",
    "toast.newBest": "NEW HIGH SCORE",
    "toast.pickup": "PICKED UP {item}",
    "toast.upgrade": "CHOOSE A SLIP TO FEED THE EMBER",
    "toast.intermission": "BREATHE — THE NEXT NIGHT GATHERS",
    "toast.bossDown": "THE BEAST FALLS",
    "toast.armorBreak": "WARD BROKEN",
    "toast.lowAmmo": "AMMO LOW",
    "toast.elite": "ELITE APPROACHES",
  },
};

const STORAGE_KEY = "bamboo-hollow-combat-lang";

function detectLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "zh" || saved === "en") return saved;
    // Follow the walking-mode language the first time combat is opened.
    const inherited = localStorage.getItem("bamboo-hollow-lang");
    if (inherited === "zh" || inherited === "en") return inherited;
  } catch {
    /* localStorage can be unavailable in private windows. */
  }
  const nav = typeof navigator !== "undefined" ? navigator.language || "" : "zh";
  return nav.toLowerCase().startsWith("zh") ? "zh" : "en";
}

let lang = detectLang();

/** Set the combat language and persist it locally. @returns {"zh"|"en"} */
export function setCombatLang(next) {
  lang = next === "en" ? "en" : "zh";
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* non-fatal */
  }
  return lang;
}

/** @returns {"zh"|"en"} */
export function getCombatLang() {
  return lang;
}

/**
 * Translate a combat UI key, with `{name}` interpolation.
 * Falls back through the other language and finally to the key itself.
 */
export function ct(key, vars = {}) {
  const primary = COMBAT_STRINGS[lang] || COMBAT_STRINGS.zh;
  const fallback = COMBAT_STRINGS[lang === "zh" ? "en" : "zh"];
  let str = primary[key];
  if (str == null) str = fallback[key];
  if (str == null) str = key;
  if (vars && typeof vars === "object") {
    for (const name of Object.keys(vars)) {
      str = str.replaceAll(`{${name}}`, () => String(vars[name]));
    }
  }
  return str;
}
