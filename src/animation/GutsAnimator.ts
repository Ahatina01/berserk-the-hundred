import * as THREE from 'three';
import type { AttackDef } from '../config/gameConfig';
import type { GutsRig } from '../models/GutsModel';
import { clamp, damp, easeInOutCubic, easeOutCubic, TAU } from '../utils/math';
import { solveTwoBoneIK } from './TwoBoneIK';

export type GutsAnimState = 'idle' | 'move' | 'attack' | 'dodge' | 'block' | 'hurt' | 'guardBreak' | 'dead';
export type AttackKind = 'normal' | 'heavy' | 'spin';
export type HurtKind = 'light' | 'heavy' | 'guardBreak';

export interface GutsAnimationInput {
  state: GutsAnimState;
  speed: number;
  localMoveX: number;
  localMoveZ: number;
  turnRate: number;
  sprinting: boolean;
  blocking: boolean;
  attackKind: AttackKind | null;
  attackDef: AttackDef | null;
  attackElapsed: number;
  rage?: boolean;
  ragePulse?: number;
  comboIndex: number;
  dodgeTime: number;
  hurtKind: HurtKind;
  blockRecoil: number;
  celebrating: boolean;
  isDead: boolean;
  deathTime: number;
  preview: boolean;
  onGround: boolean;
  groundHeight?: (x: number, z: number) => number;
}

type Vec3 = [number, number, number];

interface Pose {
  hipX: number;
  hipY: number;
  hipZ: number;
  hips: Vec3;
  spine: Vec3;
  chest: Vec3;
  neck: Vec3;
  head: Vec3;
  thighL: Vec3;
  thighR: Vec3;
  kneeL: Vec3;
  kneeR: Vec3;
  ankleL: Vec3;
  ankleR: Vec3;
  freeShoulderL: Vec3;
  freeElbowL: Vec3;
  freeWristL: Vec3;
  pauldronL: Vec3;
  pauldronR: Vec3;
  cape: Vec3;
  weaponPos: Vec3;
  weaponDir: Vec3;
  weaponRoll: number;
  gripTarget: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);

const qRoll = new THREE.Quaternion();
const qAlign = new THREE.Quaternion();
const qHand = new THREE.Quaternion();
const worldQuat = new THREE.Quaternion();
const chestQuat = new THREE.Quaternion();
const rightDir = new THREE.Vector3();
const forwardDir = new THREE.Vector3();
const poleDir = new THREE.Vector3();
const gripWorld = new THREE.Vector3();
const handOffset = new THREE.Quaternion();
const handOffsetLeft = new THREE.Quaternion();
const dirA = new THREE.Vector3();
const dirB = new THREE.Vector3();
const dirOut = new THREE.Vector3();
const dirAxis = new THREE.Vector3();
const qDir = new THREE.Quaternion();

function slerpDir(out: Vec3, a: Vec3, b: Vec3, t: number): void {
  dirA.set(a[0], a[1], a[2]);
  dirB.set(b[0], b[1], b[2]);
  if (dirA.lengthSq() < 1e-8) dirA.set(0, 1, 0);
  if (dirB.lengthSq() < 1e-8) dirB.set(0, 1, 0);
  dirA.normalize();
  dirB.normalize();
  const dot = dirA.dot(dirB);
  if (dot > -0.9995) {
    dirOut.copy(dirA).lerp(dirB, t).normalize();
  } else {
    dirAxis.crossVectors(dirA, X_AXIS);
    if (dirAxis.lengthSq() < 1e-5) dirAxis.crossVectors(dirA, new THREE.Vector3(0, 0, 1));
    dirAxis.normalize();
    qDir.setFromAxisAngle(dirAxis, Math.PI * t);
    dirOut.copy(dirA).applyQuaternion(qDir);
  }
  out[0] = dirOut.x;
  out[1] = dirOut.y;
  out[2] = dirOut.z;
}

function makePose(): Pose {
  return {
    hipX: 0,
    hipY: 0,
    hipZ: 0,
    hips: [0.02, 0.04, 0],
    spine: [0.02, 0.03, 0],
    chest: [0.035, 0.02, 0],
    neck: [0, 0, 0],
    head: [0.03, 0, 0],
    thighL: [-0.1, 0, 0.015],
    thighR: [0.12, 0, -0.015],
    kneeL: [0.2, 0, 0],
    kneeR: [0.24, 0, 0],
    ankleL: [-0.1, 0, 0],
    ankleR: [-0.12, 0, 0],
    freeShoulderL: [0.02, 0, 0.13],
    freeElbowL: [-0.3, 0, 0],
    freeWristL: [0.04, 0, 0],
    pauldronL: [0.02, 0, 0.03],
    pauldronR: [0.02, 0, -0.03],
    cape: [0.07, 0, 0],
    weaponPos: [0.02, -0.18, 0.34],
    weaponDir: [-0.22, 0.8, 0.3],
    weaponRoll: 0.12,
    gripTarget: 1,
  };
}

function copyPose(out: Pose, source: Pose): void {
  out.hipX = source.hipX;
  out.hipY = source.hipY;
  out.hipZ = source.hipZ;
  copyTriple(out.hips, source.hips);
  copyTriple(out.spine, source.spine);
  copyTriple(out.chest, source.chest);
  copyTriple(out.neck, source.neck);
  copyTriple(out.head, source.head);
  copyTriple(out.thighL, source.thighL);
  copyTriple(out.thighR, source.thighR);
  copyTriple(out.kneeL, source.kneeL);
  copyTriple(out.kneeR, source.kneeR);
  copyTriple(out.ankleL, source.ankleL);
  copyTriple(out.ankleR, source.ankleR);
  copyTriple(out.freeShoulderL, source.freeShoulderL);
  copyTriple(out.freeElbowL, source.freeElbowL);
  copyTriple(out.freeWristL, source.freeWristL);
  copyTriple(out.pauldronL, source.pauldronL);
  copyTriple(out.pauldronR, source.pauldronR);
  copyTriple(out.cape, source.cape);
  copyTriple(out.weaponPos, source.weaponPos);
  copyTriple(out.weaponDir, source.weaponDir);
  out.weaponRoll = source.weaponRoll;
  out.gripTarget = source.gripTarget;
}

function copyTriple(out: Vec3, source: Vec3): void {
  out[0] = source[0];
  out[1] = source[1];
  out[2] = source[2];
}

function lerpTriple(out: Vec3, a: Vec3, b: Vec3, t: number): void {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
}

function blendPose(out: Pose, a: Pose, b: Pose, t: number): void {
  out.hipX = a.hipX + (b.hipX - a.hipX) * t;
  out.hipY = a.hipY + (b.hipY - a.hipY) * t;
  out.hipZ = a.hipZ + (b.hipZ - a.hipZ) * t;
  lerpTriple(out.hips, a.hips, b.hips, t);
  lerpTriple(out.spine, a.spine, b.spine, t);
  lerpTriple(out.chest, a.chest, b.chest, t);
  lerpTriple(out.neck, a.neck, b.neck, t);
  lerpTriple(out.head, a.head, b.head, t);
  lerpTriple(out.thighL, a.thighL, b.thighL, t);
  lerpTriple(out.thighR, a.thighR, b.thighR, t);
  lerpTriple(out.kneeL, a.kneeL, b.kneeL, t);
  lerpTriple(out.kneeR, a.kneeR, b.kneeR, t);
  lerpTriple(out.ankleL, a.ankleL, b.ankleL, t);
  lerpTriple(out.ankleR, a.ankleR, b.ankleR, t);
  lerpTriple(out.freeShoulderL, a.freeShoulderL, b.freeShoulderL, t);
  lerpTriple(out.freeElbowL, a.freeElbowL, b.freeElbowL, t);
  lerpTriple(out.freeWristL, a.freeWristL, b.freeWristL, t);
  lerpTriple(out.pauldronL, a.pauldronL, b.pauldronL, t);
  lerpTriple(out.pauldronR, a.pauldronR, b.pauldronR, t);
  lerpTriple(out.cape, a.cape, b.cape, t);
  lerpTriple(out.weaponPos, a.weaponPos, b.weaponPos, t);
  slerpDir(out.weaponDir, a.weaponDir, b.weaponDir, t);
  out.weaponRoll = a.weaponRoll + (b.weaponRoll - a.weaponRoll) * t;
  out.gripTarget = a.gripTarget + (b.gripTarget - a.gripTarget) * t;
}

/**
 * Full-body animation controller for Guts. Locomotion and combat states build
 * a target pose, which is blended through damped joint rotations. The sword is
 * driven from a chest socket; both hands are solved to its grip markers with
 * two-bone IK, independent of the combat hit volumes.
 */
export class GutsAnimator {
  private readonly rig: GutsRig;
  private readonly baseHipsY: number;
  private readonly baseHipsX: number;
  private readonly baseHipsZ: number;
  private readonly pose = makePose();
  private readonly basePose = makePose();
  private readonly windupPose = makePose();
  private readonly strikePose = makePose();
  private readonly followPose = makePose();
  private readonly attackStartPose = makePose();
  private readonly tempPose = makePose();
  private readonly socketTarget = new THREE.Vector3();
  private readonly socketQuat = new THREE.Quaternion();
  private readonly currentSocketQuat = new THREE.Quaternion();
  private readonly swordWorldQuat = new THREE.Quaternion();
  private readonly handWorldTarget = new THREE.Quaternion();
  private readonly footTarget = new THREE.Vector3();
  private readonly feet = [
    { anchor: new THREE.Vector3(), planted: false, hasAnchor: false },
    { anchor: new THREE.Vector3(), planted: false, hasAnchor: false },
  ];
  private readonly footWorld = new THREE.Vector3();
  private readonly rootQuat = new THREE.Quaternion();
  private readonly rootPos = new THREE.Vector3();
  private readonly footQuat = new THREE.Quaternion();
  private readonly kneePole = new THREE.Vector3();
  private readonly chestWorldQuat = new THREE.Quaternion();
  private readonly targetSocketWorld = new THREE.Vector3();
  private readonly gripDesired = new THREE.Vector3();
  private readonly shoulderWorld = new THREE.Vector3();
  private readonly reachCorrection = new THREE.Vector3();
  private readonly chestLocalCorrection = new THREE.Vector3();
  private readonly leftShoulderWorld = new THREE.Vector3();
  private readonly offGripOffset = new THREE.Vector3();
  private readonly gripDelta = new THREE.Vector3();
  private phase = 0;
  private time = 0;
  private smoothedSpeed = 0;
  private stepAmplitude = 0.24;
  private stanceFraction = 0.55;
  private gaitCycle = 0.25;
  private gripWeight = 0;
  private weaponInitialized = false;
  private stateTime = 0;
  private previousState: GutsAnimState = 'idle';
  private attackSignature = '';

  constructor(rig: GutsRig) {
    this.rig = rig;
    this.baseHipsY = rig.hips.position.y;
    this.baseHipsX = rig.hips.position.x;
    this.baseHipsZ = rig.hips.position.z;
    const q = new THREE.Quaternion().setFromUnitVectors(UP, new THREE.Vector3(0.2, 0.8, 0.3).normalize());
    this.currentSocketQuat.copy(q);
    rig.weaponSocket.position.set(0.02, -0.18, 0.34);
    rig.weaponSocket.quaternion.copy(q);
    // The fist geometry is built around the handle's local Y. The off hand is
    // rolled 180° so both palms face the grip from opposite sides.
    handOffset.identity();
    handOffsetLeft.setFromAxisAngle(UP, Math.PI);
  }

  reset(): void {
    this.phase = 0;
    this.clearFootPlants();
    this.time = 0;
    this.smoothedSpeed = 0;
    this.gripWeight = 0;
    this.weaponInitialized = false;
    this.stateTime = 0;
    this.previousState = 'idle';
    this.attackSignature = '';
    this.rig.hips.position.set(this.baseHipsX, this.baseHipsY, this.baseHipsZ);
    this.rig.weaponSocket.position.set(0.02, -0.18, 0.34);
    this.currentSocketQuat.identity();
  }

  update(dt: number, input: GutsAnimationInput): void {
    this.time += dt;
    if (input.state !== this.previousState) {
      this.previousState = input.state;
      this.stateTime = 0;
    } else {
      this.stateTime += dt;
    }
    this.smoothedSpeed = damp(this.smoothedSpeed, input.speed, 8, dt);

    // Match the stride cycle to the real distance travelled. The gait phase is
    // shared by the pose builder and the stance/swing transitions.
    if (this.smoothedSpeed > 0.08) {
      const speedT = clamp((this.smoothedSpeed - 2) / 8, 0, 1);
      this.stanceFraction = 0.62 - speedT * 0.26;
      this.stepAmplitude = clamp(0.17 + this.smoothedSpeed * 0.018, 0.2, 0.34);
      this.gaitCycle = clamp(
        (2 * this.stepAmplitude) / Math.max(0.5, this.smoothedSpeed * this.stanceFraction),
        0.16,
        0.5,
      );
      this.phase += (dt / this.gaitCycle) * TAU;
    } else {
      this.phase = damp(this.phase, Math.round(this.phase / TAU) * TAU, 4, dt);
    }

    // Build this frame's target pose.
    copyPose(this.basePose, this.pose);
    this.makeCombatBase(this.basePose);

    if (input.state === 'attack' && input.attackDef) {
      const signature = `${input.attackDef.id}:${input.comboIndex}`;
      if (signature !== this.attackSignature) {
        this.attackSignature = signature;
        // Start the new cut from the pose the previous one finished in. This is
        // what makes a buffered combo look like one continuous movement.
        copyPose(this.attackStartPose, this.pose);
      }
    } else {
      this.attackSignature = '';
    }

    if (input.isDead) {
      this.buildDeath(input);
    } else if (input.celebrating) {
      this.buildCelebration(input);
    } else if (input.state === 'attack' && input.attackDef) {
      this.buildAttack(input, this.attackStartPose);
    } else if (input.state === 'block') {
      this.buildBlock(input);
    } else if (input.state === 'dodge') {
      this.buildDodge(input);
    } else if (input.state === 'hurt' || input.state === 'guardBreak') {
      this.buildHurt(input);
    } else if (input.preview) {
      this.buildPreviewIdle(input);
    } else if (input.state === 'move' || this.smoothedSpeed > 0.15) {
      this.buildLocomotion(input, this.basePose);
    } else {
      this.buildCombatIdle(input);
    }

    if (input.rage) this.applyRagePose(input);

    const attacking = input.state === 'attack';
    const lambda = attacking ? (input.rage ? 38 : 30) : input.state === 'block' ? 17 : 12;
    this.applyPose(lambda, dt);

    // Plant the feet for locomotion and guard. Attacks keep their authored
    // footwork, while the sword/hands are solved after the torso is stable.
    if (
      input.onGround &&
      (input.state === 'idle' || input.state === 'move' || input.state === 'block' || input.preview)
    ) {
      this.solveFootIK(input);
    } else {
      this.clearFootPlants();
    }
    this.rig.root.updateMatrixWorld(true);

    // The target wrist positions depend on the actual sword transform; apply
    // the socket first, then solve both arm chains after world matrices update.
    this.applyWeaponTarget(dt, attacking, input);
    this.rig.root.updateMatrixWorld(true);
    this.solveHands(dt, input);
    this.rig.root.updateMatrixWorld(true);
  }

  private makeCombatBase(p: Pose): void {
    p.hipX = 0;
    p.hipY = -0.045;
    p.hipZ = 0;
    p.hips[0] = 0.025;
    p.hips[1] = 0.05;
    p.hips[2] = 0;
    p.spine[0] = 0.02;
    p.spine[1] = 0.05;
    p.spine[2] = 0.01;
    p.chest[0] = 0.035;
    p.chest[1] = 0.02;
    p.chest[2] = -0.01;
    p.neck[0] = -0.01;
    p.neck[1] = -0.025;
    p.head[0] = 0.02;
    p.head[1] = -0.02;
    p.thighL[0] = -0.12;
    p.thighL[1] = 0;
    p.thighL[2] = 0.035;
    p.thighR[0] = 0.14;
    p.thighR[1] = 0;
    p.thighR[2] = -0.035;
    p.kneeL[0] = 0.24;
    p.kneeR[0] = 0.28;
    p.ankleL[0] = -0.1;
    p.ankleR[0] = -0.13;
    p.freeShoulderL[0] = -0.05;
    p.freeShoulderL[1] = 0;
    p.freeShoulderL[2] = 0.16;
    p.freeElbowL[0] = -0.24;
    p.freeElbowL[1] = 0;
    p.freeElbowL[2] = 0;
    p.freeWristL[0] = 0.05;
    p.pauldronL[0] = -0.05;
    p.pauldronL[2] = 0.02;
    p.pauldronR[0] = -0.05;
    p.pauldronR[2] = -0.02;
    p.cape[0] = 0.09;
    p.cape[1] = 0;
    p.cape[2] = 0;
    p.weaponPos[0] = 0.28;
    p.weaponPos[1] = -0.04;
    p.weaponPos[2] = 0.26;
    p.weaponDir[0] = 0.76;
    p.weaponDir[1] = 0.62;
    p.weaponDir[2] = 0.18;
    p.weaponRoll = 0.16;
    p.gripTarget = 1;
  }

  private applyRagePose(input: GutsAnimationInput): void {
    const p = this.pose;
    const pulse = Math.sin((input.ragePulse ?? 0) * Math.PI);
    p.cape[0] += pulse * 0.22;
    if (input.state === 'attack') {
      // The torso drives the socket and the solved hands through the same arc
      // measured by collision, including this extra forward weight transfer.
      p.hipZ += 0.035;
      p.chest[0] += 0.06;
      return;
    }
    if (input.state === 'idle' || input.state === 'move') {
      p.hipY -= 0.05 + pulse * 0.06;
      p.hips[0] += 0.08;
      p.chest[0] += 0.12 - pulse * 0.36;
      p.head[0] -= 0.12 + pulse * 0.24;
      p.weaponPos[2] += 0.045 - pulse * 0.08;
      p.weaponDir[1] += pulse * 0.46;
      p.weaponDir[0] += pulse * 0.16;
      p.pauldronL[0] -= pulse * 0.15;
      p.pauldronR[0] -= pulse * 0.15;
    }
  }

  private buildCombatIdle(input: GutsAnimationInput): void {
    const p = this.pose;
    this.makeCombatBase(p);
    const breath = Math.sin(this.time * 1.55);
    p.hipY += breath * 0.004;
    p.chest[0] += breath * 0.012;
    p.spine[0] += breath * 0.006;
    p.head[0] += -breath * 0.006;
    p.weaponPos[1] += breath * 0.008;
    p.weaponDir[0] += breath * 0.01;
    p.cape[0] += breath * 0.012;
    p.gripTarget = 1;
    void input;
  }

  private buildPreviewIdle(input: GutsAnimationInput): void {
    const p = this.pose;
    this.makeCombatBase(p);
    const breath = Math.sin(this.time * 1.4);
    p.hipY = 0.0 + breath * 0.003;
    p.hips[1] = -0.06;
    p.spine[1] = -0.03;
    p.chest[0] = 0.015;
    p.chest[1] = -0.04;
    p.head[1] = 0.035;
    p.thighL[0] = -0.06;
    p.thighR[0] = 0.08;
    p.kneeL[0] = 0.12;
    p.kneeR[0] = 0.14;
    p.ankleL[0] = -0.05;
    p.ankleR[0] = -0.07;
    p.freeShoulderL[0] = 0.15 + breath * 0.012;
    p.freeElbowL[0] = -0.34;
    p.freeShoulderL[2] = 0.22;
    p.weaponPos[0] = 0.25;
    p.weaponPos[1] = 0.02;
    p.weaponPos[2] = 0.08;
    p.weaponDir[0] = 0.35;
    p.weaponDir[1] = 0.68;
    p.weaponDir[2] = -0.55;
    p.weaponRoll = 0.1;
    p.gripTarget = 0;
    p.cape[0] += breath * 0.015;
    void input;
  }

  private buildLocomotion(input: GutsAnimationInput, base: Pose): void {
    const p = this.pose;
    const speed = this.smoothedSpeed;
    const moving = speed > 0.2;
    const runFactor = clamp((speed - 3.8) / 4.4, 0, 1);
    const sprintFactor = clamp((speed - 7.0) / 2.5, 0, 1);
    const backward = input.localMoveZ < -0.25;
    const strafe = Math.abs(input.localMoveX) > Math.abs(input.localMoveZ) * 0.9;
    const direction = backward ? -1 : 1;
    const phase = this.phase;
    const swing = Math.sin(phase) * direction;
    const swing2 = Math.sin(phase * 2);
    const amplitude = (0.32 + runFactor * 0.26 + sprintFactor * 0.1) * (moving ? 1 : 0);
    const gait = moving ? clamp(speed / 4.5, 0, 1.5) : 0;

    this.makeCombatBase(p);
    p.hipY = -0.11 - sprintFactor * 0.025 + Math.abs(swing2) * 0.015 * gait;
    p.hips[1] = swing * 0.09 * gait + input.turnRate * 0.02;
    p.hips[2] = Math.cos(phase) * 0.045 * gait;
    p.hips[0] = (backward ? -0.02 : 0.045 + sprintFactor * 0.11) + (runFactor * 0.07);
    p.spine[0] = p.hips[0] * 0.55;
    p.spine[1] = p.hips[1] * -0.6;
    p.chest[0] = (backward ? -0.01 : 0.1 + sprintFactor * 0.12) + (runFactor * 0.07);
    p.chest[1] = p.hips[1] * -0.45;
    p.chest[2] = -input.turnRate * 0.06 + swing * 0.025;
    p.head[0] = -p.chest[0] * 0.7;
    p.head[1] = -p.chest[1] * 0.45 + input.turnRate * 0.03;
    p.head[2] = input.turnRate * 0.02;

    p.thighL[0] = swing * amplitude;
    p.thighR[0] = -swing * amplitude;
    p.kneeL[0] = 0.12 + Math.max(0, -swing) * amplitude * 1.65 + (runFactor * 0.08);
    p.kneeR[0] = 0.12 + Math.max(0, swing) * amplitude * 1.65 + (runFactor * 0.08);
    p.ankleL[0] = -p.thighL[0] * 0.4 - p.kneeL[0] * 0.2;
    p.ankleR[0] = -p.thighR[0] * 0.4 - p.kneeR[0] * 0.2;
    p.thighL[2] = 0.035 + (strafe ? input.localMoveX * 0.08 : 0);
    p.thighR[2] = -0.035 + (strafe ? input.localMoveX * 0.08 : 0);
    if (strafe) {
      p.thighL[0] *= 0.55;
      p.thighR[0] *= 0.55;
      p.kneeL[0] += 0.1;
      p.kneeR[0] += 0.1;
      p.hips[2] += input.localMoveX * 0.06;
      p.chest[2] += input.localMoveX * 0.045;
    }

    // Free left arm swings opposite the left leg when the weapon is carried in
    // one hand. Two-handed retreats keep the guard up.
    const twoHanded = backward || (strafe && input.blocking);
    p.freeShoulderL[0] = 0.08 - swing * amplitude * 1.1;
    p.freeShoulderL[2] = 0.18;
    p.freeElbowL[0] = -0.25 - Math.max(0, swing) * 0.3;
    p.freeWristL[0] = 0.05;
    p.pauldronL[0] = -0.05 + swing * amplitude * 0.16;
    p.pauldronR[0] = -0.05 - swing * amplitude * 0.08;

    p.cape[0] = 0.12 + runFactor * 0.32 + sprintFactor * 0.15 + Math.abs(swing) * 0.04;
    p.cape[1] = swing * 0.035;
    p.cape[2] = -input.turnRate * 0.08;

    if (twoHanded) {
      p.weaponPos[0] = 0.02;
      p.weaponPos[1] = -0.06 + Math.abs(swing2) * 0.012;
      p.weaponPos[2] = 0.33;
      p.weaponDir[0] = -0.35;
      p.weaponDir[1] = 0.7;
      p.weaponDir[2] = 0.45;
      p.weaponRoll = 0.2;
      p.gripTarget = 1;
    } else {
      // One-handed shoulder carry. Keeping the blade high and to the right
      // stops the enormous sword from filling the third-person camera view.
      p.weaponPos[0] = 0.27;
      p.weaponPos[1] = 0.0 + swing * 0.012;
      p.weaponPos[2] = 0.04;
      p.weaponDir[0] = 0.55 + runFactor * 0.08;
      p.weaponDir[1] = 0.7 + runFactor * 0.05;
      p.weaponDir[2] = -0.2;
      p.weaponRoll = 0.1;
      p.gripTarget = 0;
    }
    void base;
  }

  private buildBlock(input: GutsAnimationInput): void {
    const p = this.pose;
    this.makeCombatBase(p);
    const recoil = clamp(input.blockRecoil, 0, 1);
    const shift = Math.sin(this.time * 3.1) * 0.012;
    p.hipY = -0.07;
    p.hips[0] = 0.05;
    p.hips[1] = -0.12;
    p.spine[0] = 0.03;
    p.spine[1] = -0.05;
    p.chest[0] = 0.06 - recoil * 0.14;
    p.chest[1] = -0.18 + recoil * 0.08;
    p.chest[2] = 0.02;
    p.head[0] = -0.02 + recoil * 0.08;
    p.head[1] = 0.1;
    p.thighL[0] = -0.18;
    p.thighR[0] = 0.2;
    p.kneeL[0] = 0.34 + recoil * 0.12;
    p.kneeR[0] = 0.3 + recoil * 0.08;
    p.ankleL[0] = -0.12;
    p.ankleR[0] = -0.16;
    p.weaponPos[0] = 0.02 + shift;
    p.weaponPos[1] = -0.02 - recoil * 0.06;
    p.weaponPos[2] = 0.34 - recoil * 0.02;
    p.weaponDir[0] = -0.62;
    p.weaponDir[1] = 0.5;
    p.weaponDir[2] = 0.5;
    p.weaponRoll = 0.2;
    p.gripTarget = 1;
    p.freeShoulderL[0] = -1.0;
    p.freeShoulderL[2] = -0.35;
    p.freeElbowL[0] = -1.1;
    p.cape[0] = 0.14;
    p.pauldronL[0] = -0.1;
    p.pauldronR[0] = -0.1;
    if (recoil > 0.01) {
      p.weaponDir[1] += recoil * 0.1;
      p.chest[2] += recoil * 0.04;
    }

    // Block-strafe footwork: guard remains up, but the legs still move.
    if (this.smoothedSpeed > 0.15) {
      const phase = this.phase;
      const swing = Math.sin(phase);
      const amplitude = 0.24 * clamp(this.smoothedSpeed / 3, 0, 1);
      p.thighL[0] = -0.18 + swing * amplitude;
      p.thighR[0] = 0.2 - swing * amplitude;
      p.kneeL[0] = 0.34 + Math.max(0, -swing) * 0.25;
      p.kneeR[0] = 0.3 + Math.max(0, swing) * 0.25;
      p.hips[1] += swing * 0.05;
      p.chest[1] += swing * 0.035;
      p.hipY += Math.abs(swing) * 0.012;
    }
  }

  private buildDodge(input: GutsAnimationInput): void {
    const p = this.pose;
    this.makeCombatBase(p);
    const t = clamp(input.dodgeTime / 0.4, 0, 1);
    const crouch = Math.sin(Math.min(1, t) * Math.PI);
    const sideLean = clamp(input.localMoveX, -1, 1);
    p.hipY = -0.03 - crouch * 0.22;
    p.hipX = -sideLean * crouch * 0.09;
    p.hips[0] = 0.16 + crouch * 0.22;
    p.hips[2] = -sideLean * 0.12;
    p.spine[0] = 0.12;
    p.chest[0] = 0.16 + crouch * 0.28;
    p.chest[2] = -sideLean * 0.12;
    p.head[0] = -0.12;
    p.thighL[0] = 0.5 * crouch;
    p.thighR[0] = -0.38 * crouch;
    p.kneeL[0] = 0.24 + crouch * 0.6;
    p.kneeR[0] = 0.22 + crouch * 0.5;
    p.ankleL[0] = -0.2;
    p.ankleR[0] = -0.16;
    p.freeShoulderL[0] = -0.4 - crouch * 0.35;
    p.freeShoulderL[2] = 0.35;
    p.freeElbowL[0] = -0.45 - crouch * 0.3;
    p.weaponPos[0] = 0.22;
    p.weaponPos[1] = -0.22;
    p.weaponPos[2] = 0.1;
    p.weaponDir[0] = 0.25;
    p.weaponDir[1] = 0.2;
    p.weaponDir[2] = -0.94;
    p.weaponRoll = -0.3;
    p.gripTarget = 0;
    p.cape[0] = 0.25 + crouch * 0.5;
    p.pauldronL[0] = 0.12;
    p.pauldronR[0] = 0.12;
  }

  private buildHurt(input: GutsAnimationInput): void {
    const p = this.pose;
    this.makeCombatBase(p);
    const heavy = input.hurtKind === 'heavy';
    const broken = input.state === 'guardBreak' || input.hurtKind === 'guardBreak';
    const t = clamp(this.stateTime / (broken ? 1.3 : 0.55), 0, 1);
    const hit = Math.sin(Math.min(1, t) * Math.PI);
    const strength = broken ? 1.2 : heavy ? 1 : 0.6;
    p.hipY = -0.03 - hit * 0.06 * strength;
    p.hips[0] = -0.12 * strength - hit * 0.15;
    p.hips[1] = (broken ? 0.2 : -0.08) * hit;
    p.spine[0] = -0.18 * hit * strength;
    p.spine[1] = (broken ? 0.15 : -0.1) * hit;
    p.chest[0] = -0.2 * hit * strength;
    p.chest[1] = (broken ? 0.18 : -0.14) * hit;
    p.head[0] = 0.18 * hit;
    p.head[1] = -0.1 * hit;
    p.thighL[0] = -0.15 - hit * 0.15;
    p.thighR[0] = 0.16 + hit * 0.15;
    p.kneeL[0] = 0.3 + hit * 0.22;
    p.kneeR[0] = 0.25 + hit * 0.18;
    p.freeShoulderL[0] = 0.08 + hit * 0.4;
    p.freeShoulderL[2] = 0.3 + hit * 0.4;
    p.freeElbowL[0] = -0.3 - hit * 0.15;
    p.weaponPos[0] = 0.2;
    p.weaponPos[1] = -0.24;
    p.weaponPos[2] = 0.13;
    p.weaponDir[0] = 0.25;
    p.weaponDir[1] = -0.3;
    p.weaponDir[2] = -0.9;
    p.weaponRoll = -0.2;
    p.gripTarget = 0.15;
    p.cape[0] = 0.1 + hit * 0.2;
    p.pauldronL[0] = 0.05;
    p.pauldronR[0] = 0.05;
  }

  private buildCelebration(input: GutsAnimationInput): void {
    const p = this.pose;
    this.makeCombatBase(p);
    const breathe = Math.sin(this.time * 1.3);
    p.hipY = 0.01 + breathe * 0.006;
    p.hips[1] = 0.06;
    p.spine[0] = -0.02;
    p.chest[0] = -0.08;
    p.head[0] = -0.12;
    p.freeShoulderL[0] = -0.35;
    p.freeShoulderL[2] = 0.45;
    p.freeElbowL[0] = -0.8;
    p.weaponPos[0] = 0.01;
    p.weaponPos[1] = 0.03;
    p.weaponPos[2] = 0.3;
    p.weaponDir[0] = 0.02;
    p.weaponDir[1] = 0.95;
    p.weaponDir[2] = 0.2;
    p.weaponRoll = 0.1;
    p.gripTarget = 0;
    p.cape[0] = 0.18;
    void input;
  }

  private buildDeath(input: GutsAnimationInput): void {
    const p = this.pose;
    this.makeCombatBase(p);
    const t = clamp(input.deathTime / 1.1, 0, 1);
    const eased = easeOutCubic(t);
    p.hipY = -0.03 - eased * 0.35;
    p.hips[0] = 0.04 + eased * 0.55;
    p.hips[1] = 0.15 * eased;
    p.spine[0] = 0.1 + eased * 0.2;
    p.chest[0] = 0.08 + eased * 0.3;
    p.head[0] = -0.1 + eased * 0.55;
    p.thighL[0] = -0.2 - eased * 0.4;
    p.thighR[0] = 0.2 + eased * 0.3;
    p.kneeL[0] = 0.3 + eased * 0.65;
    p.kneeR[0] = 0.3 + eased * 0.5;
    p.ankleL[0] = -0.1;
    p.ankleR[0] = -0.1;
    p.freeShoulderL[0] = 0.2 + eased * 0.6;
    p.freeShoulderL[2] = 0.25;
    p.freeElbowL[0] = -0.2;
    p.weaponPos[0] = 0.24;
    p.weaponPos[1] = -0.3 - eased * 0.15;
    p.weaponPos[2] = 0.15;
    p.weaponDir[0] = 0.4;
    p.weaponDir[1] = -0.5;
    p.weaponDir[2] = -0.75;
    p.weaponRoll = -0.2;
    p.gripTarget = clamp(1 - eased * 1.5, 0, 1);
    p.cape[0] = 0.25 + eased * 0.4;
    p.pauldronL[0] = 0.12;
    p.pauldronR[0] = 0.12;
  }

  private buildAttack(input: GutsAnimationInput, start: Pose): void {
    const def = input.attackDef!;
    const elapsed = input.attackElapsed;
    const windup = Math.max(0.01, def.windup);
    const active = Math.max(0.01, def.active);
    const recover = Math.max(0.01, def.recover);
    const activeEnd = windup + active;
    const strikeEnd = windup + active * (input.attackKind === 'spin' ? 0.52 : 0.64);

    copyPose(this.windupPose, this.basePose);
    copyPose(this.strikePose, this.basePose);
    copyPose(this.followPose, this.basePose);
    this.makeAttackKeys(input.attackKind ?? 'normal', input.comboIndex, this.windupPose, this.strikePose, this.followPose);

    let t = 0;
    let phase: 'windup' | 'strike' | 'follow' | 'recover' = 'windup';
    if (elapsed < windup) {
      t = easeInOutCubic(clamp(elapsed / windup, 0, 1));
      phase = 'windup';
    } else if (elapsed < strikeEnd) {
      const progress = clamp((elapsed - windup) / Math.max(0.01, strikeEnd - windup), 0, 1);
      t = input.attackKind === 'spin' ? progress * progress : easeInOutCubic(progress);
      phase = 'strike';
    } else if (elapsed < activeEnd) {
      const progress = clamp((elapsed - strikeEnd) / Math.max(0.01, activeEnd - strikeEnd), 0, 1);
      t = input.attackKind === 'spin' ? 1 - (1 - progress) ** 2 : easeOutCubic(progress);
      phase = 'follow';
    } else {
      t = easeInOutCubic(clamp((elapsed - activeEnd) / recover, 0, 1));
      phase = 'recover';
    }

    if (phase === 'windup') this.blendFromTo(this.pose, start, this.windupPose, t);
    else if (phase === 'strike') this.blendFromTo(this.pose, this.windupPose, this.strikePose, t);
    else if (phase === 'follow') this.blendFromTo(this.pose, this.strikePose, this.followPose, t);
    else this.blendFromTo(this.pose, this.followPose, this.basePose, t);

    // Keep the blade path from cutting through the body during the fast part
    // of a horizontal cut. A small outward bulge turns a straight interpolation
    // into a readable arc while both hands stay on the handle.
    if (phase === 'strike' && input.attackKind !== 'spin') {
      const bulge = Math.sin(t * Math.PI) * 0.045;
      this.pose.weaponPos[2] += bulge;
      this.pose.weaponPos[0] += Math.sin(t * Math.PI) * 0.015;
    }
    // Stabilize the head against the torso whip.
    this.pose.head[1] -= this.pose.chest[1] * 0.35;
    this.pose.head[2] -= this.pose.hips[2] * 0.25;
  }

  private blendFromTo(out: Pose, a: Pose, b: Pose, t: number): void {
    blendPose(out, a, b, t);
  }

  private makeAttackKeys(
    kind: AttackKind,
    comboIndex: number,
    windup: Pose,
    strike: Pose,
    follow: Pose,
  ): void {
    if (kind === 'normal') {
      if (comboIndex === 0) this.normalOneKeys(windup, strike, follow);
      else if (comboIndex === 1) this.normalTwoKeys(windup, strike, follow);
      else this.normalThreeKeys(windup, strike, follow);
    } else if (kind === 'heavy') {
      this.heavyKeys(windup, strike, follow);
    } else {
      this.spinKeys(windup, strike, follow);
    }
  }

  private normalOneKeys(windup: Pose, strike: Pose, follow: Pose): void {
    // Coil to the right, weight on the back foot, sword high and behind.
    windup.hips[1] = 0.4;
    windup.hips[2] = 0.14;
    windup.spine[1] = 0.24;
    windup.chest[1] = 0.6;
    windup.chest[0] = 0.0;
    windup.head[1] = -0.2;
    windup.hipX = 0.045;
    windup.hipZ = -0.035;
    windup.hipY = -0.04;
    windup.thighL[0] = -0.26;
    windup.thighR[0] = 0.3;
    windup.kneeL[0] = 0.36;
    windup.kneeR[0] = 0.4;
    windup.weaponPos[0] = 0.18;
    windup.weaponPos[1] = 0.02;
    windup.weaponPos[2] = 0.23;
    windup.weaponDir[0] = 0.78;
    windup.weaponDir[1] = 0.42;
    windup.weaponDir[2] = -0.36;
    windup.weaponRoll = 0.28;
    windup.pauldronL[0] = -0.14;
    windup.cape[0] = 0.15;
    windup.gripTarget = 1;

    // The blade accelerates through the centre of mass; hips lead the chest.
    strike.hips[1] = -0.12;
    strike.hips[2] = 0.02;
    strike.spine[1] = -0.12;
    strike.chest[1] = -0.22;
    strike.chest[0] = 0.14;
    strike.head[1] = 0.12;
    strike.hipX = 0.09;
    strike.hipZ = 0.06;
    strike.hipY = -0.08;
    strike.thighL[0] = -0.34;
    strike.thighR[0] = 0.26;
    strike.kneeL[0] = 0.46;
    strike.kneeR[0] = 0.34;
    strike.weaponPos[0] = 0.02;
    strike.weaponPos[1] = -0.015;
    strike.weaponPos[2] = 0.34;
    strike.weaponDir[0] = -0.35;
    strike.weaponDir[1] = 0.06;
    strike.weaponDir[2] = 0.94;
    strike.weaponRoll = -0.08;
    strike.pauldronL[0] = 0.02;
    strike.cape[0] = 0.22;
    strike.gripTarget = 1;

    // Follow through low across the left, hips still turning.
    follow.hips[1] = -0.36;
    follow.hips[2] = -0.1;
    follow.spine[1] = -0.22;
    follow.chest[1] = -0.58;
    follow.chest[0] = 0.2;
    follow.head[1] = 0.24;
    follow.hipX = 0.04;
    follow.hipZ = 0.07;
    follow.hipY = -0.11;
    follow.thighL[0] = -0.38;
    follow.thighR[0] = 0.24;
    follow.kneeL[0] = 0.52;
    follow.kneeR[0] = 0.36;
    follow.weaponPos[0] = -0.16;
    follow.weaponPos[1] = -0.16;
    follow.weaponPos[2] = 0.29;
    follow.weaponDir[0] = -0.72;
    follow.weaponDir[1] = -0.48;
    follow.weaponDir[2] = 0.3;
    follow.weaponRoll = -0.24;
    follow.cape[0] = 0.3;
    follow.gripTarget = 1;
  }

  private normalTwoKeys(windup: Pose, strike: Pose, follow: Pose): void {
    // Continue from the low-left end of the first cut.
    windup.hips[1] = -0.3;
    windup.hips[2] = -0.13;
    windup.spine[1] = -0.18;
    windup.chest[1] = -0.38;
    windup.chest[0] = -0.08;
    windup.head[1] = 0.16;
    windup.hipX = -0.02;
    windup.hipY = -0.05;
    windup.thighL[0] = -0.3;
    windup.thighR[0] = 0.24;
    windup.kneeL[0] = 0.4;
    windup.kneeR[0] = 0.34;
    windup.weaponPos[0] = -0.14;
    windup.weaponPos[1] = 0.05;
    windup.weaponPos[2] = 0.25;
    windup.weaponDir[0] = -0.64;
    windup.weaponDir[1] = 0.72;
    windup.weaponDir[2] = 0.15;
    windup.weaponRoll = -0.22;
    windup.pauldronL[0] = -0.18;
    windup.cape[0] = 0.12;
    windup.gripTarget = 1;

    strike.hips[1] = 0.1;
    strike.hips[2] = 0.04;
    strike.spine[1] = 0.18;
    strike.chest[1] = 0.35;
    strike.chest[0] = 0.12;
    strike.head[1] = -0.14;
    strike.hipX = 0.075;
    strike.hipZ = 0.055;
    strike.hipY = -0.09;
    strike.thighL[0] = -0.32;
    strike.thighR[0] = 0.22;
    strike.kneeL[0] = 0.46;
    strike.kneeR[0] = 0.32;
    strike.weaponPos[0] = 0.1;
    strike.weaponPos[1] = 0.01;
    strike.weaponPos[2] = 0.33;
    strike.weaponDir[0] = 0.36;
    strike.weaponDir[1] = 0.25;
    strike.weaponDir[2] = 0.9;
    strike.weaponRoll = 0.18;
    strike.cape[0] = 0.24;
    strike.gripTarget = 1;

    follow.hips[1] = 0.38;
    follow.hips[2] = 0.12;
    follow.spine[1] = 0.24;
    follow.chest[1] = 0.56;
    follow.chest[0] = 0.2;
    follow.head[1] = -0.22;
    follow.hipX = 0.03;
    follow.hipZ = 0.05;
    follow.hipY = -0.1;
    follow.thighL[0] = -0.36;
    follow.thighR[0] = 0.28;
    follow.kneeL[0] = 0.5;
    follow.kneeR[0] = 0.36;
    follow.weaponPos[0] = 0.2;
    follow.weaponPos[1] = -0.18;
    follow.weaponPos[2] = 0.23;
    follow.weaponDir[0] = 0.66;
    follow.weaponDir[1] = -0.7;
    follow.weaponDir[2] = 0.25;
    follow.weaponRoll = 0.26;
    follow.cape[0] = 0.32;
    follow.gripTarget = 1;
  }

  private normalThreeKeys(windup: Pose, strike: Pose, follow: Pose): void {
    // The finisher lifts the whole blade above the head before dropping it.
    windup.hips[0] = -0.08;
    windup.hips[1] = 0.08;
    windup.spine[0] = -0.12;
    windup.chest[0] = -0.24;
    windup.chest[1] = 0.12;
    windup.head[0] = 0.14;
    windup.hipY = -0.04;
    windup.hipZ = -0.05;
    windup.thighL[0] = -0.34;
    windup.thighR[0] = 0.28;
    windup.kneeL[0] = 0.46;
    windup.kneeR[0] = 0.38;
    windup.weaponPos[0] = 0.02;
    windup.weaponPos[1] = 0.17;
    windup.weaponPos[2] = 0.24;
    windup.weaponDir[0] = 0.04;
    windup.weaponDir[1] = 0.93;
    windup.weaponDir[2] = -0.3;
    windup.weaponRoll = 0.1;
    windup.pauldronL[0] = -0.22;
    windup.cape[0] = 0.18;
    windup.gripTarget = 1;

    strike.hips[0] = 0.16;
    strike.hips[1] = 0.0;
    strike.spine[0] = 0.2;
    strike.chest[0] = 0.34;
    strike.head[0] = -0.24;
    strike.hipX = 0.04;
    strike.hipZ = 0.08;
    strike.hipY = -0.16;
    strike.thighL[0] = -0.44;
    strike.thighR[0] = 0.32;
    strike.kneeL[0] = 0.58;
    strike.kneeR[0] = 0.4;
    strike.weaponPos[0] = 0.0;
    strike.weaponPos[1] = -0.03;
    strike.weaponPos[2] = 0.35;
    strike.weaponDir[0] = 0.02;
    strike.weaponDir[1] = -0.34;
    strike.weaponDir[2] = 0.94;
    strike.weaponRoll = 0.02;
    strike.cape[0] = 0.34;
    strike.gripTarget = 1;

    follow.hips[0] = 0.28;
    follow.hips[1] = -0.03;
    follow.spine[0] = 0.24;
    follow.chest[0] = 0.42;
    follow.head[0] = -0.3;
    follow.hipY = -0.19;
    follow.hipZ = 0.1;
    follow.thighL[0] = -0.48;
    follow.thighR[0] = 0.36;
    follow.kneeL[0] = 0.64;
    follow.kneeR[0] = 0.44;
    follow.weaponPos[0] = 0.0;
    follow.weaponPos[1] = -0.22;
    follow.weaponPos[2] = 0.32;
    follow.weaponDir[0] = 0.0;
    follow.weaponDir[1] = -0.94;
    follow.weaponDir[2] = 0.34;
    follow.weaponRoll = 0.06;
    follow.cape[0] = 0.4;
    follow.gripTarget = 1;
  }

  private heavyKeys(windup: Pose, strike: Pose, follow: Pose): void {
    // A committed step and a huge diagonal cleave.
    windup.hips[0] = -0.1;
    windup.hips[1] = 0.22;
    windup.hips[2] = 0.16;
    windup.spine[0] = -0.1;
    windup.spine[1] = 0.18;
    windup.chest[0] = -0.3;
    windup.chest[1] = 0.42;
    windup.head[0] = 0.16;
    windup.head[1] = -0.12;
    windup.hipY = -0.06;
    windup.hipX = 0.05;
    windup.hipZ = -0.08;
    windup.thighL[0] = -0.38;
    windup.thighR[0] = 0.34;
    windup.kneeL[0] = 0.52;
    windup.kneeR[0] = 0.44;
    windup.weaponPos[0] = 0.26;
    windup.weaponPos[1] = 0.18;
    windup.weaponPos[2] = 0.14;
    windup.weaponDir[0] = -0.24;
    windup.weaponDir[1] = 0.9;
    windup.weaponDir[2] = -0.36;
    windup.weaponRoll = -0.18;
    windup.pauldronL[0] = -0.26;
    windup.cape[0] = 0.2;
    windup.gripTarget = 1;

    strike.hips[0] = 0.2;
    strike.hips[1] = -0.08;
    strike.hips[2] = -0.02;
    strike.spine[0] = 0.24;
    strike.chest[0] = 0.46;
    strike.chest[1] = -0.24;
    strike.head[0] = -0.3;
    strike.hipX = 0.12;
    strike.hipZ = 0.12;
    strike.hipY = -0.19;
    strike.thighL[0] = -0.52;
    strike.thighR[0] = 0.38;
    strike.kneeL[0] = 0.68;
    strike.kneeR[0] = 0.46;
    strike.weaponPos[0] = 0.0;
    strike.weaponPos[1] = -0.04;
    strike.weaponPos[2] = 0.36;
    strike.weaponDir[0] = -0.12;
    strike.weaponDir[1] = -0.62;
    strike.weaponDir[2] = 0.78;
    strike.weaponRoll = 0.04;
    strike.cape[0] = 0.42;
    strike.gripTarget = 1;

    follow.hips[0] = 0.42;
    follow.hips[1] = -0.14;
    follow.spine[0] = 0.26;
    follow.chest[0] = 0.5;
    follow.head[0] = -0.36;
    follow.hipX = 0.08;
    follow.hipZ = 0.14;
    follow.hipY = -0.24;
    follow.thighL[0] = -0.55;
    follow.thighR[0] = 0.42;
    follow.kneeL[0] = 0.74;
    follow.kneeR[0] = 0.5;
    follow.weaponPos[0] = -0.05;
    follow.weaponPos[1] = -0.23;
    follow.weaponPos[2] = 0.3;
    follow.weaponDir[0] = -0.08;
    follow.weaponDir[1] = -0.94;
    follow.weaponDir[2] = 0.3;
    follow.weaponRoll = 0.12;
    follow.cape[0] = 0.5;
    follow.gripTarget = 1;
  }

  private spinKeys(windup: Pose, strike: Pose, follow: Pose): void {
    // The actor keeps its aim yaw. Hips lead the turn and the blade passes
    // through the front before the shoulders carry it to the opposite side.
    windup.hips[1] = 0.36;
    windup.hips[2] = 0.1;
    windup.spine[1] = 0.21;
    windup.chest[1] = 0.48;
    windup.hipY = -0.15;
    windup.hipX = 0.08;
    windup.thighL[0] = -0.28;
    windup.thighR[0] = 0.30;
    windup.kneeL[0] = 0.43;
    windup.kneeR[0] = 0.38;
    windup.weaponPos = [0.24, -0.30, 0.28];
    windup.weaponDir = [0.67, 0.02, 0.74];
    windup.weaponRoll = 0.25;
    windup.cape = [0.13, 0.28, 0.07];

    strike.hips[1] = -0.12;
    strike.spine[1] = 0.06;
    strike.chest[1] = 0.12;
    strike.chest[0] = 0.22;
    strike.hipY = -0.23;
    strike.hipZ = 0.12;
    strike.thighL[0] = -0.42;
    strike.thighR[0] = 0.27;
    strike.kneeL[0] = 0.54;
    strike.kneeR[0] = 0.38;
    strike.weaponPos = [0.04, -0.33, 0.51];
    strike.weaponDir = [-0.06, 0.035, 1];
    strike.weaponRoll = 0.02;
    strike.cape = [0.24, 0.16, -0.11];

    follow.hips[1] = -0.38;
    follow.hips[2] = -0.12;
    follow.spine[1] = -0.22;
    follow.chest[1] = -0.45;
    follow.chest[0] = 0.10;
    follow.hipX = -0.1;
    follow.hipY = -0.19;
    follow.hipZ = 0.10;
    follow.thighL[0] = -0.38;
    follow.thighR[0] = 0.34;
    follow.kneeL[0] = 0.51;
    follow.kneeR[0] = 0.45;
    follow.weaponPos = [-0.20, -0.28, 0.37];
    follow.weaponDir = [-0.69, 0.015, 0.72];
    follow.weaponRoll = -0.22;
    follow.cape = [0.30, -0.27, -0.13];
  }

  private applyPose(lambda: number, dt: number): void {
    const p = this.pose;
    const rig = this.rig;
    rig.hips.position.x = damp(rig.hips.position.x, this.baseHipsX + p.hipX, lambda * 0.7, dt);
    rig.hips.position.y = damp(rig.hips.position.y, this.baseHipsY + p.hipY, lambda * 0.8, dt);
    rig.hips.position.z = damp(rig.hips.position.z, this.baseHipsZ + p.hipZ, lambda * 0.7, dt);
    this.setRotation(rig.hips, p.hips, lambda, dt);
    this.setRotation(rig.spine, p.spine, lambda, dt);
    this.setRotation(rig.chest, p.chest, lambda, dt);
    this.setRotation(rig.neck, p.neck, lambda, dt);
    this.setRotation(rig.head, p.head, lambda, dt);
    this.setRotation(rig.legL, p.thighL, lambda, dt);
    this.setRotation(rig.legR, p.thighR, lambda, dt);
    this.setRotation(rig.kneeL, p.kneeL, lambda, dt);
    this.setRotation(rig.kneeR, p.kneeR, lambda, dt);
    this.setRotation(rig.ankleL, p.ankleL, lambda, dt);
    this.setRotation(rig.ankleR, p.ankleR, lambda, dt);
    this.setRotation(rig.shoulderL, p.freeShoulderL, lambda, dt);
    this.setRotation(rig.elbowL, p.freeElbowL, lambda, dt);
    this.setRotation(rig.wristL, p.freeWristL, lambda * 0.7, dt);
    this.setRotation(rig.pauldronL, p.pauldronL, lambda, dt);
    this.setRotation(rig.pauldronR, p.pauldronR, lambda, dt);
    this.setRotation(rig.cape, p.cape, lambda * 0.4, dt);
    this.gripWeight = damp(this.gripWeight, p.gripTarget, lambda * 0.7, dt);
  }

  private setRotation(object: THREE.Object3D, target: Vec3, lambda: number, dt: number): void {
    object.rotation.x = damp(object.rotation.x, target[0], lambda, dt);
    object.rotation.y = damp(object.rotation.y, target[1], lambda, dt);
    object.rotation.z = damp(object.rotation.z, target[2], lambda, dt);
  }

  private clearFootPlants(): void {
    for (const foot of this.feet) {
      foot.planted = false;
      foot.hasAnchor = false;
    }
  }

  private solveFootIK(input: GutsAnimationInput): void {
    const rig = this.rig;
    rig.root.getWorldPosition(this.rootPos);
    rig.root.getWorldQuaternion(this.rootQuat);
    this.rig.root.updateMatrixWorld(true);
    const speed = this.smoothedSpeed;
    const moving = speed > 0.2;
    const stance = this.stanceFraction;
    const amplitude = this.stepAmplitude;
    const dirLen = Math.hypot(input.localMoveX, input.localMoveZ) || 1;
    const nx = input.localMoveX / dirLen;
    const nz = input.localMoveZ / dirLen;
    const block = input.state === 'block';
    const stanceWidth = block ? 0.16 : 0.13;

    for (const side of [-1, 1] as const) {
      const thigh = side < 0 ? rig.legL : rig.legR;
      const knee = side < 0 ? rig.kneeL : rig.kneeR;
      const ankle = side < 0 ? rig.ankleL : rig.ankleR;
      const offset = side < 0 ? 0 : 0.5;
      const u = ((this.phase / TAU + offset) % 1 + 1) % 1;

      const foot = this.feet[side < 0 ? 0 : 1];
      const planted = moving && u < stance;
      const swingProgress = clamp((u - stance) / (1 - stance), 0, 1);
      let targetX = side * stanceWidth;
      let targetZ = side < 0 ? 0.035 : -0.02;
      let lift = 0;
      let pitch = 0;
      if (moving) {
        let along: number;
        if (u < stance) {
          const s = u / stance;
          along = 0.5 - s;
          pitch = -0.05 + s * 0.14;
        } else {
          const s = (u - stance) / (1 - stance);
          const e = easeInOutCubic(s);
          along = -0.5 + e;
          lift = Math.sin(s * Math.PI) * (0.07 + Math.min(0.09, speed * 0.009));
          pitch = Math.sin(s * Math.PI) * 0.3;
        }
        targetX += nx * along * amplitude * 2;
        targetZ += nz * along * amplitude * 2;
      }
      if (block) targetZ += 0.02;

      this.footTarget.set(targetX, 0.17, targetZ);
      this.footTarget.applyQuaternion(this.rootQuat).add(this.rootPos);
      if (input.groundHeight) {
        this.footTarget.y = input.groundHeight(this.footTarget.x, this.footTarget.z) + 0.17;
        if (planted) {
          if (!foot.planted) foot.anchor.copy(this.footTarget);
          foot.hasAnchor = true;
          this.footTarget.copy(foot.anchor);
        } else if (moving && foot.hasAnchor) {
          this.footTarget.lerp(foot.anchor, 1 - easeInOutCubic(swingProgress));
          this.footTarget.y = input.groundHeight(this.footTarget.x, this.footTarget.z) + 0.17;
        } else {
          foot.hasAnchor = false;
        }
        foot.planted = planted;
      }
      this.footTarget.y += lift;
      this.kneePole.set(side * 0.18, 0, 1).applyQuaternion(this.rootQuat).normalize();
      this.footQuat.copy(this.rootQuat).multiply(qDir.setFromAxisAngle(X_AXIS, pitch));
      solveTwoBoneIK({
        upper: thigh,
        lower: knee,
        end: ankle,
        targetWorld: this.footTarget,
        upperLength: rig.legLengths.upper,
        lowerLength: rig.legLengths.lower,
        poleDirection: this.kneePole,
        weight: 1,
        endWorldQuaternion: this.footQuat,
      });
    }
  }

  private applyWeaponTarget(dt: number, attacking: boolean, input: GutsAnimationInput): void {
    const p = this.pose;
    const rig = this.rig;
    this.socketTarget.set(p.weaponPos[0], p.weaponPos[1], p.weaponPos[2]);
    dirA.set(p.weaponDir[0], p.weaponDir[1], p.weaponDir[2]);
    if (dirA.lengthSq() < 1e-5) dirA.set(0, 1, 0);
    dirA.normalize();
    qAlign.setFromUnitVectors(UP, dirA);
    qRoll.setFromAxisAngle(UP, p.weaponRoll);
    this.socketQuat.copy(qAlign).multiply(qRoll);

    if (!this.weaponInitialized) {
      rig.weaponSocket.position.copy(this.socketTarget);
      this.currentSocketQuat.copy(this.socketQuat);
      this.weaponInitialized = true;
    } else {
      // Preserve the sword's inertia while applying reach limits to the
      // interpolated socket, which is the transform the IK actually sees.
      const lambda = attacking ? 58 : input.state === 'block' ? 32 : 18;
      const blend = 1 - Math.exp(-lambda * dt);
      rig.weaponSocket.position.lerp(this.socketTarget, blend);
      this.currentSocketQuat.slerp(this.socketQuat, blend);
    }
    rig.weaponSocket.quaternion.copy(this.currentSocketQuat);
    this.constrainWeaponReach();
  }

  private constrainWeaponReach(): void {
    const rig = this.rig;
    rig.chest.getWorldQuaternion(this.chestWorldQuat);
    const swordQuat = qHand.copy(this.chestWorldQuat).multiply(this.currentSocketQuat);
    this.targetSocketWorld.copy(rig.weaponSocket.position).applyMatrix4(rig.chest.matrixWorld);
    const maxReach = (rig.armLengths.upper + rig.armLengths.lower) * 0.974;
    const twoHanded = this.pose.gripTarget >= 0.9 && this.gripWeight > 0.68;
    const mainShoulder = rig.shoulderR.getWorldPosition(this.shoulderWorld);
    this.gripDesired.copy(rig.gripMain.position).applyQuaternion(swordQuat);
    const correction = this.reachCorrection.copy(this.targetSocketWorld);
    if (twoHanded) {
      rig.shoulderL.getWorldPosition(this.leftShoulderWorld);
      this.offGripOffset.copy(rig.gripOff.position).applyQuaternion(swordQuat);
    }

    // Alternate projection onto each arm's reach sphere. A shift for the
    // support hand can move the lead hand, so re-check both after each shift.
    for (let i = 0; i < (twoHanded ? 4 : 1); i++) {
      this.clampGripReach(mainShoulder, this.gripDesired, maxReach);
      if (twoHanded) {
        this.clampGripReach(this.leftShoulderWorld, this.offGripOffset, maxReach);
      }
    }
    correction.subVectors(this.targetSocketWorld, correction);
    this.chestLocalCorrection.copy(correction).applyQuaternion(qDir.copy(this.chestWorldQuat).invert());
    rig.weaponSocket.position.add(this.chestLocalCorrection);
  }

  private clampGripReach(shoulder: THREE.Vector3, offset: THREE.Vector3, maxReach: number): void {
    this.gripDelta.copy(this.targetSocketWorld).add(offset).sub(shoulder);
    const distance = this.gripDelta.length();
    if (distance > maxReach) {
      this.targetSocketWorld.addScaledVector(this.gripDelta, maxReach / distance - 1);
    }
  }

  private solveHands(dt: number, input: GutsAnimationInput): void {
    const rig = this.rig;
    rig.chest.getWorldQuaternion(chestQuat);
    rightDir.set(1, 0, 0).applyQuaternion(chestQuat);
    forwardDir.set(0, 0, 1).applyQuaternion(chestQuat);
    rig.weaponSocket.getWorldQuaternion(this.swordWorldQuat);

    rig.gripMain.getWorldPosition(gripWorld);
    poleDir.copy(rightDir).multiplyScalar(0.75).addScaledVector(DOWN, 0.85).addScaledVector(forwardDir, 0.18).normalize();
    solveTwoBoneIK({
      upper: rig.shoulderR,
      lower: rig.elbowR,
      end: rig.wristR,
      targetWorld: gripWorld,
      upperLength: rig.armLengths.upper,
      lowerLength: rig.armLengths.lower,
      poleDirection: poleDir,
      weight: 1,
      endWorldQuaternion: this.handWorldTarget.copy(this.swordWorldQuat).multiply(handOffset),
    });

    if (this.gripWeight > 0.01) {
      rig.gripOff.getWorldPosition(gripWorld);
      poleDir.copy(rightDir).multiplyScalar(-0.7).addScaledVector(DOWN, 0.9).addScaledVector(forwardDir, 0.2).normalize();
      solveTwoBoneIK({
        upper: rig.shoulderL,
        lower: rig.elbowL,
        end: rig.wristL,
        targetWorld: gripWorld,
        upperLength: rig.armLengths.upper,
        lowerLength: rig.armLengths.lower,
        poleDirection: poleDir,
        weight: this.gripWeight,
        endWorldQuaternion: this.handWorldTarget.copy(this.swordWorldQuat).multiply(handOffsetLeft),
      });
    }
    void dt;
    void input;
  }
}
