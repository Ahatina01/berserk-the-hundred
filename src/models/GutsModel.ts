import * as THREE from 'three';
import { createGoldenAgeGreatsword, type GreatswordModel } from './WeaponModels';
import {
  createCape,
  createDome,
  createHairLock,
  createLoft,
  createShell,
  mergeCharacterParts,
  type LoftRing,
} from './CharacterGeometry';
import {
  createBladeTexture,
  createClothTexture,
  createFaceTexture,
  createHairTexture,
  createLeatherTexture,
  createSkinTexture,
  createSteelTexture,
} from './CharacterTextures';

const C = {
  skin: 0xb98967,
  skinShadow: 0x8d5e46,
  steel: 0x9197a2,
  steelDark: 0x59646e,
  steelLight: 0xc3ced6,
  brass: 0xb08d50,
  leather: 0x61422b,
  leatherDark: 0x362418,
  leatherLight: 0x7d5a3b,
  cloth: 0x616270,
  clothDark: 0x555662,
  clothAlt: 0x60615b,
  cape: 0x70332d,
  wrap: 0xc3a484,
  hair: 0x181512,
  mouth: 0x4b2c23,
  scar: 0xd7a184,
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
  legLengths: { upper: number; lower: number };
  handOffset: number;
}

interface Materials {
  skin: THREE.MeshLambertMaterial;
  face: THREE.MeshLambertMaterial;
  armor: THREE.MeshPhongMaterial;
  leather: THREE.MeshLambertMaterial;
  cloth: THREE.MeshLambertMaterial;
  hair: THREE.MeshLambertMaterial;
  cape: THREE.MeshLambertMaterial;
}

let cachedMaterials: Materials | null = null;
let cachedBlade: THREE.MeshPhongMaterial | null = null;
let cachedNostril: THREE.MeshBasicMaterial | null = null;

function getMaterials(): Materials {
  if (cachedMaterials) return cachedMaterials;
  const skin = new THREE.MeshLambertMaterial({ map: createSkinTexture(), flatShading: true });
  const face = new THREE.MeshLambertMaterial({
    map: createFaceTexture(),
    flatShading: true,
    emissive: 0x2a1812,
    emissiveIntensity: 0.32,
  });
  const armor = new THREE.MeshPhongMaterial({
    map: createSteelTexture(),
    vertexColors: true,
    flatShading: true,
    shininess: 22,
    specular: 0x46525c,
  });
  const leather = new THREE.MeshLambertMaterial({ map: createLeatherTexture(), vertexColors: true, flatShading: true });
  const cloth = new THREE.MeshLambertMaterial({ map: createClothTexture(), vertexColors: true, flatShading: true });
  const hair = new THREE.MeshLambertMaterial({ map: createHairTexture(), vertexColors: true, flatShading: true });
  const cape = new THREE.MeshLambertMaterial({
    map: createClothTexture(),
    vertexColors: true,
    flatShading: true,
    side: THREE.DoubleSide,
  });
  cachedMaterials = { skin, face, armor, leather, cloth, hair, cape };
  return cachedMaterials;
}

function getBladeMaterial(): THREE.MeshPhongMaterial {
  if (cachedBlade) return cachedBlade;
  cachedBlade = new THREE.MeshPhongMaterial({
    map: createBladeTexture(),
    vertexColors: true,
    flatShading: true,
    shininess: 34,
    specular: 0x65727c,
  });
  return cachedBlade;
}

function attach(parent: THREE.Object3D, parts: THREE.BufferGeometry[], material: THREE.Material): THREE.Mesh | null {
  if (parts.length === 0) return null;
  const mesh = new THREE.Mesh(mergeCharacterParts(parts), material);
  mesh.castShadow = false;
  mesh.frustumCulled = true;
  parent.add(mesh);
  return mesh;
}

function tuneRing(ring: LoftRing): LoftRing {
  return { square: 0.55, ...ring };
}

function createHeadSolid(): THREE.BufferGeometry {
  const rings = [
    { y: -0.07, width: 0.073, depth: 0.091, center: 0.056, flatness: 0.66 },
    { y: -0.048, width: 0.130, depth: 0.124, center: 0.058, flatness: 0.55 },
    { y: -0.016, width: 0.172, depth: 0.150, center: 0.046, flatness: 0.55 },
    { y: 0.032, width: 0.169, depth: 0.159, center: 0.043, flatness: 0.74 },
    { y: 0.074, width: 0.191, depth: 0.183, center: 0.035, flatness: 0.72 },
    { y: 0.102, width: 0.18, depth: 0.178, center: 0.034, flatness: 0.84 },
    { y: 0.137, width: 0.188, depth: 0.197, center: 0.031, flatness: 0.73 },
    { y: 0.185, width: 0.175, depth: 0.193, center: 0.021, flatness: 0.8 },
    { y: 0.225, width: 0.135, depth: 0.157, center: 0.014, flatness: 0.94 },
    { y: 0.248, width: 0.062, depth: 0.089, center: 0.007, flatness: 1 },
  ];
  const segments = 20;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    for (let s = 0; s < segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const side = Math.sin(a);
      const forward = Math.cos(a);
      const x = Math.sign(side) * Math.abs(side) ** ring.flatness * ring.width * 0.5;
      const z = Math.sign(forward) * Math.abs(forward) ** ring.flatness * ring.depth * 0.5 + ring.center;
      positions.push(x, ring.y, z);
      const front = Math.max(0, forward);
      const faceU = 0.5 + x / 0.28;
      const sideU = side < 0 ? 0.06 : 0.94;
      const u = THREE.MathUtils.lerp(sideU, faceU, Math.min(1, front * 2.4));
      const v = THREE.MathUtils.clamp((ring.y + 0.09) / 0.338, 0.015, 0.985);
      uvs.push(u, v);
      colors.push(1, 1, 1);
    }
  }
  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < segments; s++) {
      const next = (s + 1) % segments;
      const a = r * segments + s;
      const b = r * segments + next;
      const c = (r + 1) * segments + s;
      const d = (r + 1) * segments + next;
      indices.push(a, b, c, b, d, c);
    }
  }
  // Caps.
  const bottom = positions.length / 3;
  positions.push(0, rings[0].y, rings[0].center);
  colors.push(1, 1, 1);
  uvs.push(0.5, 0.02);
  for (let s = 0; s < segments; s++) indices.push(bottom, (s + 1) % segments, s);
  const topBase = (rings.length - 1) * segments;
  const top = positions.length / 3;
  positions.push(0, rings[rings.length - 1].y, rings[rings.length - 1].center);
  colors.push(1, 1, 1);
  uvs.push(0.5, 0.98);
  for (let s = 0; s < segments; s++) indices.push(top, topBase + s, topBase + ((s + 1) % segments));

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createNose(parts: THREE.BufferGeometry[]): void {
  // Bridge, tip, wings and nostril shadows are a single faceted nose mass.
  const positions = new Float32Array([
    0, 0.135, 0.132,
    -0.024, 0.1, 0.146,
    0.024, 0.1, 0.146,
    0, 0.068, 0.155,
    -0.033, 0.061, 0.143,
    0.033, 0.061, 0.143,
    -0.018, 0.078, 0.141,
    0.018, 0.078, 0.141,
    -0.033, 0.061, 0.135,
    0.033, 0.061, 0.135,
  ]);
  const indices = [
    0, 1, 2, 1, 3, 2, 2, 3, 5, 1, 4, 3, 0, 6, 1, 6, 4, 1, 0, 2, 7, 2, 5, 7,
    6, 7, 4, 7, 5, 4, 4, 7, 8, 7, 9, 5,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(positions.length).fill(1), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((positions.length / 3) * 2).fill(0.5), 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  parts.push(geo);
}

function createEar(side: number, parts: THREE.BufferGeometry[]): void {
  const geo = createDome(0.037, 0.072, 0.028, 6, 3, C.skinShadow, 0.18);
  geo.rotateZ(side * 0.12);
  geo.rotateY(side * -0.16);
  geo.translate(side * 0.094, 0.035, 0.005);
  parts.push(geo);
}

function createFist(side: number, materialParts: THREE.BufferGeometry[][]): void {
  const leatherParts = materialParts[0];
  const armorParts = materialParts[1];
  // Palm mass, sitting behind the grip.
  const palm = createLoft(
    [
      tuneRing({ y: -0.052, width: 0.072, depth: 0.05, z: -0.028 }),
      tuneRing({ y: 0.0, width: 0.092, depth: 0.06, z: -0.03 }),
      tuneRing({ y: 0.048, width: 0.088, depth: 0.058, z: -0.026 }),
      tuneRing({ y: 0.068, width: 0.065, depth: 0.045, z: -0.02 }),
    ],
    { color: C.leatherDark, segments: 7, uvScale: [1, 1] },
  );
  leatherParts.push(palm);
  // Cuff around the wrist.
  const cuff = createLoft(
    [
      tuneRing({ y: -0.085, width: 0.11, depth: 0.095 }),
      tuneRing({ y: -0.04, width: 0.105, depth: 0.09 }),
      tuneRing({ y: 0.0, width: 0.092, depth: 0.08 }),
    ],
    { color: C.leather, segments: 8, capTop: false, capBottom: false, uvScale: [2, 1] },
  );
  leatherParts.push(cuff);
  // Four curled fingers wrapping the handle (torus arcs read as a real fist).
  for (let i = 0; i < 4; i++) {
    const finger = new THREE.TorusGeometry(0.043 + i * 0.0015, 0.0105, 4, 7, Math.PI * 1.05);
    finger.rotateX(Math.PI * 0.5);
    finger.rotateY(-Math.PI * 0.52);
    finger.translate(side * 0.003, 0.047 - i * 0.026, 0.013);
    const colors = new Float32Array(finger.getAttribute('position').count * 3);
    const c = new THREE.Color(i % 2 === 0 ? 0x6b4a32 : 0x5a3c28);
    for (let v = 0; v < colors.length; v += 3) {
      colors[v] = c.r;
      colors[v + 1] = c.g;
      colors[v + 2] = c.b;
    }
    finger.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    leatherParts.push(finger);
  }
  // Thumb across the front of the grip.
  const thumb = new THREE.CylinderGeometry(0.014, 0.011, 0.065, 5);
  thumb.rotateZ(Math.PI * 0.5);
  thumb.rotateY(side * 0.4);
  thumb.translate(side * -0.012, 0.018, 0.052);
  const thumbColors = new Float32Array(thumb.getAttribute('position').count * 3);
  const tc = new THREE.Color(0x6f4d34);
  for (let v = 0; v < thumbColors.length; v += 3) {
    thumbColors[v] = tc.r;
    thumbColors[v + 1] = tc.g;
    thumbColors[v + 2] = tc.b;
  }
  thumb.setAttribute('color', new THREE.BufferAttribute(thumbColors, 3));
  leatherParts.push(thumb);
  // Knuckle plate on the back of the glove.
  const plate = createDome(0.075, 0.028, 0.055, 6, 2, C.steelDark, 0.16);
  plate.rotateX(-Math.PI * 0.45);
  plate.translate(0, 0.035, -0.055);
  armorParts.push(plate);
}

function createBootParts(side: number): { leather: THREE.BufferGeometry[]; armor: THREE.BufferGeometry[] } {
  const leather: THREE.BufferGeometry[] = [];
  const armor: THREE.BufferGeometry[] = [];
  // Ankle / heel mass.
  const ankle = createLoft(
    [
      tuneRing({ y: -0.16, width: 0.175, depth: 0.215, z: 0.03 }),
      tuneRing({ y: -0.11, width: 0.165, depth: 0.195, z: 0.025 }),
      tuneRing({ y: -0.04, width: 0.145, depth: 0.155, z: 0.0 }),
      tuneRing({ y: 0.02, width: 0.133, depth: 0.145, z: -0.005 }),
    ],
    { color: C.leatherDark, segments: 8, uvScale: [1, 1] },
  );
  leather.push(ankle);
  // Foot sole and toe box, built from sections along Z.
  const sections = [
    { z: -0.11, y: -0.155, w: 0.135, h: 0.065 },
    { z: -0.04, y: -0.165, w: 0.15, h: 0.075 },
    { z: 0.06, y: -0.16, w: 0.16, h: 0.085 },
    { z: 0.16, y: -0.145, w: 0.145, h: 0.075 },
    { z: 0.23, y: -0.12, w: 0.11, h: 0.055 },
  ];
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < sections.length; i++) {
    const s = sections[i];
    const corners = [
      [-s.w * 0.5, s.y, s.z],
      [s.w * 0.5, s.y, s.z],
      [s.w * 0.5, s.y + s.h, s.z],
      [-s.w * 0.5, s.y + s.h, s.z],
    ];
    for (let j = 0; j < 4; j++) {
      positions.push(corners[j][0], corners[j][1], corners[j][2]);
      const c = new THREE.Color(j < 2 ? C.leatherDark : C.leather);
      colors.push(c.r, c.g, c.b);
      uvs.push(j / 3, i / (sections.length - 1));
    }
  }
  for (let i = 0; i < sections.length - 1; i++) {
    for (let j = 0; j < 4; j++) {
      const next = (j + 1) % 4;
      const a = i * 4 + j;
      const b = i * 4 + next;
      const c = (i + 1) * 4 + j;
      const d = (i + 1) * 4 + next;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  leather.push(geo);
  // Toe cap and shin plate.
  const toe = createDome(0.15, 0.07, 0.16, 6, 3, C.steelDark, 0.2);
  toe.rotateX(-Math.PI * 0.5);
  toe.translate(0, -0.09, 0.14);
  armor.push(toe);
  const shinPlate = createShell(
    [
      tuneRing({ y: -0.24, width: 0.14, depth: 0.13, z: 0.02 }),
      tuneRing({ y: -0.08, width: 0.16, depth: 0.15, z: 0.01 }),
      tuneRing({ y: 0.05, width: 0.15, depth: 0.14, z: 0.0 }),
    ],
    Math.PI * 0.22,
    Math.PI * 0.78,
    0.012,
    { color: C.steelDark, segments: 6, uvScale: [1, 1] },
  );
  armor.push(shinPlate);
  // Strap across the instep.
  const strap = createLoft(
    [
      tuneRing({ y: -0.1, width: 0.17, depth: 0.23, z: 0.03 }),
      tuneRing({ y: -0.06, width: 0.17, depth: 0.23, z: 0.03 }),
    ],
    { color: C.leather, segments: 8, capTop: false, capBottom: false, uvScale: [2, 1] },
  );
  leather.push(strap);
  if (side > 0) {
    const buckle = new THREE.CylinderGeometry(0.018, 0.018, 0.012, 6);
    buckle.rotateX(Math.PI * 0.5);
    buckle.translate(0.085, -0.03, 0.12);
    const bc = new Float32Array(buckle.getAttribute('position').count * 3);
    const bcol = new THREE.Color(C.brass);
    for (let v = 0; v < bc.length; v += 3) {
      bc[v] = bcol.r;
      bc[v + 1] = bcol.g;
      bc[v + 2] = bcol.b;
    }
    buckle.setAttribute('color', new THREE.BufferAttribute(bc, 3));
    armor.push(buckle);
  }
  return { leather, armor };
}

export function createGutsModel(): GutsRig {
  const materials = getMaterials();
  const root = new THREE.Group();
  root.name = 'Guts';
  root.position.y = 0.05;

  const hips = new THREE.Group();
  hips.position.set(0, 1.245, 0);
  root.add(hips);

  // ------------------------------------------------------------------
  // Pelvis, belt and tassets
  // ------------------------------------------------------------------
  const hipCloth: THREE.BufferGeometry[] = [];
  const hipLeather: THREE.BufferGeometry[] = [];
  const hipArmor: THREE.BufferGeometry[] = [];
  hipCloth.push(
    createLoft(
      [
        tuneRing({ y: -0.14, width: 0.31, depth: 0.24, z: 0 }),
        tuneRing({ y: -0.02, width: 0.34, depth: 0.26, z: 0 }),
        tuneRing({ y: 0.09, width: 0.35, depth: 0.265, z: 0 }),
      ],
      { color: C.clothDark, segments: 12, uvScale: [2, 1] },
    ),
  );
  // Thick waist belt.
  hipLeather.push(
    createLoft(
      [
        tuneRing({ y: 0.055, width: 0.375, depth: 0.29 }),
        tuneRing({ y: 0.115, width: 0.38, depth: 0.295 }),
      ],
      { color: C.leather, segments: 12, capTop: false, capBottom: false, uvScale: [3, 1] },
    ),
  );
  for (const side of [-1, 1] as const) {
    const tasset = createShell(
      [
        tuneRing({ y: 0.02, width: 0.36, depth: 0.29 }),
        tuneRing({ y: -0.11, width: 0.35, depth: 0.28 }),
        tuneRing({ y: -0.21, width: 0.31, depth: 0.255 }),
      ],
      Math.PI * 0.5 + side * 0.52 - 0.22,
      Math.PI * 0.5 + side * 0.52 + 0.22,
      0.012,
      { color: side < 0 ? C.steelDark : C.steel, segments: 4, uvScale: [1, 1] },
    );
    hipArmor.push(tasset);
  }
  // Central codpiece plate.
  const cod = createDome(0.16, 0.14, 0.09, 6, 3, C.steelDark, 0.16);
  cod.rotateX(Math.PI * 0.52);
  cod.translate(0, -0.055, 0.135);
  hipArmor.push(cod);
  // Small brass buckle.
  const buckle = new THREE.CylinderGeometry(0.045, 0.045, 0.018, 8);
  buckle.rotateX(Math.PI * 0.5);
  buckle.translate(0, 0.085, 0.165);
  const buckleColors = new Float32Array(buckle.getAttribute('position').count * 3);
  const bc = new THREE.Color(C.brass);
  for (let v = 0; v < buckleColors.length; v += 3) {
    buckleColors[v] = bc.r;
    buckleColors[v + 1] = bc.g;
    buckleColors[v + 2] = bc.b;
  }
  buckle.setAttribute('color', new THREE.BufferAttribute(buckleColors, 3));
  hipArmor.push(buckle);

  attach(hips, hipCloth, materials.cloth);
  attach(hips, hipLeather, materials.leather);
  attach(hips, hipArmor, materials.armor);

  // ------------------------------------------------------------------
  // Spine and abdomen
  // ------------------------------------------------------------------
  const spine = new THREE.Group();
  spine.position.set(0, 0.065, 0);
  hips.add(spine);
  const abdomenCloth: THREE.BufferGeometry[] = [];
  const abdomenArmor: THREE.BufferGeometry[] = [];
  const abdomenLeather: THREE.BufferGeometry[] = [];
  abdomenCloth.push(
    createLoft(
      [
        tuneRing({ y: -0.02, width: 0.3, depth: 0.22, z: 0 }),
        tuneRing({ y: 0.09, width: 0.325, depth: 0.235, z: 0 }),
        tuneRing({ y: 0.19, width: 0.35, depth: 0.245, z: 0 }),
      ],
      { color: C.cloth, segments: 12, uvScale: [2, 1] },
    ),
  );
  // Overlapping abdominal lames, curved around the belly.
  for (let i = 0; i < 3; i++) {
    const width = 0.29 - i * 0.018;
    abdomenArmor.push(
      createShell(
        [
          tuneRing({ y: 0.02 + i * 0.052, width, depth: 0.225, z: 0 }),
          tuneRing({ y: 0.062 + i * 0.052, width: width - 0.008, depth: 0.23, z: 0 }),
        ],
        Math.PI * 0.5 - 0.95,
        Math.PI * 0.5 + 0.95,
        0.01,
        { color: i === 0 ? C.steelDark : C.steel, segments: 9, uvScale: [2, 1] },
      ),
    );
  }
  abdomenLeather.push(
    createLoft(
      [
        tuneRing({ y: -0.005, width: 0.325, depth: 0.25 }),
        tuneRing({ y: 0.04, width: 0.32, depth: 0.248 }),
      ],
      { color: C.leatherDark, segments: 12, capTop: false, capBottom: false, uvScale: [3, 1] },
    ),
  );
  for (const part of [...abdomenCloth, ...abdomenArmor, ...abdomenLeather]) part.scale(1.05, 1.27, 1.05);
  attach(spine, abdomenCloth, materials.cloth);
  attach(spine, abdomenArmor, materials.armor);
  attach(spine, abdomenLeather, materials.leather);

  // ------------------------------------------------------------------
  // Chest and armour
  // ------------------------------------------------------------------
  const chest = new THREE.Group();
  chest.position.set(0, 0.23, 0);
  spine.add(chest);
  const chestCloth: THREE.BufferGeometry[] = [];
  const chestArmor: THREE.BufferGeometry[] = [];
  const chestLeather: THREE.BufferGeometry[] = [];
  chestCloth.push(
    createLoft(
      [
        tuneRing({ y: -0.03, width: 0.33, depth: 0.24, z: 0 }),
        tuneRing({ y: 0.1, width: 0.4, depth: 0.26, z: 0 }),
        tuneRing({ y: 0.23, width: 0.43, depth: 0.265, z: 0 }),
        tuneRing({ y: 0.32, width: 0.37, depth: 0.235, z: 0 }),
      ],
      { color: C.cloth, segments: 12, uvScale: [2, 1], shade: 0.08 },
    ),
  );
  // Front breastplate: a real curved shell with a rim.
  chestArmor.push(
    createShell(
      [
        tuneRing({ y: 0.0, width: 0.35, depth: 0.25, z: 0 }),
        tuneRing({ y: 0.09, width: 0.41, depth: 0.275, z: 0 }),
        tuneRing({ y: 0.2, width: 0.44, depth: 0.28, z: 0 }),
        tuneRing({ y: 0.305, width: 0.39, depth: 0.25, z: 0 }),
        tuneRing({ y: 0.345, width: 0.32, depth: 0.22, z: 0 }),
      ],
      Math.PI * 0.5 - 1.18,
      Math.PI * 0.5 + 1.18,
      0.018,
      { color: C.steel, segments: 12, uvScale: [2, 1], shade: 0.14 },
    ),
  );
  // Back plate, slightly narrower.
  chestArmor.push(
    createShell(
      [
        tuneRing({ y: 0.02, width: 0.34, depth: 0.24, z: 0 }),
        tuneRing({ y: 0.12, width: 0.39, depth: 0.26, z: 0 }),
        tuneRing({ y: 0.26, width: 0.4, depth: 0.255, z: 0 }),
        tuneRing({ y: 0.33, width: 0.3, depth: 0.21, z: 0 }),
      ],
      -Math.PI * 0.5 - 1.08,
      -Math.PI * 0.5 + 1.08,
      0.014,
      { color: C.steelDark, segments: 10, uvScale: [2, 1], shade: 0.1 },
    ),
  );
  // Raised central plastron catches a hard highlight and breaks the cuirass
  // into readable planes instead of one dark slab.
  chestArmor.push(
    createShell(
      [
        tuneRing({ y: 0.055, width: 0.27, depth: 0.278, z: 0.012 }),
        tuneRing({ y: 0.14, width: 0.31, depth: 0.292, z: 0.012 }),
        tuneRing({ y: 0.235, width: 0.3, depth: 0.285, z: 0.012 }),
        tuneRing({ y: 0.305, width: 0.23, depth: 0.258, z: 0.012 }),
      ],
      Math.PI * 0.5 - 0.62,
      Math.PI * 0.5 + 0.62,
      0.007,
      { color: C.steelLight, segments: 8, uvScale: [1.5, 1], shade: 0.2 },
    ),
  );
  // Raised chest ridge and brass rivets along the collar.
  chestArmor.push(
    createShell(
      [
        tuneRing({ y: 0.21, width: 0.12, depth: 0.304, z: 0.012 }),
        tuneRing({ y: 0.3, width: 0.1, depth: 0.29, z: 0.012 }),
      ],
      Math.PI * 0.5 - 0.18,
      Math.PI * 0.5 + 0.18,
      0.006,
      { color: C.steelDark, segments: 3, uvScale: [1, 1] },
    ),
  );
  // Gorget / high collar.
  chestArmor.push(
    createLoft(
      [
        tuneRing({ y: 0.33, width: 0.25, depth: 0.2, z: 0.0 }),
        tuneRing({ y: 0.39, width: 0.21, depth: 0.175, z: 0.0 }),
        tuneRing({ y: 0.415, width: 0.24, depth: 0.195, z: 0.0 }),
      ],
      { color: C.steelDark, segments: 10, capTop: false, capBottom: false, uvScale: [3, 1] },
    ),
  );
  // Leather harness crossing the breastplate.
  const strapPath = [
    new THREE.Vector3(-0.16, 0.34, 0.19),
    new THREE.Vector3(-0.08, 0.25, 0.26),
    new THREE.Vector3(0.02, 0.15, 0.29),
    new THREE.Vector3(0.12, 0.06, 0.25),
  ];
  const strap = createHairLock(strapPath, [0.06, 0.06, 0.055, 0.045], 0.012, C.leatherDark, new THREE.Vector3(0, 0.18, 0), 0.08);
  chestLeather.push(strap);
  const strap2 = createHairLock(
    [
      new THREE.Vector3(0.17, 0.33, 0.17),
      new THREE.Vector3(0.11, 0.22, 0.25),
      new THREE.Vector3(0.04, 0.12, 0.28),
      new THREE.Vector3(-0.02, 0.04, 0.24),
    ],
    [0.045, 0.045, 0.04, 0.032],
    0.011,
    C.leather,
    new THREE.Vector3(0, 0.18, 0),
    0.08,
  );
  chestLeather.push(strap2);
  // Collar studs.
  for (let i = 0; i < 5; i++) {
    const stud = new THREE.CylinderGeometry(0.012, 0.012, 0.012, 5);
    stud.rotateX(Math.PI * 0.5);
    const a = Math.PI * 0.5 - 0.8 + i * 0.4;
    stud.translate(Math.cos(a) * 0.19, 0.345, Math.sin(a) * 0.155);
    const colors = new Float32Array(stud.getAttribute('position').count * 3);
    const sc = new THREE.Color(C.brass);
    for (let v = 0; v < colors.length; v += 3) {
      colors[v] = sc.r;
      colors[v + 1] = sc.g;
      colors[v + 2] = sc.b;
    }
    stud.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    chestArmor.push(stud);
  }
  for (const part of [...chestCloth, ...chestArmor, ...chestLeather]) {
    part.scale(1.40, 1.14, 1.28);
  }
  attach(chest, chestCloth, materials.cloth);
  attach(chest, chestArmor, materials.armor);
  attach(chest, chestLeather, materials.leather);

  // ------------------------------------------------------------------
  // Neck and head
  // ------------------------------------------------------------------
  const neck = new THREE.Group();
  neck.position.set(0, 0.413, 0);
  chest.add(neck);
  const neckSkin: THREE.BufferGeometry[] = [];
  const neckLeather: THREE.BufferGeometry[] = [];
  neckSkin.push(
    createLoft(
      [
        tuneRing({ y: -0.02, width: 0.15, depth: 0.135, z: 0 }),
        tuneRing({ y: 0.07, width: 0.124, depth: 0.116, z: 0.005 }),
      ],
      { color: C.skinShadow, segments: 8, uvScale: [1, 1] },
    ),
  );
  neckLeather.push(
    createLoft(
      [
        tuneRing({ y: -0.045, width: 0.18, depth: 0.17, z: 0 }),
        tuneRing({ y: 0.005, width: 0.16, depth: 0.15, z: 0 }),
      ],
      { color: C.leatherDark, segments: 10, capTop: false, capBottom: false, uvScale: [2, 1] },
    ),
  );
  for (const part of [...neckSkin, ...neckLeather]) part.scale(1.22, 1.22, 1.15);
  attach(neck, neckSkin, materials.skin);
  attach(neck, neckLeather, materials.leather);

  const head = new THREE.Group();
  head.position.set(0, 0.095, 0);
  neck.add(head);
  const headMesh = new THREE.Mesh(createHeadSolid(), materials.face);
  headMesh.name = 'HeadSkin';
  headMesh.castShadow = false;
  head.add(headMesh);
  const noseParts: THREE.BufferGeometry[] = [];
  createNose(noseParts);
  const noseMesh = new THREE.Mesh(mergeCharacterParts(noseParts), materials.skin);
  head.add(noseMesh);
  const earParts: THREE.BufferGeometry[] = [];
  createEar(-1, earParts);
  createEar(1, earParts);
  const earMesh = new THREE.Mesh(mergeCharacterParts(earParts), materials.skin);
  head.add(earMesh);
  // Nostrils and the shadow under the nose tip break up the low-poly wedge.
  cachedNostril ??= new THREE.MeshBasicMaterial({ color: 0x3a221a });
  const nostrilMat = cachedNostril;
  for (const side of [-1, 1]) {
    const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.009, 5, 3), nostrilMat);
    nostril.scale.set(1.25, 0.6, 0.7);
    nostril.position.set(side * 0.022, 0.057, 0.15);
    head.add(nostril);
  }
  // The crown and sides share one silhouette. Broad tapered ridges sit
  // inside the crown volume before fanning out into a short swept fringe.
  const hairParts: THREE.BufferGeometry[] = [];
  const cap = createDome(0.224, 0.13, 0.242, 16, 5, C.hair, 0.18);
  cap.translate(0, 0.155, 0.002);
  hairParts.push(cap);
  const nape = createDome(0.204, 0.118, 0.095, 12, 4, C.hair, 0.11);
  nape.rotateX(-Math.PI / 2);
  nape.translate(0, 0.15, -0.061);
  hairParts.push(nape);
  const center = new THREE.Vector3(0, 0.14, 0);
  const crown = [
    [[-0.085, 0.18, 0.085], [-0.093, 0.232, 0.087], [-0.121, 0.249, 0.064]],
    [[-0.06, 0.21, 0.107], [-0.067, 0.27, 0.061], [-0.094, 0.293, -0.008]],
    [[-0.02, 0.22, 0.114], [-0.018, 0.287, 0.07], [-0.032, 0.321, -0.03]],
    [[0.027, 0.211, 0.107], [0.042, 0.283, 0.048], [0.058, 0.309, -0.054]],
    [[0.066, 0.188, 0.096], [0.084, 0.251, 0.028], [0.11, 0.284, -0.058]],
    [[0.093, 0.164, 0.062], [0.111, 0.211, 0.007], [0.126, 0.23, -0.055]],
    [[-0.036, 0.222, 0.107], [-0.054, 0.179, 0.124], [-0.08, 0.152, 0.113]],
    [[0.018, 0.221, 0.111], [0.004, 0.192, 0.134], [-0.016, 0.143, 0.133]],
    [[0.043, 0.235, 0.102], [0.041, 0.177, 0.137], [0.032, 0.146, 0.128]],
    [[-0.032, 0.242, 0.105], [-0.041, 0.176, 0.139], [-0.056, 0.149, 0.125]],
    [[0.092, 0.195, 0.054], [0.106, 0.122, 0.055], [0.098, 0.08, 0.044]],
    [[-0.092, 0.195, 0.052], [-0.106, 0.124, 0.053], [-0.098, 0.091, 0.046]],
  ];
  for (const [i, ridge] of crown.entries()) {
    hairParts.push(createHairLock(
      ridge.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
      [0.063, 0.046, 0.006],
      0.023,
      i % 3 === 0 ? 0x211d1a : C.hair,
      center,
      0.17,
    ));
  }
  const hairMesh = attach(head, hairParts, materials.hair);
  if (hairMesh) hairMesh.name = 'Hair';

  // ------------------------------------------------------------------
  // Arms
  // ------------------------------------------------------------------
  const armUpperLength = 0.445;
  const armLowerLength = 0.405;

  function buildArm(side: -1 | 1): {
    shoulder: THREE.Group;
    elbow: THREE.Group;
    wrist: THREE.Group;
    hand: THREE.Group;
  } {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.385, 0.342, 0);
    chest.add(shoulder);

    const upperSkin: THREE.BufferGeometry[] = [];
    const upperLeather: THREE.BufferGeometry[] = [];
    upperSkin.push(
      createLoft(
        [
          tuneRing({ y: 0.045, width: 0.124, depth: 0.137, z: -0.013 }),
          tuneRing({ y: -0.048, width: 0.183, depth: 0.185, z: -0.018, x: side * 0.013 }),
          tuneRing({ y: -0.117, width: 0.17, depth: 0.193, z: 0.012, x: side * 0.014 }),
          tuneRing({ y: -0.185, width: 0.153, depth: 0.178, z: 0.016, x: side * 0.008 }),
          tuneRing({ y: -0.235, width: 0.151, depth: 0.145, z: 0.004 }),
          tuneRing({ y: -0.3, width: 0.11, depth: 0.11, z: 0 }),
          tuneRing({ y: -0.35, width: 0.095, depth: 0.095, z: 0 }),
        ],
        { color: C.skin, segments: 8, uvScale: [1, 1], shade: 0.12 },
      ),
    );
    // Leather armband around the bicep.
    upperLeather.push(
      createLoft(
        [
          tuneRing({ y: -0.135, width: 0.17, depth: 0.16 }),
          tuneRing({ y: -0.09, width: 0.17, depth: 0.16 }),
        ],
        { color: C.leatherDark, segments: 8, capTop: false, capBottom: false, uvScale: [2, 1] },
      ),
    );
    for (const part of [...upperSkin, ...upperLeather]) {
      part.scale(1.40, armUpperLength / 0.34, 1.36);
    }
    attach(shoulder, upperSkin, materials.skin);
    attach(shoulder, upperLeather, materials.leather);

    const elbow = new THREE.Group();
    elbow.position.set(side * 0.005, -armUpperLength, 0);
    shoulder.add(elbow);

    const lowerSkin: THREE.BufferGeometry[] = [];
    const lowerLeather: THREE.BufferGeometry[] = [];
    const lowerArmor: THREE.BufferGeometry[] = [];
    const wraps: THREE.BufferGeometry[] = [];
    lowerSkin.push(
      createLoft(
        [
          tuneRing({ y: 0.01, width: 0.095, depth: 0.095 }),
          tuneRing({ y: -0.1, width: 0.115, depth: 0.11 }),
          tuneRing({ y: -0.21, width: 0.085, depth: 0.085 }),
          tuneRing({ y: -0.3, width: 0.072, depth: 0.072 }),
        ],
        { color: C.skinShadow, segments: 8, uvScale: [1, 1], shade: 0.08 },
      ),
    );
    // Leather sleeve and steel bracer shell.
    lowerLeather.push(
      createLoft(
        [
          tuneRing({ y: -0.02, width: 0.125, depth: 0.12 }),
          tuneRing({ y: -0.11, width: 0.14, depth: 0.135 }),
          tuneRing({ y: -0.235, width: 0.118, depth: 0.115 }),
          tuneRing({ y: -0.292, width: 0.105, depth: 0.1 }),
        ],
        { color: C.leather, segments: 8, capTop: false, capBottom: false, uvScale: [2, 1] },
      ),
    );
    lowerArmor.push(
      createShell(
        [
          tuneRing({ y: -0.08, width: 0.145, depth: 0.14 }),
          tuneRing({ y: -0.18, width: 0.135, depth: 0.13 }),
          tuneRing({ y: -0.27, width: 0.115, depth: 0.11 }),
        ],
        Math.PI * 0.5 - 0.85,
        Math.PI * 0.5 + 0.85,
        0.01,
        { color: C.steelDark, segments: 7, uvScale: [2, 1], shade: 0.12 },
      ),
    );
    // Forearm strap.
    lowerLeather.push(
      createLoft(
        [
          tuneRing({ y: -0.15, width: 0.145, depth: 0.14 }),
          tuneRing({ y: -0.12, width: 0.145, depth: 0.14 }),
        ],
        { color: C.leatherDark, segments: 8, capTop: false, capBottom: false, uvScale: [2, 1] },
      ),
    );
    if (side > 0) {
      // The unarmored sword arm carries a frayed linen binding.
      for (let i = 0; i < 6; i++) {
        const y = -0.135 - i * 0.028;
        const width = 0.128 - i * 0.005;
        const band = createLoft([
          tuneRing({ y, width, depth: width * 0.96 }),
          tuneRing({ y: y - 0.032, width: width - 0.005, depth: width * 0.94 }),
        ], { color: i % 2 === 0 ? C.wrap : 0xa18467, segments: 8, capTop: false, capBottom: false });
        band.rotateZ(i % 2 === 0 ? 0.11 : -0.08);
        wraps.push(band);
      }
      lowerLeather.forEach(geo => geo.dispose());
      lowerArmor.forEach(geo => geo.dispose());
      lowerLeather.length = 0;
      lowerArmor.length = 0;
    }
    for (const part of [...lowerSkin, ...lowerLeather, ...lowerArmor, ...wraps]) {
      part.scale(1.32, armLowerLength / 0.31, 1.30);
    }
    attach(elbow, lowerSkin, materials.skin);
    attach(elbow, lowerLeather, materials.leather);
    attach(elbow, lowerArmor, materials.armor);
    attach(elbow, wraps, materials.cloth);

    const wrist = new THREE.Group();
    wrist.position.set(0, -armLowerLength, 0);
    elbow.add(wrist);
    const handLeather: THREE.BufferGeometry[] = [];
    const handArmor: THREE.BufferGeometry[] = [];
    createFist(side, [handLeather, handArmor]);
    for (const part of [...handLeather, ...handArmor]) part.scale(1.19, 1.19, 1.19);
    attach(wrist, handLeather, materials.leather);
    attach(wrist, handArmor, materials.armor);

    const hand = new THREE.Group();
    hand.name = side < 0 ? 'LeftHandAnchor' : 'RightHandAnchor';
    wrist.add(hand);
    return { shoulder, elbow, wrist, hand };
  }

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  function buildPauldron(side: -1 | 1): THREE.Group {
    const pauldron = new THREE.Group();
    pauldron.position.set(side * 0.409, 0.369, 0);
    chest.add(pauldron);
    const parts: THREE.BufferGeometry[] = [];
    const dome = createDome(0.235, 0.14, 0.25, 10, 4, C.steel, 0.18);
    dome.rotateZ(side * -0.16);
    dome.rotateX(-0.08);
    dome.translate(side * 0.015, 0.0, 0);
    parts.push(dome);
    // Two lower lames, curved around the shoulder.
    for (let i = 0; i < 2; i++) {
      const lame = createShell(
        [
          tuneRing({ y: -0.005 - i * 0.055, width: 0.235 + i * 0.012, depth: 0.245 + i * 0.01, z: 0 }),
          tuneRing({ y: -0.05 - i * 0.055, width: 0.245 + i * 0.014, depth: 0.255 + i * 0.012, z: 0 }),
        ],
        Math.PI * 0.5 - 1.15,
        Math.PI * 0.5 + 1.15,
        0.009,
        { color: i === 0 ? C.steelDark : C.steel, segments: 8, uvScale: [2, 1], shade: 0.1 },
      );
      lame.rotateZ(side * -0.18);
      lame.translate(side * 0.01, 0, 0);
      parts.push(lame);
    }
    // Brass edge trim.
    const trim = createLoft(
      [
        tuneRing({ y: -0.108, width: 0.245, depth: 0.258, z: 0 }),
        tuneRing({ y: -0.092, width: 0.248, depth: 0.26, z: 0 }),
      ],
      { color: C.brass, segments: 10, capTop: false, capBottom: false, uvScale: [3, 1] },
    );
    trim.rotateZ(side * -0.18);
    trim.translate(side * 0.012, 0, 0);
    parts.push(trim);
    const mesh = new THREE.Mesh(mergeCharacterParts(parts), materials.armor);
    mesh.castShadow = false;
    pauldron.add(mesh);
    return pauldron;
  }
  const pauldronL = buildPauldron(-1);
  const pauldronR = buildPauldron(1);

  // ------------------------------------------------------------------
  // Legs
  // ------------------------------------------------------------------
  const legUpperLength = 0.593;
  const legLowerLength = 0.478;

  function buildLeg(side: -1 | 1): {
    thigh: THREE.Group;
    knee: THREE.Group;
    ankle: THREE.Group;
  } {
    const thigh = new THREE.Group();
    thigh.position.set(side * 0.115, -0.06, 0);
    hips.add(thigh);
    const thighCloth: THREE.BufferGeometry[] = [];
    const thighLeather: THREE.BufferGeometry[] = [];
    const thighArmor: THREE.BufferGeometry[] = [];
    thighCloth.push(
      createLoft(
        [
          tuneRing({ y: 0.0, width: 0.235, depth: 0.24, z: 0 }),
          tuneRing({ y: -0.12, width: 0.25, depth: 0.255, z: 0.005 }),
          tuneRing({ y: -0.28, width: 0.21, depth: 0.22, z: 0.0 }),
          tuneRing({ y: -0.42, width: 0.172, depth: 0.185, z: 0.0 }),
          tuneRing({ y: -0.47, width: 0.16, depth: 0.17, z: 0.0 }),
        ],
        { color: C.clothDark, segments: 9, uvScale: [2, 1], shade: 0.1 },
      ),
    );
    // Leather thigh wrap and steel plate.
    thighLeather.push(
      createLoft(
        [
          tuneRing({ y: -0.32, width: 0.18, depth: 0.205 }),
          tuneRing({ y: -0.26, width: 0.182, depth: 0.207 }),
        ],
        { color: C.leather, segments: 9, capTop: false, capBottom: false, uvScale: [3, 1] },
      ),
    );
    thighArmor.push(
      createShell(
        [
          tuneRing({ y: -0.12, width: 0.19, depth: 0.2 }),
          tuneRing({ y: -0.24, width: 0.175, depth: 0.185 }),
          tuneRing({ y: -0.34, width: 0.16, depth: 0.17 }),
        ],
        Math.PI * 0.5 - 0.7,
        Math.PI * 0.5 + 0.7,
        0.01,
        { color: C.steelDark, segments: 6, uvScale: [1, 1] },
      ),
    );
    for (const part of [...thighCloth, ...thighLeather, ...thighArmor]) part.scale(1.23, legUpperLength / 0.45, 1.17);
    attach(thigh, thighCloth, materials.cloth);
    attach(thigh, thighLeather, materials.leather);
    attach(thigh, thighArmor, materials.armor);

    const knee = new THREE.Group();
    knee.position.set(0, -legUpperLength, 0);
    thigh.add(knee);
    const kneeLeather: THREE.BufferGeometry[] = [];
    const kneeArmor: THREE.BufferGeometry[] = [];
    kneeLeather.push(
      createLoft(
        [
          tuneRing({ y: 0.01, width: 0.16, depth: 0.175 }),
          tuneRing({ y: -0.09, width: 0.19, depth: 0.205 }),
          tuneRing({ y: -0.22, width: 0.16, depth: 0.175 }),
          tuneRing({ y: -0.34, width: 0.14, depth: 0.155 }),
          tuneRing({ y: -0.38, width: 0.128, depth: 0.143 }),
        ],
        { color: C.leather, segments: 9, uvScale: [2, 1], shade: 0.08 },
      ),
    );
    kneeArmor.push(
      createShell(
        [
          tuneRing({ y: -0.03, width: 0.18, depth: 0.19 }),
          tuneRing({ y: -0.12, width: 0.17, depth: 0.18 }),
        ],
        Math.PI * 0.5 - 0.75,
        Math.PI * 0.5 + 0.75,
        0.012,
        { color: C.steelDark, segments: 7, uvScale: [1, 1], shade: 0.18 },
      ),
    );
    // Glowing knee dome.
    const kneeDome = createDome(0.155, 0.09, 0.06, 7, 3, C.steel, 0.2);
    kneeDome.rotateX(Math.PI * 0.55);
    kneeDome.translate(0, -0.075, 0.105);
    kneeArmor.push(kneeDome);
    for (const part of [...kneeLeather, ...kneeArmor]) part.scale(1.16, legLowerLength / 0.36, 1.13);
    attach(knee, kneeLeather, materials.leather);
    attach(knee, kneeArmor, materials.armor);

    const ankle = new THREE.Group();
    ankle.position.set(0, -legLowerLength, 0);
    knee.add(ankle);
    const boot = createBootParts(side);
    attach(ankle, boot.leather, materials.leather);
    attach(ankle, boot.armor, materials.armor);
    return { thigh, knee, ankle };
  }
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // ------------------------------------------------------------------
  // Torn mantle
  // ------------------------------------------------------------------
  const cape = new THREE.Group();
  cape.position.set(0, 0.31, -0.155);
  chest.add(cape);
  const capeGeo = createCape(0.76, 0.79, 1.24, 12, 6, C.cape, 0.2);
  const capeMesh = new THREE.Mesh(capeGeo, materials.cape);
  capeMesh.castShadow = false;
  cape.add(capeMesh);
  const capeCollar = createLoft(
    [
      tuneRing({ y: 0.305, width: 0.79, depth: 0.46, z: 0.035 }),
      tuneRing({ y: 0.375, width: 0.75, depth: 0.45, z: 0.025 }),
      tuneRing({ y: 0.414, width: 0.56, depth: 0.39, z: 0.012 }),
      tuneRing({ y: 0.445, width: 0.32, depth: 0.28, z: 0.014 }),
    ],
    { color: C.cape, segments: 12, capTop: false, capBottom: false, uvScale: [2, 1], shade: 0.2 },
  );
  const capeCollarMesh = new THREE.Mesh(capeCollar, materials.cape);
  chest.add(capeCollarMesh);
  for (const side of [-1, 1] as const) {
    const clasp = new THREE.CylinderGeometry(0.028, 0.028, 0.018, 6);
    clasp.rotateZ(Math.PI * 0.5);
    clasp.translate(side * 0.18, 0.045, 0.12);
    const colors = new Float32Array(clasp.getAttribute('position').count * 3);
    const cc = new THREE.Color(C.brass);
    for (let v = 0; v < colors.length; v += 3) {
      colors[v] = cc.r;
      colors[v + 1] = cc.g;
      colors[v + 2] = cc.b;
    }
    clasp.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const claspMesh = new THREE.Mesh(clasp, materials.armor);
    cape.add(claspMesh);
  }

  // ------------------------------------------------------------------
  // Sword socket and huntsman's greatsword
  // ------------------------------------------------------------------
  const weaponSocket = new THREE.Group();
  weaponSocket.name = 'WeaponSocket';
  weaponSocket.position.set(0.02, -0.14, 0.34);
  weaponSocket.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.22, 0.82, 0.32).normalize());
  chest.add(weaponSocket);

  const attachmentBack = new THREE.Group();
  attachmentBack.name = 'BackAttachment';
  attachmentBack.position.set(0, 0.16, -0.25);
  chest.add(attachmentBack);

  const swordModel = createGoldenAgeGreatsword();
  swordModel.group.traverse((object) => {
    if (object instanceof THREE.Mesh) {
      object.material = getBladeMaterial();
    }
  });
  weaponSocket.add(swordModel.group);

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
    legLengths: { upper: legUpperLength, lower: legLowerLength },
    handOffset: 0.0,
  };
}

export function buildGuts(): GutsRig {
  return createGutsModel();
}
