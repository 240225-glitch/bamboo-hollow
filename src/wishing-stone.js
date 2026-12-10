import * as THREE from "three";

/*
 * 许愿石 / Wishing Stone.
 *
 * A small star-marked stone on the pond bank. It is quiet by day; during a
 * summer meteor shower it becomes the place to make a wish.
 */

export function createWishingStone(M) {
  const group = new THREE.Group();
  group.name = "wishing-stone";

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.46, 0.12, 8), M.stone);
  base.position.y = 0.06;
  group.add(base);

  // A deliberate upright slab, not another random boulder.
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.58, 1.02, 0.22), M.stoneDark);
  body.position.y = 0.62;
  body.rotation.y = 0.1;
  group.add(body);

  const cap = new THREE.Mesh(new THREE.DodecahedronGeometry(0.23, 0), M.stoneDark);
  cap.scale.set(1.1, 0.72, 0.82);
  cap.position.set(0.01, 1.15, -0.01);
  cap.rotation.set(0.08, 0.65, 0.05);
  group.add(cap);

  // Gold stars and rings on both faces, so the marker reads from the path.
  const starMat = new THREE.MeshStandardMaterial({
    color: 0xffd48a,
    metalness: 0.55,
    roughness: 0.28,
    emissive: 0x7a3d0d,
    emissiveIntensity: 0.8,
  });
  for (const side of [-1, 1]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.009, 6, 28), M.gold);
    ring.position.set(0, 0.76, side * 0.122);
    ring.rotation.z = 0.08;
    group.add(ring);

    const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.078, 0), starMat);
    star.scale.set(1, 1.3, 0.3);
    star.position.set(-0.015, 0.76, side * 0.13);
    star.rotation.set(0.06, 0, 0.2 * side);
    group.add(star);
  }

  // A ring of pebbles makes the stone read as a deliberate marker.
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.2;
    const pebble = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.075 + (i % 3) * 0.012, 0),
      M.stone,
    );
    pebble.scale.y = 0.55;
    pebble.position.set(Math.cos(a) * 0.52, 0.035, Math.sin(a) * 0.52);
    pebble.rotation.y = a;
    group.add(pebble);
  }

  // A low warm light makes the star visible after dark without a big lamp.
  const glow = new THREE.PointLight(0xffc070, 0.85, 2.6, 1.8);
  glow.position.set(0, 0.9, 0);
  group.add(glow);

  group.traverse((obj) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
  });

  return group;
}
