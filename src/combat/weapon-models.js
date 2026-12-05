import * as THREE from "three";

/**
 * Ember Watch first-person weapon models.
 *
 * Every model is hand-built from low-poly primitives: profile-extruded stocks,
 * lathed muzzle flares, swept tubes for trigger guards / lever loops / cords,
 * and faceted octagonal barrels. The guns point down local -Z, with the sight
 * line at local y = SIGHT_Y (0.066 m). Hip and aim poses are camera-space and
 * place that sight line at the centre of the screen when aiming.
 *
 * Public API (see CONTRACT.md):
 *   WEAPON_MODEL_IDS
 *   createWeaponModel(id, { M })
 */

export const WEAPON_MODEL_IDS = ["rifle", "shotgun", "smg", "cannon"];

/* Local height of the iron sight line.  The sights sit high enough to clear
 * the receiver top strap so the front bead is visible in ADS.  The aim pose
 * uses y = -SIGHT_Y, putting the bead on the crosshair. */
const SIGHT_Y = 0.066;

const UP = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);

/* ------------------------------------------------------------------ */
/*  texture helpers                                                    */
/* ------------------------------------------------------------------ */

/**
 * Draw into a small canvas texture. Returns null in non-browser contexts
 * (e.g. a node geometry check), so the rest of the module stays testable.
 */
function canvasTexture(w, h, draw) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Dark olive linen with a woven grain, matching the nian view model. */
function makeSleeveTexture() {
  return canvasTexture(128, 128, (ctx, s) => {
    ctx.fillStyle = "#595442";
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 2) {
      const v = 0.86 + ((y * 37) % 11) * 0.012;
      ctx.fillStyle = `rgba(${Math.round(96 * v)},${Math.round(90 * v)},${Math.round(68 * v)},1)`;
      ctx.fillRect(0, y, s, 1);
    }
    for (let x = 0; x < s; x += 3) {
      ctx.fillStyle = x % 9 === 0 ? "rgba(20,18,13,.20)" : "rgba(218,207,178,.045)";
      ctx.fillRect(x, 0, 1, s);
    }
    // A handful of worn, dusty patches.
    for (let i = 0; i < 11; i++) {
      const x = (i * 47) % s;
      const y = (i * 71 + 19) % s;
      ctx.fillStyle = i % 2 ? "rgba(33,30,22,.12)" : "rgba(224,211,180,.05)";
      ctx.beginPath();
      ctx.ellipse(x, y, 3 + (i % 4) * 2, 2 + (i % 3), i * 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

/** Warm, tight-grained walnut for the stocks and fore-ends. */
function makeWoodTexture() {
  return canvasTexture(128, 256, (ctx, w, h) => {
    ctx.fillStyle = "#5b3922";
    ctx.fillRect(0, 0, w, h);
    // long grain
    for (let i = 0; i < 64; i++) {
      const x0 = (i * 19 + 7) % w;
      const dark = i % 3 !== 0;
      ctx.strokeStyle = dark
        ? `rgba(35,18,8,${0.08 + (i % 5) * 0.025})`
        : `rgba(143,98,57,${0.06 + (i % 4) * 0.02})`;
      ctx.lineWidth = i % 7 === 0 ? 1.6 : 0.8;
      ctx.beginPath();
      for (let y = 0; y <= h; y += 8) {
        const x = x0 + Math.sin(y * 0.035 + i * 1.7) * (2.2 + (i % 4)) + Math.sin(y * 0.11 + i) * 0.7;
        if (y === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // a couple of small knots
    for (const [x, y, r] of [[34, 72, 7], [95, 176, 5], [61, 222, 4]]) {
      for (let i = 0; i < 4; i++) {
        ctx.strokeStyle = `rgba(31,15,7,${0.22 - i * 0.04})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(x, y, r + i * 2.2, (r + i * 2.2) * 1.8, 0.2, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    // soft wear along the edges
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, "rgba(20,10,4,.16)");
    g.addColorStop(0.18, "rgba(20,10,4,0)");
    g.addColorStop(0.82, "rgba(20,10,4,0)");
    g.addColorStop(1, "rgba(20,10,4,.16)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

/** Torn paper talisman with ink calligraphy and a vermillion seal. */
function makeTalismanTexture(glyph = "火") {
  return canvasTexture(96, 128, (ctx, w, h) => {
    ctx.fillStyle = "#e8d8b6";
    ctx.fillRect(0, 0, w, h);
    // aged edges and stains
    ctx.fillStyle = "rgba(114,86,48,.15)";
    ctx.fillRect(0, 0, w, 4);
    ctx.fillRect(0, h - 5, w, 5);
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = `rgba(110,78,40,${0.03 + (i % 3) * 0.02})`;
      ctx.beginPath();
      ctx.ellipse((i * 31 + 8) % w, (i * 53 + 15) % h, 6 + (i % 4) * 2, 4 + (i % 5), i, 0, Math.PI * 2);
      ctx.fill();
    }
    // cinnabar border and head band
    ctx.strokeStyle = "#9e2b20";
    ctx.lineWidth = 2.5;
    ctx.strokeRect(5.5, 5.5, w - 11, h - 11);
    ctx.fillStyle = "#a02b1f";
    ctx.fillRect(9, 9, w - 18, 5);

    // brush calligraphy
    ctx.fillStyle = "#2a2016";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = '700 56px "Songti SC", "Noto Serif CJK SC", serif';
    ctx.fillText(glyph, w / 2, 61);

    // a couple of dry brush dashes
    ctx.strokeStyle = "rgba(42,32,22,.72)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(24, 96);
    ctx.quadraticCurveTo(42, 91, 58, 98);
    ctx.stroke();

    // seal
    ctx.fillStyle = "#a62b20";
    ctx.fillRect(w / 2 - 15, h - 40, 30, 29);
    ctx.strokeStyle = "#e9dcc0";
    ctx.lineWidth = 1.7;
    ctx.strokeRect(w / 2 - 11, h - 36, 22, 21);
    ctx.fillStyle = "#efe2c7";
    ctx.font = '700 17px "Songti SC", "Noto Serif CJK SC", serif';
    ctx.fillText("岁", w / 2, h - 24);
  });
}

/** A small vermillion paper seal with a cream character. */
function makeSealTexture(glyph = "雷") {
  return canvasTexture(64, 64, (ctx, w, h) => {
    ctx.fillStyle = "#a62b20";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#ecdbbd";
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = "#f1e3c6";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = '700 28px "Songti SC", "Noto Serif CJK SC", serif';
    ctx.fillText(glyph, w / 2, h / 2 + 1);
  });
}

/* ------------------------------------------------------------------ */
/*  pose helpers                                                       */
/* ------------------------------------------------------------------ */

function makePose(position, rotation) {
  return {
    position: new THREE.Vector3(position[0], position[1], position[2]),
    rotation: new THREE.Euler(rotation[0], rotation[1], rotation[2], "YXZ"),
  };
}

function countTriangles(object) {
  let tris = 0;
  object.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const g = o.geometry;
    const n = g.index ? g.index.count : g.attributes.position?.count || 0;
    tris += n / 3;
  });
  return Math.round(tris);
}

/**
 * Concatenate non-indexed geometries that share a material. Position, normal
 * and uv are all the view model needs; dropping everything else keeps the
 * merged buffers small and predictable.
 */
function mergeNonIndexed(geos) {
  let total = 0;
  for (const geo of geos) {
    if (!geo.attributes.normal) geo.computeVertexNormals();
    if (!geo.attributes.uv) {
      geo.setAttribute("uv", new THREE.BufferAttribute(
        new Float32Array(geo.attributes.position.count * 2), 2,
      ));
    }
    total += geo.attributes.position.count;
  }
  const position = new Float32Array(total * 3);
  const normal = new Float32Array(total * 3);
  const uv = new Float32Array(total * 2);
  let offset = 0;
  for (const geo of geos) {
    position.set(geo.attributes.position.array, offset * 3);
    normal.set(geo.attributes.normal.array, offset * 3);
    uv.set(geo.attributes.uv.array, offset * 2);
    offset += geo.attributes.position.count;
    geo.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.BufferAttribute(position, 3));
  merged.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  merged.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/* ------------------------------------------------------------------ */
/*  builder                                                            */
/* ------------------------------------------------------------------ */

class WeaponBuilder {
  constructor(id, M) {
    this.id = id;
    this.M = M || {};
    this.group = new THREE.Group();
    this.group.name = `weapon-${id}`;
    this.geometries = [];
    this.materials = [];
    this.textures = [];
    this.parts = {};
    this._sleeveTexture = makeSleeveTexture();
    if (this._sleeveTexture) this.textures.push(this._sleeveTexture);
    this._woodTexture = makeWoodTexture();
    if (this._woodTexture) {
      this._woodTexture.wrapS = this._woodTexture.wrapT = THREE.RepeatWrapping;
      this._woodTexture.repeat.set(2.5, 2);
      this.textures.push(this._woodTexture);
    }
    this._buildMaterials();
  }

  /* ---------------- material bookkeeping ---------------- */

  _trackMaterial(mat) {
    this.materials.push(mat);
    return mat;
  }

  _basic(color, opts = {}) {
    return this._trackMaterial(new THREE.MeshBasicMaterial({ color, ...opts }));
  }

  /** Clone a shared material before tinting it; never mutate M. */
  _mat(base, color, opts = {}) {
    const mat = base && base.isMaterial ? base.clone() : new THREE.MeshStandardMaterial();
    if (color != null && mat.color) mat.color.set(color);
    if (opts.roughness != null) mat.roughness = opts.roughness;
    if (opts.metalness != null) mat.metalness = opts.metalness;
    if (opts.flatShading != null) mat.flatShading = opts.flatShading;
    if (opts.emissive != null && mat.emissive) mat.emissive.set(opts.emissive);
    if (opts.emissiveIntensity != null && "emissiveIntensity" in mat) {
      mat.emissiveIntensity = opts.emissiveIntensity;
    }
    if (opts.envMapIntensity != null) mat.envMapIntensity = opts.envMapIntensity;
    if (opts.side != null) mat.side = opts.side;
    if (opts.clearcoat != null) mat.clearcoat = opts.clearcoat;
    if (opts.map !== undefined) mat.map = opts.map;
    if (opts.colorWrite != null) mat.colorWrite = opts.colorWrite;
    // The tiny view-model UVs are not laid out for a baked AO pass.
    if ("aoMap" in mat) mat.aoMap = null;
    this._trackMaterial(mat);
    return mat;
  }

  _buildMaterials() {
    const M = this.M;
    const m = {};

    m.steel = this._mat(M.darkMetal, 0x34352f, {
      roughness: 0.42, metalness: 0.78, envMapIntensity: 0.85,
    });
    m.steelFlat = this._mat(M.darkMetal, 0x2d2e2a, {
      roughness: 0.46, metalness: 0.76, flatShading: true, envMapIntensity: 0.8,
    });
    m.steelDark = this._mat(M.darkMetal, 0x181917, {
      roughness: 0.55, metalness: 0.62, envMapIntensity: 0.55,
    });
    m.bore = this._basic(0x050505);
    m.brass = this._mat(M.gold, 0xb88a42, {
      roughness: 0.36, metalness: 0.86, envMapIntensity: 1.0,
    });
    m.brassAged = this._mat(M.gold, 0x8e6733, {
      roughness: 0.5, metalness: 0.78, envMapIntensity: 0.82,
    });
    m.brassDark = this._mat(M.gold, 0x5a4323, {
      roughness: 0.58, metalness: 0.7, envMapIntensity: 0.65,
    });
    m.wood = this._mat(M.blackWood, 0xffffff, {
      roughness: 0.82, metalness: 0.0, envMapIntensity: 0.25,
      map: this._woodTexture,
    });
    m.woodLight = this._mat(M.blackWood, 0xffd9b0, {
      roughness: 0.8, metalness: 0.0, envMapIntensity: 0.25,
      map: this._woodTexture,
    });
    m.woodDark = this._mat(M.blackWood, 0x1d120a, {
      roughness: 0.82, metalness: 0.0, envMapIntensity: 0.28,
    });
    m.leather = this._mat(M.cloth, 0x352116, {
      roughness: 0.84, metalness: 0.02, envMapIntensity: 0.3,
    });
    m.leatherLight = this._mat(M.cloth, 0x4a2d1c, {
      roughness: 0.8, metalness: 0.02, envMapIntensity: 0.32,
    });
    m.glove = this._trackMaterial(new THREE.MeshStandardMaterial({
      color: 0x312017,
      roughness: 0.6,
      metalness: 0.02,
      emissive: 0x130b07,
      emissiveIntensity: 0.42,
    }));
    m.gloveHi = this._trackMaterial(new THREE.MeshStandardMaterial({
      color: 0x4a3221,
      roughness: 0.54,
      metalness: 0.03,
      emissive: 0x170e08,
      emissiveIntensity: 0.42,
    }));
    m.gloveStitch = this._trackMaterial(new THREE.MeshStandardMaterial({
      color: 0x1b100b,
      roughness: 0.75,
      metalness: 0.0,
    }));
    m.sleeve = this._trackMaterial(new THREE.MeshStandardMaterial({
      color: 0x6b6450,
      map: this._sleeveTexture,
      roughness: 0.95,
      metalness: 0.0,
      emissive: 0x14120c,
      emissiveIntensity: 0.38,
    }));
    m.cord = this._trackMaterial(new THREE.MeshStandardMaterial({
      color: 0x8e281c,
      roughness: 0.84,
      metalness: 0.02,
      emissive: 0x230503,
      emissiveIntensity: 0.4,
    }));
    m.cordDark = this._trackMaterial(new THREE.MeshStandardMaterial({
      color: 0x6e1a13,
      roughness: 0.88,
      metalness: 0.0,
    }));
    m.bambooPole = this._mat(M.bambooPole, 0x6c8a45, {
      roughness: 0.84, metalness: 0.0, envMapIntensity: 0.35,
    });
    m.bambooNode = this._mat(M.bambooPole, 0x4f6a32, {
      roughness: 0.9, metalness: 0.0, envMapIntensity: 0.28,
    });
    m.cloth = this._mat(M.cloth, 0x5b3b2d, {
      roughness: 0.94, metalness: 0.0, envMapIntensity: 0.3,
    });
    m.bead = this._mat(M.gold, 0xffcf72, {
      roughness: 0.3, metalness: 0.6, envMapIntensity: 0.9,
      emissive: 0x3a2008, emissiveIntensity: 0.55,
    });
    m.paper = this._mat(M.paper, 0xefe3c7, {
      roughness: 0.95, metalness: 0, side: THREE.DoubleSide,
    });
    m.jade = this._trackMaterial(new THREE.MeshStandardMaterial({
      color: 0x608f6c,
      roughness: 0.34,
      metalness: 0.08,
      emissive: 0x0b1a10,
      emissiveIntensity: 0.35,
    }));
    m.redSeal = this._trackMaterial(new THREE.MeshStandardMaterial({
      color: 0xa52b20,
      roughness: 0.82,
      metalness: 0.0,
      emissive: 0x260603,
      emissiveIntensity: 0.25,
    }));
    m.shellPaper = this._trackMaterial(new THREE.MeshStandardMaterial({
      color: 0xa8392a,
      roughness: 0.86,
      metalness: 0.0,
    }));

    for (const [key, mat] of Object.entries(m)) {
      if (mat && mat.isMaterial && !mat.name) mat.name = key;
    }
    this.mats = m;
    this._talismanTex = null;
    this._sealTex = null;
  }

  _talismanMaterial() {
    if (!this._talismanTex) {
      this._talismanTex = makeTalismanTexture("火");
      if (this._talismanTex) this.textures.push(this._talismanTex);
    }
    if (this._talismanTex) {
      return this._trackMaterial(new THREE.MeshStandardMaterial({
        map: this._talismanTex,
        color: 0xffffff,
        roughness: 0.95,
        metalness: 0,
        side: THREE.DoubleSide,
        emissive: 0x2a1408,
        emissiveIntensity: 0.22,
      }));
    }
    return this.mats.paper;
  }

  _sealMaterial() {
    if (!this._sealTex) {
      this._sealTex = makeSealTexture("雷");
      if (this._sealTex) this.textures.push(this._sealTex);
    }
    if (this._sealTex) {
      return this._trackMaterial(new THREE.MeshStandardMaterial({
        map: this._sealTex,
        color: 0xffffff,
        roughness: 0.8,
        metalness: 0,
        side: THREE.DoubleSide,
        emissive: 0x2a0805,
        emissiveIntensity: 0.25,
      }));
    }
    return this.mats.redSeal;
  }

  /* ---------------- geometry helpers ---------------- */

  _geo(geo) {
    this.geometries.push(geo);
    return geo;
  }

  add(geo, mat, { parent = this.group, pos = [0, 0, 0], rot = [0, 0, 0], scale = null } = {}) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    if (scale) mesh.scale.set(scale[0], scale[1], scale[2]);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    parent.add(mesh);
    return mesh;
  }

  box(w, h, d, mat, opts = {}) {
    return this.add(this._geo(new THREE.BoxGeometry(w, h, d)), mat, opts);
  }

  sphere(r, mat, opts = {}) {
    const seg = opts.segments || [8, 6];
    const geo = new THREE.SphereGeometry(r, seg[0], seg[1]);
    return this.add(this._geo(geo), mat, opts);
  }

  capsule(r, len, mat, opts = {}) {
    const geo = new THREE.CapsuleGeometry(
      r, Math.max(0.002, len), opts.capSegments ?? 3, opts.radialSegments ?? 6,
    );
    return this.add(this._geo(geo), mat, opts);
  }

  /** Cylinder whose axis is Y unless rotated by `opts.rot`. */
  cyl(rTop, rBottom, len, seg, mat, opts = {}) {
    const geo = new THREE.CylinderGeometry(
      rTop, rBottom, len, seg, 1, false, opts.thetaStart ?? 0,
    );
    return this.add(this._geo(geo), mat, opts);
  }

  /** Cylinder along Z. First radius is the rear (+Z), second the front. */
  zCyl(rBack, rFront, len, seg, mat, opts = {}) {
    const geo = new THREE.CylinderGeometry(
      rBack, rFront, len, seg, 1, false, opts.thetaStart ?? Math.PI / 8,
    );
    const rot = opts.rot ? [...opts.rot] : [0, 0, 0];
    rot[0] += Math.PI / 2;
    return this.add(this._geo(geo), mat, { ...opts, rot });
  }

  /** Cylinder along X, with rounded caps if desired. */
  xCyl(r, len, seg, mat, opts = {}) {
    const geo = new THREE.CylinderGeometry(
      r, r, len, seg, 1, false, opts.thetaStart ?? 0,
    );
    const rot = opts.rot ? [...opts.rot] : [0, 0, 0];
    rot[2] += Math.PI / 2;
    return this.add(this._geo(geo), mat, { ...opts, rot });
  }

  torus(radius, tube, mat, opts = {}) {
    const geo = new THREE.TorusGeometry(
      radius, tube, opts.radialSegments ?? 4, opts.tubularSegments ?? 10, opts.arc ?? Math.PI * 2,
    );
    return this.add(this._geo(geo), mat, opts);
  }

  /**
   * Side-profile shape in (z, y), extruded symmetrically along X.
   * points: [[z, y], ...] in local weapon space.
   */
  profile(points, width, mat, opts = {}) {
    const shape = new THREE.Shape();
    shape.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0], points[i][1]);
    shape.closePath();
    const bevel = opts.bevel ?? 0.003;
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: width,
      bevelEnabled: bevel > 0,
      bevelSegments: 1,
      bevelSize: bevel,
      bevelThickness: bevel,
      curveSegments: 4,
      steps: 1,
    });
    geo.translate(0, 0, -width / 2);
    geo.rotateY(-Math.PI / 2);
    return this.add(this._geo(geo), mat, opts);
  }

  /** Smooth swept tube through points, used for guards, cords and levers. */
  tube(points, radius, mat, opts = {}) {
    const curve = new THREE.CatmullRomCurve3(
      points.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, "catmullrom", 0.15,
    );
    const geo = new THREE.TubeGeometry(
      curve, opts.tubularSegments ?? 10, radius, opts.radialSegments ?? 5, false,
    );
    return this.add(this._geo(geo), mat, opts);
  }

  /** Lathe profile in (radius, y); default axis is Y. */
  lathe(points, seg, mat, opts = {}) {
    const geo = new THREE.LatheGeometry(
      points.map((p) => new THREE.Vector2(Math.max(0.0001, p[0]), p[1])), seg,
    );
    return this.add(this._geo(geo), mat, opts);
  }

  /** Capsule between two points; the cleanest way to draw fingers/limbs. */
  limb(a, b, r0, r1, mat, opts = {}) {
    const start = new THREE.Vector3(a[0], a[1], a[2]);
    const end = new THREE.Vector3(b[0], b[1], b[2]);
    const dir = new THREE.Vector3().subVectors(end, start);
    const len = dir.length();
    if (len < 1e-5) return null;
    const geo = new THREE.CylinderGeometry(
      r1, r0, len, opts.radialSegments ?? 9, 1, false,
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(start).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(UP, dir.clone().normalize());
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    (opts.parent || this.group).add(mesh);
    this.geometries.push(geo);
    return mesh;
  }

  /** Capsule between two points, useful for fingers. */
  finger(a, b, r, mat, opts = {}) {
    const start = new THREE.Vector3(a[0], a[1], a[2]);
    const end = new THREE.Vector3(b[0], b[1], b[2]);
    const dir = new THREE.Vector3().subVectors(end, start);
    const len = dir.length();
    if (len < 1e-5) return null;
    const geo = new THREE.CapsuleGeometry(
      r, Math.max(0.001, len - r * 2), opts.capSegments ?? 2, opts.radialSegments ?? 5,
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(start).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(UP, dir.clone().normalize());
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    (opts.parent || this.group).add(mesh);
    this.geometries.push(geo);
    return mesh;
  }

  groupAt(name, pos = [0, 0, 0], rot = [0, 0, 0], parent = this.group) {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(pos[0], pos[1], pos[2]);
    g.rotation.set(rot[0], rot[1], rot[2]);
    parent.add(g);
    return g;
  }

  /** A ring that hugs a part, normal aligned to `axis`. */
  band(center, axis, radius, tube, mat, opts = {}) {
    const geo = new THREE.TorusGeometry(
      radius, tube, opts.radialSegments ?? 5, opts.tubularSegments ?? 14,
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(center[0], center[1], center[2]);
    const dir = new THREE.Vector3(axis[0], axis[1], axis[2]).normalize();
    mesh.quaternion.setFromUnitVectors(AXIS_Z, dir);
    if (opts.scale) mesh.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = false;
    (opts.parent || this.group).add(mesh);
    this.geometries.push(geo);
    return mesh;
  }

  /* ---------------- small gun details ---------------- */

  _addScrew(x, y, z, radius = 0.0045, parent = this.group) {
    this.xCyl(radius, 0.0035, 8, this.mats.brassDark, {
      parent, pos: [x, y, z], thetaStart: 0.2,
    });
    // slot
    this.box(0.0012, radius * 1.5, 0.0012, this.mats.steelDark, {
      parent, pos: [x + 0.0022, y, z], rot: [0.4, 0, 0],
    });
  }

  /** Raised scrollwork on a side plate, all in the YZ plane at x. */
  _addScrolls(x, y, z, scale = 1, mat = this.mats.brassDark) {
    const s = scale;
    this.tube([
      [x, y - 0.008 * s, z + 0.012 * s],
      [x, y + 0.004 * s, z + 0.006 * s],
      [x, y + 0.01 * s, z - 0.004 * s],
      [x, y + 0.002 * s, z - 0.014 * s],
      [x, y - 0.008 * s, z - 0.01 * s],
    ], 0.0012 * s, mat, { tubularSegments: 8, radialSegments: 4 });
    this.tube([
      [x, y - 0.014 * s, z + 0.02 * s],
      [x, y - 0.006 * s, z + 0.018 * s],
      [x, y - 0.001 * s, z + 0.01 * s],
    ], 0.001 * s, mat, { tubularSegments: 6, radialSegments: 4 });
    for (const [dy, dz] of [[0.017, 0.018], [-0.018, 0.006], [0.011, -0.02]]) {
      this.sphere(0.0017 * s, mat, { pos: [x, y + dy * s, z + dz * s], segments: [5, 4] });
    }
  }

  /** A small leather tab hanging from a sling loop. */
  _addSlingTab(x, y, z, len = 0.035, side = 1) {
    this.box(0.008, len, 0.02, this.mats.leather, {
      pos: [x, y - len * 0.4, z],
      rot: [0, 0, side * 0.12],
    });
    this.sphere(0.0035, this.mats.brass, {
      pos: [x, y - len * 0.15, z + 0.004], segments: [5, 4],
    });
    this.box(0.0085, 0.0025, 0.021, this.mats.cord, {
      pos: [x, y - len * 0.72, z], rot: [0, 0, side * 0.12],
    });
  }

  /** Red cord knot with three hanging strands and a little brass coin. */
  _addTassel(anchor, opts = {}) {
    const ax = anchor[0];
    const ay = anchor[1];
    const az = anchor[2];
    const len = opts.length ?? 0.07;
    const spread = opts.spread ?? 0.006;
    this.sphere(0.010, this.mats.cord, { pos: [ax, ay, az], segments: [7, 6] });
    this.band([ax, ay + 0.002, az], [0, 1, 0], 0.0085, 0.0028, this.mats.cordDark, {
      tubularSegments: 10,
    });
    // brass coin with a square hole
    if (opts.coin !== false) {
      const coinY = ay - 0.021;
      this.xCyl(0.0118, 0.0026, 12, this.mats.brassAged, {
        pos: [ax + 0.001, coinY, az],
      });
      this.box(0.0034, 0.0034, 0.0032, this.mats.bore, {
        pos: [ax + 0.0024, coinY, az],
      });
      this.band([ax + 0.001, coinY + 0.013, az], [0, 1, 0], 0.0055, 0.0016, this.mats.cordDark, {
        tubularSegments: 8,
      });
    }
    const top = ay - (opts.coin === false ? 0.012 : 0.033);
    for (let i = 0; i < 3; i++) {
      const dx = (i - 1) * spread;
      const dz = (i === 1 ? 0.002 : -0.0015);
      const strandLen = len * (i === 1 ? 1 : 0.86);
      this.limb(
        [ax + dx * 0.35, top, az + dz * 0.3],
        [ax + dx, top - strandLen, az + dz],
        0.0028, 0.0022, this.mats.cord, { radialSegments: 5 },
      );
      this.cyl(0.0012, 0.0032, 0.015, 5, this.mats.cord, {
        pos: [ax + dx, top - strandLen - 0.006, az + dz],
        rot: [0, 0, dx * 4],
      });
    }
  }

  /** A paper talisman tied on with red cord. Face looks roughly at the camera. */
  _addTalisman(top, opts = {}) {
    const w = opts.w ?? 0.05;
    const h = opts.h ?? 0.11;
    const mat = this._talismanMaterial();
    const plane = new THREE.PlaneGeometry(w, h, 1, 3);
    const p = this.add(this._geo(plane), mat, {
      pos: [top[0], top[1] - h * 0.5, top[2]],
      rot: opts.rot ?? [0.08, -0.28, 0.03],
    });
    // cords at the top corners
    this.limb([top[0] - w * 0.35, top[1] + 0.004, top[2]], [top[0], top[1] + 0.028, top[2] - 0.004], 0.0018, 0.0018, this.mats.cordDark, { radialSegments: 4 });
    this.limb([top[0] + w * 0.35, top[1] + 0.004, top[2]], [top[0], top[1] + 0.028, top[2] - 0.004], 0.0018, 0.0018, this.mats.cordDark, { radialSegments: 4 });
    this.band([top[0], top[1] + 0.024, top[2]], [0, 0, 1], 0.004, 0.0015, this.mats.cord, {
      tubularSegments: 8,
    });
    return p;
  }

  /* ---------------- hands and forearms ---------------- */

  _addRightHand({ pos, rot = [0, 0, 0], scale = 1 }) {
    const g = this.groupAt("hand-right", pos, rot);
    g.scale.setScalar(scale);
    const glove = this.mats.glove;
    const hi = this.mats.gloveHi;
    const stitch = this.mats.gloveStitch;

    // Heel of the hand runs back to meet the sleeve, so the wrist reads as one
    // continuous limb instead of a glove floating beside a tube.
    this.limb([0.032, -0.02, 0.028], [0.052, -0.058, 0.078], 0.023, 0.029, glove, {
      parent: g, radialSegments: 8,
    });

    // Palm on the camera side of the grip, flattened rather than spherical.
    this.sphere(0.041, glove, {
      parent: g, pos: [0.028, -0.01, 0.012], scale: [0.58, 1.12, 1.38],
      segments: [10, 8],
    });
    // Padded back of the glove.
    this.sphere(0.03, hi, {
      parent: g, pos: [0.05, -0.012, 0.018], scale: [0.55, 1.06, 1.22],
      segments: [9, 7],
    });
    // Four knuckle mounds and stitch seams across the back.
    for (let i = 0; i < 4; i++) {
      const y = 0.026 - i * 0.019;
      this.sphere(0.0125, hi, {
        parent: g, pos: [0.058, y, 0.002], scale: [0.55, 0.72, 0.86],
        segments: [7, 5],
      });
      this.box(0.0012, 0.014, 0.0014, stitch, {
        parent: g, pos: [0.064, y - 0.004, 0.004], rot: [0, 0, 0.12],
      });
    }
    this.box(0.0012, 0.0012, 0.066, stitch, {
      parent: g, pos: [0.064, 0.038, 0.012],
    });
    this.box(0.0012, 0.0012, 0.066, stitch, {
      parent: g, pos: [0.064, -0.042, 0.018],
    });

    // Four fingers: the proximal segment is visible over the near corner,
    // then the fingers wrap across the front strap of the grip.
    for (let i = 0; i < 4; i++) {
      const y = 0.026 - i * 0.021;
      const base = [0.041, y, 0.014];
      const knuckle = [0.046, y - 0.002, -0.01];
      const mid = [0.014, y - 0.007, -0.041];
      this.finger(base, knuckle, 0.0114, glove, { parent: g, radialSegments: 5, capSegments: 2 });
      this.finger(knuckle, mid, 0.0102, glove, { parent: g, radialSegments: 5, capSegments: 2 });
      this.sphere(0.0112, hi, {
        parent: g, pos: knuckle, scale: [1.0, 0.95, 0.9], segments: [6, 5],
      });
      this.sphere(0.0094, hi, {
        parent: g, pos: mid, scale: [0.95, 0.9, 0.9], segments: [5, 4],
      });
    }

    // Thumb laid across the top/front of the wrist.
    this.finger([0.034, 0.032, 0.034], [0.024, 0.04, 0.0], 0.0124, hi, {
      parent: g, radialSegments: 6, capSegments: 2,
    });
    this.finger([0.024, 0.04, 0.0], [0.002, 0.031, -0.025], 0.0102, hi, {
      parent: g, radialSegments: 6, capSegments: 2,
    });

    // leather glove cuff, red cord and a brass snap
    this.cyl(0.034, 0.036, 0.032, 9, this.mats.leather, {
      parent: g, pos: [0.05, -0.055, 0.072], rot: [0.42, 0.12, 0.14],
    });
    this.band([0.049, -0.049, 0.077], [0.1, 0.28, 1], 0.0345, 0.0025, this.mats.cord, {
      parent: g, tubularSegments: 12,
    });
    this.sphere(0.0042, this.mats.brass, {
      parent: g, pos: [0.066, -0.03, 0.024], segments: [6, 5],
    });
    return g;
  }

  _addLeftHand({ pos, rot = [0, 0, 0], scale = 1 }) {
    const g = this.groupAt("hand-left", pos, rot);
    g.scale.setScalar(scale);
    const glove = this.mats.glove;
    const hi = this.mats.gloveHi;
    const stitch = this.mats.gloveStitch;

    // Heel of the supporting hand reaching down/left into the sleeve.
    this.limb([-0.028, -0.028, 0.032], [-0.052, -0.058, 0.08], 0.022, 0.028, glove, {
      parent: g, radialSegments: 8,
    });

    // Palm on the far (left) side of the fore-end, where it reads from the
    // right-hand hip camera instead of disappearing behind the wood.
    this.sphere(0.04, glove, {
      parent: g, pos: [-0.028, -0.014, 0.004], scale: [0.62, 0.95, 1.35],
      segments: [10, 8],
    });
    this.sphere(0.028, hi, {
      parent: g, pos: [-0.048, -0.02, 0.012], scale: [0.55, 0.85, 1.16],
      segments: [8, 6],
    });
    for (let i = 0; i < 4; i++) {
      const z = 0.032 - i * 0.021;
      this.sphere(0.011, hi, {
        parent: g, pos: [-0.05, 0.008 - i * 0.001, z - 0.006],
        scale: [0.6, 0.82, 0.86], segments: [6, 5],
      });
      this.box(0.0012, 0.0012, 0.014, stitch, {
        parent: g, pos: [-0.053, 0.02, z - 0.006],
      });
    }

    // Four fingers arch over the top of the fore-end toward the camera side.
    for (let i = 0; i < 4; i++) {
      const z = 0.034 - i * 0.021;
      const base = [-0.033, -0.005, z];
      const mid = [-0.006, 0.021, z - 0.002];
      const tip = [0.022, 0.01, z - 0.004];
      this.finger(base, mid, 0.0108, glove, { parent: g, radialSegments: 5, capSegments: 2 });
      this.finger(mid, tip, 0.0097, glove, { parent: g, radialSegments: 5, capSegments: 2 });
      this.sphere(0.0104, hi, {
        parent: g, pos: mid, scale: [0.95, 0.9, 0.9], segments: [6, 5],
      });
      this.sphere(0.0092, hi, {
        parent: g, pos: tip, scale: [0.9, 0.85, 0.85], segments: [5, 4],
      });
    }

    // Thumb braced along the near side of the fore-end.
    this.finger([0.004, -0.014, 0.042], [0.027, -0.02, 0.007], 0.0118, hi, {
      parent: g, radialSegments: 6, capSegments: 2,
    });
    this.finger([0.027, -0.02, 0.007], [0.021, -0.006, -0.02], 0.0098, hi, {
      parent: g, radialSegments: 6, capSegments: 2,
    });

    // cuff, cord and brass snap
    this.cyl(0.033, 0.035, 0.032, 9, this.mats.leather, {
      parent: g, pos: [-0.052, -0.058, 0.077], rot: [0.34, -0.05, -0.2],
    });
    this.band([-0.052, -0.052, 0.082], [0, 0.22, 1], 0.034, 0.0025, this.mats.cord, {
      parent: g, tubularSegments: 12,
    });
    this.sphere(0.004, this.mats.brass, {
      parent: g, pos: [-0.062, -0.042, 0.03], segments: [6, 5],
    });
    return g;
  }

  _addArm(wrist, end, side = 1) {
    const a = wrist;
    const b = end;
    this.limb(a, b, 0.028, 0.046, this.mats.sleeve, { radialSegments: 10 });
    // turned-back cuff at the wrist
    const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    const c0 = new THREE.Vector3(a[0], a[1], a[2]);
    const cuffMid = c0.clone().addScaledVector(dir, 0.022);
    const cuffEnd = c0.clone().addScaledVector(dir, 0.048);
    this.limb(
      [cuffMid.x, cuffMid.y, cuffMid.z],
      [cuffEnd.x, cuffEnd.y, cuffEnd.z],
      0.036, 0.035, this.mats.leather, { radialSegments: 10 },
    );
    const ringPos = c0.clone().addScaledVector(dir, 0.034);
    this.band([ringPos.x, ringPos.y, ringPos.z], [dir.x, dir.y, dir.z], 0.036, 0.0027, this.mats.cord, {
      tubularSegments: 14,
    });
    // a second bracer band further down the forearm
    const b0 = c0.clone().addScaledVector(dir, 0.10);
    const b1 = c0.clone().addScaledVector(dir, 0.132);
    this.limb(
      [b0.x, b0.y, b0.z], [b1.x, b1.y, b1.z],
      0.035, 0.036, this.mats.leatherLight, { radialSegments: 10 },
    );
    this.box(0.0035, 0.0035, 0.014, this.mats.brass, {
      pos: [b1.x + side * 0.005, b1.y + 0.006, b1.z],
      rot: [0.2, 0, side * 0.2],
    });
  }

  /**
   * Both gloved hands plus the two sleeves. The hands are designed in their
   * own local frames: back of the right hand on +X, left hand wrapping over
   * the fore-end. Wrists are derived from the placed hand transforms so the
   * sleeve can never detach from the glove.
   */
  _addHands(cfg) {
    const rightHand = this._addRightHand(cfg.right);
    const leftHand = this._addLeftHand(cfg.left);
    rightHand.updateMatrixWorld(true);
    leftHand.updateMatrixWorld(true);
    const rw = rightHand.localToWorld(new THREE.Vector3(0.052, -0.058, 0.08));
    const lw = leftHand.localToWorld(new THREE.Vector3(-0.052, -0.058, 0.08));
    this._addArm([rw.x, rw.y, rw.z], cfg.rightArmEnd, 1);
    this._addArm([lw.x, lw.y, lw.z], cfg.leftArmEnd, -1);
    return { rightHand, leftHand };
  }

  /* ---------------- shared sight / trigger bits ---------------- */

  _addRearNotch(x, y, z, width = 0.030, height = 0.012) {
    const ear = 0.006;
    // raised base: clears the top strap and keeps the notch above the barrel
    this.box(0.026, 0.015, 0.02, this.mats.steelDark, { pos: [x, y - 0.012, z] });
    this.box(0.018, 0.007, 0.026, this.mats.brassAged, { pos: [x, y - 0.007, z] });
    this.box(width, 0.004, 0.022, this.mats.steel, { pos: [x, y - 0.004, z] });
    this.box(ear, height, 0.012, this.mats.steel, {
      pos: [x - width * 0.27, y + height * 0.5 - 0.004, z],
    });
    this.box(ear, height, 0.012, this.mats.steel, {
      pos: [x + width * 0.27, y + height * 0.5 - 0.004, z],
    });
    // bright notch floor catches the eye at night
    this.box(width * 0.3, 0.0012, 0.006, this.mats.bead, {
      pos: [x, y + 0.0002, z - 0.001],
    });
  }

  _addFrontBead(x, y, z, baseY = SIGHT_Y - 0.014) {
    // taller ramp: bridges from the barrel/rib up to the raised sight line
    this.box(0.014, 0.014, 0.034, this.mats.steel, {
      pos: [x, baseY, z],
      rot: [0.15, 0, 0],
    });
    this.box(0.0032, 0.012, 0.007, this.mats.steel, {
      pos: [x, y - 0.002, z],
    });
    this.sphere(0.004, this.mats.bead, {
      pos: [x, y, z - 0.001], segments: [7, 6],
    });
  }

  _addTriggerGuard(x, y, z, width = 0.048, drop = 0.048) {
    this.tube([
      [x, y + 0.018, z + 0.038],
      [x, y - 0.01, z + 0.035],
      [x, y - drop, z + 0.008],
      [x, y - drop * 0.9, z - 0.022],
      [x, y - 0.005, z - 0.04],
    ], 0.0038, this.mats.steel, {
      tubularSegments: 12, radialSegments: 5,
    }).scale.x = width / 0.02;
    // trigger
    this.tube([
      [x, y + 0.012, z + 0.012],
      [x, y - 0.008, z + 0.006],
      [x, y - 0.023, z - 0.002],
    ], 0.0027, this.mats.steelDark, {
      tubularSegments: 7, radialSegments: 4,
    }).scale.x = 1.8;
  }

  /* ================================================================ */
  /*  RIFLE — 岁火铳 Ember Rifle                                       */
  /* ================================================================ */

  _buildRifle() {
    const m = this.mats;

    /* ---- butt stock, wrist and butt plate ---- */
    this.profile([
      [0.322, 0.006], [0.331, -0.02], [0.316, -0.082], [0.292, -0.106],
      [0.235, -0.094], [0.19, -0.078], [0.125, -0.055], [0.078, -0.034],
      [0.07, 0.01], [0.108, 0.016], [0.17, 0.013], [0.235, 0.012],
      [0.29, 0.009],
    ], 0.052, m.wood, { bevel: 0.0035 });
    this.profile([
      [0.338, 0.006], [0.344, -0.02], [0.326, -0.089], [0.302, -0.111],
      [0.289, -0.104], [0.3, -0.084], [0.315, -0.025], [0.321, 0.004],
    ], 0.056, m.steelDark, { bevel: 0.0025 });
    this._addScrew(0.028, -0.042, 0.316, 0.004);
    this._addScrew(0.028, -0.078, 0.305, 0.004);

    // leather wrist wraps
    for (let i = 0; i < 3; i++) {
      this.band([0, -0.023, 0.118 + i * 0.031], [0, 0, 1], 0.030, 0.0037, m.leather, {
        scale: [0.92, 1.28, 1], tubularSegments: 14,
      });
    }
    this.sphere(0.006, m.brass, { pos: [0.027, -0.014, 0.149], segments: [6, 5] });
    // low leather cheek pad along the comb, visible from above in ADS
    const cheek = this.limb([0, 0.015, 0.16], [0, 0.015, 0.27], 0.009, 0.009, m.leatherLight, {
      radialSegments: 8,
    });
    if (cheek) cheek.scale.set(1.65, 0.62, 1);
    this.box(0.0012, 0.0012, 0.105, m.gloveStitch, {
      pos: [0, 0.021, 0.215], rot: [-0.02, 0, 0],
    });
    for (const z of [0.172, 0.258]) {
      this.sphere(0.0028, m.brass, { pos: [0.0, 0.021, z], segments: [5, 4] });
    }
    // sling swivel and a short leather tab
    this.band([0.027, -0.078, 0.205], [1, 0, 0], 0.011, 0.0028, m.brassAged, {
      tubularSegments: 12,
    });
    this._addSlingTab(0.027, -0.081, 0.205, 0.038);

    /* ---- receiver ---- */
    this.profile([
      [0.084, 0.032], [0.076, -0.026], [-0.092, -0.033], [-0.106, 0.008],
      [-0.101, 0.043], [0.055, 0.05],
    ], 0.05, m.brassAged, { bevel: 0.003 });
    // blackened top strap and tang
    this.box(0.044, 0.006, 0.118, m.steelFlat, { pos: [0, 0.048, -0.01] });
    this.box(0.022, 0.005, 0.055, m.steel, { pos: [0, -0.032, 0.062], rot: [0.08, 0, 0] });
    this.box(0.0035, 0.03, 0.06, m.brass, { pos: [0.026, 0.004, 0.026] });
    this.box(0.004, 0.022, 0.048, m.brassDark, { pos: [0.0275, 0.004, 0.026] });
    this._addScrolls(0.029, 0.006, 0.026, 0.85);
    this._addScrew(0.027, 0.025, 0.06, 0.0045);
    this._addScrew(0.027, -0.019, 0.055, 0.0045);
    this._addScrew(0.027, 0.014, -0.06, 0.0045);
    // loading gate
    this.xCyl(0.0125, 0.004, 12, m.brassAged, { pos: [0.027, -0.005, 0.0] });
    this.box(0.0016, 0.008, 0.013, m.bore, { pos: [0.030, -0.005, -0.002], rot: [0.3, 0, 0] });
    // ejection port / bolt trough
    this.box(0.0018, 0.018, 0.058, m.steelDark, { pos: [0.0255, 0.024, -0.018] });

    /* ---- barrel, rib, magazine tube ---- */
    this.zCyl(0.025, 0.024, 0.095, 8, m.steelFlat, {
      pos: [0, 0.024, -0.14], thetaStart: Math.PI / 8,
    });
    this.zCyl(0.024, 0.019, 0.37, 8, m.steelFlat, {
      pos: [0, 0.024, -0.372], thetaStart: Math.PI / 8,
    });
    this.zCyl(0.019, 0.0215, 0.075, 8, m.steelFlat, {
      pos: [0, 0.024, -0.5945], thetaStart: Math.PI / 8,
    });
    this.zCyl(0.0245, 0.0245, 0.018, 8, m.brassAged, {
      pos: [0, 0.024, -0.641],
    });
    this.torus(0.0152, 0.0018, m.brass, { pos: [0, 0.024, -0.6505] });
    this.add(this._geo(new THREE.CircleGeometry(0.0142, 14)), m.bore, {
      pos: [0, 0.024, -0.6512], rot: [0, Math.PI, 0],
    });
    // top rib and magazine tube
    this.box(0.008, 0.0028, 0.46, m.steel, { pos: [0, 0.045, -0.39] });
    this.zCyl(0.0085, 0.0085, 0.44, 8, m.steel, { pos: [0, 0.003, -0.36] });
    this.zCyl(0.012, 0.012, 0.016, 10, m.brass, { pos: [0, 0.003, -0.585] });
    // barrel band with sling loop
    this.zCyl(0.0265, 0.0265, 0.014, 10, m.brassAged, { pos: [0, 0.024, -0.42] });
    this.box(0.004, 0.032, 0.012, m.brassAged, { pos: [0, 0.006, -0.42] });
    this.band([0.022, 0.006, -0.42], [1, 0, 0], 0.0095, 0.0025, m.brassAged, {
      tubularSegments: 10,
    });
    this._addTassel([0.024, 0.001, -0.42], { length: 0.075, coin: true });

    /* ---- fore-end ---- */
    this.profile([
      [-0.09, 0.012], [-0.098, -0.026], [-0.16, -0.04], [-0.27, -0.043],
      [-0.345, -0.033], [-0.365, -0.011], [-0.362, 0.005], [-0.29, 0.012],
      [-0.18, 0.016], [-0.11, 0.014],
    ], 0.044, m.wood, { bevel: 0.0032 });
    // checkering / grooves along the fore-end side
    for (let i = 0; i < 5; i++) {
      this.box(0.0014, 0.026, 0.0028, m.woodDark, {
        pos: [0.023, -0.021, -0.145 - i * 0.028], rot: [0, 0, 0.25],
      });
    }
    this.box(0.048, 0.034, 0.018, m.brassAged, { pos: [0, -0.016, -0.365] });
    this._addScrew(0.026, -0.016, -0.365, 0.0035);
    this.band([0, -0.02, -0.25], [0, 0, 1], 0.0265, 0.0028, m.leather, {
      scale: [0.9, 1.18, 1], tubularSegments: 12,
    });

    /* ---- sights ---- */
    this._addRearNotch(0, SIGHT_Y, 0.043, 0.03, 0.012);
    // Flat tangent leaf, deliberately below the sight line so it never
    // occludes the notch when aiming.
    this.box(0.021, 0.0022, 0.05, m.brassAged, {
      pos: [0, 0.049, 0.079],
    });
    for (let i = 0; i < 3; i++) {
      this.box(0.0012, 0.0012, 0.01, m.steelDark, {
        pos: [0, 0.0505, 0.067 + i * 0.011],
      });
    }
    this._addFrontBead(0, SIGHT_Y, -0.527);

    /* ---- hammer ---- */
    const hammer = this.groupAt("hammer", [0, 0.024, 0.078]);
    this._addScrew(0, 0, 0, 0.006, hammer);
    this.box(0.013, 0.033, 0.014, m.steel, {
      parent: hammer, pos: [0, 0.008, 0.002], rot: [-0.38, 0, 0],
    });
    this.box(0.017, 0.006, 0.026, m.steelDark, {
      parent: hammer, pos: [0, 0.026, 0.012], rot: [-0.6, 0, 0],
    });
    for (let i = 0; i < 3; i++) {
      this.box(0.0175, 0.0012, 0.002, m.brassAged, {
        parent: hammer, pos: [0, 0.029, 0.008 + i * 0.006], rot: [-0.6, 0, 0],
      });
    }
    this.parts.hammer = hammer;

    /* ---- lever loop (also the trigger guard) ---- */
    const lever = this.groupAt("lever", [0, -0.03, 0.048]);
    const loop = this.tube([
      [0, 0.002, 0.004], [0, -0.031, 0.0], [0, -0.058, -0.026],
      [0, -0.061, -0.058], [0, -0.034, -0.079], [0, 0.008, -0.067],
      [0, 0.014, -0.04],
    ], 0.0042, m.steel, {
      parent: lever, tubularSegments: 14, radialSegments: 5,
    });
    loop.scale.x = 2.05;
    // leather wrap where the hand works the lever
    this.band([0, -0.057, -0.038], [0, 1, 0], 0.0068, 0.0028, m.leather, {
      parent: lever, scale: [2.0, 1, 1], tubularSegments: 10,
    });
    this.sphere(0.0045, m.brass, { parent: lever, pos: [0, -0.034, -0.078], segments: [6, 5] });
    // trigger inside the loop
    this.tube([
      [0, 0.018, 0.017], [0, -0.005, 0.012], [0, -0.02, 0.002],
    ], 0.0027, m.steelDark, {
      tubularSegments: 7, radialSegments: 4,
    }).scale.x = 1.7;
    this.parts.lever = lever;

    /* ---- bolt / slide on the right ---- */
    const slide = this.groupAt("slide", [0, 0.027, -0.022]);
    this.box(0.012, 0.012, 0.05, m.steel, { parent: slide, pos: [0.009, 0, 0] });
    this.xCyl(0.0075, 0.026, 8, m.steelDark, {
      parent: slide, pos: [0.027, 0, 0.012],
    });
    this.sphere(0.0095, m.steel, {
      parent: slide, pos: [0.039, 0, 0.012], segments: [8, 6],
    });
    this.box(0.0015, 0.005, 0.038, m.brassAged, {
      parent: slide, pos: [0.031, 0.008, -0.002],
    });
    this.parts.slide = slide;

    /* ---- hands ---- */
    this._addHands({
      right: { pos: [0, -0.072, 0.073], rot: [-0.22, -0.12, 0.02] },
      left: { pos: [-0.002, 0.0, -0.245], rot: [0.02, 0.04, -0.04], scale: 1.05 },
      rightArmEnd: [0.37, -0.48, 0.145],
      leftArmEnd: [-0.37, -0.475, -0.03],
    });
  }

  /* ================================================================ */
  /*  SHOTGUN — 竹节霰弹 Bamboo Scattergun                             */
  /* ================================================================ */

  _buildShotgun() {
    const m = this.mats;

    /* ---- stock ---- */
    this.profile([
      [0.294, 0.007], [0.304, -0.018], [0.286, -0.077], [0.258, -0.101],
      [0.205, -0.084], [0.15, -0.064], [0.09, -0.041], [0.055, -0.026],
      [0.052, 0.008], [0.1, 0.016], [0.17, 0.013], [0.235, 0.012],
    ], 0.054, m.wood, { bevel: 0.0035 });
    this.profile([
      [0.31, 0.007], [0.316, -0.02], [0.298, -0.084], [0.268, -0.108],
      [0.256, -0.1], [0.27, -0.076], [0.284, -0.022], [0.291, 0.004],
    ], 0.058, m.steelDark, { bevel: 0.0025 });
    this.box(0.058, 0.004, 0.012, m.brassAged, { pos: [0, -0.105, 0.279] });
    for (let i = 0; i < 3; i++) {
      this.band([0, -0.026, 0.12 + i * 0.032], [0, 0, 1], 0.031, 0.0038, m.leather, {
        scale: [0.94, 1.26, 1], tubularSegments: 14,
      });
    }
    this.sphere(0.0055, m.brass, { pos: [0.028, -0.017, 0.15], segments: [6, 5] });
    // low leather cheek pad
    const cheek = this.limb([0, 0.014, 0.17], [0, 0.014, 0.275], 0.0095, 0.0095, m.leatherLight, {
      radialSegments: 8,
    });
    if (cheek) cheek.scale.set(1.7, 0.62, 1);
    this.box(0.0012, 0.0012, 0.096, m.gloveStitch, {
      pos: [0, 0.0205, 0.222], rot: [-0.02, 0, 0],
    });
    for (const z of [0.182, 0.262]) {
      this.sphere(0.0028, m.brass, { pos: [0, 0.0205, z], segments: [5, 4] });
    }
    this.band([0.027, -0.079, 0.214], [1, 0, 0], 0.011, 0.0028, m.brassAged, {
      tubularSegments: 12,
    });
    this._addSlingTab(0.027, -0.082, 0.214, 0.04);

    /* ---- receiver ---- */
    this.profile([
      [0.062, 0.036], [0.052, -0.028], [-0.102, -0.038], [-0.119, 0.006],
      [-0.114, 0.045], [0.03, 0.047],
    ], 0.064, m.steel, { bevel: 0.003 });
    // aged brass side plates with a darker inset panel
    this.box(0.004, 0.05, 0.115, m.brassAged, { pos: [0.033, 0.004, -0.028] });
    this.box(0.0045, 0.034, 0.086, m.brassDark, { pos: [0.0345, 0.004, -0.028] });
    this.box(0.003, 0.042, 0.1, m.brassAged, { pos: [-0.033, 0.004, -0.028] });
    this._addScrolls(0.0365, 0.008, -0.02, 1.0);
    this._addScrew(0.034, 0.024, 0.025, 0.0045);
    this._addScrew(0.034, -0.016, -0.075, 0.0045);
    // top tang, release lever and twin hammers
    this.box(0.026, 0.005, 0.06, m.brassAged, { pos: [0, 0.048, 0.045] });
    this.box(0.014, 0.008, 0.022, m.steel, { pos: [0, 0.053, -0.035] });
    this.box(0.004, 0.006, 0.028, m.brass, { pos: [0, 0.058, -0.035] });
    for (const x of [-0.017, 0.017]) {
      this.box(0.011, 0.026, 0.012, m.steel, {
        pos: [x, 0.041, 0.058], rot: [-0.42, 0, 0],
      });
      this.box(0.014, 0.005, 0.018, m.steelDark, {
        pos: [x, 0.053, 0.069], rot: [-0.65, 0, 0],
      });
    }
    // double trigger guard
    this.tube([
      [0, 0.014, 0.065], [0, -0.014, 0.062], [0, -0.043, 0.04],
      [0, -0.044, 0.005], [0, -0.018, -0.017], [0, 0.005, -0.012],
    ], 0.0037, m.steel, {
      tubularSegments: 12, radialSegments: 5,
    }).scale.x = 2.5;
    for (const x of [-0.007, 0.007]) {
      this.tube([
        [x, 0.012, 0.032], [x, -0.007, 0.026], [x, -0.021, 0.016],
      ], 0.0024, m.steelDark, {
        tubularSegments: 6, radialSegments: 4,
      }).scale.x = 1.6;
    }

    /* ---- double barrels ---- */
    for (const x of [-0.0185, 0.0185]) {
      this.zCyl(0.0185, 0.0185, 0.5, 10, m.steelFlat, {
        pos: [x, 0.026, -0.35], thetaStart: Math.PI / 10,
      });
      this.zCyl(0.02, 0.02, 0.06, 10, m.steelFlat, {
        pos: [x, 0.026, -0.13], thetaStart: Math.PI / 10,
      });
      // bamboo cladding, broken by brass bands and node rings
      this.zCyl(0.0215, 0.0215, 0.28, 7, m.bambooPole, {
        pos: [x, 0.026, -0.32], thetaStart: Math.PI / 7,
      });
      this.zCyl(0.021, 0.0215, 0.13, 7, m.bambooPole, {
        pos: [x, 0.026, -0.525], thetaStart: Math.PI / 7,
      });
      for (const z of [-0.27, -0.34, -0.41]) {
        this.torus(0.0218, 0.0018, m.bambooNode, {
          pos: [x, 0.026, z], tubularSegments: 10,
        });
      }
      this.zCyl(0.0235, 0.0235, 0.012, 10, m.brass, {
        pos: [x, 0.026, -0.176],
      });
      this.zCyl(0.0235, 0.0235, 0.012, 10, m.brass, {
        pos: [x, 0.026, -0.466],
      });
      this.zCyl(0.0235, 0.0235, 0.018, 10, m.brassAged, {
        pos: [x, 0.026, -0.592],
      });
      this.add(this._geo(new THREE.CircleGeometry(0.0142, 14)), m.bore, {
        pos: [x, 0.026, -0.6015], rot: [0, Math.PI, 0],
      });
    }
    // centre rib, under rib and muzzle cap
    this.box(0.008, 0.004, 0.51, m.steel, { pos: [0, 0.0455, -0.35] });
    this.box(0.05, 0.007, 0.06, m.brassAged, { pos: [0, 0.006, -0.115] });
    this.box(0.064, 0.026, 0.022, m.brassAged, { pos: [0, 0.024, -0.6] });

    /* ---- sliding wooden fore-end / pump ---- */
    const pump = this.groupAt("pump", [0, -0.007, -0.32]);
    this.profile([
      [0.072, 0.014], [0.062, -0.014], [0.005, -0.032], [-0.1, -0.034],
      [-0.14, -0.008], [-0.135, 0.014], [-0.05, 0.011], [0.03, 0.012],
    ], 0.078, m.wood, { parent: pump, bevel: 0.0035 });
    // raised side cheeks touch the barrels and make the pump read as a sleeve
    for (const x of [-0.042, 0.042]) {
      this.box(0.007, 0.022, 0.15, m.wood, {
        parent: pump, pos: [x, 0.002, -0.035], rot: [0, 0, 0],
      });
      this.box(0.002, 0.02, 0.15, m.woodDark, {
        parent: pump, pos: [x + Math.sign(x) * 0.004, 0.002, -0.035],
      });
    }
    // finger grooves
    for (let i = 0; i < 4; i++) {
      for (const x of [-0.04, 0.04]) {
        this.box(0.0022, 0.026, 0.007, m.woodDark, {
          parent: pump, pos: [x, -0.016, 0.004 - i * 0.024], rot: [0, 0.05, 0],
        });
      }
    }
    this.box(0.08, 0.022, 0.017, m.brassAged, { parent: pump, pos: [0, -0.014, -0.132] });
    this.box(0.002, 0.0028, 0.15, m.brassAged, { parent: pump, pos: [0, 0.014, -0.04] });
    this.parts.pump = pump;

    /* ---- sight line ---- */
    this._addRearNotch(0, SIGHT_Y, 0.045, 0.028, 0.012);
    this._addFrontBead(0, SIGHT_Y, -0.545);

    /* ---- side saddle shells (animated part) ---- */
    const shells = this.groupAt("shells", [0.038, 0.006, 0.004], [0, 0, 0.12]);
    this.box(0.003, 0.062, 0.058, m.leather, { parent: shells, pos: [-0.003, 0.005, 0] });
    for (let i = 0; i < 3; i++) {
      const z = -0.019 + i * 0.019;
      this.cyl(0.0072, 0.0072, 0.038, 8, m.shellPaper, {
        parent: shells, pos: [0, 0.006, z], rot: [0, 0, 0],
      });
      this.cyl(0.0078, 0.0078, 0.011, 8, m.brass, {
        parent: shells, pos: [0, -0.016, z],
      });
      this.torus(0.0073, 0.0011, m.brassDark, {
        parent: shells, pos: [0, -0.009, z], tubularSegments: 10,
      });
      this.box(0.012, 0.0035, 0.006, m.leatherLight, {
        parent: shells, pos: [0.001, 0.019, z],
      });
    }
    this.parts.shells = shells;

    /* ---- paper talisman and tassel ---- */
    this._addTalisman([0.043, 0.045, -0.165], {
      w: 0.048, h: 0.105, rot: [0.06, -0.36, 0.02],
    });
    this._addTassel([0.038, 0.005, -0.17], { length: 0.05, coin: false });
    this.band([0, 0.026, -0.18], [0, 0, 1], 0.034, 0.0035, m.cord, {
      scale: [1.35, 0.8, 1], tubularSegments: 14,
    });

    /* ---- hands ---- */
    this._addHands({
      right: { pos: [0, -0.074, 0.068], rot: [-0.23, -0.12, 0.02] },
      left: { pos: [-0.022, 0.0, -0.275], rot: [0.01, 0.04, -0.04], scale: 1.05 },
      rightArmEnd: [0.37, -0.48, 0.14],
      leftArmEnd: [-0.37, -0.475, -0.035],
    });
  }

  /* ================================================================ */
  /*  SMG — 连珠铳 Reed SMG                                            */
  /* ================================================================ */

  _buildSMG() {
    const m = this.mats;

    /* ---- stock ---- */
    this.profile([
      [0.225, 0.008], [0.232, -0.018], [0.218, -0.07], [0.192, -0.09],
      [0.145, -0.066], [0.103, -0.044], [0.092, 0.008], [0.12, 0.018],
      [0.17, 0.014], [0.205, 0.011],
    ], 0.048, m.wood, { bevel: 0.0035 });
    this.profile([
      [0.236, 0.008], [0.242, -0.017], [0.228, -0.076], [0.202, -0.096],
      [0.191, -0.088], [0.205, -0.064], [0.219, -0.02], [0.225, 0.005],
    ], 0.052, m.steelDark, { bevel: 0.0025 });
    // leather cheek pad along the comb
    const cheek = this.limb([0, 0.013, 0.14], [0, 0.013, 0.235], 0.0085, 0.0085, m.leatherLight, {
      radialSegments: 8,
    });
    if (cheek) cheek.scale.set(1.7, 0.6, 1);
    this.box(0.0012, 0.0012, 0.085, m.gloveStitch, {
      pos: [0, 0.019, 0.188], rot: [-0.04, 0, 0],
    });
    for (const z of [0.152, 0.224]) {
      this.sphere(0.0028, m.brass, { pos: [0, 0.019, z], segments: [5, 4] });
    }
    this.band([0, -0.026, 0.175], [0, 0, 1], 0.027, 0.0032, m.leather, {
      scale: [0.9, 1.22, 1], tubularSegments: 12,
    });
    this.band([0.026, -0.075, 0.204], [1, 0, 0], 0.01, 0.0026, m.brassAged, {
      tubularSegments: 10,
    });
    this._addTassel([0.027, -0.078, 0.204], { length: 0.07, coin: true });

    /* ---- receiver ---- */
    this.profile([
      [0.1, 0.045], [0.092, -0.034], [-0.238, -0.032], [-0.253, 0.031],
      [-0.202, 0.05], [0.065, 0.05],
    ], 0.062, m.steel, { bevel: 0.003 });
    // top cover and brass side plate
    this.box(0.05, 0.008, 0.23, m.steelFlat, { pos: [0, 0.049, -0.095] });
    this.box(0.002, 0.054, 0.018, m.brassAged, { pos: [0.032, 0.006, 0.02] });
    this.box(0.0035, 0.038, 0.14, m.brassAged, { pos: [0.033, 0.006, -0.12] });
    this.box(0.004, 0.024, 0.11, m.brassDark, { pos: [0.0345, 0.006, -0.12] });
    this._addScrolls(0.0365, 0.008, -0.105, 1.05);
    for (const z of [-0.05, -0.175]) {
      this._addScrew(0.0345, 0.021, z, 0.004);
      this._addScrew(0.0345, -0.012, z, 0.004);
    }
    // ejection port
    this.box(0.0018, 0.019, 0.052, m.bore, { pos: [0.0325, 0.019, -0.06] });
    // rear cap / brass butt accent
    this.box(0.046, 0.008, 0.02, m.brassAged, { pos: [0, 0.046, 0.064] });

    /* ---- pistol grip ---- */
    this.box(0.04, 0.12, 0.05, m.steelDark, {
      pos: [0, -0.082, 0.042], rot: [-0.3, 0, 0],
    });
    for (const x of [-0.0225, 0.0225]) {
      this.box(0.004, 0.102, 0.042, m.wood, {
        pos: [x, -0.083, 0.043], rot: [-0.3, 0, 0],
      });
      for (let i = 0; i < 4; i++) {
        this.box(0.0012, 0.0016, 0.03, m.woodDark, {
          pos: [x + Math.sign(x) * 0.0014, -0.052 - i * 0.017, 0.052 - i * 0.005],
          rot: [-0.3, 0, 0.2],
        });
      }
    }
    this.box(0.043, 0.01, 0.05, m.brassAged, {
      pos: [0, -0.143, 0.059], rot: [-0.3, 0, 0],
    });
    // trigger guard and trigger
    this.tube([
      [0, -0.027, 0.073], [0, -0.05, 0.068], [0, -0.066, 0.043],
      [0, -0.04, 0.022], [0, -0.018, 0.026],
    ], 0.0034, m.steel, {
      tubularSegments: 10, radialSegments: 5,
    }).scale.x = 2.1;
    this.tube([
      [0, -0.02, 0.041], [0, -0.038, 0.037], [0, -0.047, 0.028],
    ], 0.0025, m.steelDark, {
      tubularSegments: 6, radialSegments: 4,
    }).scale.x = 1.7;

    /* ---- barrel + bamboo cooling sleeve ---- */
    this.zCyl(0.023, 0.019, 0.26, 10, m.steelFlat, {
      pos: [0, 0.025, -0.365], thetaStart: Math.PI / 10,
    });
    this.zCyl(0.029, 0.029, 0.18, 7, m.bambooPole, {
      pos: [0, 0.025, -0.345], thetaStart: Math.PI / 7,
    });
    for (const z of [-0.27, -0.33, -0.39, -0.44]) {
      this.torus(0.0295, 0.0024, m.bambooNode, {
        pos: [0, 0.025, z], tubularSegments: 10,
      });
    }
    for (const z of [-0.255, -0.455]) {
      this.zCyl(0.032, 0.032, 0.012, 10, m.brassAged, { pos: [0, 0.025, z] });
    }
    // cooling vents on the camera side
    for (const z of [-0.3, -0.345, -0.39]) {
      this.xCyl(0.0048, 0.003, 7, m.bore, { pos: [0.031, 0.025, z] });
      this.torus(0.0052, 0.0012, m.brassAged, {
        pos: [0.033, 0.025, z], rot: [0, Math.PI / 2, 0], tubularSegments: 9,
      });
    }
    this.box(0.0015, 0.006, 0.14, m.steelDark, { pos: [0.0315, 0.025, -0.345] });
    // cloth wrap at the rear of the sleeve
    for (let i = 0; i < 2; i++) {
      this.band([0, 0.025, -0.245 - i * 0.013], [0, 0, 1], 0.031, 0.0032, m.cloth, {
        scale: [1, 0.9, 1], tubularSegments: 14,
      });
    }
    // muzzle
    this.zCyl(0.0245, 0.0245, 0.016, 10, m.brassAged, { pos: [0, 0.025, -0.498] });
    this.torus(0.0158, 0.0018, m.steel, { pos: [0, 0.025, -0.507] });
    this.add(this._geo(new THREE.CircleGeometry(0.0145, 14)), m.bore, {
      pos: [0, 0.025, -0.5078], rot: [0, Math.PI, 0],
    });
    // under-barrel sling loop
    this.band([0.021, -0.002, -0.43], [1, 0, 0], 0.009, 0.0024, m.brassAged, {
      tubularSegments: 10,
    });

    /* ---- drum magazine ---- */
    const drum = this.groupAt("drum", [0, -0.083, -0.085], [0, 0, 0]);
    // axis is X so the drum spins like a clockwork feed
    this.xCyl(0.075, 0.05, 14, m.steelFlat, {
      parent: drum, pos: [0, 0, 0], thetaStart: 0.12,
    });
    this.xCyl(0.06, 0.006, 16, m.brassAged, {
      parent: drum, pos: [0.026, 0, 0],
    });
    this.xCyl(0.056, 0.005, 16, m.steelDark, {
      parent: drum, pos: [-0.026, 0, 0],
    });
    this.xCyl(0.013, 0.062, 10, m.brass, { parent: drum, pos: [0, 0, 0] });
    this.xCyl(0.005, 0.006, 8, m.brass, { parent: drum, pos: [0.034, 0, 0] });
    // radial ribs
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this.box(0.006, 0.005, 0.145, m.steelDark, {
        parent: drum,
        pos: [0.001, Math.sin(a) * 0.068, Math.cos(a) * 0.068],
        rot: [a, 0, 0],
      });
    }
    // cartridge rims on the near face
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.2;
      this.xCyl(0.0095, 0.002, 8, m.brass, {
        parent: drum,
        pos: [0.028, Math.sin(a) * 0.038, Math.cos(a) * 0.038],
      });
      this.xCyl(0.005, 0.0015, 8, m.bore, {
        parent: drum,
        pos: [0.0305, Math.sin(a) * 0.038, Math.cos(a) * 0.038],
      });
    }
    // brass winding key on the drum face
    this.xCyl(0.012, 0.01, 8, m.brass, {
      parent: drum, pos: [0.04, 0.038, 0.012], rot: [0, 0, 0],
    });
    this.parts.drum = drum;

    /* ---- bolt and clockwork crank ---- */
    const bolt = this.groupAt("bolt", [0, 0.028, -0.02]);
    this.box(0.014, 0.013, 0.062, m.steelDark, { parent: bolt, pos: [0.008, 0, 0] });
    this.xCyl(0.0065, 0.024, 8, m.steel, { parent: bolt, pos: [0.026, 0, 0.014] });
    this.sphere(0.008, m.brassAged, {
      parent: bolt, pos: [0.039, 0, 0.014], segments: [7, 5],
    });
    this.parts.bolt = bolt;

    const crank = this.groupAt("crank", [0.038, 0.023, 0.034]);
    this.xCyl(0.017, 0.004, 12, m.brass, { parent: crank, pos: [0, 0, 0] });
    this.box(0.003, 0.026, 0.006, m.brassAged, {
      parent: crank, pos: [0.002, -0.012, 0], rot: [0, 0, 0.18],
    });
    this.sphere(0.006, m.woodDark, {
      parent: crank, pos: [0.003, -0.028, 0], segments: [6, 5],
    });

    /* ---- sights ---- */
    this._addRearNotch(0, SIGHT_Y, 0.016, 0.028, 0.011);
    this._addFrontBead(0, SIGHT_Y, -0.44);
    this.box(0.016, 0.006, 0.045, m.steel, { pos: [0, 0.048, -0.445] });

    /* ---- hands ---- */
    this._addHands({
      right: { pos: [0, -0.077, 0.053], rot: [-0.28, -0.12, 0.02] },
      left: { pos: [-0.015, 0.004, -0.3], rot: [0.0, 0.04, -0.04], scale: 1.02 },
      rightArmEnd: [0.36, -0.47, 0.12],
      leftArmEnd: [-0.36, -0.465, -0.02],
    });
  }

  /* ================================================================ */
  /*  CANNON — 雷火铳 Thunder Cannon                                   */
  /* ================================================================ */

  _buildCannon() {
    const m = this.mats;

    /* ---- frame / top strap ---- */
    this.box(0.072, 0.01, 0.15, m.brassAged, { pos: [0, 0.053, -0.065] });
    this.box(0.066, 0.008, 0.055, m.brassAged, { pos: [0, 0.052, 0.03] });
    for (const x of [-0.033, 0.033]) {
      this.box(0.008, 0.09, 0.07, m.brassAged, { pos: [x, 0.008, 0.0] });
      this.box(0.007, 0.03, 0.02, m.brassAged, { pos: [x, 0.02, -0.115] });
      this._addScrew(x + Math.sign(x) * 0.0045, 0.032, -0.005, 0.0045);
    }
    // spine and top engraving
    this.box(0.032, 0.005, 0.12, m.brassAged, { pos: [0, 0.06, -0.06] });
    this._addScrolls(0.0375, 0.008, -0.03, 0.9);
    this.box(0.004, 0.032, 0.05, m.brassAged, { pos: [0.037, 0.01, 0.035] });
    // jade cabochon in a brass bezel on the camera side
    this.xCyl(0.0115, 0.005, 12, m.brass, { pos: [0.037, 0.02, 0.032] });
    this.sphere(0.0095, m.jade, {
      pos: [0.039, 0.02, 0.032], scale: [0.5, 1, 1], segments: [8, 6],
    });

    /* ---- barrel ---- */
    this.zCyl(0.031, 0.028, 0.09, 8, m.steelFlat, {
      pos: [0, 0.025, -0.16], thetaStart: Math.PI / 8,
    });
    this.zCyl(0.028, 0.024, 0.15, 8, m.steelFlat, {
      pos: [0, 0.025, -0.28], thetaStart: Math.PI / 8,
    });
    // barrel bands
    this.zCyl(0.0335, 0.0335, 0.014, 10, m.brassAged, { pos: [0, 0.025, -0.205] });
    this.zCyl(0.03, 0.03, 0.012, 10, m.brass, { pos: [0, 0.025, -0.35] });
    // jade ring with brass edging
    this.torus(0.0295, 0.0055, m.jade, { pos: [0, 0.025, -0.255], tubularSegments: 16 });
    this.zCyl(0.03, 0.03, 0.004, 12, m.brass, { pos: [0, 0.025, -0.265] });
    this.zCyl(0.03, 0.03, 0.004, 12, m.brass, { pos: [0, 0.025, -0.245] });

    // flared blunderbuss mouth
    this.lathe([
      [0.025, -0.055], [0.028, -0.03], [0.031, 0.0], [0.038, 0.032],
      [0.049, 0.062], [0.056, 0.081], [0.054, 0.09],
    ], 14, m.brass, {
      pos: [0, 0.025, -0.365], rot: [-Math.PI / 2, 0, 0],
    });
    this.torus(0.0525, 0.0045, m.brassAged, { pos: [0, 0.025, -0.455], tubularSegments: 18 });
    this.torus(0.0445, 0.0022, m.brassDark, { pos: [0, 0.025, -0.425], tubularSegments: 16 });
    this.add(this._geo(new THREE.CircleGeometry(0.05, 18)), m.bore, {
      pos: [0, 0.025, -0.4572], rot: [0, Math.PI, 0],
    });
    this.zCyl(0.0475, 0.0475, 0.012, 18, m.steelDark, {
      pos: [0, 0.025, -0.462], thetaStart: 0,
    });

    /* ---- wood under-barrel grip ---- */
    this.profile([
      [-0.145, 0.006], [-0.155, -0.024], [-0.205, -0.034], [-0.285, -0.028],
      [-0.3, -0.006], [-0.295, 0.008], [-0.22, 0.012], [-0.16, 0.01],
    ], 0.04, m.wood, { bevel: 0.0032 });
    this.box(0.042, 0.022, 0.016, m.brassAged, { pos: [0, -0.017, -0.296] });
    for (let i = 0; i < 4; i++) {
      this.box(0.0013, 0.02, 0.0025, m.woodDark, {
        pos: [0.021, -0.02, -0.18 - i * 0.025], rot: [0, 0, 0.25],
      });
    }
    this.band([0, -0.012, -0.235], [0, 0, 1], 0.023, 0.0028, m.leather, {
      scale: [0.9, 1.2, 1], tubularSegments: 12,
    });
    // under-barrel sling loop
    this.band([0.022, -0.02, -0.285], [1, 0, 0], 0.009, 0.0024, m.brassAged, {
      tubularSegments: 10,
    });

    /* ---- cylinder ---- */
    const cylinder = this.groupAt("cylinder", [0, 0.014, -0.08]);
    this.zCyl(0.038, 0.038, 0.09, 12, m.brassAged, {
      parent: cylinder, pos: [0, 0, 0],
    });
    this.zCyl(0.041, 0.041, 0.008, 12, m.brass, {
      parent: cylinder, pos: [0, 0, 0.043],
    });
    this.zCyl(0.041, 0.041, 0.008, 12, m.brass, {
      parent: cylinder, pos: [0, 0, -0.043],
    });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      // raised rib and chamber mouth
      this.box(0.006, 0.008, 0.092, m.steelDark, {
        parent: cylinder,
        pos: [Math.cos(a) * 0.036, Math.sin(a) * 0.036, 0],
        rot: [0, 0, a - Math.PI / 2],
      });
      this.zCyl(0.009, 0.009, 0.003, 8, m.brassDark, {
        parent: cylinder,
        pos: [Math.cos(a) * 0.026, Math.sin(a) * 0.026, 0.0475],
      });
    }
    this.zCyl(0.014, 0.014, 0.108, 10, m.brass, {
      parent: cylinder, pos: [0, 0, 0],
    });
    // rear-face ring: keeps the cylinder from reading as a flat brass disc
    this.torus(0.032, 0.0028, m.brass, {
      parent: cylinder, pos: [0, 0, 0.0485], tubularSegments: 16,
    });
    this.torus(0.017, 0.0018, m.brassDark, {
      parent: cylinder, pos: [0, 0, 0.0505], tubularSegments: 12,
    });
    // cylinder pin on the near side
    this.xCyl(0.012, 0.012, 10, m.brassDark, { pos: [0.03, 0.014, -0.08] });
    this.parts.cylinder = cylinder;

    /* ---- hammer ---- */
    const hammer = this.groupAt("hammer", [0, 0.028, 0.038]);
    this._addScrew(0, 0, 0, 0.0065, hammer);
    this.box(0.016, 0.04, 0.018, m.steel, {
      parent: hammer, pos: [0, 0.012, 0.004], rot: [-0.5, 0, 0],
    });
    this.box(0.022, 0.008, 0.035, m.steelDark, {
      parent: hammer, pos: [0, 0.033, 0.018], rot: [-0.78, 0, 0],
    });
    for (let i = 0; i < 4; i++) {
      this.box(0.023, 0.0014, 0.0023, m.brassAged, {
        parent: hammer, pos: [0, 0.036, 0.012 + i * 0.006], rot: [-0.78, 0, 0],
      });
    }
    this.parts.hammer = hammer;

    /* ---- trigger guard and trigger ---- */
    this.tube([
      [0, -0.012, 0.072], [0, -0.043, 0.067], [0, -0.064, 0.038],
      [0, -0.052, 0.006], [0, -0.026, -0.008],
    ], 0.0038, m.brassAged, {
      tubularSegments: 12, radialSegments: 5,
    }).scale.x = 2.3;
    this.tube([
      [0, -0.006, 0.043], [0, -0.026, 0.037], [0, -0.037, 0.026],
    ], 0.0028, m.steelDark, {
      tubularSegments: 6, radialSegments: 4,
    }).scale.x = 1.9;

    /* ---- leather grip ---- */
    this.profile([
      [0.055, -0.006], [0.075, -0.045], [0.085, -0.1], [0.074, -0.155],
      [0.052, -0.172], [0.03, -0.156], [0.028, -0.098], [0.032, -0.04],
    ], 0.04, m.wood, { bevel: 0.004 });
    // leather wrap bands across the grip
    for (let i = 0; i < 5; i++) {
      this.band([0, -0.035 - i * 0.025, 0.066 + i * 0.016], [0, 1, 0.65], 0.0245, 0.0026, m.leather, {
        scale: [1.25, 1, 1], tubularSegments: 12,
      });
    }
    this.box(0.046, 0.012, 0.03, m.brassAged, {
      pos: [0, -0.169, 0.077], rot: [0.12, 0, 0],
    });
    this._addScrew(0.025, -0.15, 0.075, 0.004);
    // lanyard ring and red seal tag
    this.band([0, -0.181, 0.08], [1, 0, 0], 0.013, 0.0032, m.brass, {
      tubularSegments: 12,
    });
    this._addTassel([0.0, -0.196, 0.082], { length: 0.06, coin: false });
    const sealMat = this._sealMaterial();
    this.add(this._geo(new THREE.PlaneGeometry(0.03, 0.036)), sealMat, {
      pos: [0.018, -0.225, 0.088], rot: [0.04, -0.22, 0.04],
    });
    this.limb([0.0, -0.196, 0.084], [0.018, -0.208, 0.087], 0.0018, 0.0018, m.cordDark, {
      radialSegments: 4,
    });
    // jade bead on the lanyard
    this.sphere(0.0065, m.jade, { pos: [0.011, -0.205, 0.086], segments: [7, 5] });

    /* ---- sights ---- */
    this._addRearNotch(0, SIGHT_Y, 0.012, 0.03, 0.012);
    this._addFrontBead(0, SIGHT_Y, -0.34, SIGHT_Y - 0.014);
    this.box(0.014, 0.007, 0.035, m.steel, { pos: [0, 0.048, -0.34] });

    /* ---- hands ---- */
    this._addHands({
      right: { pos: [0, -0.102, 0.077], rot: [-0.36, -0.12, 0.02] },
      left: { pos: [-0.004, 0.0, -0.225], rot: [0.02, 0.04, -0.05] },
      rightArmEnd: [0.36, -0.47, 0.13],
      leftArmEnd: [-0.36, -0.465, -0.01],
    });
  }

  /* ================================================================ */

  /**
   * Bake every rigid group down to one mesh per material. Static gun parts,
   * hands and sleeves all share the root rig; each named animated part keeps
   * its own pivot and gets its own small set of merged meshes. This takes a
   * 150-mesh prop down to roughly 25–35 draw calls without changing a vertex.
   */
  _mergeRigidMeshes() {
    this.group.updateMatrixWorld(true);
    const partGroups = new Set(Object.values(this.parts));
    const rigs = [this.group, ...partGroups];
    const sources = [];
    const mergedGeos = [];

    for (const rig of rigs) {
      rig.updateMatrixWorld(true);
      const byMaterial = new Map();
      rig.traverse((o) => {
        if (!o.isMesh) return;
        // Skip meshes owned by a nested animated part; they are merged when
        // that part's rig is processed.
        let a = o.parent;
        while (a && a !== rig) {
          if (partGroups.has(a)) return;
          a = a.parent;
        }
        if (a !== rig) return;

        const rel = new THREE.Matrix4()
          .copy(rig.matrixWorld).invert()
          .multiply(o.matrixWorld);
        let geo = o.geometry.clone();
        geo.applyMatrix4(rel);
        if (geo.index) {
          const nonIndexed = geo.toNonIndexed();
          geo.dispose();
          geo = nonIndexed;
        }
        let list = byMaterial.get(o.material);
        if (!list) {
          list = [];
          byMaterial.set(o.material, list);
        }
        list.push(geo);
        sources.push(o);
      });

      for (const [material, geos] of byMaterial) {
        const merged = mergeNonIndexed(geos);
        const mesh = new THREE.Mesh(merged, material);
        mesh.name = `${rig.name || this.id}-static`;
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.frustumCulled = false;
        rig.add(mesh);
        mergedGeos.push(merged);
      }
    }

    for (const mesh of sources) mesh.removeFromParent();

    // Drop helper groups that only existed to transform meshes into place.
    const empties = [];
    this.group.traverse((o) => {
      if (o === this.group || !o.isGroup || partGroups.has(o)) return;
      if (o.children.length === 0) empties.push(o);
    });
    for (const g of empties) g.removeFromParent();

    for (const geo of this.geometries) geo.dispose();
    this.geometries = mergedGeos;
  }

  build() {
    switch (this.id) {
      case "rifle":
        this._buildRifle();
        break;
      case "shotgun":
        this._buildShotgun();
        break;
      case "smg":
        this._buildSMG();
        break;
      case "cannon":
        this._buildCannon();
        break;
      default:
        throw new Error(`[weapon-models] Unknown weapon id: ${this.id}`);
    }
    this._mergeRigidMeshes();
    this.group.userData.weaponId = this.id;
    this.group.userData.triangles = countTriangles(this.group);
    return this;
  }

  makeModel(muzzle, hip, aim) {
    const group = this.group;
    // Combat view models are authored at 1:1 metre scale; 0.60 gives the
    // conventional first-person silhouette without losing the hand detail.
    group.scale.setScalar(0.60);
    const builder = this;
    let disposed = false;
    return {
      group,
      muzzle: new THREE.Vector3(muzzle[0], muzzle[1], muzzle[2]),
      hip: makePose(hip.position, hip.rotation),
      aim: makePose(aim.position, aim.rotation),
      parts: this.parts,
      dispose() {
        if (disposed) return;
        disposed = true;
        for (const geo of builder.geometries) geo.dispose();
        for (const mat of builder.materials) mat.dispose();
        for (const tex of builder.textures) tex.dispose();
        builder.geometries.length = 0;
        builder.materials.length = 0;
        builder.textures.length = 0;
        group.removeFromParent();
        group.clear();
      },
    };
  }
}

/* ------------------------------------------------------------------ */
/*  public factory                                                     */
/* ------------------------------------------------------------------ */

/**
 * Build a first-person weapon model with both gloved hands and forearms.
 *
 * @param {"rifle"|"shotgun"|"smg"|"cannon"} id
 * @param {{ M?: Record<string, THREE.Material> }} [options] shared materials
 * @returns {{
 *   group: THREE.Group,
 *   muzzle: THREE.Vector3,
 *   hip: { position: THREE.Vector3, rotation: THREE.Euler },
 *   aim: { position: THREE.Vector3, rotation: THREE.Euler },
 *   parts: Record<string, THREE.Object3D>,
 *   dispose: () => void
 * }}
 */
export function createWeaponModel(id, { M } = {}) {
  if (!WEAPON_MODEL_IDS.includes(id)) {
    throw new Error(`[weapon-models] Unknown weapon id: ${id}`);
  }

  const builder = new WeaponBuilder(id, M);
  builder.build();

  switch (id) {
    case "rifle":
      // ~1.0 m overall. The origin is the action; the sight line is at +0.066.
      return builder.makeModel(
        [0, 0.024, -0.653],
        { position: [0.22, -0.225, -0.95], rotation: [-0.012, 0.13, 0.018] },
        { position: [0, -0.04, -0.60], rotation: [0, 0, 0] },
      );
    case "shotgun":
      // 0.91 m overall; broad twin barrels and pump read at hip.
      return builder.makeModel(
        [0, 0.026, -0.603],
        { position: [0.215, -0.225, -0.93], rotation: [-0.018, 0.13, 0.022] },
        { position: [0, -0.04, -0.58], rotation: [0, 0, 0] },
      );
    case "smg":
      // 0.73 m overall; compact and boxy, drum hanging under the action.
      return builder.makeModel(
        [0, 0.025, -0.509],
        { position: [0.21, -0.21, -0.90], rotation: [-0.012, 0.13, 0.02] },
        { position: [0, -0.04, -0.56], rotation: [0, 0, 0] },
      );
    case "cannon":
      // 0.57 m overall; a heavy little hand cannon, held closer in.
      return builder.makeModel(
        [0, 0.025, -0.463],
        { position: [0.205, -0.20, -0.85], rotation: [-0.008, 0.11, 0.018] },
        { position: [0, -0.04, -0.55], rotation: [0, 0, 0] },
      );
    default:
      // unreachable; keeps linters happy
      throw new Error(`[weapon-models] Unknown weapon id: ${id}`);
  }
}
