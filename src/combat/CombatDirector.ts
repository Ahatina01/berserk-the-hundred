import * as THREE from 'three';
import {
  DIFFICULTIES,
  DIRECTOR,
  EFFECTS,
  ENEMY_TYPES,
  type Difficulty,
  type EnemyTypeId,
} from '../config/gameConfig';
import { Enemy, type EnemyContext } from '../entities/Enemy';
import type { Player } from '../entities/Player';
import type { World } from '../world/World';
import type { EffectsManager } from '../effects/EffectsManager';
import type { AudioManager } from '../audio/AudioManager';
import type { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import type { RunStats } from '../core/RunStats';
import { RNG } from '../utils/rng';
import { angleDiff, clamp, TAU } from '../utils/math';
import { SpatialHash } from '../utils/SpatialHash';

export class CombatDirector {
  readonly enemies: Enemy[] = [];
  readonly attackTokens = new Set<Enemy>();
  aliveCount = 0;
  spawnedCount = 0;
  enabled = true;
  private readonly scene: THREE.Scene;
  private readonly world: World;
  private readonly player: Player;
  private readonly effects: EffectsManager;
  private readonly audio: AudioManager;
  private readonly camera: ThirdPersonCamera;
  private readonly stats: RunStats;
  private readonly difficulty: Difficulty;
  private readonly rng: RNG;
  private readonly grid = new SpatialHash<Enemy>(2.8);
  private readonly context: EnemyContext;
  private readonly neighborBuffer: Enemy[] = [];
  private spawnTimer = 0;
  private tokenCooldown = 0;
  private corpseCleanupTimer = 0;
  private slotOffset = 0;
  private nextSeed = 1001;
  private bossActive = false;

  constructor(
    scene: THREE.Scene,
    world: World,
    player: Player,
    effects: EffectsManager,
    audio: AudioManager,
    camera: ThirdPersonCamera,
    stats: RunStats,
    difficulty: Difficulty,
  ) {
    this.scene = scene;
    this.world = world;
    this.player = player;
    this.effects = effects;
    this.audio = audio;
    this.camera = camera;
    this.stats = stats;
    this.difficulty = difficulty;
    this.rng = new RNG(48271);
    this.context = {
      world,
      player,
      director: this,
      effects,
      audio,
      camera,
    };
    this.slotOffset = this.rng.range(0, TAU);
  }

  get difficultyPreset(): (typeof DIFFICULTIES)[Difficulty] {
    return DIFFICULTIES[this.difficulty];
  }

  reset(): void {
    for (const enemy of this.enemies) {
      enemy.dispose(this.scene);
    }
    this.enemies.length = 0;
    this.attackTokens.clear();
    this.aliveCount = 0;
    this.spawnedCount = 0;
    this.spawnTimer = 0;
    this.tokenCooldown = 0;
    this.corpseCleanupTimer = 0;
    this.bossActive = false;
    this.enabled = true;
    this.slotOffset = this.rng.range(0, TAU);
    this.nextSeed = 1001;
    this.spawnInitialGroup();
  }

  stopSpawning(): void {
    this.enabled = false;
    this.attackTokens.clear();
  }

  setBossActive(active: boolean): void {
    this.bossActive = active;
    if (active) {
      this.enabled = false;
      this.attackTokens.clear();
    }
  }

  getPhase(): number {
    const kills = this.stats.kills;
    if (kills >= DIRECTOR.phaseKills[3]) return 3;
    if (kills >= DIRECTOR.phaseKills[2]) return 2;
    if (kills >= DIRECTOR.phaseKills[1]) return 1;
    return 0;
  }

  getAliveEnemies(): Enemy[] {
    return this.enemies;
  }

  getRemainingToSpawn(): number {
    return Math.max(0, DIRECTOR.totalEnemies - this.spawnedCount);
  }

  getRemainingAlive(): number {
    return this.aliveCount;
  }

  update(dt: number): void {
    if (!this.enabled && !this.bossActive) {
      // still animate corpses after the boss arrives
    }
    this.tokenCooldown = Math.max(0, this.tokenCooldown - dt);
    this.corpseCleanupTimer -= dt;
    this.rebuildGrid();

    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i];
      if (enemy.removable) continue;
      enemy.setContext(this.context);
      enemy.update(dt, this.context);
    }

    this.separateCrowd();

    // Safety: tokens must never leak from dead or interrupted soldiers.
    if (this.attackTokens.size > 0) {
      for (const enemy of this.attackTokens) {
        if (!enemy.alive || (enemy.state !== 'windup' && enemy.state !== 'attack')) {
          this.attackTokens.delete(enemy);
        }
      }
    }

    if (this.corpseCleanupTimer <= 0) {
      this.corpseCleanupTimer = 1.0;
      this.cleanupCorpses();
    }

    if (!this.enabled || this.bossActive || this.player.isDead) return;
    this.spawnTimer -= dt;
    const phase = this.getPhase();
    const activeCap = this.getActiveCap(phase);

    if (this.aliveCount < activeCap && this.spawnedCount < DIRECTOR.totalEnemies) {
      const trigger = this.aliveCount < activeCap * 0.45 ? 0 : DIRECTOR.spawnInterval;
      if (this.spawnTimer <= 0 || trigger === 0) {
        const openSlots = activeCap - this.aliveCount;
        const remaining = DIRECTOR.totalEnemies - this.spawnedCount;
        let batch = this.rng.int(DIRECTOR.spawnBatchMin, DIRECTOR.spawnBatchMax);
        if (this.aliveCount < activeCap * 0.5) batch = Math.max(batch, 3);
        batch = Math.min(batch, openSlots, remaining);
        for (let i = 0; i < batch; i++) this.spawnEnemy(phase);
        this.spawnTimer = DIRECTOR.spawnInterval;
      }
    }

    // If the field is emptied before all 99 arrive, immediately feed the next
    // group out of the fog rather than waiting for a timer.
    if (this.aliveCount === 0 && this.spawnedCount < DIRECTOR.totalEnemies) {
      this.spawnTimer = Math.min(this.spawnTimer, 0.15);
    }
  }

  /**
   * Hard positional separation after steering. Only the active crowd is
   * checked (at most ~16 fighters), so this stays cheap while preventing the
   * "stack of soldiers" look that crowd steering alone sometimes produces.
   */
  private separateCrowd(): void {
    const living: Enemy[] = [];
    for (const enemy of this.enemies) {
      if (enemy.alive) living.push(enemy);
    }
    for (let i = 0; i < living.length; i++) {
      const a = living[i];
      for (let j = i + 1; j < living.length; j++) {
        const b = living[j];
        const dx = a.position.x - b.position.x;
        const dz = a.position.z - b.position.z;
        const minDist = a.radius + b.radius + 0.12;
        const d2 = dx * dx + dz * dz;
        if (d2 >= minDist * minDist || d2 < 0.0001) continue;
        const d = Math.sqrt(d2);
        const push = (minDist - d) / d * 0.5;
        a.position.x += dx * push;
        a.position.z += dz * push;
        b.position.x -= dx * push;
        b.position.z -= dz * push;
        this.world.resolveMovement(a.position, a.radius);
        this.world.resolveMovement(b.position, b.radius);
        a.position.y = this.world.getHeight(a.position.x, a.position.z);
        b.position.y = this.world.getHeight(b.position.x, b.position.z);
      }
    }
  }

  private rebuildGrid(): void {
    this.grid.clear();
    this.aliveCount = 0;
    for (const enemy of this.enemies) {
      if (enemy.alive) {
        this.aliveCount++;
        this.grid.insert(enemy);
      }
    }
  }

  private getActiveCap(phase: number): number {
    const preset = this.difficultyPreset;
    return Math.min(DIRECTOR.activeCap[Math.min(phase, DIRECTOR.activeCap.length - 1)], preset.maxActive + 1);
  }

  private spawnInitialGroup(): void {
    const count = Math.min(DIRECTOR.initialSpawn, DIRECTOR.totalEnemies);
    for (let i = 0; i < count; i++) this.spawnEnemy(0, 22, 34);
    this.spawnTimer = DIRECTOR.spawnInterval;
  }

  private spawnEnemy(phase: number, minRadius = 28, maxRadius = 38): void {
    if (this.spawnedCount >= DIRECTOR.totalEnemies) return;
    let spawn = this.world.getSpawnPoint(this.rng, minRadius, maxRadius);
    for (let attempt = 0; attempt < 10; attempt++) {
      const dx = spawn.x - this.player.position.x;
      const dz = spawn.z - this.player.position.z;
      if (dx * dx + dz * dz > 15 * 15) break;
      spawn = this.world.getSpawnPoint(this.rng, minRadius, maxRadius);
    }
    const angle = Math.atan2(spawn.z - this.player.position.z, spawn.x - this.player.position.x);
    const slot = this.assignSlot(angle);
    const type = this.pickType(phase);
    const seed = this.nextSeed++;
    const enemy = new Enemy(this.scene, type, seed, this.difficultyPreset, spawn.x, spawn.z, slot);
    this.enemies.push(enemy);
    this.spawnedCount++;
    this.aliveCount++;
  }

  private assignSlot(spawnAngle: number): number {
    const slotCount = 14;
    let bestAngle = spawnAngle;
    let bestScore = Number.POSITIVE_INFINITY;
    for (let i = 0; i < slotCount; i++) {
      const angle = this.slotOffset + (i / slotCount) * TAU;
      let occupied = 0;
      for (const enemy of this.enemies) {
        if (!enemy.alive) continue;
        if (angleDiff(angle, enemy.slotAngle) < 0.55) occupied++;
      }
      const score = occupied * 8 + angleDiff(angle, spawnAngle) * 0.85 + (i % 2) * 0.015;
      if (score < bestScore) {
        bestScore = score;
        bestAngle = angle;
      }
    }
    // advance the offset slightly so reinforcement slots drift between groups
    this.slotOffset += 0.11;
    return bestAngle;
  }

  private pickType(phase: number): EnemyTypeId {
    const ids: EnemyTypeId[] = ['swordsman', 'shieldman', 'spearman', 'heavy'];
    const weights = ids.map((id) => ENEMY_TYPES[id].weight[clamp(phase, 0, 3)]);
    const total = weights.reduce((a, b) => a + b, 0);
    let roll = this.rng.range(0, total);
    for (let i = 0; i < ids.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return ids[i];
    }
    return 'swordsman';
  }

  requestAttackToken(enemy: Enemy): boolean {
    if (!enemy.alive || this.bossActive || this.player.isDead) return false;
    const phase = this.getPhase();
    const maxTokens = clamp(DIRECTOR.attackTokens[phase] + this.difficultyPreset.tokenBonus, 2, 6);
    if (this.attackTokens.size >= maxTokens) return false;
    if (this.tokenCooldown > 0) return false;
    this.attackTokens.add(enemy);
    this.tokenCooldown = DIRECTOR.tokenCooldown;
    return true;
  }

  releaseAttackToken(enemy: Enemy): void {
    this.attackTokens.delete(enemy);
  }

  queryEnemies(x: number, z: number, radius: number, out: Enemy[]): Enemy[] {
    return this.grid.query(x, z, radius, out);
  }

  private cleanupCorpses(): void {
    let deadCount = 0;
    for (const enemy of this.enemies) {
      if (!enemy.alive) deadCount++;
    }
    const maxCorpses = EFFECTS.corpseLimit;
    // Remove the oldest corpses once over budget or when fully decayed.
    for (let i = 0; i < this.enemies.length; i++) {
      const enemy = this.enemies[i];
      if (enemy.alive) continue;
      if (enemy.removable || (deadCount > maxCorpses && enemy.deathTime > 2.5)) {
        enemy.dispose(this.scene);
        this.enemies.splice(i, 1);
        i--;
        deadCount--;
      }
    }
  }

  /** Called by the game when the player dies or a run is aborted. */
  freeze(): void {
    this.attackTokens.clear();
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      enemy.state = 'idle';
      enemy.velocity.set(0, 0, 0);
    }
  }

  dispose(): void {
    for (const enemy of this.enemies) enemy.dispose(this.scene);
    this.enemies.length = 0;
    this.attackTokens.clear();
  }
}
