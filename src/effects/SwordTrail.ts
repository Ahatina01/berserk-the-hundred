import * as THREE from 'three';

const MAX_SAMPLES = 12;
const MAX_VERTICES = (MAX_SAMPLES - 1) * 6;

const VERTEX = /* glsl */ `
  attribute float aAlpha;
  varying float vAlpha;
  void main() {
    vAlpha = aAlpha;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  precision mediump float;
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    gl_FragColor = vec4(uColor, vAlpha * 0.1);
  }
`;

/**
 * A short-lived ribbon built from the actual world-space base and tip of the
 * greatsword. Because it samples the animated blade, the trail stays synced
 * with the hit window rather than playing a canned VFX.
 */
export class SwordTrail {
  readonly mesh: THREE.Mesh;
  private readonly geometry: THREE.BufferGeometry;
  private readonly positions = new Float32Array(MAX_VERTICES * 3);
  private readonly alphas = new Float32Array(MAX_VERTICES);
  private readonly basePoints = new Float32Array(MAX_SAMPLES * 3);
  private readonly tipPoints = new Float32Array(MAX_SAMPLES * 3);
  private readonly ages = new Float32Array(MAX_SAMPLES);
  private readonly maxAges = new Float32Array(MAX_SAMPLES);
  private count = 0;
  private readonly material: THREE.ShaderMaterial;
  private readonly tempBase = new THREE.Vector3();
  private readonly tempTip = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setDrawRange(0, 0);
    this.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

    this.material = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(0x91a8bc) } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    scene.add(this.mesh);
  }

  update(dt: number, active: boolean, base: THREE.Vector3 | null, tip: THREE.Vector3 | null, lifetime = 0.085): void {
    // age existing samples
    let write = 0;
    for (let i = 0; i < this.count; i++) {
      this.ages[i] += dt;
      if (this.ages[i] < this.maxAges[i]) {
        if (write !== i) {
          for (let c = 0; c < 3; c++) {
            this.basePoints[write * 3 + c] = this.basePoints[i * 3 + c];
            this.tipPoints[write * 3 + c] = this.tipPoints[i * 3 + c];
          }
          this.ages[write] = this.ages[i];
          this.maxAges[write] = this.maxAges[i];
        }
        write++;
      }
    }
    this.count = write;

    if (active && base && tip) {
      if (this.count >= MAX_SAMPLES) {
        // drop the oldest sample
        for (let i = 1; i < this.count; i++) {
          for (let c = 0; c < 3; c++) {
            this.basePoints[(i - 1) * 3 + c] = this.basePoints[i * 3 + c];
            this.tipPoints[(i - 1) * 3 + c] = this.tipPoints[i * 3 + c];
          }
          this.ages[i - 1] = this.ages[i];
        }
        this.count--;
      }
      const i = this.count;
      this.basePoints[i * 3] = base.x;
      this.basePoints[i * 3 + 1] = base.y;
      this.basePoints[i * 3 + 2] = base.z;
      this.tipPoints[i * 3] = tip.x;
      this.tipPoints[i * 3 + 1] = tip.y;
      this.tipPoints[i * 3 + 2] = tip.z;
      this.ages[i] = 0;
      this.maxAges[i] = lifetime;
      this.count++;
    }

    if (this.count < 2) {
      this.geometry.setDrawRange(0, 0);
      return;
    }

    let v = 0;
    for (let i = 0; i < this.count - 1; i++) {
      const ageA = 1 - this.ages[i] / this.maxAges[i];
      const ageB = 1 - this.ages[i + 1] / this.maxAges[i + 1];
      const fadeA = Math.max(0, ageA) * 0.85;
      const fadeB = Math.max(0, ageB) * 0.85;
      const b0x = this.basePoints[i * 3];
      const b0y = this.basePoints[i * 3 + 1];
      const b0z = this.basePoints[i * 3 + 2];
      const t0x = this.tipPoints[i * 3];
      const t0y = this.tipPoints[i * 3 + 1];
      const t0z = this.tipPoints[i * 3 + 2];
      const b1x = this.basePoints[(i + 1) * 3];
      const b1y = this.basePoints[(i + 1) * 3 + 1];
      const b1z = this.basePoints[(i + 1) * 3 + 2];
      const t1x = this.tipPoints[(i + 1) * 3];
      const t1y = this.tipPoints[(i + 1) * 3 + 1];
      const t1z = this.tipPoints[(i + 1) * 3 + 2];

      const push = (x: number, y: number, z: number, alpha: number): void => {
        this.positions[v * 3] = x;
        this.positions[v * 3 + 1] = y;
        this.positions[v * 3 + 2] = z;
        this.alphas[v] = alpha;
        v++;
      };
      push(b0x, b0y, b0z, fadeA);
      push(t0x, t0y, t0z, fadeA * 0.7);
      push(b1x, b1y, b1z, fadeB);
      push(t0x, t0y, t0z, fadeA * 0.7);
      push(t1x, t1y, t1z, fadeB * 0.7);
      push(b1x, b1y, b1z, fadeB);
    }
    this.geometry.setDrawRange(0, v);
    (this.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;
  }

  clear(): void {
    this.count = 0;
    this.geometry.setDrawRange(0, 0);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }

  /** Convenience for entities: copy world positions from child objects. */
  sampleFromObjects(dt: number, active: boolean, baseObj: THREE.Object3D, tipObj: THREE.Object3D): void {
    if (!active) {
      this.update(dt, false, null, null);
      return;
    }
    baseObj.getWorldPosition(this.tempBase);
    tipObj.getWorldPosition(this.tempTip);
    this.update(dt, true, this.tempBase, this.tempTip);
  }
}
