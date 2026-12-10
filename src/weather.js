import * as THREE from "three";

/*
 * 天气 / Weather.
 *
 * A lightweight rain layer. Drops live in a box around the player and are
 * recycled, so the whole effect is one draw call. The sky/lighting/fog are
 * handled by world.setRain; the audio bed lives in AudioFX.rain.
 */
export function createWeather({ scene, count = 900 } = {}) {
  const group = new THREE.Group();
  group.name = "weather-rain";
  group.visible = false;
  scene.add(group);

  const positions = new Float32Array(count * 6);
  const speed = new Float32Array(count);
  const wind = new Float32Array(count);
  const phase = new Float32Array(count);
  const R = 15;
  const TOP = 18;
  const len = 0.38;

  for (let i = 0; i < count; i++) {
    const x = (Math.random() - 0.5) * R * 2;
    const z = (Math.random() - 0.5) * R * 2;
    const y = Math.random() * TOP;
    const j = i * 6;
    positions[j] = x;
    positions[j + 1] = y;
    positions[j + 2] = z;
    positions[j + 3] = x + 0.045;
    positions[j + 4] = y + len;
    positions[j + 5] = z;
    speed[i] = 15 + Math.random() * 12;
    wind[i] = (Math.random() - 0.5) * 0.7;
    phase[i] = Math.random() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.LineBasicMaterial({
    color: 0xa9c7d8,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: true,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  group.add(lines);

  let active = false;
  let visible = false;

  function setRain(on) {
    active = !!on;
    group.visible = active;
    visible = active;
  }

  function update(dt, position, hidden = false) {
    if (!active) return;
    const show = !hidden && position.y < 18;
    group.visible = show;
    if (!show) return;
    group.position.set(position.x, 0, position.z);
    const attr = geo.attributes.position;
    const arr = attr.array;
    for (let i = 0; i < count; i++) {
      const j = i * 6;
      let y = arr[j + 1] - speed[i] * dt;
      let x = arr[j] + wind[i] * dt;
      if (y < 0.05) {
        y = TOP * (0.75 + Math.random() * 0.25);
        x = (Math.random() - 0.5) * R * 2;
        arr[j + 2] = (Math.random() - 0.5) * R * 2;
        arr[j + 5] = arr[j + 2];
      }
      arr[j] = x;
      arr[j + 1] = y;
      arr[j + 3] = x + 0.045;
      arr[j + 4] = y + len;
    }
    attr.needsUpdate = true;
    // A barely visible sideways drift keeps the field from looking like a
    // static comb when the player is under a roof.
    group.rotation.y = Math.sin(performance.now() * 0.0001) * 0.03;
  }

  return {
    group,
    setRain,
    update,
    get active() { return active; },
    get visible() { return visible; },
  };
}
