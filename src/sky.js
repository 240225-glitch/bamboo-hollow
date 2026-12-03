import * as THREE from "three";

/*
 * A tiny procedural sky dome.
 *
 * The scene still keeps the HDRI as its environment map (so PBR materials
 * get real reflections), but the visible background is drawn by this shader.
 * That lets the time-of-day presets change the sky independently of the
 * environment, and avoids the heavy HDR appearing as a dark, muddy backdrop.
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

    // Warm band just above the horizon, strongest toward the sun.
    float towardSun = max(dot(normalize(vec3(d.x, 0.0, d.z)), normalize(vec3(uSunDir.x, 0.0, uSunDir.z))), 0.0);
    float band = smoothstep(0.32, 0.0, abs(h)) * (0.35 + towardSun * 0.65);
    col += uSunColor * band * 0.10 * uSunPower;

    // Sun disc + wide glow.
    float sd = max(dot(d, normalize(uSunDir)), 0.0);
    float disc = pow(sd, 900.0);
    float glow = pow(sd, 18.0) * 0.18 + pow(sd, 4.0) * 0.045;
    col += uSunColor * (disc * 2.2 + glow) * uSunPower;

    // Soft, slowly drifting high cloud; invisible when the sky is dark.
    float cloud = 0.0;
    if (h > 0.02) {
      vec2 cuv = vec2(atan(d.z, d.x) * 1.15, h * 3.2);
      float n = fbm2(cuv * 2.8 + vec2(uTime * 0.003, 0.0));
      float daylight = smoothstep(0.06, 0.34, max(max(uTop.r, uTop.g), uTop.b));
      cloud = smoothstep(0.58, 0.92, n) * smoothstep(0.02, 0.2, h) * smoothstep(0.92, 0.5, h) * daylight;
    }
    col += cloud * 0.028;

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
    depthTest: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.frustumCulled = false;
  stars.renderOrder = -9;
  stars.visible = false;
  group.add(stars);

  let preset = null;

  function setPreset(next = {}) {
    preset = next;
    if (next.top) uniforms.uTop.value.set(next.top);
    if (next.horizon) uniforms.uHorizon.value.set(next.horizon);
    if (next.ground) uniforms.uGround.value.set(next.ground);
    if (next.sunColor) uniforms.uSunColor.value.set(next.sunColor);
    if (next.sunDir) uniforms.uSunDir.value.copy(next.sunDir).normalize();
    uniforms.uSunPower.value = next.sunPower ?? 1;
    starMat.opacity = next.stars ?? 0;
    starMat.size = next.starSize ?? 0.9;
    stars.visible = starMat.opacity > 0.002;
  }

  function update(time, position) {
    uniforms.uTime.value = time;
    group.position.copy(position);
    if (stars.visible) {
      // Gentle collective twinkle; per-star variation is baked into the texture.
      starMat.opacity = (preset?.stars ?? 0) * (0.82 + Math.sin(time * 0.9) * 0.1 + Math.sin(time * 2.3) * 0.05);
    }
  }

  return { group, sky, stars, uniforms, setPreset, update };
}
