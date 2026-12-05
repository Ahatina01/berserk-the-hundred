import { Vector3 } from 'three';
import { clamp } from '../utils/math';
import { GREATSWORD_BLADE_WIDTH } from '../models/WeaponModels';

// Half the width of the blade, including its bevels.
const BLADE_RADIUS = GREATSWORD_BLADE_WIDTH / 2;
const MAX_SAMPLE_TRAVEL = 0.06;

export class BladeSweep {
  private readonly base = new Vector3();
  private readonly tip = new Vector3();
  private readonly point = new Vector3();
  private readonly direction = new Vector3();
  private readonly offset = new Vector3();
  private readonly axisEnd = new Vector3();
  private readonly startBase = new Vector3();
  private readonly startTip = new Vector3();
  private readonly endBase = new Vector3();
  private readonly endTip = new Vector3();
  private steps = 1;
  private padding = 0;

  set(previousBase: Vector3, previousTip: Vector3, base: Vector3, tip: Vector3, start: number, end: number): void {
    this.startBase.lerpVectors(previousBase, base, start);
    this.startTip.lerpVectors(previousTip, tip, start);
    this.endBase.lerpVectors(previousBase, base, end);
    this.endTip.lerpVectors(previousTip, tip, end);
    const travel = Math.max(this.startBase.distanceTo(this.endBase), this.startTip.distanceTo(this.endTip));
    this.steps = Math.max(1, Math.ceil(travel / MAX_SAMPLE_TRAVEL));
    // Any point on the moving segment travels at most half a sample gap
    // before reaching its nearest sample. Include that error in the radius.
    this.padding = travel / (2 * this.steps);
  }

  intersects(position: Vector3, radius: number, height: number): boolean {
    const bottom = position.y + Math.min(radius, height * 0.5);
    const top = position.y + Math.max(height - radius, height * 0.5);
    const reach = radius + BLADE_RADIUS + this.padding;
    const reachSq = reach * reach;
    const x = position.x;
    const z = position.z;

    if (
      x + reach < Math.min(this.startBase.x, this.endBase.x, this.startTip.x, this.endTip.x) ||
      x - reach > Math.max(this.startBase.x, this.endBase.x, this.startTip.x, this.endTip.x) ||
      z + reach < Math.min(this.startBase.z, this.endBase.z, this.startTip.z, this.endTip.z) ||
      z - reach > Math.max(this.startBase.z, this.endBase.z, this.startTip.z, this.endTip.z)
    ) return false;

    for (let i = 0; i <= this.steps; i++) {
      const t = i / this.steps;
      this.base.lerpVectors(this.startBase, this.endBase, t);
      this.tip.lerpVectors(this.startTip, this.endTip, t);
      this.direction.subVectors(this.tip, this.base);
      const horizontalSq = this.direction.x ** 2 + this.direction.z ** 2;
      if (horizontalSq > 0) {
        const closest = ((x - this.base.x) * this.direction.x + (z - this.base.z) * this.direction.z) / horizontalSq;
        this.point.copy(this.base).addScaledVector(this.direction, clamp(closest, 0, 1));
        if (this.distanceToAxisSq(this.point, x, z, bottom, top) <= reachSq) return true;
      }
      if (
        this.distanceToAxisSq(this.base, x, z, bottom, top) <= reachSq ||
        this.distanceToAxisSq(this.tip, x, z, bottom, top) <= reachSq
      ) return true;

      // If the closest pair is outside the axis interior, one of the rounded
      // ends of the capsule determines the distance to the blade.
      const bladeSq = this.direction.lengthSq();
      if (bladeSq === 0) continue;
      for (const y of [bottom, top]) {
        this.axisEnd.set(x, y, z);
        const closest = clamp(this.offset.subVectors(this.axisEnd, this.base).dot(this.direction) / bladeSq, 0, 1);
        this.point.copy(this.base).addScaledVector(this.direction, closest);
        if (this.point.distanceToSquared(this.axisEnd) <= reachSq) return true;
      }
    }
    return false;
  }

  private distanceToAxisSq(point: Vector3, x: number, z: number, bottom: number, top: number): number {
    return (point.x - x) ** 2 + (point.z - z) ** 2 + (point.y - clamp(point.y, bottom, top)) ** 2;
  }
}
