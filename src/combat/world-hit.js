import * as THREE from "three";

/**
 * Analytic world collision for the combat mode.
 *
 * Bullets and enemy projectiles must not use the render meshes: the grove is
 * made of thousands of instanced blades and merged house chunks. The player
 * colliders and obstacle circles are already the authoritative, cheap shape of
 * the world, so rays are tested against those instead.
 */

const EPS = 1e-7;

function worldFromLocal(nx, ny, nz, c) {
  const cos = Math.cos(c.ry || 0);
  const sin = Math.sin(c.ry || 0);
  return new THREE.Vector3(
    nx * cos + nz * sin,
    ny,
    -nx * sin + nz * cos,
  );
}

/**
 * Ray vs a rotated solid box.
 * Boxes are stored as { x, y(centre), z, w, h, d, ry }.
 * @returns {{ distance:number, point:THREE.Vector3, normal:THREE.Vector3 }|null}
 */
export function rayBox(origin, dir, maxDist, box) {
  if (!box || box.disabled || box.solid === false || box.walkable) return null;

  const cos = Math.cos(box.ry || 0);
  const sin = Math.sin(box.ry || 0);
  const ox = origin.x - box.x;
  const oz = origin.z - box.z;
  const lox = ox * cos - oz * sin;
  const loz = ox * sin + oz * cos;
  const ldx = dir.x * cos - dir.z * sin;
  const ldz = dir.x * sin + dir.z * cos;

  const hw = box.w / 2;
  const hh = box.h / 2;
  const hd = box.d / 2;
  const minY = box.y - hh;
  const maxY = box.y + hh;

  let tmin = 0;
  let tmax = maxDist;
  let axis = -1;
  let side = 0;

  // X slab
  if (Math.abs(ldx) < EPS) {
    if (lox < -hw || lox > hw) return null;
  } else {
    let t1 = (-hw - lox) / ldx;
    let t2 = (hw - lox) / ldx;
    let s = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = 0; side = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  // Y slab
  if (Math.abs(dir.y) < EPS) {
    if (origin.y < minY || origin.y > maxY) return null;
  } else {
    let t1 = (minY - origin.y) / dir.y;
    let t2 = (maxY - origin.y) / dir.y;
    let s = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = 1; side = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  // Z slab
  if (Math.abs(ldz) < EPS) {
    if (loz < -hd || loz > hd) return null;
  } else {
    let t1 = (-hd - loz) / ldz;
    let t2 = (hd - loz) / ldz;
    let s = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = 2; side = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  if (axis < 0 || tmin < 0 || tmin > maxDist) return null;

  const localNormal = new THREE.Vector3();
  if (axis === 0) localNormal.set(side, 0, 0);
  else if (axis === 1) localNormal.set(0, side, 0);
  else localNormal.set(0, 0, side);

  return {
    distance: tmin,
    point: origin.clone().addScaledVector(dir, tmin),
    normal: worldFromLocal(localNormal.x, localNormal.y, localNormal.z, box),
  };
}

/**
 * Ray vs a vertical collider circle (bamboo clump, rock, well...).
 * @returns {{ distance:number, point:THREE.Vector3, normal:THREE.Vector3 }|null}
 */
export function rayObstacle(origin, dir, maxDist, o, height = 2.4) {
  if (!o || o.r <= 0) return null;
  // The pond's player-collision circle is not a wall; let bullets cross water.
  if (o.r > 2.2) return null;

  const ox = origin.x - o.x;
  const oz = origin.z - o.z;
  const a = dir.x * dir.x + dir.z * dir.z;
  if (a < EPS) return null;
  const b = 2 * (ox * dir.x + oz * dir.z);
  const c = ox * ox + oz * oz - o.r * o.r;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const root = Math.sqrt(disc);
  let t = (-b - root) / (2 * a);
  if (t < 0) t = (-b + root) / (2 * a);
  if (t <= 0.02 || t > maxDist) return null;

  const hx = origin.x + dir.x * t;
  const hy = origin.y + dir.y * t;
  const hz = origin.z + dir.z * t;
  if (hy < 0 || hy > height) return null;

  const nx = (hx - o.x) / o.r;
  const nz = (hz - o.z) / o.r;
  return {
    distance: t,
    point: new THREE.Vector3(hx, hy, hz),
    normal: new THREE.Vector3(nx, 0, nz).normalize(),
  };
}

/**
 * Nearest solid hit for a ray in the world.
 * @param {THREE.Vector3} origin
 * @param {THREE.Vector3} dir normalised
 * @param {number} maxDist
 * @param {Array} colliders house/prop boxes
 * @param {Array} obstacles circle obstacles
 * @param {{ground?: boolean, obstacles?: boolean}} opts
 * @returns {{ distance:number, point:THREE.Vector3, normal:THREE.Vector3,
 *            type:"box"|"obstacle"|"ground", box?:object }|null}
 */
export function raycastWorld(origin, dir, maxDist, colliders = [], obstacles = [], opts = {}) {
  const useGround = opts.ground !== false;
  const useObstacles = opts.obstacles !== false;
  let best = null;

  for (let i = 0; i < colliders.length; i++) {
    const hit = rayBox(origin, dir, maxDist, colliders[i]);
    if (hit && (!best || hit.distance < best.distance)) {
      best = {
        distance: hit.distance,
        point: hit.point,
        normal: hit.normal,
        type: "box",
        box: colliders[i],
      };
    }
  }

  if (useObstacles) {
    for (let i = 0; i < obstacles.length; i++) {
      const hit = rayObstacle(origin, dir, maxDist, obstacles[i]);
      if (hit && (!best || hit.distance < best.distance)) {
        best = {
          distance: hit.distance,
          point: hit.point,
          normal: hit.normal,
          type: "obstacle",
          obstacle: obstacles[i],
        };
      }
    }
  }

  if (useGround && dir.y < -EPS && origin.y > 0) {
    const t = -origin.y / dir.y;
    if (t > 0.02 && t <= maxDist && (!best || t < best.distance)) {
      best = {
        distance: t,
        point: new THREE.Vector3(origin.x + dir.x * t, 0, origin.z + dir.z * t),
        normal: new THREE.Vector3(0, 1, 0),
        type: "ground",
      };
    }
  }

  return best;
}

/**
 * Distance to the first solid surface along a ray, or Infinity.
 */
export function wallDistance(origin, dir, maxDist, colliders, obstacles, opts) {
  const hit = raycastWorld(origin, dir, maxDist, colliders, obstacles, opts);
  return hit ? hit.distance : Infinity;
}

/**
 * Line-of-sight check between two world points (chest height offsets handled
 * by the caller). Uses one analytic ray and a small skin distance so a guard
 * standing against a wall is not considered blocked by its own cover.
 */
export function hasLineOfSight(from, to, colliders, obstacles, opts = {}) {
  const dir = new THREE.Vector3().subVectors(to, from);
  const dist = dir.length();
  if (dist < 0.05) return true;
  dir.multiplyScalar(1 / dist);
  const hit = raycastWorld(from, dir, dist - 0.35, colliders, obstacles, {
    ground: false,
    obstacles: opts.obstacles !== false,
  });
  return !hit;
}

/**
 * Quick point-in-solid test used by spawns and loot placement.
 */
export function pointInCollider(x, z, y, radius, colliders) {
  for (const c of colliders) {
    if (!c || c.disabled || c.solid === false || c.walkable) continue;
    if (y < c.y - c.h / 2 - radius || y > c.y + c.h / 2 + radius) continue;
    const dx = x - c.x;
    const dz = z - c.z;
    const cos = Math.cos(c.ry || 0);
    const sin = Math.sin(c.ry || 0);
    const lx = dx * cos - dz * sin;
    const lz = dx * sin + dz * cos;
    if (Math.abs(lx) <= c.w / 2 + radius && Math.abs(lz) <= c.d / 2 + radius) {
      return c;
    }
  }
  return null;
}
