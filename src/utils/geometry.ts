import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lambert, basic } from './materials';

/** Apply a flat vertex color to a geometry (used by merged environment pieces). */
export function paintGeometry(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation): THREE.BufferGeometry {
  const c = new THREE.Color(color);
  const count = geo.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  if (!geo.getAttribute('uv')) {
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return geo;
}

export function transformed(geo: THREE.BufferGeometry, matrix: THREE.Matrix4): THREE.BufferGeometry {
  geo.applyMatrix4(matrix);
  return geo;
}

export function addColoredBox(
  parts: THREE.BufferGeometry[],
  w: number,
  h: number,
  d: number,
  color: THREE.ColorRepresentation,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): void {
  const geo = new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(1, 1, 1),
  );
  paintGeometry(geo, color);
  geo.applyMatrix4(m);
  parts.push(geo);
}

export function addColoredCylinder(
  parts: THREE.BufferGeometry[],
  radiusTop: number,
  radiusBottom: number,
  height: number,
  segments: number,
  color: THREE.ColorRepresentation,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): void {
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments, 1);
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(1, 1, 1),
  );
  paintGeometry(geo, color);
  geo.applyMatrix4(m);
  parts.push(geo);
}

export function addColoredBlob(
  parts: THREE.BufferGeometry[],
  radius: number,
  color: THREE.ColorRepresentation,
  x: number,
  y: number,
  z: number,
  sx = 1,
  sy = 1,
  sz = 1,
  detail = 0,
): void {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  paintGeometry(geo, color);
  geo.scale(sx, sy, sz);
  geo.translate(x, y, z);
  parts.push(geo);
}

export function mergeColored(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  // mergeGeometries requires every input to agree on indexed-ness. Mixed
  // primitives (ExtrudeGeometry, Icosahedron, ...) are common here, so bake
  // everything to non-indexed geometry first.
  const flat = parts.map((part) => {
    const converted = part.index ? part.toNonIndexed() : part;
    if (converted !== part) part.dispose();
    return converted;
  });
  const merged = mergeGeometries(flat, false);
  for (const part of flat) part.dispose();
  if (!merged) throw new Error('Failed to merge geometry');
  merged.computeBoundingSphere();
  return merged;
}

/* ------------------------------------------------------------------ */
/* Small primitive helpers for characters                              */
/* ------------------------------------------------------------------ */

export interface MeshOptions {
  color: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
  parent?: THREE.Object3D;
  material?: THREE.Material;
  castShadow?: boolean;
}

export function coloredMaterial(color: number): THREE.MeshLambertMaterial {
  return lambert(color);
}

export function addMesh(geometry: THREE.BufferGeometry, opts: MeshOptions): THREE.Mesh {
  const material = opts.material ?? coloredMaterial(opts.color);
  const mesh = new THREE.Mesh(geometry, material);
  if (opts.position) mesh.position.set(...opts.position);
  if (opts.rotation) mesh.rotation.set(...opts.rotation);
  if (opts.scale) mesh.scale.set(...opts.scale);
  mesh.castShadow = !!opts.castShadow;
  if (opts.parent) opts.parent.add(mesh);
  return mesh;
}

export function boxMesh(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  color: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  return addMesh(new THREE.BoxGeometry(w, h, d), {
    color,
    position: [x, y, z],
    rotation: [rx, ry, rz],
    parent,
  });
}

export function cylMesh(
  parent: THREE.Object3D,
  rTop: number,
  rBottom: number,
  h: number,
  seg: number,
  color: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  return addMesh(new THREE.CylinderGeometry(rTop, rBottom, h, seg), {
    color,
    position: [x, y, z],
    rotation: [rx, ry, rz],
    parent,
  });
}

export function coneMesh(
  parent: THREE.Object3D,
  radius: number,
  h: number,
  seg: number,
  color: number,
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  return addMesh(new THREE.ConeGeometry(radius, h, seg), {
    color,
    position: [x, y, z],
    rotation: [rx, ry, rz],
    parent,
  });
}

export function glowMesh(
  parent: THREE.Object3D,
  w: number,
  h: number,
  color: number,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  return addMesh(new THREE.PlaneGeometry(w, h), {
    color,
    position: [x, y, z],
    parent,
    material: basic(color, { transparent: true, opacity: 0.8, additive: true, depthWrite: false }),
  });
}

/** Solid angular blade with a clean silhouette and no open faces. */
export function createBladeGeometry(length: number, width: number, thickness: number): THREE.BufferGeometry {
  const halfW = width * 0.5;
  const shoulder = length * 0.84;
  const shape = new THREE.Shape();
  shape.moveTo(-halfW, 0);
  shape.lineTo(halfW, 0);
  shape.lineTo(halfW * 0.86, shoulder);
  shape.lineTo(0, length);
  shape.lineTo(-halfW * 0.86, shoulder);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: false,
    curveSegments: 1,
    steps: 1,
  });
  geo.translate(0, 0, -thickness * 0.5);
  geo.computeVertexNormals();
  return geo;
}

export function addBlade(
  parent: THREE.Object3D,
  length: number,
  width: number,
  thickness: number,
  color = 0x9aa1a7,
  edgeColor = 0xc2c8cd,
): THREE.Group {
  const blade = new THREE.Group();
  const main = addMesh(createBladeGeometry(length, width, thickness), {
    color,
    parent: blade,
    material: lambert(color),
  });
  const edge = addMesh(new THREE.BoxGeometry(width * 0.12, length * 0.86, thickness * 1.02), {
    color: edgeColor,
    position: [width * 0.36, length * 0.45, 0],
    parent: blade,
    material: lambert(edgeColor),
  });
  main.frustumCulled = true;
  edge.frustumCulled = true;
  parent.add(blade);
  return blade;
}
