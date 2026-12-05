import * as THREE from 'three';
import { EFFECTS } from '../config/gameConfig';
import { ParticlePool } from './ParticlePool';
import { SwordTrail } from './SwordTrail';
import { basic } from '../utils/materials';

interface Decal {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

interface Shockwave {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  from: number;
  to: number;
  active: boolean;
}

export class EffectsManager {
  private readonly scene: THREE.Scene;
  private readonly blood: ParticlePool;
  private readonly sparks: ParticlePool;
  private readonly dust: ParticlePool;
  readonly swordTrail: SwordTrail;
  private readonly decals: Decal[] = [];
  private decalCursor = 0;
  private readonly shockwaves: Shockwave[] = [];
  private readonly temp = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.blood = new ParticlePool(EFFECTS.maxBlood, false, -13, 0.6);
    this.sparks = new ParticlePool(EFFECTS.maxSparks, true, -10, 1.5);
    this.dust = new ParticlePool(EFFECTS.maxDust, false, -1.2, 1.8);
    scene.add(this.blood.points, this.sparks.points, this.dust.points);
    this.swordTrail = new SwordTrail(scene);

    const decalGeo = new THREE.CircleGeometry(1, 8);
    for (let i = 0; i < 18; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0x2c0705,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      const mesh = new THREE.Mesh(decalGeo, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 1;
      scene.add(mesh);
      this.decals.push({ mesh, material, life: 0, maxLife: 1 });
    }

    const ringGeo = new THREE.RingGeometry(0.86, 1, 32);
    for (let i = 0; i < 6; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0x6e5b41,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const mesh = new THREE.Mesh(ringGeo, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 2;
      scene.add(mesh);
      this.shockwaves.push({ mesh, material, life: 0, maxLife: 0.7, from: 0.4, to: 4, active: false });
    }
  }

  bloodBurst(x: number, y: number, z: number, dirX = 0, dirZ = 0, count = 14, force = 1): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (1.5 + Math.random() * 4.8) * force;
      const up = (0.6 + Math.random() * 3.2) * force;
      const dark = 0.72 + Math.random() * 0.28;
      this.blood.spawn(
        x + (Math.random() - 0.5) * 0.3,
        y + Math.random() * 0.5,
        z + (Math.random() - 0.5) * 0.3,
        Math.cos(angle) * speed + dirX * 2.2,
        up,
        Math.sin(angle) * speed + dirZ * 2.2,
        0.45 + Math.random() * 0.65,
        1.2 + Math.random() * 2.6,
        0.29 * dark,
        0.035 * dark,
        0.025 * dark,
        0.9,
      );
    }
  }

  sparkBurst(x: number, y: number, z: number, count = 14, force = 1): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (2 + Math.random() * 7) * force;
      this.sparks.spawn(
        x,
        y + (Math.random() - 0.5) * 0.3,
        z,
        Math.cos(angle) * speed,
        (Math.random() * 5 - 0.4) * force,
        Math.sin(angle) * speed,
        0.14 + Math.random() * 0.32,
        1.0 + Math.random() * 2.2,
        1,
        0.72 + Math.random() * 0.24,
        0.3,
        1,
      );
    }
  }

  dustBurst(x: number, y: number, z: number, count = 12, radius = 0.6, force = 1): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const r = Math.random() * radius;
      const speed = (0.3 + Math.random() * 1.8) * force;
      const tone = 0.16 + Math.random() * 0.1;
      this.dust.spawn(
        x + Math.cos(angle) * r,
        y + Math.random() * 0.22,
        z + Math.sin(angle) * r,
        Math.cos(angle) * speed,
        0.3 + Math.random() * 1.1,
        Math.sin(angle) * speed,
        0.55 + Math.random() * 0.85,
        2 + Math.random() * 4,
        tone,
        tone * 0.9,
        tone * 0.72,
        0.42,
      );
    }
  }

  footstepDust(x: number, y: number, z: number, intensity = 1): void {
    const count = intensity > 1 ? 4 : 2;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      this.dust.spawn(
        x + Math.cos(angle) * 0.14,
        y + 0.08,
        z + Math.sin(angle) * 0.14,
        Math.cos(angle) * 0.35,
        0.22 + Math.random() * 0.25,
        Math.sin(angle) * 0.35,
        0.32 + Math.random() * 0.4,
        2.5 + Math.random() * 2,
        0.21,
        0.19,
        0.15,
        0.32,
      );
    }
  }

  bloodDecal(x: number, y: number, z: number, scale = 1): void {
    if (this.decals.length === 0) return;
    const decal = this.decals[this.decalCursor];
    this.decalCursor = (this.decalCursor + 1) % this.decals.length;
    decal.mesh.position.set(x, y + 0.025, z);
    decal.mesh.rotation.z = Math.random() * Math.PI * 2;
    decal.mesh.scale.set(scale * (0.5 + Math.random() * 0.8), scale * (0.4 + Math.random() * 0.9), 1);
    decal.mesh.visible = true;
    decal.life = 20 + Math.random() * 12;
    decal.maxLife = decal.life;
    decal.material.opacity = 0.42;
  }

  shockwave(x: number, y: number, z: number, maxRadius: number, color = 0x78664b, duration = 0.62): void {
    const wave = this.shockwaves.find((w) => !w.active);
    if (!wave) return;
    wave.active = true;
    wave.maxLife = duration;
    wave.life = duration;
    wave.from = 0.4;
    wave.to = maxRadius;
    wave.mesh.visible = true;
    wave.mesh.position.set(x, y + 0.06, z);
    wave.mesh.scale.setScalar(wave.from);
    wave.material.color.setHex(color);
    wave.material.opacity = 0.55;
  }

  heavyImpact(x: number, y: number, z: number, radius = 4.5): void {
    this.dustBurst(x, y, z, 26, radius * 0.5, 2.2);
    this.shockwave(x, y, z, radius);
  }

  update(dt: number): void {
    this.blood.update(dt);
    this.sparks.update(dt);
    this.dust.update(dt);

    for (const decal of this.decals) {
      if (!decal.mesh.visible) continue;
      decal.life -= dt;
      if (decal.life <= 0) {
        decal.mesh.visible = false;
        decal.material.opacity = 0;
      } else if (decal.life < 3) {
        decal.material.opacity = Math.max(0, decal.life / 3) * 0.42;
      }
    }

    for (const wave of this.shockwaves) {
      if (!wave.active) continue;
      wave.life -= dt;
      if (wave.life <= 0) {
        wave.active = false;
        wave.mesh.visible = false;
        continue;
      }
      const t = 1 - wave.life / wave.maxLife;
      const eased = 1 - Math.pow(1 - t, 2.4);
      const scale = wave.from + (wave.to - wave.from) * eased;
      wave.mesh.scale.setScalar(scale);
      wave.material.opacity = (1 - t) * 0.55;
    }
  }

  /** Advance the sword trail without spawning new samples. */
  fadeTrail(dt: number): void {
    this.swordTrail.update(dt, false, null, null);
  }

  clear(): void {
    this.blood.clear();
    this.sparks.clear();
    this.dust.clear();
    this.swordTrail.clear();
    for (const decal of this.decals) {
      decal.mesh.visible = false;
      decal.material.opacity = 0;
      decal.life = 0;
    }
    for (const wave of this.shockwaves) {
      wave.active = false;
      wave.mesh.visible = false;
    }
  }

  dispose(): void {
    this.blood.dispose();
    this.sparks.dispose();
    this.dust.dispose();
    this.swordTrail.dispose();
    for (const decal of this.decals) {
      decal.mesh.removeFromParent();
      decal.material.dispose();
    }
    for (const wave of this.shockwaves) {
      wave.mesh.removeFromParent();
      wave.material.dispose();
    }
  }

  get activeParticles(): number {
    return this.blood.active + this.sparks.active + this.dust.active;
  }
}
