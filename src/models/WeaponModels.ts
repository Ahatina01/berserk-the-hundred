import * as THREE from 'three';
import {
  addColoredBox,
  addColoredCylinder,
  mergeColored,
  paintGeometry,
} from '../utils/geometry';
import { lambert } from '../utils/materials';

const STEEL = 0x8a949e;
const STEEL_LIGHT = 0xc3ccd4;
const STEEL_DARK = 0x59636c;
const GUARD = 0x4c555e;
const LEATHER = 0x3c281a;
const LEATHER_LIGHT = 0x5a3b24;
const BRASS = 0x80683e;
const CLOTH = 0x5a1d18;

export const GREATSWORD_BLADE_WIDTH = 0.315;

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

/**
 * Creates the Golden Age greatsword. Unlike the Dragon Slayer it is a long,
 * tapered two-handed blade, with a long two-handed hilt. The cross-section
 * uses distinct bevel planes and a raised central ridge so the blade reads as
 * forged steel instead of a rectangular slab.
 */
export function createGoldenAgeGreatsword(): GreatswordModel {
  const group = new THREE.Group();
  group.name = 'GoldenAgeGreatsword';

  const parts: THREE.BufferGeometry[] = [];
  const bladeLength = 1.82;
  const bladeBaseY = 0.29;
  const guardY = 0.255;
  const pommelEndY = -0.417;

  // ------------------------------------------------------------------
  // Blade — custom lofted cross-section
  // ------------------------------------------------------------------
  const sections = [
    { y: 0.0, width: 0.285, thickness: 0.079 },
    { y: 0.13, width: GREATSWORD_BLADE_WIDTH, thickness: 0.083 },
    { y: bladeLength * 0.49, width: 0.272, thickness: 0.066 },
    { y: bladeLength * 0.78, width: 0.21, thickness: 0.05 },
    { y: bladeLength * 0.91, width: 0.137, thickness: 0.031 },
    { y: bladeLength, width: 0.004, thickness: 0.004 },
  ];

  // 10 points around a flattened diamond with explicit bevel planes.
  const crossSection: Array<[number, number]> = [
    [-1.0, 0.0],
    [-0.8, 0.7],
    [-0.28, 0.98],
    [0.28, 0.98],
    [0.8, 0.7],
    [1.0, 0.0],
    [0.8, -0.7],
    [0.28, -0.98],
    [-0.28, -0.98],
    [-0.8, -0.7],
  ];

  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const pointCount = crossSection.length;
  const ringCount = sections.length;
  const c = new THREE.Color();
  const colorForPoint = (pointIndex: number, ringIndex: number): number => {
    const isEdge = pointIndex === 0 || pointIndex === 5;
    const isBevel = pointIndex === 1 || pointIndex === 4 || pointIndex === 6 || pointIndex === 9;
    let base: number;
    if (isEdge) base = STEEL_LIGHT;
    else if (isBevel) base = STEEL;
    else base = 0x747f89;
    c.setHex(base);
    // subtle banding and deterrent patina toward the guard
    const band = 1 - ringIndex * 0.023;
    c.multiplyScalar(band);
    return c.getHex();
  };

  for (let r = 0; r < ringCount; r++) {
    const section = sections[r];
    for (let p = 0; p < pointCount; p++) {
      const [px, pz] = crossSection[p];
      positions.push((px * section.width) / 2, section.y, (pz * section.thickness) / 2);
      const col = new THREE.Color(colorForPoint(p, r));
      colors.push(col.r, col.g, col.b);
      // Planar blade UVs: the edge columns map to the chipped borders of the
      // steel texture while the centre follows the fuller.
      uvs.push((px + 1) * 0.5, section.y / bladeLength);
    }
  }
  for (let r = 0; r < ringCount - 1; r++) {
    for (let p = 0; p < pointCount; p++) {
      const next = (p + 1) % pointCount;
      const a = r * pointCount + p;
      const b = r * pointCount + next;
      const cIdx = (r + 1) * pointCount + p;
      const d = (r + 1) * pointCount + next;
      indices.push(a, b, cIdx, b, d, cIdx);
    }
  }
  // base cap
  const baseCenterIndex = positions.length / 3;
  positions.push(0, 0, 0);
  colors.push(0.35, 0.38, 0.41);
  uvs.push(0.5, 0.0);
  for (let p = 0; p < pointCount; p++) {
    const next = (p + 1) % pointCount;
    indices.push(baseCenterIndex, next, p);
  }
  // tip cap (collapses to a tiny final ring; cap for safety)
  const tipCenterIndex = positions.length / 3;
  positions.push(0, bladeLength, 0);
  colors.push(0.62, 0.66, 0.7);
  uvs.push(0.5, 1.0);
  const lastRingStart = (ringCount - 1) * pointCount;
  for (let p = 0; p < pointCount; p++) {
    const next = (p + 1) % pointCount;
    indices.push(tipCenterIndex, lastRingStart + p, lastRingStart + next);
  }

  const bladeGeo = new THREE.BufferGeometry();
  bladeGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  bladeGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  bladeGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  bladeGeo.setIndex(indices);
  bladeGeo.computeVertexNormals();
  bladeGeo.translate(0, bladeBaseY, 0);
  parts.push(bladeGeo);

  // Shallow score marks follow the thickness of the face at each ring.
  for (const side of [-1, 1]) {
    for (const section of sections.slice(1, 4)) {
      addColoredBox(
        parts, section.width * 0.19, 0.004, 0.003, 0x59636c,
        side * section.width * 0.09, bladeBaseY + section.y, side * section.thickness * 0.49,
        0, 0, side * 0.24,
      );
    }
  }

  // ------------------------------------------------------------------
  // Guard
  // ------------------------------------------------------------------
  addColoredBox(parts, 0.16, 0.09, 0.13, 0x434b53, 0, guardY, 0);
  addColoredBox(parts, 0.51, 0.07, 0.14, GUARD, 0, guardY + 0.035, 0, 0, 0, 0);
  addColoredBox(parts, 0.11, 0.08, 0.14, 0x3a424a, 0, guardY + 0.015, 0);
  addColoredBox(parts, 0.05, 0.1, 0.14, BRASS, -0.16, guardY + 0.04, 0);
  addColoredBox(parts, 0.05, 0.1, 0.14, BRASS, 0.16, guardY + 0.04, 0);
  addColoredBox(parts, 0.075, 0.04, 0.09, 0x2f363d, -0.21, guardY + 0.02, 0.015, 0, 0, 0.18);
  addColoredBox(parts, 0.075, 0.04, 0.09, 0x2f363d, 0.21, guardY + 0.02, 0.015, 0, 0, -0.18);

  // ------------------------------------------------------------------
  // Handle & pommel
  // ------------------------------------------------------------------
  addColoredCylinder(parts, 0.043, 0.046, 0.54, 6, LEATHER, 0, -0.02, 0);
  for (let i = 0; i < 10; i++) {
    const y = -0.255 + i * 0.051;
    addColoredCylinder(parts, 0.047, 0.047, 0.018, 6, i % 2 === 0 ? LEATHER_LIGHT : 0x2d1d12, 0, y, 0);
  }
  addColoredCylinder(parts, 0.053, 0.045, 0.07, 6, STEEL_DARK, 0, 0.2, 0);
  addColoredCylinder(parts, 0.075, 0.06, 0.1, 6, GUARD, 0, -0.34, 0);
  addColoredBox(parts, 0.11, 0.045, 0.11, BRASS, 0, pommelEndY + 0.03, 0);
  addColoredBox(parts, 0.032, 0.22, 0.02, CLOTH, 0.06, -0.3, 0.02, 0, 0, 0.25);
  addColoredBox(parts, 0.02, 0.12, 0.017, 0x38100d, 0.086, -0.44, 0.02, 0, 0, 0.45);

  const geometry = mergeColored(parts);
  const material = lambert(0xffffff, { vertexColors: true });
  const swordMesh = new THREE.Mesh(geometry, material);
  swordMesh.frustumCulled = true;
  group.add(swordMesh);

  // The central grip and second hand positions are markers, not animated bones.
  const gripMain = new THREE.Object3D();
  gripMain.name = 'SwordGripMain';
  gripMain.position.set(0, 0.11, 0);
  group.add(gripMain);

  const gripOff = new THREE.Object3D();
  gripOff.name = 'SwordGripOffhand';
  gripOff.position.set(0, -0.172, 0);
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
