export const TAU = Math.PI * 2;

export const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const invLerp = (a: number, b: number, v: number): number => (v - a) / (b - a);
export const smoothstep = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};
export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
export const easeInCubic = (t: number): number => Math.pow(clamp(t, 0, 1), 3);
export const easeInOutCubic = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
export const easeOutBack = (t: number): number => {
  const c1 = 1.20158;
  const c3 = c1 + 1;
  const x = clamp(t, 0, 1) - 1;
  return 1 + c3 * x * x * x + c1 * x * x;
};

/** Frame-rate independent exponential damping. */
export const damp = (current: number, target: number, lambda: number, dt: number): number =>
  lerp(current, target, 1 - Math.exp(-lambda * dt));

export const dampAngle = (current: number, target: number, lambda: number, dt: number): number => {
  const delta = shortestAngle(target - current);
  return current + delta * (1 - Math.exp(-lambda * dt));
};

export const shortestAngle = (a: number): number => {
  let x = a % TAU;
  if (x > Math.PI) x -= TAU;
  if (x < -Math.PI) x += TAU;
  return x;
};

export const angleDiff = (a: number, b: number): number => Math.abs(shortestAngle(a - b));

export const distance2D = (ax: number, az: number, bx: number, bz: number): number => {
  const dx = bx - ax;
  const dz = bz - az;
  return Math.sqrt(dx * dx + dz * dz);
};

export const distanceSq2D = (ax: number, az: number, bx: number, bz: number): number => {
  const dx = bx - ax;
  const dz = bz - az;
  return dx * dx + dz * dz;
};

export const pointInSector = (
  fromX: number,
  fromZ: number,
  facing: number,
  range: number,
  arc: number,
  targetX: number,
  targetZ: number,
  targetRadius = 0,
): boolean => {
  const dx = targetX - fromX;
  const dz = targetZ - fromZ;
  const dist = Math.sqrt(dx * dx + dz * dz);
  if (dist > range + targetRadius) return false;
  if (dist < 0.0001) return true;
  if (arc >= Math.PI * 1.98) return true;
  const angle = Math.atan2(dx, dz);
  return angleDiff(angle, facing) <= arc * 0.5;
};

/** Closest point on a 2D segment; used for swept sword hit tests. */
export const segmentPointDistanceSq = (
  ax: number,
  az: number,
  bx: number,
  bz: number,
  px: number,
  pz: number,
): number => {
  const abx = bx - ax;
  const abz = bz - az;
  const lengthSq = abx * abx + abz * abz;
  if (lengthSq < 1e-6) {
    const dx = px - ax;
    const dz = pz - az;
    return dx * dx + dz * dz;
  }
  let t = ((px - ax) * abx + (pz - az) * abz) / lengthSq;
  t = clamp(t, 0, 1);
  const cx = ax + abx * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return dx * dx + dz * dz;
};

export const randRange = (min: number, max: number): number => min + Math.random() * (max - min);
export const randInt = (min: number, max: number): number => Math.floor(min + Math.random() * (max - min + 1));
export const randomSign = (): number => (Math.random() < 0.5 ? -1 : 1);
export const choose = <T>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
