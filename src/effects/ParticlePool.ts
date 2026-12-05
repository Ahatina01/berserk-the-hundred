import * as THREE from 'three';

interface ParticleArrays {
  positions: Float32Array;
  velocity: Float32Array;
  life: Float32Array;
  maxLife: Float32Array;
  size: Float32Array;
  color: Float32Array;
  alpha: Float32Array;
  gravity: number;
  drag: number;
  additive: boolean;
}

const VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute vec3 aColor;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    vAlpha = aAlpha;
    vColor = aColor;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * clamp(90.0 / -mvPosition.z, 0.55, 2.2);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FRAGMENT = /* glsl */ `
  precision mediump float;
  varying float vAlpha;
  varying vec3 vColor;
  void main() {
    if (vAlpha <= 0.001) discard;
    gl_FragColor = vec4(vColor, vAlpha);
  }
`;

export class ParticlePool {
  readonly points: THREE.Points;
  readonly max: number;
  private readonly arrays: ParticleArrays;
  private readonly geometry: THREE.BufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private cursor = 0;
  private activeCount = 0;

  constructor(max: number, additive: boolean, gravity: number, drag: number) {
    this.max = max;
    this.arrays = {
      positions: new Float32Array(max * 3),
      velocity: new Float32Array(max * 3),
      life: new Float32Array(max),
      maxLife: new Float32Array(max),
      size: new Float32Array(max),
      color: new Float32Array(max * 3),
      alpha: new Float32Array(max),
      gravity,
      drag,
      additive,
    };
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.arrays.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('aColor', new THREE.BufferAttribute(this.arrays.color, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.arrays.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.arrays.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setDrawRange(0, max);
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

    this.material = new THREE.ShaderMaterial({
      uniforms: {},
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });

    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 4;
  }

  spawn(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    r: number,
    g: number,
    b: number,
    alpha = 1,
  ): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    const a = this.arrays;
    a.positions[i * 3] = x;
    a.positions[i * 3 + 1] = y;
    a.positions[i * 3 + 2] = z;
    a.velocity[i * 3] = vx;
    a.velocity[i * 3 + 1] = vy;
    a.velocity[i * 3 + 2] = vz;
    a.life[i] = life;
    a.maxLife[i] = life;
    a.size[i] = size;
    a.color[i * 3] = r;
    a.color[i * 3 + 1] = g;
    a.color[i * 3 + 2] = b;
    a.alpha[i] = alpha;
    this.activeCount = Math.min(this.max, this.activeCount + 1);
  }

  update(dt: number): void {
    const a = this.arrays;
    const dragFactor = Math.max(0, 1 - a.drag * dt);
    for (let i = 0; i < this.max; i++) {
      if (a.life[i] <= 0) {
        if (a.alpha[i] !== 0) {
          a.alpha[i] = 0;
          a.positions[i * 3 + 1] = -1000;
        }
        continue;
      }
      a.life[i] -= dt;
      if (a.life[i] <= 0) {
        a.alpha[i] = 0;
        a.positions[i * 3 + 1] = -1000;
        continue;
      }
      const index = i * 3;
      a.velocity[index] *= dragFactor;
      a.velocity[index + 1] = a.velocity[index + 1] * dragFactor + a.gravity * dt;
      a.velocity[index + 2] *= dragFactor;
      // Simple floor bounce
      a.positions[index] += a.velocity[index] * dt;
      a.positions[index + 1] += a.velocity[index + 1] * dt;
      a.positions[index + 2] += a.velocity[index + 2] * dt;
      const lifeRatio = a.life[i] / a.maxLife[i];
      a.alpha[i] = Math.min(1, lifeRatio * 1.6) * 0.95;
    }
    (this.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('aColor') as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('aSize') as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;
  }

  clear(): void {
    const a = this.arrays;
    for (let i = 0; i < this.max; i++) {
      a.life[i] = 0;
      a.alpha[i] = 0;
      a.positions[i * 3 + 1] = -1000;
    }
    (this.geometry.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    this.cursor = 0;
    this.activeCount = 0;
  }

  get active(): number {
    return this.activeCount;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
