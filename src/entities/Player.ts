import * as THREE from 'three';
import { PLAYER, type AttackDef, type DifficultyPreset } from '../config/gameConfig';
import { buildGuts, type GutsRig } from '../models/GutsModel';
import { InputManager } from '../core/InputManager';
import type { World } from '../world/World';
import type { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import type { EffectsManager } from '../effects/EffectsManager';
import type { AudioManager } from '../audio/AudioManager';
import type { RunStats } from '../core/RunStats';
import type { Enemy } from './Enemy';
import type { Samson } from './Samson';
import {
  angleDiff,
  clamp,
  damp,
  dampAngle,
  easeOutCubic,
  shortestAngle,
  TAU,
} from '../utils/math';
import type { DamageResult, LockTarget, PlayerHurtResult } from '../combat/types';
import { createBlobShadow } from '../effects/BlobShadow';
import { GutsAnimator, type GutsAnimationInput, type GutsAnimState } from '../animation/GutsAnimator';

export type PlayerState = 'idle' | 'move' | 'attack' | 'dodge' | 'block' | 'hurt' | 'guardBreak' | 'dead';
type AttackKind = 'normal' | 'heavy' | 'spin';
type HurtKind = 'light' | 'heavy' | 'guardBreak';

export interface PlayerContext {
  world: World;
  camera: ThirdPersonCamera;
  effects: EffectsManager;
  audio: AudioManager;
  stats: RunStats;
  enemies: Enemy[];
  boss: Samson | null;
  lockedTarget: LockTarget | null;
  onEnemyKilled: (enemy: Enemy) => void;
  onBossKilled: (boss: Samson) => void;
  onPlayerDamaged: (damage: number, blocked: boolean) => void;
  onPlayerDeath: () => void;
  onGuardBreak: () => void;
  triggerHitstop: (seconds: number) => void;
}

export class Player {
  readonly group = new THREE.Group();
  readonly rig: GutsRig;
  health: number;
  stamina: number;
  readonly maxHealth: number;
  readonly maxStamina = PLAYER.maxStamina;
  state: PlayerState = 'idle';
  yaw = Math.PI;
  blocking = false;
  exhausted = false;
  isDead = false;
  readonly velocity = new THREE.Vector3();
  attackDef: AttackDef | null = null;
  attackKind: AttackKind = 'normal';
  attackElapsed = 0;
  comboIndex = 0;
  damageMultiplier: number;
  dodgeTime = 0;
  deathTime = 0;
  celebrating = false;
  celebrationTime = 0;

  private readonly difficulty: DifficultyPreset;
  private readonly animator: GutsAnimator;
  private hurtKind: HurtKind = 'light';
  private blockRecoilTimer = 0;
  private turnRate = 0;
  private lastYaw = Math.PI;
  private attackHitWindow = false;
  private hasPreviousBlade = false;
  private readonly previousBladeBase = new THREE.Vector3();
  private readonly previousBladeTip = new THREE.Vector3();
  private readonly bladeBaseWorld = new THREE.Vector3();
  private readonly bladeTipWorld = new THREE.Vector3();

  private staminaRegenDelay = 0;
  private invulnerabilityTimer = 0;
  private dodgeCooldown = 0;
  private hurtTimer = 0;
  private guardBreakTimer = 0;
  private comboResetTimer = 0;
  private queuedCombo = false;
  private swingSoundPlayed = false;
  private attackTrailActive = false;
  private spinAngle = 0;
  private dodgeDirX = 0;
  private dodgeDirZ = 1;
  private sprinting = false;
  private stepDistance = 0;
  private time = 0;
  private readonly hitTargets = new Set<object>();
  private readonly moveDirection = new THREE.Vector3();
  private readonly temp = new THREE.Vector3();
  private attackHitstopTriggered = false;
  private currentContext: PlayerContext | null = null;
  private deathNotified = false;
  private externalMixer: THREE.AnimationMixer | null = null;
  private readonly shadow: THREE.Mesh = createBlobShadow(1.35);
  private readonly heroLight: THREE.PointLight;

  constructor(scene: THREE.Scene, difficulty: DifficultyPreset, rigFactory: () => GutsRig = buildGuts) {
    this.difficulty = difficulty;
    this.damageMultiplier = difficulty.playerDamage;
    this.maxHealth = Math.round(PLAYER.maxHealth * difficulty.playerHealth);
    this.health = this.maxHealth;
    this.stamina = PLAYER.maxStamina;
    this.rig = rigFactory();
    this.animator = new GutsAnimator(this.rig);
    this.group.add(this.rig.root);
    this.group.add(this.shadow);
    // A soft warm fill from the chest keeps the face and armour readable in
    // the moonlight without flattening the whole scene.
    this.heroLight = new THREE.PointLight(0xdfb58f, 2.0, 3.8, 2);
    this.heroLight.position.set(0, 2.0, 0.5);
    this.group.add(this.heroLight);
    this.group.name = 'Player';
    this.group.position.set(0, 0, 8);
    scene.add(this.group);
  }

  reset(x: number, y: number, z: number): void {
    this.group.position.set(x, y, z);
    this.group.rotation.set(0, Math.PI, 0);
    this.group.visible = true;
    this.shadow.visible = true;
    this.yaw = Math.PI;
    this.health = this.maxHealth;
    this.stamina = this.maxStamina;
    this.state = 'idle';
    this.blocking = false;
    this.exhausted = false;
    this.isDead = false;
    this.celebrating = false;
    this.celebrationTime = 0;
    this.deathTime = 0;
    this.deathNotified = false;
    this.attackHitstopTriggered = false;
    this.attackDef = null;
    this.attackKind = 'normal';
    this.attackElapsed = 0;
    this.comboIndex = 0;
    this.queuedCombo = false;
    this.staminaRegenDelay = 0;
    this.invulnerabilityTimer = 0;
    this.dodgeCooldown = 0;
    this.hurtTimer = 0;
    this.guardBreakTimer = 0;
    this.comboResetTimer = 0;
    this.spinAngle = 0;
    this.velocity.set(0, 0, 0);
    this.hitTargets.clear();
    this.stepDistance = 0;
    this.attackHitWindow = false;
    this.hasPreviousBlade = false;
    this.blockRecoilTimer = 0;
    this.turnRate = 0;
    this.lastYaw = this.yaw;
    this.animator.reset();
    this.group.rotation.set(0, Math.PI, 0);
  }

  get healthRatio(): number {
    return this.health / this.maxHealth;
  }

  get staminaRatio(): number {
    return this.stamina / this.maxStamina;
  }

  get position(): THREE.Vector3 {
    return this.group.position;
  }

  get isInvulnerable(): boolean {
    return this.invulnerabilityTimer > 0;
  }

  get isDodging(): boolean {
    return this.state === 'dodge' && this.dodgeTime >= PLAYER.dodge.iframeStart && this.dodgeTime <= PLAYER.dodge.iframeEnd;
  }

  celebrate(): void {
    this.celebrating = true;
    this.celebrationTime = 0;
    this.state = 'idle';
    this.attackDef = null;
    this.blocking = false;
    this.velocity.set(0, 0, 0);
  }

  /**
   * Hook for a future GLB/skeletal rig: once an AnimationMixer is attached,
   * procedural joint posing is skipped and the mixer drives the skeleton.
   * Gameplay hit volumes remain independent from the visual model.
   */
  setExternalAnimationMixer(mixer: THREE.AnimationMixer | null): void {
    this.externalMixer = mixer;
  }

  /** Idle-only tick for menus, the ready pose and the boss reveal. */
  updateIdlePreview(dt: number, ctx: PlayerContext): void {
    this.currentContext = ctx;
    this.time += dt;
    if (this.isDead) {
      this.deathTime += dt;
      this.animateDeath(dt, ctx);
      return;
    }
    this.velocity.set(0, 0, 0);
    this.state = 'idle';
    this.blocking = false;
    this.group.position.y = ctx.world.getHeight(this.group.position.x, this.group.position.z);
    this.group.rotation.x = 0;
    this.group.rotation.y = this.yaw;
    this.group.updateMatrixWorld(true);
    if (this.externalMixer) {
      this.externalMixer.update(dt);
    } else {
      this.animator.update(dt, this.buildAnimationInput(true, ctx));
      this.group.updateMatrixWorld(true);
    }
    ctx.effects.swordTrail.update(dt, false, null, null);
  }

  update(dt: number, input: InputManager, cameraYaw: number, ctx: PlayerContext): void {
    this.currentContext = ctx;
    this.time += dt;
    if (this.isDead) {
      this.deathTime += dt;
      this.animateDeath(dt, ctx);
      ctx.effects.swordTrail.update(dt, false, null, null);
      return;
    }

    this.updateTimers(dt);
    if (this.celebrating) this.celebrationTime += dt;

    const locked = ctx.lockedTarget && ctx.lockedTarget.alive ? ctx.lockedTarget : null;

    const inputX = (input.down('right') ? 1 : 0) - (input.down('left') ? 1 : 0);
    const inputZ = (input.down('forward') ? 1 : 0) - (input.down('back') ? 1 : 0);
    const fx = Math.sin(cameraYaw);
    const fz = Math.cos(cameraYaw);
    const rx = -Math.cos(cameraYaw);
    const rz = Math.sin(cameraYaw);
    this.moveDirection.set(fx * inputZ + rx * inputX, 0, fz * inputZ + rz * inputX);
    const hasMoveInput = this.moveDirection.lengthSq() > 0.001;
    if (hasMoveInput) this.moveDirection.normalize();

    this.sprinting = false;

    if (this.state === 'attack') {
      this.updateAttack(dt, input, cameraYaw, ctx, locked);
    } else if (this.state === 'dodge') {
      this.updateDodge(dt);
    } else if (this.state === 'hurt' || this.state === 'guardBreak') {
      this.updateStagger(dt);
    } else {
      this.updateGrounded(dt, input, cameraYaw, ctx, locked, hasMoveInput);
    }

    this.integrateMovement(dt, ctx);
    this.updateStamina(dt);
    this.updateGroupTransform(dt);
    this.animate(dt, ctx);
    this.group.updateMatrixWorld(true);

    if (this.attackHitWindow && this.state === 'attack' && this.attackDef) {
      this.detectAttackHits(ctx, this.attackDef);
      this.attackHitWindow = false;
    }
    this.updateSwordTrail(dt, ctx);
    this.updateFootsteps(dt, ctx);
  }

  private updateTimers(dt: number): void {
    this.staminaRegenDelay = Math.max(0, this.staminaRegenDelay - dt);
    this.invulnerabilityTimer = Math.max(0, this.invulnerabilityTimer - dt);
    this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    this.blockRecoilTimer = Math.max(0, this.blockRecoilTimer - dt);
    if (this.hurtTimer > 0) this.hurtTimer = Math.max(0, this.hurtTimer - dt);
    if (this.guardBreakTimer > 0) this.guardBreakTimer = Math.max(0, this.guardBreakTimer - dt);
    if (this.comboResetTimer > 0) {
      this.comboResetTimer = Math.max(0, this.comboResetTimer - dt);
      if (this.comboResetTimer === 0 && this.state !== 'attack') this.comboIndex = 0;
    }
  }

  private updateGrounded(
    dt: number,
    input: InputManager,
    cameraYaw: number,
    ctx: PlayerContext,
    locked: LockTarget | null,
    hasMoveInput: boolean,
  ): void {
    // Defensive actions take priority; holding guard is evaluated after attacks
    // so a still-held RMB never swallows a click.
    if (!this.celebrating && this.dodgeCooldown <= 0 && input.consume('dodge')) {
      if (this.stamina >= PLAYER.dodge.stamina) {
        const dir = hasMoveInput ? this.moveDirection : this.temp.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
        this.startDodge(dir.x, dir.z, ctx);
        return;
      }
    }

    if (!this.celebrating && input.consume('heavy')) {
      if (this.canPay(PLAYER.attacks.heavy.stamina)) {
        this.startAttack('heavy', 0, cameraYaw, ctx, locked);
        return;
      }
    }
    if (!this.celebrating && input.consume('spin')) {
      if (this.canPay(PLAYER.attacks.spin.stamina)) {
        this.startAttack('spin', 0, cameraYaw, ctx, locked);
        return;
      }
    }

    const wantsAttack = !this.celebrating && input.consume('attack');
    if (wantsAttack) {
      const nextIndex = this.comboResetTimer > 0 && this.comboResetTimer < PLAYER.comboWindow && this.comboIndex < 2 ? this.comboIndex + 1 : 0;
      const def = PLAYER.attacks.normal[nextIndex];
      if (this.canPay(def.stamina)) {
        this.startAttack('normal', nextIndex, cameraYaw, ctx, locked);
        return;
      }
    }

    this.blocking = !this.celebrating && input.down('block') && this.stamina > 0;
    const canSprint = input.down('sprint') && hasMoveInput && !this.blocking && !this.exhausted && this.stamina > 0;
    this.sprinting = canSprint;

    let speed = PLAYER.runSpeed;
    if (this.blocking) speed = PLAYER.blockSpeed;
    else if (canSprint) speed = PLAYER.sprintSpeed;

    let desiredX = 0;
    let desiredZ = 0;
    if (hasMoveInput && !this.celebrating) {
      desiredX = this.moveDirection.x * speed;
      desiredZ = this.moveDirection.z * speed;
    }

    const lambda = hasMoveInput ? 13 : 19;
    this.velocity.x = damp(this.velocity.x, desiredX, lambda, dt);
    this.velocity.z = damp(this.velocity.z, desiredZ, lambda, dt);

    if (this.blocking || locked) {
      const targetYaw = this.blocking ? cameraYaw : this.getAimYaw(cameraYaw, locked);
      this.yaw = dampAngle(this.yaw, targetYaw, 12, dt);
    } else if (hasMoveInput) {
      const targetYaw = Math.atan2(this.moveDirection.x, this.moveDirection.z);
      this.yaw = dampAngle(this.yaw, targetYaw, PLAYER.turnSpeed, dt);
    }

    if (canSprint && hasMoveInput) {
      this.stamina = Math.max(0, this.stamina - PLAYER.sprint.staminaDrain * dt);
      this.staminaRegenDelay = 0.55;
      if (this.stamina <= 0) {
        this.exhausted = true;
        this.sprinting = false;
      }
    }

    this.spinAngle = damp(this.spinAngle, 0, 20, dt);
    this.state = this.blocking ? 'block' : hasMoveInput ? 'move' : 'idle';
    this.attackTrailActive = false;
  }

  private updateAttack(dt: number, input: InputManager, cameraYaw: number, ctx: PlayerContext, locked: LockTarget | null): void {
    const def = this.attackDef;
    if (!def) {
      this.state = 'idle';
      return;
    }

    const wasElapsed = this.attackElapsed;
    this.attackElapsed += dt;
    const activeStart = def.windup;
    const activeEnd = def.windup + def.active;
    const total = activeEnd + def.recover;

    // Dodge-cancel out of the recovery frames. This keeps the player honest
    // about commitment while giving a fair answer to the boss's next wind-up.
    if (wasElapsed >= activeEnd && this.dodgeCooldown <= 0 && this.stamina >= PLAYER.dodge.stamina && input.consume('dodge')) {
      const dir = this.moveDirection.lengthSq() > 0.001 ? this.moveDirection : this.temp.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
      this.startDodge(dir.x, dir.z, ctx);
      return;
    }

    if (!this.swingSoundPlayed && wasElapsed < activeStart && this.attackElapsed >= activeStart) {
      ctx.audio.playSfx(this.attackKind === 'normal' ? 'swing' : 'swingHeavy', null, this.attackKind === 'normal' ? 0.8 : 1);
      this.swingSoundPlayed = true;
    }

    this.attackHitWindow = false;
    this.attackTrailActive = false;

    // Buffer the next cut during the current one. Accept it even during the
    // early wind-up so fast, deliberate click sequences never feel dropped.
    if (this.attackKind === 'normal' && this.comboIndex < 2 && input.consume('attack')) {
      this.queuedCombo = true;
    }

    // Slow, readable lunge synchronized with the strike.
    if (this.attackElapsed > def.windup * 0.8 && this.attackElapsed < activeEnd) {
      const denominator = Math.max(0.05, activeEnd - def.windup * 0.8);
      const lungeStep = (def.lunge * dt) / denominator;
      this.group.position.x += Math.sin(this.yaw) * lungeStep;
      this.group.position.z += Math.cos(this.yaw) * lungeStep;
    }

    if (this.attackElapsed >= activeStart && this.attackElapsed <= activeEnd) {
      this.attackHitWindow = true;
      this.attackTrailActive = true;
      if (this.attackKind === 'spin' && this.attackElapsed - dt < activeStart) {
        ctx.effects.dustBurst(this.group.position.x, this.group.position.y, this.group.position.z, 26, 1.8, 2.2);
        ctx.effects.shockwave(this.group.position.x, this.group.position.y, this.group.position.z, 3.3, 0x6a5a43, 0.55);
        ctx.camera.addShake(0.22);
      }
    }

    // Start the next cut during the early recovery, giving the combo a tight,
    // deliberate rhythm instead of waiting out the whole recovery animation.
    if (
      this.queuedCombo &&
      this.attackKind === 'normal' &&
      this.comboIndex < 2 &&
      this.attackElapsed >= activeEnd + 0.15
    ) {
      const next = this.comboIndex + 1;
      const nextDef = PLAYER.attacks.normal[next];
      if (this.stamina >= nextDef.stamina) {
        this.queuedCombo = false;
        this.startAttack('normal', next, cameraYaw, ctx, locked);
        return;
      }
    }

    if (this.attackKind === 'spin') {
      const t = clamp((this.attackElapsed - activeStart) / Math.max(0.01, def.active), 0, 1);
      this.spinAngle = easeOutCubic(t) * TAU;
    } else {
      this.spinAngle = damp(this.spinAngle, 0, 25, dt);
    }

    // Keep a small amount of steering early in the wind-up.
    if (this.attackElapsed < def.windup * 0.55) {
      const targetYaw = this.getAimYaw(cameraYaw, locked);
      this.yaw = dampAngle(this.yaw, targetYaw, 10, dt);
    }

    if (this.attackElapsed >= activeStart && this.attackElapsed - dt < activeStart) {
      // attack grunts/thumps handled through swing audio
    }

    if (this.attackElapsed >= total) {
      this.finishAttack(dt, ctx);
    }
  }

  private finishAttack(dt: number, ctx: PlayerContext): void {
    const wasCombo = this.attackKind === 'normal';
    const index = this.comboIndex;
    if (this.queuedCombo && wasCombo && index < 2) {
      const next = index + 1;
      if (this.canPay(PLAYER.attacks.normal[next].stamina)) {
        const ctxTarget = null;
        this.startAttack('normal', next, this.yaw, ctx, ctxTarget);
        return;
      }
    }
    this.state = 'idle';
    this.attackDef = null;
    this.attackTrailActive = false;
    this.queuedCombo = false;
    this.spinAngle = 0;
    this.staminaRegenDelay = Math.max(this.staminaRegenDelay, 0.5);
    if (wasCombo && index < 2) {
      this.comboResetTimer = PLAYER.comboWindow;
    } else {
      this.comboResetTimer = 0;
      this.comboIndex = 0;
    }
    this.velocity.x *= 0.25;
    this.velocity.z *= 0.25;
    if (this.attackKind === 'heavy' || this.attackKind === 'spin') {
      ctx.audio.playSfx('step', null, 0.4, 0.8);
    }
  }

  private startAttack(kind: AttackKind, index: number, cameraYaw: number, ctx: PlayerContext, locked: LockTarget | null): void {
    let def: AttackDef;
    if (kind === 'normal') def = PLAYER.attacks.normal[index];
    else if (kind === 'heavy') def = PLAYER.attacks.heavy;
    else def = PLAYER.attacks.spin;

    if (this.stamina < def.stamina) return;
    this.stamina -= def.stamina;
    this.staminaRegenDelay = 0.9;
    this.exhausted = false;
    this.blocking = false;
    this.state = 'attack';
    this.attackKind = kind;
    this.attackDef = def;
    this.attackElapsed = 0;
    this.comboIndex = kind === 'normal' ? index : 0;
    this.queuedCombo = false;
    this.swingSoundPlayed = false;
    this.attackTrailActive = false;
    this.attackHitWindow = false;
    this.hasPreviousBlade = false;
    this.hitTargets.clear();
    this.attackHitstopTriggered = false;
    this.spinAngle = 0;
    this.comboResetTimer = 0;
    this.yaw = this.getAimYaw(cameraYaw, locked);
    this.velocity.x *= 0.2;
    this.velocity.z *= 0.2;

    if (kind === 'normal') ctx.stats.normalStrikes++;
    else if (kind === 'heavy') ctx.stats.heavyStrikes++;
    else ctx.stats.whirlwinds++;
  }

  private detectAttackHits(ctx: PlayerContext, def: AttackDef): void {
    this.rig.swordBase.getWorldPosition(this.bladeBaseWorld);
    this.rig.swordTip.getWorldPosition(this.bladeTipWorld);

    const samplePoints = [0.12, 0.26, 0.4, 0.54, 0.68, 0.82, 0.94, 1.0];
    const hasPrevious = this.hasPreviousBlade;
    const checkBlade = (px: number, py: number, pz: number, radius: number, centerHeight: number): boolean => {
      const centerY = py + centerHeight;
      const maxDistSq = (radius + 0.58) * (radius + 0.58);
      for (let s = 0; s < samplePoints.length; s++) {
        const t = samplePoints[s];
        const cx = this.bladeBaseWorld.x + (this.bladeTipWorld.x - this.bladeBaseWorld.x) * t;
        const cy = this.bladeBaseWorld.y + (this.bladeTipWorld.y - this.bladeBaseWorld.y) * t;
        const cz = this.bladeBaseWorld.z + (this.bladeTipWorld.z - this.bladeBaseWorld.z) * t;
        let dx = cx - px;
        let dy = cy - centerY;
        let dz = cz - pz;
        if (dx * dx + dy * dy + dz * dz <= maxDistSq) return true;

        if (hasPrevious) {
          const bx = this.previousBladeBase.x + (this.previousBladeTip.x - this.previousBladeBase.x) * t;
          const by = this.previousBladeBase.y + (this.previousBladeTip.y - this.previousBladeBase.y) * t;
          const bz = this.previousBladeBase.z + (this.previousBladeTip.z - this.previousBladeBase.z) * t;
          dx = bx - px;
          dy = by - centerY;
          dz = bz - pz;
          if (dx * dx + dy * dy + dz * dz <= maxDistSq) return true;
          dx = (cx + bx) * 0.5 - px;
          dy = (cy + by) * 0.5 - centerY;
          dz = (cz + bz) * 0.5 - pz;
          if (dx * dx + dy * dy + dz * dz <= maxDistSq) return true;
        }
      }
      return false;
    };

    let connected = false;
    let blockedAny = false;
    const damage = def.damage * this.damageMultiplier;
    const heavy = this.attackKind !== 'normal';

    const spinSweep = this.attackKind === 'spin';
    const bladeMidX = (this.bladeTipWorld.x + this.bladeBaseWorld.x) * 0.5;
    const bladeMidZ = (this.bladeTipWorld.z + this.bladeBaseWorld.z) * 0.5;
    const bladeAngle = Math.atan2(
      bladeMidX - this.group.position.x,
      bladeMidZ - this.group.position.z,
    );
    const bladeExtended = Math.hypot(
      bladeMidX - this.group.position.x,
      bladeMidZ - this.group.position.z,
    ) > 0.45;
    for (const enemy of ctx.enemies) {
      if (!enemy.alive || this.hitTargets.has(enemy)) continue;
      const dx = enemy.position.x - this.group.position.x;
      const dz = enemy.position.z - this.group.position.z;
      if (dx * dx + dz * dz > 49) continue;
      const bladeHit = checkBlade(enemy.position.x, enemy.position.y, enemy.position.z, enemy.radius, 0.95);
      // A whirlwind may catch a body the thin blade segment narrowly passes,
      // but only while the actual blade points through that body's sector.
      const spinHit =
        spinSweep &&
        bladeExtended &&
        Math.hypot(dx, dz) <= 1.95 + enemy.radius &&
        Math.abs(angleDiff(Math.atan2(dx, dz), bladeAngle)) < 0.55;
      if (!bladeHit && !spinHit) continue;
      this.hitTargets.add(enemy);
      const result: DamageResult = enemy.takeHit(
        damage,
        this.group.position.x,
        this.group.position.z,
        def.knockback,
        def.unblockable,
        heavy,
      );
      if (!result.hit) continue;
      this.applyHitFeedback(enemy.position, enemy.hitHeight, result, def, ctx);
      connected = true;
      if (result.blocked) blockedAny = true;
      ctx.stats.hitsDealt++;
      if (result.killed) {
        ctx.effects.bloodDecal(enemy.position.x, enemy.position.y, enemy.position.z, 1.25);
        ctx.onEnemyKilled(enemy);
      }
    }

    const boss = ctx.boss;
    if (boss && boss.alive && !this.hitTargets.has(boss)) {
      const dx = boss.position.x - this.group.position.x;
      const dz = boss.position.z - this.group.position.z;
      const bladeHit = checkBlade(boss.position.x, boss.position.y, boss.position.z, boss.radius, 1.45);
      const spinHit =
        spinSweep &&
        bladeExtended &&
        Math.hypot(dx, dz) <= 2.05 + boss.radius &&
        Math.abs(angleDiff(Math.atan2(dx, dz), bladeAngle)) < 0.55;
      if (dx * dx + dz * dz < 70 && (bladeHit || spinHit)) {
        this.hitTargets.add(boss);
        const result = boss.takeHit(
          damage,
          this.group.position.x,
          this.group.position.z,
          def.knockback * 0.35,
          def.unblockable,
          heavy,
        );
        if (result.hit) {
          this.applyHitFeedback(boss.position, boss.hitHeight, result, def, ctx);
          connected = true;
          if (result.blocked) blockedAny = true;
          ctx.stats.hitsDealt++;
          if (result.killed) {
            ctx.effects.bloodDecal(boss.position.x, boss.position.y, boss.position.z, 2);
            ctx.onBossKilled(boss);
          }
        }
      }
    }

    this.previousBladeBase.copy(this.bladeBaseWorld);
    this.previousBladeTip.copy(this.bladeTipWorld);
    this.hasPreviousBlade = true;

    if (connected && !this.attackHitstopTriggered) {
      this.attackHitstopTriggered = true;
      ctx.triggerHitstop(def.hitstop * (blockedAny ? 0.65 : 1));
      ctx.camera.addShake(def.shake * (blockedAny ? 0.55 : 1));
    }
  }

  private applyHitFeedback(
    position: THREE.Vector3,
    height: number,
    result: DamageResult,
    def: AttackDef,
    ctx: PlayerContext,
  ): void {
    const hitX = position.x;
    const hitY = position.y + height;
    const hitZ = position.z;
    if (result.blocked) {
      ctx.effects.sparkBurst(hitX, hitY, hitZ, 16, 1.2);
      ctx.audio.playSfx('metal', new THREE.Vector3(hitX, hitY, hitZ), 0.85, 1);
      ctx.camera.addShake(0.16);
    } else {
      ctx.effects.bloodBurst(
        hitX,
        hitY,
        hitZ,
        Math.sin(this.yaw),
        Math.cos(this.yaw),
        this.attackKind === 'heavy' ? 26 : 14,
        this.attackKind === 'heavy' ? 1.4 : 1,
      );
      if (this.attackKind === 'heavy') {
        ctx.effects.dustBurst(hitX, position.y, hitZ, 10, 0.7, 1.2);
      }
      ctx.audio.playSfx(this.attackKind === 'heavy' ? 'hitHeavy' : 'hit', new THREE.Vector3(hitX, hitY, hitZ), 1);
    }
  }

  private updateStamina(dt: number): void {
    const blocking = this.blocking;
    const canRegen =
      this.state !== 'attack' &&
      this.state !== 'dodge' &&
      this.state !== 'guardBreak' &&
      this.state !== 'hurt' &&
      !blocking &&
      !this.sprinting &&
      this.staminaRegenDelay <= 0;
    if (canRegen) {
      this.stamina = Math.min(this.maxStamina, this.stamina + PLAYER.staminaRegen * this.difficulty.staminaRegen * dt);
    }
    if (this.exhausted && this.stamina > this.maxStamina * 0.22) this.exhausted = false;
  }

  private updateDodge(dt: number): void {
    this.dodgeTime += dt;
    const t = clamp(this.dodgeTime / PLAYER.dodge.duration, 0, 1);
    const speedCurve = 1 - easeOutCubic(t) * 0.65;
    this.velocity.x = this.dodgeDirX * PLAYER.dodge.speed * speedCurve;
    this.velocity.z = this.dodgeDirZ * PLAYER.dodge.speed * speedCurve;
    this.spinAngle = 0;
    this.attackTrailActive = false;
    if (this.dodgeTime >= PLAYER.dodge.duration) {
      this.state = 'idle';
      this.velocity.x *= 0.25;
      this.velocity.z *= 0.25;
      this.staminaRegenDelay = 0.55;
    }
  }

  private startDodge(dirX: number, dirZ: number, ctx: PlayerContext): void {
    const len = Math.hypot(dirX, dirZ) || 1;
    this.dodgeDirX = dirX / len;
    this.dodgeDirZ = dirZ / len;
    this.state = 'dodge';
    this.blocking = false;
    this.attackHitWindow = false;
    this.attackTrailActive = false;
    this.hasPreviousBlade = false;
    this.dodgeTime = 0;
    this.dodgeCooldown = PLAYER.dodge.cooldown;
    this.stamina = Math.max(0, this.stamina - PLAYER.dodge.stamina);
    this.staminaRegenDelay = 0.8;
    this.invulnerabilityTimer = Math.max(this.invulnerabilityTimer, PLAYER.dodge.iframeEnd);
    this.yaw = Math.atan2(this.dodgeDirX, this.dodgeDirZ);
    ctx.stats.dodges++;
    ctx.audio.playSfx('dodge', null, 0.7);
    ctx.effects.footstepDust(this.group.position.x, this.group.position.y, this.group.position.z, 1);
    this.velocity.x = this.dodgeDirX * PLAYER.dodge.speed;
    this.velocity.z = this.dodgeDirZ * PLAYER.dodge.speed;
  }

  private updateStagger(dt: number): void {
    if (this.state === 'hurt') {
      if (this.hurtTimer <= 0) this.state = 'idle';
    } else {
      if (this.guardBreakTimer <= 0) this.state = 'idle';
    }
    this.attackTrailActive = false;
    this.spinAngle = 0;
    this.velocity.x = damp(this.velocity.x, 0, 5, dt);
    this.velocity.z = damp(this.velocity.z, 0, 5, dt);
  }

  private integrateMovement(dt: number, ctx: PlayerContext): void {
    this.group.position.x += this.velocity.x * dt;
    this.group.position.z += this.velocity.z * dt;
    ctx.world.resolveMovement(this.group.position, PLAYER.capsuleRadius);

    // Do not stand inside living enemies.
    for (const enemy of ctx.enemies) {
      if (!enemy.alive) continue;
      const dx = this.group.position.x - enemy.position.x;
      const dz = this.group.position.z - enemy.position.z;
      const minDist = PLAYER.capsuleRadius + enemy.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minDist * minDist && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const push = (minDist - d) / d;
        this.group.position.x += dx * push * 0.55;
        this.group.position.z += dz * push * 0.55;
      }
    }
    const boss = ctx.boss;
    if (boss && boss.alive) {
      const dx = this.group.position.x - boss.position.x;
      const dz = this.group.position.z - boss.position.z;
      const minDist = PLAYER.capsuleRadius + boss.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < minDist * minDist && d2 > 0.0001) {
        const d = Math.sqrt(d2);
        const push = (minDist - d) / d;
        this.group.position.x += dx * push;
        this.group.position.z += dz * push;
      }
    }

    this.group.position.y = ctx.world.getHeight(this.group.position.x, this.group.position.z);
  }

  private updateGroupTransform(dt: number): void {
    const yaw = this.yaw + this.spinAngle;
    if (dt > 0.0001) {
      const targetTurn = shortestAngle(yaw - this.lastYaw) / dt;
      this.turnRate = damp(this.turnRate, targetTurn, 14, dt);
    }
    this.lastYaw = yaw;
    this.group.rotation.x = 0;
    this.group.rotation.y = yaw;
  }

  private updateFootsteps(dt: number, ctx: PlayerContext): void {
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    if (speed > 0.5 && this.state !== 'attack' && this.state !== 'dodge' && this.state !== 'dead') {
      this.stepDistance += speed * dt;
      // Match the footfalls to the gait cycle used by the animator.
      const stride = this.sprinting ? 1.45 : speed > 6 ? 1.16 : 0.8;
      if (this.stepDistance >= stride) {
        this.stepDistance = 0;
        ctx.audio.playSfx('step', null, this.sprinting ? 0.65 : 0.45, this.sprinting ? 1.2 : 1);
        if (this.sprinting || this.state === 'block') {
          ctx.effects.footstepDust(this.group.position.x, this.group.position.y, this.group.position.z, this.sprinting ? 1.2 : 0.6);
        }
      }
    } else {
      this.stepDistance = Math.min(this.stepDistance, 0.6);
    }
  }

  private updateSwordTrail(dt: number, ctx: PlayerContext): void {
    if (this.attackTrailActive && this.state === 'attack') {
      this.group.updateMatrixWorld(true);
      this.rig.swordBase.getWorldPosition(this.bladeBaseWorld);
      this.rig.swordTip.getWorldPosition(this.bladeTipWorld);
      // Only the outer part of the blade leaves a ribbon; a full guard-to-tip
      // ribbon becomes a giant opaque fan at this weapon length.
      this.bladeBaseWorld.lerp(this.bladeTipWorld, 0.52);
      ctx.effects.swordTrail.update(dt, true, this.bladeBaseWorld, this.bladeTipWorld);
    } else {
      ctx.effects.swordTrail.update(dt, false, null, null);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Damage                                                             */
  /* ------------------------------------------------------------------ */

  receiveHit(damage: number, fromX: number, fromZ: number, unblockable: boolean, heavy: boolean): PlayerHurtResult {
    if (this.isDead) return { outcome: 'dead', damage: 0 };
    const ctx = this.currentContext;
    if (this.invulnerabilityTimer > 0 || this.isDodging) {
      return { outcome: 'dodged', damage: 0 };
    }

    const dirAngle = Math.atan2(fromX - this.group.position.x, fromZ - this.group.position.z);
    const frontal = angleDiff(dirAngle, this.yaw) < PLAYER.block.angle * 0.5;
    const guardActive = this.blocking && this.stamina > 0 && !unblockable && frontal;

    // Late heavy/spin active frames shrug off interruption.
    const hyperArmor =
      this.state === 'attack' &&
      (this.attackKind === 'heavy' || this.attackKind === 'spin') &&
      this.attackDef !== null &&
      this.attackElapsed >= this.attackDef.windup &&
      this.attackElapsed <= this.attackDef.windup + this.attackDef.active;

    if (guardActive) {
      const cost = damage * PLAYER.block.staminaPerDamage;
      if (this.stamina >= cost) {
        this.stamina -= cost;
        this.staminaRegenDelay = 0.8;
        const chip = damage * PLAYER.block.chipDamage;
        this.health = Math.max(0, this.health - chip);
        this.invulnerabilityTimer = 0.18;
        this.velocity.x += Math.sin(dirAngle) * 1.2;
        this.velocity.z += Math.cos(dirAngle) * 1.2;
        this.blockRecoilTimer = 0.28;
        if (ctx) {
          ctx.stats.blocks++;
          ctx.onPlayerDamaged(chip, true);
          ctx.effects.sparkBurst(this.group.position.x, this.group.position.y + 1.25, this.group.position.z, 14, 1);
          ctx.audio.playSfx('block', null, 0.9);
          ctx.camera.addShake(0.26);
          ctx.triggerHitstop(0.045);
        }
        if (this.health <= 0) {
          this.die();
          return { outcome: 'dead', damage: chip };
        }
        return { outcome: 'blocked', damage: chip };
      }
      // Guard crushed
      this.stamina = 0;
      this.exhausted = true;
      this.health = Math.max(0, this.health - damage * 0.5);
      this.blocking = false;
      this.state = 'guardBreak';
      this.hurtKind = 'guardBreak';
      this.attackHitWindow = false;
      this.attackTrailActive = false;
      this.hasPreviousBlade = false;
      this.guardBreakTimer = PLAYER.block.breakStagger;
      this.staminaRegenDelay = 1.2;
      this.velocity.x += Math.sin(dirAngle) * 4;
      this.velocity.z += Math.cos(dirAngle) * 4;
      this.invulnerabilityTimer = 0.4;
      if (ctx) {
        ctx.stats.hitsTaken++;
        ctx.onPlayerDamaged(damage * 0.5, false);
        ctx.onGuardBreak();
        ctx.effects.sparkBurst(this.group.position.x, this.group.position.y + 1.25, this.group.position.z, 22, 1.4);
        ctx.effects.bloodBurst(this.group.position.x, this.group.position.y + 1.2, this.group.position.z, Math.sin(dirAngle), Math.cos(dirAngle), 8, 0.8);
        ctx.audio.playSfx('metal', null, 1);
        ctx.audio.playSfx('hurt', null, 0.8);
        ctx.camera.addShake(0.55);
        ctx.triggerHitstop(0.07);
      }
      if (this.health <= 0) {
        this.die();
        return { outcome: 'dead', damage: damage * 0.5 };
      }
      return { outcome: 'guardBreak', damage: damage * 0.5 };
    }

    const finalDamage = damage * (heavy ? 1 : 1);
    this.health = Math.max(0, this.health - finalDamage);
    this.invulnerabilityTimer = PLAYER.hurtInvulnerability;
    this.staminaRegenDelay = 0.8;
    const dir = Math.atan2(this.group.position.x - fromX, this.group.position.z - fromZ);
    const knock = (heavy ? 7.5 : 3.2) * (this.state === 'attack' && this.attackKind === 'heavy' ? 0.35 : 1);
    this.velocity.x += Math.sin(dir) * knock;
    this.velocity.z += Math.cos(dir) * knock;

    this.hurtKind = heavy ? 'heavy' : 'light';
    if (!hyperArmor) {
      this.state = 'hurt';
      this.hurtTimer = PLAYER.hurtStagger;
      this.attackDef = null;
      this.attackHitWindow = false;
      this.attackTrailActive = false;
      this.hasPreviousBlade = false;
      this.blocking = false;
      this.queuedCombo = false;
      this.comboIndex = 0;
      this.spinAngle = 0;
    }

    if (ctx) {
      ctx.stats.hitsTaken++;
      ctx.onPlayerDamaged(finalDamage, false);
      ctx.effects.bloodBurst(
        this.group.position.x,
        this.group.position.y + 1.2,
        this.group.position.z,
        Math.sin(dirAngle),
        Math.cos(dirAngle),
        heavy ? 18 : 10,
        heavy ? 1.2 : 0.8,
      );
      ctx.audio.playSfx('hurt', null, 0.9);
      ctx.audio.playSfx(heavy ? 'hitHeavy' : 'hit', null, 0.9);
      ctx.camera.addShake(heavy ? 0.7 : 0.4);
      ctx.triggerHitstop(0.05);
    }

    if (this.health <= 0) {
      this.die();
      return { outcome: 'dead', damage: finalDamage };
    }
    return { outcome: 'hit', damage: finalDamage };
  }

  private die(): void {
    if (this.isDead) return;
    this.isDead = true;
    this.state = 'dead';
    this.health = 0;
    this.attackDef = null;
    this.attackHitWindow = false;
    this.attackTrailActive = false;
    this.hasPreviousBlade = false;
    this.blocking = false;
    this.deathTime = 0;
    this.velocity.set(0, 0, 0);
    this.spinAngle = 0;
    this.attackTrailActive = false;
    this.celebrating = false;
    this.rig.sword.rotation.set(0.2, 0, 0.3);
    const ctx = this.currentContext;
    if (ctx) {
      ctx.audio.playSfx('death', null, 1);
      ctx.effects.bloodBurst(this.group.position.x, this.group.position.y + 1, this.group.position.z, 0, 0, 22, 1.2);
      ctx.camera.addShake(0.8);
      if (!this.deathNotified) {
        this.deathNotified = true;
        ctx.onPlayerDeath();
      }
    }
  }

  private canPay(cost: number): boolean {
    return this.stamina >= cost && !this.exhausted;
  }

  private getAimYaw(cameraYaw: number, locked: LockTarget | null): number {
    if (locked) {
      return Math.atan2(locked.position.x - this.group.position.x, locked.position.z - this.group.position.z);
    }
    return cameraYaw;
  }

  /* ------------------------------------------------------------------ */
  /* Animation controller                                               */
  /* ------------------------------------------------------------------ */

  private animate(dt: number, ctx: PlayerContext): void {
    if (this.externalMixer) {
      this.externalMixer.update(dt);
      return;
    }
    this.animator.update(dt, this.buildAnimationInput(false, ctx));
  }

  private buildAnimationInput(preview: boolean, ctx?: PlayerContext): GutsAnimationInput {
    const speed = Math.hypot(this.velocity.x, this.velocity.z);
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const localMoveZ = speed > 0.001 ? (this.velocity.x * sin + this.velocity.z * cos) / speed : 0;
    const localMoveX = speed > 0.001 ? (this.velocity.x * cos - this.velocity.z * sin) / speed : 0;
    const px = this.group.position.x;
    const pz = this.group.position.z;
    const footGroundL = ctx ? ctx.world.getHeight(px - cos * 0.15, pz + sin * 0.15) : undefined;
    const footGroundR = ctx ? ctx.world.getHeight(px + cos * 0.15, pz - sin * 0.15) : undefined;
    return {
      state: this.state as GutsAnimState,
      speed,
      localMoveX,
      localMoveZ,
      turnRate: this.turnRate,
      sprinting: this.sprinting,
      blocking: this.blocking || this.state === 'block',
      attackKind: this.state === 'attack' ? this.attackKind : null,
      attackDef: this.state === 'attack' ? this.attackDef : null,
      attackElapsed: this.attackElapsed,
      comboIndex: this.comboIndex,
      dodgeTime: this.dodgeTime,
      hurtKind: this.hurtKind,
      blockRecoil: clamp(this.blockRecoilTimer / 0.28, 0, 1),
      celebrating: this.celebrating,
      isDead: this.isDead,
      deathTime: this.deathTime,
      preview,
      onGround: true,
      footGroundL,
      footGroundR,
    };
  }

  private animateDeath(dt: number, ctx: PlayerContext): void {
    this.shadow.visible = false;
    const t = clamp(this.deathTime / 1.1, 0, 1);
    const eased = easeOutCubic(t);
    this.group.position.y = ctx.world.getHeight(this.group.position.x, this.group.position.z) + eased * 0.08;
    this.group.rotation.x = -eased * Math.PI * 0.47;
    this.group.rotation.y = this.yaw;
    this.group.updateMatrixWorld(true);
    if (this.externalMixer) {
      this.externalMixer.update(dt);
    } else {
      this.animator.update(dt, this.buildAnimationInput(false, ctx));
      this.group.updateMatrixWorld(true);
    }
  }

  /** Called by the game to end the player's fall when the death screen starts. */
  markDeadVisual(): void {
    this.deathTime = Math.max(this.deathTime, 1.2);
  }

  dispose(scene: THREE.Scene): void {
    const geometries = new Set<THREE.BufferGeometry>();
    this.group.traverse((object) => {
      // The blob shadow is a shared global geometry; never dispose it here.
      if (object instanceof THREE.Mesh && object !== this.shadow) geometries.add(object.geometry);
    });
    for (const geometry of geometries) geometry.dispose();
    scene.remove(this.group);
  }
}
