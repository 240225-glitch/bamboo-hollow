import * as THREE from "three";

/*
 * Procedural enemy models for 岁火守卫 / Ember Watch.
 *
 * Design notes
 * ------------
 * Every enemy is built from low-poly primitives merged into a small number of
 * vertex-coloured, rigidly-skinned meshes.  A shared bone skeleton (about 20
 * bones) drives all the limbs, cloth and glow pieces, so a fully articulated
 * enemy costs only 4-6 draw calls including its contact shadow.
 *
 * Geometry is cached on the factory per kind (and per elite tint); materials
 * are cloned per model so hit flashes and fades never leak between enemies.
 * All geometry is built in the model's rest pose, faces -Z, feet at y = 0.
 */

/* ------------------------------------------------------------------ */
/*  palette                                                           */
/* ------------------------------------------------------------------ */

const C = {
  ink: 0x111519,
  ink2: 0x1b2124,
  ink3: 0x272d2e,
  charcoal: 0x0c0f11,

  bambooDark: 0x2c3a22,
  bamboo: 0x6c8f43,
  bambooLight: 0x9ab661,

  paper: 0xe7d8b6,
  paperWarm: 0xf1e6cb,
  paperAged: 0xcdbb93,

  vermilion: 0xb5342a,
  vermilionDark: 0x7a2019,
  vermilionBright: 0xd2462f,

  bone: 0xd2c7a8,
  boneDark: 0x9b8f74,

  brass: 0xd8b25e,
  brassDark: 0x8d6c31,
  steel: 0x353b3b,
  steelLight: 0x5a615e,

  stone: 0x565c54,
  stoneDark: 0x343a36,

  straw: 0x8f7946,
  strawDark: 0x5f4f2c,
  leather: 0x3b2a1d,
  leatherLight: 0x5b4029,

  ember: 0xff7a2a,
  emberHot: 0xffc46a,
};

const PI = Math.PI;
const TAU = Math.PI * 2;
const Y_AXIS = new THREE.Vector3(0, 1, 0);

/* ------------------------------------------------------------------ */
/*  small math helpers                                                */
/* ------------------------------------------------------------------ */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function damp(x, y, lambda, dt) {
  return y + (x - y) * Math.exp(-lambda * dt);
}

function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

function easeOutCubic(t) {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function v3(a) {
  return new THREE.Vector3(a[0], a[1], a[2]);
}

function mid3(a, b, t = 0.5) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

function boneSpec(name, parent, pos) {
  return { name, parent, pos };
}

/* ------------------------------------------------------------------ */
/*  shared contact-shadow texture                                     */
/* ------------------------------------------------------------------ */

function makeShadowTexture() {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / size - 0.5;
      const dy = (y + 0.5) / size - 0.5;
      const d = Math.sqrt(dx * dx + dy * dy) * 2;
      const a = Math.pow(clamp(1 - d, 0, 1), 1.65);
      const i = (y * size + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

/* ------------------------------------------------------------------ */
/*  procedural cloth strips                                           */
/* ------------------------------------------------------------------ */

function makeStripGeometry(width, height, rows, cols, taper, bend, jag, rng) {
  const positions = [];
  const indices = [];
  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    const w = width * (1 - (1 - taper) * Math.pow(v, 0.85));
    const z = Math.sin(v * PI * 0.9) * bend;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const x = (u - 0.5) * w;
      let y = -height * v;
      if (r === rows) y += (rng() - 0.5) * jag;
      const zz = z + (u - 0.5) * bend * 0.55;
      positions.push(x, y, zz);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = a + (cols + 1);
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/* ------------------------------------------------------------------ */
/*  geometry builder                                                  */
/* ------------------------------------------------------------------ */

class PartBuilder {
  constructor(boneSpecs, seed) {
    this.boneIndex = new Map();
    for (let i = 0; i < boneSpecs.length; i++) this.boneIndex.set(boneSpecs[i].name, i);
    this.buckets = { matte: [], sheen: [], paper: [], glow: [], halo: [], smoke: [] };
    this.rng = mulberry32(seed);
  }

  /**
   * Apply a world-space matrix, bake a face-jittered vertex colour and rigid
   * skin weights into a primitive, then queue it for merging.
   */
  addGeo(bucket, boneName, geometry, colorHex, matrix = null, jitter = 0.04) {
    const index = this.boneIndex.get(boneName);
    if (index === undefined) throw new Error(`enemy-model: unknown bone '${boneName}'`);
    if (matrix) geometry.applyMatrix4(matrix);
    let geo = geometry;
    if (geo.index) {
      const nonIndexed = geo.toNonIndexed();
      geo.dispose();
      geo = nonIndexed;
    }
    geo.deleteAttribute("uv");
    if (!geo.attributes.normal) geo.computeVertexNormals();

    const count = geo.attributes.position.count;
    const colors = new Float32Array(count * 3);
    const skinIndex = new Uint16Array(count * 4);
    const skinWeight = new Float32Array(count * 4);
    const out = new THREE.Color();

    for (let i = 0; i < count; i += 3) {
      out.setHex(colorHex);
      const f = 1 + (this.rng() * 2 - 1) * jitter;
      out.r = clamp(out.r * f, 0, 1.25);
      out.g = clamp(out.g * f, 0, 1.25);
      out.b = clamp(out.b * f, 0, 1.25);
      for (let k = 0; k < 3; k++) {
        const v = i + k;
        colors[v * 3] = out.r;
        colors[v * 3 + 1] = out.g;
        colors[v * 3 + 2] = out.b;
        skinIndex[v * 4] = index;
        skinWeight[v * 4] = 1;
      }
    }

    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geo.setAttribute("skinIndex", new THREE.BufferAttribute(skinIndex, 4));
    geo.setAttribute("skinWeight", new THREE.BufferAttribute(skinWeight, 4));
    this.buckets[bucket].push(geo);
  }

  prim(bucket, bone, geometry, color, pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], jitter = 0.04) {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(pos[0], pos[1], pos[2]),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])),
      new THREE.Vector3(scale[0], scale[1], scale[2]),
    );
    this.addGeo(bucket, bone, geometry, color, m, jitter);
  }

  sphere(bucket, bone, color, pos, scale = [1, 1, 1], rot = [0, 0, 0], seg = 8, rings = 6, jitter = 0.045) {
    this.prim(bucket, bone, new THREE.SphereGeometry(1, seg, rings), color, pos, rot, scale, jitter);
  }

  box(bucket, bone, color, pos, size, rot = [0, 0, 0], jitter = 0.035) {
    this.prim(bucket, bone, new THREE.BoxGeometry(size[0], size[1], size[2]), color, pos, rot, [1, 1, 1], jitter);
  }

  cone(bucket, bone, color, pos, radius, height, rot = [0, 0, 0], sides = 6, jitter = 0.04) {
    this.prim(bucket, bone, new THREE.ConeGeometry(radius, height, sides), color, pos, rot, [1, 1, 1], jitter);
  }

  /** Tapered cylinder from a (radius r0) to b (radius r1). */
  limb(bucket, bone, color, a, b, r0, r1, sides = 7, jitter = 0.04) {
    const A = v3(a);
    const B = v3(b);
    const dir = new THREE.Vector3().subVectors(B, A);
    const len = dir.length();
    if (len < 1e-5) return;
    const geo = new THREE.CylinderGeometry(r1, r0, len, sides, 1, false);
    geo.translate(0, len * 0.5, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(Y_AXIS, dir.normalize());
    geo.applyQuaternion(q);
    geo.translate(A.x, A.y, A.z);
    this.addGeo(bucket, bone, geo, color, null, jitter);
  }

  /** Tapered box between two points, used for rifle stocks and slab armour. */
  boxBetween(bucket, bone, color, a, b, width, depth, jitter = 0.035) {
    const A = v3(a);
    const B = v3(b);
    const dir = new THREE.Vector3().subVectors(B, A);
    const len = dir.length();
    if (len < 1e-5) return;
    const geo = new THREE.BoxGeometry(width, len, depth);
    geo.translate(0, len * 0.5, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(Y_AXIS, dir.normalize());
    geo.applyQuaternion(q);
    geo.translate(A.x, A.y, A.z);
    this.addGeo(bucket, bone, geo, color, null, jitter);
  }

  torus(bucket, bone, color, pos, radius, tube, rot = [0, 0, 0], scale = [1, 1, 1], radial = 5, tubular = 12, jitter = 0.03) {
    this.prim(bucket, bone, new THREE.TorusGeometry(radius, tube, radial, tubular), color, pos, rot, scale, jitter);
  }

  /** Open elliptical band around the Y axis (belts, armour rows, drum rims). */
  bandY(bucket, bone, color, pos, rx, rz, height, sides = 12, jitter = 0.03) {
    this.prim(bucket, bone, new THREE.CylinderGeometry(1, 1, height, sides, 1, true), color, pos, [0, 0, 0], [rx, 1, rz], jitter);
  }

  /** A torn paper/talisman strip with a seal and ink brush marks. */
  talisman(bone, opts) {
    const {
      x, y, z, yaw = 0, tiltX = 0, tiltZ = 0,
      width = 0.08, height = 0.34, taper = 0.78, bend = 0.035, jag = 0.045,
      color = C.paper, seal = C.vermilion, sealColor = C.vermilionDark,
      rows = 3, cols = 1, marks = true, jitter = 0.045, bucket = "matte",
    } = opts;
    const geo = makeStripGeometry(width, height, rows, cols, taper, bend, jag, this.rng);
    const placement = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltX, yaw, tiltZ)),
      new THREE.Vector3(1, 1, 1),
    );
    this.addGeo(bucket, bone, geo, color, placement, jitter);

    if (seal !== null) {
      const sy = -height * (0.18 + this.rng() * 0.2);
      const local = new THREE.Matrix4().makeTranslation(0, sy, 0.006);
      const m = placement.clone().multiply(local);
      this.addGeo("matte", bone, new THREE.BoxGeometry(width * 0.42, height * 0.13, 0.004), sealColor, m, 0.02);
      // pale inner square makes the little seal read like a stamped mark
      const inner = placement.clone().multiply(new THREE.Matrix4().makeTranslation(0, sy, 0.0085));
      this.addGeo("matte", bone, new THREE.BoxGeometry(width * 0.2, height * 0.055, 0.003), seal, inner, 0.01);
    }
    if (marks) {
      for (let i = 0; i < 2; i++) {
        const my = -height * (0.42 + i * 0.16 + this.rng() * 0.05);
        const mx = (this.rng() - 0.5) * width * 0.25;
        const local = new THREE.Matrix4().compose(
          new THREE.Vector3(mx, my, 0.006),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, (this.rng() - 0.5) * 0.4)),
          new THREE.Vector3(1, 1, 1),
        );
        const m = placement.clone().multiply(local);
        this.addGeo("matte", bone, new THREE.BoxGeometry(width * 0.3, height * 0.035, 0.003), C.ink2, m, 0.02);
      }
    }
  }

  finish() {
    const out = {};
    for (const key of Object.keys(this.buckets)) {
      const list = this.buckets[key];
      if (!list.length) {
        out[key] = null;
        continue;
      }
      let total = 0;
      for (let i = 0; i < list.length; i++) total += list[i].attributes.position.count;
      const position = new Float32Array(total * 3);
      const normal = new Float32Array(total * 3);
      const color = new Float32Array(total * 3);
      const skinIndex = new Uint16Array(total * 4);
      const skinWeight = new Float32Array(total * 4);
      let offset = 0;
      for (let i = 0; i < list.length; i++) {
        const g = list[i];
        const n = g.attributes.position.count;
        position.set(g.attributes.position.array, offset * 3);
        normal.set(g.attributes.normal.array, offset * 3);
        color.set(g.attributes.color.array, offset * 3);
        skinIndex.set(g.attributes.skinIndex.array, offset * 4);
        skinWeight.set(g.attributes.skinWeight.array, offset * 4);
        offset += n;
        g.dispose();
      }
      const merged = new THREE.BufferGeometry();
      merged.setAttribute("position", new THREE.BufferAttribute(position, 3));
      merged.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
      merged.setAttribute("color", new THREE.BufferAttribute(color, 3));
      merged.setAttribute("skinIndex", new THREE.BufferAttribute(skinIndex, 4));
      merged.setAttribute("skinWeight", new THREE.BufferAttribute(skinWeight, 4));
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
      out[key] = merged;
    }
    return out;
  }
}

/* ------------------------------------------------------------------ */
/*  skeletons                                                         */
/* ------------------------------------------------------------------ */

function createRig(specs, group) {
  const bones = [];
  const byName = new Map();
  const world = new Map();
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const bone = new THREE.Bone();
    bone.name = spec.name;
    bones.push(bone);
    byName.set(spec.name, bone);
    world.set(spec.name, v3(spec.pos));
  }
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const bone = bones[i];
    if (spec.parent) {
      const parent = byName.get(spec.parent);
      if (!parent) throw new Error(`enemy-model: missing parent bone '${spec.parent}'`);
      const p = world.get(spec.parent);
      parent.add(bone);
      bone.position.set(spec.pos[0] - p.x, spec.pos[1] - p.y, spec.pos[2] - p.z);
    } else {
      group.add(bone);
      bone.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    }
  }
  group.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  return { bones, byName, skeleton };
}

/* ------------------------------------------------------------------ */
/*  bone layouts                                                      */
/* ------------------------------------------------------------------ */

function stalkerSpecs() {
  return [
    boneSpec("root", null, [0, 0, 0]),
    boneSpec("hips", "root", [0, 0.94, 0.04]),
    boneSpec("spine", "hips", [0, 1.1, 0.03]),
    boneSpec("chest", "spine", [0, 1.32, -0.09]),
    boneSpec("head", "chest", [0, 1.51, -0.26]),
    boneSpec("crown", "head", [0, 1.66, -0.32]),
    boneSpec("shoulderL", "chest", [-0.23, 1.38, -0.09]),
    boneSpec("elbowL", "shoulderL", [-0.35, 1.09, -0.13]),
    boneSpec("handL", "elbowL", [-0.44, 0.79, -0.22]),
    boneSpec("shoulderR", "chest", [0.23, 1.38, -0.09]),
    boneSpec("elbowR", "shoulderR", [0.35, 1.09, -0.13]),
    boneSpec("handR", "elbowR", [0.44, 0.79, -0.22]),
    boneSpec("thighL", "hips", [-0.11, 0.91, 0.04]),
    boneSpec("kneeL", "thighL", [-0.13, 0.53, 0.07]),
    boneSpec("footL", "kneeL", [-0.13, 0.13, 0.02]),
    boneSpec("thighR", "hips", [0.11, 0.91, 0.04]),
    boneSpec("kneeR", "thighR", [0.13, 0.53, 0.07]),
    boneSpec("footR", "kneeR", [0.13, 0.13, 0.02]),
    boneSpec("clothRoot", "hips", [0, 0.97, 0.04]),
    boneSpec("clothF", "clothRoot", [0, 0.97, -0.09]),
    boneSpec("clothB", "clothRoot", [0, 0.97, 0.18]),
    boneSpec("clothL", "clothRoot", [-0.16, 0.97, 0.04]),
    boneSpec("clothR", "clothRoot", [0.16, 0.97, 0.04]),
  ];
}

function guardSpecs() {
  return [
    boneSpec("root", null, [0, 0, 0]),
    boneSpec("hips", "root", [0, 0.96, 0]),
    boneSpec("spine", "hips", [0, 1.13, 0]),
    boneSpec("chest", "spine", [0, 1.34, 0]),
    boneSpec("head", "chest", [0, 1.6, 0]),
    boneSpec("hat", "head", [0, 1.82, 0]),
    boneSpec("shoulderL", "chest", [-0.28, 1.47, 0]),
    boneSpec("elbowL", "shoulderL", [-0.37, 1.24, -0.04]),
    boneSpec("handL", "elbowL", [-0.42, 1.03, -0.12]),
    boneSpec("shoulderR", "chest", [0.28, 1.47, 0]),
    boneSpec("elbowR", "shoulderR", [0.41, 1.3, -0.02]),
    boneSpec("handR", "elbowR", [0.38, 1.18, -0.06]),
    boneSpec("thighL", "hips", [-0.13, 0.94, 0]),
    boneSpec("kneeL", "thighL", [-0.14, 0.54, 0.01]),
    boneSpec("footL", "kneeL", [-0.14, 0.14, 0]),
    boneSpec("thighR", "hips", [0.13, 0.94, 0]),
    boneSpec("kneeR", "thighR", [0.14, 0.54, 0.01]),
    boneSpec("footR", "kneeR", [0.14, 0.14, 0]),
    boneSpec("clothRoot", "hips", [0, 0.98, 0]),
    boneSpec("clothF", "clothRoot", [0, 0.96, -0.14]),
    boneSpec("clothB", "clothRoot", [0, 0.96, 0.16]),
    boneSpec("clothL", "clothRoot", [-0.18, 0.96, 0]),
    boneSpec("clothR", "clothRoot", [0.18, 0.96, 0]),
    boneSpec("weapon", "chest", [0.38, 1.18, -0.06]),
  ];
}

function bruteSpecs() {
  return [
    boneSpec("root", null, [0, 0, 0]),
    boneSpec("hips", "root", [0, 0.9, 0.02]),
    boneSpec("spine", "hips", [0, 1.08, 0.02]),
    boneSpec("chest", "spine", [0, 1.31, 0.04]),
    boneSpec("head", "chest", [0, 1.56, -0.12]),
    boneSpec("hornL", "head", [-0.13, 1.68, -0.11]),
    boneSpec("hornR", "head", [0.13, 1.68, -0.11]),
    boneSpec("shoulderL", "chest", [-0.42, 1.5, 0.02]),
    boneSpec("elbowL", "shoulderL", [-0.58, 1.2, 0.02]),
    boneSpec("handL", "elbowL", [-0.66, 0.92, -0.08]),
    boneSpec("shoulderR", "chest", [0.42, 1.5, 0.02]),
    boneSpec("elbowR", "shoulderR", [0.58, 1.2, 0.02]),
    boneSpec("handR", "elbowR", [0.66, 0.92, -0.08]),
    boneSpec("thighL", "hips", [-0.23, 0.88, 0.02]),
    boneSpec("kneeL", "thighL", [-0.25, 0.5, 0.05]),
    boneSpec("footL", "kneeL", [-0.27, 0.13, 0]),
    boneSpec("thighR", "hips", [0.23, 0.88, 0.02]),
    boneSpec("kneeR", "thighR", [0.25, 0.5, 0.05]),
    boneSpec("footR", "kneeR", [0.27, 0.13, 0]),
    boneSpec("clothRoot", "hips", [0, 0.94, 0.03]),
    boneSpec("clothF", "clothRoot", [0, 0.9, -0.28]),
    boneSpec("clothB", "clothRoot", [0, 0.9, 0.27]),
    boneSpec("clothL", "clothRoot", [-0.28, 0.92, 0.02]),
    boneSpec("clothR", "clothRoot", [0.28, 0.92, 0.02]),
    boneSpec("drum", "chest", [0, 1.46, 0.34]),
  ];
}

function bomberSpecs() {
  return [
    boneSpec("root", null, [0, 0, 0]),
    boneSpec("hips", "root", [0, 0.84, 0]),
    boneSpec("spine", "hips", [0, 1.01, 0]),
    boneSpec("chest", "spine", [0, 1.2, 0]),
    boneSpec("head", "chest", [0, 1.44, -0.03]),
    boneSpec("knot", "chest", [0, 1.19, -0.17]),
    boneSpec("shoulderL", "chest", [-0.2, 1.31, 0]),
    boneSpec("elbowL", "shoulderL", [-0.28, 1.08, -0.03]),
    boneSpec("handL", "elbowL", [-0.33, 0.86, -0.09]),
    boneSpec("shoulderR", "chest", [0.2, 1.31, 0]),
    boneSpec("elbowR", "shoulderR", [0.28, 1.08, -0.03]),
    boneSpec("handR", "elbowR", [0.33, 0.86, -0.09]),
    boneSpec("thighL", "hips", [-0.1, 0.84, 0]),
    boneSpec("kneeL", "thighL", [-0.12, 0.46, 0.02]),
    boneSpec("footL", "kneeL", [-0.12, 0.11, 0]),
    boneSpec("thighR", "hips", [0.1, 0.84, 0]),
    boneSpec("kneeR", "thighR", [0.12, 0.46, 0.02]),
    boneSpec("footR", "kneeR", [0.12, 0.11, 0]),
    boneSpec("clothRoot", "hips", [0, 0.88, 0]),
    boneSpec("clothF", "clothRoot", [0, 0.88, -0.12]),
    boneSpec("clothB", "clothRoot", [0, 0.88, 0.12]),
    boneSpec("clothL", "clothRoot", [-0.12, 0.88, 0]),
    boneSpec("clothR", "clothRoot", [0.12, 0.88, 0]),
    boneSpec("fuseA1", "head", [0.07, 1.54, 0.02]),
    boneSpec("fuseA2", "fuseA1", [0.16, 1.69, 0.1]),
    boneSpec("fuseB1", "head", [-0.08, 1.53, 0.02]),
    boneSpec("fuseB2", "fuseB1", [-0.18, 1.67, 0.12]),
    boneSpec("fuseC1", "head", [0, 1.55, 0.04]),
    boneSpec("fuseC2", "fuseC1", [0.02, 1.73, 0.16]),
  ];
}

function wispSpecs() {
  return [
    boneSpec("root", null, [0, 0, 0]),
    boneSpec("core", "root", [0, 1.0, 0]),
    boneSpec("lantern", "core", [0, 1.48, 0]),
    boneSpec("tassel", "lantern", [0, 1.18, 0]),
    boneSpec("tail1", "core", [0, 0.95, 0.1]),
    boneSpec("tail2", "tail1", [0, 0.74, 0.22]),
    boneSpec("tail3", "tail2", [0, 0.53, 0.32]),
    boneSpec("tail4", "tail3", [0, 0.34, 0.36]),
    boneSpec("tail5", "tail4", [0, 0.19, 0.3]),
    boneSpec("ribbonRoot", "lantern", [0, 1.3, 0]),
    boneSpec("ribbonL1", "ribbonRoot", [-0.27, 1.32, 0.02]),
    boneSpec("ribbonL2", "ribbonL1", [-0.38, 1.06, 0.14]),
    boneSpec("ribbonR1", "ribbonRoot", [0.27, 1.32, 0.02]),
    boneSpec("ribbonR2", "ribbonR1", [0.39, 1.06, 0.14]),
    boneSpec("ribbonB1", "ribbonRoot", [0, 1.28, 0.25]),
    boneSpec("ribbonB2", "ribbonB1", [0.1, 1.0, 0.42]),
  ];
}

/* ------------------------------------------------------------------ */
/*  model metadata                                                    */
/* ------------------------------------------------------------------ */

const MODEL_META = {
  stalker: {
    height: 2.0,
    radius: 0.42,
    headY: 1.64,
    eyeBone: "head",
    eyeLocal: [0, 0.16, -0.19],
    spheres: [
      ["head", 0, 1.64, -0.28, 0.2],
      ["body", 0, 1.19, -0.06, 0.27],
      ["body", 0, 0.8, 0.03, 0.22],
    ],
    cloth: ["clothF", "clothB", "clothL", "clothR"],
    tail: [],
    fuses: [],
    ribbons: [],
    tassel: null,
  },
  guard: {
    height: 2.04,
    radius: 0.45,
    headY: 1.77,
    eyeBone: "head",
    eyeLocal: [0, 0.13, -0.145],
    spheres: [
      ["head", 0, 1.78, -0.02, 0.23],
      ["body", 0, 1.32, 0, 0.32],
      ["body", 0, 0.86, 0, 0.26],
    ],
    cloth: ["clothF", "clothB", "clothL", "clothR"],
    tail: [],
    fuses: [],
    ribbons: [],
    tassel: null,
  },
  brute: {
    height: 2.12,
    radius: 0.62,
    headY: 1.73,
    eyeBone: "head",
    eyeLocal: [0, 0.14, -0.22],
    spheres: [
      ["head", 0, 1.72, -0.18, 0.25],
      ["body", 0, 1.43, 0.02, 0.38],
      ["body", 0, 1.03, 0.02, 0.48],
      ["body", 0, 0.62, 0.02, 0.3],
    ],
    cloth: ["clothF", "clothB", "clothL", "clothR"],
    tail: [],
    fuses: [],
    ribbons: [],
    tassel: null,
  },
  bomber: {
    height: 1.88,
    radius: 0.38,
    headY: 1.57,
    eyeBone: "head",
    eyeLocal: [0, 0.15, -0.14],
    spheres: [
      ["head", 0, 1.57, -0.03, 0.21],
      ["body", 0, 1.18, -0.04, 0.3],
      ["body", 0, 0.78, 0, 0.24],
    ],
    cloth: ["clothF", "clothB", "clothL", "clothR"],
    tail: [],
    fuses: [["fuseA1", "fuseA2"], ["fuseB1", "fuseB2"], ["fuseC1", "fuseC2"]],
    ribbons: [],
    tassel: null,
  },
  wisp: {
    height: 1.92,
    radius: 0.42,
    headY: 1.5,
    eyeBone: "lantern",
    eyeLocal: [0, 0.06, -0.39],
    spheres: [
      ["head", 0, 1.5, 0, 0.34],
      ["body", 0, 1.12, 0, 0.32],
    ],
    cloth: [],
    tail: ["tail1", "tail2", "tail3", "tail4", "tail5"],
    fuses: [],
    ribbons: [
      ["ribbonL1", "ribbonL2"],
      ["ribbonR1", "ribbonR2"],
      ["ribbonB1", "ribbonB2"],
    ],
    tassel: "tassel",
  },
};

const PROFILES = {
  stalker: {
    walkCadence: 7.0, runCadence: 11.4, cadencePerMeter: 2.55,
    legAmp: 0.58, armAmp: 0.4, kneeBase: 0.12, kneeAmp: 0.82,
    armOut: 0.03, runArmOut: 0.1, torsoYaw: 0.12,
    bob: 0.029, roll: 0.055, idleSway: 0.035, breath: 0.012, breathRate: 1.45,
    lean: -0.06, runLean: 0.18, windupLean: 0.12, strikeLean: -0.12, chargeLean: 0.24,
    windupArmL: 1.65, windupArmR: 2.05, strikeArmL: 0.5, strikeArmR: -0.2,
    windupElbowL: 0.75, windupElbowR: 0.95, strikeElbowL: 0.45, strikeElbowR: 0.4,
    windupTwist: -0.22, strikeTwist: 0.5, headWindup: -0.1, headStrike: 0.24,
    headYaw: 0.16, windupYaw: -0.25, strikeYaw: 0.45,
    hitLean: 0.17, hitHead: 0.23,
    chargeArm: 0.25, clothFlutter: 1.15,
  },
  guard: {
    walkCadence: 6.0, runCadence: 9.6, cadencePerMeter: 2.1,
    legAmp: 0.38, armAmp: 0.18, kneeBase: 0.08, kneeAmp: 0.42,
    armOut: 0.03, runArmOut: 0.07, torsoYaw: 0.07,
    bob: 0.022, roll: 0.032, idleSway: 0.022, breath: 0.008, breathRate: 1.25,
    lean: 0.015, runLean: 0.1, windupLean: 0.05, strikeLean: 0.06, chargeLean: 0.08,
    windupArmL: 0.11, windupArmR: 0.18, strikeArmL: -0.04, strikeArmR: 0.08,
    windupElbowL: 0.14, windupElbowR: 0.2, strikeElbowL: 0.06, strikeElbowR: -0.08,
    windupTwist: 0.12, strikeTwist: -0.06, headWindup: -0.03, headStrike: 0.06,
    headYaw: 0.08, windupYaw: 0.07, strikeYaw: -0.04,
    hitLean: 0.11, hitHead: 0.12,
    chargeArm: 0.04, clothFlutter: 1.25,
  },
  brute: {
    walkCadence: 4.25, runCadence: 6.7, cadencePerMeter: 1.6,
    legAmp: 0.42, armAmp: 0.25, kneeBase: 0.18, kneeAmp: 0.5,
    armOut: 0.05, runArmOut: 0.1, torsoYaw: 0.1,
    bob: 0.045, roll: 0.09, idleSway: 0.025, breath: 0.016, breathRate: 1.0,
    lean: 0.05, runLean: 0.24, windupLean: 0.18, strikeLean: -0.28, chargeLean: 0.4,
    windupArmL: 1.75, windupArmR: 1.75, strikeArmL: -0.2, strikeArmR: -0.2,
    windupElbowL: 0.85, windupElbowR: 0.85, strikeElbowL: 0.0, strikeElbowR: 0.0,
    windupTwist: 0.08, strikeTwist: -0.14, headWindup: -0.08, headStrike: 0.2,
    headYaw: 0.05, windupYaw: 0.04, strikeYaw: -0.05,
    hitLean: 0.14, hitHead: 0.18,
    chargeArm: 0.35, clothFlutter: 0.7,
  },
  bomber: {
    walkCadence: 8.6, runCadence: 13.6, cadencePerMeter: 3.1,
    legAmp: 0.66, armAmp: 0.48, kneeBase: 0.16, kneeAmp: 0.95,
    armOut: 0.06, runArmOut: 0.16, torsoYaw: 0.2,
    bob: 0.032, roll: 0.055, idleSway: 0.06, breath: 0.014, breathRate: 2.2,
    lean: 0.03, runLean: 0.2, windupLean: 0.12, strikeLean: -0.24, chargeLean: 0.3,
    windupArmL: 0.55, windupArmR: 0.55, strikeArmL: -0.25, strikeArmR: -0.25,
    windupElbowL: 0.9, windupElbowR: 0.9, strikeElbowL: 0.2, strikeElbowR: 0.2,
    windupTwist: 0.12, strikeTwist: -0.2, headWindup: -0.08, headStrike: 0.16,
    headYaw: 0.2, windupYaw: 0.1, strikeYaw: -0.12,
    hitLean: 0.2, hitHead: 0.25,
    chargeArm: 0.3, clothFlutter: 1.8,
  },
  wisp: {
    walkCadence: 0, runCadence: 0, cadencePerMeter: 0,
    legAmp: 0, armAmp: 0, kneeBase: 0, kneeAmp: 0,
    armOut: 0, runArmOut: 0, torsoYaw: 0,
    bob: 0, roll: 0.03, idleSway: 0.045, breath: 0, breathRate: 1,
    lean: 0, runLean: 0, windupLean: 0, strikeLean: 0, chargeLean: 0,
    windupArmL: 0, windupArmR: 0, strikeArmL: 0, strikeArmR: 0,
    windupElbowL: 0, windupElbowR: 0, strikeElbowL: 0, strikeElbowR: 0,
    windupTwist: 0, strikeTwist: 0, headWindup: 0, headStrike: 0,
    headYaw: 0, windupYaw: 0, strikeYaw: 0,
    hitLean: 0, hitHead: 0,
    chargeArm: 0, clothFlutter: 1.6,
  },
};

/* ------------------------------------------------------------------ */
/*  stalker geometry                                                  */
/* ------------------------------------------------------------------ */

function buildStalker(b, elite) {
  const paperColor = elite ? C.brass : C.paper;
  const sealColor = elite ? C.emberHot : C.vermilion;

  // pelvis + waist
  b.sphere("matte", "hips", C.ink2, [0, 0.94, 0.04], [0.16, 0.14, 0.12], [0, 0, 0], 8, 6);
  b.limb("matte", "spine", C.ink, [0, 0.95, 0.04], [0, 1.12, 0.02], 0.11, 0.15, 7);
  b.limb("matte", "chest", C.ink, [0, 1.1, 0.02], [0, 1.37, -0.11], 0.15, 0.19, 7);
  b.sphere("matte", "chest", C.ink2, [0, 1.35, -0.11], [0.2, 0.19, 0.15], [0, 0, 0], 8, 6);
  b.sphere("matte", "chest", C.ink2, [0, 1.41, 0.02], [0.155, 0.115, 0.11], [0, 0, 0], 7, 5);

  // spine ridge, like knuckles of bamboo under the skin
  for (let i = 0; i < 5; i++) {
    const y = 1.04 + i * 0.075;
    const z = 0.085 - i * 0.004 + Math.sin(i * 0.5) * 0.012;
    b.cone("matte", "chest", i % 2 ? C.bambooDark : C.ink3, [0, y, z], 0.035, 0.07 + i * 0.006, [0.5, 0, 0], 4);
  }

  // ribs
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const y = 1.37 - i * 0.075;
      b.limb("matte", "chest", i === 1 ? C.bambooDark : C.ink3,
        [s * 0.02, y, -0.235], [s * 0.17, y - 0.015, -0.13], 0.012, 0.015, 5, 0.02);
      b.limb("matte", "chest", C.ink3,
        [s * 0.17, y - 0.015, -0.13], [s * 0.21, y - 0.03, -0.04], 0.012, 0.009, 5, 0.02);
    }
    // sharp bamboo shoulder splinters
    for (let i = 0; i < 3; i++) {
      const bx = s * (0.22 + i * 0.035);
      const by = 1.45 + i * 0.015;
      const bz = -0.02 - i * 0.035;
      b.limb("matte", s < 0 ? "shoulderL" : "shoulderR",
        i === 1 ? C.bamboo : C.bambooDark,
        [bx, by, bz], [bx + s * 0.12, by + 0.17 + i * 0.03, bz - 0.08], 0.022, 0.004, 5, 0.02);
    }
  }

  // neck
  b.limb("matte", "head", C.ink2, [0, 1.4, -0.1], [0, 1.55, -0.25], 0.055, 0.045, 6);

  // paper talismans across the chest
  b.talisman("chest", {
    x: -0.075, y: 1.39, z: -0.265, yaw: PI - 0.1, tiltZ: -0.18,
    width: 0.075, height: 0.29, color: paperColor, sealColor, taper: 0.7, bend: 0.02,
  });
  b.talisman("chest", {
    x: 0.08, y: 1.36, z: -0.25, yaw: PI + 0.12, tiltZ: 0.2,
    width: 0.06, height: 0.22, color: C.paperAged, sealColor, taper: 0.75, bend: 0.02,
  });

  // glowing sternum crack
  b.box("glow", "chest", C.ember, [0, 1.3, -0.255], [0.014, 0.16, 0.008], [0, 0, 0.16], 0);
  b.box("glow", "chest", C.ember, [0.035, 1.38, -0.255], [0.01, 0.075, 0.006], [0, 0, -0.55], 0);
  b.box("glow", "chest", C.ember, [-0.03, 1.24, -0.245], [0.008, 0.06, 0.006], [0, 0, 0.5], 0);

  // head: angular ink skull with a carved bamboo mask
  b.sphere("matte", "head", C.ink2, [0, 1.64, -0.28], [0.15, 0.19, 0.15], [0, 0, 0], 8, 6);
  b.cone("matte", "head", C.ink, [0, 1.51, -0.33], 0.09, 0.18, [PI, 0, 0], 6);
  b.box("matte", "head", C.ink3, [0, 1.64, -0.415], [0.2, 0.17, 0.035], [0.08, 0, 0], 0.03);
  // pale bamboo-grain mask plates around the eyes
  for (const s of [-1, 1]) {
    b.box("matte", "head", C.boneDark, [s * 0.06, 1.72, -0.423], [0.095, 0.022, 0.012], [0, 0, s * 0.18], 0.02);
    b.box("matte", "head", C.boneDark, [s * 0.105, 1.61, -0.415], [0.022, 0.1, 0.012], [0, 0, s * 0.1], 0.02);
    b.sphere("matte", "head", C.charcoal, [s * 0.058, 1.67, -0.432], [0.047, 0.035, 0.012], [0, 0, 0], 6, 4, 0.01);
    b.box("glow", "head", C.emberHot, [s * 0.058, 1.67, -0.446], [0.017, 0.058, 0.006], [0, 0, s * 0.16], 0);
    b.sphere("halo", "head", C.ember, [s * 0.058, 1.67, -0.436], [0.038, 0.056, 0.024], [0, 0, s * 0.16], 6, 4, 0);
  }
  // jaw teeth
  for (let i = 0; i < 3; i++) {
    b.cone("matte", "head", C.bone, [(-1 + i) * 0.035, 1.55, -0.385], 0.008, 0.045, [0, 0, 0], 4, 0.02);
  }
  // paper veil on one side of the face
  b.talisman("head", {
    x: -0.16, y: 1.72, z: -0.24, yaw: -0.3, tiltZ: 0.2,
    width: 0.06, height: 0.26, color: paperColor, seal: null, marks: true, taper: 0.5, bend: 0.015,
  });
  // crown of bamboo splinters
  for (let i = 0; i < 4; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * (0.03 + (i >> 1) * 0.045);
    const y = 1.73 + (i >> 1) * 0.025;
    b.limb("matte", "crown", i % 3 === 0 ? C.bamboo : C.bambooDark,
      [x, y, -0.27 + side * 0.015],
      [x + side * 0.1, y + 0.23 + i * 0.015, -0.17 - (i >> 1) * 0.05],
      0.026, 0.003, 5, 0.03);
  }

  // arms
  for (const s of [-1, 1]) {
    const sh = s < 0 ? "shoulderL" : "shoulderR";
    const el = s < 0 ? "elbowL" : "elbowR";
    const hd = s < 0 ? "handL" : "handR";
    const shoulder = [s * 0.23, 1.38, -0.09];
    const elbow = [s * 0.35, 1.09, -0.13];
    const wrist = [s * 0.44, 0.79, -0.22];

    b.sphere("matte", sh, C.ink2, shoulder, [0.07, 0.065, 0.07], [0, 0, 0], 7, 5);
    b.limb("matte", sh, C.ink, shoulder, elbow, 0.055, 0.043, 7);
    // ragged sleeve strip at the shoulder
    b.talisman(sh, {
      x: s * 0.28, y: 1.4, z: -0.1, yaw: s < 0 ? -PI / 2 : PI / 2, tiltZ: s * 0.2,
      width: 0.075, height: 0.2, color: s < 0 ? C.paperAged : C.ink3, seal: null,
      marks: false, rows: 2, taper: 0.6,
    });
    b.sphere("matte", el, C.ink2, elbow, [0.048, 0.048, 0.048], [0, 0, 0], 6, 5);
    b.limb("matte", el, C.ink, elbow, wrist, 0.043, 0.031, 7);
    b.bandY("matte", el, C.bambooDark, [s * 0.39, 0.95, -0.16], 0.045, 0.045, 0.035, 8, 0.02);
    b.bandY("matte", el, C.paperAged, [s * 0.41, 0.87, -0.19], 0.037, 0.037, 0.028, 8, 0.02);
    b.sphere("matte", hd, C.ink2, wrist, [0.042, 0.055, 0.036], [0, 0, 0], 6, 5);

    // three long bamboo-blade claws
    for (let i = 0; i < 3; i++) {
      const spread = (i - 1) * 0.035;
      const base = [wrist[0] + s * 0.015 + spread, wrist[1] - 0.02, wrist[2] - 0.02 + i * 0.025];
      const mid = [base[0] + s * (0.02 + i * 0.01), base[1] - 0.13, base[2] - 0.08];
      const tip = [mid[0] + s * 0.035, mid[1] - 0.11, mid[2] - 0.06];
      b.limb("matte", hd, i === 1 ? C.bamboo : C.bambooLight, base, mid, 0.017, 0.009, 5, 0.02);
      b.limb("matte", hd, i === 1 ? C.bambooLight : C.bone, mid, tip, 0.009, 0.002, 5, 0.02);
    }
    // thumb claw
    b.limb("matte", hd, C.bambooDark,
      [wrist[0] + s * 0.02, wrist[1] - 0.03, wrist[2] + 0.02],
      [wrist[0] + s * 0.08, wrist[1] - 0.1, wrist[2] + 0.06],
      0.014, 0.002, 4, 0.02);
  }

  // legs
  for (const s of [-1, 1]) {
    const th = s < 0 ? "thighL" : "thighR";
    const kn = s < 0 ? "kneeL" : "kneeR";
    const ft = s < 0 ? "footL" : "footR";
    const hip = [s * 0.11, 0.91, 0.04];
    const knee = [s * 0.13, 0.53, 0.07];
    const ankle = [s * 0.13, 0.13, 0.02];

    b.limb("matte", th, C.ink, hip, knee, 0.075, 0.05, 7);
    b.bandY("matte", th, C.bambooDark, [s * 0.12, 0.73, 0.055], 0.068, 0.06, 0.04, 8, 0.02);
    b.sphere("matte", kn, C.ink2, knee, [0.055, 0.06, 0.055], [0, 0, 0], 6, 5);
    b.cone("matte", kn, C.bambooDark, [s * 0.14, 0.58, -0.015], 0.06, 0.13, [0.15, 0, 0], 5, 0.02);
    b.limb("matte", kn, C.ink, knee, ankle, 0.048, 0.031, 7);
    b.bandY("matte", kn, C.paperAged, [s * 0.13, 0.36, 0.035], 0.045, 0.043, 0.035, 8, 0.02);
    b.bandY("matte", kn, C.bambooDark, [s * 0.13, 0.23, 0.02], 0.037, 0.035, 0.03, 8, 0.02);
    // foot
    b.box("matte", ft, C.ink, [s * 0.13, 0.055, -0.075], [0.12, 0.08, 0.3], [0.03, 0, 0], 0.03);
    b.box("matte", ft, C.strawDark, [s * 0.13, 0.022, -0.08], [0.14, 0.035, 0.34], [0.02, 0, 0], 0.03);
    for (let i = 0; i < 3; i++) {
      b.cone("matte", ft, C.boneDark, [s * 0.13 + (i - 1) * 0.035, 0.045, -0.24], 0.015, 0.07, [-PI / 2, 0, 0], 4, 0.02);
    }
  }

  // torn talisman skirt
  const skirt = [
    { bone: "clothF", x: -0.07, z: -0.105, y: 0.99, yaw: PI + 0.12, w: 0.1, h: 0.46, c: paperColor, seal: true },
    { bone: "clothF", x: 0.07, z: -0.1, y: 0.98, yaw: PI - 0.16, w: 0.085, h: 0.38, c: C.paperAged, seal: true },
    { bone: "clothL", x: -0.16, z: 0.03, y: 0.99, yaw: -PI / 2 + 0.2, w: 0.085, h: 0.4, c: C.ink3, seal: false },
    { bone: "clothL", x: -0.17, z: -0.05, y: 0.97, yaw: -PI / 2 - 0.38, w: 0.06, h: 0.32, c: C.paperAged, seal: true },
    { bone: "clothR", x: 0.16, z: 0.03, y: 0.99, yaw: PI / 2 - 0.18, w: 0.09, h: 0.35, c: paperColor, seal: true },
    { bone: "clothR", x: 0.17, z: -0.04, y: 0.97, yaw: PI / 2 + 0.34, w: 0.055, h: 0.28, c: C.ink3, seal: false },
    { bone: "clothB", x: -0.06, z: 0.17, y: 0.98, yaw: 0.08, w: 0.11, h: 0.4, c: C.paperAged, seal: true },
    { bone: "clothB", x: 0.07, z: 0.16, y: 0.97, yaw: -0.12, w: 0.075, h: 0.31, c: C.ink3, seal: false },
  ];
  for (const s of skirt) {
    b.talisman(s.bone, {
      x: s.x, y: s.y, z: s.z, yaw: s.yaw, tiltZ: (s.x > 0 ? 1 : -1) * 0.08,
      width: s.w, height: s.h, color: s.c, sealColor: s.seal ? sealColor : null,
      seal: s.seal ? C.paperWarm : null, marks: true, taper: 0.62, bend: 0.04,
    });
  }

  // belt: dark cord, brass fasteners
  b.bandY("matte", "hips", C.leather, [0, 0.985, 0.04], 0.15, 0.135, 0.045, 10, 0.02);
  for (const s of [-1, 1]) {
    b.sphere("sheen", "hips", C.brass, [s * 0.08, 0.985, -0.1], [0.018, 0.018, 0.012], [0, 0, 0], 6, 4, 0.01);
  }

  // ember glints on the knuckles
  for (const s of [-1, 1]) {
    b.sphere("glow", s < 0 ? "handL" : "handR", C.ember, [s * 0.44, 0.81, -0.25], [0.014, 0.014, 0.01], [0, 0, 0], 5, 3, 0);
  }

  // subtle elite gold trim
  if (elite) {
    b.bandY("sheen", "chest", C.brass, [0, 1.41, -0.09], 0.2, 0.16, 0.018, 10, 0.02);
    b.torus("sheen", "hips", C.brass, [0, 0.94, -0.1], 0.047, 0.007, [PI / 2, 0, 0], [1, 1, 1], 4, 10);
  }
}

/* ------------------------------------------------------------------ */
/*  guard geometry                                                    */
/* ------------------------------------------------------------------ */

function buildGuard(b, elite) {
  const paperColor = elite ? C.brass : C.paperWarm;
  const sealColor = elite ? C.emberHot : C.vermilion;

  // under-robe and body
  b.sphere("matte", "hips", C.ink2, [0, 0.96, 0], [0.22, 0.16, 0.17], [0, 0, 0], 8, 6);
  b.limb("matte", "spine", C.ink2, [0, 0.94, 0], [0, 1.16, 0], 0.17, 0.2, 7);
  b.limb("matte", "chest", C.ink, [0, 1.12, 0], [0, 1.43, 0], 0.2, 0.24, 7);
  b.sphere("matte", "chest", C.ink2, [0, 1.39, 0], [0.25, 0.2, 0.19], [0, 0, 0], 8, 6);

  // lamellar rows: alternating bamboo slats and brass-studded plates
  const rowY = [1.07, 1.18, 1.29, 1.4];
  for (let r = 0; r < rowY.length; r++) {
    const y = rowY[r];
    const rx = 0.235 - r * 0.006;
    const rz = 0.17 - r * 0.004;
    const count = 8;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + (r % 2) * 0.18;
      const px = Math.sin(a) * rx;
      const pz = Math.cos(a) * rz;
      const isBrass = (i + r) % 3 === 0;
      const bucket = isBrass ? "sheen" : "matte";
      const color = isBrass ? (elite ? C.emberHot : C.brass) : (i % 2 ? C.bambooDark : C.ink3);
      b.box(bucket, "chest", color,
        [px, y + (i % 2) * 0.006, pz],
        [0.085, 0.085, 0.022],
        [0, a, 0], 0.025);
      if (isBrass) {
        b.sphere("sheen", "chest", C.brassDark, [px * 1.04, y + 0.022, pz * 1.04], [0.008, 0.008, 0.006], [0, 0, 0], 5, 3, 0.01);
      }
    }
    // dark under-strap between rows
    b.bandY("matte", "chest", C.leather, [0, y - 0.047, 0], rx + 0.002, rz + 0.002, 0.012, 12, 0.02);
  }

  // chest talisman and red cord
  b.talisman("chest", {
    x: -0.06, y: 1.47, z: -0.195, yaw: PI - 0.05, tiltZ: -0.1,
    width: 0.08, height: 0.24, color: paperColor, sealColor, taper: 0.78, bend: 0.02,
  });
  b.limb("matte", "chest", C.vermilion, [-0.12, 1.47, -0.17], [0.11, 1.28, -0.2], 0.012, 0.012, 5, 0.02);

  // shoulder guards: layered slats
  for (const s of [-1, 1]) {
    const sh = s < 0 ? "shoulderL" : "shoulderR";
    for (let i = 0; i < 3; i++) {
      const off = i * 0.035;
      b.box("matte", sh, i % 2 ? C.bambooDark : (elite ? C.brass : C.ink3),
        [s * (0.33 + off), 1.51 - i * 0.035, 0.01],
        [0.24, 0.045, 0.27], [0, 0, s * -0.22], 0.03);
    }
    b.sphere("sheen", sh, C.brass, [s * 0.31, 1.56, -0.03], [0.022, 0.022, 0.02], [0, 0, 0], 6, 4, 0.01);
    b.talisman(sh, {
      x: s * 0.35, y: 1.47, z: 0.03, yaw: s < 0 ? -PI / 2 : PI / 2, tiltZ: s * 0.15,
      width: 0.055, height: 0.2, color: C.vermilion, seal: null, marks: false, taper: 0.55,
    });

    // upper arm, bracer, glove
    const el = s < 0 ? "elbowL" : "elbowR";
    const hd = s < 0 ? "handL" : "handR";
    const shoulder = [s * 0.28, 1.47, 0];
    const elbow = s < 0 ? [-0.37, 1.24, -0.04] : [0.41, 1.3, -0.02];
    const wrist = s < 0 ? [-0.42, 1.03, -0.12] : [0.38, 1.18, -0.06];
    b.limb("matte", sh, C.ink2, shoulder, elbow, 0.075, 0.06, 7);
    b.sphere("matte", el, C.ink2, elbow, [0.06, 0.06, 0.06], [0, 0, 0], 6, 5);
    b.limb("matte", el, C.ink, elbow, wrist, 0.06, 0.043, 7);
    // linen wraps
    for (let i = 0; i < 3; i++) {
      const t = 0.22 + i * 0.18;
      const p = mid3(elbow, wrist, t);
      b.bandY("matte", el, i % 2 ? C.paperAged : C.leather, p, 0.055, 0.055, 0.022, 8, 0.025);
    }
    b.sphere("matte", hd, C.leather, wrist, [0.046, 0.05, 0.04], [0, 0, 0], 6, 5);
    b.sphere("matte", hd, C.leatherLight, [wrist[0], wrist[1] - 0.02, wrist[2] - 0.015], [0.045, 0.04, 0.05], [0, 0, 0], 6, 4);
    b.bandY("matte", hd, C.vermilion, [wrist[0], wrist[1] + 0.035, wrist[2]], 0.045, 0.045, 0.018, 8, 0.02);
  }

  // legs: baggy trousers, wrapped shins, armoured knees, sandals
  for (const s of [-1, 1]) {
    const th = s < 0 ? "thighL" : "thighR";
    const kn = s < 0 ? "kneeL" : "kneeR";
    const ft = s < 0 ? "footL" : "footR";
    const hip = [s * 0.13, 0.94, 0];
    const knee = [s * 0.14, 0.54, 0.01];
    const ankle = [s * 0.14, 0.14, 0];
    b.limb("matte", th, C.ink2, hip, knee, 0.095, 0.075, 7);
    b.sphere("matte", kn, C.ink2, knee, [0.075, 0.07, 0.075], [0, 0, 0], 6, 5);
    b.box("matte", kn, C.bambooDark, [s * 0.14, 0.6, -0.06], [0.11, 0.11, 0.03], [0.15, 0, 0], 0.03);
    b.limb("matte", kn, C.ink, knee, ankle, 0.075, 0.05, 7);
    for (let i = 0; i < 3; i++) {
      const y = 0.46 - i * 0.1;
      b.bandY("matte", kn, i % 2 ? C.paperAged : C.leather, [s * 0.14, y, 0.01], 0.068 - i * 0.008, 0.066 - i * 0.008, 0.03, 8, 0.02);
    }
    b.box("matte", ft, C.leather, [s * 0.14, 0.06, -0.06], [0.13, 0.08, 0.3], [0, 0, 0], 0.03);
    b.box("matte", ft, C.strawDark, [s * 0.14, 0.022, -0.07], [0.15, 0.03, 0.34], [0, 0, 0], 0.03);
    b.bandY("matte", ft, C.vermilion, [s * 0.14, 0.12, 0.02], 0.075, 0.07, 0.025, 8, 0.02);
  }

  // helmeted head under a broad straw hat
  b.limb("matte", "head", C.ink2, [0, 1.47, 0], [0, 1.61, 0], 0.07, 0.06, 6);
  b.sphere("matte", "head", C.ink2, [0, 1.71, -0.01], [0.145, 0.17, 0.14], [0, 0, 0], 8, 6);
  // lower face wrap
  b.box("matte", "head", C.ink3, [0, 1.66, -0.135], [0.22, 0.1, 0.04], [0.05, 0, 0], 0.03);
  for (const s of [-1, 1]) {
    b.box("glow", "head", C.emberHot, [s * 0.06, 1.73, -0.145], [0.04, 0.014, 0.006], [0, 0, s * 0.08], 0);
    b.sphere("halo", "head", C.ember, [s * 0.06, 1.73, -0.152], [0.05, 0.026, 0.02], [0, 0, s * 0.08], 5, 4, 0);
  }
  // hat
  b.cone("matte", "hat", elite ? C.brass : C.straw, [0, 1.93, 0], 0.36, 0.22, [0, 0, 0], 12, 0.045);
  b.bandY("matte", "hat", C.strawDark, [0, 1.83, 0], 0.355, 0.355, 0.025, 14, 0.03);
  b.torus("sheen", "hat", C.brass, [0, 1.85, -0.02], 0.28, 0.011, [PI / 2, 0, 0], [1, 1, 1], 4, 14);
  b.bandY("matte", "hat", C.vermilion, [0, 1.86, 0], 0.23, 0.23, 0.025, 12, 0.02);
  // chin cords
  for (const s of [-1, 1]) {
    b.limb("matte", "head", C.vermilionDark, [s * 0.19, 1.83, -0.02], [s * 0.09, 1.62, -0.11], 0.005, 0.005, 4, 0.01);
  }
  // hanging hat talisman
  b.talisman("hat", {
    x: 0.18, y: 1.83, z: 0.1, yaw: 0.2, tiltZ: 0.25, width: 0.055, height: 0.19,
    color: paperColor, sealColor, taper: 0.6, bend: 0.03,
  });

  // long ember rifle, held upright at the right side
  const butt = [0.46, 0.9, 0.16];
  const grip = [0.38, 1.18, -0.06];
  const barrelA = [0.44, 1.48, -0.2];
  const muzzle = [0.58, 2.14, -0.42];
  // stock, receiver, fore-stock
  b.boxBetween("matte", "weapon", C.leatherLight, butt, grip, 0.11, 0.15, 0.03);
  b.boxBetween("matte", "weapon", C.leather, mid3(butt, grip, 0.06), mid3(butt, grip, 0.94), 0.06, 0.025, 0.02);
  b.limb("sheen", "weapon", C.brassDark, mid3(butt, grip, 0.0), mid3(butt, grip, 0.085), 0.072, 0.072, 8, 0.02);
  b.boxBetween("matte", "weapon", C.ink2, grip, barrelA, 0.115, 0.09, 0.03);
  b.boxBetween("matte", "weapon", C.leatherLight, mid3(grip, barrelA, 0.25), mid3(barrelA, muzzle, 0.38), 0.082, 0.075, 0.025);
  b.boxBetween("sheen", "weapon", C.steel, mid3(grip, barrelA, 0.7), barrelA, 0.09, 0.075, 0.02);
  // matchlock hammer, lock plate and trigger guard
  b.box("sheen", "weapon", C.brassDark, [0.43, 1.22, 0.0], [0.035, 0.13, 0.075], [0.1, 0.1, 0.12], 0.02);
  b.limb("sheen", "weapon", C.steelLight, [0.41, 1.24, -0.02], [0.44, 1.31, -0.08], 0.012, 0.008, 5, 0.02);
  b.torus("sheen", "weapon", C.brassDark, [0.37, 1.11, -0.05], 0.05, 0.009, [PI / 2, 0.24, 0], [1, 1, 1], 4, 10);
  // leather wraps at the wrist and lock
  for (const t of [0.16, 0.38, 0.72]) {
    const p = mid3(grip, barrelA, t);
    const dir = [barrelA[0] - grip[0], barrelA[1] - grip[1], barrelA[2] - grip[2]];
    const len = Math.hypot(dir[0], dir[1], dir[2]);
    const a = [p[0] - (dir[0] / len) * 0.014, p[1] - (dir[1] / len) * 0.014, p[2] - (dir[2] / len) * 0.014];
    const bb = [p[0] + (dir[0] / len) * 0.014, p[1] + (dir[1] / len) * 0.014, p[2] + (dir[2] / len) * 0.014];
    b.limb("matte", "weapon", C.leather, a, bb, 0.062, 0.06, 7, 0.02);
  }
  // barrel + brass bands
  b.limb("sheen", "weapon", C.steelLight, barrelA, muzzle, 0.032, 0.019, 8, 0.03);
  b.limb("sheen", "weapon", C.steel, mid3(barrelA, muzzle, 0.02), mid3(barrelA, muzzle, 0.7), 0.014, 0.009, 6, 0.02);
  for (const t of [0.2, 0.48, 0.76]) {
    const p = mid3(barrelA, muzzle, t);
    const dir = [muzzle[0] - barrelA[0], muzzle[1] - barrelA[1], muzzle[2] - barrelA[2]];
    const len = Math.hypot(dir[0], dir[1], dir[2]);
    const a = [p[0] - (dir[0] / len) * 0.017, p[1] - (dir[1] / len) * 0.017, p[2] - (dir[2] / len) * 0.017];
    const bb = [p[0] + (dir[0] / len) * 0.017, p[1] + (dir[1] / len) * 0.017, p[2] + (dir[2] / len) * 0.017];
    b.limb("sheen", "weapon", C.brass, a, bb, 0.036, 0.036, 8, 0.02);
  }
  // sights
  {
    const dir = [muzzle[0] - barrelA[0], muzzle[1] - barrelA[1], muzzle[2] - barrelA[2]];
    const len = Math.hypot(dir[0], dir[1], dir[2]);
    const rear = mid3(barrelA, muzzle, 0.1);
    const front = mid3(barrelA, muzzle, 0.88);
    b.box("sheen", "weapon", C.brassDark, [rear[0], rear[1] + 0.035, rear[2]], [0.015, 0.03, 0.05], [0, 0, 0], 0.01);
    b.box("sheen", "weapon", C.brass, [front[0], front[1] + 0.033, front[2]], [0.012, 0.045, 0.016], [0, 0, 0], 0.01);
  }
  // flared glowing muzzle
  b.limb("sheen", "weapon", C.steelLight, mid3(barrelA, muzzle, 0.9), muzzle, 0.034, 0.03, 8, 0.02);
  b.limb("glow", "weapon", C.ember, mid3(barrelA, muzzle, 0.955), muzzle, 0.034, 0.031, 8, 0);
  b.sphere("glow", "weapon", C.emberHot, [muzzle[0], muzzle[1], muzzle[2]], [0.026, 0.026, 0.022], [0, 0, 0], 5, 4, 0);
  b.sphere("halo", "weapon", C.ember, [muzzle[0], muzzle[1], muzzle[2]], [0.06, 0.055, 0.05], [0, 0, 0], 5, 4, 0);
  // trigger guard, red charm and a paper ammo tag
  b.torus("sheen", "weapon", C.brassDark, [0.2, 1.09, -0.24], 0.048, 0.008, [PI / 2, 0.24, 0], [1, 1, 1], 4, 10);
  for (let i = 0; i < 3; i++) {
    b.limb("matte", "weapon", C.vermilion, [0.4 + i * 0.01, 1.0, 0.2], [0.41 + i * 0.018, 0.83 - i * 0.01, 0.24], 0.007, 0.004, 4, 0.01);
  }
  b.sphere("sheen", "weapon", C.brass, [0.405, 1.0, 0.2], [0.019, 0.019, 0.019], [0, 0, 0], 6, 4, 0.01);
  b.talisman("weapon", {
    x: 0.36, y: 1.05, z: 0.08, yaw: 0.1, tiltZ: 0.18, width: 0.045, height: 0.13,
    color: paperColor, sealColor, taper: 0.6, bend: 0.01, marks: false,
  });
  // red tassel hanging from the barrel band
  b.limb("matte", "weapon", C.vermilion, [0.46, 1.78, -0.26], [0.54, 1.62, -0.3], 0.008, 0.006, 4, 0.01);
  b.cone("matte", "weapon", C.vermilionDark, [0.545, 1.59, -0.302], 0.024, 0.11, [PI, 0, 0.2], 5, 0.02);

  // sash: wide red waistband, hanging tails
  b.bandY("matte", "hips", C.vermilion, [0, 1.0, 0], 0.235, 0.19, 0.075, 12, 0.03);
  b.bandY("sheen", "hips", C.brassDark, [0, 1.02, 0], 0.24, 0.195, 0.012, 12, 0.02);
  b.sphere("matte", "hips", C.vermilionDark, [0, 1.0, -0.2], [0.07, 0.045, 0.045], [0, 0, 0], 6, 5);
  b.talisman("clothB", {
    x: -0.08, y: 0.97, z: 0.18, yaw: 0.12, tiltZ: -0.12, width: 0.12, height: 0.62,
    color: C.vermilion, seal: null, marks: false, taper: 0.62, bend: 0.06,
  });
  b.talisman("clothB", {
    x: 0.1, y: 0.95, z: 0.17, yaw: -0.14, tiltZ: 0.14, width: 0.09, height: 0.5,
    color: C.vermilionDark, seal: null, marks: false, taper: 0.6, bend: 0.05,
  });
  b.talisman("clothL", {
    x: -0.2, y: 0.95, z: 0.02, yaw: -PI / 2 + 0.18, tiltZ: 0.1, width: 0.07, height: 0.38,
    color: C.vermilion, seal: null, marks: false, taper: 0.65,
  });

  // tassets
  for (const [bone, x, z, yaw] of [
    ["clothF", -0.1, -0.16, PI + 0.1], ["clothF", 0.1, -0.16, PI - 0.1],
    ["clothR", 0.19, 0, PI / 2 - 0.15], ["clothL", -0.19, 0, -PI / 2 + 0.15],
  ]) {
    b.talisman(bone, {
      x, y: 0.95, z, yaw, tiltZ: x > 0 ? 0.08 : -0.08,
      width: 0.1, height: 0.3, color: C.ink3, seal: null, marks: false, taper: 0.7, bend: 0.02,
    });
  }

  // belt pouch and paper scroll
  b.sphere("matte", "hips", C.leather, [0.2, 0.94, -0.1], [0.06, 0.075, 0.04], [0, 0, 0], 6, 5);
  b.limb("matte", "hips", C.paperAged, [-0.2, 0.98, -0.12], [-0.24, 0.86, -0.14], 0.025, 0.025, 6, 0.02);
  b.torus("matte", "hips", C.vermilion, [-0.22, 0.93, -0.13], 0.027, 0.006, [0.2, 0, 0.2], [1, 1, 1], 4, 8);

  if (elite) {
    b.bandY("sheen", "chest", C.brass, [0, 1.45, 0], 0.25, 0.2, 0.018, 12, 0.02);
    b.sphere("sheen", "hat", C.emberHot, [0, 1.99, 0], [0.03, 0.03, 0.03], [0, 0, 0], 6, 4, 0.01);
  }
}

/* ------------------------------------------------------------------ */
/*  brute geometry                                                    */
/* ------------------------------------------------------------------ */

function buildBrute(b, elite) {
  // belly and chest masses
  b.sphere("matte", "hips", C.ink2, [0, 0.9, 0.02], [0.3, 0.22, 0.26], [0, 0, 0], 9, 6);
  b.sphere("matte", "chest", C.ink2, [0, 1.04, 0.02], [0.55, 0.48, 0.44], [0, 0, 0], 10, 7);
  b.sphere("matte", "chest", C.ink3, [0, 1.02, -0.34], [0.35, 0.34, 0.15], [0, 0, 0], 8, 6);
  b.sphere("matte", "chest", C.ink, [0, 1.43, 0.04], [0.54, 0.29, 0.35], [0, 0, 0], 9, 6);
  b.sphere("matte", "chest", C.ink3, [0, 1.27, -0.36], [0.36, 0.25, 0.1], [0, 0, 0], 8, 6);

  // ember cracks across the belly
  const cracks = [
    [0.0, 1.04, -0.455, 0.31, 0.18, 0.022],
    [-0.1, 1.16, -0.445, 0.15, -0.75, 0.018],
    [0.11, 0.92, -0.43, 0.14, 0.92, 0.018],
    [-0.16, 0.98, -0.42, 0.1, -0.45, 0.015],
    [0.07, 1.19, -0.435, 0.11, 0.55, 0.015],
    [0.15, 1.07, -0.435, 0.08, 1.1, 0.014],
    [0.03, 1.25, -0.42, 0.07, -1.2, 0.014],
  ];
  for (const [x, y, z, len, rot, w] of cracks) {
    b.box("glow", "chest", C.ember, [x, y, z], [w, len, 0.008], [0, 0, rot], 0);
  }

  // stone / bamboo shoulder slabs
  for (const s of [-1, 1]) {
    const sh = s < 0 ? "shoulderL" : "shoulderR";
    b.sphere("matte", sh, C.ink2, [s * 0.42, 1.5, 0.02], [0.2, 0.16, 0.2], [0, 0, 0], 7, 5);
    for (let i = 0; i < 3; i++) {
      b.box("matte", sh, i === 1 ? C.stone : C.stoneDark,
        [s * (0.46 + i * 0.035), 1.58 - i * 0.045, 0.02],
        [0.3 - i * 0.03, 0.075, 0.34 - i * 0.02],
        [0, 0, s * -0.18], 0.05);
      b.box("matte", sh, i === 2 ? C.bamboo : C.bambooDark,
        [s * (0.47 + i * 0.03), 1.55 - i * 0.05, -0.02],
        [0.32 - i * 0.03, 0.025, 0.36 - i * 0.02],
        [0, 0, s * -0.18], 0.04);
    }
    for (let i = 0; i < 4; i++) {
      b.sphere("sheen", sh, C.brassDark, [s * (0.35 + i * 0.055), 1.61, -0.13 + i * 0.07], [0.014, 0.014, 0.012], [0, 0, 0], 5, 3, 0.01);
    }
    // bamboo spikes rising from the shoulder
    for (let i = 0; i < 2; i++) {
      b.limb("matte", sh, C.bambooDark,
        [s * (0.48 + i * 0.05), 1.63, -0.02 - i * 0.07],
        [s * (0.57 + i * 0.06), 1.82 + i * 0.02, -0.06 - i * 0.1],
        0.035, 0.004, 5, 0.03);
    }
  }

  // arms: thick, fists like boulders
  for (const s of [-1, 1]) {
    const sh = s < 0 ? "shoulderL" : "shoulderR";
    const el = s < 0 ? "elbowL" : "elbowR";
    const hd = s < 0 ? "handL" : "handR";
    const shoulder = [s * 0.42, 1.5, 0.02];
    const elbow = [s * 0.58, 1.2, 0.02];
    const wrist = [s * 0.66, 0.92, -0.08];
    b.limb("matte", sh, C.ink2, shoulder, elbow, 0.14, 0.11, 8);
    b.sphere("matte", el, C.ink2, elbow, [0.12, 0.115, 0.12], [0, 0, 0], 7, 5);
    b.limb("matte", el, C.ink, elbow, wrist, 0.12, 0.14, 8);
    b.bandY("matte", el, C.leather, [s * 0.62, 1.02, -0.02], 0.135, 0.13, 0.055, 9, 0.03);
    b.bandY("matte", el, C.vermilionDark, [s * 0.63, 0.98, -0.03], 0.14, 0.135, 0.025, 9, 0.02);
    b.sphere("matte", hd, C.ink2, [s * 0.66, 0.86, -0.1], [0.17, 0.15, 0.16], [0, 0, 0], 7, 5);
    // brass/stone knuckles
    for (let i = 0; i < 3; i++) {
      b.sphere("sheen", hd, i === 1 ? C.brass : C.stone,
        [s * (0.61 + i * 0.035), 0.9, -0.23 + Math.abs(i - 1) * 0.02],
        [0.035, 0.03, 0.025], [0, 0, 0], 5, 4, 0.02);
    }
    b.cone("matte", hd, C.boneDark, [s * 0.73, 0.84, -0.16], 0.02, 0.07, [PI / 2, 0, s * 0.2], 4, 0.02);
  }

  // legs, stone shin guards, broad feet
  for (const s of [-1, 1]) {
    const th = s < 0 ? "thighL" : "thighR";
    const kn = s < 0 ? "kneeL" : "kneeR";
    const ft = s < 0 ? "footL" : "footR";
    b.limb("matte", th, C.ink2, [s * 0.23, 0.88, 0.02], [s * 0.25, 0.5, 0.05], 0.16, 0.12, 8);
    b.sphere("matte", kn, C.ink2, [s * 0.25, 0.5, 0.05], [0.13, 0.13, 0.13], [0, 0, 0], 7, 5);
    b.limb("matte", kn, C.ink, [s * 0.25, 0.5, 0.05], [s * 0.27, 0.13, 0], 0.12, 0.09, 8);
    b.box("matte", kn, C.stoneDark, [s * 0.27, 0.32, -0.09], [0.19, 0.3, 0.07], [0.06, 0, 0], 0.05);
    b.bandY("matte", kn, C.bambooDark, [s * 0.27, 0.42, 0.02], 0.125, 0.12, 0.04, 9, 0.03);
    b.box("matte", ft, C.ink, [s * 0.27, 0.07, -0.12], [0.25, 0.13, 0.42], [0.02, 0, 0], 0.04);
    b.box("matte", ft, C.strawDark, [s * 0.27, 0.025, -0.14], [0.29, 0.04, 0.48], [0.01, 0, 0], 0.03);
    for (let i = 0; i < 3; i++) {
      b.cone("matte", ft, C.boneDark, [s * 0.27 + (i - 1) * 0.07, 0.07, -0.34], 0.028, 0.1, [-PI / 2, 0, 0], 4, 0.03);
    }
  }

  // head: small, wide jaw, tusks and curved horns
  b.limb("matte", "head", C.ink2, [0, 1.42, -0.02], [0, 1.57, -0.12], 0.14, 0.1, 7);
  b.sphere("matte", "head", C.ink2, [0, 1.67, -0.16], [0.19, 0.17, 0.19], [0, 0, 0], 8, 6);
  b.box("matte", "head", C.ink, [0, 1.7, -0.33], [0.3, 0.07, 0.06], [0.08, 0, 0], 0.04);
  b.sphere("matte", "head", C.ink3, [0, 1.6, -0.28], [0.15, 0.1, 0.1], [0, 0, 0], 7, 5);
  for (const s of [-1, 1]) {
    b.sphere("matte", "head", C.charcoal, [s * 0.07, 1.7, -0.325], [0.045, 0.04, 0.02], [0, 0, 0], 5, 4, 0.01);
    b.sphere("glow", "head", C.ember, [s * 0.07, 1.7, -0.34], [0.022, 0.02, 0.008], [0, 0, 0], 5, 3, 0);
    b.sphere("halo", "head", C.ember, [s * 0.07, 1.7, -0.343], [0.042, 0.028, 0.024], [0, 0, 0], 5, 4, 0);
    b.cone("matte", "head", C.bone, [s * 0.09, 1.58, -0.31], 0.02, 0.09, [0.1, 0, s * 0.12], 4, 0.02);
  }
  // brow ridge
  b.box("matte", "head", C.ink, [0, 1.74, -0.31], [0.32, 0.05, 0.09], [0.1, 0, 0], 0.03);

  // curved horns, built in three tapered segments each
  for (const s of [-1, 1]) {
    const bone = s < 0 ? "hornL" : "hornR";
    const p0 = [s * 0.12, 1.78, -0.14];
    const p1 = [s * 0.25, 1.87, -0.13];
    const p2 = [s * 0.36, 1.97, -0.08];
    const p3 = [s * 0.43, 2.04, 0.02];
    b.limb("matte", bone, C.boneDark, p0, p1, 0.06, 0.048, 6, 0.03);
    b.limb("matte", bone, C.bone, p1, p2, 0.048, 0.032, 6, 0.03);
    b.limb("matte", bone, C.paperWarm, p2, p3, 0.032, 0.008, 5, 0.02);
    b.bandY("sheen", bone, C.brassDark, [s * 0.18, 1.83, -0.14], 0.055, 0.05, 0.03, 7, 0.02);
  }

  // back drum: wide barrel, cream heads, brass rims and red rope
  b.prim("matte", "drum", new THREE.CylinderGeometry(0.34, 0.34, 0.64, 14, 1, false), C.leather,
    [0, 1.46, 0.34], [0, 0, PI / 2], [1, 1, 1], 0.04);
  for (const s of [-1, 1]) {
    // hoops
    b.prim("sheen", "drum", new THREE.TorusGeometry(0.345, 0.022, 4, 18), C.brassDark,
      [s * 0.29, 1.46, 0.34], [0, PI / 2, 0], [1, 1, 1], 0.02);
    // cream drum head
    b.prim("matte", "drum", new THREE.CylinderGeometry(0.335, 0.335, 0.025, 14, 1, false), C.bone,
      [s * 0.318, 1.46, 0.34], [0, 0, PI / 2], [1, 1, 1], 0.035);
    // red seal stamped on both heads
    b.box("matte", "drum", C.vermilionDark, [s * 0.334, 1.46, 0.34], [0.008, 0.12, 0.12], [PI / 4, 0, 0], 0.02);
    b.box("matte", "drum", C.paperWarm, [s * 0.34, 1.46, 0.34], [0.005, 0.055, 0.055], [PI / 4, 0, 0], 0.01);
    // brass tacks around each head rim
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      b.sphere("sheen", "drum", C.brass,
        [s * 0.334, 1.46 + Math.sin(a) * 0.3, 0.34 + Math.cos(a) * 0.3],
        [0.012, 0.012, 0.012], [0, 0, 0], 4, 3, 0.01);
    }
  }
  // red rope wrapping the barrel (rings perpendicular to the drum axis)
  for (const x of [-0.17, 0.17]) {
    b.torus("matte", "drum", C.vermilion, [x, 1.46, 0.34], 0.348, 0.012, [0, PI / 2, 0], [1, 1, 1], 4, 16, 0.02);
  }
  b.torus("matte", "drum", C.vermilionDark, [0, 1.46, 0.34], 0.352, 0.011, [0, PI / 2, 0], [1, 1, 1], 4, 18, 0.02);
  // mallets tucked above the drum
  for (const s of [-1, 1]) {
    b.limb("matte", "drum", C.leatherLight, [s * 0.03, 1.25, 0.6], [s * 0.28, 1.73, 0.5], 0.022, 0.018, 5, 0.02);
    b.sphere("matte", "drum", C.straw, [s * 0.29, 1.75, 0.49], [0.06, 0.06, 0.06], [0, 0, 0], 6, 4, 0.03);
    b.limb("matte", "drum", C.vermilion, [s * 0.29, 1.7, 0.5], [s * 0.32, 1.63, 0.48], 0.008, 0.003, 4, 0.01);
  }

  // rope harness across the chest and back
  b.limb("matte", "chest", C.vermilion, [-0.38, 1.55, -0.14], [0.28, 1.1, -0.42], 0.02, 0.02, 5, 0.02);
  b.limb("matte", "chest", C.vermilion, [0.38, 1.55, -0.14], [-0.28, 1.1, -0.42], 0.02, 0.02, 5, 0.02);
  b.sphere("matte", "chest", C.brassDark, [0, 1.31, -0.44], [0.05, 0.05, 0.025], [0, 0, 0], 6, 4, 0.01);
  b.limb("matte", "chest", C.vermilion, [-0.4, 1.54, 0.1], [-0.16, 1.7, 0.36], 0.018, 0.018, 5, 0.02);
  b.limb("matte", "chest", C.vermilion, [0.4, 1.54, 0.1], [0.16, 1.7, 0.36], 0.018, 0.018, 5, 0.02);
  b.limb("matte", "hips", C.vermilionDark, [-0.24, 0.92, 0.18], [-0.22, 1.36, 0.4], 0.018, 0.018, 5, 0.02);
  b.limb("matte", "hips", C.vermilionDark, [0.24, 0.92, 0.18], [0.22, 1.36, 0.4], 0.018, 0.018, 5, 0.02);

  // loincloth / tattered skirt
  b.bandY("matte", "hips", C.leather, [0, 0.88, 0.02], 0.31, 0.27, 0.07, 10, 0.03);
  b.talisman("clothF", {
    x: -0.08, y: 0.84, z: -0.32, yaw: PI + 0.06, tiltZ: -0.1, width: 0.18, height: 0.42,
    color: C.ink3, seal: null, marks: false, taper: 0.68, bend: 0.05,
  });
  b.talisman("clothF", {
    x: 0.12, y: 0.83, z: -0.31, yaw: PI - 0.08, tiltZ: 0.12, width: 0.14, height: 0.36,
    color: C.ink2, seal: null, marks: false, taper: 0.7, bend: 0.04,
  });
  b.talisman("clothB", {
    x: 0.06, y: 0.83, z: 0.3, yaw: -0.06, tiltZ: 0.1, width: 0.2, height: 0.4,
    color: C.ink3, seal: null, marks: false, taper: 0.65, bend: 0.05,
  });
  b.talisman("clothL", {
    x: -0.31, y: 0.84, z: 0.02, yaw: -PI / 2 + 0.1, tiltZ: 0.12, width: 0.12, height: 0.32,
    color: C.vermilionDark, seal: null, marks: false, taper: 0.6,
  });
  b.talisman("clothR", {
    x: 0.31, y: 0.84, z: 0.02, yaw: PI / 2 - 0.1, tiltZ: -0.12, width: 0.12, height: 0.34,
    color: C.ink3, seal: null, marks: false, taper: 0.6,
  });

  if (elite) {
    b.bandY("sheen", "chest", C.brass, [0, 1.1, 0], 0.57, 0.46, 0.02, 12, 0.02);
    for (const s of [-1, 1]) {
      b.sphere("sheen", s < 0 ? "shoulderL" : "shoulderR", C.brass, [s * 0.5, 1.66, 0.0], [0.035, 0.035, 0.035], [0, 0, 0], 5, 4, 0.02);
    }
  }
}

/* ------------------------------------------------------------------ */
/*  bomber geometry                                                   */
/* ------------------------------------------------------------------ */

function buildBomber(b, elite) {
  const paperColor = elite ? C.brass : C.vermilion;
  const paperAlt = elite ? C.emberHot : C.vermilionBright;

  // thin winding body
  b.sphere("matte", "hips", C.ink2, [0, 0.84, 0], [0.13, 0.11, 0.1], [0, 0, 0], 7, 5);
  b.limb("matte", "spine", C.ink, [0, 0.83, 0], [0, 1.06, 0], 0.085, 0.12, 7);
  b.limb("matte", "chest", C.ink, [0, 1.04, 0], [0, 1.3, 0], 0.12, 0.15, 7);
  b.sphere("matte", "chest", C.ink2, [0, 1.27, 0], [0.17, 0.15, 0.12], [0, 0, 0], 7, 5);

  // ribcage hints
  for (let i = 0; i < 3; i++) {
    const y = 1.29 - i * 0.06;
    for (const s of [-1, 1]) {
      b.limb("matte", "chest", C.ink3, [s * 0.01, y, -0.11], [s * 0.14, y - 0.02, -0.02], 0.009, 0.012, 4, 0.02);
    }
  }

  // red paper wraps, criss-crossing the torso
  b.bandY("matte", "spine", C.leather, [0, 0.99, 0], 0.11, 0.09, 0.06, 8, 0.03);
  b.talisman("chest", {
    x: 0.02, y: 1.36, z: -0.15, yaw: PI - 0.02, tiltZ: 0.45, width: 0.055, height: 0.36,
    color: paperColor, seal: null, marks: false, taper: 0.85, bend: 0.02, bucket: "paper",
  });
  b.talisman("chest", {
    x: -0.02, y: 1.33, z: -0.15, yaw: PI + 0.02, tiltZ: -0.5, width: 0.045, height: 0.32,
    color: paperAlt, seal: null, marks: false, taper: 0.85, bend: 0.02, bucket: "paper",
  });
  b.talisman("spine", {
    x: 0.04, y: 1.12, z: -0.13, yaw: PI - 0.1, tiltZ: 0.55, width: 0.05, height: 0.3,
    color: paperColor, seal: null, marks: false, taper: 0.8, bucket: "paper",
  });
  b.bandY("matte", "chest", C.vermilion, [0, 1.14, 0], 0.155, 0.13, 0.045, 9, 0.03);
  b.bandY("matte", "spine", paperColor, [0, 1.01, 0], 0.115, 0.095, 0.04, 8, 0.03);
  b.talisman("chest", {
    x: 0.1, y: 1.33, z: -0.12, yaw: PI + 0.15, tiltZ: 0.68, width: 0.06, height: 0.25,
    color: C.paperAged, seal: C.vermilion, sealColor: C.ink2, taper: 0.72, bend: 0.02,
  });
  b.talisman("chest", {
    x: -0.11, y: 1.28, z: -0.12, yaw: PI - 0.2, tiltZ: -0.62, width: 0.045, height: 0.2,
    color: paperAlt, seal: null, marks: false, taper: 0.7, bend: 0.02,
  });
  // paper strips around the neck
  for (let i = 0; i < 3; i++) {
    b.talisman("head", {
      x: (i - 1) * 0.11, y: 1.45, z: 0.02, yaw: PI + (i - 1) * 0.4, tiltZ: (i - 1) * 0.2,
      width: 0.045, height: 0.16, color: paperColor, seal: null, marks: false, taper: 0.6,
    });
  }

  // bloated ember knot, caged by dark ribs
  b.sphere("glow", "knot", C.ember, [0, 1.2, -0.19], [0.125, 0.14, 0.1], [0, 0, 0], 9, 7, 0);
  b.sphere("glow", "knot", C.emberHot, [0, 1.21, -0.245], [0.055, 0.065, 0.045], [0, 0, 0], 7, 5, 0);
  b.sphere("halo", "knot", C.ember, [0, 1.2, -0.25], [0.15, 0.16, 0.08], [0, 0, 0], 6, 5, 0);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * PI * 2;
    b.torus("matte", "chest", C.ink3, [0, 1.2, -0.18], 0.135, 0.012,
      [0, a, 0], [1, 1.25, 1], 4, 10, 0.02);
  }
  // pale paper binding over the cage
  b.bandY("matte", "chest", C.paperAged, [0, 1.2, -0.18], 0.125, 0.095, 0.025, 8, 0.02);
  // cracks radiating from the knot
  const crackRots = [0.2, 1.0, -0.8, 1.5, -1.4];
  for (let i = 0; i < crackRots.length; i++) {
    const a = crackRots[i];
    b.box("glow", "chest", C.ember, [Math.sin(a) * 0.15, 1.19 + Math.cos(a) * 0.08, -0.255],
      [0.012, 0.11, 0.006], [0, 0, a], 0);
  }

  // head, wrapped in red paper, ember eyes
  b.limb("matte", "head", C.ink2, [0, 1.35, -0.01], [0, 1.47, -0.03], 0.06, 0.05, 6);
  b.sphere("matte", "head", C.ink2, [0, 1.57, -0.03], [0.14, 0.15, 0.13], [0, 0, 0], 8, 6);
  for (let i = 0; i < 3; i++) {
    b.bandY("matte", "head", i % 2 ? paperColor : paperAlt,
      [0, 1.53 + i * 0.045, -0.02], 0.138, 0.13, 0.025, 9, 0.03);
  }
  b.box("matte", "head", C.paperAged, [-0.1, 1.61, -0.11], [0.04, 0.12, 0.02], [0, 0, 0.2], 0.02);
  for (const s of [-1, 1]) {
    b.sphere("matte", "head", C.charcoal, [s * 0.064, 1.59, -0.155], [0.042, 0.028, 0.012], [0, 0, s * 0.18], 5, 4, 0.01);
    b.box("glow", "head", C.emberHot, [s * 0.064, 1.59, -0.17], [0.036, 0.011, 0.006], [0, 0, s * 0.18], 0);
    b.sphere("halo", "head", C.ember, [s * 0.064, 1.59, -0.173], [0.036, 0.022, 0.014], [0, 0, s * 0.18], 5, 4, 0);
  }
  // crooked ink mouth
  b.box("matte", "head", C.charcoal, [0.02, 1.51, -0.16], [0.08, 0.012, 0.006], [0, 0, 0.2], 0.01);

  // fuse antennae: dark wire + ember tips, weighted to the fuse chain
  for (const [boneA, boneB, ax, az, bx, bz] of [
    ["fuseA1", "fuseA2", 0.07, 0.02, 0.16, 0.1],
    ["fuseB1", "fuseB2", -0.08, 0.02, -0.18, 0.12],
    ["fuseC1", "fuseC2", 0, 0.04, 0.02, 0.16],
  ]) {
    const a = [ax, 1.54, az];
    const m = [bx, 1.69, bz];
    const tip = [bx + (bx - ax) * 0.35, 1.76, bz + (bz - az) * 0.35];
    b.limb("matte", boneA, C.ink3, a, m, 0.012, 0.008, 4, 0.02);
    b.limb("matte", boneB, C.ink3, m, tip, 0.008, 0.002, 4, 0.02);
    b.sphere("glow", boneB, C.ember, tip, [0.018, 0.018, 0.018], [0, 0, 0], 5, 3, 0);
    b.sphere("halo", boneB, C.ember, [tip[0], tip[1], tip[2]], [0.032, 0.032, 0.032], [0, 0, 0], 5, 4, 0);
  }
  // paper tag on a fuse
  b.talisman("fuseA2", {
    x: 0.12, y: 1.7, z: 0.1, yaw: 0.4, tiltZ: 0.3, width: 0.04, height: 0.11,
    color: C.paperAged, seal: C.vermilion, sealColor: C.ink2, marks: false, taper: 0.6,
  });

  // arms with long fingers and paper wrist charms
  for (const s of [-1, 1]) {
    const sh = s < 0 ? "shoulderL" : "shoulderR";
    const el = s < 0 ? "elbowL" : "elbowR";
    const hd = s < 0 ? "handL" : "handR";
    const shoulder = [s * 0.2, 1.31, 0];
    const elbow = [s * 0.28, 1.08, -0.03];
    const wrist = [s * 0.33, 0.86, -0.09];
    b.sphere("matte", sh, C.ink3, shoulder, [0.06, 0.055, 0.06], [0, 0, 0], 6, 5);
    b.limb("matte", sh, C.ink, shoulder, elbow, 0.045, 0.038, 6);
    b.bandY("matte", sh, paperColor, [s * 0.24, 1.21, -0.015], 0.05, 0.05, 0.03, 7, 0.02);
    b.sphere("matte", el, C.ink2, elbow, [0.042, 0.042, 0.042], [0, 0, 0], 5, 4);
    b.limb("matte", el, C.ink, elbow, wrist, 0.037, 0.026, 6);
    b.bandY("matte", el, paperAlt, [s * 0.3, 0.95, -0.05], 0.038, 0.038, 0.025, 7, 0.02);
    b.sphere("matte", hd, C.ink2, wrist, [0.036, 0.045, 0.03], [0, 0, 0], 5, 4);
    for (let i = 0; i < 3; i++) {
      b.limb("matte", hd, C.boneDark,
        [wrist[0] + (i - 1) * 0.018, wrist[1] - 0.01, wrist[2] - 0.02],
        [wrist[0] + (i - 1) * 0.035, wrist[1] - 0.11, wrist[2] - 0.09],
        0.008, 0.002, 4, 0.02);
    }
    b.talisman(el, {
      x: s * 0.31, y: 0.93, z: -0.04, yaw: s < 0 ? -PI / 2 : PI / 2, tiltZ: s * 0.2,
      width: 0.04, height: 0.14, color: paperColor, seal: null, marks: false, taper: 0.5,
    });
  }

  // thin legs, red paper bands
  for (const s of [-1, 1]) {
    const th = s < 0 ? "thighL" : "thighR";
    const kn = s < 0 ? "kneeL" : "kneeR";
    const ft = s < 0 ? "footL" : "footR";
    b.limb("matte", th, C.ink, [s * 0.1, 0.84, 0], [s * 0.12, 0.46, 0.02], 0.055, 0.04, 6);
    b.bandY("matte", th, paperColor, [s * 0.11, 0.68, 0.01], 0.06, 0.055, 0.04, 7, 0.03);
    b.sphere("matte", kn, C.ink2, [s * 0.12, 0.46, 0.02], [0.04, 0.045, 0.04], [0, 0, 0], 5, 4);
    b.limb("matte", kn, C.ink, [s * 0.12, 0.46, 0.02], [s * 0.12, 0.11, 0], 0.04, 0.025, 6);
    b.bandY("matte", kn, paperAlt, [s * 0.12, 0.3, 0.01], 0.036, 0.034, 0.03, 7, 0.02);
    b.limb("matte", ft, C.ink2, [s * 0.12, 0.13, 0], [s * 0.12, 0.035, -0.06], 0.032, 0.025, 5, 0.03);
    b.sphere("matte", ft, C.ink2, [s * 0.12, 0.032, -0.1], [0.05, 0.024, 0.075], [0, 0, 0], 5, 4, 0.03);
    for (let i = 0; i < 3; i++) {
      b.limb("matte", ft, C.boneDark,
        [s * 0.12 + (i - 1) * 0.026, 0.03, -0.15],
        [s * 0.12 + (i - 1) * 0.04, 0.008, -0.22],
        0.009, 0.002, 4, 0.02);
    }
  }

  // chaotic charm skirt
  const charms = [
    { bone: "clothF", x: -0.08, z: -0.11, y: 0.87, yaw: PI + 0.1, w: 0.075, h: 0.4, c: paperColor },
    { bone: "clothF", x: 0.06, z: -0.1, y: 0.86, yaw: PI - 0.2, w: 0.065, h: 0.32, c: paperAlt },
    { bone: "clothF", x: 0.13, z: -0.06, y: 0.86, yaw: PI - 0.55, w: 0.05, h: 0.26, c: C.paperAged },
    { bone: "clothB", x: -0.07, z: 0.11, y: 0.86, yaw: 0.1, w: 0.08, h: 0.36, c: paperColor },
    { bone: "clothB", x: 0.09, z: 0.1, y: 0.85, yaw: -0.15, w: 0.06, h: 0.3, c: paperAlt },
    { bone: "clothL", x: -0.12, z: 0.01, y: 0.87, yaw: -PI / 2 + 0.15, w: 0.065, h: 0.34, c: paperAlt },
    { bone: "clothR", x: 0.12, z: 0.01, y: 0.87, yaw: PI / 2 - 0.15, w: 0.07, h: 0.38, c: paperColor },
  ];
  for (const s of charms) {
    b.talisman(s.bone, {
      x: s.x, y: s.y, z: s.z, yaw: s.yaw, tiltZ: (s.x > 0 ? 1 : -1) * 0.1,
      width: s.w, height: s.h, color: s.c, seal: C.vermilion, sealColor: C.ink2,
      marks: true, taper: 0.55, bend: 0.045, bucket: "paper",
    });
  }
  // belt knot
  b.bandY("matte", "hips", C.ink3, [0, 0.88, 0], 0.14, 0.12, 0.05, 9, 0.03);
  b.sphere("matte", "hips", C.vermilionDark, [0, 0.88, -0.14], [0.05, 0.035, 0.03], [0, 0, 0], 6, 4);
  for (let i = 0; i < 3; i++) {
    b.limb("matte", "hips", C.vermilion, [-0.03 + i * 0.03, 0.86, -0.16], [-0.05 + i * 0.05, 0.72, -0.18], 0.01, 0.004, 4, 0.01);
  }

  if (elite) {
    b.torus("sheen", "head", C.brass, [0, 1.62, -0.02], 0.14, 0.012, [PI / 2, 0, 0], [1, 1, 1], 4, 12);
    b.bandY("sheen", "hips", C.brass, [0, 0.89, 0], 0.145, 0.125, 0.014, 10, 0.02);
  }
}

/* ------------------------------------------------------------------ */
/*  wisp geometry                                                     */
/* ------------------------------------------------------------------ */

function buildWisp(b, elite) {
  const paper = elite ? C.paperWarm : 0xe3cfa5;
  const trim = elite ? C.brass : C.vermilion;

  // paper lantern body (lathe)
  const profile = [
    new THREE.Vector2(0.1, -0.32),
    new THREE.Vector2(0.2, -0.28),
    new THREE.Vector2(0.3, -0.18),
    new THREE.Vector2(0.36, -0.02),
    new THREE.Vector2(0.34, 0.14),
    new THREE.Vector2(0.26, 0.25),
    new THREE.Vector2(0.16, 0.32),
    new THREE.Vector2(0.09, 0.35),
  ];
  b.prim("paper", "lantern", new THREE.LatheGeometry(profile, 12), paper, [0, 1.48, 0], [0, 0, 0], [1, 1, 1], 0.035);

  // vertical bamboo ribs following the profile
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + 0.12;
    for (let k = 0; k < 3; k++) {
      const p0 = profile[k * 2];
      const p1 = profile[k * 2 + 1];
      const y0 = 1.48 + p0.y;
      const y1 = 1.48 + p1.y;
      const r0 = p0.x + 0.004;
      const r1 = p1.x + 0.004;
      b.limb("matte", "lantern", C.strawDark,
        [Math.sin(a) * r0, y0, Math.cos(a) * r0],
        [Math.sin(a) * r1, y1, Math.cos(a) * r1],
        0.01, 0.01, 4, 0.02);
    }
  }
  // horizontal rims
  b.bandY("matte", "lantern", trim, [0, 1.33, 0], 0.33, 0.33, 0.02, 12, 0.02);
  b.bandY("matte", "lantern", C.strawDark, [0, 1.62, 0], 0.28, 0.28, 0.02, 12, 0.02);
  // top and bottom caps
  b.prim("matte", "lantern", new THREE.CylinderGeometry(0.1, 0.16, 0.09, 10, 1, false), C.leather, [0, 1.84, 0], [0, 0, 0], [1, 1, 1], 0.03);
  b.prim("sheen", "lantern", new THREE.CylinderGeometry(0.11, 0.11, 0.02, 10, 1, false), C.brass, [0, 1.89, 0], [0, 0, 0], [1, 1, 1], 0.02);
  b.torus("sheen", "lantern", C.brassDark, [0, 1.93, 0], 0.055, 0.01, [PI / 2, 0, 0], [1, 1, 1], 4, 10);
  b.prim("matte", "lantern", new THREE.CylinderGeometry(0.16, 0.1, 0.08, 10, 1, false), C.leather, [0, 1.15, 0], [0, 0, 0], [1, 1, 1], 0.03);

  // red seal and ink marks on the front paper
  b.box("matte", "lantern", trim, [0.0, 1.47, -0.372], [0.095, 0.095, 0.006], [0, 0, PI / 4], 0.01);
  b.box("matte", "lantern", C.paperWarm, [0.0, 1.47, -0.377], [0.042, 0.042, 0.004], [0, 0, PI / 4], 0.01);
  for (let i = 0; i < 2; i++) {
    b.box("matte", "lantern", C.ink2, [-0.02 + i * 0.055, 1.31, -0.355], [0.012, 0.1, 0.004], [0, 0, 0.15 - i * 0.3], 0.01);
  }

  // eyes: dark sockets, ember cores, soft halos
  for (const s of [-1, 1]) {
    b.sphere("matte", "lantern", C.charcoal, [s * 0.1, 1.53, -0.365], [0.046, 0.076, 0.014], [0, 0, 0], 6, 5, 0.02);
    b.sphere("glow", "lantern", C.emberHot, [s * 0.1, 1.53, -0.388], [0.035, 0.07, 0.012], [0, 0, s * 0.12], 6, 4, 0);
    b.sphere("halo", "lantern", C.ember, [s * 0.1, 1.53, -0.398], [0.039, 0.075, 0.009], [0, 0, s * 0.12], 5, 4, 0);
  }

  // tassel below the lantern
  b.limb("matte", "tassel", C.vermilionDark, [0, 1.18, 0], [0, 1.02, 0], 0.015, 0.012, 5, 0.02);
  b.sphere("matte", "tassel", C.brassDark, [0, 1.17, 0], [0.028, 0.02, 0.028], [0, 0, 0], 5, 4, 0.02);
  b.cone("matte", "tassel", C.vermilion, [0, 1.08, 0], 0.045, 0.12, [PI, 0, 0], 6, 0.03);
  for (let i = 0; i < 4; i++) {
    b.limb("matte", "tassel", i % 2 ? C.vermilionDark : C.vermilion,
      [Math.sin(i * 1.6) * 0.025, 1.08, Math.cos(i * 1.6) * 0.025],
      [Math.sin(i * 1.6) * 0.05, 0.94, Math.cos(i * 1.6) * 0.05], 0.012, 0.003, 4, 0.02);
  }

  // ribbon streamers: two articulated paper segments, red with a cream inner strip
  for (const [boneA, boneB, yawA, yawB, top, mid] of [
    ["ribbonL1", "ribbonL2", -PI / 2 + 0.18, -PI / 2 + 0.3, [-0.27, 1.32, 0.04], [-0.37, 1.08, 0.2]],
    ["ribbonR1", "ribbonR2", PI / 2 - 0.18, PI / 2 - 0.3, [0.27, 1.32, 0.04], [0.37, 1.08, 0.2]],
    ["ribbonB1", "ribbonB2", 0.1, 0.16, [0, 1.3, 0.25], [0.1, 1.06, 0.4]],
  ]) {
    const oxA = Math.sin(yawA);
    const ozA = Math.cos(yawA);
    const oxB = Math.sin(yawB);
    const ozB = Math.cos(yawB);
    b.talisman(boneA, {
      x: top[0], y: top[1], z: top[2], yaw: yawA, tiltX: -0.16, tiltZ: 0.04,
      width: 0.105, height: 0.3, color: C.vermilion, seal: null, marks: false,
      taper: 0.82, bend: 0.045, rows: 3, bucket: "paper",
    });
    b.talisman(boneB, {
      x: mid[0], y: mid[1], z: mid[2], yaw: yawB, tiltX: -0.22, tiltZ: -0.04,
      width: 0.09, height: 0.38, color: C.vermilionDark, seal: null, marks: false,
      taper: 0.55, bend: 0.055, rows: 3,
    });
    b.talisman(boneA, {
      x: top[0] + oxA * 0.006, y: top[1] - 0.02, z: top[2] + ozA * 0.006,
      yaw: yawA, tiltX: -0.16, tiltZ: 0.04, width: 0.036, height: 0.25,
      color: C.paperWarm, seal: null, marks: false, taper: 0.7, bend: 0.03, rows: 2, bucket: "paper",
    });
    b.talisman(boneB, {
      x: mid[0] + oxB * 0.006, y: mid[1] - 0.02, z: mid[2] + ozB * 0.006,
      yaw: yawB, tiltX: -0.22, tiltZ: -0.04, width: 0.03, height: 0.3,
      color: C.paperAged, seal: null, marks: false, taper: 0.55, bend: 0.04, rows: 2,
    });
  }

  // smoky tail, a chain of tapered segments
  const tailPts = [
    [0, 1.04, -0.01],
    [0, 0.95, 0.1],
    [0, 0.74, 0.22],
    [0, 0.53, 0.32],
    [0, 0.34, 0.36],
    [0, 0.19, 0.3],
  ];
  const tailBones = ["core", "tail1", "tail2", "tail3", "tail4", "tail5"];
  const tailRadii = [0.1, 0.145, 0.14, 0.11, 0.06, 0.012];
  for (let i = 0; i < 5; i++) {
    b.limb("smoke", tailBones[i + 1], 0x435158, tailPts[i], tailPts[i + 1], tailRadii[i], tailRadii[i + 1], 8, 0.04);
    if (i < 4) {
      const p = tailPts[i + 1];
      b.sphere("glow", tailBones[i + 1], i % 2 ? C.ember : C.emberHot, [p[0] + (i % 2 ? 0.04 : -0.03), p[1] + 0.02, p[2] - 0.04],
        [0.018, 0.018, 0.018], [0, 0, 0], 4, 3, 0);
    }
  }
  // little smoke wisps branching from the tail
  b.limb("smoke", "tail2", 0x3c4a50, [0.02, 0.74, 0.22], [0.16, 0.67, 0.3], 0.055, 0.004, 6, 0.03);
  b.limb("smoke", "tail3", 0x3c4a50, [-0.02, 0.53, 0.32], [-0.14, 0.46, 0.42], 0.045, 0.003, 6, 0.03);

  if (elite) {
    b.torus("sheen", "lantern", C.brass, [0, 1.65, 0], 0.27, 0.012, [PI / 2, 0, 0], [1, 1, 1], 4, 14);
    b.bandY("sheen", "lantern", C.brassDark, [0, 1.33, 0], 0.335, 0.335, 0.012, 12, 0.02);
  }
}

/* ------------------------------------------------------------------ */
/*  build model geometry                                              */
/* ------------------------------------------------------------------ */

function buildModel(kind, elite) {
  let specs;
  let builder;
  switch (kind) {
    case "stalker":
      specs = stalkerSpecs();
      builder = new PartBuilder(specs, hashString(`stalker-${elite ? "elite" : "base"}`));
      buildStalker(builder, elite);
      break;
    case "guard":
      specs = guardSpecs();
      builder = new PartBuilder(specs, hashString(`guard-${elite ? "elite" : "base"}`));
      buildGuard(builder, elite);
      break;
    case "brute":
      specs = bruteSpecs();
      builder = new PartBuilder(specs, hashString(`brute-${elite ? "elite" : "base"}`));
      buildBrute(builder, elite);
      break;
    case "bomber":
      specs = bomberSpecs();
      builder = new PartBuilder(specs, hashString(`bomber-${elite ? "elite" : "base"}`));
      buildBomber(builder, elite);
      break;
    case "wisp":
      specs = wispSpecs();
      builder = new PartBuilder(specs, hashString(`wisp-${elite ? "elite" : "base"}`));
      buildWisp(builder, elite);
      break;
    default:
      throw new Error(`enemy-model: unknown kind '${kind}'`);
  }
  return {
    kind,
    specs,
    geos: builder.finish(),
    meta: MODEL_META[kind],
    profile: PROFILES[kind],
  };
}

/* ------------------------------------------------------------------ */
/*  enemy model instance                                              */
/* ------------------------------------------------------------------ */

class EnemyModel {
  constructor(factory, kind, built, elite, serial) {
    this._factory = factory;
    this.kind = kind;
    this.elite = elite;
    this.group = new THREE.Group();
    this.group.name = `enemy-${kind}${elite ? "-elite" : ""}`;

    this.height = built.meta.height;
    this.radius = built.meta.radius;
    this.headY = built.meta.headY;

    const rig = createRig(built.specs, this.group);
    this._bones = rig.bones;
    this._byName = rig.byName;
    this.skeleton = rig.skeleton;
    this._built = built;
    this._profile = built.profile;

    this._b = {};
    for (const name of [
      "root", "hips", "spine", "chest", "head", "crown", "hat",
      "shoulderL", "elbowL", "handL", "shoulderR", "elbowR", "handR",
      "thighL", "kneeL", "footL", "thighR", "kneeR", "footR",
      "clothRoot", "clothF", "clothB", "clothL", "clothR",
      "weapon", "drum", "hornL", "hornR",
      "knot", "fuseA1", "fuseA2", "fuseB1", "fuseB2", "fuseC1", "fuseC2",
      "core", "lantern", "tassel", "tail1", "tail2", "tail3", "tail4", "tail5",
      "ribbonRoot", "ribbonL1", "ribbonL2", "ribbonR1", "ribbonR2", "ribbonB1", "ribbonB2",
    ]) {
      this._b[name] = rig.byName.get(name) || null;
    }

    // positions that the animation offsets from
    this._base = {};
    for (const name of ["hips", "spine", "core", "lantern"]) {
      const bone = this._b[name];
      if (bone) this._base[name] = bone.position.clone();
    }

    /* ---- materials + skinned meshes ---- */
    this.materials = [];
    this._ownedMaterials = [];
    const meshes = [];
    for (const bucket of ["matte", "sheen", "paper", "glow", "halo", "smoke"]) {
      const geo = built.geos[bucket];
      if (!geo) continue;
      const mat = factory._baseMaterials[bucket].clone();
      this.materials.push(mat);
      this._ownedMaterials.push(mat);
      const mesh = new THREE.SkinnedMesh(geo, mat);
      mesh.name = `${kind}-${bucket}`;
      mesh.frustumCulled = false;
      mesh.castShadow = bucket === "matte" || bucket === "sheen";
      mesh.receiveShadow = bucket === "matte" || bucket === "sheen";
      mesh.renderOrder = bucket === "halo" ? 3 : 0;
      mesh.bindMode = THREE.AttachedBindMode;
      this.group.add(mesh);
      mesh.bind(this.skeleton);
      meshes.push({ bucket, mesh });
    }
    this._meshes = meshes;

    // glow / eye anchor, parented to the head/lantern so effects can follow it
    const eyeBone = rig.byName.get(built.meta.eyeBone);
    this.eyeGlow = new THREE.Object3D();
    this.eyeGlow.name = "eyeGlow";
    this.eyeGlow.position.set(built.meta.eyeLocal[0], built.meta.eyeLocal[1], built.meta.eyeLocal[2]);
    if (eyeBone) eyeBone.add(this.eyeGlow);

    /* ---- parts ---- */
    const b = this._b;
    const parts = {};
    if (b.spine || b.core) parts.body = b.spine || b.core;
    if (b.head || b.lantern) parts.head = b.head || b.lantern;
    if (b.shoulderL) parts.armL = b.shoulderL;
    else if (b.ribbonL1) parts.armL = b.ribbonL1;
    if (b.shoulderR) parts.armR = b.shoulderR;
    else if (b.ribbonR1) parts.armR = b.ribbonR1;
    if (b.thighL) parts.legL = b.thighL;
    if (b.thighR) parts.legR = b.thighR;
    if (b.weapon) parts.weapon = b.weapon;
    else if (b.handR) parts.weapon = b.handR;
    if (b.clothRoot) parts.cloth = b.clothRoot;
    else if (b.ribbonRoot) parts.cloth = b.ribbonRoot;
    const glowMesh = meshes.find((m) => m.bucket === "glow");
    parts.glow = glowMesh ? glowMesh.mesh : this.eyeGlow;
    parts.hips = b.hips;
    parts.chest = b.chest;
    parts.elbowL = b.elbowL;
    parts.elbowR = b.elbowR;
    parts.handL = b.handL;
    parts.handR = b.handR;
    parts.kneeL = b.kneeL;
    parts.kneeR = b.kneeR;
    parts.footL = b.footL;
    parts.footR = b.footR;
    parts.tail = b.tail1;
    parts.ribbonL = b.ribbonL1;
    parts.ribbonR = b.ribbonR1;
    parts.drum = b.drum;
    parts.knot = b.knot;
    parts.fuseA = b.fuseA1;
    parts.fuseB = b.fuseB1;
    parts.fuseC = b.fuseC1;
    for (const key of Object.keys(parts)) {
      if (!parts[key]) delete parts[key];
    }
    this.parts = parts;

    /* ---- hit spheres ---- */
    this.hitSpheres = built.meta.spheres.map(([part, x, y, z, r]) => ({
      center: new THREE.Vector3(x, y, z),
      radius: r,
      part,
    }));

    /* ---- contact shadow ---- */
    const shadowMat = factory._baseShadow.clone();
    this.shadow = new THREE.Mesh(factory._shadowGeo, shadowMat);
    this.shadow.name = "contactShadow";
    this.shadow.rotation.x = -PI / 2;
    this.shadow.position.y = 0.018;
    this.shadow.scale.set(this.radius * 3.2, this.radius * 2.9, 1);
    this.shadow.renderOrder = 2;
    this.shadow.receiveShadow = false;
    this.group.add(this.shadow);
    this._shadowMat = shadowMat;
    this._shadowBaseOpacity = shadowMat.opacity;

    /* ---- animation bookkeeping ---- */
    this._serial = serial;
    this._seed = (hashString(kind) % 1000) * 0.01 + serial * 0.6180339887;
    this._phase = this._seed * 3.17;
    this._mode = "idle";
    this._modeTime = 0;
    this._walk = 0;
    this._run = 0;
    this._windup = 0;
    this._strike = 0;
    this._hit = 0;
    this._charge = 0;
    this._idle = 1;
    this._deathT = 0;
    this._fall = 0;
    this._fallSide = serial % 2 === 0 ? 1 : -1;
    this._opacity = 1;
    this._disposed = false;

    const meta = built.meta;
    this._cloth = [];
    for (let i = 0; i < meta.cloth.length; i++) {
      const bone = rig.byName.get(meta.cloth[i]);
      if (bone) this._cloth.push({ bone, phase: i * 1.31 + this._seed * 0.8 });
    }
    this._tail = [];
    for (let i = 0; i < meta.tail.length; i++) {
      const bone = rig.byName.get(meta.tail[i]);
      if (bone) this._tail.push({ bone, i });
    }
    this._fuseChains = meta.fuses.map((chain) => chain.map((name) => rig.byName.get(name)).filter(Boolean));
    this._ribbonChains = meta.ribbons.map((chain) => chain.map((name) => rig.byName.get(name)).filter(Boolean));
    this._tassel = meta.tassel ? rig.byName.get(meta.tassel) : null;
    this._weapon = rig.byName.get("weapon");
    this._weaponBase = this._weapon ? this._weapon.position.clone() : null;

    // fade table: base values so setOpacity can be called repeatedly
    this._fade = this.materials.map((mat) => ({
      mat,
      opacity: mat.opacity,
      transparent: mat.transparent,
      depthWrite: mat.depthWrite,
    }));

    // cache triangle count for debugging / profiling
    let tris = 0;
    for (const bucket of Object.values(built.geos)) {
      if (bucket) tris += bucket.attributes.position.count / 3;
    }
    this.triangles = Math.round(tris);
  }

  /* ------------------------------------------------------------ */
  /*  animation                                                   */
  /* ------------------------------------------------------------ */

  _enterMode(mode) {
    this._mode = mode;
    this._modeTime = 0;
    if (mode === "attack") this._strike = 0;
    if (mode === "death") {
      this._deathT = 0;
      this._fall = 0;
    }
    if (mode === "hit") this._hit = 0;
    if (mode === "windup") this._windup = 0;
  }

  _updateBlends(mode, dt, time, state) {
    if (mode !== this._mode) this._enterMode(mode);
    this._modeTime += dt;

    if (mode === "death") this._deathT = Math.min(this._deathT + dt, 1.2);

    const moving = mode === "walk" || mode === "run" || mode === "charge";
    const walkTarget = moving ? 1 : 0;
    const runTarget = mode === "run" || mode === "charge" ? 1 : 0;
    this._walk = damp(this._walk, walkTarget, 9, dt);
    this._run = damp(this._run, runTarget, 7, dt);
    this._windup = damp(this._windup, mode === "windup" ? 1 : 0, mode === "windup" ? 15 : 8, dt);
    this._hit = damp(this._hit, mode === "hit" ? 1 : 0, 20, dt);
    this._charge = damp(this._charge, mode === "charge" ? 1 : 0, 6, dt);
    this._idle = damp(this._idle, mode === "idle" ? 1 : 0, 3.5, dt);

    const prof = this._profile;
    let cadence = 0;
    if (mode === "walk") cadence = prof.walkCadence;
    else if (mode === "run" || mode === "charge") cadence = prof.runCadence;
    if (state && Number.isFinite(state.speed) && state.speed > 0.12) {
      cadence = clamp(
        state.speed * prof.cadencePerMeter,
        prof.walkCadence * 0.7,
        prof.runCadence * 1.45,
      );
    }
    cadence *= 0.25 + 0.75 * this._walk;
    this._phase += cadence * dt;
    if (this._phase > TAU) this._phase %= TAU;

    let strike = 0;
    if (mode === "attack") {
      const t = this._modeTime;
      if (t < 0.06) strike = -0.3 * (t / 0.06);
      else if (t < 0.18) strike = -0.3 + 1.3 * easeOutCubic((t - 0.06) / 0.12);
      else if (t < 0.36) strike = 1;
      else strike = Math.max(0, 1 - (t - 0.36) / 0.28);
    } else {
      this._strike = damp(this._strike, 0, 9, dt);
      strike = this._strike;
    }
    this._strike = strike;

    this._fall = mode === "death" ? smoothstep(0.04, 0.82, this._deathT) : 0;
  }

  _animateCloth(time) {
    const list = this._cloth;
    if (!list.length) return;
    const walk = this._walk;
    const run = this._run;
    const charge = this._charge;
    const hit = this._hit;
    const fall = this._fall;
    const flutter = this._profile.clothFlutter;
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      const bone = item.bone;
      const p = item.phase;
      const f =
        Math.sin(time * 2.2 + p) * 0.05 +
        Math.sin(time * 3.7 + p * 1.7) * 0.022;
      const step = Math.sin(this._phase + p * 0.45) * 0.075 * walk;
      const drag = (run * 0.17 + charge * 0.12) * flutter;
      bone.rotation.x = (f + step - drag) * flutter + hit * 0.07 + fall * 0.32;
      bone.rotation.z =
        Math.cos(time * 1.55 + p * 1.3) * 0.045 * flutter +
        Math.sin(this._phase * 0.5 + p) * 0.03 * walk +
        fall * this._fallSide * 0.18;
      bone.rotation.y = Math.sin(time * 1.1 + p) * 0.035;
    }
  }

  _animateFuses(time) {
    const chains = this._fuseChains;
    if (!chains.length) return;
    const charge = this._charge;
    const wind = this._windup;
    const strike = this._strike;
    for (let i = 0; i < chains.length; i++) {
      const chain = chains[i];
      for (let j = 0; j < chain.length; j++) {
        const bone = chain[j];
        const amp = (0.12 + j * 0.08) * (1 + charge * 1.7);
        bone.rotation.x =
          Math.sin(time * (5.5 + i * 0.7) + i * 2.1 + j * 0.8) * amp +
          wind * 0.12 + strike * 0.06;
        bone.rotation.z =
          Math.cos(time * (4.6 + i * 0.5) + i * 1.7 + j * 1.1) * amp * 0.85;
      }
    }
  }

  _animateHumanoid(time) {
    const B = this._b;
    const prof = this._profile;
    const phase = this._phase;
    const walk = this._walk;
    const run = this._run;
    const wind = this._windup;
    const strike = this._strike;
    const hit = this._hit;
    const charge = this._charge;
    const idle = this._idle;
    const fall = this._fall;
    const swing = Math.sin(phase);
    const breathe = Math.sin(time * prof.breathRate + this._seed) * prof.breath;
    const bob =
      Math.sin(phase * 2) * prof.bob * walk +
      Math.sin(time * prof.breathRate + this._seed) * prof.breath * (0.35 + idle * 0.65);
    const roll =
      Math.sin(phase) * prof.roll * walk +
      Math.sin(time * 0.6 + this._seed) * prof.idleSway * 0.3 * idle;
    const idleLook = Math.sin(time * 0.55 + this._seed * 1.7) * 0.14 * idle + Math.sin(time * 0.23 + this._seed) * 0.05;

    if (B.root) {
      B.root.position.set(0, 0, 0);
      B.root.rotation.set(0, 0, 0);
      if (fall > 0) {
        B.root.rotation.x = -1.16 * fall;
        B.root.rotation.z = this._fallSide * 0.23 * fall;
        B.root.position.y = -0.02 * fall;
      }
    }

    if (B.hips) {
      const base = this._base.hips;
      B.hips.position.set(
        base.x,
        base.y + bob * 0.55 - (wind * 0.03 + charge * 0.05 + fall * 0.1),
        base.z,
      );
      B.hips.rotation.set(
        0.02 * run,
        Math.sin(phase) * 0.07 * walk + idleLook * 0.2,
        roll * 0.8 + fall * this._fallSide * 0.18,
      );
    }

    if (B.spine) {
      const base = this._base.spine;
      B.spine.position.set(base.x, base.y + bob * 0.45 + breathe * 0.2, base.z);
      B.spine.rotation.set(
        prof.lean - run * prof.runLean + wind * prof.windupLean + strike * prof.strikeLean +
          charge * prof.chargeLean + hit * prof.hitLean + fall * -0.34 + breathe * 0.01,
        -Math.sin(phase) * prof.torsoYaw * walk +
          wind * prof.windupTwist + strike * prof.strikeTwist + idleLook * 0.12,
        -roll * 0.5 + idleLook * prof.idleSway * 0.25 + fall * this._fallSide * 0.22,
      );
    }

    if (B.chest) {
      B.chest.rotation.set(
        breathe * 0.015 + (wind + strike) * 0.025,
        -Math.sin(phase) * prof.torsoYaw * 0.4 * walk,
        -roll * 0.2,
      );
    }

    if (B.head) {
      B.head.rotation.set(
        -bob * 1.4 - run * 0.04 + wind * prof.headWindup + strike * prof.headStrike +
          hit * prof.hitHead + fall * -0.5 + breathe * 0.02,
        idleLook + wind * prof.windupYaw + strike * prof.strikeYaw,
        -roll * 0.28 + fall * this._fallSide * 0.28,
      );
    }

    if (B.shoulderL) {
      const out = prof.armOut + run * prof.runArmOut;
      B.shoulderL.rotation.set(
        -swing * prof.armAmp * walk + wind * prof.windupArmL + strike * prof.strikeArmL +
          hit * 0.12 + fall * 0.45 + charge * prof.chargeArm,
        wind * prof.windupYaw + strike * prof.strikeYaw * 0.5,
        -out - roll * 0.08 - hit * 0.04 + idleLook * 0.05,
      );
      B.shoulderR.rotation.set(
        swing * prof.armAmp * walk + wind * prof.windupArmR + strike * prof.strikeArmR +
          hit * 0.12 + fall * 0.45 + charge * prof.chargeArm,
        -wind * prof.windupYaw - strike * prof.strikeYaw * 0.5,
        out + roll * 0.08 + hit * 0.04 - idleLook * 0.05,
      );
    }

    if (B.elbowL) {
      const base = prof.walkCadence > 0 ? 0.12 : 0;
      B.elbowL.rotation.set(
        base + Math.max(0, swing) * 0.3 * walk + wind * prof.windupElbowL +
          strike * prof.strikeElbowL + hit * 0.15 - fall * 0.15,
        wind * 0.08, 0,
      );
      B.elbowR.rotation.set(
        base + Math.max(0, -swing) * 0.3 * walk + wind * prof.windupElbowR +
          strike * prof.strikeElbowR + hit * 0.15 - fall * 0.15,
        -wind * 0.08, 0,
      );
    }

    if (B.handL) {
      B.handL.rotation.set(wind * 0.1 + strike * 0.2 + hit * 0.1, 0, 0);
      B.handR.rotation.set(wind * 0.12 + strike * 0.26 + hit * 0.1, 0, 0);
    }

    if (B.thighL) {
      const legAmp = prof.legAmp * (1 + run * 0.42);
      const sL = swing;
      const sR = Math.sin(phase + PI);
      B.thighL.rotation.set(
        sL * legAmp * walk + wind * 0.12 + strike * 0.08 + hit * 0.05 + fall * 0.5,
        0,
        -roll * 0.22 + fall * this._fallSide * 0.15,
      );
      B.thighR.rotation.set(
        sR * legAmp * walk + wind * 0.12 + strike * 0.08 + hit * 0.05 + fall * 0.5,
        0,
        -roll * 0.22 + fall * this._fallSide * 0.15,
      );
      const bendL =
        prof.kneeBase +
        Math.max(0, -sL) * prof.kneeAmp * walk * (1 + run * 0.28) +
        wind * 0.1 + hit * 0.12 + fall * 1.0;
      const bendR =
        prof.kneeBase +
        Math.max(0, -sR) * prof.kneeAmp * walk * (1 + run * 0.28) +
        wind * 0.1 + hit * 0.12 + fall * 1.0;
      B.kneeL.rotation.x = -bendL;
      B.kneeR.rotation.x = -bendR;
      if (B.footL) {
        B.footL.rotation.x = -B.thighL.rotation.x * 0.28 - B.kneeL.rotation.x * 0.48 - fall * 0.25;
        B.footR.rotation.x = -B.thighR.rotation.x * 0.28 - B.kneeR.rotation.x * 0.48 - fall * 0.25;
      }
    }

    this._animateCloth(time);
    this._animateFuses(time);

    if (B.crown) {
      B.crown.rotation.x = Math.sin(time * 1.1 + this._seed) * 0.02 + strike * 0.06 + hit * 0.04;
      B.crown.rotation.z = Math.sin(time * 0.8 + this._seed * 1.4) * 0.02;
    }

    if (B.hat) {
      B.hat.rotation.x = -bob * 1.1 + wind * 0.035 + strike * 0.04 + hit * 0.06;
      B.hat.rotation.z = -roll * 0.14 + idleLook * 0.02;
    }

    if (B.drum) {
      B.drum.rotation.x =
        Math.sin(time * 0.8 + this._seed) * 0.012 + hit * 0.06 + strike * 0.05;
      B.drum.rotation.z = roll * 0.22 + Math.sin(phase) * 0.015 * walk;
    }

    if (B.knot) {
      const pulse =
        1 +
        Math.sin(time * 5.5 + this._seed) * 0.055 +
        charge * 0.13 + wind * 0.11 + strike * 0.16 + hit * 0.06;
      B.knot.scale.setScalar(pulse);
      B.knot.rotation.z = Math.sin(time * 7 + this._seed) * 0.04 * (charge + 0.2);
    }

    if (this._weapon && this._weaponBase) {
      // the guard's rifle lifts during windup and kicks back on the shot
      const aim = Math.max(wind, Math.max(0, strike));
      this._weapon.position.set(
        this._weaponBase.x,
        this._weaponBase.y + aim * 0.055 + strike * 0.012,
        this._weaponBase.z + strike * 0.07,
      );
      this._weapon.rotation.set(
        -aim * 1.08 + strike * 0.14 - hit * 0.06,
        aim * 0.05,
        -aim * 0.1 + strike * 0.03,
      );
    }
  }

  _animateWisp(time) {
    const B = this._b;
    const prof = this._profile;
    const wind = this._windup;
    const strike = this._strike;
    const hit = this._hit;
    const charge = this._charge;
    const fall = this._fall;
    const sway =
      Math.sin(time * 0.85 + this._seed * 1.3) * 0.055 +
      Math.sin(time * 0.37 + this._seed) * 0.025;

    if (B.root) {
      B.root.position.set(0, 0, 0);
      B.root.rotation.set(0, 0, 0);
    }

    if (B.core) {
      const base = this._base.core;
      const hover =
        Math.sin(time * 1.6 + this._seed) * 0.06 +
        Math.sin(time * 0.73 + this._seed * 2.1) * 0.025;
      B.core.position.set(
        0,
        base.y + hover - fall * 0.55 + wind * 0.02,
        -strike * 0.34 + wind * 0.09 + hit * 0.07 - charge * 0.03,
      );
      B.core.rotation.set(
        -strike * 0.16 + wind * 0.08 + fall * 0.16,
        Math.sin(time * 0.5 + this._seed) * 0.03,
        sway + fall * 0.7,
      );
    }

    if (B.lantern) {
      const base = this._base.lantern;
      B.lantern.position.set(
        base.x,
        base.y + Math.sin(time * 2.1 + this._seed) * 0.015,
        base.z,
      );
      B.lantern.rotation.set(
        Math.sin(time * 1.2 + this._seed) * 0.045 + wind * 0.12 - strike * 0.18 + fall * 0.3,
        Math.sin(time * 0.7 + this._seed * 1.7) * 0.08,
        Math.sin(time * 0.95 + this._seed * 1.2) * 0.06 - wind * 0.05 + strike * 0.04 + fall * 0.5,
      );
      const pulse =
        1 +
        Math.sin(time * 2.3 + this._seed) * 0.024 +
        charge * 0.07 + wind * 0.055 + strike * 0.035 - fall * 0.35;
      B.lantern.scale.set(
        pulse * (1 + hit * 0.13),
        pulse * (1 - hit * 0.1),
        pulse * (1 + hit * 0.13),
      );
    }

    for (let i = 0; i < this._tail.length; i++) {
      const { bone, i: idx } = this._tail[i];
      const amp = (0.09 + idx * 0.045) * (1 + charge * 0.55);
      bone.rotation.x =
        Math.sin(time * 1.4 + idx * 0.65 + this._seed) * amp + fall * 0.2 + wind * 0.05;
      bone.rotation.z =
        Math.cos(time * 1.1 + idx * 0.5 + this._seed) * amp * 0.8 + fall * 0.25;
      bone.rotation.y = Math.sin(time * 0.9 + idx * 0.4 + this._seed) * 0.04;
    }

    for (let i = 0; i < this._ribbonChains.length; i++) {
      const chain = this._ribbonChains[i];
      for (let j = 0; j < chain.length; j++) {
        const bone = chain[j];
        const amp = (0.11 + j * 0.09) * prof.clothFlutter;
        bone.rotation.x =
          Math.sin(time * 1.9 + i * 1.7 + j * 0.9 + this._seed) * amp +
          wind * 0.06 - strike * 0.12 + fall * 0.35;
        bone.rotation.z =
          Math.cos(time * 1.45 + i * 1.3 + j * 0.7 + this._seed) * amp * 0.85 +
          Math.sin(time * 0.8 + i) * 0.04;
        bone.rotation.y = Math.sin(time * 1.0 + i * 2 + j) * 0.05;
      }
    }

    if (this._tassel) {
      const t = this._tassel;
      t.rotation.x = Math.sin(time * 1.5 + this._seed) * 0.06 + fall * 0.2;
      t.rotation.z = Math.cos(time * 1.25 + this._seed) * 0.06 + sway * 0.4;
    }

  }

  /**
   * Advance the procedural animation.
   * @param {number} dt seconds
   * @param {number} time absolute scene time
   * @param {{mode?: string, speed?: number}} state
   */
  animate(dt, time, state) {
    if (this._disposed) return;
    if (!(dt > 0)) dt = 0;
    dt = Math.min(dt, 0.1);
    const mode = (state && state.mode) || "idle";
    this._updateBlends(mode, dt, time, state);
    if (this.kind === "wisp") this._animateWisp(time);
    else this._animateHumanoid(time);
  }

  /**
   * Fade the whole model uniformly, including its contact shadow.
   * @param {number} v 0..1
   */
  setOpacity(v) {
    const o = clamp(v, 0, 1);
    if (o === this._opacity) return;
    this._opacity = o;
    for (let i = 0; i < this._fade.length; i++) {
      const e = this._fade[i];
      const mat = e.mat;
      mat.opacity = e.opacity * o;
      const transparent = e.transparent || o < 0.999;
      if (mat.transparent !== transparent) {
        mat.transparent = transparent;
        mat.needsUpdate = true;
      }
      mat.depthWrite = transparent ? false : e.depthWrite;
    }
    this._shadowMat.opacity = this._shadowBaseOpacity * o;
    this.group.visible = o > 0.002;
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    this.group.removeFromParent();
    for (let i = 0; i < this._ownedMaterials.length; i++) this._ownedMaterials[i].dispose();
    this._shadowMat.dispose();
    if (this.skeleton && typeof this.skeleton.dispose === "function") this.skeleton.dispose();
    this.group.clear();
    this.eyeGlow = null;
  }
}

/* ------------------------------------------------------------------ */
/*  factory                                                           */
/* ------------------------------------------------------------------ */

export class EnemyModelFactory {
  constructor() {
    this._baseMaterials = {
      matte: new THREE.MeshStandardMaterial({
        vertexColors: true,
        color: 0xffffff,
        roughness: 0.94,
        metalness: 0.0,
        flatShading: true,
        side: THREE.DoubleSide,
        emissive: new THREE.Color(0x080c10),
        emissiveIntensity: 0.32,
      }),
      sheen: new THREE.MeshStandardMaterial({
        vertexColors: true,
        color: 0xffffff,
        roughness: 0.42,
        metalness: 0.38,
        flatShading: true,
        side: THREE.FrontSide,
        emissive: new THREE.Color(0x070605),
        emissiveIntensity: 0.2,
      }),
      paper: new THREE.MeshStandardMaterial({
        vertexColors: true,
        color: 0xffffff,
        roughness: 0.94,
        metalness: 0.0,
        flatShading: true,
        side: THREE.DoubleSide,
        emissive: new THREE.Color(0xff8a3a),
        emissiveIntensity: 0.34,
      }),
      glow: new THREE.MeshStandardMaterial({
        vertexColors: true,
        color: 0x000000,
        roughness: 0.6,
        metalness: 0.0,
        flatShading: true,
        side: THREE.FrontSide,
        emissive: new THREE.Color(C.ember),
        emissiveIntensity: 1.7,
        toneMapped: false,
      }),
      halo: new THREE.MeshStandardMaterial({
        vertexColors: true,
        color: 0x000000,
        roughness: 1,
        metalness: 0,
        flatShading: true,
        side: THREE.DoubleSide,
        emissive: new THREE.Color(C.ember),
        emissiveIntensity: 0.65,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
      smoke: new THREE.MeshStandardMaterial({
        vertexColors: true,
        color: 0xffffff,
        roughness: 1,
        metalness: 0,
        flatShading: false,
        side: THREE.DoubleSide,
        emissive: new THREE.Color(0x111a1e),
        emissiveIntensity: 0.55,
        transparent: true,
        opacity: 0.46,
        depthWrite: false,
      }),
    };
    const tex = makeShadowTexture();
    this._shadowTexture = tex;
    this._baseShadow = new THREE.MeshBasicMaterial({
      map: tex,
      color: 0x000000,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    this._shadowGeo = new THREE.PlaneGeometry(1, 1);
    this._cache = new Map();
    this._serial = 0;
    this._disposed = false;
  }

  _builtFor(kind, elite) {
    const key = `${kind}:${elite ? "elite" : "base"}`;
    let built = this._cache.get(key);
    if (!built) {
      built = buildModel(kind, elite);
      this._cache.set(key, built);
    }
    return built;
  }

  /**
   * Create one enemy model.
   * @param {"stalker"|"guard"|"brute"|"bomber"|"wisp"} kind
   * @param {{elite?: boolean}} [opts]
   * @returns {EnemyModel}
   */
  create(kind, opts = {}) {
    if (this._disposed) throw new Error("enemy-model: factory has been disposed");
    if (!MODEL_META[kind]) throw new Error(`enemy-model: unknown kind '${kind}'`);
    const elite = !!(opts && opts.elite);
    const built = this._builtFor(kind, elite);
    return new EnemyModel(this, kind, built, elite, this._serial++);
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    for (const built of this._cache.values()) {
      for (const geo of Object.values(built.geos)) {
        if (geo) geo.dispose();
      }
    }
    this._cache.clear();
    for (const mat of Object.values(this._baseMaterials)) mat.dispose();
    this._baseShadow.dispose();
    this._shadowGeo.dispose();
    if (this._shadowTexture) this._shadowTexture.dispose();
    this._shadowTexture = null;
  }
}

/* ------------------------------------------------------------------ */
/*  convenience export                                                */
/* ------------------------------------------------------------------ */

let _defaultFactory = null;

/**
 * Convenience wrapper around a module-level shared factory.  Production code
 * should normally hold a single EnemyModelFactory and call .create(), but this
 * makes one-off use painless.
 *
 * @param {"stalker"|"guard"|"brute"|"bomber"|"wisp"} kind
 * @param {{elite?: boolean}} [opts]
 * @returns {EnemyModel}
 */
export function createEnemyModel(kind, opts = {}) {
  if (!_defaultFactory) _defaultFactory = new EnemyModelFactory();
  return _defaultFactory.create(kind, opts);
}
