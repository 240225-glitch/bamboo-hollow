#!/usr/bin/env node
// Pre-compress text assets to Brotli (.br) and gzip (.gz) sidecars.
// serve.py serves these directly, skipping per-request compression.
// Usage: node tools/precompress.mjs
import { readdirSync, statSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, gzipSync, constants } from "node:zlib";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const EXTS = new Set([".html", ".htm", ".js", ".mjs", ".css", ".json", ".gltf", ".glb", ".bin", ".hdr", ".wasm", ".svg", ".txt", ".md", ".xml", ".map", ".webmanifest"]);
const SKIP_DIRS = new Set(["node_modules", ".git", "tools"]);
const MIN_SIZE = 512;

let count = 0, rawTotal = 0, brTotal = 0, gzTotal = 0;

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(join(dir, entry.name));
      continue;
    }
    if (!entry.isFile()) continue;
    const ext = extname(entry.name).toLowerCase();
    if (!EXTS.has(ext)) continue;
    const src = join(dir, entry.name);
    const st = statSync(src);
    if (st.size < MIN_SIZE) continue;
    const raw = readFileSync(src);
    const brPath = src + ".br";
    const gzPath = src + ".gz";
    const fresh = (p) => existsSync(p) && statSync(p).mtimeMs >= st.mtimeMs - 1000;
    if (!fresh(brPath)) {
      const br = brotliCompressSync(raw, {
        params: {
          [constants.BROTLI_PARAM_QUALITY]: 11,
          [constants.BROTLI_PARAM_MODE]: ext === ".html" || ext === ".css" || ext === ".js" || ext === ".mjs" || ext === ".json" || ext === ".gltf"
            ? constants.BROTLI_MODE_TEXT
            : constants.BROTLI_MODE_GENERIC,
          [constants.BROTLI_PARAM_SIZE_HINT]: raw.length,
        },
      });
      writeFileSync(brPath, br);
    }
    if (!fresh(gzPath)) {
      writeFileSync(gzPath, gzipSync(raw, { level: 9 }));
    }
    count++;
    rawTotal += st.size;
    brTotal += statSync(brPath).size;
    gzTotal += statSync(gzPath).size;
  }
}

walk(ROOT);
const kb = (n) => (n / 1024).toFixed(0) + " KB";
console.log(`precompressed ${count} files: raw ${kb(rawTotal)} -> br ${kb(brTotal)} / gz ${kb(gzTotal)}`);
