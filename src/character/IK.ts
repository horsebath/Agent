import * as THREE from 'three';

/**
 * Two-bone IK solver using the law of cosines.
 * Given a root position, target position, and bone lengths,
 * computes the joint (elbow/knee) position.
 */
export function solveTwoBoneIK(
  rootPos: THREE.Vector3,
  targetPos: THREE.Vector3,
  len1: number,
  len2: number,
  poleDir: THREE.Vector3,
): { mid: THREE.Vector3; end: THREE.Vector3 } {
  const toTarget = new THREE.Vector3().subVectors(targetPos, rootPos);
  let dist = toTarget.length();

  // Clamp to reachable range
  const maxReach = len1 + len2 - 0.001;
  const minReach = Math.abs(len1 - len2) + 0.001;
  dist = Math.max(minReach, Math.min(maxReach, dist));

  const dir = toTarget.normalize();

  // Law of cosines: angle at root
  const cosAngle = (len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist);
  const angle = Math.acos(THREE.MathUtils.clamp(cosAngle, -1, 1));

  // Build a coordinate frame
  const pole = poleDir.clone().normalize();
  const right = new THREE.Vector3().crossVectors(dir, pole).normalize();
  const up = new THREE.Vector3().crossVectors(right, dir).normalize();

  // Mid joint position
  const mid = rootPos.clone()
    .add(dir.clone().multiplyScalar(Math.cos(angle) * len1))
    .add(up.multiplyScalar(Math.sin(angle) * len1));

  // End effector
  const end = rootPos.clone().add(dir.multiplyScalar(dist));

  return { mid, end };
}

/**
 * FABRIK (Forward And Backward Reaching Inverse Kinematics)
 * for multi-joint chains like spine or fingers.
 */
export function solveFABRIK(
  points: THREE.Vector3[],
  target: THREE.Vector3,
  lengths: number[],
  iterations = 8,
): void {
  const totalLen = lengths.reduce((a, b) => a + b, 0);
  const rootPos = points[0].clone();
  const distToTarget = rootPos.distanceTo(target);

  if (distToTarget > totalLen) {
    // Target unreachable - stretch toward it
    const dir = new THREE.Vector3().subVectors(target, rootPos).normalize();
    for (let i = 1; i < points.length; i++) {
      points[i].copy(points[i - 1]).add(dir.clone().multiplyScalar(lengths[i - 1]));
    }
    return;
  }

  for (let iter = 0; iter < iterations; iter++) {
    // Backward pass
    points[points.length - 1].copy(target);
    for (let i = points.length - 2; i >= 0; i--) {
      const dir = new THREE.Vector3().subVectors(points[i], points[i + 1]).normalize();
      points[i].copy(points[i + 1]).add(dir.multiplyScalar(lengths[i]));
    }

    // Forward pass
    points[0].copy(rootPos);
    for (let i = 1; i < points.length; i++) {
      const dir = new THREE.Vector3().subVectors(points[i], points[i - 1]).normalize();
      points[i].copy(points[i - 1]).add(dir.multiplyScalar(lengths[i - 1]));
    }
  }
}
