import * as THREE from 'three';
import { CAMERA } from '../config/gameConfig';
import { clamp, damp, TAU } from '../utils/math';
import type { World } from '../world/World';

export class ThirdPersonCamera {
  readonly camera: THREE.PerspectiveCamera;
  yaw = Math.PI;
  pitch = CAMERA.pitchDefault;
  private currentDistance = CAMERA.distance;
  private trauma = 0;
  private cinematic = false;
  private cinematicPosition = new THREE.Vector3();
  private cinematicLookAt = new THREE.Vector3();
  private readonly smoothTarget = new THREE.Vector3();
  private readonly focus = new THREE.Vector3();
  private readonly desired = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();
  private readonly lookAt = new THREE.Vector3();
  private readonly initialLook = new THREE.Vector3();
  private readonly shakeEuler = new THREE.Euler();
  private shakeEnabled = true;
  private hasTarget = false;
  private shakeTime = 0;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(CAMERA.fov, aspect, CAMERA.near, CAMERA.far);
    this.camera.position.set(0, 3, 8);
    this.camera.rotation.order = 'YXZ';
  }

  setAspect(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  setShakeEnabled(enabled: boolean): void {
    this.shakeEnabled = enabled;
    if (!enabled) this.trauma = 0;
  }

  addLook(dx: number, dy: number, sensitivity: number): void {
    this.yaw -= dx * 0.0022 * sensitivity;
    this.pitch = clamp(this.pitch + dy * 0.0018 * sensitivity, CAMERA.pitchMin, CAMERA.pitchMax);
    this.yaw = ((this.yaw % TAU) + TAU) % TAU;
  }

  addShake(amount: number): void {
    if (!this.shakeEnabled) return;
    this.trauma = clamp(this.trauma + amount, 0, 1);
  }

  setCinematic(position: THREE.Vector3, lookAt: THREE.Vector3): void {
    this.cinematic = true;
    this.cinematicPosition.copy(position);
    this.cinematicLookAt.copy(lookAt);
    this.camera.position.copy(position);
    this.camera.lookAt(lookAt);
  }

  clearCinematic(): void {
    this.cinematic = false;
    this.hasTarget = false;
  }

  get yawDirection(): THREE.Vector3 {
    return this.tmpDirection.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  private readonly tmpDirection = new THREE.Vector3();

  /** Called once per simulation step (or render frame) to follow the player. */
  update(dt: number, targetPosition: THREE.Vector3, world: World): void {
    this.shakeTime += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.7);

    if (this.cinematic) {
      this.camera.position.copy(this.cinematicPosition);
      this.camera.lookAt(this.cinematicLookAt);
      this.applyShake(dt, 0.2);
      return;
    }

    this.focus.copy(targetPosition);
    this.focus.y += CAMERA.height;

    if (!this.hasTarget) {
      this.smoothTarget.copy(this.focus);
      this.hasTarget = true;
    } else {
      const lambda = CAMERA.smoothing;
      this.smoothTarget.x = damp(this.smoothTarget.x, this.focus.x, lambda, dt);
      this.smoothTarget.y = damp(this.smoothTarget.y, this.focus.y, lambda * 0.7, dt);
      this.smoothTarget.z = damp(this.smoothTarget.z, this.focus.z, lambda, dt);
    }

    const cosPitch = Math.cos(this.pitch);
    this.offset.set(
      -Math.sin(this.yaw) * cosPitch,
      Math.sin(this.pitch),
      -Math.cos(this.yaw) * cosPitch,
    ).multiplyScalar(CAMERA.distance);

    this.desired.copy(this.smoothTarget).add(this.offset);

    // Pull the camera in when a tree/rock blocks the view; check the highest
    // point of the line against the ground as well.
    let targetDistance = CAMERA.distance;
    const horizontalT = world.cameraOcclusion(
      this.smoothTarget.x,
      this.smoothTarget.z,
      this.desired.x,
      this.desired.z,
      CAMERA.collisionPadding,
    );
    targetDistance *= Math.min(1, horizontalT);
    targetDistance = Math.max(CAMERA.minDistance, targetDistance);

    const steps = 7;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const px = this.smoothTarget.x + (this.desired.x - this.smoothTarget.x) * t;
      const pz = this.smoothTarget.z + (this.desired.z - this.smoothTarget.z) * t;
      const py = this.smoothTarget.y + (this.desired.y - this.smoothTarget.y) * t;
      const floor = world.getHeight(px, pz) + 0.34;
      if (py < floor) {
        targetDistance = Math.max(CAMERA.minDistance, targetDistance * (i - 1) / steps);
        break;
      }
    }

    const lambda = targetDistance < this.currentDistance ? 24 : 7;
    this.currentDistance = damp(this.currentDistance, targetDistance, lambda, dt);
    this.currentDistance = clamp(this.currentDistance, CAMERA.minDistance, CAMERA.distance);

    const norm = this.tmpDirection.copy(this.offset).normalize().multiplyScalar(this.currentDistance);
    this.camera.position.copy(this.smoothTarget).add(norm);

    const floorY = world.getHeight(this.camera.position.x, this.camera.position.z) + 0.32;
    if (this.camera.position.y < floorY) this.camera.position.y = floorY;

    this.lookAt.copy(this.smoothTarget);
    this.camera.lookAt(this.lookAt);
    this.applyShake(dt, 0.36);
  }

  private applyShake(dt: number, strength: number): void {
    if (!this.shakeEnabled || this.trauma <= 0) return;
    const s = this.trauma * this.trauma * strength;
    const t = this.shakeTime * 34;
    const ox = (Math.sin(t * 1.7) + Math.sin(t * 3.1 + 1.3) * 0.5) * s * 0.09;
    const oy = (Math.sin(t * 2.3 + 0.7) + Math.sin(t * 4.7) * 0.4) * s * 0.07;
    this.camera.position.x += ox;
    this.camera.position.y += oy;
    this.camera.rotation.z += Math.sin(t * 2.9) * s * 0.006;
    this.camera.rotation.x += Math.sin(t * 3.7 + 0.5) * s * 0.004;
    this.camera.rotation.y += Math.cos(t * 2.1) * s * 0.004;
  }

  /** Smoothly orbit the arena for the main menu. */
  updateMenu(dt: number, elapsed: number, world: World): void {
    const angle = elapsed * 0.045 + 1.2;
    const radius = 26;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const y = world.getHeight(x, z) + 6.5;
    this.camera.position.set(x, y, z);
    this.lookAt.set(0, 2.1, 0);
    this.camera.lookAt(this.lookAt);
    this.camera.rotation.z = Math.sin(elapsed * 0.17) * 0.01;
  }
}
