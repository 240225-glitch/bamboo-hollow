import * as THREE from "three";

const smooth = THREE.MathUtils.smoothstep;

/** The bundled macaque is a single unrigged mesh. Add a small GPU skin in
 * its original coordinates, preserving the model, UVs and fur material. */
export function rigBundledMonkey(object) {
  const meshes = [];
  object.traverse((mesh) => {
    if (mesh.isMesh && !mesh.isSkinnedMesh && mesh.name === "Object_4") meshes.push(mesh);
  });
  const rigs = [];
  for (const mesh of meshes) {
    const geometry = mesh.geometry.clone();
    geometry.computeBoundingBox();
    const box = geometry.boundingBox;
    const h = box.max.y - box.min.y;
    const center = box.getCenter(new THREE.Vector3());
    // This layout belongs to the bundled upright macaque, not arbitrary imports.
    if (h < 0.001 || Math.abs((box.max.x - box.min.x) / h - 0.502) > 0.03) {
      geometry.dispose();
      continue;
    }
    const root = new THREE.Bone();
    root.name = "monkey-body";
    const bones = [root];
    const limbs = [];
    const addLimb = (name, side, pivot, hinge) => {
      const upper = new THREE.Bone();
      upper.name = name;
      upper.position.set(...pivot).multiplyScalar(h).add(center);
      root.add(upper);
      const lower = new THREE.Bone();
      lower.name = `${name}-hinge`;
      lower.position.set(...hinge).multiplyScalar(h).add(center).sub(upper.position);
      upper.add(lower);
      const index = bones.length;
      bones.push(upper, lower);
      limbs.push({ upper, lower, side, kind: name.includes("arm") ? "arm" : "leg", index });
    };
    // The scan has one arm forward and one back; use each actual shoulder/elbow.
    addLimb("left-arm", -1, [-0.15, 0.22, -0.08], [-0.20, 0.0, -0.20]);
    addLimb("right-arm", 1, [0.12, 0.20, 0.04], [0.17, -0.02, 0.125]);
    addLimb("left-leg", -1, [-0.095, -0.17, 0.01], [-0.11, -0.34, -0.03]);
    addLimb("right-leg", 1, [0.095, -0.17, 0.01], [0.11, -0.34, -0.03]);

    const positions = geometry.attributes.position;
    const indices = new Uint16Array(positions.count * 4);
    const weights = new Float32Array(positions.count * 4);
    for (let i = 0; i < positions.count; i++) {
      const x = (positions.getX(i) - center.x) / h;
      const y = (positions.getY(i) - center.y) / h;
      const z = (positions.getZ(i) - center.z) / h;
      const side = x < 0 ? -1 : 1;
      const shoulder = 1 - smooth(y, 0.16, 0.29);
      const proximal = smooth(y, -0.15, 0.15);
      const outer = smooth(Math.abs(x), 0.06 + proximal * 0.06, 0.12 + proximal * 0.07);
      const armDepth = side < 0
        ? 1 - smooth(z, -0.15 + y * 0.5, -0.05 + y * 0.5)
        : smooth(z, 0.02 - y * 0.2, 0.11 - y * 0.2);
      const arm = outer * shoulder * armDepth * smooth(y, -0.36, -0.29);
      const leg = (1 - arm) * (1 - smooth(y, -0.25, -0.13))
        * (1 - smooth(z, 0.075, 0.16)) * smooth(z, -0.25, -0.17);
      const isArm = arm > leg;
      const influence = isArm ? arm : leg;
      const limb = limbs[(isArm ? 0 : 2) + (side > 0 ? 1 : 0)];
      const bend = 1 - smooth(y, isArm ? -0.07 : -0.38, isArm ? 0.06 : -0.29);
      indices.set([0, limb.index, limb.index + 1, 0], i * 4);
      weights.set([1 - influence, influence * (1 - bend), influence * bend, 0], i * 4);
    }
    geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(indices, 4));
    geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weights, 4));
    const skin = new THREE.SkinnedMesh(geometry, mesh.material);
    skin.name = mesh.name;
    skin.position.copy(mesh.position);
    skin.quaternion.copy(mesh.quaternion);
    skin.scale.copy(mesh.scale);
    skin.castShadow = mesh.castShadow;
    skin.receiveShadow = mesh.receiveShadow;
    // Limb motion extends beyond the static geometry's bounds.
    skin.frustumCulled = false;
    const parent = mesh.parent;
    parent.add(skin);
    skin.add(root);
    parent.updateWorldMatrix(true, true);
    skin.bind(new THREE.Skeleton(bones));
    parent.remove(mesh);
    mesh.geometry.dispose();
    rigs.push({ limbs, skeleton: skin.skeleton });
  }
  return rigs;
}

/** Shared poses for both the detailed mesh and the low-poly fallback. */
export function poseMonkeyLimbs(limbs, phase, moving, time, playing, greeting) {
  const scratch = Math.max(0, Math.sin((time % 13 - 9) * Math.PI / 3))
    * (time % 13 > 9 ? 1 : 0) * (1 - moving);
  for (const limb of limbs) {
    const { upper, lower, side, kind } = limb;
    const leg = kind === "leg";
    const stride = Math.sin(phase + (side < 0 ? Math.PI : 0) + (leg ? Math.PI : 0));
    const idle = Math.sin(time * 1.8 + side) * (leg ? 0.025 : 0.07) * (1 - moving);
    upper.rotation.x = stride * moving * (leg ? 0.32 : 0.30) + idle;
    upper.rotation.z = Math.sin(time * 1.1 + side) * (leg ? 0.015 : 0.035) * (1 - moving);
    lower.rotation.x = (leg ? -1 : 1) * Math.max(0, -stride) * moving * (leg ? 0.40 : 0.22);
    lower.rotation.z = 0;
    if (playing) {
      upper.rotation.x += leg ? -0.25 : 0.20;
      lower.rotation.x += leg ? -0.35 : 0.20;
      upper.rotation.z += side * (leg ? 0.08 : 0.10);
    } else if (!leg && side < 0) {
      const lift = Math.max(scratch, greeting);
      upper.rotation.x += lift * 0.35;
      upper.rotation.z -= lift * 0.08;
      lower.rotation.x += lift * (0.25 + Math.sin(time * 12) * 0.06);
      lower.rotation.z += greeting * Math.sin(time * 13) * 0.10;
    }
  }
}
