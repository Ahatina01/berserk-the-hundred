import * as THREE from 'three';
import { addBlade, boxMesh, coneMesh, cylMesh } from '../utils/geometry';
import { basic, lambert } from '../utils/materials';

const COLORS = {
  skin: 0xb48868,
  skinDark: 0x8f674f,
  hair: 0x1a1714,
  hairLight: 0x2d2722,
  steel: 0x626a72,
  steelDark: 0x424950,
  steelLight: 0x828b94,
  brass: 0x927844,
  leather: 0x4a3625,
  leatherDark: 0x2f2118,
  cloth: 0x39373d,
  clothDark: 0x26242a,
  blade: 0x939da6,
  bladeEdge: 0xc7d0d7,
  grip: 0x412d1f,
  eye: 0x0c0c0b,
  scar: 0xb99a82,
  cape: 0x342e28,
};

export interface GutsRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  neck: THREE.Group;
  shoulderL: THREE.Group;
  shoulderR: THREE.Group;
  elbowL: THREE.Group;
  elbowR: THREE.Group;
  handL: THREE.Group;
  handR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  cape: THREE.Group;
  sword: THREE.Group;
  swordBase: THREE.Object3D;
  swordTip: THREE.Object3D;
  shield?: THREE.Group;
  warning?: THREE.Sprite;
}

/**
 * Procedural Golden Age Guts. The model is built as a hierarchy of joints so
 * that procedural keyframe animation can drive it. Swapping in a GLB later
 * only requires returning an equivalent rig from a loader.
 */
export function createGutsModel(): GutsRig {
  const root = new THREE.Group();
  root.name = 'Guts';

  const hips = new THREE.Group();
  hips.position.set(0, 1.02, 0);
  root.add(hips);

  // Pelvis / belt
  boxMesh(hips, 0.4, 0.2, 0.25, COLORS.cloth, 0, 0, 0);
  boxMesh(hips, 0.43, 0.085, 0.28, COLORS.leather, 0, 0.09, 0);
  boxMesh(hips, 0.075, 0.07, 0.02, COLORS.brass, 0, 0.09, 0.15);
  boxMesh(hips, 0.12, 0.3, 0.03, COLORS.leatherDark, -0.14, -0.18, 0.12, 0.05, 0, 0.06);
  boxMesh(hips, 0.12, 0.26, 0.03, COLORS.leatherDark, 0.16, -0.16, 0.12, -0.04, 0, -0.07);

  // Legs
  const legL = new THREE.Group();
  legL.position.set(-0.145, -0.08, 0);
  hips.add(legL);
  const legR = new THREE.Group();
  legR.position.set(0.145, -0.08, 0);
  hips.add(legR);

  let kneeL!: THREE.Group;
  let kneeR!: THREE.Group;
  for (const [leg, side] of [
    [legL, -1],
    [legR, 1],
  ] as const) {
    cylMesh(leg, 0.095, 0.115, 0.45, 5, COLORS.clothDark, 0, -0.23, 0);
    boxMesh(leg, 0.165, 0.3, 0.2, COLORS.cloth, 0, -0.34, 0.01);
    boxMesh(leg, 0.2, 0.09, 0.23, COLORS.leatherDark, 0, -0.45, 0.01);

    const knee = new THREE.Group();
    knee.position.set(0, -0.48, 0);
    leg.add(knee);
    if (side < 0) kneeL = knee;
    else kneeR = knee;

    boxMesh(knee, 0.19, 0.13, 0.2, COLORS.steelDark, 0, -0.01, 0.045, -0.15, 0, 0);
    cylMesh(knee, 0.08, 0.075, 0.33, 5, COLORS.clothDark, 0, -0.2, 0);
    boxMesh(knee, 0.15, 0.3, 0.18, COLORS.leather, 0, -0.24, 0);
    boxMesh(knee, 0.17, 0.1, 0.21, COLORS.leatherDark, 0, -0.41, 0);
    boxMesh(knee, 0.18, 0.11, 0.32, COLORS.leatherDark, 0, -0.47, 0.065);
    boxMesh(knee, 0.14, 0.06, 0.1, COLORS.steelDark, 0, -0.43, 0.17);
    // straps
    boxMesh(knee, 0.165, 0.035, 0.19, COLORS.leatherDark, 0, -0.14, 0.005);
    boxMesh(knee, 0.165, 0.035, 0.19, COLORS.leatherDark, 0, -0.3, 0.005);
    if (side > 0) {
      boxMesh(knee, 0.1, 0.06, 0.02, COLORS.brass, 0.02, -0.2, 0.095);
    }
  }

  // Torso
  const torso = new THREE.Group();
  torso.position.set(0, 0.18, 0);
  hips.add(torso);

  boxMesh(torso, 0.32, 0.23, 0.23, COLORS.cloth, 0, 0.02, 0);
  boxMesh(torso, 0.38, 0.07, 0.26, COLORS.leatherDark, 0, -0.09, 0);
  boxMesh(torso, 0.5, 0.45, 0.31, COLORS.steelDark, 0, 0.3, 0);
  boxMesh(torso, 0.47, 0.38, 0.06, COLORS.steel, 0, 0.31, 0.16);
  boxMesh(torso, 0.34, 0.05, 0.02, COLORS.steelLight, 0, 0.44, 0.19);
  boxMesh(torso, 0.1, 0.28, 0.02, COLORS.leather, 0, 0.2, 0.19);
  boxMesh(torso, 0.13, 0.065, 0.025, COLORS.brass, 0, 0.3, 0.195);
  boxMesh(torso, 0.4, 0.08, 0.34, COLORS.leather, 0, 0.53, 0);
  // back plate and crossing straps, visible over the shoulder
  boxMesh(torso, 0.42, 0.34, 0.04, COLORS.steelDark, 0, 0.3, -0.17);
  boxMesh(torso, 0.07, 0.5, 0.02, COLORS.leatherDark, -0.12, 0.3, -0.2, 0, 0, -0.5);
  boxMesh(torso, 0.07, 0.42, 0.02, COLORS.leather, 0.13, 0.32, -0.2, 0, 0, 0.45);
  // neck guard
  boxMesh(torso, 0.24, 0.09, 0.24, COLORS.steelDark, 0, 0.59, 0);
  // short, torn half-cape; the armour silhouette stays readable from behind
  const cape = new THREE.Group();
  cape.position.set(0, 0.47, -0.17);
  torso.add(cape);
  boxMesh(cape, 0.44, 0.34, 0.03, COLORS.cape, 0, -0.14, -0.02, 0.09, 0, 0);
  boxMesh(cape, 0.17, 0.24, 0.025, COLORS.cape, -0.17, -0.34, -0.05, 0.17, 0, 0.1);
  boxMesh(cape, 0.14, 0.2, 0.025, COLORS.cape, 0.17, -0.32, -0.04, 0.14, 0, -0.09);

  // Head
  const neck = new THREE.Group();
  neck.position.set(0, 0.63, 0);
  torso.add(neck);
  cylMesh(neck, 0.07, 0.085, 0.12, 5, COLORS.skinDark, 0, 0.02, 0);
  boxMesh(neck, 0.23, 0.27, 0.23, COLORS.skin, 0, 0.19, 0.01);
  boxMesh(neck, 0.17, 0.08, 0.05, COLORS.skinDark, 0, 0.11, 0.115, -0.05, 0, 0);
  // nose
  boxMesh(neck, 0.05, 0.08, 0.06, COLORS.skin, 0, 0.18, 0.16, 0.12, 0, 0);
  // eyes and brows
  boxMesh(neck, 0.045, 0.022, 0.02, COLORS.eye, -0.065, 0.225, 0.128);
  boxMesh(neck, 0.045, 0.022, 0.02, COLORS.eye, 0.065, 0.225, 0.128);
  boxMesh(neck, 0.075, 0.022, 0.025, COLORS.hair, -0.065, 0.257, 0.126, 0, 0, -0.12);
  boxMesh(neck, 0.075, 0.022, 0.025, COLORS.hair, 0.065, 0.257, 0.126, 0, 0, 0.12);
  // scar over nose
  boxMesh(neck, 0.022, 0.12, 0.015, COLORS.scar, 0.018, 0.16, 0.137, 0, 0, -0.38);
  boxMesh(neck, 0.022, 0.1, 0.015, COLORS.scar, -0.03, 0.12, 0.122, 0, 0, 0.5);
  // ears
  boxMesh(neck, 0.03, 0.08, 0.06, COLORS.skinDark, -0.13, 0.18, 0);
  boxMesh(neck, 0.03, 0.08, 0.06, COLORS.skinDark, 0.13, 0.18, 0);
  // short, ragged black hair
  const hair = new THREE.Group();
  hair.position.set(0, 0.3, -0.01);
  neck.add(hair);
  boxMesh(hair, 0.26, 0.09, 0.24, COLORS.hair, 0, 0.02, -0.01);
  boxMesh(hair, 0.24, 0.16, 0.08, COLORS.hair, 0, -0.04, -0.11);
  const spikes: [number, number, number, number, number][] = [
    [-0.1, 0.04, 0.02, 0.7, 0.2],
    [-0.04, 0.06, 0.07, 0.45, 0.3],
    [0.02, 0.07, 0.05, 0.25, -0.15],
    [0.09, 0.05, 0.03, 0.6, -0.3],
    [0.0, 0.08, -0.05, 0.15, 0.1],
    [-0.1, 0.03, -0.08, 0.8, 0.4],
    [0.09, 0.02, -0.09, 0.9, -0.35],
  ];
  for (const [x, y, z, rx, rz] of spikes) {
    coneMesh(hair, 0.06, 0.18, 4, COLORS.hair, x, y, z, rx, 0, rz);
  }
  coneMesh(hair, 0.05, 0.22, 4, COLORS.hairLight, -0.02, 0.07, 0.02, 0.4, 0, 0.2);
  coneMesh(hair, 0.05, 0.2, 4, COLORS.hair, 0.08, 0.06, 0.0, 0.3, 0, -0.5);

  // Arms — right arm holds the sword.
  function buildArm(side: -1 | 1): { shoulder: THREE.Group; elbow: THREE.Group; hand: THREE.Group } {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.32, 0.48, 0);
    torso.add(shoulder);

    // oversized layered pauldron
    boxMesh(shoulder, 0.26, 0.16, 0.3, COLORS.steelDark, side * 0.055, 0.02, 0, 0, 0, side * -0.14);
    boxMesh(shoulder, 0.3, 0.09, 0.33, COLORS.steel, side * 0.07, 0.09, 0, 0, 0, side * -0.22);
    boxMesh(shoulder, 0.26, 0.06, 0.3, COLORS.steelLight, side * 0.09, 0.14, 0, 0, 0, side * -0.3);
    boxMesh(shoulder, 0.06, 0.04, 0.24, COLORS.brass, side * 0.15, 0.06, 0, 0, 0, side * -0.2);

    cylMesh(shoulder, 0.08, 0.09, 0.35, 5, COLORS.cloth, side * 0.02, -0.22, 0);
    boxMesh(shoulder, 0.16, 0.2, 0.17, COLORS.leather, side * 0.02, -0.27, 0);
    boxMesh(shoulder, 0.17, 0.055, 0.18, COLORS.leatherDark, side * 0.02, -0.36, 0);

    const elbow = new THREE.Group();
    elbow.position.set(side * 0.02, -0.4, 0);
    shoulder.add(elbow);
    cylMesh(elbow, 0.07, 0.08, 0.3, 5, COLORS.skinDark, 0, -0.15, 0);
    boxMesh(elbow, 0.15, 0.28, 0.16, COLORS.steelDark, 0, -0.17, 0);
    boxMesh(elbow, 0.16, 0.05, 0.17, COLORS.steel, 0, -0.08, 0.005);
    boxMesh(elbow, 0.16, 0.05, 0.17, COLORS.leather, 0, -0.26, 0.005);

    const hand = new THREE.Group();
    hand.position.set(0, -0.34, 0);
    elbow.add(hand);
    boxMesh(hand, 0.11, 0.13, 0.13, COLORS.leatherDark, 0, -0.02, 0);

    return { shoulder, elbow, hand };
  }

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Rest the greatsword in the right hand. The blade runs up +Y in local space.
  const sword = new THREE.Group();
  sword.name = 'Greatsword';
  rightArm.hand.add(sword);
  sword.position.set(0, -0.03, 0.04);

  // grip
  cylMesh(sword, 0.028, 0.03, 0.34, 6, COLORS.grip, 0, 0.05, 0);
  // pommel
  boxMesh(sword, 0.07, 0.07, 0.07, COLORS.brass, 0, -0.14, 0);
  // crossguard
  boxMesh(sword, 0.34, 0.045, 0.07, COLORS.steelDark, 0, 0.23, 0);
  boxMesh(sword, 0.1, 0.06, 0.09, COLORS.brass, 0, 0.23, 0);
  // blade
  const blade = addBlade(sword, 1.4, 0.185, 0.05, COLORS.blade, COLORS.bladeEdge);
  blade.position.y = 0.27;
  blade.rotation.y = 0.01;
  // fuller line
  boxMesh(sword, 0.015, 1.1, 0.05, COLORS.steelLight, 0, 0.85, 0.012);

  const swordBase = new THREE.Object3D();
  swordBase.position.set(0, 0.25, 0);
  sword.add(swordBase);
  const swordTip = new THREE.Object3D();
  swordTip.position.set(0, 1.6, 0);
  sword.add(swordTip);

  // A tiny red cloth at the pommel for a readable silhouette detail.
  boxMesh(sword, 0.035, 0.22, 0.015, 0x5c1c18, 0.05, -0.1, 0, 0, 0, 0.12);

  // Eye glint (subtle)
  const glintMat = basic(0xcaa76a, { transparent: true, opacity: 0.35, additive: true, depthWrite: false });
  const eyeL = new THREE.Mesh(new THREE.PlaneGeometry(0.018, 0.01), glintMat);
  eyeL.position.set(-0.062, 0.228, 0.14);
  neck.add(eyeL);

  return {
    root,
    hips,
    torso,
    neck,
    shoulderL: leftArm.shoulder,
    shoulderR: rightArm.shoulder,
    elbowL: leftArm.elbow,
    elbowR: rightArm.elbow,
    handL: leftArm.hand,
    handR: rightArm.hand,
    legL,
    legR,
    kneeL,
    kneeR,
    cape,
    sword,
    swordBase,
    swordTip,
  };
}

export function buildGuts(): GutsRig {
  return createGutsModel();
}
