import * as THREE from 'three';
import {
  ENEMY_TYPES,
  type DifficultyPreset,
  type EnemyTypeDef,
  type EnemyTypeId,
} from '../config/gameConfig';
import { createEnemyModel, type EnemyRig } from '../models/EnemyModel';
import type { Player } from './Player';
import type { CombatDirector } from '../combat/CombatDirector';
import type { World } from '../world/World';
import type { EffectsManager } from '../effects/EffectsManager';
import type { AudioManager } from '../audio/AudioManager';
import type { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import type { DamageResult, LockTarget } from '../combat/types';
import { RNG } from '../utils/rng';
import {
  angleDiff,
  clamp,
  damp,
  dampAngle,
  distanceSq2D,
  easeInOutCubic,
  easeOutCubic,
  pointInSector,
  TAU,
} from '../utils/math';
import { basic } from '../utils/materials';
import { createBlobShadow } from '../effects/BlobShadow';
import { solveTwoBoneIK } from '../animation/TwoBoneIK';

export type EnemyState =
  | 'idle'
  | 'approach'
  | 'surround'
  | 'strafe'
  | 'windup'
  | 'attack'
  | 'recover'
  | 'block'
  | 'stagger'
  | 'retreat'
  | 'dead';

export interface EnemyContext {
  world: World;
  player: Player;
  director: CombatDirector;
  effects: EffectsManager;
  audio: AudioManager;
  camera: ThirdPersonCamera;
}

const warningMaterial = basic(0x6e2118, { transparent: true, opacity: 0.2, additive: true, depthWrite: false });
let warningGeometry: THREE.RingGeometry | null = null;

const ikTarget = new THREE.Vector3();
const ikPole = new THREE.Vector3();
const ikQuat = new THREE.Quaternion();
const weaponUp = new THREE.Vector3(0, 1, 0);
const weaponDirection = new THREE.Vector3();
const weaponLocal = new THREE.Quaternion();
const weaponRoot = new THREE.Quaternion();
const wristWorld = new THREE.Quaternion();
const weaponRoll = new THREE.Quaternion();
const shieldPose = new THREE.Euler();


const IDLE_SWORD = {
  shoulderR: [-0.16, -0.05, 0.17] as number[],
  elbowR: [-0.38, 0, 0] as number[],
  shoulderL: [0.1, 0, -0.16] as number[],
  elbowL: [-0.25, 0, 0] as number[],
};

export class Enemy implements LockTarget {
  readonly group = new THREE.Group();
  readonly type: EnemyTypeDef;
  readonly typeId: EnemyTypeId;
  readonly rig: EnemyRig;
  readonly radius: number;
  readonly scale: number;
  readonly targetLabel: string;
  readonly isBoss = false;
  readonly hitHeight: number;
  health: number;
  readonly maxHealth: number;
  readonly damage: number;
  alive = true;
  state: EnemyState = 'idle';
  stateTime = 0;
  yaw = 0;
  velocity = new THREE.Vector3();
  slotAngle = 0;
  hasToken = false;
  attackCooldown = 0;
  deathTime = 0;
  removable = false;

  private readonly rng: RNG;
  private readonly warningRing: THREE.Mesh;
  private readonly shadow: THREE.Mesh;
  private readonly neighborBuffer: Enemy[] = [];
  private readonly difficulty: DifficultyPreset;
  private aiTimer = 0;
  private strafeDirection = 1;
  private strafeTimer = 0;
  private attackTimer = 0;
  private attackHasToken = false;
  private hasDealtDamage = false;
  private blockTimer = 0;
  private staggerTimer = 0;
  private retreatTimer = 0;
  private attackCooldownTimer = 0;
  private animPhase = 0;
  private poseDt = 0;
  private bladeYaw = 0;
  private bladeElevation = 0.75;
  private bladeTwist = 0;
  private strideX = 0;
  private strideZ = 0;
  private readonly footPlants = [
    { target: new THREE.Vector3(), planted: false, initialized: false },
    { target: new THREE.Vector3(), planted: false, initialized: false },
  ];
  private hitSide = 1;
  private hitStrength = 0;
  private fallDirection = 1;
  private fallSide = 0;
  private stepTimer = 0;
  private deathSoundPlayed = false;
  private deathSettled = false;
  private lungeApplied = 0;
  private weaponSwingPlayed = false;
  private currentCtx: EnemyContext | null = null;

  constructor(
    scene: THREE.Scene,
    typeId: EnemyTypeId,
    seed: number,
    difficulty: DifficultyPreset,
    x: number,
    z: number,
    slotAngle: number,
  ) {
    this.typeId = typeId;
    this.type = ENEMY_TYPES[typeId];
    this.difficulty = difficulty;
    this.rng = new RNG(seed * 7919 + 13);
    this.animPhase = this.rng.range(0, Math.PI * 2);
    this.rig = createEnemyModel(typeId, this.type, seed);
    this.scale = this.rig.scale;
    this.radius = this.type.radius * (this.scale / this.type.scale);
    this.hitHeight = 1.35 * this.scale;
    this.targetLabel = this.type.label;
    this.maxHealth = Math.round(this.type.health * difficulty.enemyHealth);
    this.health = this.maxHealth;
    this.damage = this.type.damage * difficulty.enemyDamage;
    this.slotAngle = slotAngle;
    this.group.name = `Enemy_${typeId}`;
    this.group.add(this.rig.root);
    this.shadow = createBlobShadow(this.radius * 2.5);
    this.group.add(this.shadow);
    this.group.position.set(x, 0, z);
    this.attackCooldown = this.rng.range(0.15, 1.6);
    this.strafeTimer = this.rng.range(1.2, 3.2);
    this.strafeDirection = this.rng.sign();
    scene.add(this.group);

    if (!warningGeometry) warningGeometry = new THREE.RingGeometry(0.8, 1, 22);
    this.warningRing = new THREE.Mesh(warningGeometry, warningMaterial);
    this.warningRing.rotation.x = -Math.PI / 2;
    this.warningRing.position.y = 0.035;
    this.warningRing.visible = false;
    this.warningRing.renderOrder = 2;
    this.group.add(this.warningRing);
    this.warningRing.scale.setScalar(this.type.attackRange + 0.3);
  }

  get position(): THREE.Vector3 {
    return this.group.position;
  }

  get x(): number {
    return this.group.position.x;
  }

  get z(): number {
    return this.group.position.z;
  }

  get healthRatio(): number {
    return Math.max(0, this.health / this.maxHealth);
  }

  get stateName(): EnemyState {
    return this.state;
  }

  setContext(ctx: EnemyContext): void {
    this.currentCtx = ctx;
  }

  setSlotAngle(angle: number): void {
    this.slotAngle = angle;
  }

  update(dt: number, ctx: EnemyContext): void {
    this.currentCtx = ctx;
    if (this.state === 'dead') {
      this.updateDeath(dt, ctx);
      return;
    }
    if (!this.alive) return;

    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.strafeTimer -= dt;
    this.stepTimer -= dt;

    if (this.state === 'windup') {
      this.updateWindup(dt, ctx);
    } else if (this.state === 'attack') {
      this.updateAttack(dt, ctx);
    } else if (this.state === 'recover') {
      this.stateTime += dt;
      if (this.stateTime >= this.type.recover) {
        this.attackCooldown = this.rng.range(this.type.cooldownMin, this.type.cooldownMax);
        this.state = this.rng.chance(0.18) ? 'retreat' : 'surround';
        this.stateTime = 0;
        this.retreatTimer = this.rng.range(0.5, 1.1);
      }
    } else if (this.state === 'stagger') {
      this.staggerTimer -= dt;
      if (this.staggerTimer <= 0) {
        this.state = 'surround';
        this.stateTime = 0;
        this.attackCooldown = Math.max(this.attackCooldown, 0.35);
      }
    } else if (this.state === 'block') {
      this.blockTimer -= dt;
      if (this.blockTimer <= 0) {
        this.state = 'surround';
        this.stateTime = 0;
      }
    } else if (this.state === 'retreat') {
      this.retreatTimer -= dt;
      if (this.retreatTimer <= 0) {
        this.state = 'surround';
        this.stateTime = 0;
      }
    }

    this.stateTime += dt;

    this.aiTimer -= dt;
    if (this.aiTimer <= 0) {
      this.think(ctx);
      const dist = Math.sqrt(distanceSq2D(this.position.x, this.position.z, ctx.player.position.x, ctx.player.position.z));
      this.aiTimer = dist < 14 ? 0.07 : dist < 26 ? 0.13 : 0.22;
    }

    const startX = this.position.x;
    const startZ = this.position.z;
    this.updateSteering(dt, ctx);
    this.group.rotation.y = this.yaw;
    this.group.position.y = ctx.world.getHeight(this.position.x, this.position.z);
    const vx = (this.position.x - startX) / dt;
    const vz = (this.position.z - startZ) / dt;
    const sine = Math.sin(this.yaw);
    const cosine = Math.cos(this.yaw);
    this.strideX = damp(this.strideX, vx * cosine - vz * sine, 14, dt);
    this.strideZ = damp(this.strideZ, vx * sine + vz * cosine, 14, dt);
    this.advanceGait(dt);

    // Distant guards only need a pose every few simulation steps.
    this.poseDt += dt;
    const distant = distanceSq2D(this.position.x, this.position.z, ctx.player.position.x, ctx.player.position.z) > 24 ** 2;
    if (!distant || this.poseDt >= 0.05 || this.state === 'windup' || this.state === 'attack') {
      this.animate(this.poseDt);
      if (!distant && this.rig.root.visible) this.plantFeet(ctx.world);
      else this.clearFootPlants();
      this.poseDt = 0;
    }
  }

  private think(ctx: EnemyContext): void {
    const player = ctx.player;
    if (player.isDead) {
      this.state = 'idle';
      this.ringVisible(false);
      return;
    }
    const playerDistance = Math.sqrt(distanceSq2D(this.position.x, this.position.z, player.position.x, player.position.z));
    const attackDistance = this.type.attackRange + 1.4;

    switch (this.state) {
      case 'idle':
        this.state = 'approach';
        break;
      case 'approach':
        if (playerDistance < 7.5) {
          this.state = this.rng.chance(0.65) ? 'surround' : 'strafe';
          this.stateTime = 0;
          this.strafeDirection = this.rng.sign();
        }
        break;
      case 'surround':
      case 'strafe': {
        if (playerDistance > this.type.preferRange + 3.3) {
          this.state = 'approach';
          break;
        }
        if (this.attackCooldown <= 0 && playerDistance <= attackDistance) {
          if (ctx.director.requestAttackToken(this)) {
            this.beginWindup(ctx);
            return;
          }
        }
        if (this.state === 'strafe') {
          if (this.strafeTimer <= 0) {
            this.strafeTimer = this.rng.range(1.0, 2.8);
            this.strafeDirection = this.rng.sign();
            if (this.rng.chance(0.25)) this.state = 'surround';
          }
        } else {
          if (this.strafeTimer <= 0) {
            this.strafeTimer = this.rng.range(1.3, 3.2);
            if (this.rng.chance(0.34)) {
              this.state = 'strafe';
              this.strafeDirection = this.rng.sign();
            }
          }
          if (playerDistance < this.type.preferRange * 0.62 && this.rng.chance(0.02)) {
            this.state = 'retreat';
            this.retreatTimer = this.rng.range(0.55, 1.2);
            this.stateTime = 0;
          }
        }
        if (this.typeId === 'spearman' && playerDistance < 1.6) {
          this.state = 'retreat';
          this.retreatTimer = this.rng.range(0.5, 0.9);
        }
        break;
      }
      default:
        break;
    }
  }

  private beginWindup(ctx: EnemyContext): void {
    this.state = 'windup';
    this.stateTime = 0;
    this.hasDealtDamage = false;
    this.weaponSwingPlayed = false;
    this.lungeApplied = 0;
    this.attackHasToken = true;
    this.hasToken = true;
    this.ringVisible(true);
    this.facePlayer(ctx.player, 1);
  }

  private updateWindup(dt: number, ctx: EnemyContext): void {
    this.velocity.x = damp(this.velocity.x, 0, 12, dt);
    this.velocity.z = damp(this.velocity.z, 0, 12, dt);
    if (this.stateTime < this.type.windup * 0.78) {
      this.facePlayer(ctx.player, 8, dt);
    }
    // Step into the strike. This makes the telegraph a movement commitment
    // rather than a soldier swinging from out of reach.
    const dx = ctx.player.position.x - this.position.x;
    const dz = ctx.player.position.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    const preferred = this.type.attackRange * 0.78;
    if (dist > preferred) {
      const step = this.type.speed * 0.48 * dt;
      this.group.position.x += (dx / (dist || 1)) * step;
      this.group.position.z += (dz / (dist || 1)) * step;
      ctx.world.resolveMovement(this.group.position, this.radius);
    }
    const pulse = 1 + Math.sin(this.stateTime * 18) * 0.025;
    this.warningRing.scale.setScalar((this.type.attackRange + 0.3) * pulse);
    if (this.stateTime >= this.type.windup) {
      this.state = 'attack';
      this.stateTime = 0;
      this.warningRing.visible = true;
      ctx.audio.playSfx(this.typeId === 'heavy' ? 'swingHeavy' : 'swing', this.position, 0.8, this.typeId === 'spearman' ? 1.2 : 1);
    }
  }

  private updateAttack(dt: number, ctx: EnemyContext): void {
    const activeTime = this.type.active;
    if (!this.weaponSwingPlayed) this.weaponSwingPlayed = true;

    if (!this.hasDealtDamage && this.stateTime >= activeTime * 0.45) {
      this.hasDealtDamage = true;
      this.performAttack(ctx);
    }

    if (this.typeId === 'heavy' || this.typeId === 'spearman') {
      const lungeSpeed = this.typeId === 'spearman' ? 4.8 : 1.8;
      const step = lungeSpeed * dt;
      this.group.position.x += Math.sin(this.yaw) * step;
      this.group.position.z += Math.cos(this.yaw) * step;
      this.group.position.copy(ctx.world.resolveMovement(this.group.position, this.radius));
    }

    this.velocity.x = damp(this.velocity.x, 0, 15, dt);
    this.velocity.z = damp(this.velocity.z, 0, 15, dt);

    if (this.stateTime >= activeTime) {
      this.state = 'recover';
      this.stateTime = 0;
      this.ringVisible(false);
      this.releaseToken(ctx);
    }
  }

  private performAttack(ctx: EnemyContext): void {
    const player = ctx.player;
    const dx = player.position.x - this.position.x;
    const dz = player.position.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const inArc = angleDiff(angle, this.yaw) <= this.type.attackArc * 0.5;
    if (dist <= this.type.attackRange + 0.46 + 0.35 && inArc) {
      player.receiveHit(this.damage, this.position.x, this.position.z, false, this.typeId === 'heavy', 'soldier');
      if (this.typeId === 'heavy') {
        ctx.effects.dustBurst(this.position.x + Math.sin(this.yaw) * 1.5, this.position.y, this.position.z + Math.cos(this.yaw) * 1.5, 14, 0.9, 1.3);
      }
    } else if (this.typeId === 'heavy') {
      ctx.effects.dustBurst(
        this.position.x + Math.sin(this.yaw) * 1.6,
        this.position.y,
        this.position.z + Math.cos(this.yaw) * 1.6,
        8,
        0.6,
        1,
      );
      ctx.audio.playSfx('quake', this.position, 0.25);
    }
  }

  private releaseToken(ctx: EnemyContext): void {
    if (!this.attackHasToken) return;
    this.attackHasToken = false;
    this.hasToken = false;
    ctx.director.releaseAttackToken(this);
  }

  private updateSteering(dt: number, ctx: EnemyContext): void {
    const player = ctx.player;
    const playerDistance = Math.sqrt(distanceSq2D(this.position.x, this.position.z, player.position.x, player.position.z));
    let targetX = player.position.x;
    let targetZ = player.position.z;
    let speed = this.type.speed;
    let stopRadius = 0.15;

    switch (this.state) {
      case 'idle':
        speed = 0;
        break;
      case 'approach':
        speed *= 1.05;
        break;
      case 'surround': {
        const radius = Math.min(this.type.preferRange + 0.85, this.type.attackRange + 0.42) + (this.slotAngle % 1) * 0.22;
        targetX = player.position.x + Math.sin(this.slotAngle) * radius;
        targetZ = player.position.z + Math.cos(this.slotAngle) * radius;
        speed *= 0.58;
        stopRadius = 0.32;
        break;
      }
      case 'strafe': {
        this.slotAngle += this.strafeDirection * dt * 0.72;
        const radius = this.type.attackRange + 1.55;
        targetX = player.position.x + Math.sin(this.slotAngle) * radius;
        targetZ = player.position.z + Math.cos(this.slotAngle) * radius;
        speed *= 0.68;
        stopRadius = 0.3;
        break;
      }
      case 'retreat': {
        const radius = this.type.preferRange + 3.2;
        targetX = player.position.x + Math.sin(this.slotAngle) * radius;
        targetZ = player.position.z + Math.cos(this.slotAngle) * radius;
        speed *= 0.95;
        stopRadius = 0.2;
        break;
      }
      case 'windup':
        speed = 0;
        break;
      case 'attack':
        speed = 0;
        break;
      case 'recover':
        speed = 0;
        break;
      case 'stagger':
        speed = 0;
        break;
      case 'block':
        speed = 0;
        break;
      default:
        speed = 0;
    }

    if (this.state === 'idle') {
      this.velocity.x = damp(this.velocity.x, 0, 7, dt);
      this.velocity.z = damp(this.velocity.z, 0, 7, dt);
    } else if (this.state === 'stagger' || this.state === 'block') {
      this.velocity.x = damp(this.velocity.x, 0, 5, dt);
      this.velocity.z = damp(this.velocity.z, 0, 5, dt);
    } else {
      const dx = targetX - this.position.x;
      const dz = targetZ - this.position.z;
      const dist = Math.hypot(dx, dz);
      const desiredX = dist > stopRadius ? (dx / (dist || 1)) * speed : 0;
      const desiredZ = dist > stopRadius ? (dz / (dist || 1)) * speed : 0;
      this.velocity.x = damp(this.velocity.x, desiredX, 8, dt);
      this.velocity.z = damp(this.velocity.z, desiredZ, 8, dt);
    }

    // Face the player while engaged; face motion during the initial approach.
    if (this.state === 'windup' || this.state === 'attack' || this.state === 'recover' || this.state === 'block') {
      if (this.state !== 'attack') this.facePlayer(player, this.state === 'windup' ? 11 : 5, dt);
    } else if (this.state === 'surround' || this.state === 'strafe' || this.state === 'retreat') {
      this.facePlayer(player, 4.5, dt);
    } else if (this.state === 'approach' && Math.hypot(this.velocity.x, this.velocity.z) > 0.5) {
      this.yaw = dampAngle(this.yaw, Math.atan2(this.velocity.x, this.velocity.z), 6, dt);
    }

    // Crowd separation and obstacle avoidance, via the director's spatial hash.
    let pushX = 0;
    let pushZ = 0;
    ctx.director.queryEnemies(this.position.x, this.position.z, 2.2, this.neighborBuffer);
    for (const other of this.neighborBuffer) {
      if (other === this || !other.alive) continue;
      const dx = this.position.x - other.position.x;
      const dz = this.position.z - other.position.z;
      const minDist = this.radius + other.radius + 0.35;
      const d2 = dx * dx + dz * dz;
      if (d2 < minDist * minDist && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const strength = (minDist - d) / minDist;
        pushX += (dx / d) * strength;
        pushZ += (dz / d) * strength;
      }
    }
    const obstacles = ctx.world.getObstaclesNear(this.position.x, this.position.z, this.radius + 1.6);
    for (const obstacle of obstacles) {
      const dx = this.position.x - obstacle.x;
      const dz = this.position.z - obstacle.z;
      const minDist = this.radius + obstacle.radius + 0.18;
      const d2 = dx * dx + dz * dz;
      if (d2 < minDist * minDist && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const strength = (minDist - d) / minDist;
        pushX += (dx / d) * strength * 1.5;
        pushZ += (dz / d) * strength * 1.5;
      }
    }
    // Keep a fighting distance instead of breathing inside the player's face.
    const pdx = this.position.x - player.position.x;
    const pdz = this.position.z - player.position.z;
    const committing = this.state === 'windup' || this.state === 'attack';
    const minPlayerDist = committing ? this.radius + 0.5 : this.radius + 1.15;
    const pd2 = pdx * pdx + pdz * pdz;
    if (pd2 < minPlayerDist * minPlayerDist && pd2 > 0.0001) {
      const pd = Math.sqrt(pd2);
      pushX += (pdx / pd) * 1.4;
      pushZ += (pdz / pd) * 1.4;
    }

    // Never let the crowd swallow the camera. A fighter standing directly in
    // front of the lens reads as a giant wall, so gently repel from it.
    const camera = ctx.camera.camera;
    const cdx = this.position.x - camera.position.x;
    const cdz = this.position.z - camera.position.z;
    const camMin = 2.25;
    const cd2 = cdx * cdx + cdz * cdz;
    if (cd2 < camMin * camMin && cd2 > 0.0001) {
      const cd = Math.sqrt(cd2);
      const strength = (camMin - cd) / camMin;
      pushX += (cdx / cd) * strength * 3.4;
      pushZ += (cdz / cd) * strength * 3.4;
    }

    this.group.position.x += (this.velocity.x + pushX * 3.2) * dt;
    this.group.position.z += (this.velocity.z + pushZ * 3.2) * dt;
    ctx.world.resolveMovement(this.group.position, this.radius);
    this.rig.root.visible = cd2 > 1.35 * 1.35 || this.state === 'dead';

    // Step sounds (only when close enough to matter)
    if (this.stepTimer <= 0 && playerDistance < 20 && Math.hypot(this.velocity.x, this.velocity.z) > 1) {
      this.stepTimer = this.rng.range(0.35, 0.6);
      ctx.audio.playSfx('step', this.position, 0.4, this.rng.range(0.85, 1.1));
    }
  }

  private facePlayer(player: Player, speed: number, dt = 1 / 60): void {
    const targetYaw = Math.atan2(player.position.x - this.position.x, player.position.z - this.position.z);
    this.yaw = dampAngle(this.yaw, targetYaw, speed, dt);
  }

  private ringVisible(visible: boolean): void {
    this.warningRing.visible = visible;
  }

  takeHit(
    damage: number,
    fromX: number,
    fromZ: number,
    knockback: number,
    unblockable: boolean,
    heavy: boolean,
  ): DamageResult {
    if (!this.alive) return { hit: false, blocked: false, killed: false, damage: 0 };

    const dx = fromX - this.position.x;
    const dz = fromZ - this.position.z;
    const attackerAngle = Math.atan2(dx, dz);
    const frontal = angleDiff(attackerAngle, this.yaw) < Math.PI * 0.6;
    const canGuard =
      this.typeId === 'shieldman' &&
      !unblockable &&
      frontal &&
      (this.state === 'surround' || this.state === 'strafe' || this.state === 'approach' || this.state === 'block') &&
      Math.random() < this.type.guard;

    if (canGuard) {
      const chip = damage * this.type.guardReduction;
      this.health = Math.max(1, this.health - chip);
      this.state = 'block';
      this.blockTimer = 0.38;
      this.stateTime = 0;
      this.velocity.x += (this.position.x - fromX) * 0.2;
      this.velocity.z += (this.position.z - fromZ) * 0.2;
      this.ringVisible(false);
      return { hit: true, blocked: true, killed: false, damage: chip };
    }

    this.health -= damage;
    const relative = attackerAngle - this.yaw;
    this.hitSide = Math.sign(Math.sin(relative)) || this.strafeDirection;
    this.hitStrength = clamp(knockback / 5, 0.25, 1.5);
    this.fallDirection = Math.cos(relative) >= 0 ? -1 : 1;
    this.fallSide = this.hitSide * clamp(Math.abs(Math.sin(relative)), 0.12, 0.85);
    const impulse = knockback / (1 + this.type.knockbackResist * 2.5);
    this.velocity.x -= Math.sin(attackerAngle) * impulse;
    this.velocity.z -= Math.cos(attackerAngle) * impulse;
    const ctx = this.currentCtx;
    if (ctx && this.attackHasToken) this.releaseToken(ctx);
    if (this.health <= 0) {
      this.die();
      return { hit: true, blocked: false, killed: true, damage };
    }

    const staggerDuration = (0.2 + (heavy ? 0.28 : 0)) * (1 - this.type.staggerResist);
    this.state = 'stagger';
    this.stateTime = 0;
    this.staggerTimer = staggerDuration;
    this.ringVisible(false);
    this.attackCooldown = Math.max(this.attackCooldown, 0.55);
    return { hit: true, blocked: false, killed: false, damage };
  }

  private die(): void {
    this.alive = false;
    this.state = 'dead';
    this.health = 0;
    this.deathTime = 0;
    this.ringVisible(false);
    this.shadow.visible = false;
    this.hasToken = false;
    this.attackHasToken = false;
    if (this.currentCtx) this.currentCtx.director.releaseAttackToken(this);
  }

  private updateDeath(dt: number, ctx: EnemyContext): void {
    this.deathTime += dt;
    if (!this.deathSoundPlayed) {
      this.deathSoundPlayed = true;
      ctx.audio.playSfx('death', this.position, 0.7, 0.8);
    }
    if (!this.deathSettled) {
      const buckle = Math.sin(Math.PI * clamp(this.deathTime / 0.64, 0, 1));
      const fall = clamp((this.deathTime - 0.08) / (0.82 - this.hitStrength * 0.16), 0, 1);
      const eased = easeInOutCubic(fall);
      this.group.rotation.x = this.fallDirection * eased * (Math.PI * 0.49 - Math.abs(this.fallSide) * 0.5);
      this.group.rotation.z = eased * this.fallSide * 1.15;
      this.group.position.x += this.velocity.x * dt;
      this.group.position.z += this.velocity.z * dt;
      this.velocity.multiplyScalar(Math.exp(-7 * dt));
      ctx.world.resolveMovement(this.position, this.radius);
      this.group.position.y = ctx.world.getHeight(this.position.x, this.position.z) + eased * 0.14;
      this.animateCollapse(dt, eased, buckle);
      if (this.deathTime > 1.1) this.deathSettled = true;
    }
    if (this.deathTime > 18) {
      this.group.position.y -= dt * 0.35;
      if (this.deathTime > 22) this.removable = true;
    }
  }

  /* ------------------------------------------------------------------ */
  /* Animation                                                          */
  /* ------------------------------------------------------------------ */

  /** Sample the gameplay poses on a separate Animation Lab actor. */
  previewPose(state: EnemyState, elapsed: number, dt: number): void {
    this.state = state;
    this.stateTime = elapsed;
    this.strideX = state === 'strafe' ? this.type.speed * 0.7 : 0;
    this.strideZ = state === 'approach' ? this.type.speed : state === 'retreat' ? -this.type.speed * 0.7 : 0;
    this.staggerTimer = Math.max(0, 0.5 - elapsed);
    this.hitStrength = 1;
    this.advanceGait(dt);
    this.group.rotation.x = state === 'dead' ? -Math.PI * 0.49 * easeInOutCubic(clamp(elapsed / 0.8, 0, 1)) : 0;
    if (state === 'dead') {
      this.animateCollapse(dt, clamp(elapsed / 0.8, 0, 1), Math.sin(Math.PI * clamp(elapsed / 0.64, 0, 1)));
    } else {
      this.animate(dt);
    }
  }

  private advanceGait(dt: number): void {
    const pace = Math.hypot(this.strideX, this.strideZ);
    const stride = this.typeId === 'heavy' ? 1.7 : 1.37;
    this.animPhase += dt * (0.65 + pace * (TAU / stride));
  }

  private clearFootPlants(): void {
    for (const foot of this.footPlants) {
      foot.planted = false;
      foot.initialized = false;
    }
  }

  private plantFeet(world: World): void {
    const locomotion = this.state === 'approach' || this.state === 'surround' ||
      this.state === 'strafe' || this.state === 'retreat';
    const speed = Math.hypot(this.strideX, this.strideZ);
    if (!locomotion || speed < 0.45) {
      this.clearFootPlants();
      return;
    }
    const rig = this.rig;
    const stance = this.typeId === 'heavy' ? 0.59 : 0.52;
    const reach = Math.min(0.31, speed * 0.10);
    const yaw = this.yaw;
    const sine = Math.sin(yaw);
    const cosine = Math.cos(yaw);
    for (const side of [-1, 1] as const) {
      const left = side < 0;
      const foot = this.footPlants[left ? 0 : 1];
      const phase = ((this.animPhase / TAU) + (left ? 0 : 0.5)) % 1;
      const planted = phase < stance;
      const swing = clamp((phase - stance) / (1 - stance), 0, 1);
      const lead = reach * (planted ? 1 - 2 * phase / stance : 1);
      const x = side * 0.14 * this.scale + (this.strideX / speed) * lead;
      const z = (this.strideZ / speed) * lead;
      ikTarget.set(this.position.x + x * cosine + z * sine, 0, this.position.z - x * sine + z * cosine);
      ikTarget.y = world.getHeight(ikTarget.x, ikTarget.z) + 0.07 * this.scale;
      if (planted) {
        if (!foot.initialized || !foot.planted) foot.target.copy(ikTarget);
        foot.initialized = true;
        ikTarget.copy(foot.target);
      } else {
        if (foot.initialized) ikTarget.lerp(foot.target, 1 - easeInOutCubic(swing));
        ikTarget.y = world.getHeight(ikTarget.x, ikTarget.z) + 0.07 * this.scale + Math.sin(swing * Math.PI) * 0.12;
      }
      foot.planted = planted;
      ikPole.set(sine + side * cosine * 0.12, 0, cosine - side * sine * 0.12);
      solveTwoBoneIK({
        upper: left ? rig.legL : rig.legR,
        lower: left ? rig.kneeL : rig.kneeR,
        end: left ? rig.ankleL : rig.ankleR,
        targetWorld: ikTarget,
        upperLength: 0.44 * this.scale,
        lowerLength: 0.36 * this.scale,
        poleDirection: ikPole,
        weight: 0.94,
      });
    }
  }

  private animateCollapse(dt: number, fall: number, buckle: number): void {
    const rig = this.rig;
    rig.hips.position.y = damp(rig.hips.position.y, 0.97 - fall * 0.33 - buckle * 0.12, 15, dt);
    rig.torso.rotation.x = damp(rig.torso.rotation.x, -this.fallDirection * (buckle * 0.36 + fall * 0.22), 13, dt);
    rig.torso.rotation.z = damp(rig.torso.rotation.z, -this.fallSide * 0.45, 12, dt);
    rig.head.rotation.x = damp(rig.head.rotation.x, 0.3 + buckle * 0.2, 10, dt);
    rig.shoulderL.rotation.z = damp(rig.shoulderL.rotation.z, -0.74 - this.fallSide * 0.3, 10, dt);
    rig.shoulderR.rotation.z = damp(rig.shoulderR.rotation.z, 0.71 - this.fallSide * 0.25, 10, dt);
    rig.legL.rotation.x = damp(rig.legL.rotation.x, -0.21 - buckle * 0.34 + this.fallSide * 0.26, 13, dt);
    rig.legR.rotation.x = damp(rig.legR.rotation.x, 0.17 + buckle * 0.28 + this.fallSide * 0.24, 13, dt);
    rig.kneeL.rotation.x = damp(rig.kneeL.rotation.x, 0.27 + buckle * 0.46, 12, dt);
    rig.kneeR.rotation.x = damp(rig.kneeR.rotation.x, 0.42 + buckle * 0.19, 12, dt);
  }

  private animate(dt: number): void {
    const rig = this.rig;
    const speed = Math.hypot(this.strideX, this.strideZ);
    const move = clamp(speed / this.type.speed, 0, 1.2);
    const phase = this.animPhase;
    const striking = this.state === 'windup' || this.state === 'attack' || this.state === 'recover';
    const lambda = striking ? 22 : 12;

    let shoulderR = IDLE_SWORD.shoulderR[0];
    let shoulderRy = IDLE_SWORD.shoulderR[1];
    let shoulderRz = IDLE_SWORD.shoulderR[2];
    let elbowR = IDLE_SWORD.elbowR[0];
    let shoulderL = IDLE_SWORD.shoulderL[0];
    let shoulderLy = IDLE_SWORD.shoulderL[1];
    let shoulderLz = IDLE_SWORD.shoulderL[2];
    let elbowL = IDLE_SWORD.elbowL[0];
    let torsoX = 0.03;
    let torsoY = 0;
    let torsoRoll = 0;
    let legSpread = 0;
    let headX = 0;
    let hipsY = 0.97;
    let legL = 0;
    let legR = 0;
    let kneeL = 0.06;
    let kneeR = 0.06;

    if (this.typeId === 'shieldman') {
      // keep the shield angled toward the enemy's front while fighting
      shoulderL = -0.35;
      shoulderLz = -0.55;
      elbowL = -0.9;
    } else if (this.typeId === 'spearman') {
      // Spear guard across the body: right hand near the centre line so the
      // left hand can genuinely support the shaft at combat distance.
      shoulderR = -0.55;
      shoulderRz = -0.6;
      elbowR = -0.95;
      shoulderL = -0.28;
      shoulderLz = -0.24;
      elbowL = -0.5;
    } else if (this.typeId === 'heavy') {
      shoulderR = -0.3;
      elbowR = -0.62;
      shoulderL = -0.22;
      shoulderLz = -0.18;
      elbowL = -0.42;
    }

    if (this.state === 'idle') {
      torsoX += Math.sin(this.animPhase * 0.8) * 0.015;
      headX = -0.02;
    } else if (this.state === 'approach' || this.state === 'surround' || this.state === 'strafe' || this.state === 'retreat') {
      const swing = Math.sin(phase);
      const amp = Math.min(1, speed) * (0.26 + move * 0.22);
      const forward = this.strideZ / Math.max(0.1, speed);
      const lateral = this.strideX / Math.max(0.1, speed);
      legL = swing * amp * forward;
      legR = -swing * amp * forward;
      legSpread = swing * lateral * amp * 0.66;
      torsoRoll = -lateral * 0.10 + swing * 0.04 * move;
      kneeL = 0.06 + Math.max(0, -swing) * amp * 1.4;
      kneeR = 0.06 + Math.max(0, swing) * amp * 1.4;
      shoulderL += swing * amp * 0.7;
      shoulderR -= swing * amp * 0.35;
      elbowR -= move * 0.18;
      torsoX += move * 0.1;
      torsoY = swing * 0.05;
      hipsY += (Math.abs(swing) * 0.022 - 0.062) * Math.min(1, speed);
      if (this.typeId === 'spearman') {
        elbowR = -0.5 - move * 0.2;
        shoulderR = -0.4;
      }
    } else if (this.state === 'windup') {
      const t = easeInOutCubic(clamp(this.stateTime / this.type.windup, 0, 1));
      if (this.typeId === 'spearman') {
        torsoX = 0.02 - t * 0.12;
        shoulderR = 0.3 + t * 0.5;
        elbowR = -0.4 - t * 0.25;
        shoulderL = -0.6;
        elbowL = -0.7;
        legL = -0.22 * t;
        legR = 0.16 * t;
      } else if (this.typeId === 'heavy') {
        torsoX = 0.04 - t * 0.28;
        shoulderR = -0.16 - t * 2.5;
        elbowR = -0.38 - t * 0.2;
        shoulderL = 0.1 - t * 2.1;
        elbowL = -0.25;
        hipsY -= t * 0.06;
        legL = -0.24 * t;
        legR = 0.2 * t;
      } else {
        torsoY = -t * 0.65;
        torsoX = 0.03 + t * 0.05;
        shoulderR = -0.16 - t * 1.3;
        shoulderRy = -0.05 - t * 0.4;
        shoulderRz = 0.17 + t * 0.4;
        elbowR = -0.38 - t * 0.8;
        shoulderL = 0.1 + t * 0.4;
        elbowL = -0.25 - t * 0.7;
        hipsY -= t * 0.035;
        legL = -0.15 * t;
        legR = 0.18 * t;
      }
      torsoY += Math.sin(this.stateTime * 25) * 0.01;
    } else if (this.state === 'attack') {
      const t = clamp(this.stateTime / Math.max(0.01, this.type.active), 0, 1);
      const strike = easeOutCubic(t);
      if (this.typeId === 'spearman') {
        torsoX = -0.1 + strike * 0.35;
        shoulderR = 0.8 - strike * 2.0;
        elbowR = -0.65 + strike * 0.25;
        shoulderL = -0.6 - strike * 0.4;
        elbowL = -0.7 - strike * 0.1;
        legL = -0.22 + strike * 0.4;
        legR = 0.16 - strike * 0.28;
      } else if (this.typeId === 'heavy') {
        torsoX = -0.24 + strike * 0.7;
        shoulderR = -2.66 + strike * 2.45;
        elbowR = -0.58 + strike * 0.32;
        shoulderL = -2.0 + strike * 2;
        elbowL = -0.25;
        hipsY -= 0.06 - strike * 0.04;
      } else {
        torsoY = -0.65 + strike * 1.35;
        torsoX = 0.08 + strike * 0.1;
        shoulderR = -1.46 + strike * 1.2;
        shoulderRy = -0.45 + strike * 1.15;
        shoulderRz = 0.57 + strike * 0.15;
        elbowR = -1.18 + strike * 0.8;
        shoulderL = 0.5 - strike * 0.9;
        elbowL = -0.95 + strike * 0.4;
        legL = -0.15 + strike * 0.25;
        legR = 0.18 - strike * 0.2;
      }
    } else if (this.state === 'recover') {
      const t = easeInOutCubic(clamp(this.stateTime / this.type.recover, 0, 1));
      if (this.typeId === 'spearman') {
        shoulderR = -1.2 + t * 1.0;
        torsoX = 0.25 - t * 0.2;
      } else if (this.typeId === 'heavy') {
        shoulderR = -0.2 + t * 0.1;
        shoulderL = 0.0 + t * 0.05;
        torsoX = 0.46 - t * 0.4;
      } else {
        torsoY = 0.7 - t * 0.65;
        shoulderR = -0.26 - t * 0.1;
        elbowR = -0.38 - t * 0.1;
        shoulderL = -0.4 + t * 0.45;
      }
      elbowR -= 0.1;
    } else if (this.state === 'stagger') {
      const t = 1 - clamp(this.staggerTimer / 0.5, 0, 1);
      const recoil = (1 - easeOutCubic(t)) * this.hitStrength;
      torsoX = this.fallDirection * recoil * 0.32;
      torsoY = -this.hitSide * recoil * 0.28;
      torsoRoll = this.hitSide * recoil * 0.32;
      headX = 0.3;
      shoulderL = -0.35;
      shoulderR = -0.5;
      elbowL = -0.1;
      elbowR = -0.2;
      legL = -0.15;
      legR = 0.2;
      hipsY -= 0.04;
    } else if (this.state === 'block') {
      shoulderL = -1.2;
      shoulderLz = -0.5;
      elbowL = -1.5;
      shoulderR = -0.4;
      torsoX = 0.06;
      torsoY = -0.15;
      hipsY -= 0.04;
      legL = -0.15;
      legR = 0.15;
    }

    if (this.typeId === 'shieldman' && striking) {
      const windup = this.state === 'windup' ? easeInOutCubic(clamp(this.stateTime / this.type.windup, 0, 1)) : 1;
      const follow = this.state === 'attack' ? easeOutCubic(clamp(this.stateTime / this.type.active, 0, 1))
        : this.state === 'recover' ? 1 - easeInOutCubic(clamp(this.stateTime / this.type.recover, 0, 1)) : 0;
      shoulderL = -0.62 - windup * 0.34 + follow * 0.27;
      shoulderLz = -0.45 + follow * 0.13;
      elbowL = -1.02 - windup * 0.29;
      shoulderRz -= windup * 0.22;
      torsoRoll += -0.1 * windup + 0.15 * follow;
      legL -= 0.12 * windup;
      kneeL += 0.14 * follow;
    }

    const apply = (object: THREE.Object3D, x: number, y: number, z: number, lambdaOverride = lambda): void => {
      object.rotation.x = damp(object.rotation.x, x, lambdaOverride, dt);
      object.rotation.y = damp(object.rotation.y, y, lambdaOverride, dt);
      object.rotation.z = damp(object.rotation.z, z, lambdaOverride, dt);
    };

    rig.hips.position.y = damp(rig.hips.position.y, hipsY, lambda, dt);
    apply(rig.torso, torsoX, torsoY, torsoRoll);
    apply(rig.head, headX, -torsoY * 0.5, 0);
    apply(rig.shoulderL, shoulderL, shoulderLy, shoulderLz);
    apply(rig.elbowL, elbowL, 0, 0);
    apply(rig.shoulderR, shoulderR, shoulderRy, shoulderRz);
    apply(rig.elbowR, elbowR, 0, 0);
    apply(rig.legL, legL, 0, -0.055 + legSpread);
    apply(rig.legR, legR, 0, 0.055 - legSpread);
    apply(rig.kneeL, kneeL, 0, 0);
    apply(rig.kneeR, kneeR, 0, 0);
    this.poseWeapon(dt);
    if (rig.shield) {
      // Preserve the forearm attachment while keeping the shield face toward
      // the threat as the elbow folds. The pose is relative to the fighter.
      const guarding = this.state === 'block' || this.state === 'windup';
      shieldPose.set(guarding ? -0.08 : -0.23, guarding ? -0.08 : -0.26, 0.07);
      weaponLocal.setFromEuler(shieldPose);
      rig.elbowL.getWorldQuaternion(wristWorld);
      rig.shield.quaternion.copy(wristWorld.invert()).multiply(weaponRoot).multiply(weaponLocal);
    }
  }

  private poseWeapon(dt: number): void {
    const rig = this.rig;
    const spear = this.typeId === 'spearman';
    const axe = this.typeId === 'heavy';
    const shield = this.typeId === 'shieldman';

    // In actor space +Z faces the opponent and +X is the lead hand.
    // These are blade angles, independent of the shoulder and elbow angles.
    const guardYaw = spear ? 0.05 : axe ? 0.22 : shield ? 0.39 : 0.30;
    const guardElevation = spear ? 0.08 : axe ? 0.73 : shield ? 0.69 : 0.83;
    const windupYaw = spear ? 0.09 : axe ? 0.28 : 1.32;
    const windupElevation = spear ? 0.06 : axe ? 1.58 : 0.72;
    const followYaw = spear ? 0.02 : axe ? -0.10 : -1.09;
    const followElevation = spear ? -0.015 : axe ? -0.31 : 0.04;

    let yaw = guardYaw;
    let elevation = guardElevation;
    let handX = spear || axe ? 0.12 : shield ? 0.31 : 0.29;
    let handY = spear ? 1.23 : axe ? 1.20 : 1.24;
    let handZ = spear ? 0.42 : axe ? 0.36 : 0.33;
    let twist = axe ? -0.14 : 0.08;

    const windupX = spear ? 0.17 : axe ? 0.21 : 0.48;
    const windupY = spear ? 1.24 : axe ? 1.88 : 1.63;
    const windupZ = spear ? 0.31 : axe ? 0.27 : 0.26;
    const followX = spear ? 0.10 : axe ? 0.09 : 0.12;
    const followY = spear ? 1.30 : axe ? 1.19 : 1.24;
    const followZ = spear ? 0.68 : axe ? 0.57 : 0.53;

    if (this.state === 'windup') {
      const t = easeInOutCubic(clamp(this.stateTime / this.type.windup, 0, 1));
      yaw = THREE.MathUtils.lerp(yaw, windupYaw, t);
      elevation = THREE.MathUtils.lerp(elevation, windupElevation, t);
      handX = THREE.MathUtils.lerp(handX, windupX, t);
      handY = THREE.MathUtils.lerp(handY, windupY, t);
      handZ = THREE.MathUtils.lerp(handZ, windupZ, t);
      twist -= t * 0.28;
    } else if (this.state === 'attack') {
      const t = easeOutCubic(clamp(this.stateTime / this.type.active, 0, 1));
      yaw = THREE.MathUtils.lerp(windupYaw, followYaw, t);
      elevation = THREE.MathUtils.lerp(windupElevation, followElevation, t);
      handX = THREE.MathUtils.lerp(windupX, followX, t);
      handY = THREE.MathUtils.lerp(windupY, followY, t);
      handZ = THREE.MathUtils.lerp(windupZ, followZ, t) + Math.sin(t * Math.PI) * 0.11;
      twist += (t - 0.5) * 0.56;
    } else if (this.state === 'recover') {
      const t = easeInOutCubic(clamp(this.stateTime / this.type.recover, 0, 1));
      yaw = THREE.MathUtils.lerp(followYaw, yaw, t);
      elevation = THREE.MathUtils.lerp(followElevation, elevation, t);
      handX = THREE.MathUtils.lerp(followX, handX, t);
      handY = THREE.MathUtils.lerp(followY, handY, t);
      handZ = THREE.MathUtils.lerp(followZ, handZ, t);
      twist += (1 - t) * 0.28;
    } else {
      const pace = clamp(Math.hypot(this.strideX, this.strideZ) / this.type.speed, 0, 1);
      handY += Math.sin(this.animPhase) * pace * 0.045;
      handZ += Math.cos(this.animPhase) * pace * 0.036;
      if (this.state === 'block' && shield) {
        handX += 0.05;
        handY -= 0.05;
      }
    }

    const stiffness = this.state === 'attack' ? 65 : 28;
    this.bladeYaw = damp(this.bladeYaw, yaw, stiffness, dt);
    this.bladeElevation = damp(this.bladeElevation, elevation, stiffness, dt);
    this.bladeTwist = damp(this.bladeTwist, twist, stiffness, dt);

    const horizontal = Math.cos(this.bladeElevation);
    weaponDirection.set(
      Math.sin(this.bladeYaw) * horizontal,
      Math.sin(this.bladeElevation),
      Math.cos(this.bladeYaw) * horizontal,
    );
    rig.root.getWorldQuaternion(weaponRoot);
    // MAIN grip. Solve after the authored torso pose so a turn cannot pull
    // the weapon behind the fighter or drag the hand through the chest.
    ikTarget.set(handX, handY, handZ);
    rig.root.localToWorld(ikTarget);
    ikPole.set(0.75, -0.58, 0.20).applyQuaternion(weaponRoot);
    solveTwoBoneIK({
      upper: rig.shoulderR, lower: rig.elbowR, end: rig.wristR, targetWorld: ikTarget,
      upperLength: 0.33 * this.scale, lowerLength: Math.hypot(0.33, 0.01) * this.scale,
      poleDirection: ikPole, weight: 1,
    });

    weaponRoll.setFromAxisAngle(weaponUp, this.bladeTwist);
    weaponLocal.setFromUnitVectors(weaponUp, weaponDirection).multiply(weaponRoll);
    rig.wristR.getWorldQuaternion(wristWorld);
    rig.weapon.quaternion.copy(wristWorld.invert()).multiply(weaponRoot).multiply(weaponLocal);

    if (rig.twoHanded) {
      rig.weaponSupport.getWorldPosition(ikTarget);
      ikPole.set(-0.78, -0.55, 0.26).applyQuaternion(weaponRoot);
      solveTwoBoneIK({
        upper: rig.shoulderL, lower: rig.elbowL, end: rig.wristL, targetWorld: ikTarget,
        upperLength: 0.33 * this.scale, lowerLength: Math.hypot(0.33, 0.01) * this.scale,
        poleDirection: ikPole, weight: 1,
      });
    }
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.group);
  }
}
