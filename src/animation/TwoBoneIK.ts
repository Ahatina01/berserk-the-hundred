import * as THREE from 'three';

const DOWN = new THREE.Vector3(0, -1, 0);
const shoulderPos = new THREE.Vector3();
const target = new THREE.Vector3();
const dir = new THREE.Vector3();
const poleDir = new THREE.Vector3();
const elbowPos = new THREE.Vector3();
const upperDir = new THREE.Vector3();
const lowerDir = new THREE.Vector3();
const parentQuat = new THREE.Quaternion();
const currentWorldQuat = new THREE.Quaternion();
const desiredWorldQuat = new THREE.Quaternion();
const localQuat = new THREE.Quaternion();
const invParentQuat = new THREE.Quaternion();
const lowerWorldQuat = new THREE.Quaternion();

export interface TwoBoneIKParams {
  upper: THREE.Object3D;
  lower: THREE.Object3D;
  end: THREE.Object3D;
  targetWorld: THREE.Vector3;
  upperLength: number;
  lowerLength: number;
  /** World-space direction used to push the elbow out of the straight line. */
  poleDirection: THREE.Vector3;
  /** 0..1 blend from the current arm pose into the IK solution. */
  weight: number;
  /** Optional desired world orientation for the end joint (hand). */
  endWorldQuaternion?: THREE.Quaternion | null;
}

/**
 * Analytic two-bone IK. The upper and lower segments point along local -Y in
 * this project's procedural rigs. The solver converts world-space directions
 * back into local quaternions, then blends with the existing pose so mode
 * changes (free arm -> two-handed grip) remain smooth.
 */
export function solveTwoBoneIK(params: TwoBoneIKParams): boolean {
  const { upper, lower, end, upperLength, lowerLength } = params;
  const weight = THREE.MathUtils.clamp(params.weight, 0, 1);
  if (weight <= 0.001 || !upper.parent) return false;

  upper.getWorldPosition(shoulderPos);
  target.copy(params.targetWorld);
  dir.copy(target).sub(shoulderPos);
  let distance = dir.length();
  if (distance < 1e-5) return false;

  const maxReach = upperLength + lowerLength - 0.006;
  const minReach = Math.max(0.04, Math.abs(upperLength - lowerLength) + 0.006);
  let reached = true;
  if (distance > maxReach) {
    target.copy(shoulderPos).addScaledVector(dir.normalize(), maxReach);
    distance = maxReach;
    reached = false;
  } else if (distance < minReach) {
    target.copy(shoulderPos).addScaledVector(dir.normalize(), minReach);
    distance = minReach;
    reached = false;
  }
  dir.copy(target).sub(shoulderPos).normalize();

  const a = (upperLength * upperLength - lowerLength * lowerLength + distance * distance) / (2 * distance);
  const hSq = Math.max(0, upperLength * upperLength - a * a);
  const h = Math.sqrt(hSq);

  poleDir.copy(params.poleDirection);
  poleDir.addScaledVector(dir, -poleDir.dot(dir));
  if (poleDir.lengthSq() < 1e-5) {
    poleDir.set(1, -0.5, 0);
    poleDir.addScaledVector(dir, -poleDir.dot(dir));
  }
  poleDir.normalize();

  elbowPos.copy(shoulderPos).addScaledVector(dir, a).addScaledVector(poleDir, h);
  upperDir.copy(elbowPos).sub(shoulderPos).normalize();
  lowerDir.copy(target).sub(elbowPos).normalize();

  upper.parent.getWorldQuaternion(parentQuat);
  invParentQuat.copy(parentQuat).invert();

  desiredWorldQuat.setFromUnitVectors(DOWN, upperDir);
  if (weight < 0.999) {
    upper.getWorldQuaternion(currentWorldQuat);
    currentWorldQuat.slerp(desiredWorldQuat, weight);
    desiredWorldQuat.copy(currentWorldQuat);
  }
  localQuat.copy(invParentQuat).multiply(desiredWorldQuat);
  upper.quaternion.copy(localQuat);
  upper.updateWorldMatrix(true, false);
  upper.getWorldQuaternion(lowerWorldQuat);

  currentWorldQuat.copy(lowerWorldQuat);
  desiredWorldQuat.setFromUnitVectors(DOWN, lowerDir);
  if (weight < 0.999) {
    lower.getWorldQuaternion(currentWorldQuat);
    currentWorldQuat.slerp(desiredWorldQuat, weight);
    desiredWorldQuat.copy(currentWorldQuat);
  }
  invParentQuat.copy(lowerWorldQuat).invert();
  localQuat.copy(invParentQuat).multiply(desiredWorldQuat);
  lower.quaternion.copy(localQuat);
  lower.updateWorldMatrix(true, false);
  lower.getWorldQuaternion(lowerWorldQuat);

  if (params.endWorldQuaternion) {
    invParentQuat.copy(lowerWorldQuat).invert();
    localQuat.copy(invParentQuat).multiply(params.endWorldQuaternion);
    if (weight < 0.999) {
      end.getWorldQuaternion(currentWorldQuat);
      currentWorldQuat.slerp(params.endWorldQuaternion, weight);
      invParentQuat.copy(lowerWorldQuat).invert();
      localQuat.copy(invParentQuat).multiply(currentWorldQuat);
    }
    end.quaternion.copy(localQuat);
  }
  return reached;
}
