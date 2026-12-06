import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface LoftRing {
  y: number;
  width: number;
  depth: number;
  x?: number;
  z?: number;
  /** 0 = ellipse, 1 = strongly squared cross-section. */
  square?: number;
  color?: number;
}

export interface LoftOptions {
  color: number;
  segments?: number;
  capTop?: boolean;
  capBottom?: boolean;
  uvScale?: [number, number];
  shade?: number;
}

const tmpColor = new THREE.Color();

function vertexColor(hex: number, factor: number): [number, number, number] {
  tmpColor.setHex(hex).multiplyScalar(factor);
  return [tmpColor.r, tmpColor.g, tmpColor.b];
}

function superPoint(angle: number, radius: number, square: number): number {
  const c = Math.cos(angle);
  const exponent = 1 - 0.42 * square;
  return Math.sign(c) * Math.pow(Math.abs(c), exponent) * radius;
}

/**
 * A low-poly lofted solid. Rings are stacked along Y and use a squared
 * superellipse cross-section, which gives muscle and armour volumes a much
 * more organic silhouette than stacked boxes.
 */
export function createLoft(rings: LoftRing[], opts: LoftOptions): THREE.BufferGeometry {
  const segments = opts.segments ?? 10;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const [uvScaleU, uvScaleV] = opts.uvScale ?? [1, 1];
  const shade = opts.shade ?? 0.1;
  // Most limbs are authored from shoulder to wrist. Normalize the ring order
  // so UVs, shading gradients and back-face culling agree for either direction.
  if (rings[0].y > rings[rings.length - 1].y) rings = [...rings].reverse();
  const minY = rings[0].y;
  const maxY = rings[rings.length - 1].y;
  const height = Math.max(0.0001, maxY - minY);

  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    const square = ring.square ?? 0;
    const ringColor = ring.color ?? opts.color;
    for (let s = 0; s < segments; s++) {
      const a = (s / segments) * Math.PI * 2;
      const x = (ring.x ?? 0) + superPoint(a, ring.width * 0.5, square);
      const z = (ring.z ?? 0) + superPoint(a + Math.PI * 0.5, ring.depth * 0.5, square);
      positions.push(x, ring.y, z);
      // Front/back vertical bands stay slightly darker; this reads as baked
      // ambient occlusion under the retro lighting without another material.
      const facing = Math.cos(a);
      const vertical = (ring.y - minY) / height;
      const factor = 0.9 + shade * vertical + (facing > 0.1 ? 0.035 : -0.02);
      colors.push(...vertexColor(ringColor, factor));
      uvs.push((s / segments) * uvScaleU, vertical * uvScaleV);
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

  if (opts.capBottom !== false) {
    const center = positions.length / 3;
    const ring = rings[0];
    positions.push(ring.x ?? 0, ring.y, ring.z ?? 0);
    colors.push(...vertexColor(ring.color ?? opts.color, 0.78));
    uvs.push(0.5, 0);
    const base = 0;
    for (let s = 0; s < segments; s++) {
      const next = (s + 1) % segments;
      indices.push(center, next, base + s);
    }
  }
  if (opts.capTop !== false) {
    const center = positions.length / 3;
    const ring = rings[rings.length - 1];
    positions.push(ring.x ?? 0, ring.y, ring.z ?? 0);
    colors.push(...vertexColor(ring.color ?? opts.color, 0.95));
    uvs.push(0.5, uvScaleV);
    const base = (rings.length - 1) * segments;
    for (let s = 0; s < segments; s++) {
      const next = (s + 1) % segments;
      indices.push(center, base + s, base + next);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Curved armour shell over a section of the body. Outer and inner surfaces are
 * joined by a real rim, so plates catch a highlight and never read as paper.
 */
export function createShell(
  rings: LoftRing[],
  startAngle: number,
  endAngle: number,
  thickness: number,
  opts: LoftOptions,
): THREE.BufferGeometry {
  const segments = opts.segments ?? 10;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const [uvScaleU, uvScaleV] = opts.uvScale ?? [1, 1];
  const shade = opts.shade ?? 0.1;
  const cols = segments + 1;
  if (rings[0].y > rings[rings.length - 1].y) rings = [...rings].reverse();
  const minY = rings[0].y;
  const maxY = rings[rings.length - 1].y;
  const height = Math.max(0.0001, maxY - minY);

  // Outer surface.
  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    const square = ring.square ?? 0;
    for (let s = 0; s <= segments; s++) {
      const a = startAngle + ((endAngle - startAngle) * s) / segments;
      const x = (ring.x ?? 0) + superPoint(a, ring.width * 0.5, square);
      const z = (ring.z ?? 0) + superPoint(a - Math.PI * 0.5, ring.depth * 0.5, square);
      positions.push(x, ring.y, z);
      const vertical = (ring.y - minY) / height;
      const facing = Math.cos(a - Math.PI * 0.5);
      const factor = 0.92 + shade * vertical + facing * 0.035;
      colors.push(...vertexColor(ring.color ?? opts.color, factor));
      uvs.push((s / segments) * uvScaleU, vertical * uvScaleV);
    }
  }
  // Inner surface, slightly shrunk toward the body centre.
  const innerStart = positions.length / 3;
  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    const square = ring.square ?? 0;
    const shrinkX = Math.max(0.01, ring.width * 0.5 - thickness) / Math.max(0.01, ring.width * 0.5);
    const shrinkZ = Math.max(0.01, ring.depth * 0.5 - thickness) / Math.max(0.01, ring.depth * 0.5);
    for (let s = 0; s <= segments; s++) {
      const a = startAngle + ((endAngle - startAngle) * s) / segments;
      const x = (ring.x ?? 0) + superPoint(a, ring.width * 0.5, square) * shrinkX;
      const z = (ring.z ?? 0) + superPoint(a - Math.PI * 0.5, ring.depth * 0.5, square) * shrinkZ;
      positions.push(x, ring.y, z);
      const vertical = (ring.y - minY) / height;
      colors.push(...vertexColor(ring.color ?? opts.color, 0.68 + shade * vertical * 0.5));
      uvs.push((s / segments) * uvScaleU, vertical * uvScaleV);
    }
  }
  const stride = cols;
  const rows = rings.length;
  const innerBase = innerStart;
  const outerIndex = (r: number, s: number): number => r * stride + s;
  const innerIndex = (r: number, s: number): number => innerBase + r * stride + s;

  for (let r = 0; r < rows - 1; r++) {
    for (let s = 0; s < segments; s++) {
      const a = outerIndex(r, s);
      const b = outerIndex(r, s + 1);
      const c = outerIndex(r + 1, s);
      const d = outerIndex(r + 1, s + 1);
      indices.push(a, c, b, b, c, d);
      const ia = innerIndex(r, s);
      const ib = innerIndex(r, s + 1);
      const ic = innerIndex(r + 1, s);
      const id = innerIndex(r + 1, s + 1);
      indices.push(ia, ib, ic, ib, id, ic);
    }
  }
  // Rims on both long edges.
  for (let r = 0; r < rows - 1; r++) {
    const o0 = outerIndex(r, 0);
    const o1 = outerIndex(r + 1, 0);
    const i0 = innerIndex(r, 0);
    const i1 = innerIndex(r + 1, 0);
    indices.push(o0, i0, o1, i0, i1, o1);
    const oe0 = outerIndex(r, segments);
    const oe1 = outerIndex(r + 1, segments);
    const ie0 = innerIndex(r, segments);
    const ie1 = innerIndex(r + 1, segments);
    indices.push(oe0, oe1, ie0, ie0, oe1, ie1);
  }
  // Top and bottom rims.
  for (let s = 0; s < segments; s++) {
    const o = outerIndex(0, s);
    const on = outerIndex(0, s + 1);
    const i = innerIndex(0, s);
    const inn = innerIndex(0, s + 1);
    indices.push(o, i, on, on, i, inn);
    const top = rows - 1;
    const to = outerIndex(top, s);
    const ton = outerIndex(top, s + 1);
    const ti = innerIndex(top, s);
    const tin = innerIndex(top, s + 1);
    indices.push(to, ton, ti, ton, tin, ti);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Rounded shoulder/knee dome. */
export function createDome(
  width: number,
  height: number,
  depth: number,
  segments: number,
  rings: number,
  color: number,
  shade = 0.1,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let r = 0; r <= rings; r++) {
    const phi = (r / rings) * Math.PI * 0.5;
    const s = Math.sin(phi);
    const y = Math.cos(phi) * height;
    for (let j = 0; j <= segments; j++) {
      const a = (j / segments) * Math.PI * 2;
      positions.push(Math.cos(a) * width * 0.5 * s, y, Math.sin(a) * depth * 0.5 * s);
      const factor = 0.82 + shade * (1 - y / Math.max(0.001, height)) + Math.max(0, Math.cos(a)) * 0.05;
      colors.push(...vertexColor(color, factor));
      uvs.push(j / segments, 1 - r / rings);
    }
  }
  const stride = segments + 1;
  for (let r = 0; r < rings; r++) {
    for (let j = 0; j < segments; j++) {
      const a = r * stride + j;
      const b = a + 1;
      const c = (r + 1) * stride + j;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Tapered, curved lock of hair built along a spline. */
export function createHairLock(
  points: THREE.Vector3[],
  widths: number[],
  thickness: number,
  color: number,
  headCenter: THREE.Vector3,
  shade = 0.12,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const count = points.length;
  const tangent = new THREE.Vector3();
  const radial = new THREE.Vector3();
  const side = new THREE.Vector3();
  const prev = new THREE.Vector3();
  const next = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    const point = points[i];
    if (i === 0) prev.copy(points[1]).sub(point).normalize();
    else prev.copy(point).sub(points[i - 1]).normalize();
    if (i === count - 1) next.copy(prev);
    else next.copy(points[i + 1]).sub(point).normalize();
    tangent.copy(prev).add(next).normalize();
    radial.copy(point).sub(headCenter).normalize();
    if (radial.lengthSq() < 0.001) radial.set(0, 1, 0);
    side.crossVectors(tangent, radial).normalize();
    if (side.lengthSq() < 0.001) side.set(1, 0, 0);
    const w = widths[i] * 0.5;
    const t = thickness * (1 - i / count) + 0.004;
    const p0 = point.clone().addScaledVector(side, -w).addScaledVector(radial, t);
    const p1 = point.clone().addScaledVector(side, w).addScaledVector(radial, t);
    const p2 = point.clone().addScaledVector(side, w).addScaledVector(radial, -t);
    const p3 = point.clone().addScaledVector(side, -w).addScaledVector(radial, -t);
    for (const p of [p0, p1, p2, p3]) {
      positions.push(p.x, p.y, p.z);
      const factor = 0.72 + shade * (i / count) + (i % 2 === 0 ? 0.04 : 0);
      colors.push(...vertexColor(color, factor));
    }
    uvs.push(0, i / count, 1, i / count, 1, i / count, 0, i / count);
  }
  for (let i = 0; i < count - 1; i++) {
    for (let j = 0; j < 4; j++) {
      const next = (j + 1) % 4;
      const a = i * 4 + j;
      const b = i * 4 + next;
      const c = (i + 1) * 4 + j;
      const d = (i + 1) * 4 + next;
      indices.push(a, c, b, b, c, d);
    }
  }
  const tip = positions.length / 3;
  const last = points[count - 1];
  positions.push(last.x, last.y, last.z);
  colors.push(...vertexColor(color, 0.92));
  uvs.push(0.5, 1);
  const base = (count - 1) * 4;
  for (let j = 0; j < 4; j++) {
    const next = (j + 1) % 4;
    indices.push(tip, base + j, base + next);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Low-poly cloth grid with a torn lower hem. */
export function createCape(
  widthTop: number,
  widthBottom: number,
  height: number,
  cols: number,
  rows: number,
  color: number,
  shade = 0.16,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const jag = [-0.09, 0.02, 0.08, -0.07, 0.13, 0.16, 0.03, -0.095, 0.08, 0.02, -0.12, -0.04, -0.15];
  const foldDepth = [0.00, -0.038, -0.025, 0.038, 0.065, 0.018, -0.045, -0.049, 0.045, 0.065, 0.006, -0.035, -0.005];
  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    const w = THREE.MathUtils.lerp(widthTop, widthBottom, t) + Math.sin(t * Math.PI) * 0.17;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const x = (u - 0.5) * w - 0.085 * t * t;
      const hem = r === rows ? jag[c % jag.length] : 0;
      const y = -t * height - hem;
      const crease = foldDepth[c % foldDepth.length];
      const z = -0.085 - Math.sin(u * Math.PI) * 0.075 - t * 0.18 + crease * (0.25 + 0.75 * t);
      positions.push(x, y, z);
      const fold = 0.91 - crease * 2.2 + (1 - t) * shade;
      colors.push(...vertexColor(color, fold));
      uvs.push(u, 1 - t);
    }
  }
  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = (r + 1) * stride + c;
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Standardise attributes before merging separate procedural parts. */
export function mergeCharacterParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map((part) => {
    const geo = part.index ? part.toNonIndexed() : part;
    if (geo !== part) part.dispose();
    if (!geo.getAttribute('color')) {
      const count = geo.getAttribute('position').count;
      const colors = new Float32Array(count * 3);
      colors.fill(1);
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }
    if (!geo.getAttribute('uv')) {
      geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 2), 2));
    }
    geo.deleteAttribute('normal');
    geo.deleteAttribute('tangent');
    geo.deleteAttribute('uv1');
    geo.deleteAttribute('uv2');
    geo.computeVertexNormals();
    return geo;
  });
  const merged = mergeGeometries(flat, false);
  for (const geo of flat) geo.dispose();
  if (!merged) throw new Error('Failed to merge character parts');
  merged.computeBoundingSphere();
  return merged;
}

export function rotateGeometry(geo: THREE.BufferGeometry, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
  return geo;
}

export function translateGeometry(geo: THREE.BufferGeometry, x = 0, y = 0, z = 0): THREE.BufferGeometry {
  geo.translate(x, y, z);
  return geo;
}

export function scaleGeometry(geo: THREE.BufferGeometry, x = 1, y = 1, z = 1): THREE.BufferGeometry {
  geo.scale(x, y, z);
  return geo;
}
