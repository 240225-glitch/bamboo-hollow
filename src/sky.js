import * as THREE from "three";

/*
 * A tiny procedural sky dome.
 *
 * The scene still keeps the HDRI as its environment map (so PBR materials
 * get real reflections), but the visible background is drawn by this shader.
 * That lets the time-of-day presets change the sky independently of the
 * environment, and avoids the heavy HDR appearing as a dark, muddy backdrop.
 *
 * On top of the shader live the actual moon, a few hand-drawn constellation
 * billboards, occasional shooting stars and a faint Milky Way band. They are
 * all parented to the camera-following sky group, so they stay at infinity.
 */

const VERT = /* glsl */`
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAG = /* glsl */`
  uniform vec3 uTop;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform float uSunPower;
  uniform float uTime;
  uniform float uStars;
  uniform float uOvercast;
  uniform vec3 uMwDir;
  varying vec3 vDir;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm2(vec2 p) {
    return 0.55 * noise2(p) + 0.3 * noise2(p * 2.1) + 0.15 * noise2(p * 4.3);
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y, -1.0, 1.0);

    // Sky gradient: horizon haze -> zenith -> darker ground below the line.
    vec3 col = mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.58));
    col = mix(col, uGround, smoothstep(0.0, -0.42, h));
    float skyLum = max(max(uTop.r, uTop.g), uTop.b);
    vec3 rainSky = mix(vec3(0.035, 0.05, 0.065), vec3(0.30, 0.34, 0.37), clamp(skyLum * 2.2, 0.0, 1.0));
    col = mix(col, rainSky, uOvercast * 0.62);

    // Warm band just above the horizon, strongest toward the sun.
    float towardSun = max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0);
    float band = smoothstep(0.32, 0.0, abs(h)) * (0.35 + towardSun * 0.65);
    col += uSunColor * band * 0.10 * uSunPower;

    // Sun disc + wide glow.
    float sd = max(dot(d, normalize(uSunDir)), 0.0);
    float disc = pow(sd, 900.0);
    float glow = pow(sd, 18.0) * 0.18 + pow(sd, 4.0) * 0.045;
    col += uSunColor * (disc * 2.2 + glow) * uSunPower;

    // A soft Milky Way band, only after the stars have come out.
    float mw = exp(-pow(dot(d, normalize(uMwDir)), 2.0) * 24.0);
    float mwTex = fbm2(vec2(atan(d.z, d.x) * 3.1, d.y * 5.4) * 3.0);
    col += vec3(0.16, 0.21, 0.33) * mw * uStars * (0.045 + mwTex * 0.055);

    // Soft, slowly drifting high cloud; invisible when the sky is dark.
    float cloud = 0.0;
    if (h > 0.02) {
      vec2 cuv = vec2(atan(d.z, d.x) * 1.15, h * 3.2);
      float n = fbm2(cuv * 2.8 + vec2(uTime * 0.003, 0.0));
      float daylight = smoothstep(0.06, 0.34, max(max(uTop.r, uTop.g), uTop.b));
      float cloudLight = max(daylight, uOvercast * 0.9);
      cloud = smoothstep(0.58, 0.92, n) * smoothstep(0.02, 0.2, h) * smoothstep(0.92, 0.5, h) * cloudLight;
    }
    col += vec3(0.55, 0.60, 0.65) * cloud * (0.028 + uOvercast * 0.10);

    gl_FragColor = vec4(col, 1.0);
  }
`;

function makeStarTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.18, "rgba(235,243,255,.95)");
  g.addColorStop(0.55, "rgba(180,205,255,.25)");
  g.addColorStop(1, "rgba(160,190,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGlowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 1, 64, 64, 62);
  g.addColorStop(0, "rgba(255,247,220,.95)");
  g.addColorStop(0.18, "rgba(255,226,160,.42)");
  g.addColorStop(0.55, "rgba(255,196,110,.10)");
  g.addColorStop(1, "rgba(255,180,80,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHaloTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(128, 128, 40, 128, 128, 126);
  g.addColorStop(0, "rgba(255,242,216,0)");
  g.addColorStop(0.44, "rgba(255,242,216,0)");
  g.addColorStop(0.54, "rgba(255,242,216,.075)");
  g.addColorStop(0.62, "rgba(255,238,208,.05)");
  g.addColorStop(0.74, "rgba(255,232,196,.018)");
  g.addColorStop(1, "rgba(255,230,190,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeConstellationTexture(pattern) {
  const size = 512;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  const points = pattern.stars.map(([x, y]) => [x * size, (1 - y) * size]);

  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(226, 196, 142, .48)";
  ctx.lineWidth = 1.6;
  for (const [a, b] of pattern.lines) {
    ctx.beginPath();
    ctx.moveTo(points[a][0], points[a][1]);
    ctx.lineTo(points[b][0], points[b][1]);
    ctx.stroke();
  }

  for (const [x, y] of points) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, 13);
    g.addColorStop(0, "rgba(255,255,245,1)");
    g.addColorStop(0.22, "rgba(230,241,255,.92)");
    g.addColorStop(0.7, "rgba(170,202,255,.22)");
    g.addColorStop(1, "rgba(150,180,240,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.98)";
    ctx.beginPath();
    ctx.arc(x, y, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(255,232,188,.78)";
  ctx.font = "500 34px 'Songti SC', 'STSong', 'Noto Serif SC', serif";
  ctx.fillText(pattern.zh, size / 2, size - 48);
  ctx.fillStyle = "rgba(220,229,240,.44)";
  ctx.font = "500 14px 'Segoe UI', sans-serif";
  ctx.fillText(pattern.en, size / 2, size - 20);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const CONSTELLATIONS = [
  {
    zh: "北斗",
    en: "THE DIPPER",
    az: -1.35,
    el: 0.48,
    size: 23,
    stars: [[0.16, 0.38], [0.28, 0.44], [0.42, 0.46], [0.55, 0.53], [0.62, 0.68], [0.77, 0.71], [0.86, 0.58]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6]],
  },
  {
    zh: "参宿",
    en: "ORION",
    az: 0.65,
    el: 0.31,
    size: 21,
    stars: [[0.32, 0.76], [0.67, 0.79], [0.43, 0.52], [0.51, 0.49], [0.59, 0.46], [0.35, 0.22], [0.68, 0.19]],
    lines: [[0, 2], [2, 3], [3, 4], [4, 1], [0, 5], [1, 6]],
  },
  {
    zh: "心宿",
    en: "THE HEART",
    az: 2.3,
    el: 0.26,
    size: 18,
    stars: [[0.23, 0.70], [0.37, 0.58], [0.50, 0.45], [0.62, 0.28], [0.76, 0.20], [0.84, 0.31]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]],
  },
  {
    zh: "织女",
    en: "WEAVER GIRL",
    az: -0.25,
    el: 0.62,
    size: 16,
    stars: [[0.22, 0.62], [0.41, 0.34], [0.58, 0.30], [0.76, 0.50], [0.58, 0.72]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0], [2, 4]],
  },
  {
    zh: "牵牛",
    en: "HERD BOY",
    az: 0.28,
    el: 0.46,
    size: 16,
    stars: [[0.24, 0.58], [0.40, 0.44], [0.57, 0.35], [0.74, 0.42], [0.66, 0.64]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 1]],
  },
];

const SEASON_ANGLES = {
  spring: 0,
  summer: Math.PI / 2,
  autumn: Math.PI,
  winter: -Math.PI / 2,
};

export function seasonFromDate(date = new Date()) {
  const m = date.getMonth();
  if (m >= 2 && m <= 4) return "spring";
  if (m >= 5 && m <= 7) return "summer";
  if (m >= 8 && m <= 10) return "autumn";
  return "winter";
}

function skyDirection(azimuth, elevation, radius) {
  const c = Math.cos(elevation);
  return new THREE.Vector3(
    c * Math.cos(azimuth) * radius,
    Math.sin(elevation) * radius,
    c * Math.sin(azimuth) * radius,
  );
}

export function createSky(scene) {
  const group = new THREE.Group();
  group.name = "sky";
  scene.add(group);

  const uniforms = {
    uTop: { value: new THREE.Color(0x25384f) },
    uHorizon: { value: new THREE.Color(0xdca070) },
    uGround: { value: new THREE.Color(0x111812) },
    uSunColor: { value: new THREE.Color(0xffb066) },
    uSunDir: { value: new THREE.Vector3(0.4, 0.35, 0.25).normalize() },
    uSunPower: { value: 1.0 },
    uTime: { value: 0 },
    uStars: { value: 0 },
    uOvercast: { value: 0 },
    uMwDir: { value: new THREE.Vector3(0.26, 0.34, -0.90).normalize() },
  };

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(150, 32, 20),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  sky.name = "sky-dome";
  group.add(sky);

  // A sparse field of stars that only appears at dusk / night.
  const starCount = 560;
  const positions = new Float32Array(starCount * 3);
  const phases = new Float32Array(starCount);
  for (let i = 0; i < starCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const y = 0.04 + Math.pow(Math.random(), 0.55) * 0.95;
    const r = Math.sqrt(1 - y * y);
    positions[i * 3] = Math.cos(a) * r * 132;
    positions[i * 3 + 1] = y * 132;
    positions[i * 3 + 2] = Math.sin(a) * r * 132;
    phases[i] = Math.random() * Math.PI * 2;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  starGeo.setAttribute("phase", new THREE.BufferAttribute(phases, 1));
  const starMat = new THREE.PointsMaterial({
    map: makeStarTexture(),
    color: 0xe6efff,
    size: 0.9,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  stars.renderOrder = -9;
  stars.visible = false;
  group.add(stars);

  // The moon is a real textured billboard; its small glow makes it read from
  // inside the fog without adding a light to the scene.
  const moonTexture = new THREE.TextureLoader().load(
    new URL("../assets/textures/sky/moon.webp", import.meta.url).href,
  );
  moonTexture.colorSpace = THREE.SRGBColorSpace;
  moonTexture.anisotropy = 4;
  const moonDir = new THREE.Vector3(-0.43, 0.55, -0.72).normalize();
  const moonPos = moonDir.clone().multiplyScalar(128);
  const moonLight = moonDir.clone().negate();
  const moonState = { shader: null };
  // The downloaded moon map is an equirectangular surface texture, not a
  // transparent disc. Put it on a small sky sphere so it reads as a moon
  // rather than a rectangular patch of grey.
  const moonMat = new THREE.MeshBasicMaterial({
    map: moonTexture,
    color: 0xfff0d0,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
    fog: false,
  });
  // Inject a soft terminator into the standard basic material so the moon
  // keeps its texture, tone mapping and colour space while showing phases.
  moonMat.onBeforeCompile = (shader) => {
    shader.uniforms.uMoonLight = { value: moonLight.clone() };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vMoonNormalW;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMoonNormalW = normalize(mat3(modelMatrix) * normal);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uMoonLight;\nvarying vec3 vMoonNormalW;")
      .replace("#include <tonemapping_fragment>", "float moonLit = smoothstep(-0.05, 0.10, dot(normalize(vMoonNormalW), normalize(uMoonLight)));\ngl_FragColor.rgb *= mix(0.035, 1.0, moonLit);\n#include <tonemapping_fragment>");
    moonState.shader = shader;
  };
  moonMat.customProgramCacheKey = () => "moon-phase-v1";
  const moon = new THREE.Mesh(new THREE.SphereGeometry(5.2, 24, 16), moonMat);
  moon.position.copy(moonPos);
  moon.rotation.y = 1.2;
  moon.renderOrder = -8.4;
  group.add(moon);
  const moonGlowMat = new THREE.SpriteMaterial({
    map: makeGlowTexture(),
    color: 0xffd59a,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const moonGlow = new THREE.Sprite(moonGlowMat);
  moonGlow.position.copy(moonPos);
  moonGlow.scale.set(18, 18, 1);
  moonGlow.renderOrder = -8.5;
  group.add(moonGlow);
  const moonHaloMat = new THREE.SpriteMaterial({
    map: makeHaloTexture(),
    color: 0xffeed0,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const moonHalo = new THREE.Sprite(moonHaloMat);
  moonHalo.position.copy(moonPos);
  moonHalo.scale.set(30, 30, 1);
  moonHalo.renderOrder = -8.45;
  group.add(moonHalo);

  // Hand-drawn constellation billboards; they are far enough away to stay
  // fixed in the sky while the group follows the player.
  const constellationGroup = new THREE.Group();
  constellationGroup.name = "constellations";
  const constMats = [];
  for (const pattern of CONSTELLATIONS) {
    const material = new THREE.SpriteMaterial({
      map: makeConstellationTexture(pattern),
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true,
      fog: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.copy(skyDirection(pattern.az, pattern.el, 124));
    sprite.scale.set(pattern.size, pattern.size, 1);
    sprite.renderOrder = -8.3;
    constellationGroup.add(sprite);
    constMats.push(material);
  }
  group.add(constellationGroup);

  // One pooled shooting-star line. It is invisible until it is needed.
  const shootGeo = new THREE.BufferGeometry();
  shootGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(6), 3));
  const shootMat = new THREE.LineBasicMaterial({
    color: 0xfff9e8,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const shootingStar = new THREE.Line(shootGeo, shootMat);
  shootingStar.frustumCulled = false;
  shootingStar.renderOrder = -8.2;
  shootingStar.visible = false;
  group.add(shootingStar);
  const shooting = {
    active: false,
    age: 0,
    life: 0.85,
    next: 8 + Math.random() * 10,
    start: new THREE.Vector3(),
    end: new THREE.Vector3(),
  };

  let preset = null;
  let season = "spring";
  let presetMoon = 0;
  let overcast = 0;
  let moonPhase = 0.5;
  let moonIllumination = 1;
  let showerRemaining = 0;
  const mwBase = uniforms.uMwDir.value.clone();
  const Y_AXIS = new THREE.Vector3(0, 1, 0);

  function updateMoonVisibility() {
    const visible = presetMoon > 0.002 && moonIllumination > 0.035;
    moon.visible = visible;
    moonGlow.visible = visible && moonIllumination > 0.08;
    moonHalo.visible = visible && moonIllumination > 0.12;
    const k = 0.3 + moonIllumination * 0.7;
    moonGlowMat.opacity = presetMoon * 0.22 * k;
    moonHaloMat.opacity = presetMoon * 0.18 * k;
  }

  function setMoonPhase(next) {
    const phase = ((Number(next) || 0) % 1 + 1) % 1;
    moonPhase = phase;
    const angle = (phase - 0.5) * Math.PI * 2;
    moonLight.copy(moonDir).negate().applyAxisAngle(Y_AXIS, angle).normalize();
    if (moonState.shader) moonState.shader.uniforms.uMoonLight.value.copy(moonLight);
    moonIllumination = (1 - Math.cos(phase * Math.PI * 2)) / 2;
    updateMoonVisibility();
    return { phase, illumination: moonIllumination };
  }

  function startMeteorShower(seconds = 180) {
    showerRemaining = Math.max(showerRemaining, seconds);
    shooting.next = 0;
    return showerRemaining;
  }

  function setSeason(name) {
    if (!(name in SEASON_ANGLES)) return false;
    season = name;
    const angle = SEASON_ANGLES[name];
    constellationGroup.rotation.y = angle;
    stars.rotation.y = angle;
    uniforms.uMwDir.value.copy(mwBase).applyAxisAngle(Y_AXIS, angle).normalize();
    return true;
  }

  function setPreset(next = {}) {
    preset = next;
    if (next.top) uniforms.uTop.value.set(next.top);
    if (next.horizon) uniforms.uHorizon.value.set(next.horizon);
    if (next.ground) uniforms.uGround.value.set(next.ground);
    if (next.sunColor) uniforms.uSunColor.value.set(next.sunColor);
    if (next.sunDir) uniforms.uSunDir.value.copy(next.sunDir).normalize();
    uniforms.uSunPower.value = (next.sunPower ?? 1) * (1 - overcast * 0.95);
    const starPower = (next.stars ?? 0) * (1 - overcast);
    uniforms.uStars.value = starPower;
    starMat.opacity = starPower;
    starMat.size = next.starSize ?? 0.9;
    stars.visible = starPower > 0.002;

    presetMoon = (next.moon ?? 0) * (1 - overcast);
    moonMat.opacity = presetMoon;
    updateMoonVisibility();

    const constellationOpacity = (next.constellations ?? 0) * (1 - overcast);
    for (const material of constMats) material.opacity = constellationOpacity;
    constellationGroup.visible = constellationOpacity > 0.002;
  }

  function setOvercast(value) {
    overcast = Math.max(0, Math.min(1, value));
    uniforms.uOvercast.value = overcast;
    if (preset) setPreset(preset);
  }

  function spawnShootingStar(time, viewYaw = 0) {
    // A shower should happen where the player is looking, not always behind
    // their back. Ordinary single meteors still use the whole sky.
    const az = showerRemaining > 0
      ? -viewYaw - Math.PI / 2 + (Math.random() - 0.5) * 1.7
      : Math.random() * Math.PI * 2;
    const el = 0.3 + Math.random() * 0.45;
    const start = skyDirection(az, el, 126);
    const end = start.clone().add(new THREE.Vector3(
      -Math.cos(az) * 20 + (Math.random() - 0.5) * 8,
      -8 - Math.random() * 7,
      -Math.sin(az) * 20 + (Math.random() - 0.5) * 8,
    ));
    shooting.start.copy(start);
    shooting.end.copy(end);
    shooting.active = true;
    shooting.age = 0;
    shootingStar.visible = true;
    shootMat.opacity = 0.9;
    shooting.next = time + (showerRemaining > 0 ? 1.2 + Math.random() * 2.2 : 16 + Math.random() * 22);
  }

  function update(time, position, dt = 0.016, viewYaw = 0) {
    if (showerRemaining > 0) showerRemaining = Math.max(0, showerRemaining - dt);
    uniforms.uTime.value = time;
    group.position.copy(position);
    if (stars.visible) {
      // Gentle collective twinkle; per-star variation is baked into the texture.
      starMat.opacity = uniforms.uStars.value * (0.82 + Math.sin(time * 0.9) * 0.1 + Math.sin(time * 2.3) * 0.05);
    }

    if ((preset?.constellations ?? 0) * (1 - overcast) > 0.22) {
      if (!shooting.active && time > shooting.next) spawnShootingStar(time, viewYaw);
      if (shooting.active) {
        shooting.age += dt;
        const t = shooting.age / shooting.life;
        if (t >= 1) {
          shooting.active = false;
          shootingStar.visible = false;
        } else {
          const pos = shootingStar.geometry.attributes.position;
          const tx = shooting.start.x + (shooting.end.x - shooting.start.x) * t;
          const ty = shooting.start.y + (shooting.end.y - shooting.start.y) * t;
          const tz = shooting.start.z + (shooting.end.z - shooting.start.z) * t;
          const trail = Math.min(0.28, t * 0.95);
          pos.setXYZ(0, tx, ty, tz);
          pos.setXYZ(1, tx + (shooting.start.x - shooting.end.x) * trail, ty + (shooting.start.y - shooting.end.y) * trail, tz + (shooting.start.z - shooting.end.z) * trail);
          pos.needsUpdate = true;
          shootMat.opacity = Math.sin(Math.PI * t);
        }
      }
    }
  }

  return {
    group, sky, stars, moon, moonHalo, constellationGroup, shootingStar,
    uniforms, setPreset, setSeason, getSeason: () => season, setOvercast,
    setMoonPhase, getMoonPhase: () => ({ phase: moonPhase, illumination: moonIllumination }),
    startMeteorShower, isMeteorShower: () => showerRemaining > 0,
    update,
  };
}
