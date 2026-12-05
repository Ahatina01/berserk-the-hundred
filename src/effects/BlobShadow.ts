import * as THREE from 'three';
import { createShadowTexture } from '../utils/materials';

const geometry = new THREE.PlaneGeometry(1, 1);
geometry.rotateX(-Math.PI / 2);
const material = new THREE.MeshBasicMaterial({
  map: createShadowTexture(),
  transparent: true,
  opacity: 0.62,
  depthWrite: false,
  color: 0x000000,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -2,
});

/** Cheap low-poly contact shadow, shared by every fighter. */
export function createBlobShadow(diameter: number): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.scale.set(diameter, 1, diameter);
  mesh.position.y = 0.025;
  mesh.renderOrder = 1;
  return mesh;
}
