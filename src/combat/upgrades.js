/**
 * 岁火守卫 / Ember Watch — roguelite upgrade deck.
 *
 * Design notes
 * - Multiplier stats start at 1. Lower is better for `reload`, `spread`,
 *   `recoil` and `dashCd`; higher is better for `fireRate`, `aimSpeed` and
 *   `moveSpeed`.
 * - Additive stats use their natural units: `explosive` is metres of blast
 *   radius, `lifesteal` is a fraction of damage dealt, `comboWindow` is
 *   seconds, `pierce` / `multishot` / `grenadeCap` are counts.
 * - `apply(stats)` mutates the run stats and records one stack in
 *   `stats.owned`, capped by the card's `max`. Assigning the `level` returned
 *   by `rollUpgrades` back into `stats.owned` afterwards is therefore safe.
 *
 * This module is intentionally dependency-free and has no import-time side
 * effects.
 */

/**
 * @typedef {"common"|"rare"|"epic"} UpgradeRarity
 * @typedef {"offense"|"defense"|"utility"} UpgradeTone
 * @typedef {{
 *   id: string,
 *   icon: string,
 *   rarity: UpgradeRarity,
 *   max: number,
 *   name: { zh: string, en: string },
 *   desc: { zh: string, en: string },
 *   tone: UpgradeTone,
 *   apply: (stats: object) => void,
 * }} Upgrade
 */

/**
 * Creates a clean run stat block. Every value is a baseline multiplier of 1
 * unless the field is an absolute amount.
 *
 * @returns {{
 *   damage: number, fireRate: number, reload: number, spread: number,
 *   moveSpeed: number, maxHp: number, hpRegen: number, armorMax: number,
 *   headshot: number, pierce: number, lifesteal: number, explosive: number,
 *   multishot: number, critChance: number, critMultiplier: number,
 *   magazine: number, reserve: number, dashCd: number, grenadeCap: number,
 *   comboWindow: number, score: number, recoil: number, aimSpeed: number,
 *   owned: Record<string, number>
 * }}
 */
export function createRunStats() {
  return {
    damage: 1,
    fireRate: 1,
    reload: 1,
    spread: 1,
    moveSpeed: 1,
    maxHp: 120,
    hpRegen: 8,
    armorMax: 60,
    headshot: 2.0,
    pierce: 0,
    lifesteal: 0,
    explosive: 0,
    multishot: 0,
    critChance: 0.05,
    critMultiplier: 2,
    magazine: 1,
    reserve: 1,
    dashCd: 1,
    grenadeCap: 1,
    comboWindow: 4.5,
    score: 1,
    recoil: 1,
    aimSpeed: 1,
    owned: {},
  };
}

/**
 * Records one stack of an upgrade. Returns false once the card is at its cap,
 * so apply functions never exceed their advertised max even if called twice.
 *
 * @param {object} stats
 * @param {string} id
 * @param {number} max
 * @returns {boolean} true when a stack was recorded
 */
function claim(stats, id, max) {
  if (!stats.owned || typeof stats.owned !== "object") stats.owned = {};
  const level = stats.owned[id] || 0;
  if (level >= max) return false;
  stats.owned[id] = level + 1;
  return true;
}

/** @type {Upgrade[]} */
export const UPGRADES = [
  {
    id: "ember_rounds",
    icon: "火",
    rarity: "common",
    max: 4,
    name: { zh: "岁火", en: "Ember Rounds" },
    desc: {
      zh: "岁火淬入弹头：每层 +15% 伤害。",
      en: "Ember-tempered rounds: +15% damage per level.",
    },
    tone: "offense",
    apply(stats) {
      if (!claim(stats, "ember_rounds", 4)) return;
      stats.damage *= 1.15;
    },
  },
  {
    id: "linked_beads",
    icon: "珠",
    rarity: "common",
    max: 4,
    name: { zh: "连珠", en: "Linked Beads" },
    desc: {
      zh: "机括如连珠：每层 +12% 射速。",
      en: "The action runs like beads: +12% fire rate per level.",
    },
    tone: "offense",
    apply(stats) {
      if (!claim(stats, "linked_beads", 4)) return;
      stats.fireRate *= 1.12;
    },
  },
  {
    id: "swift_reload",
    icon: "装",
    rarity: "common",
    max: 3,
    name: { zh: "快装", en: "Swift Reload" },
    desc: {
      zh: "袖底换装：每层 -10% 装填时间。",
      en: "A sleeve-quick reload: -10% reload time per level.",
    },
    tone: "utility",
    apply(stats) {
      if (!claim(stats, "swift_reload", 3)) return;
      stats.reload *= 0.9;
    },
  },
  {
    id: "hawk_eye",
    icon: "眼",
    rarity: "common",
    max: 3,
    name: { zh: "鹰眼", en: "Hawk Eye" },
    desc: {
      zh: "目随竹影：每层 -12% 散布。",
      en: "Eyes track every shadow: -12% spread per level.",
    },
    tone: "offense",
    apply(stats) {
      if (!claim(stats, "hawk_eye", 3)) return;
      stats.spread *= 0.88;
    },
  },
  {
    id: "iron_bone",
    icon: "骨",
    rarity: "common",
    max: 4,
    name: { zh: "铁骨", en: "Iron Bone" },
    desc: {
      zh: "骨如老竹：每层 +20 最大生命、+1 生命回复/秒。",
      en: "Bones like aged bamboo: +20 max HP, +1 HP regen/s per level.",
    },
    tone: "defense",
    apply(stats) {
      if (!claim(stats, "iron_bone", 4)) return;
      stats.maxHp += 20;
      stats.hpRegen += 1;
    },
  },
  {
    id: "jade_plate",
    icon: "玉",
    rarity: "common",
    max: 3,
    name: { zh: "玉甲", en: "Jade Plate" },
    desc: {
      zh: "玉片护心：每层 +12 护甲上限。",
      en: "Jade shards guard the heart: +12 max armor per level.",
    },
    tone: "defense",
    apply(stats) {
      if (!claim(stats, "jade_plate", 3)) return;
      stats.armorMax += 12;
    },
  },
  {
    id: "swift_wind",
    icon: "风",
    rarity: "common",
    max: 3,
    name: { zh: "疾风", en: "Swift Wind" },
    desc: {
      zh: "踏叶无痕：每层 +6% 移速。",
      en: "Light as a falling leaf: +6% move speed per level.",
    },
    tone: "utility",
    apply(stats) {
      if (!claim(stats, "swift_wind", 3)) return;
      stats.moveSpeed *= 1.06;
    },
  },
  {
    id: "headhunter",
    icon: "首",
    rarity: "rare",
    max: 3,
    name: { zh: "猎首", en: "Headhunter" },
    desc: {
      zh: "专取灵台：每层 +0.35× 爆头倍率。",
      en: "Strike the spirit-seat: +0.35× headshot multiplier per level.",
    },
    tone: "offense",
    apply(stats) {
      if (!claim(stats, "headhunter", 3)) return;
      stats.headshot += 0.35;
    },
  },
  {
    id: "bamboo_pierce",
    icon: "竹",
    rarity: "rare",
    max: 3,
    name: { zh: "穿竹", en: "Bamboo Pierce" },
    desc: {
      zh: "弹穿青竹：每层 +1 穿透。",
      en: "Rounds pass through green bamboo: +1 pierce per level.",
    },
    tone: "offense",
    apply(stats) {
      if (!claim(stats, "bamboo_pierce", 3)) return;
      stats.pierce += 1;
    },
  },
  {
    id: "blood_drink",
    icon: "血",
    rarity: "rare",
    max: 4,
    name: { zh: "饮血", en: "Blood Drink" },
    desc: {
      zh: "以伤养气：每层 +1.5% 伤害汲取为生命。",
      en: "Wounds feed the breath: +1.5% damage lifesteal per level.",
    },
    tone: "defense",
    apply(stats) {
      if (!claim(stats, "blood_drink", 4)) return;
      stats.lifesteal += 0.015;
    },
  },
  {
    id: "burst_rounds",
    icon: "爆",
    rarity: "rare",
    max: 3,
    name: { zh: "爆裂", en: "Burst Rounds" },
    desc: {
      zh: "弹着生莲：每层 +0.4m 爆炸半径。",
      en: "Each impact blooms: +0.4m blast radius per level.",
    },
    tone: "offense",
    apply(stats) {
      if (!claim(stats, "burst_rounds", 3)) return;
      stats.explosive += 0.4;
    },
  },
  {
    id: "twin_shot",
    icon: "双",
    rarity: "epic",
    max: 2,
    name: { zh: "双生", en: "Twin Shot" },
    desc: {
      zh: "一火双生：每层 +1 弹丸。",
      en: "One spark, two births: +1 projectile per level.",
    },
    tone: "offense",
    apply(stats) {
      if (!claim(stats, "twin_shot", 2)) return;
      stats.multishot += 1;
    },
  },
  {
    id: "fated_crit",
    icon: "心",
    rarity: "common",
    max: 4,
    name: { zh: "会心", en: "Fated Crit" },
    desc: {
      zh: "正落寸心：每层 +5% 暴击率。",
      en: "A strike at the heart: +5% crit chance per level.",
    },
    tone: "offense",
    apply(stats) {
      if (!claim(stats, "fated_crit", 4)) return;
      stats.critChance += 0.05;
    },
  },
  {
    id: "heavy_blow",
    icon: "重",
    rarity: "rare",
    max: 3,
    name: { zh: "重击", en: "Heavy Blow" },
    desc: {
      zh: "山倾一瞬：每层 +0.35× 暴击伤害。",
      en: "A mountain's weight in a heartbeat: +0.35× crit damage per level.",
    },
    tone: "offense",
    apply(stats) {
      if (!claim(stats, "heavy_blow", 3)) return;
      stats.critMultiplier += 0.35;
    },
  },
  {
    id: "long_chamber",
    icon: "匣",
    rarity: "common",
    max: 3,
    name: { zh: "长弹", en: "Long Chamber" },
    desc: {
      zh: "弹匣加长：每层 +20% 弹匣容量。",
      en: "A deeper chamber: +20% magazine capacity per level.",
    },
    tone: "utility",
    apply(stats) {
      if (!claim(stats, "long_chamber", 3)) return;
      stats.magazine *= 1.2;
    },
  },
  {
    id: "ammo_cache",
    icon: "弹",
    rarity: "common",
    max: 3,
    name: { zh: "弹药", en: "Ammo Cache" },
    desc: {
      zh: "腰间多囊：每层 +25% 备弹。",
      en: "More pouches at the belt: +25% reserve ammo per level.",
    },
    tone: "utility",
    apply(stats) {
      if (!claim(stats, "ammo_cache", 3)) return;
      stats.reserve *= 1.25;
    },
  },
  {
    id: "shadow_step",
    icon: "影",
    rarity: "rare",
    max: 3,
    name: { zh: "踏影", en: "Shadow Step" },
    desc: {
      zh: "影随步转：每层 -15% 冲刺冷却。",
      en: "The shadow turns with you: -15% dash cooldown per level.",
    },
    tone: "utility",
    apply(stats) {
      if (!claim(stats, "shadow_step", 3)) return;
      stats.dashCd *= 0.85;
    },
  },
  {
    id: "thunder_pouch",
    icon: "雷",
    rarity: "rare",
    max: 2,
    name: { zh: "雷囊", en: "Thunder Pouch" },
    desc: {
      zh: "囊中藏雷：每层 +1 手雷上限。",
      en: "Thunder in the pouch: +1 grenade capacity per level.",
    },
    tone: "utility",
    apply(stats) {
      if (!claim(stats, "thunder_pouch", 2)) return;
      stats.grenadeCap += 1;
    },
  },
  {
    id: "fire_chain",
    icon: "连",
    rarity: "common",
    max: 3,
    name: { zh: "连火", en: "Fire Chain" },
    desc: {
      zh: "火势不断：每层 +1.5 秒连击窗口。",
      en: "Keep the fire alive: +1.5s combo window per level.",
    },
    tone: "utility",
    apply(stats) {
      if (!claim(stats, "fire_chain", 3)) return;
      stats.comboWindow += 1.5;
    },
  },
  {
    id: "greedy_wolf",
    icon: "狼",
    rarity: "common",
    max: 3,
    name: { zh: "贪狼", en: "Greedy Wolf" },
    desc: {
      zh: "狼吞战果：每层 +12% 得分。",
      en: "The wolf swallows the spoils: +12% score per level.",
    },
    tone: "utility",
    apply(stats) {
      if (!claim(stats, "greedy_wolf", 3)) return;
      stats.score *= 1.12;
    },
  },
  {
    id: "steady_hand",
    icon: "稳",
    rarity: "rare",
    max: 3,
    name: { zh: "稳手", en: "Steady Hand" },
    desc: {
      zh: "手若磐石：每层 -15% 后坐力。",
      en: "A hand like stone: -15% recoil per level.",
    },
    tone: "utility",
    apply(stats) {
      if (!claim(stats, "steady_hand", 3)) return;
      stats.recoil *= 0.85;
    },
  },
  {
    id: "quick_sight",
    icon: "瞄",
    rarity: "common",
    max: 3,
    name: { zh: "速瞄", en: "Quick Sight" },
    desc: {
      zh: "举枪即准：每层 +20% 瞄准速度。",
      en: "On target as the gun rises: +20% aim speed per level.",
    },
    tone: "utility",
    apply(stats) {
      if (!claim(stats, "quick_sight", 3)) return;
      stats.aimSpeed *= 1.2;
    },
  },
  {
    id: "spring_renewal",
    icon: "春",
    rarity: "rare",
    max: 3,
    name: { zh: "回春", en: "Spring Renewal" },
    desc: {
      zh: "春意入脉：每层 +4 生命回复/秒。",
      en: "Spring returns to the veins: +4 HP regen/s per level.",
    },
    tone: "defense",
    apply(stats) {
      if (!claim(stats, "spring_renewal", 3)) return;
      stats.hpRegen += 4;
    },
  },
  {
    id: "ember_reborn",
    icon: "燃",
    rarity: "epic",
    max: 1,
    name: { zh: "岁火重燃", en: "Ember Reborn" },
    desc: {
      zh: "余烬重燃：最大生命 +40，护甲 +25，回复 +2/秒。",
      en: "The last ember flares: +40 max HP, +25 armor, +2 HP regen/s.",
    },
    tone: "defense",
    apply(stats) {
      if (!claim(stats, "ember_reborn", 1)) return;
      stats.maxHp += 40;
      stats.armorMax += 25;
      stats.hpRegen += 2;
    },
  },
  {
    id: "wildfire",
    icon: "燎",
    rarity: "epic",
    max: 2,
    name: { zh: "燎原", en: "Wildfire" },
    desc: {
      zh: "火星落野：每层 +0.6m 爆炸半径、+10% 伤害。",
      en: "Sparks take the field: +0.6m blast radius, +10% damage per level.",
    },
    tone: "offense",
    apply(stats) {
      if (!claim(stats, "wildfire", 2)) return;
      stats.explosive += 0.6;
      stats.damage *= 1.1;
    },
  },
  {
    id: "unbreakable",
    icon: "岳",
    rarity: "epic",
    max: 2,
    name: { zh: "不坏", en: "Unbreakable" },
    desc: {
      zh: "身如古碑：每层 +30 最大生命、+10 护甲上限。",
      en: "A body like an old stele: +30 max HP, +10 max armor per level.",
    },
    tone: "defense",
    apply(stats) {
      if (!claim(stats, "unbreakable", 2)) return;
      stats.maxHp += 30;
      stats.armorMax += 10;
    },
  },
];

/** Lowest rarity first, used to replace the least valuable card when the
 *  offense guarantee has to step in. */
const RARITY_RANK = { common: 0, rare: 1, epic: 2 };

/**
 * Wave-scaled rarity weights. Early offers lean heavily common; by the late
 * waves rare and epic cards dominate. Epic is deliberately scarce in the
 * first few waves so the first picks shape a build rather than spike it.
 *
 * @param {number} wave
 * @returns {{common: number, rare: number, epic: number}}
 */
function rarityWeights(wave) {
  const w = Math.max(1, Number(wave) || 1);
  return {
    common: Math.max(16, 64 - 3.5 * w),
    rare: Math.min(56, 24 + 2.2 * w),
    epic: Math.min(42, 4 + 1.8 * w),
  };
}

/**
 * Removes and returns one rarity-weighted card from `pool`.
 *
 * @param {Upgrade[]} pool
 * @param {{common: number, rare: number, epic: number}} weights
 * @param {() => number} rng
 * @returns {Upgrade}
 */
function weightedPick(pool, weights, rng) {
  let total = 0;
  for (let i = 0; i < pool.length; i++) total += weights[pool[i].rarity] || 0;

  let roll = rng() * total;
  for (let i = 0; i < pool.length; i++) {
    const weight = weights[pool[i].rarity] || 0;
    if (roll < weight) return pool.splice(i, 1)[0];
    roll -= weight;
  }
  return pool.pop();
}

/**
 * Rolls a set of upgrade choices for the bamboo-slip upgrade screen.
 *
 * - Filters out cards already at `max` using `stats.owned`.
 * - Weights rarity by wave, with no duplicate ids in one offer.
 * - Guarantees at least one `offense` card when one is still available.
 * - Returns shallow copies so the caller can show/set `level` safely.
 *
 * @param {number} count
 * @param {{stats?: object, wave?: number, rng?: () => number}} [options]
 * @returns {Array<Upgrade & {level: number}>}
 */
export function rollUpgrades(count, { stats, wave = 1, rng = Math.random } = {}) {
  const offerCount = Math.max(0, Math.floor(Number(count) || 0));
  if (!offerCount) return [];

  const runStats = stats || createRunStats();
  const owned = runStats.owned && typeof runStats.owned === "object" ? runStats.owned : {};
  const weights = rarityWeights(wave);
  const random = typeof rng === "function" ? rng : Math.random;

  const pool = UPGRADES.filter((upgrade) => (owned[upgrade.id] || 0) < upgrade.max);
  if (!pool.length) return [];

  const picks = [];
  const pickCount = Math.min(offerCount, pool.length);
  for (let i = 0; i < pickCount; i++) picks.push(weightedPick(pool, weights, random));

  if (picks.length && !picks.some((upgrade) => upgrade.tone === "offense")) {
    const offensePool = pool.filter((upgrade) => upgrade.tone === "offense");
    if (offensePool.length) {
      // Replace the least rare card rather than blindly dropping the last one.
      let worst = 0;
      for (let i = 1; i < picks.length; i++) {
        if (RARITY_RANK[picks[i].rarity] < RARITY_RANK[picks[worst].rarity]) worst = i;
      }
      picks[worst] = weightedPick(offensePool, weights, random);
    }
  }

  return picks.map((upgrade) => ({
    ...upgrade,
    level: (owned[upgrade.id] || 0) + 1,
  }));
}

/*
 * Deterministic smoke test — intentionally not executed on import.
 * Paste this into a scratch module to tune the deck without random noise:
 *
 *   const seeded = (() => {
 *     let s = 0x9e3779b9;
 *     return () => {
 *       s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6a09e667) >>> 0;
 *       return s / 4294967296;
 *     };
 *   })();
 *   const stats = createRunStats();
 *   const offers = rollUpgrades(3, { stats, wave: 9, rng: seeded });
 *   // Expected: 3 offers, unique ids, every level === 1, at least one
 *   // offense tone, and applying an offer records one owned stack.
 *   offers[0].apply(stats);
 */
