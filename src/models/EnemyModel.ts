import * as THREE from 'three';
import type { EnemyTypeDef, EnemyTypeId } from '../config/gameConfig';
import {
  addColoredBox,
  addColoredCylinder,
  createBladeGeometry,
  mergeColored,
  paintGeometry,
} from '../utils/geometry';
import { lambert } from '../utils/materials';
import { RNG } from '../utils/rng';

export interface EnemyRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  shoulderL: THREE.Group;
  shoulderR: THREE.Group;
  elbowL: THREE.Group;
  elbowR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  weapon: THREE.Group;
  weaponFist: THREE.Object3D;
  weaponTip: THREE.Object3D;
  scale: number;
}

interface JointGeometries {
  hips: THREE.BufferGeometry;
  torso: THREE.BufferGeometry;
  head: THREE.BufferGeometry;
  upperArmL: THREE.BufferGeometry;
  upperArmR: THREE.BufferGeometry;
  forearmL: THREE.BufferGeometry;
  forearmR: THREE.BufferGeometry;
  legL: THREE.BufferGeometry;
  legR: THREE.BufferGeometry;
  shinL: THREE.BufferGeometry;
  shinR: THREE.BufferGeometry;
  weapon: THREE.BufferGeometry;
}

interface Template {
  geometries: JointGeometries;
  weaponScale: number;
}

const VARIANTS = 3;
const templateCache = new Map<string, Template>();
const VERTEX_MATERIAL = lambert(0xffffff, { vertexColors: true });

const PALETTES = [
  {
    armor: 0x5c6164,
    armorDark: 0x3c4347,
    armorLight: 0x747b7d,
    cloth: 0x35342f,
    clothAlt: 0x403d33,
    leather: 0x49382a,
    leatherDark: 0x2c2219,
    metal: 0x757b7c,
  },
  {
    armor: 0x5e594d,
    armorDark: 0x403d33,
    armorLight: 0x787263,
    cloth: 0x3a3128,
    clothAlt: 0x49382b,
    leather: 0x4b3826,
    leatherDark: 0x302218,
    metal: 0x7c7564,
  },
  {
    armor: 0x4f595f,
    armorDark: 0x353c41,
    armorLight: 0x65747c,
    cloth: 0x2f3737,
    clothAlt: 0x384042,
    leather: 0x412f25,
    leatherDark: 0x291f18,
    metal: 0x6c7a81,
  },
  {
    armor: 0x5e4b3e,
    armorDark: 0x3e2f26,
    armorLight: 0x75604e,
    cloth: 0x40322a,
    clothAlt: 0x49372b,
    leather: 0x4f3726,
    leatherDark: 0x2f1f15,
    metal: 0x7d6758,
  },
];

const SKIN = [0x8f6852, 0x7c5944, 0x9a7158];

function addWeaponSword(parts: THREE.BufferGeometry[], metal: number, grip: number): void {
  const blade = createBladeGeometry(0.92, 0.075, 0.035);
  paintGeometry(blade, metal);
  blade.translate(0, 0.16, 0);
  parts.push(blade);
  addColoredBox(parts, 0.25, 0.035, 0.055, 0x5a5143, 0, 0.14, 0);
  addColoredCylinder(parts, 0.025, 0.028, 0.24, 5, grip, 0, -0.01, 0);
  addColoredBox(parts, 0.055, 0.06, 0.055, 0x736246, 0, -0.14, 0);
}

function addWeaponSpear(parts: THREE.BufferGeometry[], metal: number, wood: number): void {
  addColoredCylinder(parts, 0.025, 0.03, 2.15, 5, wood, 0, 0.35, 0);
  addColoredBox(parts, 0.09, 0.26, 0.04, metal, 0, 1.55, 0);
  addColoredBox(parts, 0.14, 0.06, 0.05, 0x50493b, 0, 1.43, 0);
  addColoredBox(parts, 0.05, 0.1, 0.05, metal, 0, -0.74, 0);
  // leather grip bindings
  addColoredBox(parts, 0.06, 0.05, 0.06, 0x2b1e15, 0, 0.0, 0);
  addColoredBox(parts, 0.06, 0.05, 0.06, 0x2b1e15, 0, 0.18, 0);
}

function addWeaponAxe(parts: THREE.BufferGeometry[], metal: number, wood: number): void {
  addColoredCylinder(parts, 0.035, 0.04, 1.5, 5, wood, 0, 0.34, 0);
  addColoredBox(parts, 0.42, 0.24, 0.06, metal, 0.18, 1.02, 0);
  addColoredBox(parts, 0.28, 0.12, 0.07, metal, 0.26, 1.2, 0.01);
  addColoredBox(parts, 0.12, 0.1, 0.09, 0x3d3830, 0, 1.05, 0);
  addColoredBox(parts, 0.06, 0.08, 0.06, 0x71624a, 0, -0.43, 0);
}

function addShield(parts: THREE.BufferGeometry[], variant: number, palette: (typeof PALETTES)[number]): void {
  if (variant === 1) {
    // round shield, face pointing forward
    const shield = new THREE.CylinderGeometry(0.38, 0.36, 0.055, 9);
    const shieldColor = new THREE.Color(palette.leather);
    paintGeometry(shield, shieldColor.multiplyScalar(1.15));
    shield.rotateX(Math.PI / 2);
    shield.translate(-0.17, -0.16, 0.14);
    parts.push(shield);
    addColoredCylinder(parts, 0.17, 0.2, 0.06, 8, palette.armorDark, -0.17, -0.16, 0.18, Math.PI / 2, 0, 0);
    addColoredBox(parts, 0.06, 0.4, 0.01, palette.armorLight, -0.17, -0.16, 0.185);
    addColoredBox(parts, 0.4, 0.06, 0.01, palette.armorLight, -0.17, -0.16, 0.185);
  } else {
    // kite shield, face pointing forward
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.48);
    shape.lineTo(0.29, 0.32);
    shape.lineTo(0.25, -0.16);
    shape.lineTo(0, -0.52);
    shape.lineTo(-0.25, -0.16);
    shape.lineTo(-0.29, 0.32);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.045, bevelEnabled: false });
    paintGeometry(geo, new THREE.Color(palette.leather).multiplyScalar(1.2));
    geo.translate(-0.17, -0.15, 0.12);
    parts.push(geo);
    addColoredBox(parts, 0.05, 0.58, 0.012, palette.armorLight, -0.17, -0.14, 0.175);
    addColoredBox(parts, 0.38, 0.05, 0.012, palette.armorLight, -0.17, -0.08, 0.175);
    addColoredCylinder(parts, 0.11, 0.14, 0.05, 6, palette.armorDark, -0.17, -0.14, 0.19, Math.PI / 2, 0, 0);
  }
}

function buildTemplate(type: EnemyTypeId, def: EnemyTypeDef, variant: number): Template {
  const rng = new RNG(9017 + variant * 131 + type.length * 17);
  const palette = PALETTES[(variant + (type === 'spearman' ? 1 : type === 'heavy' ? 3 : 0)) % PALETTES.length];
  const skin = SKIN[variant % SKIN.length];
  const isHeavy = type === 'heavy';
  const isSpear = type === 'spearman';
  const isShield = type === 'shieldman';

  // ------------------------------ hips ------------------------------
  const hipParts: THREE.BufferGeometry[] = [];
  addColoredBox(hipParts, 0.34, 0.2, 0.23, palette.cloth, 0, 0, 0);
  addColoredBox(hipParts, 0.37, 0.07, 0.25, palette.leatherDark, 0, 0.1, 0);
  if (isHeavy) {
    addColoredBox(hipParts, 0.42, 0.22, 0.28, palette.armorDark, 0, -0.02, 0);
    addColoredBox(hipParts, 0.12, 0.28, 0.04, palette.armor, -0.16, -0.2, 0.11);
    addColoredBox(hipParts, 0.12, 0.28, 0.04, palette.armor, 0.16, -0.2, 0.11);
  } else {
    addColoredBox(hipParts, 0.13, 0.27, 0.035, palette.clothAlt, -0.11, -0.21, 0.1, 0.06, 0, 0.06);
    addColoredBox(hipParts, 0.13, 0.27, 0.035, palette.clothAlt, 0.11, -0.21, 0.1, -0.06, 0, -0.06);
  }
  addColoredBox(hipParts, 0.08, 0.06, 0.025, 0x6f5c3b, 0, 0.09, 0.135);

  // ------------------------------ torso ------------------------------
  const torsoParts: THREE.BufferGeometry[] = [];
  addColoredBox(torsoParts, 0.28, 0.22, 0.2, palette.cloth, 0, 0.0, 0);
  addColoredBox(torsoParts, 0.44, 0.4, 0.27, palette.armor, 0, 0.26, 0);
  if (isHeavy) {
    addColoredBox(torsoParts, 0.52, 0.46, 0.32, palette.armorDark, 0, 0.25, 0);
    addColoredBox(torsoParts, 0.46, 0.36, 0.06, palette.armor, 0, 0.28, 0.16);
    addColoredBox(torsoParts, 0.34, 0.05, 0.02, palette.armorLight, 0, 0.41, 0.19);
    addColoredBox(torsoParts, 0.1, 0.34, 0.015, 0x6e5a3f, 0, 0.22, 0.2);
  } else {
    addColoredBox(torsoParts, 0.4, 0.32, 0.05, palette.armorDark, 0, 0.28, 0.145);
    addColoredBox(torsoParts, 0.28, 0.045, 0.02, palette.armorLight, 0, 0.4, 0.175);
    addColoredBox(torsoParts, 0.09, 0.25, 0.02, palette.leather, 0, 0.17, 0.17);
    addColoredBox(torsoParts, 0.1, 0.05, 0.022, palette.metal, 0, 0.27, 0.18);
  }
  addColoredBox(torsoParts, 0.34, 0.08, 0.23, palette.leatherDark, 0, -0.08, 0);
  addColoredBox(torsoParts, 0.34, 0.085, 0.28, palette.leather, 0, 0.49, 0);
  addColoredBox(torsoParts, 0.22, 0.08, 0.22, palette.armorDark, 0, 0.55, 0);
  // back cloth
  addColoredBox(torsoParts, 0.3, 0.45, 0.03, palette.clothAlt, 0, -0.27, -0.12, 0.04, 0, 0);
  addColoredBox(torsoParts, 0.12, 0.25, 0.025, palette.clothAlt, -0.12, -0.53, -0.14, 0.08, 0, 0.05);

  // ------------------------------ head ------------------------------
  const headParts: THREE.BufferGeometry[] = [];
  addColoredCylinder(headParts, 0.065, 0.075, 0.12, 5, skin, 0, 0.01, 0);
  addColoredBox(headParts, 0.2, 0.22, 0.2, skin, 0, 0.14, 0.01);
  addColoredBox(headParts, 0.12, 0.045, 0.03, darken(skin, 0.65), 0, 0.06, 0.11);
  addColoredBox(headParts, 0.035, 0.055, 0.045, skin, 0, 0.12, 0.12);

  const helmetStyle = (variant + (isHeavy ? 1 : isShield ? 2 : isSpear ? 0 : 0)) % 3;
  if (helmetStyle === 0) {
    // nasal helmet
    addColoredCylinder(headParts, 0.115, 0.14, 0.12, 7, palette.armor, 0, 0.29, 0.005);
    addColoredCylinder(headParts, 0.08, 0.115, 0.1, 7, palette.armorDark, 0, 0.39, 0.005);
    addColoredBox(headParts, 0.03, 0.1, 0.025, palette.metal, 0, 0.2, 0.16);
    addColoredBox(headParts, 0.24, 0.025, 0.02, palette.armorLight, 0, 0.36, 0.13);
  } else if (helmetStyle === 1) {
    // great helm
    addColoredBox(headParts, 0.24, 0.26, 0.24, palette.armorDark, 0, 0.28, 0.005);
    addColoredBox(headParts, 0.21, 0.045, 0.03, 0x0a0b0b, 0, 0.24, 0.135);
    addColoredBox(headParts, 0.26, 0.04, 0.26, palette.armor, 0, 0.4, 0);
    addColoredBox(headParts, 0.035, 0.28, 0.28, palette.armorLight, 0, 0.27, 0);
    if (isHeavy) {
      addColoredCylinder(headParts, 0.0, 0.045, 0.18, 4, 0x6d624c, -0.14, 0.46, 0, 0, 0, -0.4);
      addColoredCylinder(headParts, 0.0, 0.045, 0.18, 4, 0x6d624c, 0.14, 0.46, 0, 0, 0, 0.4);
    }
  } else {
    // kettle hat
    addColoredCylinder(headParts, 0.13, 0.17, 0.09, 7, palette.armor, 0, 0.29, 0);
    addColoredCylinder(headParts, 0.07, 0.13, 0.13, 7, palette.armorDark, 0, 0.39, 0);
    addColoredBox(headParts, 0.3, 0.025, 0.05, palette.armorLight, 0, 0.25, 0.15);
    addColoredBox(headParts, 0.025, 0.1, 0.025, palette.metal, 0, 0.19, 0.16);
  }
  // cheek / neck guard
  addColoredBox(headParts, 0.18, 0.08, 0.1, palette.armorDark, 0, 0.04, -0.06);

  // ------------------------------ arms ------------------------------
  function upperArm(side: number): THREE.BufferGeometry {
    const p: THREE.BufferGeometry[] = [];
    addColoredCylinder(p, 0.06, 0.075, 0.3, 5, palette.cloth, side * 0.015, -0.15, 0);
    addColoredBox(p, 0.17, 0.2, 0.17, palette.leather, side * 0.015, -0.2, 0);
    // pauldron
    addColoredBox(p, 0.23, 0.12, 0.25, isHeavy ? palette.armorDark : palette.armor, side * 0.04, 0.02, 0, 0, 0, side * -0.12);
    addColoredBox(p, 0.24, 0.055, 0.26, palette.armorLight, side * 0.06, 0.09, 0, 0, 0, side * -0.2);
    addColoredBox(p, 0.05, 0.04, 0.21, 0x736246, side * 0.13, 0.04, 0, 0, 0, side * -0.2);
    return mergeColored(p);
  }

  function forearm(side: number, withShield: boolean): THREE.BufferGeometry {
    const p: THREE.BufferGeometry[] = [];
    addColoredCylinder(p, 0.055, 0.065, 0.26, 5, palette.cloth, 0, -0.13, 0);
    addColoredBox(p, 0.13, 0.24, 0.14, palette.armorDark, 0, -0.16, 0);
    addColoredBox(p, 0.14, 0.05, 0.15, palette.leatherDark, 0, -0.27, 0);
    addColoredBox(p, 0.1, 0.1, 0.1, palette.leatherDark, 0, -0.33, 0.01);
    if (withShield) addShield(p, variant, palette);
    return mergeColored(p);
  }

  const upperArmL = upperArm(-1);
  const upperArmR = upperArm(1);
  const forearmL = forearm(-1, isShield);
  const forearmR = forearm(1, false);

  // ------------------------------ legs ------------------------------
  function leg(side: number): THREE.BufferGeometry {
    const p: THREE.BufferGeometry[] = [];
    addColoredCylinder(p, 0.085, 0.11, 0.42, 5, palette.cloth, 0, -0.21, 0);
    addColoredBox(p, 0.17, 0.22, 0.19, palette.clothAlt, 0, -0.28, 0);
    addColoredBox(p, 0.18, 0.06, 0.2, palette.leatherDark, 0, -0.41, 0);
    if (isHeavy) {
      addColoredBox(p, 0.2, 0.12, 0.06, palette.armor, side * 0.005, -0.27, 0.1);
    }
    return mergeColored(p);
  }

  function shin(side: number): THREE.BufferGeometry {
    const p: THREE.BufferGeometry[] = [];
    addColoredCylinder(p, 0.062, 0.075, 0.3, 5, palette.cloth, 0, -0.15, 0);
    addColoredBox(p, 0.12, 0.26, 0.15, palette.leather, 0, -0.18, 0);
    addColoredBox(p, 0.15, 0.06, 0.17, palette.leatherDark, 0, -0.32, 0);
    addColoredBox(p, 0.15, 0.09, 0.27, palette.leatherDark, 0, -0.38, 0.055);
    addColoredBox(p, 0.12, 0.05, 0.12, palette.armorLight, 0, -0.06, 0.075);
    return mergeColored(p);
  }

  // ------------------------------ weapon ------------------------------
  const wParts: THREE.BufferGeometry[] = [];
  if (isSpear) addWeaponSpear(wParts, palette.armorLight, 0x3c2a1b);
  else if (isHeavy) addWeaponAxe(wParts, palette.armorLight, 0x3a2819);
  else addWeaponSword(wParts, palette.armorLight, palette.leatherDark);
  const weapon = mergeColored(wParts);

  return {
    geometries: {
      hips: mergeColored(hipParts),
      torso: mergeColored(torsoParts),
      head: mergeColored(headParts),
      upperArmL,
      upperArmR,
      forearmL,
      forearmR,
      legL: leg(-1),
      legR: leg(1),
      shinL: shin(-1),
      shinR: shin(1),
      weapon,
    },
    weaponScale: isHeavy ? 1.12 : isSpear ? 1.05 : 1,
  };
}

function darken(hex: number, factor: number): number {
  const c = new THREE.Color(hex).multiplyScalar(factor);
  return c.getHex();
}

function getTemplate(type: EnemyTypeId, def: EnemyTypeDef, variant: number): Template {
  const key = `${type}:${variant}`;
  let template = templateCache.get(key);
  if (!template) {
    template = buildTemplate(type, def, variant);
    templateCache.set(key, template);
  }
  return template;
}

function attachMesh(parent: THREE.Object3D, geometry: THREE.BufferGeometry): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, VERTEX_MATERIAL);
  mesh.castShadow = false;
  mesh.frustumCulled = true;
  parent.add(mesh);
  return mesh;
}

export function createEnemyModel(type: EnemyTypeId, def: EnemyTypeDef, seed: number): EnemyRig {
  const variant = Math.abs(seed) % VARIANTS;
  const template = getTemplate(type, def, variant);
  const g = template.geometries;

  const root = new THREE.Group();
  root.name = `Enemy_${type}_${variant}`;

  const hips = new THREE.Group();
  hips.position.set(0, 0.97, 0);
  root.add(hips);
  attachMesh(hips, g.hips);

  const torso = new THREE.Group();
  torso.position.set(0, 0.12, 0);
  hips.add(torso);
  attachMesh(torso, g.torso);

  const head = new THREE.Group();
  head.position.set(0, 0.57, 0);
  torso.add(head);
  attachMesh(head, g.head);

  const shoulderL = new THREE.Group();
  shoulderL.position.set(-0.29, 0.43, 0);
  torso.add(shoulderL);
  attachMesh(shoulderL, g.upperArmL);

  const shoulderR = new THREE.Group();
  shoulderR.position.set(0.29, 0.43, 0);
  torso.add(shoulderR);
  attachMesh(shoulderR, g.upperArmR);

  const elbowL = new THREE.Group();
  elbowL.position.set(-0.015, -0.33, 0);
  shoulderL.add(elbowL);
  attachMesh(elbowL, g.forearmL);

  const elbowR = new THREE.Group();
  elbowR.position.set(0.015, -0.33, 0);
  shoulderR.add(elbowR);
  attachMesh(elbowR, g.forearmR);

  const legL = new THREE.Group();
  legL.position.set(-0.13, -0.08, 0);
  hips.add(legL);
  attachMesh(legL, g.legL);

  const legR = new THREE.Group();
  legR.position.set(0.13, -0.08, 0);
  hips.add(legR);
  attachMesh(legR, g.legR);

  const kneeL = new THREE.Group();
  kneeL.position.set(0, -0.44, 0);
  legL.add(kneeL);
  attachMesh(kneeL, g.shinL);

  const kneeR = new THREE.Group();
  kneeR.position.set(0, -0.44, 0);
  legR.add(kneeR);
  attachMesh(kneeR, g.shinR);

  const weapon = new THREE.Group();
  weapon.scale.setScalar(template.weaponScale);
  elbowR.add(weapon);
  attachMesh(weapon, g.weapon);
  // Weapon is held at the end of the forearm; this offset places the grip in the hand.
  weapon.position.set(0, -0.29, 0.02);
  if (type === 'spearman') weapon.rotation.x = Math.PI * 0.5;
  if (type === 'heavy') weapon.rotation.z = -0.08;

  const weaponFist = new THREE.Object3D();
  weaponFist.position.set(0, 0, 0);
  weapon.add(weaponFist);
  const weaponTip = new THREE.Object3D();
  if (type === 'spearman') weaponTip.position.set(0, 1.7, 0);
  else if (type === 'heavy') weaponTip.position.set(0, 1.15, 0);
  else weaponTip.position.set(0, 1.05, 0);
  weapon.add(weaponTip);

  const variation = 0.94 + ((seed * 37) % 11) * 0.012;
  root.scale.setScalar(def.scale * variation);

  return {
    root,
    hips,
    torso,
    head,
    shoulderL,
    shoulderR,
    elbowL,
    elbowR,
    legL,
    legR,
    kneeL,
    kneeR,
    weapon,
    weaponFist,
    weaponTip,
    scale: def.scale * variation,
  };
}

export function disposeEnemyModelCache(): void {
  for (const template of templateCache.values()) {
    for (const geometry of Object.values(template.geometries)) geometry.dispose();
  }
  templateCache.clear();
}
