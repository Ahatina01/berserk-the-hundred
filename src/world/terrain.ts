import { createNoise2D, RNG } from '../utils/rng';
import { clamp, smoothstep } from '../utils/math';
import { WORLD } from '../config/gameConfig';

const noise = createNoise2D(WORLD.seed);
const detailNoise = createNoise2D(WORLD.seed + 77);

/** Shared terrain height function used by rendering, entities and camera. */
export function terrainHeight(x: number, z: number): number {
  const distance = Math.sqrt(x * x + z * z);
  const broad = (noise(x * 0.045 + 13.7, z * 0.045 + 4.2) - 0.5) * 2.9;
  const medium = (noise(x * 0.12 - 7.1, z * 0.12 + 18.3) - 0.5) * 0.85;
  const fine = (detailNoise(x * 0.36, z * 0.36) - 0.5) * 0.2;
  const openFactor = 0.16 + 0.84 * smoothstep(clamp((distance - 5) / 18, 0, 1));
  const rise = smoothstep(clamp((distance - 31) / 12, 0, 1)) * 2.6;
  return (broad + medium + fine) * openFactor + rise;
}

/** Slight angle variation for the whole arena, kept flat in the centre. */
export function terrainTilt(x: number, z: number): number {
  return (noise(x * 0.018, z * 0.018) - 0.5) * 0.16;
}

export function randomGroundPoint(rng: RNG, minRadius: number, maxRadius: number): { x: number; z: number; r: number; a: number } {
  const a = rng.range(0, Math.PI * 2);
  const r = Math.sqrt(rng.range(minRadius * minRadius, maxRadius * maxRadius));
  return { x: Math.cos(a) * r, z: Math.sin(a) * r, r, a };
}
