import * as THREE from 'three';
import {
  addColoredBox,
  addColoredCylinder,
  mergeColored,
  paintGeometry,
} from '../utils/geometry';
import { lambert } from '../utils/materials';

const CUTTING_EDGE = 0xcbd0d4;
const BLADE_FACE = 0x383940;
const GUARD = 0x929599;
const LEATHER = 0x543a2d;

export const GREATSWORD_BLADE_WIDTH = 0.46;

export interface GreatswordModel {
  group: THREE.Group;
  gripMain: THREE.Object3D;
  gripOff: THREE.Object3D;
  bladeBase: THREE.Object3D;
  bladeTip: THREE.Object3D;
  /** Length of the steel from the base to the point. */
  bladeLength: number;
  overallLength: number;
}

/** Broad slab blade with a clipped point and a shallow semicircular guard. */
export function createGoldenAgeGreatsword(): GreatswordModel {
  const group = new THREE.Group();
  group.name = 'SlabGreatsword';

  const bladeLength = 1.83;
  const bladeBaseY = 0.25;
  const pommelEndY = -0.435;
  const parts: THREE.BufferGeometry[] = [];

  // Almost parallel sides with a short, faceted point. The dark flats and
  // silver bevels share positions but carry separate vertex colors.
  const stations = [
    { y: 0, width: 0.418, thickness: 0.095, offset: 0 },
    { y: 0.15, width: 0.44, thickness: 0.098, offset: 0 },
    { y: 0.91, width: 0.451, thickness: 0.085, offset: 0 },
    { y: 1.65, width: GREATSWORD_BLADE_WIDTH, thickness: 0.067, offset: 0 },
    { y: bladeLength, width: 0.036, thickness: 0.013, offset: 0.052 },
  ];
  const section = [[-1, 0], [-0.66, 1], [0.66, 1], [1, 0], [0.66, -1], [-0.66, -1]];
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const vertex = (stationIndex: number, column: number, color: THREE.Color): void => {
    const { y, width, thickness, offset } = stations[stationIndex];
    const [x, z] = section[column];
    positions.push(offset + x * width * 0.5, bladeBaseY + y, z * thickness * 0.5);
    colors.push(color.r, color.g, color.b);
    uvs.push((x + 1) * 0.5, y / bladeLength);
  };

  const color = new THREE.Color();
  for (let r = 0; r < stations.length - 1; r++) {
    for (let p = 0; p < section.length; p++) {
      const next = (p + 1) % section.length;
      const flat = p === 1 || p === 4;
      color.setHex(flat ? BLADE_FACE : CUTTING_EDGE).multiplyScalar(0.94 + (r % 2) * 0.06);
      vertex(r, p, color);
      vertex(r, next, color);
      vertex(r + 1, p, color);
      vertex(r, next, color);
      vertex(r + 1, next, color);
      vertex(r + 1, p, color);
    }
  }

  for (const end of [0, stations.length - 1]) {
    const { y, offset } = stations[end];
    color.setHex(0x85888e);
    for (let p = 0; p < section.length; p++) {
      const next = (p + 1) % section.length;
      positions.push(offset, bladeBaseY + y, 0);
      colors.push(color.r, color.g, color.b);
      uvs.push(0.5, y / bladeLength);
      vertex(end, end === 0 ? next : p, color);
      vertex(end, end === 0 ? p : next, color);
    }
  }

  const blade = new THREE.BufferGeometry();
  blade.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  blade.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  blade.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  blade.computeVertexNormals();
  parts.push(blade);

  const guardShape = new THREE.Shape();
  guardShape.moveTo(-0.253, 0.03);
  guardShape.lineTo(0.253, 0.03);
  for (let i = 0; i <= 8; i++) {
    const angle = Math.PI * i / 8;
    guardShape.lineTo(0.253 * Math.cos(angle), -0.116 * Math.sin(angle));
  }
  guardShape.closePath();
  const guard = new THREE.ExtrudeGeometry(guardShape, {
    depth: 0.126, steps: 1, bevelEnabled: true, bevelSegments: 1,
    bevelSize: 0.012, bevelThickness: 0.008,
  });
  guard.translate(0, bladeBaseY - 0.014, -0.063);
  paintGeometry(guard, GUARD);
  parts.push(guard);
  for (const side of [-1, 1]) {
    addColoredCylinder(parts, 0.036, 0.036, 0.014, 6, 0x515358,
      0, 0.20, side * 0.072, Math.PI * 0.5);
  }

  addColoredCylinder(parts, 0.042, 0.045, 0.54, 7, LEATHER, 0, -0.055, 0);
  for (let i = 0; i < 10; i++) {
    const y = -0.302 + i * 0.052;
    addColoredCylinder(parts, 0.048, 0.047, 0.039, 7,
      i % 2 === 0 ? 0x5d4334 : 0x3e2b23, 0, y, 0, 0, 0, 0.10);
  }
  const pommel = new THREE.CylinderGeometry(0.071, 0.096, 0.104, 6);
  pommel.rotateY(Math.PI / 6);
  pommel.scale(1, 1, 0.78);
  pommel.translate(0, pommelEndY + 0.052, 0);
  paintGeometry(pommel, 0x96999d);
  parts.push(pommel);

  const geometry = mergeColored(parts);
  const material = lambert(0xffffff, { vertexColors: true });
  const swordMesh = new THREE.Mesh(geometry, material);
  swordMesh.frustumCulled = true;
  group.add(swordMesh);

  // The central grip and second hand positions are markers, not animated bones.
  const gripMain = new THREE.Object3D();
  gripMain.name = 'SwordGripMain';
  gripMain.position.set(0, 0.082, 0);
  group.add(gripMain);

  const gripOff = new THREE.Object3D();
  gripOff.name = 'SwordGripOffhand';
  gripOff.position.set(0, -0.181, 0);
  group.add(gripOff);

  const bladeBase = new THREE.Object3D();
  bladeBase.name = 'SwordBladeBase';
  bladeBase.position.set(0, bladeBaseY, 0);
  group.add(bladeBase);

  const bladeTip = new THREE.Object3D();
  bladeTip.name = 'SwordBladeTip';
  bladeTip.position.set(0, bladeBaseY + bladeLength, 0);
  group.add(bladeTip);

  return {
    group,
    gripMain,
    gripOff,
    bladeBase,
    bladeTip,
    bladeLength,
    overallLength: bladeBaseY + bladeLength - pommelEndY,
  };
}
