import * as THREE from 'three';
import {
  addColoredBlob,
  addColoredBox,
  addColoredCylinder,
  mergeColored,
  paintGeometry,
} from '../utils/geometry';
import { lambert } from '../utils/materials';
import { createGoldenAgeGreatsword, type GreatswordModel } from './WeaponModels';

const C = {
  skin: 0xb58768,
  skinShadow: 0x8c6550,
  skinLight: 0xc79a78,
  hair: 0x171412,
  hairHi: 0x302923,
  steel: 0x667079,
  steelDark: 0x3d444c,
  steelLight: 0x9aa4ad,
  steelEdge: 0xbcc6cf,
  brass: 0x987a45,
  leather: 0x4b3523,
  leatherDark: 0x2e2117,
  leatherLight: 0x664a31,
  cloth: 0x2e3036,
  clothDark: 0x1f2025,
  clothAlt: 0x39362f,
  cape: 0x2d2823,
  blade: 0x8f99a2,
  bladeEdge: 0xc7d0d8,
  scar: 0xc9a78d,
  eye: 0x11100e,
  mouth: 0x56372d,
};

export interface GutsRig {
  root: THREE.Group;
  hips: THREE.Group;
  spine: THREE.Group;
  chest: THREE.Group;
  neck: THREE.Group;
  head: THREE.Group;
  shoulderL: THREE.Group;
  shoulderR: THREE.Group;
  elbowL: THREE.Group;
  elbowR: THREE.Group;
  wristL: THREE.Group;
  wristR: THREE.Group;
  handL: THREE.Group;
  handR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  ankleL: THREE.Group;
  ankleR: THREE.Group;
  pauldronL: THREE.Group;
  pauldronR: THREE.Group;
  cape: THREE.Group;
  weaponSocket: THREE.Group;
  attachmentBack: THREE.Group;
  sword: THREE.Group;
  gripMain: THREE.Object3D;
  gripOff: THREE.Object3D;
  swordBase: THREE.Object3D;
  swordTip: THREE.Object3D;
  swordModel: GreatswordModel;
  armLengths: { upper: number; lower: number };
}

const VERTEX_MATERIAL = lambert(0xffffff, { vertexColors: true });

function applyTransform(
  geometry: THREE.BufferGeometry,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.BufferGeometry {
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
  geometry.applyMatrix4(matrix);
  return geometry;
}

/** Faceted truncated-pyramid block used for armour and muscle masses. */
function addTaperedBox(
  parts: THREE.BufferGeometry[],
  topWidth: number,
  bottomWidth: number,
  height: number,
  topDepth: number,
  bottomDepth: number,
  color: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): void {
  const hh = height * 0.5;
  const tw = topWidth * 0.5;
  const bw = bottomWidth * 0.5;
  const td = topDepth * 0.5;
  const bd = bottomDepth * 0.5;
  const positions = new Float32Array([
    -bw, -hh, -bd, bw, -hh, -bd, bw, -hh, bd, -bw, -hh, bd,
    -tw, hh, -td, tw, hh, -td, tw, hh, td, -tw, hh, td,
  ]);
  const indices = [
    0, 1, 2, 0, 2, 3, // bottom
    4, 6, 5, 4, 7, 6, // top
    0, 5, 1, 0, 4, 5, // back
    1, 6, 2, 1, 5, 6, // right
    2, 7, 3, 2, 6, 7, // front
    3, 4, 0, 3, 7, 4, // left
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  paintGeometry(geo, color);
  applyTransform(geo, x, y, z, rx, ry, rz);
  parts.push(geo);
}

function addLimb(
  parts: THREE.BufferGeometry[],
  topRadius: number,
  bottomRadius: number,
  height: number,
  faces: number,
  color: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  depthScale = 1,
): void {
  const geo = new THREE.CylinderGeometry(topRadius, bottomRadius, height, faces, 1);
  geo.scale(1, 1, depthScale);
  paintGeometry(geo, color);
  applyTransform(geo, x, y, z, rx, ry, rz);
  parts.push(geo);
}

function addPlate(
  parts: THREE.BufferGeometry[],
  width: number,
  height: number,
  depth: number,
  color: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): void {
  addColoredBox(parts, width, height, depth, color, x, y, z, rx, ry, rz);
  // a darker rim gives the plate a forged bevel without adding draw calls
  addColoredBox(parts, width * 1.02, 0.012, depth * 1.12, 0x2c3238, x, y + height * 0.5, z, rx, ry, rz);
  addColoredBox(parts, width * 1.02, 0.012, depth * 1.12, 0x2c3238, x, y - height * 0.5, z, rx, ry, rz);
}

function addRivet(parts: THREE.BufferGeometry[], x: number, y: number, z: number, size = 0.018, color = C.steelLight): void {
  addColoredCylinder(parts, size, size, 0.012, 5, color, x, y, z, Math.PI / 2, 0, 0);
}

function addMesh(parent: THREE.Object3D, geometry: THREE.BufferGeometry): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, VERTEX_MATERIAL);
  mesh.castShadow = false;
  mesh.frustumCulled = true;
  parent.add(mesh);
  return mesh;
}

/**
 * Procedural Golden Age Guts. This rig exposes real anatomical pivots for the
 * pelvis, spine, chest, neck, head, shoulders, elbows, wrists, hips, knees and
 * ankles. The sword lives in a chest-mounted socket and is held by two-bone IK
 * hands, so the grip is never visually detached from the weapon.
 */
export function createGutsModel(): GutsRig {
  const root = new THREE.Group();
  root.name = 'Guts';
  // The boot soles extend a little below the local origin; lift the body so
  // the character stands exactly on the terrain.
  root.position.y = 0.05;

  const hips = new THREE.Group();
  hips.position.set(0, 0.95, 0);
  root.add(hips);

  // ------------------------------------------------------------------
  // Pelvis, belt and tassets
  // ------------------------------------------------------------------
  const pelvisParts: THREE.BufferGeometry[] = [];
  addTaperedBox(pelvisParts, 0.3, 0.34, 0.17, 0.22, 0.24, C.cloth, 0, 0.01, 0);
  addTaperedBox(pelvisParts, 0.36, 0.35, 0.08, 0.26, 0.25, C.leather, 0, 0.1, 0);
  addColoredBox(pelvisParts, 0.075, 0.06, 0.025, C.brass, 0, 0.1, 0.135);
  addColoredBox(pelvisParts, 0.045, 0.03, 0.032, 0x302417, 0, 0.1, 0.15);
  // tassets / hip protection
  addTaperedBox(pelvisParts, 0.13, 0.1, 0.22, 0.035, 0.03, C.leatherDark, -0.14, -0.13, 0.105, 0.08, 0, 0.08);
  addTaperedBox(pelvisParts, 0.13, 0.1, 0.22, 0.035, 0.03, C.leatherDark, 0.14, -0.13, 0.105, 0.06, 0, -0.08);
  addPlate(pelvisParts, 0.13, 0.13, 0.025, C.steelDark, -0.15, -0.05, 0.14, 0.02, 0, 0.25);
  addPlate(pelvisParts, 0.13, 0.13, 0.025, C.steelDark, 0.15, -0.05, 0.14, 0.02, 0, -0.25);
  addRivet(pelvisParts, -0.15, -0.01, 0.16);
  addRivet(pelvisParts, 0.15, -0.01, 0.16);
  // belt loops and rear strap
  addColoredBox(pelvisParts, 0.055, 0.12, 0.035, C.leatherLight, -0.1, 0.06, 0.13);
  addColoredBox(pelvisParts, 0.055, 0.12, 0.035, C.leatherLight, 0.1, 0.06, 0.13);
  addColoredBox(pelvisParts, 0.3, 0.06, 0.025, C.leatherDark, 0, 0.06, -0.13);
  addMesh(hips, mergeColored(pelvisParts));

  // ------------------------------------------------------------------
  // Spine + abdomen
  // ------------------------------------------------------------------
  const spine = new THREE.Group();
  spine.position.set(0, 0.065, 0);
  hips.add(spine);
  const abdomenParts: THREE.BufferGeometry[] = [];
  addTaperedBox(abdomenParts, 0.35, 0.29, 0.19, 0.22, 0.2, C.clothDark, 0, 0.09, 0);
  // overlapping abdominal lames
  for (let i = 0; i < 3; i++) {
    const w = 0.27 - i * 0.025;
    addTaperedBox(abdomenParts, w, w - 0.01, 0.055, 0.028, 0.024, i === 0 ? C.steelDark : C.steel, 0, 0.01 + i * 0.058, 0.115, 0.02, 0, 0);
  }
  addColoredBox(abdomenParts, 0.31, 0.055, 0.02, C.leather, 0, 0.0, 0.12);
  addColoredBox(abdomenParts, 0.08, 0.045, 0.025, C.brass, 0, 0.0, 0.135);
  addColoredBox(abdomenParts, 0.31, 0.06, 0.025, C.leatherDark, 0, 0.17, 0.11);
  addColoredBox(abdomenParts, 0.3, 0.08, 0.03, C.leather, 0, 0.1, -0.11);
  addMesh(spine, mergeColored(abdomenParts));

  // ------------------------------------------------------------------
  // Chest
  // ------------------------------------------------------------------
  const chest = new THREE.Group();
  chest.position.set(0, 0.18, 0);
  spine.add(chest);
  const chestParts: THREE.BufferGeometry[] = [];
  addTaperedBox(chestParts, 0.48, 0.32, 0.32, 0.27, 0.23, C.cloth, 0, 0.15, 0);
  // main breastplate shell
  addTaperedBox(chestParts, 0.46, 0.31, 0.29, 0.055, 0.045, C.steelDark, 0, 0.16, 0.125);
  addTaperedBox(chestParts, 0.42, 0.29, 0.24, 0.04, 0.035, C.steel, 0, 0.17, 0.15);
  addColoredBox(chestParts, 0.18, 0.24, 0.035, C.steelLight, 0, 0.17, 0.165);
  addColoredBox(chestParts, 0.05, 0.2, 0.04, 0x30383f, 0, 0.17, 0.18);
  addColoredBox(chestParts, 0.085, 0.045, 0.045, C.brass, 0, 0.29, 0.18);
  // collar / gorget
  addTaperedBox(chestParts, 0.3, 0.37, 0.1, 0.25, 0.3, C.steelDark, 0, 0.34, 0.015);
  addTaperedBox(chestParts, 0.22, 0.28, 0.055, 0.22, 0.25, C.steel, 0, 0.39, 0.02);
  // back plate and straps
  addTaperedBox(chestParts, 0.42, 0.31, 0.25, 0.045, 0.04, C.steelDark, 0, 0.16, -0.14);
  addColoredBox(chestParts, 0.3, 0.04, 0.02, C.steelLight, 0, 0.27, -0.17);
  addColoredBox(chestParts, 0.07, 0.45, 0.025, C.leather, -0.14, 0.18, -0.17, 0, 0, -0.38);
  addColoredBox(chestParts, 0.07, 0.38, 0.025, C.leatherDark, 0.15, 0.2, -0.17, 0, 0, 0.38);
  addColoredBox(chestParts, 0.09, 0.06, 0.03, C.brass, 0, 0.22, 0.195);
  for (let i = 0; i < 5; i++) {
    addRivet(chestParts, -0.16 + i * 0.08, 0.34, 0.17, 0.011, C.brass);
  }
  // leather harness crossing the breastplate
  addColoredBox(chestParts, 0.065, 0.36, 0.022, C.leatherDark, -0.12, 0.16, 0.19, 0, 0, -0.36);
  addColoredBox(chestParts, 0.06, 0.3, 0.02, C.leather, 0.14, 0.16, 0.188, 0, 0, 0.4);
  addColoredBox(chestParts, 0.07, 0.05, 0.03, C.brass, 0.06, 0.28, 0.2, 0, 0, 0.2);
  addColoredBox(chestParts, 0.65, 0.1, 0.33, C.leather, 0, 0.04, 0); // low chest belt
  addMesh(chest, mergeColored(chestParts));

  // ------------------------------------------------------------------
  // Neck and head
  // ------------------------------------------------------------------
  const neck = new THREE.Group();
  neck.position.set(0, 0.36, 0);
  chest.add(neck);
  const neckParts: THREE.BufferGeometry[] = [];
  addColoredCylinder(neckParts, 0.055, 0.07, 0.13, 6, C.skinShadow, 0, 0.02, 0);
  addColoredCylinder(neckParts, 0.08, 0.075, 0.06, 6, C.leatherDark, 0, -0.015, 0);
  addMesh(neck, mergeColored(neckParts));

  const head = new THREE.Group();
  head.position.set(0, 0.075, 0);
  neck.add(head);
  const headParts: THREE.BufferGeometry[] = [];
  // cranium / forehead — broad and masculine
  addTaperedBox(headParts, 0.205, 0.175, 0.24, 0.21, 0.19, C.skin, 0, 0.115, 0.012);
  // wide jaw and chin
  addTaperedBox(headParts, 0.18, 0.125, 0.1, 0.17, 0.12, C.skin, 0, 0.0, 0.02);
  addColoredBox(headParts, 0.115, 0.045, 0.07, C.skinShadow, 0, -0.045, 0.078);
  // high cheekbones and jaw corners
  addTaperedBox(headParts, 0.06, 0.035, 0.085, 0.045, 0.035, C.skinShadow, -0.095, 0.05, 0.058, 0, 0.17, -0.18);
  addTaperedBox(headParts, 0.06, 0.035, 0.085, 0.045, 0.035, C.skinShadow, 0.095, 0.05, 0.058, 0, -0.17, 0.18);
  addTaperedBox(headParts, 0.055, 0.045, 0.1, 0.06, 0.055, C.skin, -0.082, -0.01, 0.055, 0, 0.08, 0.12);
  addTaperedBox(headParts, 0.055, 0.045, 0.1, 0.06, 0.055, C.skin, 0.082, -0.01, 0.055, 0, -0.08, -0.12);
  // nose bridge and tip
  addTaperedBox(headParts, 0.045, 0.06, 0.1, 0.06, 0.085, C.skinLight, 0, 0.1, 0.118, -0.16, 0, 0);
  addColoredBox(headParts, 0.065, 0.04, 0.055, C.skinShadow, 0, 0.05, 0.125);
  addColoredBox(headParts, 0.022, 0.012, 0.014, 0x3b241c, -0.026, 0.048, 0.145);
  addColoredBox(headParts, 0.022, 0.012, 0.014, 0x3b241c, 0.026, 0.048, 0.145);
  // brow ridge sits behind the face-feature plane so it cannot form a visor.
  addColoredBox(headParts, 0.19, 0.032, 0.03, C.skinShadow, 0, 0.185, 0.098, -0.06, 0, 0);
  // ears
  addColoredBox(headParts, 0.032, 0.085, 0.06, C.skinShadow, -0.112, 0.11, 0.0);
  addColoredBox(headParts, 0.032, 0.085, 0.06, C.skinShadow, 0.112, 0.11, 0.0);
  addColoredBox(headParts, 0.016, 0.05, 0.03, 0x6c4938, -0.116, 0.11, 0.025);
  addColoredBox(headParts, 0.016, 0.05, 0.03, 0x6c4938, 0.116, 0.11, 0.025);
  // temple and cheek shading planes
  addColoredBox(headParts, 0.05, 0.065, 0.01, 0x8b6651, -0.078, 0.015, 0.108, 0.05, 0, 0.2);
  addColoredBox(headParts, 0.05, 0.065, 0.01, 0x8b6651, 0.078, 0.015, 0.108, 0.05, 0, -0.2);

  // Built-in facial features: recessed sockets, narrow eyes, angry brows and
  // a hard mouth. Keeping them as geometry avoids the flat "mask" read a
  // front-facing face plane gives under moonlight.
  addColoredBox(headParts, 0.05, 0.024, 0.014, 0x82604a, -0.046, 0.136, 0.116);
  addColoredBox(headParts, 0.05, 0.024, 0.014, 0x82604a, 0.046, 0.136, 0.116);
  addColoredBox(headParts, 0.034, 0.015, 0.012, 0xd8c3a6, -0.045, 0.136, 0.124);
  addColoredBox(headParts, 0.034, 0.015, 0.012, 0xd8c3a6, 0.045, 0.136, 0.124);
  addColoredBox(headParts, 0.014, 0.015, 0.008, 0x4a3022, -0.044, 0.136, 0.132);
  addColoredBox(headParts, 0.014, 0.015, 0.008, 0x4a3022, 0.044, 0.136, 0.132);
  addColoredBox(headParts, 0.007, 0.011, 0.005, C.eye, -0.043, 0.136, 0.137);
  addColoredBox(headParts, 0.007, 0.011, 0.005, C.eye, 0.043, 0.136, 0.137);
  addColoredBox(headParts, 0.04, 0.005, 0.006, 0x3b291f, -0.045, 0.146, 0.129);
  addColoredBox(headParts, 0.04, 0.005, 0.006, 0x3b291f, 0.045, 0.146, 0.129);
  // heavy angled brows
  addColoredBox(headParts, 0.066, 0.015, 0.014, 0x241c17, -0.047, 0.168, 0.121, 0, 0, -0.2);
  addColoredBox(headParts, 0.066, 0.015, 0.014, 0x241c17, 0.047, 0.168, 0.121, 0, 0, 0.2);
  // mouth and lower lip, set back onto the jaw
  addColoredBox(headParts, 0.056, 0.007, 0.008, C.mouth, 0, 0.03, 0.102);
  addColoredBox(headParts, 0.044, 0.009, 0.006, 0x9a6a51, 0, 0.019, 0.1);
  addColoredBox(headParts, 0.03, 0.007, 0.006, 0x6c4736, 0, 0.007, 0.093);
  // pale diagonal nose scar with a shadowed edge
  addColoredBox(headParts, 0.009, 0.078, 0.007, C.scar, -0.008, 0.128, 0.136, 0, 0, -0.34);
  addColoredBox(headParts, 0.005, 0.062, 0.005, 0x8c5742, 0.001, 0.128, 0.14, 0, 0, -0.34);

  addMesh(head, mergeColored(headParts));

  // Spiky, irregular black hair silhouette: a low angular cap, chunky wedge
  // locks around the crown, and a fringe that leaves the eyes readable.
  const hairParts: THREE.BufferGeometry[] = [];
  addTaperedBox(hairParts, 0.215, 0.205, 0.11, 0.225, 0.21, C.hair, 0, 0.25, -0.005);
  addTaperedBox(hairParts, 0.19, 0.22, 0.15, 0.08, 0.12, C.hair, 0, 0.16, -0.085, 0.15, 0, 0);
  addTaperedBox(hairParts, 0.065, 0.05, 0.13, 0.085, 0.075, C.hair, -0.1, 0.16, -0.015, 0, 0, 0.32);
  addTaperedBox(hairParts, 0.065, 0.05, 0.13, 0.085, 0.075, C.hair, 0.1, 0.16, -0.015, 0, 0, -0.32);
  addColoredBox(hairParts, 0.175, 0.05, 0.06, C.hairHi, 0.0, 0.215, 0.085, 0.22, 0, 0.08);
  addColoredBox(hairParts, 0.055, 0.11, 0.055, C.hair, -0.095, 0.19, 0.06, 0, 0, 0.32);
  addColoredBox(hairParts, 0.055, 0.1, 0.055, C.hair, 0.095, 0.195, 0.055, 0, 0, -0.32);
  // broad jagged wedges around the crown
  const wedges: Array<[number, number, number, number, number, number, number, number]> = [
    [-0.075, 0.31, 0.035, 0.075, 0.18, -0.32, 0.18, 0.0],
    [-0.035, 0.335, 0.035, 0.085, 0.2, -0.18, 0.05, 0.15],
    [0.015, 0.345, 0.02, 0.09, 0.22, -0.04, 0.05, -0.1],
    [0.065, 0.33, 0.005, 0.08, 0.19, 0.22, 0.16, -0.15],
    [0.105, 0.3, -0.025, 0.07, 0.17, 0.48, 0.2, -0.35],
    [-0.11, 0.285, -0.03, 0.07, 0.18, -0.52, 0.15, 0.3],
    [-0.075, 0.29, -0.1, 0.08, 0.19, -0.4, 0.7, 0.1],
    [0.0, 0.315, -0.11, 0.09, 0.21, 0.02, 0.85, 0.0],
    [0.075, 0.29, -0.1, 0.08, 0.18, 0.4, 0.7, -0.1],
    [-0.12, 0.235, 0.07, 0.06, 0.12, -0.35, 0.2, -0.7],
    [0.12, 0.24, 0.065, 0.055, 0.11, 0.3, 0.15, 0.7],
  ];
  for (let i = 0; i < wedges.length; i++) {
    const [x, y, z, w, h, rx, ry, rz] = wedges[i];
    addTaperedBox(hairParts, 0.015, w, h, 0.03, 0.06, i % 3 === 0 ? C.hairHi : C.hair, x, y, z, rx, ry, rz);
  }
  // narrow side locks framing the temples
  addTaperedBox(hairParts, 0.025, 0.045, 0.16, 0.03, 0.04, C.hair, -0.085, 0.17, 0.092, -0.2, 0, -0.3);
  addTaperedBox(hairParts, 0.025, 0.04, 0.14, 0.03, 0.04, C.hairHi, 0.06, 0.19, 0.1, -0.18, 0, 0.2);
  addTaperedBox(hairParts, 0.02, 0.035, 0.1, 0.03, 0.035, C.hair, -0.02, 0.215, 0.1, -0.3, 0, 0.1);
  addMesh(head, mergeColored(hairParts));

  // ------------------------------------------------------------------
  // Arms
  // ------------------------------------------------------------------
  const armUpperLength = 0.35;
  const armLowerLength = 0.32;

  function buildArm(side: -1 | 1): {
    shoulder: THREE.Group;
    elbow: THREE.Group;
    wrist: THREE.Group;
    hand: THREE.Group;
  } {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.24, 0.31, 0);
    chest.add(shoulder);

    const upperParts: THREE.BufferGeometry[] = [];
    // layered shoulder socket inside the pauldron
    addLimb(upperParts, 0.072, 0.098, 0.35, 6, C.skin, side * 0.0, -0.17, 0, 0, 0, side * -0.06, 0.82);
    addColoredBox(upperParts, 0.14, 0.13, 0.16, C.clothDark, side * 0.01, -0.06, 0);
    addTaperedBox(upperParts, 0.185, 0.145, 0.21, 0.19, 0.17, C.skin, side * 0.02, -0.22, 0, 0, 0, side * -0.03);
    addColoredCylinder(upperParts, 0.09, 0.088, 0.045, 6, C.leather, side * 0.02, -0.16, 0, 0, 0, side * -0.04);
    addColoredBox(upperParts, 0.045, 0.065, 0.055, C.brass, side * 0.09, -0.18, 0.015, 0, 0, side * 0.1);
    addMesh(shoulder, mergeColored(upperParts));

    const elbow = new THREE.Group();
    elbow.position.set(side * 0.015, -armUpperLength, 0);
    shoulder.add(elbow);

    const lowerParts: THREE.BufferGeometry[] = [];
    addLimb(lowerParts, 0.064, 0.052, 0.27, 6, C.skinShadow, 0, -0.15, 0, 0, 0, 0, 0.86);
    // steel bracer plates around the forearm
    addTaperedBox(lowerParts, 0.135, 0.1, 0.22, 0.155, 0.12, C.steelDark, 0, -0.16, 0);
    addPlate(lowerParts, 0.115, 0.12, 0.02, C.steel, 0, -0.115, 0.074, 0.02, 0, 0);
    addPlate(lowerParts, 0.1, 0.1, 0.02, C.steelLight, 0, -0.235, 0.068, -0.06, 0, 0);
    addColoredBox(lowerParts, 0.125, 0.036, 0.135, C.leather, 0, -0.06, 0);
    addColoredBox(lowerParts, 0.118, 0.03, 0.125, C.leatherDark, 0, -0.29, 0);
    addRivet(lowerParts, -0.058, -0.13, 0.078, 0.012, C.brass);
    addRivet(lowerParts, 0.058, -0.13, 0.078, 0.012, C.brass);
    addMesh(elbow, mergeColored(lowerParts));

    const wrist = new THREE.Group();
    wrist.position.set(0, -armLowerLength, 0);
    elbow.add(wrist);

    const handParts: THREE.BufferGeometry[] = [];
    // compact gloved fist wrapped around a grip along local Y
    addTaperedBox(handParts, 0.09, 0.105, 0.085, 0.09, 0.11, C.leatherDark, 0, 0.0, 0.005);
    addColoredBox(handParts, 0.085, 0.035, 0.11, C.steelDark, 0, 0.02, 0.005);
    // fingers wrapping down the handle
    for (let i = 0; i < 4; i++) {
      addColoredBox(
        handParts,
        0.02,
        0.06,
        0.035,
        i % 2 === 0 ? C.skinShadow : C.skin,
        side * (0.012 + i * 0.019),
        -0.035,
        0.045,
        0.18,
        0,
        side * 0.12,
      );
    }
    addColoredBox(handParts, 0.033, 0.045, 0.03, C.skinShadow, -side * 0.055, -0.01, 0.04, 0, 0, side * -0.6);
    addColoredBox(handParts, 0.1, 0.022, 0.06, C.leather, 0, -0.055, -0.02);
    addMesh(wrist, mergeColored(handParts));

    const hand = new THREE.Group();
    hand.name = side < 0 ? 'LeftHandAnchor' : 'RightHandAnchor';
    wrist.add(hand);
    return { shoulder, elbow, wrist, hand };
  }

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Pauldrons are attached to the chest so the arm IK can move without
  // rotating the entire shoulder plate into the neck.
  function buildPauldron(side: -1 | 1): THREE.Group {
    const pauldron = new THREE.Group();
    pauldron.position.set(side * 0.265, 0.35, 0);
    chest.add(pauldron);
    const p: THREE.BufferGeometry[] = [];
    addTaperedBox(p, 0.25, 0.3, 0.16, 0.26, 0.31, C.steelDark, side * 0.02, 0.0, 0, 0, 0, side * -0.18);
    addTaperedBox(p, 0.28, 0.29, 0.09, 0.29, 0.3, C.steel, side * 0.04, 0.09, 0, 0, 0, side * -0.23);
    addTaperedBox(p, 0.24, 0.26, 0.055, 0.27, 0.28, C.steelLight, side * 0.05, 0.15, 0, 0, 0, side * -0.28);
    addColoredBox(p, 0.055, 0.04, 0.22, C.brass, side * 0.15, 0.09, 0.005, 0, 0, side * -0.25);
    addRivet(p, side * 0.11, 0.14, 0.14, 0.012, C.brass);
    addRivet(p, side * 0.11, 0.14, -0.14, 0.012, C.brass);
    addMesh(pauldron, mergeColored(p));
    return pauldron;
  }
  const pauldronL = buildPauldron(-1);
  const pauldronR = buildPauldron(1);

  // ------------------------------------------------------------------
  // Legs
  // ------------------------------------------------------------------
  function buildLeg(side: -1 | 1): {
    thigh: THREE.Group;
    knee: THREE.Group;
    ankle: THREE.Group;
  } {
    const thigh = new THREE.Group();
    thigh.position.set(side * 0.115, -0.055, 0);
    hips.add(thigh);

    const thighParts: THREE.BufferGeometry[] = [];
    addLimb(thighParts, 0.105, 0.085, 0.4, 6, C.clothDark, 0, -0.22, 0, 0, 0, 0, 0.86);
    addTaperedBox(thighParts, 0.17, 0.14, 0.32, 0.19, 0.16, C.cloth, 0, -0.22, 0.005);
    addPlate(thighParts, 0.135, 0.16, 0.022, C.steelDark, 0, -0.15, 0.095, -0.08, 0, 0);
    addColoredBox(thighParts, 0.16, 0.04, 0.17, C.leather, 0, -0.31, 0);
    addColoredBox(thighParts, 0.15, 0.045, 0.16, C.leatherDark, 0, -0.06, 0);
    addRivet(thighParts, 0.045, -0.12, 0.115, 0.012, C.brass);
    addMesh(thigh, mergeColored(thighParts));

    const knee = new THREE.Group();
    knee.position.set(0, -0.43, 0);
    thigh.add(knee);

    const kneeParts: THREE.BufferGeometry[] = [];
    addLimb(kneeParts, 0.08, 0.065, 0.37, 6, C.clothDark, 0, -0.2, 0, 0, 0, 0, 0.82);
    addTaperedBox(kneeParts, 0.15, 0.12, 0.26, 0.17, 0.14, C.leather, 0, -0.24, 0.005);
    addPlate(kneeParts, 0.15, 0.12, 0.03, C.steelDark, 0, 0.0, 0.08, -0.2, 0, 0);
    addTaperedBox(kneeParts, 0.13, 0.11, 0.12, 0.035, 0.03, C.steel, 0, -0.02, 0.1, -0.18, 0, 0);
    addColoredBox(kneeParts, 0.15, 0.035, 0.18, C.leatherDark, 0, -0.17, 0.01);
    addColoredBox(kneeParts, 0.14, 0.035, 0.17, C.leather, 0, -0.32, 0.01);
    addRivet(kneeParts, 0, -0.02, 0.16, 0.012, C.brass);
    addMesh(knee, mergeColored(kneeParts));

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.38, 0);
    knee.add(ankle);

    const footParts: THREE.BufferGeometry[] = [];
    addTaperedBox(footParts, 0.14, 0.16, 0.09, 0.19, 0.22, C.leatherDark, 0, -0.02, 0.03);
    addColoredBox(footParts, 0.16, 0.07, 0.28, C.leather, 0, -0.065, 0.08, 0.02, 0, 0);
    addColoredBox(footParts, 0.18, 0.035, 0.3, C.leatherDark, 0, -0.1, 0.09);
    addColoredBox(footParts, 0.13, 0.05, 0.1, C.steelDark, 0, -0.03, 0.2, -0.15, 0, 0);
    addColoredBox(footParts, 0.13, 0.06, 0.14, C.steelDark, 0, 0.04, -0.02);
    addRivet(footParts, side * 0.045, -0.01, 0.19, 0.01, C.brass);
    addMesh(ankle, mergeColored(footParts));

    return { thigh, knee, ankle };
  }
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // ------------------------------------------------------------------
  // Short torn mantle on the back
  // ------------------------------------------------------------------
  const cape = new THREE.Group();
  cape.position.set(0, 0.34, -0.19);
  chest.add(cape);
  const capeParts: THREE.BufferGeometry[] = [];
  // A split, tattered half-mantle. It breaks the boxy back silhouette without
  // burying the armour completely.
  addTaperedBox(capeParts, 0.56, 0.5, 0.28, 0.03, 0.025, C.cape, 0, -0.12, -0.02, 0.08, 0, 0);
  addTaperedBox(capeParts, 0.25, 0.2, 0.48, 0.025, 0.02, 0x29241f, -0.13, -0.47, -0.08, 0.18, 0, 0.06);
  addTaperedBox(capeParts, 0.22, 0.17, 0.43, 0.025, 0.02, 0x29241f, 0.14, -0.45, -0.075, 0.15, 0, -0.06);
  addTaperedBox(capeParts, 0.11, 0.06, 0.25, 0.018, 0.015, C.cape, -0.03, -0.78, -0.12, 0.22, 0, 0.08);
  addTaperedBox(capeParts, 0.1, 0.05, 0.2, 0.018, 0.015, C.cape, 0.09, -0.74, -0.11, 0.16, 0, -0.1);
  addColoredBox(capeParts, 0.32, 0.025, 0.03, 0x5e4b38, 0, 0.015, -0.02);
  addColoredBox(capeParts, 0.045, 0.045, 0.035, C.brass, -0.2, 0.015, -0.02);
  addColoredBox(capeParts, 0.045, 0.045, 0.035, C.brass, 0.2, 0.015, -0.02);
  addMesh(cape, mergeColored(capeParts));

  // ------------------------------------------------------------------
  // Sword socket and the two-handed greatsword
  // ------------------------------------------------------------------
  const weaponSocket = new THREE.Group();
  weaponSocket.name = 'WeaponSocket';
  chest.add(weaponSocket);
  const attachmentBack = new THREE.Group();
  attachmentBack.name = 'BackAttachment';
  attachmentBack.position.set(0, 0.18, -0.22);
  chest.add(attachmentBack);

  const swordModel = createGoldenAgeGreatsword();
  weaponSocket.add(swordModel.group);
  weaponSocket.position.set(0, -0.12, 0.33);
  weaponSocket.rotation.set(1.0, -0.2, -0.15);

  return {
    root,
    hips,
    spine,
    chest,
    neck,
    head,
    shoulderL: leftArm.shoulder,
    shoulderR: rightArm.shoulder,
    elbowL: leftArm.elbow,
    elbowR: rightArm.elbow,
    wristL: leftArm.wrist,
    wristR: rightArm.wrist,
    handL: leftArm.hand,
    handR: rightArm.hand,
    legL: leftLeg.thigh,
    legR: rightLeg.thigh,
    kneeL: leftLeg.knee,
    kneeR: rightLeg.knee,
    ankleL: leftLeg.ankle,
    ankleR: rightLeg.ankle,
    pauldronL,
    pauldronR,
    cape,
    weaponSocket,
    attachmentBack,
    sword: swordModel.group,
    gripMain: swordModel.gripMain,
    gripOff: swordModel.gripOff,
    swordBase: swordModel.bladeBase,
    swordTip: swordModel.bladeTip,
    swordModel,
    armLengths: { upper: armUpperLength, lower: armLowerLength },
  };
}

export function buildGuts(): GutsRig {
  return createGutsModel();
}
