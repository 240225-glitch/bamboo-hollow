/*
 * Local persistence for Bamboo Hollow.
 *
 * - Run progress (slips, codex entries, bamboo shoots) lives in localStorage.
 * - Imported GLB files can be large, so they live in IndexedDB and are
 *   restored automatically on the next visit.
 */

const PROGRESS_KEY = "bamboo-hollow-progress-v1";
const DB_NAME = "bamboo-hollow";
const DB_VERSION = 1;
const MODEL_STORE = "models";

export function loadProgress() {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object") return null;
    return {
      entries: Array.isArray(data.entries) ? data.entries.filter((x) => typeof x === "string") : [],
      slips: Array.isArray(data.slips) ? data.slips.filter((x) => typeof x === "string") : [],
      inventory: Number.isFinite(data.inventory) ? Math.max(0, data.inventory | 0) : 0,
      solved: !!data.solved,
      time: typeof data.time === "string" ? data.time : null,
      season: ["spring", "summer", "autumn", "winter"].includes(data.season) ? data.season : null,
      moonPhase: Number.isFinite(data.moonPhase) && data.moonPhase >= 0 && data.moonPhase < 1 ? data.moonPhase : null,
      weather: data.weather === "rain" ? "rain" : "clear",
      savedAt: Number.isFinite(data.savedAt) ? data.savedAt : null,
    };
  } catch {
    return null;
  }
}

export function saveProgress(progress) {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({
      v: 1,
      entries: [...(progress.entries || [])],
      slips: [...(progress.slips || [])],
      inventory: Math.max(0, progress.inventory | 0),
      solved: !!progress.solved,
      time: progress.time || null,
      season: ["spring", "summer", "autumn", "winter"].includes(progress.season) ? progress.season : null,
      moonPhase: Number.isFinite(progress.moonPhase) && progress.moonPhase >= 0 && progress.moonPhase < 1 ? progress.moonPhase : null,
      weather: progress.weather === "rain" ? "rain" : "clear",
      savedAt: Date.now(),
    }));
    return true;
  } catch {
    return false;
  }
}

export function clearProgress() {
  try {
    localStorage.removeItem(PROGRESS_KEY);
  } catch {
    // ignore storage failures (private mode, quota, ...)
  }
}

/* ------------------------------------------------------------------ */
/*  IndexedDB model cache                                             */
/* ------------------------------------------------------------------ */

function openDB() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(MODEL_STORE)) db.createObjectStore(MODEL_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB open failed"));
  });
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
  });
}

/** Store the raw file so a GLB survives a page reload. */
export async function saveModel(slot, file) {
  if (!/\.glb$/i.test(file.name || "")) return false;
  const db = await openDB();
  const tx = db.transaction(MODEL_STORE, "readwrite");
  tx.objectStore(MODEL_STORE).put({
    blob: file,
    name: file.name,
    type: file.type || "model/gltf-binary",
    savedAt: Date.now(),
  }, slot);
  await done(tx);
  db.close();
  return true;
}

/** @returns {Promise<Array<{slot: string, file: File}>>} */
export async function loadModels() {
  const db = await openDB();
  const tx = db.transaction(MODEL_STORE, "readonly");
  const store = tx.objectStore(MODEL_STORE);
  const keys = await new Promise((resolve, reject) => {
    const req = store.getAllKeys();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
  const out = [];
  for (const key of keys) {
    const rec = await new Promise((resolve, reject) => {
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (!rec?.blob) continue;
    const name = rec.name || `${key}.glb`;
    const file = new File([rec.blob], name, { type: rec.type || "model/gltf-binary" });
    out.push({ slot: String(key), file });
  }
  db.close();
  return out;
}

export async function deleteModel(slot) {
  try {
    const db = await openDB();
    const tx = db.transaction(MODEL_STORE, "readwrite");
    tx.objectStore(MODEL_STORE).delete(slot);
    await done(tx);
    db.close();
  } catch {
    // best effort only
  }
}

export async function clearModels() {
  try {
    const db = await openDB();
    const tx = db.transaction(MODEL_STORE, "readwrite");
    tx.objectStore(MODEL_STORE).clear();
    await done(tx);
    db.close();
  } catch {
    // best effort only
  }
}
