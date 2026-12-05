import * as THREE from 'three';
import { RNG } from './rng';

/**
 * Shared uniforms injected into every lit material. This is what gives the
 * geometry its subtle PS1-era vertex wobble without a custom renderer.
 */
export const ps1Uniforms = {
  uPs1Time: { value: 0 },
  uPs1Jitter: { value: 1 },
};

const materialCache = new Map<string, THREE.Material>();

export interface MaterialOptions {
  vertexColors?: boolean;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
  emissive?: number;
  emissiveIntensity?: number;
  depthWrite?: boolean;
  fog?: boolean;
}

export function patchPS1Material(material: THREE.Material): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPs1Time = ps1Uniforms.uPs1Time;
    shader.uniforms.uPs1Jitter = ps1Uniforms.uPs1Jitter;
    shader.vertexShader =
      'uniform float uPs1Time;\nuniform float uPs1Jitter;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        /* glsl */ `
        vec4 mvPosition = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          mvPosition = instanceMatrix * mvPosition;
        #endif
        mvPosition = modelViewMatrix * mvPosition;

        float wobbleX = sin(position.x * 5.3 + position.y * 3.7 + uPs1Time * 1.9);
        float wobbleY = cos(position.z * 4.1 + position.x * 2.9 + uPs1Time * 1.4);
        float depthFactor = min(-mvPosition.z, 14.0);
        mvPosition.x += wobbleX * 0.0016 * depthFactor * uPs1Jitter;
        mvPosition.y += wobbleY * 0.0012 * depthFactor * uPs1Jitter;

        gl_Position = projectionMatrix * mvPosition;
      `,
      );
  };
  material.customProgramCacheKey = () => 'ps1-v2';
}

function patchShared(material: THREE.Material): void {
  patchPS1Material(material);
}

export function lambert(color: number, options: MaterialOptions = {}): THREE.MeshLambertMaterial {
  const key = `lambert:${color}:${options.vertexColors ? 1 : 0}:${options.transparent ? 1 : 0}:${options.opacity ?? 1}:${options.side ?? 0}:${options.emissive ?? 0}:${options.emissiveIntensity ?? 0}:${options.depthWrite === false ? 0 : 1}:${options.fog === false ? 0 : 1}`;
  const cached = materialCache.get(key);
  if (cached) return cached as THREE.MeshLambertMaterial;
  const material = new THREE.MeshLambertMaterial({
    color,
    flatShading: true,
    vertexColors: options.vertexColors ?? false,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    side: options.side ?? THREE.FrontSide,
    emissive: options.emissive ?? 0x000000,
    emissiveIntensity: options.emissiveIntensity ?? 1,
    depthWrite: options.depthWrite !== false,
    fog: options.fog !== false,
  });
  patchShared(material);
  materialCache.set(key, material);
  return material;
}

export function basic(
  color: number,
  options: { transparent?: boolean; opacity?: number; additive?: boolean; depthWrite?: boolean } = {},
): THREE.MeshBasicMaterial {
  const key = `basic:${color}:${options.transparent ? 1 : 0}:${options.opacity ?? 1}:${options.additive ? 1 : 0}:${options.depthWrite === false ? 0 : 1}`;
  const cached = materialCache.get(key);
  if (cached) return cached as THREE.MeshBasicMaterial;
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: options.transparent ?? false,
    opacity: options.opacity ?? 1,
    blending: options.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    depthWrite: options.depthWrite !== false,
    fog: true,
    side: THREE.DoubleSide,
  });
  materialCache.set(key, material);
  return material;
}

export function clearMaterialCache(): void {
  for (const material of materialCache.values()) material.dispose();
  materialCache.clear();
}

export function makeCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  draw(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestMipmapNearestFilter;
  texture.generateMipmaps = true;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
}

export function createGroundTexture(): THREE.CanvasTexture {
  const rng = new RNG(8811);
  return makeCanvasTexture(
    64,
    64,
    (ctx) => {
      ctx.fillStyle = '#3b4031';
      ctx.fillRect(0, 0, 64, 64);
      const colors = ['#2b3024', '#45483a', '#4a4635', '#2a2d23', '#514838', '#353d2e', '#3b2f23'];
      for (let i = 0; i < 190; i++) {
        ctx.fillStyle = colors[rng.int(0, colors.length - 1)];
        const x = rng.int(0, 63);
        const y = rng.int(0, 63);
        const w = rng.int(1, 5);
        const h = rng.int(1, 3);
        ctx.globalAlpha = rng.range(0.25, 0.8);
        ctx.fillRect(x, y, w, h);
      }
      ctx.globalAlpha = 1;
      // scattered dead leaves
      const leaf = ['#4a3520', '#5a4025', '#3c2d1c', '#51351f'];
      for (let i = 0; i < 26; i++) {
        ctx.fillStyle = leaf[rng.int(0, leaf.length - 1)];
        ctx.globalAlpha = rng.range(0.3, 0.75);
        ctx.fillRect(rng.int(0, 62), rng.int(0, 62), rng.int(1, 3), 1);
      }
      ctx.globalAlpha = 1;
      // a few cracks
      ctx.strokeStyle = 'rgba(8,9,7,0.55)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        let x = rng.int(0, 63);
        let y = rng.int(0, 63);
        ctx.moveTo(x, y);
        for (let j = 0; j < 4; j++) {
          x += rng.int(-4, 4);
          y += rng.int(2, 6);
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    },
    22,
    22,
  );
}

export function createFlameTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 24;
  canvas.height = 32;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 24, 32);
  const rows = [
    { y: 2, w: 4, color: 'rgba(255,236,180,0.95)' },
    { y: 5, w: 7, color: 'rgba(255,210,120,0.95)' },
    { y: 8, w: 10, color: 'rgba(245,178,84,0.9)' },
    { y: 12, w: 12, color: 'rgba(220,130,50,0.85)' },
    { y: 17, w: 14, color: 'rgba(175,76,26,0.65)' },
    { y: 23, w: 12, color: 'rgba(100,30,10,0.35)' },
  ];
  for (const row of rows) {
    ctx.fillStyle = row.color;
    ctx.fillRect((24 - row.w) / 2, row.y, row.w, 6);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
}

export function createGlowTexture(inner = 'rgba(210,230,255,1)', outer = 'rgba(120,160,210,0)'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  gradient.addColorStop(0, inner);
  gradient.addColorStop(0.18, inner);
  gradient.addColorStop(0.45, 'rgba(150,180,220,0.32)');
  gradient.addColorStop(1, outer);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

export function createShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(32, 32, 2, 32, 32, 31);
  gradient.addColorStop(0, 'rgba(0,0,0,0.72)');
  gradient.addColorStop(0.55, 'rgba(0,0,0,0.4)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

export function createPartTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 16, 16);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(3, 3, 10, 10);
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.fillRect(1, 1, 14, 2);
  ctx.fillRect(1, 13, 14, 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  return texture;
}
