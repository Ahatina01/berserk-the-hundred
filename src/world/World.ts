import * as THREE from 'three';
import { WORLD } from '../config/gameConfig';
import { clamp, TAU } from '../utils/math';
import { createNoise2D, RNG } from '../utils/rng';
import {
  addColoredBlob,
  addColoredBox,
  addColoredCylinder,
  mergeColored,
  paintGeometry,
} from '../utils/geometry';
import {
  basic,
  createFlameTexture,
  createGlowTexture,
  createGroundTexture,
  lambert,
  patchPS1Material,
} from '../utils/materials';
import { SpatialHash } from '../utils/SpatialHash';
import { terrainHeight } from './terrain';

export interface CircleObstacle {
  x: number;
  z: number;
  radius: number;
  height: number;
}

export interface Torch {
  x: number;
  z: number;
  y: number;
  group: THREE.Group;
  flame: THREE.Sprite;
  glow: THREE.Sprite;
  seed: number;
  baseScale: number;
}

const UP = new THREE.Vector3(0, 1, 0);
const groundColorNoise = createNoise2D(WORLD.seed + 501);

function addSegment(
  parts: THREE.BufferGeometry[],
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  radiusTop: number,
  radiusBottom: number,
  color: number,
  radialSegments = 5,
): void {
  const start = new THREE.Vector3(ax, ay, az);
  const end = new THREE.Vector3(bx, by, bz);
  const direction = end.clone().sub(start);
  const length = direction.length();
  if (length < 0.001) return;
  const geometry = new THREE.CylinderGeometry(radiusTop, radiusBottom, length, radialSegments, 1);
  paintGeometry(geometry, color);
  const quat = new THREE.Quaternion().setFromUnitVectors(UP, direction.clone().normalize());
  const mid = start.clone().add(end).multiplyScalar(0.5);
  const matrix = new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(1, 1, 1));
  geometry.applyMatrix4(matrix);
  parts.push(geometry);
}

function buildTreeGeometry(variant: number, rng: RNG): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const dead = variant === 3;
  const height = dead ? rng.range(8, 11.5) : rng.range(7.5, 11);
  const bendX = rng.range(-0.9, 0.9);
  const bendZ = rng.range(-0.9, 0.9);
  const trunkColors = [0x423326, 0x4b3a29, 0x392c20, 0x453527];
  const barkColor = trunkColors[variant % trunkColors.length];

  // Segmented, slightly crooked trunk
  const segments = 4;
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (let i = 0; i < segments; i++) {
    const t = (i + 1) / segments;
    const len = (height / segments) * rng.range(0.86, 1.16);
    const nx = bendX * Math.pow(t, 1.8) + rng.range(-0.24, 0.24);
    const nz = bendZ * Math.pow(t, 1.8) + rng.range(-0.24, 0.24);
    const ex = nx;
    const ey = sy + len;
    const ez = nz;
    const rBottom = rng.range(0.3, 0.45) * (1 - t * 0.62);
    const rTop = rng.range(0.3, 0.45) * (1 - (t + 0.2) * 0.62);
    addSegment(parts, sx, sy, sz, ex, ey, ez, Math.max(0.075, rTop), Math.max(0.12, rBottom), barkColor, 5);
    sx = ex;
    sy = ey;
    sz = ez;
  }

  // Roots
  const rootCount = rng.int(3, 5);
  for (let i = 0; i < rootCount; i++) {
    const angle = (i / rootCount) * TAU + rng.range(-0.3, 0.3);
    const len = rng.range(0.7, 1.7);
    addSegment(
      parts,
      0,
      0.35,
      0,
      Math.cos(angle) * len,
      0.02,
      Math.sin(angle) * len,
      0.04,
      rng.range(0.12, 0.22),
      barkColor,
      4,
    );
  }

  // Branches reaching into the fog
  const branchCount = dead ? rng.int(7, 11) : rng.int(4, 7);
  for (let i = 0; i < branchCount; i++) {
    const t = rng.range(0.42, 0.9);
    const startX = bendX * Math.pow(t, 1.8);
    const startZ = bendZ * Math.pow(t, 1.8);
    const startY = height * t;
    const angle = rng.range(0, TAU);
    const length = rng.range(1.4, 3.4) * (dead ? 1.2 : 1);
    const outward = rng.range(0.5, 1.2);
    const endX = startX + Math.cos(angle) * length * outward;
    const endZ = startZ + Math.sin(angle) * length * outward;
    const endY = startY + rng.range(0.2, 1.8);
    addSegment(parts, startX, startY, startZ, endX, endY, endZ, 0.035, rng.range(0.06, 0.11), barkColor, 4);
    if (!dead && rng.chance(0.6)) {
      addColoredBlob(
        parts,
        rng.range(0.7, 1.3),
        variant === 0 ? 0x293425 : variant === 1 ? 0x2f3a2b : 0x253023,
        endX,
        endY + 0.2,
        endZ,
        rng.range(1.1, 2.1),
        rng.range(0.45, 0.9),
        rng.range(1.1, 2),
      );
    }
  }

  // Crown foliage, deliberately irregular and low-poly.
  if (!dead) {
    const clumps = rng.int(3, 5);
    for (let i = 0; i < clumps; i++) {
      const angle = rng.range(0, TAU);
      const radius = rng.range(0.2, 2.1);
      addColoredBlob(
        parts,
        rng.range(1.2, 2.1),
        i % 2 === 0 ? 0x263224 : 0x2c392b,
        sx + Math.cos(angle) * radius,
        height - rng.range(0.2, 1.7),
        sz + Math.sin(angle) * radius,
        rng.range(1.2, 2.2),
        rng.range(0.6, 1.3),
        rng.range(1.2, 2),
      );
    }
    addColoredBlob(parts, rng.range(1.6, 2.4), 0x1e2920, sx, height + 0.4, sz, 1.8, 0.8, 1.7);
  } else {
    addColoredBlob(parts, 0.7, 0x263029, sx, height * 0.82, sz, 1.4, 0.4, 1.3);
  }

  return mergeColored(parts);
}

function buildRockGeometry(variant: number, rng: RNG): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const tones = [0x4b5354, 0x585d57, 0x3f4645, 0x5b5d57];
  const count = rng.int(2, 4);
  for (let i = 0; i < count; i++) {
    addColoredBlob(
      parts,
      rng.range(0.7, 1.4),
      tones[(variant + i) % tones.length],
      rng.range(-0.5, 0.5),
      rng.range(0.1, 0.7),
      rng.range(-0.5, 0.5),
      rng.range(0.8, 1.7),
      rng.range(0.5, 1.1),
      rng.range(0.8, 1.6),
    );
  }
  // patch of moss
  addColoredBlob(parts, 0.5, 0x394330, rng.range(-0.4, 0.4), 0.85, rng.range(-0.4, 0.4), 1.3, 0.25, 1.2);
  return mergeColored(parts);
}

function buildShrubGeometry(variant: number, rng: RNG): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const clumps = 3 + (variant % 2);
  for (let i = 0; i < clumps; i++) {
    addColoredBlob(
      parts,
      rng.range(0.2, 0.42),
      i % 2 === 0 ? 0x37422c : 0x2a3626,
      rng.range(-0.35, 0.35),
      rng.range(0.1, 0.45),
      rng.range(-0.35, 0.35),
      rng.range(0.9, 1.5),
      rng.range(0.6, 1.1),
      rng.range(0.9, 1.5),
    );
  }
  // bare twigs
  for (let i = 0; i < 3; i++) {
    addSegment(parts, 0, 0.2, 0, rng.range(-0.5, 0.5), rng.range(0.4, 0.9), rng.range(-0.5, 0.5), 0.008, 0.018, 0x2b2118, 3);
  }
  return mergeColored(parts);
}

function buildGrassGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const blades = 6;
  for (let i = 0; i < blades; i++) {
    const angle = (i / blades) * TAU + (i % 2) * 0.3;
    const width = 0.025 + (i % 3) * 0.008;
    const height = 0.22 + (i % 4) * 0.07;
    const offsetX = Math.cos(angle) * 0.03;
    const offsetZ = Math.sin(angle) * 0.03;
    const bendX = Math.cos(angle) * 0.12;
    const bendZ = Math.sin(angle) * 0.12;
    const sideX = Math.cos(angle + Math.PI / 2) * width;
    const sideZ = Math.sin(angle + Math.PI / 2) * width;
    positions.push(
      offsetX - sideX, 0, offsetZ - sideZ,
      offsetX + sideX, 0, offsetZ + sideZ,
      offsetX + bendX, height, offsetZ + bendZ,
    );
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildTorch(rng: RNG): THREE.Group {
  const group = new THREE.Group();
  const wood = lambert(0x2e2115);
  const iron = lambert(0x2f3030);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.07, 1.65, 5), wood);
  pole.position.y = 0.82;
  pole.rotation.z = rng.range(-0.06, 0.06);
  group.add(pole);
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.12, 0.24, 6), iron);
  basket.position.y = 1.7;
  group.add(basket);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 4, 6), iron);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 1.81;
  group.add(rim);
  const crossA = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.035, 0.035), wood);
  crossA.position.y = 0.85;
  crossA.rotation.z = 0.2;
  group.add(crossA);
  const crossB = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.035, 0.6), wood);
  crossB.position.y = 0.85;
  group.add(crossB);
  return group;
}

export class World {
  readonly group = new THREE.Group();
  readonly colliders: CircleObstacle[] = [];
  readonly torches: Torch[] = [];
  readonly moonLight: THREE.DirectionalLight;
  readonly torchLights: THREE.PointLight[] = [];
  readonly flameTexture: THREE.CanvasTexture;
  readonly glowTexture: THREE.CanvasTexture;
  private readonly rng: RNG;
  private readonly staticGrid = new SpatialHash<CircleObstacle>(4.5);
  private readonly queryBuffer: CircleObstacle[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private readonly tempVec = new THREE.Vector3();
  private readonly skyDome: THREE.Mesh;
  private readonly moonSprite: THREE.Sprite;
  private readonly timeOffset = Math.random() * 100;
  private readonly motes: THREE.Points;
  private lightUpdateTimer = 0;

  constructor(scene: THREE.Scene) {
    this.rng = new RNG(WORLD.seed);
    this.group.name = 'NightForest';
    scene.add(this.group);

    scene.fog = new THREE.FogExp2(WORLD.fogColor, WORLD.fogDensity);
    scene.background = new THREE.Color(0x05080c);

    this.flameTexture = createFlameTexture();
    this.glowTexture = createGlowTexture('rgba(255,190,116,0.95)', 'rgba(150,60,18,0)');
    const moonGlow = createGlowTexture('rgba(216,230,244,0.95)', 'rgba(90,120,160,0)');

    // Sky
    const skyGeo = new THREE.SphereGeometry(145, 24, 12);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: false,
      fog: false,
      uniforms: {
        uHorizon: { value: new THREE.Color(0x0a1016) },
        uZenith: { value: new THREE.Color(0x010207) },
        uGlow: { value: new THREE.Color(0x152433) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vWorld = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uHorizon;
        uniform vec3 uZenith;
        uniform vec3 uGlow;
        varying vec3 vWorld;
        void main() {
          float h = clamp(vWorld.y, -0.2, 1.0);
          vec3 col = mix(uHorizon, uZenith, smoothstep(-0.05, 0.85, h));
          float band = exp(-pow((h - 0.02) * 8.0, 2.0));
          col += uGlow * band * 0.35;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyDome.renderOrder = -10;
    this.skyDome.frustumCulled = false;
    this.group.add(this.skyDome);

    // Stars
    const starCount = 260;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = this.rng.range(0, TAU);
      const phi = Math.acos(this.rng.range(0.05, 0.95));
      const radius = 120;
      starPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * radius;
      starPositions[i * 3 + 1] = Math.cos(phi) * radius;
      starPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * radius;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0x8194a6,
      size: 1.4,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.7,
      fog: false,
      depthWrite: false,
    });
    const stars = new THREE.Points(starGeo, starMat);
    stars.renderOrder = -9;
    this.group.add(stars);

    // Moon
    const moonMat = new THREE.SpriteMaterial({
      map: moonGlow,
      color: 0xcddaea,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
      blending: THREE.AdditiveBlending,
      opacity: 0.9,
    });
    this.moonSprite = new THREE.Sprite(moonMat);
    this.moonSprite.position.set(-58, 64, -42);
    this.moonSprite.scale.set(26, 26, 1);
    this.moonSprite.renderOrder = -8;
    this.group.add(this.moonSprite);

    // Lights
    const hemi = new THREE.HemisphereLight(WORLD.ambientSky, WORLD.ambientGround, WORLD.ambientIntensity);
    scene.add(hemi);
    this.moonLight = new THREE.DirectionalLight(WORLD.moonColor, WORLD.moonIntensity);
    this.moonLight.position.set(-34, 46, -26);
    this.moonLight.castShadow = false;
    scene.add(this.moonLight);
    const fill = new THREE.DirectionalLight(0x44596d, 0.62);
    fill.position.set(20, 14, 28);
    scene.add(fill);

    for (let i = 0; i < 4; i++) {
      const light = new THREE.PointLight(0xff7f3d, 0, 15, 2);
      scene.add(light);
      this.torchLights.push(light);
    }

    this.buildGround();
    this.buildTrees();
    this.buildRocks();
    this.buildShrubs();
    this.buildGrassAndLeaves();
    this.buildDebris();
    this.buildTorches();
    this.buildMist();

    // drifting motes catch the moonlight above the clearing
    const moteCount = 90;
    const motePositions = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const angle = this.rng.range(0, TAU);
      const radius = this.rng.range(4, 31);
      motePositions[i * 3] = Math.cos(angle) * radius;
      motePositions[i * 3 + 1] = this.rng.range(0.6, 5.5);
      motePositions[i * 3 + 2] = Math.sin(angle) * radius;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
    const moteMat = new THREE.PointsMaterial({
      color: 0x93a7b8,
      size: 1.3,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      fog: false,
    });
    this.motes = new THREE.Points(moteGeo, moteMat);
    this.motes.renderOrder = 2;
    this.group.add(this.motes);

    for (const collider of this.colliders) {
      this.staticGrid.insert(collider);
    }
  }

  private buildGround(): void {
    const geo = new THREE.PlaneGeometry(WORLD.groundSize, WORLD.groundSize, WORLD.groundSegments, WORLD.groundSegments);
    geo.rotateX(-Math.PI / 2);
    const position = geo.getAttribute('position') as THREE.BufferAttribute;
    const colors = new Float32Array(position.count * 3);
    const color = new THREE.Color();
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const z = position.getZ(i);
      const y = terrainHeight(x, z);
      position.setY(i, y);
      const dist = Math.sqrt(x * x + z * z);
      const noise = this.rng.next();
      const patch = groundColorNoise(x * 0.09 + 3.1, z * 0.09 + 7.4);
      const patch2 = groundColorNoise(x * 0.23 + 16.7, z * 0.23 + 2.1);
      const centerClearing = clamp(1 - Math.abs(dist - 8) / 13, 0, 1);
      const base = 0.27 + noise * 0.055 + centerClearing * 0.05 + patch * 0.06;
      color.setRGB(base * (0.82 + patch * 0.16), base * (0.88 + patch2 * 0.08), base * (0.68 + patch * 0.1));
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const texture = createGroundTexture();
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(26, 26);
    const material = new THREE.MeshLambertMaterial({
      map: texture,
      vertexColors: true,
      color: 0xffffff,
      flatShading: true,
    });
    patchPS1Material(material);
    const ground = new THREE.Mesh(geo, material);
    ground.name = 'ForestFloor';
    ground.receiveShadow = false;
    ground.frustumCulled = false;
    this.group.add(ground);

    // A ring of rough stones marks the deepest part of the clearing.
    const ringGeo = new THREE.TorusGeometry(14.6, 0.13, 4, 48);
    const ring = new THREE.Mesh(ringGeo, basic(0x16150f, { transparent: true, opacity: 0.35 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = terrainHeight(14.6, 0) + 0.05;
    ring.visible = false;
    this.group.add(ring);
  }

  private createInstanced(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    count: number,
    name: string,
  ): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    this.group.add(mesh);
    return mesh;
  }

  private setInstance(
    mesh: THREE.InstancedMesh,
    index: number,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    rx: number,
    ry: number,
    rz: number,
    tint: number,
  ): void {
    this.dummy.position.set(x, y, z);
    this.dummy.rotation.set(rx, ry, rz);
    this.dummy.scale.set(sx, sy, sz);
    this.dummy.updateMatrix();
    mesh.setMatrixAt(index, this.dummy.matrix);
    if (mesh.instanceColor || index === 0) {
      this.color.set(tint);
      mesh.setColorAt(index, this.color);
    }
  }

  private buildTrees(): void {
    const variantGeos: THREE.BufferGeometry[] = [];
    for (let v = 0; v < 4; v++) variantGeos.push(buildTreeGeometry(v, this.rng));
    const placements: Array<{ v: number; x: number; z: number; s: number; ry: number; rx: number; rz: number; tint: number }>[] = [[], [], [], []];

    const boundary = WORLD.treeCount - WORLD.innerTreeCount;
    for (let i = 0; i < boundary; i++) {
      const angle = this.rng.range(0, TAU);
      const radius = this.rng.range(33.5, 53);
      const variant = this.rng.int(0, 3);
      const scale = this.rng.range(0.82, 1.4) * (radius < 38 ? 1.15 : 1);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      placements[variant].push({
        v: variant,
        x,
        z,
        s: scale,
        ry: this.rng.range(0, TAU),
        rx: this.rng.range(-0.04, 0.04),
        rz: this.rng.range(-0.04, 0.04),
        tint: this.rng.range(0.7, 1.02),
      });
      if (radius < 37) {
        this.colliders.push({ x, z, radius: 0.44 * scale + 0.25, height: 8 * scale });
      }
    }

    for (let i = 0; i < WORLD.innerTreeCount; i++) {
      let x = 0;
      let z = 0;
      let tries = 0;
      do {
        const angle = this.rng.range(0, TAU);
        const radius = this.rng.range(13, 29);
        x = Math.cos(angle) * radius;
        z = Math.sin(angle) * radius;
        tries++;
      } while (tries < 20 && this.collidesStatic(x, z, 4.5));
      const variant = this.rng.int(0, 3);
      const scale = this.rng.range(1.0, 1.45);
      placements[variant].push({
        v: variant,
        x,
        z,
        s: scale,
        ry: this.rng.range(0, TAU),
        rx: this.rng.range(-0.03, 0.03),
        rz: this.rng.range(-0.05, 0.05),
        tint: this.rng.range(0.72, 0.98),
      });
      this.colliders.push({ x, z, radius: 0.52 * scale + 0.3, height: 9 * scale });
    }

    // A handful of ancient gnarled trees give the clearing a stronger silhouette.
    for (let i = 0; i < 4; i++) {
      let x = 0;
      let z = 0;
      let tries = 0;
      do {
        const angle = this.rng.range(0, TAU);
        const radius = this.rng.range(17, 28);
        x = Math.cos(angle) * radius;
        z = Math.sin(angle) * radius;
        tries++;
      } while (tries < 24 && this.collidesStatic(x, z, 5));
      const variant = 3;
      const scale = this.rng.range(1.55, 1.9);
      placements[variant].push({
        v: variant,
        x,
        z,
        s: scale,
        ry: this.rng.range(0, TAU),
        rx: this.rng.range(-0.04, 0.04),
        rz: this.rng.range(-0.06, 0.06),
        tint: this.rng.range(0.7, 0.95),
      });
      this.colliders.push({ x, z, radius: 0.56 * scale + 0.35, height: 10 * scale });
    }

    const material = lambert(0xffffff, { vertexColors: true });
    for (let v = 0; v < 4; v++) {
      const list = placements[v];
      const mesh = this.createInstanced(variantGeos[v], material, list.length, `Trees_${v}`);
      list.forEach((p, index) => {
        this.setInstance(
          mesh,
          index,
          p.x,
          terrainHeight(p.x, p.z) - 0.1,
          p.z,
          p.s,
          p.s * this.rng.range(0.92, 1.1),
          p.s,
          p.rx,
          p.ry,
          p.rz,
          p.tint,
        );
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    // Fallen logs near the arena edge
    const logMat = lambert(0x2a2017);
    for (let i = 0; i < 6; i++) {
      const angle = this.rng.range(0, TAU);
      const radius = this.rng.range(20, 29);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const len = this.rng.range(3, 5.5);
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, len, 6), logMat);
      log.rotation.set(Math.PI / 2 + this.rng.range(-0.1, 0.1), 0, this.rng.range(0, TAU));
      log.position.set(x, terrainHeight(x, z) + 0.25, z);
      this.group.add(log);
      this.colliders.push({ x, z, radius: 0.6, height: 1 });
    }
  }

  private buildRocks(): void {
    const geos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 3; i++) geos.push(buildRockGeometry(i, this.rng));
    const placements: Array<{ v: number; x: number; z: number; s: number; ry: number; rz: number; tint: number }>[] = [[], [], []];
    for (let i = 0; i < WORLD.rockCount; i++) {
      const boundary = i < WORLD.rockCount * 0.55;
      const angle = this.rng.range(0, TAU);
      const radius = boundary ? this.rng.range(31, 42) : this.rng.range(12, 30);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (!boundary && Math.sqrt(x * x + z * z) < 12) continue;
      const v = this.rng.int(0, 2);
      const s = boundary ? this.rng.range(1.2, 2.7) : this.rng.range(0.4, 1.3);
      placements[v].push({
        v,
        x,
        z,
        s,
        ry: this.rng.range(0, TAU),
        rz: this.rng.range(-0.1, 0.1),
        tint: this.rng.range(0.65, 1),
      });
      if (s > 0.85 && radius < 37) {
        this.colliders.push({ x, z, radius: s * 0.75, height: s * 1.1 });
      }
    }
    const material = lambert(0xffffff, { vertexColors: true });
    for (let v = 0; v < 3; v++) {
      const list = placements[v];
      const mesh = this.createInstanced(geos[v], material, list.length, `Rocks_${v}`);
      list.forEach((p, index) => {
        this.setInstance(
          mesh,
          index,
          p.x,
          terrainHeight(p.x, p.z) - 0.12 * p.s,
          p.z,
          p.s,
          p.s * this.rng.range(0.65, 1.05),
          p.s * this.rng.range(0.9, 1.2),
          0,
          p.ry,
          p.rz,
          p.tint,
        );
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  private buildShrubs(): void {
    const variants = [buildShrubGeometry(0, this.rng), buildShrubGeometry(1, this.rng)];
    const placements: Array<{ v: number; x: number; z: number; s: number; ry: number; tint: number }>[] = [[], []];
    for (let i = 0; i < WORLD.bushCount; i++) {
      const angle = this.rng.range(0, TAU);
      const radius = this.rng.range(5, 37);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const v = this.rng.int(0, 1);
      placements[v].push({ v, x, z, s: this.rng.range(0.55, 1.25), ry: this.rng.range(0, TAU), tint: this.rng.range(0.8, 1.15) });
    }
    const material = lambert(0xffffff, { vertexColors: true });
    for (let v = 0; v < 2; v++) {
      const list = placements[v];
      const mesh = this.createInstanced(variants[v], material, list.length, `Shrubs_${v}`);
      list.forEach((p, index) => {
        this.setInstance(
          mesh,
          index,
          p.x,
          terrainHeight(p.x, p.z),
          p.z,
          p.s,
          p.s,
          p.s,
          0,
          p.ry,
          0,
          p.tint,
        );
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  private buildGrassAndLeaves(): void {
    const grassGeo = buildGrassGeometry();
    const grassMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      flatShading: true,
    });
    patchPS1Material(grassMat);
    const grass = this.createInstanced(grassGeo, grassMat, WORLD.grassCount, 'Grass');
    for (let i = 0; i < WORLD.grassCount; i++) {
      const angle = this.rng.range(0, TAU);
      const radius = this.rng.range(2.5, 36);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const scale = this.rng.range(0.7, 1.8);
      this.color.setHSL(this.rng.range(0.15, 0.25), this.rng.range(0.14, 0.32), this.rng.range(0.17, 0.3));
      this.setInstance(
        grass,
        i,
        x,
        terrainHeight(x, z),
        z,
        scale,
        scale * this.rng.range(0.8, 1.5),
        scale,
        0,
        this.rng.range(0, TAU),
        0,
        this.color.getHex(),
      );
    }
    grass.instanceMatrix.needsUpdate = true;
    if (grass.instanceColor) grass.instanceColor.needsUpdate = true;

    // fallen leaves
    const leafGeo = new THREE.PlaneGeometry(0.12, 0.2);
    leafGeo.rotateX(-Math.PI / 2);
    const leafMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      flatShading: true,
    });
    patchPS1Material(leafMat);
    const leaves = this.createInstanced(leafGeo, leafMat, WORLD.leafCount, 'LeafLitter');
    const leafColors = [0x6b4a2b, 0x7b5731, 0x4c3220, 0x835d3c, 0x5a3c23, 0x4c3a24];
    for (let i = 0; i < WORLD.leafCount; i++) {
      const angle = this.rng.range(0, TAU);
      const radius = this.rng.range(3, 36);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      this.color.setHex(leafColors[this.rng.int(0, leafColors.length - 1)]);
      this.setInstance(
        leaves,
        i,
        x,
        terrainHeight(x, z) + 0.02,
        z,
        this.rng.range(0.6, 1.5),
        1,
        this.rng.range(0.6, 1.5),
        this.rng.range(-0.08, 0.08),
        this.rng.range(0, TAU),
        this.rng.range(-0.08, 0.08),
        this.color.getHex(),
      );
    }
    leaves.instanceMatrix.needsUpdate = true;
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;

    // Broken branches
    const branchGeo = new THREE.CylinderGeometry(0.025, 0.05, 1.1, 4);
    const branchMat = lambert(0x302318);
    const branches = this.createInstanced(branchGeo, branchMat, WORLD.branchCount, 'BrokenBranches');
    for (let i = 0; i < WORLD.branchCount; i++) {
      const angle = this.rng.range(0, TAU);
      const radius = this.rng.range(4, 35);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      this.setInstance(
        branches,
        i,
        x,
        terrainHeight(x, z) + 0.05,
        z,
        this.rng.range(0.5, 1.5),
        1,
        this.rng.range(0.5, 1.2),
        Math.PI / 2 + this.rng.range(-0.3, 0.3),
        this.rng.range(0, TAU),
        this.rng.range(-0.2, 0.2),
        0xffffff,
      );
    }
    branches.instanceMatrix.needsUpdate = true;
  }

  private buildDebris(): void {
    const steel = lambert(0x6a6f72);
    const steelDark = lambert(0x3c3b35);
    const wood = lambert(0x3a291b);
    const leather = lambert(0x2e2118);
    const shieldColors = [0x3e3a2d, 0x343a37, 0x3b2a20];

    for (let i = 0; i < 11; i++) {
      const angle = this.rng.range(0, TAU);
      const radius = this.rng.range(7, 27);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const y = terrainHeight(x, z);
      const group = new THREE.Group();
      group.position.set(x, y, z);
      group.rotation.y = this.rng.range(0, TAU);
      if (i % 3 === 0) {
        // fallen kite shield
        const shield = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.72, 0.06), lambert(shieldColors[i % shieldColors.length]));
        shield.position.y = 0.36;
        shield.rotation.z = Math.PI / 2.4;
        group.add(shield);
        const rim = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.64, 0.075), steelDark);
        rim.position.set(0, 0.36, 0.005);
        rim.rotation.z = Math.PI / 2.4;
        group.add(rim);
      } else {
        // broken sword planted in the mud
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.85, 0.02), steel);
        blade.position.y = 0.42;
        blade.rotation.z = this.rng.range(-0.35, 0.35);
        group.add(blade);
        const guard = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.04, 0.05), steelDark);
        guard.position.y = 0.84;
        guard.rotation.z = blade.rotation.z;
        group.add(guard);
        const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.22, 5), leather);
        grip.position.y = 0.96;
        grip.rotation.z = blade.rotation.z;
        group.add(grip);
        if (i === 4) {
          blade.scale.y = 0.55;
          blade.position.y = 0.3;
        }
      }
      if (i === 2 || i === 7) {
        const woodShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 1.8, 4), wood);
        woodShaft.rotation.z = Math.PI / 2.3;
        woodShaft.position.y = 0.08;
        group.add(woodShaft);
      }
      this.group.add(group);
    }
  }

  private buildTorches(): void {
    for (let i = 0; i < WORLD.torchCount; i++) {
      let angle = (i / WORLD.torchCount) * TAU + 0.35;
      let radius = 23 + (i % 2) * 4.5;
      let x = Math.cos(angle) * radius;
      let z = Math.sin(angle) * radius;
      let tries = 0;
      while (tries < 12 && this.collidesStatic(x, z, 1.4)) {
        angle += 0.38;
        radius += 0.9;
        x = Math.cos(angle) * radius;
        z = Math.sin(angle) * radius;
        tries++;
      }
      const y = terrainHeight(x, z);
      const group = buildTorch(this.rng);
      group.position.set(x, y, z);
      group.rotation.y = this.rng.range(0, TAU);
      this.group.add(group);

      const flameMat = new THREE.SpriteMaterial({
        map: this.flameTexture,
        color: 0xffc078,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.92,
      });
      const flame = new THREE.Sprite(flameMat);
      flame.position.set(0, 1.92, 0);
      flame.scale.set(0.5, 0.9, 1);
      group.add(flame);
      const glowMat = new THREE.SpriteMaterial({
        map: this.glowTexture,
        color: 0xb45a25,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.32,
      });
      const glow = new THREE.Sprite(glowMat);
      glow.position.set(0, 1.9, 0);
      glow.scale.set(3.4, 3.4, 1);
      group.add(glow);

      // faint embers above the bowl
      const emberGeo = new THREE.BufferGeometry();
      const emberPositions = new Float32Array(6 * 3);
      for (let e = 0; e < 6; e++) {
        emberPositions[e * 3] = this.rng.range(-0.2, 0.2);
        emberPositions[e * 3 + 1] = this.rng.range(1.9, 2.7);
        emberPositions[e * 3 + 2] = this.rng.range(-0.2, 0.2);
      }
      emberGeo.setAttribute('position', new THREE.BufferAttribute(emberPositions, 3));
      const embers = new THREE.Points(
        emberGeo,
        new THREE.PointsMaterial({ color: 0xc56a38, size: 0.035, transparent: true, opacity: 0.75, depthWrite: false }),
      );
      group.add(embers);

      this.torches.push({ x, z, y, group, flame, glow, seed: this.rng.range(0, 100), baseScale: this.rng.range(0.9, 1.15) });
    }
  }

  private buildMist(): void {
    const texture = createGlowTexture('rgba(96,120,140,0.55)', 'rgba(8,15,22,0)');
    const material = new THREE.MeshBasicMaterial({
      map: texture,
      color: 0x8ea3b4,
      transparent: true,
      opacity: 0.075,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.NormalBlending,
      fog: true,
    });
    const geometry = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 12; i++) {
      const angle = this.rng.range(0, TAU);
      const radius = this.rng.range(7, 32);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const mist = new THREE.Mesh(geometry, material);
      mist.rotation.x = -Math.PI / 2;
      mist.rotation.z = this.rng.range(0, TAU);
      mist.position.set(x, terrainHeight(x, z) + 0.3 + this.rng.range(0, 0.5), z);
      mist.scale.set(this.rng.range(7, 15), this.rng.range(4, 9), 1);
      mist.renderOrder = 1;
      this.group.add(mist);
    }
  }

  private collidesStatic(x: number, z: number, radius: number): boolean {
    for (const c of this.colliders) {
      const dx = c.x - x;
      const dz = c.z - z;
      if (dx * dx + dz * dz < (c.radius + radius) * (c.radius + radius)) return true;
    }
    return false;
  }

  getHeight(x: number, z: number): number {
    return terrainHeight(x, z);
  }

  getObstaclesNear(x: number, z: number, radius: number): CircleObstacle[] {
    return this.staticGrid.query(x, z, radius, this.queryBuffer);
  }

  /**
   * Resolve a moving circle against tree trunks, boulders and the dense forest
   * boundary. Returns the corrected coordinates via the passed vector.
   */
  resolveMovement(position: THREE.Vector3, radius: number): THREE.Vector3 {
    const maxRadius = WORLD.hardRadius;
    const dist = Math.hypot(position.x, position.z);
    if (dist > maxRadius) {
      const scale = maxRadius / dist;
      position.x *= scale;
      position.z *= scale;
    }
    const near = this.getObstaclesNear(position.x, position.z, radius + 2.2);
    for (let iteration = 0; iteration < 2; iteration++) {
      for (const obstacle of near) {
        const dx = position.x - obstacle.x;
        const dz = position.z - obstacle.z;
        const minDist = radius + obstacle.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 < minDist * minDist) {
          const d = Math.sqrt(d2) || 0.0001;
          const push = (minDist - d) / d;
          position.x += dx * push;
          position.z += dz * push;
        }
      }
    }
    const outer = Math.hypot(position.x, position.z);
    if (outer > maxRadius) {
      const scale = maxRadius / outer;
      position.x *= scale;
      position.z *= scale;
    }
    return position;
  }

  /** Segment vs. trunk/rock circles; used to pull the camera in. */
  cameraOcclusion(ax: number, az: number, bx: number, bz: number, padding: number): number {
    const midX = (ax + bx) * 0.5;
    const midZ = (az + bz) * 0.5;
    const length = Math.hypot(bx - ax, bz - az);
    const near = this.getObstaclesNear(midX, midZ, length * 0.5 + padding + 2.5);
    const dx = bx - ax;
    const dz = bz - az;
    const a = dx * dx + dz * dz;
    if (a < 0.0001) return 1;
    let best = 1;
    for (const obstacle of near) {
      const fx = ax - obstacle.x;
      const fz = az - obstacle.z;
      const r = obstacle.radius + padding;
      const b = 2 * (fx * dx + fz * dz);
      const c = fx * fx + fz * fz - r * r;
      const disc = b * b - 4 * a * c;
      if (disc < 0) continue;
      const sqrt = Math.sqrt(disc);
      const t1 = (-b - sqrt) / (2 * a);
      if (t1 > 0.02 && t1 < best) best = t1;
    }
    return best;
  }

  getSpawnPoint(rng: RNG, minRadius = WORLD.enemySpawnRadiusMin, maxRadius = WORLD.enemySpawnRadiusMax): THREE.Vector3 {
    for (let attempt = 0; attempt < 20; attempt++) {
      const angle = rng.range(0, TAU);
      const radius = rng.range(minRadius, maxRadius);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      let blocked = false;
      for (const c of this.colliders) {
        const dx = c.x - x;
        const dz = c.z - z;
        if (dx * dx + dz * dz < (c.radius + 0.9) * (c.radius + 0.9)) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return new THREE.Vector3(x, terrainHeight(x, z), z);
    }
    const angle = rng.range(0, TAU);
    return new THREE.Vector3(Math.cos(angle) * 32, terrainHeight(Math.cos(angle) * 32, Math.sin(angle) * 32), Math.sin(angle) * 32);
  }

  update(dt: number, elapsed: number, playerPosition: THREE.Vector3): void {
    // Flames
    for (let i = 0; i < this.torches.length; i++) {
      const torch = this.torches[i];
      const flicker =
        1 + Math.sin(elapsed * 11 + torch.seed) * 0.09 + Math.sin(elapsed * 23.7 + torch.seed * 2) * 0.05 + Math.sin(elapsed * 7.1 + torch.seed * 5) * 0.04;
      torch.flame.scale.set(0.5 * torch.baseScale * flicker, 0.9 * torch.baseScale * flicker, 1);
      torch.flame.material.rotation = Math.sin(elapsed * 3 + torch.seed) * 0.06;
      torch.glow.material.opacity = 0.26 + flicker * 0.07;
      torch.glow.scale.setScalar(3.2 + flicker * 0.5);
    }

    // Assign the four point lights to the nearest braziers. This keeps the
    // dynamic light count fixed while every torch remains visually lit.
    this.lightUpdateTimer -= dt;
    if (this.lightUpdateTimer <= 0) {
      this.lightUpdateTimer = 0.12;
      const nearest = this.tempVec;
      const sorted = this.torches
        .map((t) => {
          nearest.set(t.x - playerPosition.x, 0, t.z - playerPosition.z);
          return { torch: t, dist: nearest.lengthSq() };
        })
        .sort((a, b) => a.dist - b.dist);
      for (let i = 0; i < this.torchLights.length; i++) {
        const light = this.torchLights[i];
        const entry = sorted[i];
        if (!entry) {
          light.intensity = 0;
          continue;
        }
        light.position.set(entry.torch.x, entry.torch.y + 1.95, entry.torch.z);
        const flicker = 0.84 + Math.sin(elapsed * 13 + entry.torch.seed) * 0.08 + Math.sin(elapsed * 21 + entry.torch.seed * 2) * 0.05;
        const falloff = clamp(1 - Math.sqrt(entry.dist) / 42, 0.15, 1);
        light.intensity = 22 * flicker * falloff;
        light.distance = 16;
      }
    }

    // moon sprite drifts very slowly for an uneasy sky
    this.moonSprite.material.opacity = 0.82 + Math.sin(elapsed * 0.14 + this.timeOffset) * 0.08;
    this.motes.rotation.y = elapsed * 0.012;
    this.motes.position.y = Math.sin(elapsed * 0.25) * 0.18;
  }

  getTorchLightCount(): number {
    return this.torchLights.length;
  }
}
