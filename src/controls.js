import * as THREE from "three";

const EYE = 1.64;
const RADIUS = 0.3;
const STEP_UP = 0.38;
const HEAD = 1.66;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Player {
  constructor(camera, dom, { start = new THREE.Vector3(0, 0, 15) } = {}) {
    this.camera = camera;
    this.dom = dom;

    this.start = start.clone();
    this.position = start.clone();
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = -0.03;
    this.vy = 0;
    this.grounded = true;
    this.bob = 0;
    this.bobAmount = 0;
    // Smoothed eye height used only for the camera; feet stay authoritative.
    this.eyeY = start.y + EYE;

    this.colliders = [];
    this.obstacles = [];
    this.groundHoles = [];
    this.bounds = 56;

    this.keys = new Set();
    this.touch = { x: 0, y: 0 };
    this.touchSprint = false;
    this.lookTouch = null;
    this.lookPointerId = null;
    this.dragging = false;
    this.lastPointer = { x: 0, y: 0 };
    this.seated = null;

    this.sensitivity = 0.0022;
    this.walkSpeed = 3.0;
    this.runSpeed = 5.2;
    this.onInteract = null;

    // Combat dodge: a short burst that still uses the normal collision solver.
    this.dashTime = 0;
    this.dashDuration = 0.2;
    this.dashSpeed = 14;
    this.dashDir = new THREE.Vector3();
    this.dashCooldown = 0;
    this.dashBlocked = false;

    this.bind();
  }

  bind() {
    window.addEventListener("keydown", (e) => {
      if (e.code === "Space") e.preventDefault();
      this.keys.add(e.code);
      if (e.code === "KeyE") this.onInteract?.();
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => this.keys.clear());

    document.addEventListener("mousemove", (e) => {
      if (document.pointerLockElement !== this.dom) return;
      this.look(e.movementX, e.movementY);
    });

    this.dom.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "touch") {
        // Optional camera drag on the right side. The pointer id matters:
        // without it a second thumb on the joystick can hijack the look.
        if (e.clientX > window.innerWidth * 0.42 && this.lookPointerId === null) {
          this.lookPointerId = e.pointerId;
          this.lookTouch = { x: e.clientX, y: e.clientY };
          try { this.dom.setPointerCapture(e.pointerId); } catch { /* ignore */ }
        }
        return;
      }
      if (document.pointerLockElement === this.dom) return;
      this.dragging = true;
      this.lastPointer = { x: e.clientX, y: e.clientY };
    });
    window.addEventListener("pointermove", (e) => {
      if (e.pointerType === "touch") {
        if (e.pointerId !== this.lookPointerId || !this.lookTouch) return;
        this.look((e.clientX - this.lookTouch.x) * 1.4, (e.clientY - this.lookTouch.y) * 1.4);
        this.lookTouch = { x: e.clientX, y: e.clientY };
        return;
      }
      if (!this.dragging) return;
      this.look((e.clientX - this.lastPointer.x) * 1.6, (e.clientY - this.lastPointer.y) * 1.6);
      this.lastPointer = { x: e.clientX, y: e.clientY };
    });
    const endPointer = (e) => {
      if (e.pointerType === "touch") {
        if (e.pointerId !== this.lookPointerId) return;
        this.lookPointerId = null;
        this.lookTouch = null;
        return;
      }
      this.dragging = false;
    };
    window.addEventListener("pointerup", endPointer);
    window.addEventListener("pointercancel", endPointer);

    const stick = document.getElementById("stick");
    const knob = document.getElementById("stickKnob");
    if (stick && knob) {
      let id = null;
      let cx = 0, cy = 0;
      const radius = 42;
      const setKnob = (dx, dy) => { knob.style.transform = `translate(${dx}px, ${dy}px)`; };
      stick.addEventListener("pointerdown", (e) => {
        id = e.pointerId;
        stick.setPointerCapture(id);
        const r = stick.getBoundingClientRect();
        cx = r.left + r.width / 2;
        cy = r.top + r.height / 2;
        e.preventDefault();
      });
      stick.addEventListener("pointermove", (e) => {
        if (e.pointerId !== id) return;
        let dx = e.clientX - cx;
        let dy = e.clientY - cy;
        const d = Math.hypot(dx, dy) || 1;
        const k = Math.min(d, radius) / d;
        dx *= k; dy *= k;
        const nx = dx / radius;
        const ny = dy / radius;
        const mag = Math.hypot(nx, ny);
        const dead = 0.12;
        if (mag <= dead) {
          this.touch.x = 0;
          this.touch.y = 0;
        } else {
          const scaled = (mag - dead) / (1 - dead);
          this.touch.x = (nx / mag) * scaled;
          this.touch.y = (ny / mag) * scaled;
        }
        setKnob(dx, dy);
      });
      const end = (e) => {
        if (id !== null && e.pointerId !== id) return;
        id = null;
        this.touch.x = 0;
        this.touch.y = 0;
        setKnob(0, 0);
      };
      stick.addEventListener("pointerup", end);
      stick.addEventListener("pointercancel", end);
    }

    document.getElementById("touchInteract")?.addEventListener("click", () => this.onInteract?.());
    const runBtn = document.getElementById("touchRun");
    if (runBtn) {
      runBtn.addEventListener("click", () => {
        this.touchSprint = !this.touchSprint;
        runBtn.classList.toggle("on", this.touchSprint);
      });
    }
  }

  look(dx, dy) {
    this.yaw -= dx * this.sensitivity;
    this.pitch -= dy * this.sensitivity;
    const lim = Math.PI / 2 - 0.06;
    this.pitch = Math.max(-lim, Math.min(lim, this.pitch));
  }

  get forward() {
    return new THREE.Vector3(
      -Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * Math.cos(this.pitch),
    );
  }

  get flatForward() {
    return new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  setLook(yaw, pitch = 0) {
    this.yaw = yaw;
    this.pitch = pitch;
  }

  setColliders(list) { this.colliders = list; }
  setObstacles(list) { this.obstacles = list; }

  /**
   * Start a short combat dodge. The velocity is applied inside update(), so it
   * still resolves against walls, stairs and obstacle circles.
   */
  dash(dir, { speed = 14, duration = 0.2 } = {}) {
    if (this.dashCooldown > 0 || this.seated) return false;
    this.dashDir.copy(dir);
    this.dashDir.y = 0;
    if (this.dashDir.lengthSq() < 0.0001) this.dashDir.copy(this.flatForward);
    this.dashDir.normalize();
    this.dashTime = duration;
    this.dashDuration = duration;
    this.dashSpeed = speed;
    this.dashCooldown = 0.55;
    this.dashBlocked = false;
    return true;
  }

  sitAt(pos, yaw, eyeHeight = 1.05) {
    this.seated = {
      pos: pos.clone(),
      yaw,
      eye: eyeHeight,
      pitch: -0.05,
    };
    this.position.copy(pos);
    this.velocity.set(0, 0, 0);
    this.vy = 0;
    this.yaw = yaw;
    this.pitch = -0.05;
    this.eyeY = pos.y + EYE;
  }

  stand() {
    if (!this.seated) return;
    this.seated = null;
    this.position.y = this.floorAt(this.position.x, this.position.z, this.position.y + 0.5);
    this.eyeY = this.position.y + EYE;
  }

  reset() {
    this.seated = null;
    this.riding = false;
    this.position.copy(this.start);
    this.velocity.set(0, 0, 0);
    this.vy = 0;
    this.eyeY = this.position.y + EYE;
    this.yaw = 0;
    this.pitch = -0.03;
    this.dashTime = 0;
    this.dashCooldown = 0;
  }

  /* ---------- collision helpers ---------- */
  static toLocal(x, z, c) {
    const dx = x - c.x;
    const dz = z - c.z;
    const cos = Math.cos(c.ry || 0);
    const sin = Math.sin(c.ry || 0);
    return [dx * cos - dz * sin, dx * sin + dz * cos];
  }

  static toWorld(lx, lz, c) {
    const cos = Math.cos(c.ry || 0);
    const sin = Math.sin(c.ry || 0);
    return [c.x + lx * cos + lz * sin, c.z - lx * sin + lz * cos];
  }

  inGroundHole(x, z) {
    for (const h of this.groundHoles) {
      if (h.kind === "circle") {
        if (Math.hypot(x - h.x, z - h.z) <= h.r) return true;
      } else if (h.kind === "rect") {
        const x1 = Math.min(h.x1, h.x2);
        const x2 = Math.max(h.x1, h.x2);
        const z1 = Math.min(h.z1, h.z2);
        const z2 = Math.max(h.z1, h.z2);
        if (x >= x1 && x <= x2 && z >= z1 && z <= z2) return true;
      }
    }
    return false;
  }

  floorAt(x, z, feetY) {
    // The implicit terrain floor is at y=0, but it is absent above the
    // cellar stair / shaft, and irrelevant once the player is underground.
    let floor = (feetY > -0.05 && !this.inGroundHole(x, z)) ? 0 : -Infinity;
    for (const c of this.colliders) {
      if (!c.walkable || c.disabled) continue;
      const top = c.y + c.h / 2;
      if (top > feetY + STEP_UP) continue;
      const [lx, lz] = Player.toLocal(x, z, c);
      if (Math.abs(lx) <= c.w / 2 + 0.02 && Math.abs(lz) <= c.d / 2 + 0.02) {
        if (top > floor) floor = top;
      }
    }
    return floor;
  }

  resolveCollision() {
    const p = this.position;
    for (const c of this.colliders) {
      if (!c.solid || c.disabled) continue;
      const top = c.y + c.h / 2;
      const bottom = c.y - c.h / 2;
      if (top <= p.y + STEP_UP) continue;
      if (bottom >= p.y + HEAD) continue;

      const [lx, lz] = Player.toLocal(p.x, p.z, c);
      const hw = c.w / 2;
      const hd = c.d / 2;
      const cx = clamp(lx, -hw, hw);
      const cz = clamp(lz, -hd, hd);
      let dx = lx - cx;
      let dz = lz - cz;
      const d = Math.hypot(dx, dz);
      let nx = lx;
      let nz = lz;
      if (d < 0.0001) {
        // inside the box — push along the shallowest axis
        const px = hw - Math.abs(lx);
        const pz = hd - Math.abs(lz);
        if (px < pz) nx = Math.sign(lx || 1) * (hw + RADIUS);
        else nz = Math.sign(lz || 1) * (hd + RADIUS);
      } else if (d < RADIUS) {
        const k = (RADIUS - d) / d;
        nx += dx * k;
        nz += dz * k;
      } else {
        continue;
      }
      const [wx, wz] = Player.toWorld(nx, nz, c);
      p.x = wx;
      p.z = wz;
    }
  }

  update(dt) {
    if (this.seated) {
      const s = this.seated;
      this.camera.rotation.order = "YXZ";
      this.camera.rotation.set(this.pitch, this.yaw, 0);
      this.camera.position.set(s.pos.x, s.pos.y + s.eye, s.pos.z);
      return;
    }

    let ix = 0, iz = 0;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) iz += 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) iz -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) ix += 1;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) ix -= 1;
    ix += this.touch.x;
    iz -= this.touch.y;

    const inputLen = Math.hypot(ix, iz);
    if (inputLen > 1) { ix /= inputLen; iz /= inputLen; }

    const sprint = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight") || this.touchSprint;
    const speed = sprint ? this.runSpeed : this.walkSpeed;

    const f = this.flatForward;
    const r = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const desired = new THREE.Vector3()
      .addScaledVector(f, iz)
      .addScaledVector(r, ix)
      .multiplyScalar(speed);

    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (this.dashTime > 0) {
      this.dashTime = Math.max(0, this.dashTime - dt);
      const k = 0.4 + (this.dashTime / Math.max(this.dashDuration, 0.001)) * 0.6;
      this.velocity.x = this.dashDir.x * this.dashSpeed * k;
      this.velocity.z = this.dashDir.z * this.dashSpeed * k;
    } else {
      const accel = inputLen > 0.02 ? 14 : 18;
      this.velocity.x += (desired.x - this.velocity.x) * Math.min(1, accel * dt);
      this.velocity.z += (desired.z - this.velocity.z) * Math.min(1, accel * dt);
    }

    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;

    this.resolveCollision();

    // circles (bamboo clumps, pond, props)
    for (const o of this.obstacles) {
      // Some obstacles are surface-only (e.g. the skywell rim): their light
      // shaft or stairwell continues below ground and must stay walkable.
      if (o.yMin !== undefined && this.position.y < o.yMin) continue;
      if (o.yMax !== undefined && this.position.y > o.yMax) continue;
      const dx = this.position.x - o.x;
      const dz = this.position.z - o.z;
      const d = Math.hypot(dx, dz);
      const min = o.r + RADIUS;
      if (d < min && d > 0.0001) {
        const k = min / d;
        this.position.x = o.x + dx * k;
        this.position.z = o.z + dz * k;
      }
    }

    const dist = Math.hypot(this.position.x, this.position.z);
    if (dist > this.bounds) {
      const k = this.bounds / dist;
      this.position.x *= k;
      this.position.z *= k;
    }

    // vertical: stairs / floors / gravity
    const floor = this.floorAt(this.position.x, this.position.z, this.position.y);
    if (floor !== -Infinity && this.position.y <= floor + 0.02) {
      this.position.y = floor;
      this.vy = 0;
      this.grounded = true;
    } else {
      this.grounded = false;
    }

    if (this.keys.has("Space") && this.grounded) {
      this.vy = 4.7;
      this.grounded = false;
    }

    if (!this.grounded) {
      this.vy -= 13.5 * dt;
      this.position.y += this.vy * dt;
      const f2 = this.floorAt(this.position.x, this.position.z, this.position.y + 0.4);
      if (f2 !== -Infinity && this.position.y <= f2) {
        this.position.y = f2;
        this.vy = 0;
        this.grounded = true;
      }
      if (this.position.y < -6) this.reset();
    }

    // Headroom: a ceiling is a vertical limit, not a horizontal wall.
    let ceiling = Infinity;
    for (const c of this.colliders) {
      if (!c.ceiling || c.disabled) continue;
      const [lx, lz] = Player.toLocal(this.position.x, this.position.z, c);
      if (Math.abs(lx) <= c.w / 2 && Math.abs(lz) <= c.d / 2) {
        const bottom = c.y - c.h / 2;
        if (bottom > this.position.y + 1.0 && bottom < ceiling) ceiling = bottom;
      }
    }
    if (this.position.y + HEAD > ceiling) {
      this.position.y = ceiling - HEAD;
      this.vy = Math.min(this.vy, 0);
    }

    // camera
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const targetBob = Math.min(1, horizSpeed / this.walkSpeed);
    this.bobAmount += (targetBob - this.bobAmount) * Math.min(1, dt * 8);
    if (horizSpeed > 0.1) this.bob += dt * (5.2 + horizSpeed * 0.9);

    const bobY = Math.sin(this.bob * 2) * 0.028 * this.bobAmount;
    const bobX = Math.cos(this.bob) * 0.018 * this.bobAmount;

    // Smooth only the camera's vertical follow so stair steps don't snap the view.
    // Feet/collision stay authoritative (this.position.y is untouched here).
    const targetEyeY = this.position.y + EYE + bobY;
    if (Math.abs(targetEyeY - this.eyeY) > 1.35) {
      // Teleport, spawn or long fall: don't ease across the gap.
      this.eyeY = targetEyeY;
    } else {
      this.eyeY = THREE.MathUtils.damp(this.eyeY, targetEyeY, 14, dt);
    }

    this.camera.rotation.order = "YXZ";
    this.camera.rotation.set(this.pitch, this.yaw, 0);
    this.camera.position.set(
      this.position.x + bobX,
      this.eyeY,
      this.position.z,
    );
  }
}
