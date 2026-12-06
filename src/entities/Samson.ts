import * as THREE from 'three';
import {
  BOSS,
  type BossAttackDef,
  type DifficultyPreset,
} from '../config/gameConfig';
import { SamsonModel } from '../models/SamsonModel';
import type { Player } from './Player';
import type { World } from '../world/World';
import type { EffectsManager } from '../effects/EffectsManager';
import type { AudioManager } from '../audio/AudioManager';
import type { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import type { DamageResult, LockTarget } from '../combat/types';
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

export type BossState = 'intro' | 'idle' | 'chase' | 'windup' | 'attack' | 'recover' | 'stagger' | 'phaseTransition' | 'dead';

export interface BossContext {
  world: World;
  player: Player;
  effects: EffectsManager;
  audio: AudioManager;
  camera: ThirdPersonCamera;
  onPhaseTwo?: () => void;
}

const bossWarningMaterial = basic(0x64231b, { transparent: true, opacity: 0.26, additive: true, depthWrite: false });

export class Samson implements LockTarget {
  readonly model: SamsonModel;
  readonly group: THREE.Group;
  readonly targetLabel = 'Самсон Корбольвиц';
  readonly isBoss = true;
  readonly radius = BOSS.radius;
  readonly hitHeight = 2.25;
  readonly maxHealth: number;
  health: number;
  alive = true;
  active = false;
  phase: 1 | 2 = 1;
  state: BossState = 'intro';
  stateTime = 0;
  yaw = 0;
  velocity = new THREE.Vector3();
  deathTime = 0;
  attackDef: BossAttackDef | null = null;

  private readonly difficulty: DifficultyPreset;
  private readonly scene: THREE.Scene;
  private readonly warningRing: THREE.Mesh;
  private readonly shadow: THREE.Mesh;
  private readonly processedHits = new Set<number>();
  private readonly handLocal = new THREE.Vector3();
  private readonly ballLocal = new THREE.Vector3();
  private readonly restBall = new THREE.Vector3();
  private readonly temp = new THREE.Vector3();
  private currentCtx: BossContext | null = null;
  private attackCooldown = 1.4;
  private effectiveWindup = 1;
  private effectiveRecover = 1;
  private invulnerableTimer = 0;
  private staggerTimer = 0;
  private phaseTransitionTimer = 0;
  private spinVisual = 0;
  private impactTriggered = false;
  private chainSoundTimer = 0;
  private time = 0;
  private poise = 0;
  private poiseCooldown = 0;
  private lastAttackId = '';
  private animPhase = 0;
  private stepTimer = 0;
  private initialized = false;

  constructor(scene: THREE.Scene, difficulty: DifficultyPreset) {
    this.scene = scene;
    this.difficulty = difficulty;
    this.model = new SamsonModel();
    this.group = this.model.group;
    this.group.visible = false;
    this.scene.add(this.group);
    this.maxHealth = Math.round(BOSS.maxHealth * difficulty.enemyHealth);
    this.health = this.maxHealth;

    this.warningRing = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 36), bossWarningMaterial);
    this.warningRing.rotation.x = -Math.PI / 2;
    this.warningRing.position.y = 0.04;
    this.warningRing.visible = false;
    this.warningRing.renderOrder = 2;
    this.group.add(this.warningRing);
    this.shadow = createBlobShadow(3.8);
    this.group.add(this.shadow);
  }

  get position(): THREE.Vector3 {
    return this.group.position;
  }

  get healthRatio(): number {
    return Math.max(0, this.health / this.maxHealth);
  }

  spawn(x: number, z: number): void {
    this.group.position.set(x, 0, z);
    this.group.visible = true;
    this.shadow.visible = true;
    this.group.rotation.set(0, 0, 0);
    this.health = this.maxHealth;
    this.alive = true;
    this.active = false;
    this.phase = 1;
    this.state = 'intro';
    this.stateTime = 0;
    this.deathTime = 0;
    this.attackDef = null;
    this.attackCooldown = 1.4;
    this.phaseTransitionTimer = 0;
    this.invulnerableTimer = 0;
    this.staggerTimer = 0;
    this.spinVisual = 0;
    this.poise = 0;
    this.velocity.set(0, 0, 0);
    this.processedHits.clear();
    this.warningRing.visible = false;
    this.initialized = false;
    this.yaw = 0;
  }

  activate(): void {
    if (!this.alive) return;
    this.active = true;
    if (this.state === 'intro' || this.state === 'idle') {
      this.state = 'chase';
      this.stateTime = 0;
      this.attackCooldown = 0.6;
    }
  }

  playIntroIdle(): void {
    this.active = false;
    this.state = 'intro';
  }

  update(dt: number, ctx: BossContext): void {
    this.currentCtx = ctx;
    this.time += dt;
    this.group.position.y = ctx.world.getHeight(this.group.position.x, this.group.position.z);
    this.invulnerableTimer = Math.max(0, this.invulnerableTimer - dt);
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.poiseCooldown = Math.max(0, this.poiseCooldown - dt);
    this.chainSoundTimer -= dt;
    this.stepTimer -= dt;
    this.animPhase += dt * (1.4 + Math.hypot(this.velocity.x, this.velocity.z) * 1.1);

    if (this.state === 'dead') {
      this.updateDeath(dt, ctx);
      this.updateChainVisual();
      return;
    }

    if (!this.active) {
      this.animate(dt, 0, 0);
      this.updateChainVisual();
      return;
    }

    this.stateTime += dt;

    switch (this.state) {
      case 'intro':
      case 'idle':
        this.state = 'chase';
        break;
      case 'chase':
        this.updateChase(dt, ctx);
        break;
      case 'windup':
        this.updateWindup(dt, ctx);
        break;
      case 'attack':
        this.updateAttack(dt, ctx);
        break;
      case 'recover':
        this.updateRecover(dt, ctx);
        break;
      case 'stagger':
        this.staggerTimer -= dt;
        this.velocity.x = damp(this.velocity.x, 0, 6, dt);
        this.velocity.z = damp(this.velocity.z, 0, 6, dt);
        if (this.staggerTimer <= 0) {
          this.state = 'chase';
          this.stateTime = 0;
          this.attackCooldown = Math.max(this.attackCooldown, 0.7);
        }
        break;
      case 'phaseTransition':
        this.phaseTransitionTimer -= dt;
        this.velocity.x = damp(this.velocity.x, 0, 5, dt);
        this.velocity.z = damp(this.velocity.z, 0, 5, dt);
        if (this.phaseTransitionTimer <= 0) {
          this.state = 'chase';
          this.stateTime = 0;
          this.attackCooldown = 0.35;
        }
        break;
      default:
        break;
    }

    this.updateGroupTransform();
    this.animate(dt, Math.hypot(this.velocity.x, this.velocity.z), this.state === 'chase' ? 1 : 0);
    this.updateChainVisual();
    this.updateFootsteps(ctx);
  }

  private updateChase(dt: number, ctx: BossContext): void {
    const player = ctx.player;
    if (player.isDead) {
      this.state = 'idle';
      return;
    }
    const dx = player.position.x - this.position.x;
    const dz = player.position.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), 3.1, dt);

    const desiredDistance = 2.9;
    let moveX = 0;
    let moveZ = 0;
    if (dist > desiredDistance) {
      moveX = dx / (dist || 1);
      moveZ = dz / (dist || 1);
    }
    const speed = this.phase === 2 ? BOSS.phase2Speed : BOSS.moveSpeed;
    const moveScale = dist > desiredDistance ? 1 : 0;
    this.velocity.x = damp(this.velocity.x, moveX * speed * moveScale, 7, dt);
    this.velocity.z = damp(this.velocity.z, moveZ * speed * moveScale, 7, dt);

    // Slide around trunks and boulders instead of grinding against them.
    let pushX = 0;
    let pushZ = 0;
    const obstacles = ctx.world.getObstaclesNear(this.position.x, this.position.z, this.radius + 2.4);
    for (const obstacle of obstacles) {
      const ox = this.position.x - obstacle.x;
      const oz = this.position.z - obstacle.z;
      const minDist = this.radius + obstacle.radius + 0.2;
      const d2 = ox * ox + oz * oz;
      if (d2 < minDist * minDist && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const strength = (minDist - d) / minDist;
        pushX += (ox / d) * strength * 3.5;
        pushZ += (oz / d) * strength * 3.5;
      }
    }
    this.group.position.x += (this.velocity.x + pushX) * dt;
    this.group.position.z += (this.velocity.z + pushZ) * dt;
    ctx.world.resolveMovement(this.group.position, this.radius);

    if (this.attackCooldown <= 0 && dist < 7.5) {
      const attack = this.chooseAttack(dist);
      if (attack) this.beginAttack(attack);
    }
  }

  private chooseAttack(distance: number): BossAttackDef | null {
    const available = BOSS.attacks.filter((attack) => {
      if (attack.id === 'fury' && this.phase < 2) return false;
      if (attack.id === this.lastAttackId) return false;
      if (attack.id === 'bash' && distance > 4.1) return false;
      if (attack.id === 'smash' && distance > 6.0) return false;
      if (attack.id === 'spin' && distance > 6.0) return false;
      if (attack.id === 'sweep' && distance > 7.0) return false;
      return true;
    });
    if (available.length === 0) return null;
    // Favour attacks appropriate to the current range.
    const weighted = available.map((attack) => {
      let weight = 1;
      if (attack.id === 'bash' && distance < 3.5) weight = 3;
      if (attack.id === 'spin' && distance < 4.5) weight = 2;
      if (attack.id === 'sweep' && distance > 3.5 && distance < 6.5) weight = 2.4;
      if (attack.id === 'smash' && distance > 3.2) weight = 1.8;
      if (attack.id === 'quake' && distance > 4) weight = 1.2;
      if (attack.id === 'fury' && this.phase === 2) weight = 2.6;
      return { attack, weight };
    });
    let total = 0;
    for (const entry of weighted) total += entry.weight;
    let roll = Math.random() * total;
    for (const entry of weighted) {
      roll -= entry.weight;
      if (roll <= 0) return entry.attack;
    }
    return available[0];
  }

  private beginAttack(attack: BossAttackDef): void {
    this.attackDef = attack;
    this.lastAttackId = attack.id;
    this.state = 'windup';
    this.stateTime = 0;
    this.processedHits.clear();
    this.impactTriggered = false;
    this.spinVisual = 0;
    this.effectiveWindup = attack.windup * (this.phase === 2 ? 0.78 : 1);
    this.effectiveRecover = attack.recover * (this.phase === 2 ? 0.78 : 1);
    this.warningRing.visible = true;
    this.warningRing.scale.setScalar(attack.range + 0.2);
    this.chainSoundTimer = 0.25;
  }

  private updateWindup(dt: number, ctx: BossContext): void {
    this.velocity.x = damp(this.velocity.x, 0, 10, dt);
    this.velocity.z = damp(this.velocity.z, 0, 5, dt);
    if (this.attackDef && this.stateTime < this.effectiveWindup * 0.82) {
      const dx = ctx.player.position.x - this.position.x;
      const dz = ctx.player.position.z - this.position.z;
      this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), 3.4, dt);
    }
    if (this.chainSoundTimer <= 0) {
      this.chainSoundTimer = 0.36;
      ctx.audio.playSfx('chain', this.position, 0.65);
    }
    const pulse = 1 + Math.sin(this.stateTime * 12) * 0.03;
    this.warningRing.scale.setScalar((this.attackDef?.range ?? 4) * pulse + 0.2);
    if (this.stateTime >= this.effectiveWindup) {
      this.state = 'attack';
      this.stateTime = 0;
      ctx.audio.playSfx('swingHeavy', this.position, 1.15, 0.8);
      if (Math.random() < 0.55) ctx.audio.playSfx('chain', this.position, 0.8);
    }
  }

  private updateAttack(dt: number, ctx: BossContext): void {
    const attack = this.attackDef;
    if (!attack) {
      this.state = 'chase';
      return;
    }
    const active = attack.active;
    const progress = clamp(this.stateTime / active, 0, 1);

    if (attack.effect === 'spin') {
      this.spinVisual = easeOutCubic(progress) * TAU;
    }

    if (!this.impactTriggered && this.stateTime >= active * 0.42) {
      this.impactTriggered = true;
      this.triggerImpactFx(attack, ctx);
    }

    for (let i = 0; i < attack.hitMoments.length; i++) {
      if (this.processedHits.has(i)) continue;
      if (progress >= attack.hitMoments[i]) {
        this.processedHits.add(i);
        this.performAttackHit(attack, ctx);
      }
    }

    this.velocity.x = damp(this.velocity.x, 0, 9, dt);
    this.velocity.z = damp(this.velocity.z, 0, 9, dt);

    if (this.stateTime >= active) {
      this.state = 'recover';
      this.stateTime = 0;
      this.warningRing.visible = false;
      this.spinVisual = 0;
    }
  }

  private triggerImpactFx(attack: BossAttackDef, ctx: BossContext): void {
    const fx = Math.sin(this.yaw) * 3.4 + this.position.x;
    const fz = Math.cos(this.yaw) * 3.4 + this.position.z;
    if (attack.effect === 'quake') {
      ctx.effects.heavyImpact(this.position.x, this.position.y, this.position.z, attack.shockwave ?? 7.4);
      ctx.effects.dustBurst(fx, this.position.y, fz, 30, 2.2, 2);
      ctx.audio.playSfx('quake', this.position, 1);
      ctx.camera.addShake(0.85);
    } else if (attack.effect === 'smash') {
      ctx.effects.heavyImpact(fx, this.position.y, fz, attack.shockwave ?? 5.4);
      ctx.audio.playSfx('quake', this.position, 0.6);
      ctx.camera.addShake(0.6);
    } else if (attack.effect === 'spin' || attack.effect === 'sweep' || attack.effect === 'fury') {
      ctx.effects.dustBurst(fx, this.position.y, fz, 10, 1.1, 0.8);
      ctx.audio.playSfx('chain', this.position, 0.8);
      ctx.camera.addShake(0.25);
    } else if (attack.effect === 'bash') {
      ctx.audio.playSfx('metal', this.position, 0.7);
      ctx.camera.addShake(0.3);
    }
  }

  private performAttackHit(attack: BossAttackDef, ctx: BossContext): void {
    const player = ctx.player;
    if (player.isDead) return;
    const inRange = pointInSector(
      this.position.x,
      this.position.z,
      this.yaw,
      attack.range,
      attack.arc,
      player.position.x,
      player.position.z,
      0.46,
    );
    if (!inRange) return;
    const unblockable = attack.effect === 'quake' || attack.effect === 'fury';
    player.receiveHit(attack.damage * this.difficulty.enemyDamage, this.position.x, this.position.z, unblockable, true, 'boss');
  }

  private updateRecover(dt: number, ctx: BossContext): void {
    this.velocity.x = damp(this.velocity.x, 0, 8, dt);
    this.velocity.z = damp(this.velocity.z, 0, 8, dt);
    if (this.chainSoundTimer <= 0) {
      this.chainSoundTimer = 0.5;
      ctx.audio.playSfx('chain', this.position, 0.3);
    }
    if (this.stateTime >= this.effectiveRecover) {
      this.attackCooldown = (this.attackDef?.cooldown ?? BOSS.attackCooldown) * (this.phase === 2 ? 0.58 : 1);
      this.state = 'chase';
      this.stateTime = 0;
      this.attackDef = null;
    }
  }

  private updateGroupTransform(): void {
    this.group.rotation.y = this.yaw + this.spinVisual;
  }

  private updateFootsteps(ctx: BossContext): void {
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    if (speed > 0.8 && this.stepTimer <= 0) {
      this.stepTimer = 0.46;
      ctx.audio.playSfx('step', this.position, 0.75, 0.62);
      ctx.effects.footstepDust(this.position.x, this.position.y, this.position.z, 2);
    }
  }

  private updateDeath(dt: number, ctx: BossContext): void {
    this.deathTime += dt;
    this.velocity.set(0, 0, 0);
    this.group.position.y = ctx.world.getHeight(this.group.position.x, this.group.position.z);
    const fall = clamp((this.deathTime - 1.3) / 2.6, 0, 1);
    this.group.rotation.x = -easeOutCubic(fall) * Math.PI * 0.48;
    this.animateDeath(dt);
    if (this.deathTime > 3 && this.chainSoundTimer <= 0) {
      this.chainSoundTimer = 1.2;
      ctx.audio.playSfx('chain', this.position, 0.3);
    }
    this.updateChainVisual(true);
    void this.scene;
  }

  /* ------------------------------------------------------------------ */
  /* Damage                                                             */
  /* ------------------------------------------------------------------ */

  takeHit(
    damage: number,
    fromX: number,
    fromZ: number,
    knockback: number,
    unblockable: boolean,
    heavy: boolean,
  ): DamageResult {
    if (!this.alive || this.invulnerableTimer > 0 || this.state === 'phaseTransition' || this.state === 'dead') {
      return { hit: false, blocked: false, killed: false, damage: 0 };
    }
    const dx = fromX - this.position.x;
    const dz = fromZ - this.position.z;
    const frontal = angleDiff(Math.atan2(dx, dz), this.yaw) < Math.PI * 0.6;
    const canGuard =
      !unblockable &&
      frontal &&
      this.state !== 'stagger' &&
      (this.state === 'chase' || this.state === 'windup' || this.state === 'recover') &&
      Math.random() < BOSS.shieldGuard;

    let applied = damage;
    if (canGuard) {
      applied = damage * (1 - BOSS.shieldReduction);
      this.health = Math.max(1, this.health - applied);
      return { hit: true, blocked: true, killed: false, damage: applied };
    }

    this.health -= applied;
    this.poiseCooldown = 2.2;
    this.poise += damage * (heavy ? 0.5 : 0.32);
    void knockback;
    if (this.health <= 0) {
      this.die();
      return { hit: true, blocked: false, killed: true, damage: applied };
    }

    if (this.phase === 1 && this.health <= this.maxHealth * BOSS.phase2Threshold) {
      this.startPhaseTwo();
      return { hit: true, blocked: false, killed: false, damage: applied };
    }

    const poiseLimit = this.phase === 2 ? BOSS.phase2Poise : BOSS.poise;
    if (this.poise >= poiseLimit) {
      this.poise = 0;
      this.state = 'stagger';
      this.stateTime = 0;
      this.staggerTimer = this.phase === 2 ? 0.95 : 1.25;
      this.attackDef = null;
      this.warningRing.visible = false;
      this.spinVisual = 0;
      this.attackCooldown = Math.max(this.attackCooldown, 0.8);
    }
    return { hit: true, blocked: false, killed: false, damage: applied };
  }

  private startPhaseTwo(): void {
    this.phase = 2;
    this.poise = 0;
    this.state = 'phaseTransition';
    this.stateTime = 0;
    this.phaseTransitionTimer = 2.2;
    this.invulnerableTimer = 2.2;
    this.attackDef = null;
    this.warningRing.visible = false;
    this.spinVisual = 0;
    const ctx = this.currentCtx;
    if (ctx) {
      ctx.effects.heavyImpact(this.position.x, this.position.y, this.position.z, 8);
      ctx.effects.sparkBurst(this.position.x, this.position.y + 2.5, this.position.z, 30, 1.4);
      ctx.audio.playSfx('bossRoar', this.position, 1);
      ctx.camera.addShake(0.9);
      ctx.onPhaseTwo?.();
    }
  }

  private die(): void {
    this.alive = false;
    this.state = 'dead';
    this.health = 0;
    this.deathTime = 0;
    this.attackDef = null;
    this.warningRing.visible = false;
    this.shadow.visible = false;
    this.velocity.set(0, 0, 0);
    const ctx = this.currentCtx;
    if (ctx) {
      ctx.audio.playSfx('bossRoar', this.position, 0.8);
      ctx.audio.playSfx('death', this.position, 1);
      ctx.effects.heavyImpact(this.position.x, this.position.y, this.position.z, 7);
      ctx.effects.bloodBurst(this.position.x, this.position.y + 2, this.position.z, 0, 0, 38, 1.6);
      ctx.camera.addShake(1);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Animation                                                          */
  /* ------------------------------------------------------------------ */

  private animate(dt: number, speed: number, chasing: number): void {
    const rig = this.model.rig;
    const phase = this.animPhase;
    const move = clamp(speed / BOSS.phase2Speed, 0, 1);
    const swing = Math.sin(phase);
    let hipsY = 1.12 + Math.abs(swing) * 0.03 * move;
    let torsoX = 0.02 + move * 0.1;
    let torsoY = swing * 0.11 * move;
    let headX = -torsoX * 0.5;
    let shoulderR = -0.3;
    let shoulderRy = 0;
    let shoulderRz = 0.24;
    let elbowR = -0.5;
    let shoulderL = -0.48;
    let shoulderLy = 0;
    let shoulderLz = -0.32;
    let elbowL = -0.75;
    let legL = -0.12 + swing * 0.47 * move;
    let legR = 0.1 - swing * 0.47 * move;
    let kneeL = 0.06 + Math.max(0, -swing) * 0.32 * (0.4 + move);
    let kneeR = 0.09 + Math.max(0, swing) * 0.39 * move;
    shoulderR -= swing * 0.13 * move;
    shoulderL += swing * 0.08 * move;

    // Idle menace
    if (chasing === 0 && this.state !== 'attack' && this.state !== 'windup') {
      torsoX += Math.sin(this.time * 1.3) * 0.012;
      shoulderR += Math.sin(this.time * 1.3) * 0.015;
      shoulderL += Math.cos(this.time * 1.1) * 0.01;
    }

    if (this.state === 'phaseTransition') {
      const t = clamp(1 - this.phaseTransitionTimer / 2.2, 0, 1);
      hipsY -= 0.16 + Math.sin(t * Math.PI) * 0.12;
      torsoX = 0.3 + Math.sin(t * 22) * 0.04;
      headX = -0.25;
      shoulderR = -1.6 + Math.sin(t * 18) * 0.2;
      shoulderRz = 0.9;
      elbowR = -0.5;
      shoulderL = -1.5;
      shoulderLz = -0.7;
      elbowL = -0.4;
      legL = -0.35;
      legR = 0.25;
      kneeL = 0.45;
      kneeR = 0.35;
    } else if (this.state === 'stagger') {
      const t = clamp(1 - this.staggerTimer / 1.25, 0, 1);
      hipsY -= 0.18;
      torsoX = 0.32 - t * 0.1;
      torsoY = -0.15;
      headX = 0.3;
      shoulderR = -0.2;
      shoulderRz = 0.1;
      elbowR = -0.3;
      shoulderL = -0.2;
      shoulderLz = -0.2;
      elbowL = -0.3;
      legL = -0.3;
      legR = 0.3;
      kneeL = 0.5;
      kneeR = 0.4;
    } else if (this.state === 'windup' && this.attackDef) {
      const t = easeInOutCubic(clamp(this.stateTime / this.effectiveWindup, 0, 1));
      const attack = this.attackDef;
      switch (attack.effect) {
        case 'sweep':
          torsoY = -0.8 * t;
          torsoX = 0.02 + 0.04 * t;
          shoulderR = -0.3 - 1.2 * t;
          shoulderRy = -0.2 - 0.5 * t;
          shoulderRz = 0.24 + 0.65 * t;
          elbowR = -0.5 - 0.3 * t;
          shoulderL = -0.65 - 0.4 * t;
          shoulderLz = -0.4;
          elbowL = -0.95;
          hipsY -= 0.06 * t;
          break;
        case 'smash':
          torsoX = 0.02 - 0.22 * t;
          shoulderR = -0.3 - 2.6 * t;
          elbowR = -0.5 + 0.25 * t;
          shoulderL = -0.8 - 1.7 * t;
          shoulderLz = -0.45;
          elbowL = -0.6;
          hipsY -= 0.05 * t;
          break;
        case 'spin':
          torsoX = 0.02 + 0.12 * t;
          torsoY = 0.3 * t;
          shoulderR = -1.2 - 0.2 * t;
          shoulderRz = 0.4;
          elbowR = -0.2;
          shoulderL = -1.1;
          shoulderLz = -0.6;
          elbowL = -0.2;
          hipsY -= 0.1 * t;
          break;
        case 'bash':
          torsoX = 0.13;
          torsoY = -0.16 * t;
          shoulderL = -0.6 - 0.9 * t;
          shoulderLz = -0.4;
          elbowL = -1.1 - 0.4 * t;
          shoulderR = -0.5;
          shoulderRz = -0.1;
          elbowR = -0.8;
          legL = -0.22 * t;
          legR = 0.16 * t;
          kneeL = 0.25;
          kneeR = 0.2;
          break;
        case 'quake':
          hipsY -= 0.1 * t;
          torsoX = 0.04 - 0.4 * t;
          shoulderR = -0.3 - 2.9 * t;
          elbowR = -0.5 + 0.22 * t;
          shoulderL = -0.48 - 2.6 * t;
          elbowL = -0.5;
          shoulderRz = 0.12;
          shoulderLz = -0.2;
          break;
        case 'fury':
          torsoY = -0.5 * t;
          shoulderR = -0.3 - 1.4 * t;
          shoulderRz = 0.24 + 0.7 * t;
          elbowR = -0.5 + 0.1 * t;
          shoulderL = -0.6;
          shoulderLz = -0.5;
          elbowL = -0.4;
          hipsY -= 0.05 * t;
          break;
        default:
          break;
      }
    } else if (this.state === 'attack' && this.attackDef) {
      const t = easeOutCubic(clamp(this.stateTime / this.attackDef.active, 0, 1));
      const attack = this.attackDef;
      switch (attack.effect) {
        case 'sweep':
          torsoY = -0.8 + 1.7 * t;
          torsoX = 0.06 + 0.1 * t;
          shoulderR = -1.5 + 1.1 * t;
          shoulderRy = -0.7 + 1.3 * t;
          shoulderRz = 0.89 - 0.6 * t;
          elbowR = -0.8 + 0.5 * t;
          shoulderL = -1.05 + 0.7 * t;
          shoulderLz = -0.4;
          elbowL = -0.95;
          legL = -0.22 + 0.24 * t;
          legR = 0.18 - 0.2 * t;
          break;
        case 'smash':
          torsoX = -0.2 + 0.9 * t;
          shoulderR = -2.9 + 2.5 * t;
          elbowR = -0.25 + 0.1 * t;
          shoulderL = -2.5 + 2.2 * t;
          elbowL = -0.6;
          hipsY -= 0.05;
          break;
        case 'spin':
          shoulderR = -1.4;
          shoulderRz = 0.4;
          elbowR = -0.18;
          shoulderL = -1.15;
          shoulderLz = -0.6;
          elbowL = -0.2;
          torsoX = 0.12;
          hipsY -= 0.1;
          break;
        case 'bash':
          torsoX = 0.13 + 0.18 * t;
          torsoY = -0.16 + 0.3 * t;
          shoulderL = -1.5 - 0.4 * t;
          shoulderLz = -0.4;
          elbowL = -1.5 + 0.8 * t;
          legL = -0.22 + 0.25 * t;
          legR = 0.16 - 0.18 * t;
          break;
        case 'quake':
          torsoX = -0.36 + 1.0 * t;
          shoulderR = -3.2 + 2.9 * t;
          elbowR = -0.28;
          shoulderL = -3.08 + 2.8 * t;
          elbowL = -0.5;
          hipsY -= 0.1 - t * 0.06;
          legL = -0.2;
          legR = 0.2;
          kneeL = 0.4;
          kneeR = 0.35;
          break;
        case 'fury': {
          const wave = Math.sin(t * Math.PI * 3);
          torsoY = -0.5 + t * 1.1;
          shoulderR = -1.7;
          shoulderRy = -0.5 + t * 1.1 + wave * 0.2;
          shoulderRz = 0.94;
          elbowR = -0.4;
          shoulderL = -0.6;
          elbowL = -0.4;
          legL = -0.18;
          legR = 0.18;
          break;
        }
        default:
          break;
      }
    } else if (this.state === 'recover' && this.attackDef) {
      const t = easeInOutCubic(clamp(this.stateTime / this.effectiveRecover, 0, 1));
      const attack = this.attackDef;
      if (attack.effect === 'sweep' || attack.effect === 'fury') {
        torsoY = 0.9 - t * 0.85;
        shoulderR = -0.4 - t * 0.1;
        shoulderRz = 0.29;
        elbowR = -0.5;
        shoulderL = -0.35;
      } else if (attack.effect === 'quake' || attack.effect === 'smash') {
        torsoX = 0.6 - t * 0.5;
        shoulderR = -0.4;
        shoulderL = -0.5;
        elbowR = -0.5;
        elbowL = -0.7;
      } else if (attack.effect === 'bash') {
        shoulderL = -1.0 + t * 0.5;
        elbowL = -0.7;
        torsoY = 0.14 - t * 0.14;
      }
    }

    const apply = (object: THREE.Object3D, x: number, y: number, z: number): void => {
      object.rotation.x = damp(object.rotation.x, x, 10, dt);
      object.rotation.y = damp(object.rotation.y, y, 10, dt);
      object.rotation.z = damp(object.rotation.z, z, 10, dt);
    };
    rig.hips.position.y = damp(rig.hips.position.y, hipsY, 9, dt);
    apply(rig.torso, torsoX, torsoY, 0);
    apply(rig.head, headX, -torsoY * 0.5, 0);
    apply(rig.shoulderL, shoulderL, shoulderLy, shoulderLz);
    apply(rig.elbowL, elbowL, 0, 0);
    apply(rig.shoulderR, shoulderR, shoulderRy, shoulderRz);
    apply(rig.elbowR, elbowR, 0, 0);
    apply(rig.legL, legL, 0, 0);
    apply(rig.legR, legR, 0, 0);
    apply(rig.kneeL, kneeL, 0, 0);
    apply(rig.kneeR, kneeR, 0, 0);

    // Samson's tower shield is strapped to the forearm. Counter-rotate it
    // against the arm chain so it stays upright and reads as a shield rather
    // than a suitcase while he idles, advances and bashes.
    rig.shieldGroup.rotation.x = -(rig.torso.rotation.x + rig.shoulderL.rotation.x + rig.elbowL.rotation.x) * 0.9;
    rig.shieldGroup.rotation.z = -rig.shoulderL.rotation.z * 0.55;
  }

  private animateDeath(dt: number): void {
    const rig = this.model.rig;
    const buckle = clamp((this.deathTime - 0.4) / 1.1, 0, 1);
    const fall = easeOutCubic(clamp((this.deathTime - 1.3) / 2.4, 0, 1));
    rig.hips.position.y = damp(rig.hips.position.y, 1.12 - buckle * 0.55, 5, dt);
    rig.torso.rotation.x = damp(rig.torso.rotation.x, 0.1 + buckle * 0.7 + fall * 0.3, 5, dt);
    rig.head.rotation.x = damp(rig.head.rotation.x, 0.4, 5, dt);
    rig.shoulderL.rotation.x = damp(rig.shoulderL.rotation.x, -0.1, 4, dt);
    rig.shoulderR.rotation.x = damp(rig.shoulderR.rotation.x, 0.4, 4, dt);
    rig.shoulderL.rotation.z = damp(rig.shoulderL.rotation.z, -0.5, 4, dt);
    rig.shoulderR.rotation.z = damp(rig.shoulderR.rotation.z, 0.5, 4, dt);
    rig.legL.rotation.x = damp(rig.legL.rotation.x, -0.6 * buckle, 4, dt);
    rig.legR.rotation.x = damp(rig.legR.rotation.x, 0.3 * buckle, 4, dt);
    rig.kneeL.rotation.x = damp(rig.kneeL.rotation.x, 0.8 * buckle, 4, dt);
    rig.kneeR.rotation.x = damp(rig.kneeR.rotation.x, 0.5 * buckle, 4, dt);
  }

  /* ------------------------------------------------------------------ */
  /* Chain                                                              */
  /* ------------------------------------------------------------------ */

  private updateChainVisual(limp = false): void {
    this.group.updateMatrixWorld(true);
    this.model.getFlailHandLocal(this.handLocal);
    const attack = this.attackDef;
    let sag = 0.55;

    if (this.state === 'dead' || limp) {
      this.restBall.set(this.handLocal.x + 1.15, 0.48, this.handLocal.z + 0.4);
      this.ballLocal.lerp(this.restBall, 0.035);
      sag = 1.4;
    } else if (attack && (this.state === 'windup' || this.state === 'attack' || this.state === 'recover')) {
      const windupProgress = clamp(this.stateTime / this.effectiveWindup, 0, 1);
      const activeProgress = clamp(this.stateTime / attack.active, 0, 1);
      const recoverProgress = clamp(this.stateTime / this.effectiveRecover, 0, 1);
      switch (attack.effect) {
        case 'sweep': {
          if (this.state === 'windup') {
            this.ballLocal.set(2.8 + windupProgress * 1.2, 2.2 + windupProgress * 0.6, -3.0 - windupProgress * 0.7);
            sag = 0.35;
          } else if (this.state === 'attack') {
            const angle = -1.9 + activeProgress * 3.5;
            this.ballLocal.set(Math.sin(angle) * 4.7, 1.25 + Math.sin(activeProgress * Math.PI) * 0.7, Math.cos(angle) * 4.7);
            sag = 0.08;
          } else {
            this.restBall.set(this.handLocal.x + 1.0, 1.1, this.handLocal.z + 0.8);
            this.ballLocal.lerp(this.restBall, 0.08);
            sag = 0.5;
          }
          break;
        }
        case 'fury': {
          if (this.state === 'windup') {
            this.ballLocal.set(3.4, 2.4, -2.8);
            sag = 0.3;
          } else if (this.state === 'attack') {
            const angle = -1.7 + activeProgress * 6.4;
            this.ballLocal.set(Math.sin(angle) * 4.9, 1.1 + Math.abs(Math.sin(activeProgress * Math.PI * 3)) * 0.8, Math.cos(angle) * 4.9);
            sag = 0.05;
          } else {
            this.ballLocal.lerp(this.restBall.set(this.handLocal.x + 1.1, 0.9, this.handLocal.z + 0.6), 0.08);
            sag = 0.6;
          }
          break;
        }
        case 'smash': {
          if (this.state === 'windup') {
            this.ballLocal.set(0.8, 5.2 + windupProgress * 0.6, 1.4 + windupProgress * 0.5);
            sag = 0.05;
          } else if (this.state === 'attack') {
            const x = 0.4;
            const y = 5.6 - activeProgress * 5.1;
            const z = 2.0 + activeProgress * 2.0;
            this.ballLocal.set(x, Math.max(0.45, y), z);
            sag = 0.04;
          } else {
            this.ballLocal.lerp(this.restBall.set(this.handLocal.x + 0.9, 0.8, this.handLocal.z + 0.9), 0.07);
            sag = 0.5;
          }
          break;
        }
        case 'spin': {
          if (this.state === 'windup') {
            this.ballLocal.set(3.2, 1.8, -1.8);
            sag = 0.15;
          } else if (this.state === 'attack') {
            const angle = -Math.PI * 0.5 + activeProgress * TAU * 1.25;
            this.ballLocal.set(Math.sin(angle) * 4.8, 1.25, Math.cos(angle) * 4.8);
            sag = 0.04;
          } else {
            this.ballLocal.lerp(this.restBall.set(this.handLocal.x + 0.9, 1.0, this.handLocal.z + 0.6), 0.08);
            sag = 0.6;
          }
          break;
        }
        case 'bash': {
          this.ballLocal.lerp(this.restBall.set(this.handLocal.x + 1.0, 0.75, this.handLocal.z + 0.4), 0.12);
          sag = 0.9;
          break;
        }
        case 'quake': {
          if (this.state === 'windup') {
            this.ballLocal.set(0.4, 5.8 + windupProgress * 0.8, 0.8);
            sag = 0.04;
          } else if (this.state === 'attack') {
            this.ballLocal.set(0.4, Math.max(0.45, 6.0 - activeProgress * 5.6), 1.2 + activeProgress * 1.6);
            sag = 0.03;
          } else {
            this.ballLocal.lerp(this.restBall.set(this.handLocal.x + 1.0, 0.6, this.handLocal.z + 0.8), 0.07);
            sag = 0.7;
          }
          break;
        }
        default:
          break;
      }
      if (this.state === 'recover') {
        sag = Math.max(sag, 0.5);
      }
      void recoverProgress;
    } else if (this.state === 'phaseTransition') {
      const t = clamp(1 - this.phaseTransitionTimer / 2.2, 0, 1);
      const angle = this.time * 7;
      this.ballLocal.set(Math.sin(angle) * (2.5 + t * 1.6), 3.2 + Math.sin(this.time * 5) * 0.4, Math.cos(angle) * (2.5 + t * 1.6));
      sag = 0.1;
    } else if (this.state === 'stagger') {
      this.restBall.set(this.handLocal.x + 1.2, 0.5, this.handLocal.z + 0.3);
      this.ballLocal.lerp(this.restBall, 0.05);
      sag = 1.3;
    } else {
      // idle: the ball hangs and drifts like a pendulum
      const sway = Math.sin(this.time * 1.1) * 0.28;
      const sway2 = Math.cos(this.time * 0.8) * 0.22;
      this.restBall.set(this.handLocal.x + 1.0 + sway, 0.55 + Math.abs(sway) * 0.25, this.handLocal.z + 0.7 + sway2);
      this.ballLocal.lerp(this.restBall, 0.06);
      sag = 0.9;
    }

    if (this.ballLocal.y < 0.4) this.ballLocal.y = 0.4;
    this.model.updateChain(this.handLocal, this.ballLocal, sag, this.time);
  }

  /** Sample the gameplay rig and chain on a separate Animation Lab actor. */
  previewPose(clip: 'idle' | 'move' | 'attack' | 'stagger' | 'dead', elapsed: number, dt: number): void {
    this.time = elapsed;
    this.stateTime = elapsed;
    this.attackDef = null;
    this.group.rotation.x = 0;
    if (clip === 'attack') {
      const attack = BOSS.attacks[0];
      this.attackDef = attack;
      this.effectiveWindup = attack.windup;
      this.effectiveRecover = attack.recover;
      if (elapsed < attack.windup) {
        this.state = 'windup';
      } else if (elapsed < attack.windup + attack.active) {
        this.state = 'attack';
        this.stateTime -= attack.windup;
      } else {
        this.state = 'recover';
        this.stateTime -= attack.windup + attack.active;
      }
    } else {
      this.state = clip === 'move' ? 'chase' : clip === 'idle' ? 'intro' : clip;
    }

    if (clip === 'dead') {
      this.deathTime = elapsed;
      this.group.rotation.x = -easeOutCubic(clamp((elapsed - 1.3) / 2.4, 0, 1)) * Math.PI * 0.48;
      this.animateDeath(dt);
    } else {
      const speed = clip === 'move' ? BOSS.moveSpeed : 0;
      this.animPhase += dt * (1.4 + speed * 1.1);
      this.staggerTimer = Math.max(0, 1.25 - elapsed);
      this.animate(dt, speed, clip === 'move' ? 1 : 0);
    }
    this.updateChainVisual();
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  dispose(): void {
    const geometries = new Set<THREE.BufferGeometry>();
    this.group.traverse((object) => {
      if (object instanceof THREE.Mesh && object !== this.shadow) geometries.add(object.geometry);
    });
    for (const geometry of geometries) geometry.dispose();
    this.scene.remove(this.group);
  }
}
