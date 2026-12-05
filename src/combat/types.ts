import type * as THREE from 'three';

export interface DamageResult {
  hit: boolean;
  blocked: boolean;
  killed: boolean;
  damage: number;
}

export interface LockTarget {
  readonly position: THREE.Vector3;
  readonly radius: number;
  readonly alive: boolean;
  readonly targetLabel: string;
  readonly isBoss: boolean;
  readonly hitHeight: number;
  takeHit(
    damage: number,
    fromX: number,
    fromZ: number,
    knockback: number,
    unblockable: boolean,
    heavy: boolean,
  ): DamageResult;
}

export type PlayerHurtOutcome = 'invulnerable' | 'dodged' | 'blocked' | 'guardBreak' | 'hit' | 'dead';

export interface PlayerHurtResult {
  outcome: PlayerHurtOutcome;
  damage: number;
}
