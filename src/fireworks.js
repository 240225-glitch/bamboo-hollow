import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

function makeGlowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,250,225,1)");
  g.addColorStop(0.3, "rgba(255,205,110,.85)");
  g.addColorStop(0.7, "rgba(255,110,40,.35)");
  g.addColorStop(1, "rgba(255,90,30,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeSmokeTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d");
  ctx.clearRect(0, 0, 128, 128);
  for (let i = 0; i < 9; i++) {
    const x = 40 + Math.random() * 48;
    const y = 40 + Math.random() * 48;
    const r = 20 + Math.random() * 30;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(190,190,180,.22)");
    g.addColorStop(1, "rgba(190,190,180,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeFuTexture() {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 180;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#a5251c";
  ctx.fillRect(0, 0, 128, 180);
  ctx.strokeStyle = "#e8c477";
  ctx.lineWidth = 4;
  ctx.strokeRect(7, 7, 114, 166);
  ctx.fillStyle = "#f2d79a";
  ctx.font = "92px 'Songti SC', 'STSong', serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("福", 64, 96);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}


function mergeGroupMeshes(root) {
  root.updateMatrixWorld(true);
  const invRoot = root.matrixWorld.clone().invert();
  const buckets = new Map();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!mat) return;
    const geo = o.geometry.clone();
    geo.applyMatrix4(o.matrixWorld);
    geo.applyMatrix4(invRoot);
    const sig = `${mat.uuid}|${Object.keys(geo.attributes).sort().join(",")}|${geo.index ? 1 : 0}`;
    if (!buckets.has(sig)) buckets.set(sig, { mat, geos: [] });
    buckets.get(sig).geos.push(geo);
  });
  const out = new THREE.Group();
  out.position.copy(root.position);
  out.rotation.copy(root.rotation);
  out.scale.copy(root.scale);
  for (const { mat, geos } of buckets.values()) {
    const merged = geos.length > 1 ? mergeGeometries(geos, false) : geos[0];
    if (!merged) {
      for (const g of geos) out.add(new THREE.Mesh(g, mat));
      continue;
    }
    if (merged !== geos[0]) geos.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(merged, mat);
    mesh.castShadow = true;
    out.add(mesh);
  }
  return out;
}

export function createFirecracker(scene, M, audio, onExplosion, onFlash) {
  const group = new THREE.Group();
  group.position.set(3.8, 0, 9.6);
  group.rotation.y = -0.4;

  // bamboo pole
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.9, 8), M.bambooPole);
  pole.position.y = 1.45;
  pole.castShadow = true;
  group.add(pole);

  const cross = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.06, 0.06), M.woodDark);
  cross.position.set(0, 2.7, 0);
  group.add(cross);

  const red = new THREE.MeshStandardMaterial({ color: 0xb02a1e, roughness: 0.68 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd7ad58, roughness: 0.4, metalness: 0.5 });

  for (let row = 0; row < 2; row++) {
    const x = row === 0 ? -0.18 : 0.18;
    for (let i = 0; i < 8; i++) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.14, 8), red);
      c.position.set(x + (Math.random() - 0.5) * 0.02, 2.58 - i * 0.16, (i % 2 ? 0.02 : -0.02));
      c.rotation.z = (Math.random() - 0.5) * 0.12;
      c.castShadow = true;
      group.add(c);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.043, 0.043, 0.02, 8), gold);
      band.position.copy(c.position);
      band.position.y += 0.05;
      group.add(band);
    }
  }

  const tag = new THREE.Mesh(
    new THREE.PlaneGeometry(0.26, 0.38),
    new THREE.MeshStandardMaterial({ map: makeFuTexture(), roughness: 0.9, side: THREE.DoubleSide }),
  );
  tag.position.set(0, 1.55, 0.06);
  group.add(tag);

  const fuse = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.008, 0.4, 5),
    new THREE.MeshStandardMaterial({ color: 0x2c2c24, roughness: 1 }),
  );
  fuse.position.set(0.08, 2.78, 0);
  fuse.rotation.z = 0.4;
  group.add(fuse);

  const light = new THREE.PointLight(0xffa54d, 0, 18, 2);
  light.position.set(0, 2.2, 0.2);
  light.visible = false;
  group.add(light);

  const mergedGroup = mergeGroupMeshes(group);
  mergedGroup.add(light);
  scene.add(mergedGroup);

  const glowTex = makeGlowTexture();
  const smokeTex = makeSmokeTexture();
  const bursts = [];
  const smoke = [];
  const waves = [];
  const confetti = [];
  let cooldown = 0;
  let lightPulse = 0;

  function spawnBurst(offset) {
    const base = new THREE.Vector3(
      group.position.x + offset.x,
      group.position.y + 2.0 + offset.y,
      group.position.z + offset.z,
    );

    const count = 150;
    const vels = new Float32Array(count * 3);
    const posArr = new Float32Array(count * 6);
    const colArr = new Float32Array(count * 6);
    const coreArr = new Float32Array(count * 3);
    const c = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.random() * 2 - 0.35;
      const sp = 1.2 + Math.random() * 6.5;
      vels[i * 3] = Math.cos(a) * sp;
      vels[i * 3 + 1] = up * 6.0;
      vels[i * 3 + 2] = Math.sin(a) * sp;
      posArr[i * 6] = posArr[i * 6 + 3] = base.x;
      posArr[i * 6 + 1] = posArr[i * 6 + 4] = base.y;
      posArr[i * 6 + 2] = posArr[i * 6 + 5] = base.z;
      coreArr[i * 3] = base.x;
      coreArr[i * 3 + 1] = base.y;
      coreArr[i * 3 + 2] = base.z;
      c.setHSL(0.055 + Math.random() * 0.07, 1, 0.6 + Math.random() * 0.35);
      for (let k = 0; k < 2; k++) {
        colArr[i * 6 + k * 3] = c.r;
        colArr[i * 6 + k * 3 + 1] = c.g;
        colArr[i * 6 + k * 3 + 2] = c.b;
      }
    }

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
    lineGeo.setAttribute("color", new THREE.BufferAttribute(colArr, 3));
    const lineMat = new THREE.LineBasicMaterial({
      vertexColors: true, transparent: true, opacity: 1,
      blending: THREE.AdditiveBlending, depthWrite: false,
    });
    const lines = new THREE.LineSegments(lineGeo, lineMat);
    lines.frustumCulled = false;
    scene.add(lines);

    const coreGeo = new THREE.BufferGeometry();
    coreGeo.setAttribute("position", new THREE.BufferAttribute(coreArr, 3));
    const coreMat = new THREE.PointsMaterial({
      map: glowTex, size: 0.16, transparent: true, opacity: 1,
      blending: THREE.AdditiveBlending, depthWrite: false, color: 0xffd08a,
    });
    const core = new THREE.Points(coreGeo, coreMat);
    core.frustumCulled = false;
    scene.add(core);

    bursts.push({ lines, core, vels, posArr, coreArr, life: 0, ttl: 1.7 });
    spawnConfetti(base, 50);
    spawnShockwave(base);
    spawnSmoke(base);

    lightPulse = 1;
    onExplosion?.();
    onFlash?.(0.35);
  }

  function spawnConfetti(base, n) {
    const geo = new THREE.PlaneGeometry(0.055, 0.1);
    const mat = new THREE.MeshBasicMaterial({
      side: THREE.DoubleSide, transparent: true, opacity: 1, depthWrite: false,
    });
    const im = new THREE.InstancedMesh(geo, mat, n);
    const parts = [];
    const dummy = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const p = {
        pos: base.clone(),
        vel: new THREE.Vector3((Math.random() - 0.5) * 4, 1 + Math.random() * 3, (Math.random() - 0.5) * 4),
        rot: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
        rotVel: new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9),
        phase: Math.random() * 10,
      };
      parts.push(p);
      im.setColorAt(i, new THREE.Color().setHSL(Math.random() > 0.3 ? 0.01 : 0.11, 0.85, 0.45));
      dummy.position.copy(p.pos);
      dummy.rotation.copy(p.rot);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.frustumCulled = false;
    scene.add(im);
    confetti.push({ im, parts, life: 0, ttl: 3.4, dummy });
  }

  function spawnShockwave(base) {
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(0.2, 0.3, 40),
      new THREE.MeshBasicMaterial({
        color: 0xffc98a, transparent: true, opacity: 0.5,
        side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(base.x, 0.08, base.z);
    scene.add(mesh);
    waves.push({ mesh, life: 0 });
  }

  function spawnSmoke(base) {
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.SpriteMaterial({
        map: smokeTex, color: 0x8a8a7c, transparent: true, opacity: 0.4, depthWrite: false,
      });
      const s = new THREE.Sprite(mat);
      s.position.copy(base);
      s.position.x += (Math.random() - 0.5) * 0.8;
      s.position.y += Math.random() * 0.5;
      s.position.z += (Math.random() - 0.5) * 0.8;
      s.scale.setScalar(0.6 + Math.random() * 0.5);
      scene.add(s);
      smoke.push({ s, life: 0, ttl: 3.0, vy: 0.35 + Math.random() * 0.4 });
    }
  }

  function setOff() {
    if (cooldown > 0) return false;
    cooldown = 4.5;
    audio?.firecrackers();
    const offsets = [
      { x: 0, y: 0, z: 0 },
      { x: 0.12, y: 0.3, z: -0.06 },
      { x: -0.12, y: 0.55, z: 0.06 },
      { x: 0.06, y: 0.82, z: 0 },
    ];
    offsets.forEach((o, i) => {
      setTimeout(() => spawnBurst(o), i * 220 + Math.random() * 50);
    });
    return true;
  }

  function update(dt) {
    cooldown = Math.max(0, cooldown - dt);
    lightPulse = Math.max(0, lightPulse - dt * 2.6);
    light.intensity = lightPulse * 55 * (0.75 + Math.random() * 0.45);
    light.visible = light.intensity > 0.01;

    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i];
      b.life += dt;
      const pos = b.lines.geometry.attributes.position.array;
      const core = b.core.geometry.attributes.position.array;
      for (let k = 0; k < b.vels.length / 3; k++) {
        b.vels[k * 3 + 1] -= 9.8 * dt;
        b.vels[k * 3] *= 0.985;
        b.vels[k * 3 + 2] *= 0.985;
        const x = (b.posArr[k * 6 + 3] += b.vels[k * 3] * dt);
        const y = (b.posArr[k * 6 + 4] += b.vels[k * 3 + 1] * dt);
        const z = (b.posArr[k * 6 + 5] += b.vels[k * 3 + 2] * dt);
        pos[k * 6] = x - b.vels[k * 3] * 0.022;
        pos[k * 6 + 1] = y - b.vels[k * 3 + 1] * 0.022;
        pos[k * 6 + 2] = z - b.vels[k * 3 + 2] * 0.022;
        pos[k * 6 + 3] = x;
        pos[k * 6 + 4] = y;
        pos[k * 6 + 5] = z;
        core[k * 3] = x;
        core[k * 3 + 1] = y;
        core[k * 3 + 2] = z;
      }
      b.lines.geometry.attributes.position.needsUpdate = true;
      b.core.geometry.attributes.position.needsUpdate = true;
      const fade = Math.max(0, 1 - b.life / b.ttl);
      b.lines.material.opacity = fade;
      b.core.material.opacity = fade;
      if (b.life >= b.ttl) {
        scene.remove(b.lines);
        scene.remove(b.core);
        b.lines.geometry.dispose();
        b.core.geometry.dispose();
        b.lines.material.dispose();
        b.core.material.dispose();
        bursts.splice(i, 1);
      }
    }

    for (let i = confetti.length - 1; i >= 0; i--) {
      const c = confetti[i];
      c.life += dt;
      for (let k = 0; k < c.parts.length; k++) {
        const p = c.parts[k];
        p.vel.y -= 3.2 * dt;
        p.vel.x *= 0.99;
        p.vel.z *= 0.99;
        p.pos.x += (p.vel.x + Math.sin(c.life * 3 + p.phase) * 0.5) * dt;
        p.pos.y += p.vel.y * dt;
        p.pos.z += p.vel.z * dt;
        p.rot.x += p.rotVel.x * dt;
        p.rot.y += p.rotVel.y * dt;
        p.rot.z += p.rotVel.z * dt;
        if (p.pos.y < 0.04) { p.pos.y = 0.04; p.vel.set(0, 0, 0); }
        c.dummy.position.copy(p.pos);
        c.dummy.rotation.copy(p.rot);
        c.dummy.updateMatrix();
        c.im.setMatrixAt(k, c.dummy.matrix);
      }
      c.im.instanceMatrix.needsUpdate = true;
      c.im.material.opacity = Math.max(0, 1 - c.life / c.ttl);
      if (c.life >= c.ttl) {
        scene.remove(c.im);
        c.im.geometry.dispose();
        c.im.material.dispose();
        confetti.splice(i, 1);
      }
    }

    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i];
      w.life += dt;
      const k = w.life / 0.7;
      w.mesh.scale.setScalar(1 + k * 9);
      w.mesh.material.opacity = Math.max(0, 0.5 * (1 - k));
      if (k >= 1) {
        scene.remove(w.mesh);
        w.mesh.geometry.dispose();
        w.mesh.material.dispose();
        waves.splice(i, 1);
      }
    }

    for (let i = smoke.length - 1; i >= 0; i--) {
      const s = smoke[i];
      s.life += dt;
      s.s.position.y += s.vy * dt;
      s.s.scale.setScalar(0.6 + s.life * 0.55);
      s.s.material.opacity = Math.max(0, 0.4 * (1 - s.life / s.ttl));
      if (s.life >= s.ttl) {
        scene.remove(s.s);
        s.s.material.dispose();
        smoke.splice(i, 1);
      }
    }
  }

  return { group, setOff, update, position: group.position.clone() };
}
