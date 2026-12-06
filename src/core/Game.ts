import * as THREE from 'three';
import {
  ASSETS,
  BOSS,
  CAMERA,
  DIFFICULTIES,
  type GameSettings,
  type MusicTrack,
} from '../config/gameConfig';
import { RetroRenderer } from './Renderer';
import { InputManager } from './InputManager';
import { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import { World } from '../world/World';
import { EffectsManager } from '../effects/EffectsManager';
import { AudioManager } from '../audio/AudioManager';
import { UIManager, loadStoredSettings, type HudState, type UIEvents } from '../ui/UIManager';
import { CutscenePlayer } from '../ui/CutscenePlayer';
import { Player, type PlayerContext } from '../entities/Player';
import { CombatDirector } from '../combat/CombatDirector';
import { Samson, type BossContext } from '../entities/Samson';
import { createStats, type RunStats } from './RunStats';
import { ps1Uniforms } from '../utils/materials';
import { RNG } from '../utils/rng';
import type { LockTarget } from '../combat/types';
import { clamp, TAU } from '../utils/math';

export type GameState =
  | 'boot'
  | 'menu'
  | 'starting'
  | 'ready'
  | 'playing'
  | 'paused'
  | 'dying'
  | 'dead'
  | 'bossIntro'
  | 'victorySequence'
  | 'endingCutscene'
  | 'victory'
  | 'cutscene';

const FIXED_DT = 1 / 60;

const delay = (ms: number): Promise<void> => new Promise((resolve) => window.setTimeout(resolve, ms));

export class Game {
  private readonly renderer: RetroRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: ThirdPersonCamera;
  private readonly input: InputManager;
  private readonly world: World;
  private readonly effects: EffectsManager;
  private readonly audio: AudioManager;
  private readonly ui: UIManager;
  private readonly cutscene: CutscenePlayer;
  private readonly canvas: HTMLCanvasElement;

  private state: GameState = 'boot';
  private booted = false;
  private player: Player | null = null;
  private director: CombatDirector | null = null;
  private boss: Samson | null = null;
  private playerContext: PlayerContext | null = null;
  private bossContext: BossContext | null = null;
  private stats: RunStats = createStats();
  private lockedTarget: LockTarget | null = null;

  private elapsed = 0;
  private lastFrame = performance.now();
  private accumulator = 0;
  private hitstop = 0;
  private pendingResume = false;
  private readyAfterBoss = false;
  private bossSpawned = false;
  private bossKilled = false;
  private bossFightStarted = false;
  private pendingBoss = false;
  private bossSpawnTimer = 0;
  private bossIntroTimer = 0;
  private bossIntroAngle = 0;
  private deathTimer = 0;
  private introAvailability: boolean | null = null;
  private endingAvailability: boolean | null = null;
  private milestoneIndex = 0;
  private phaseTwoAnnounced = false;
  private disposed = false;
  private readonly bossSpawnRng = new RNG(7331);
  private readonly hudState: HudState = {
    player: null as unknown as Player,
    stats: this.stats,
    target: null,
    boss: null,
    showBoss: false,
    battlePhase: '',
    bossKilled: false,
  };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.input = new InputManager(canvas);
    this.renderer = new RetroRenderer(canvas);
    this.camera = new ThirdPersonCamera(this.renderer.aspect);
    this.camera.setShakeEnabled(loadStoredSettings().screenShake);
    this.scene.add(this.camera.camera);

    this.world = new World(this.scene);
    this.effects = new EffectsManager(this.scene);
    this.audio = new AudioManager();

    const initialSettings = loadStoredSettings();
    const events: UIEvents = {
      onStart: this.handleStart,
      onResume: this.handleResume,
      onRestart: this.handleRestart,
      onMainMenu: this.handleMainMenu,
      onRetry: this.handleRetry,
      onSettingsChanged: this.handleSettingsChanged,
      onUiSound: this.handleUiSound,
    };
    this.ui = new UIManager(events, initialSettings);
    this.cutscene = new CutscenePlayer();
    this.applySettings(initialSettings);
    this.bindEvents();
    this.camera.updateMenu(0.016, 0, this.world);
    this.input.onLockChange = this.handleLockChange;
    this.ui.showMainMenu();
    void this.detectCutsceneAvailability();
    this.lastFrame = performance.now();
    requestAnimationFrame(this.frame);
  }

  private bindEvents(): void {
    const boot = document.getElementById('boot-cover');
    boot?.addEventListener('click', this.handleBootClick);
    document.addEventListener('pointerdown', this.handleDocumentPointerDown);
    window.addEventListener('beforeunload', this.handleBeforeUnload);
  }

  private handleBeforeUnload = (): void => {
    this.disposed = true;
    this.input.dispose();
    this.audio.dispose();
    this.ui.dispose();
    this.effects.dispose();
    this.renderer.dispose();
  };

  private handleBootClick = (): void => {
    if (this.booted) return;
    this.booted = true;
    this.ui.hideBootCover();
    this.ui.showMainMenu();
    this.state = 'menu';
    this.audio.init();
    this.audio.playMusic('menu');
    this.canvas.focus();
  };

  private handleUiSound = (): void => {
    this.audio.playSfx('ui', null, 0.7);
  };

  private handleSettingsChanged = (settings: GameSettings): void => {
    this.applySettings(settings);
  };

  private applySettings(settings: GameSettings): void {
    this.renderer.applySettings(settings);
    this.camera.setShakeEnabled(settings.screenShake);
    this.audio.setVolumes(settings.musicVolume, settings.sfxVolume);
    ps1Uniforms.uPs1Jitter.value = settings.jitter ? 1 : 0;
  }

  private async detectCutsceneAvailability(): Promise<void> {
    const [intro, ending] = await Promise.all([
      this.cutscene.isAvailable(ASSETS.introVideo),
      this.cutscene.isAvailable(ASSETS.endingVideo),
    ]);
    this.introAvailability = intro;
    this.endingAvailability = ending;
  }

  /* ------------------------------------------------------------------ */
  /* Menus and run lifecycle                                            */
  /* ------------------------------------------------------------------ */

  private handleStart = (): void => {
    if (this.state !== 'menu') return;
    if (this.introAvailability === false) this.input.requestLock();
    void this.beginFromMenu();
  };

  private async beginFromMenu(): Promise<void> {
    if (this.state !== 'menu') return;
    this.state = 'starting';
    this.ui.hideScreens();
    this.ui.showLoading(true);
    this.audio.init();
    if (this.introAvailability === null) {
      this.introAvailability = await this.cutscene.isAvailable(ASSETS.introVideo);
    }
    await this.ui.fadeToBlack(320);
    this.ui.showLoading(false);

    if (this.introAvailability) {
      this.state = 'cutscene';
      this.audio.playMusic('none');
      await this.cutscene.play(ASSETS.introVideo);
      await this.ui.fadeToBlack(180);
      this.state = 'starting';
    }
    if (this.state !== 'starting') return;

    this.createRun();
    this.state = 'ready';
    this.ui.beginGameplay();
    this.ui.showMessage('Возьмите меч', 'Нажмите, чтобы начать бой', 0);
    const fade = this.ui.fadeFromBlack(700);
    if (this.input.isPointerLocked) this.startPlaying();
    await fade;
    if (this.state === 'ready' && this.input.isPointerLocked) this.startPlaying();
  }

  private createRun(): void {
    this.cleanupRun();
    this.stats = createStats();
    this.hudState.stats = this.stats;
    const difficulty = DIFFICULTIES[this.ui.settings.difficulty];
    this.player = new Player(this.scene, difficulty);
    this.player.reset(0, this.world.getHeight(0, 6), 6);
    this.camera.clearCinematic();
    this.camera.yaw = Math.PI;
    this.camera.pitch = CAMERA.pitchDefault;
    this.director = new CombatDirector(
      this.scene,
      this.world,
      this.player,
      this.effects,
      this.audio,
      this.camera,
      this.stats,
      this.ui.settings.difficulty,
    );
    this.boss = null;
    this.bossContext = null;
    this.bossSpawned = false;
    this.bossKilled = false;
    this.bossFightStarted = false;
    this.pendingBoss = false;
    this.bossSpawnTimer = 0;
    this.bossIntroTimer = 0;
    this.deathTimer = 0;
    this.hitstop = 0;
    this.lockedTarget = null;
    this.phaseTwoAnnounced = false;
    this.milestoneIndex = 0;
    this.readyAfterBoss = false;
    this.pendingResume = false;

    this.playerContext = {
      world: this.world,
      camera: this.camera,
      effects: this.effects,
      audio: this.audio,
      stats: this.stats,
      enemies: this.director.enemies,
      boss: null,
      lockedTarget: null,
      onEnemyKilled: this.handleEnemyKilled,
      onBossKilled: this.handleBossKilled,
      onPlayerDamaged: this.handlePlayerDamaged,
      onPlayerDeath: this.handlePlayerDeath,
      onGuardBreak: this.handleGuardBreak,
      triggerHitstop: (seconds: number) => {
        this.hitstop = Math.min(0.13, Math.max(this.hitstop, seconds));
      },
    };
    this.director.reset();
    this.effects.clear();
    this.ui.beginGameplay();
    this.ui.setBossVisible(false);
    this.ui.hideLetterbox();
    this.ui.hideMessage();
    this.input.clearTransient();
    this.stats.time = 0;
    this.hudState.player = this.player;
    this.hudState.boss = null;
    this.hudState.showBoss = false;
    this.hudState.bossKilled = false;
    this.hudState.battlePhase = 'Сотня воинов';
    this.camera.update(0.016, this.player.position, this.world);
  }

  private cleanupRun(): void {
    this.lockedTarget = null;
    this.playerContext = null;
    this.bossContext = null;
    if (this.director) {
      this.director.dispose();
      this.director = null;
    }
    if (this.boss) {
      this.boss.dispose();
      this.boss = null;
    }
    if (this.player) {
      this.player.dispose(this.scene);
      this.player = null;
    }
    this.bossFightStarted = false;
    this.ui.setBossVisible(false);
    this.effects.clear();
  }

  private startPlaying(): void {
    if (this.state !== 'ready' || !this.player) return;
    if (this.readyAfterBoss) {
      this.readyAfterBoss = false;
      this.activateBossFight();
      return;
    }
    this.state = 'playing';
    this.ui.hideMessage();
    this.ui.hideLetterbox();
    this.ui.beginGameplay();
    this.camera.clearCinematic();
    this.camera.yaw = this.player.yaw;
    this.camera.pitch = CAMERA.pitchDefault;
    this.input.clearTransient();
    this.audio.playMusic('battle');
    this.ui.showMessage('Ночь сотни воинов', '99 воинов. Одна ночь.', 2600);
    this.ui.showLetterbox();
    window.setTimeout(() => {
      if (this.state === 'playing' || this.state === 'paused') this.ui.hideLetterbox();
    }, 1200);
  }

  private enterReadyPrompt(prompt: string, sub: string): void {
    this.state = 'ready';
    this.ui.beginGameplay();
    this.ui.showMessage(prompt, sub, 0);
    if (this.input.isPointerLocked) this.startPlaying();
  }

  private handleDocumentPointerDown = (): void => {
    if (this.state === 'ready') {
      this.input.requestLock();
      window.setTimeout(() => {
        if (this.state === 'ready' && this.input.isPointerLocked) this.startPlaying();
      }, 60);
    }
  };

  private handleLockChange = (locked: boolean): void => {
    if (locked) {
      if (this.state === 'ready') this.startPlaying();
      else if (this.state === 'paused') {
        this.pendingResume = false;
        this.resumePlaying();
      }
      return;
    }
    if (this.state === 'playing') {
      this.enterPause();
    }
  };

  private enterPause(): void {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.pendingResume = false;
    this.ui.showPause();
    this.ui.hideMessage();
    if (this.input.isPointerLocked) this.input.exitLock();
  }

  private resumePlaying(): void {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.ui.hidePause();
    this.input.clearTransient();
    this.pendingResume = false;
  }

  private handleResume = (): void => {
    if (this.state !== 'paused') return;
    this.pendingResume = true;
    this.input.requestLock();
    window.setTimeout(() => {
      if (this.state === 'paused' && !this.input.isPointerLocked) {
        this.pendingResume = false;
      }
    }, 700);
    if (this.input.isPointerLocked) this.resumePlaying();
  };

  private handleRestart = (): void => {
    if (this.state !== 'paused' && this.state !== 'dead' && this.state !== 'victory') return;
    this.input.requestLock();
    void this.restartRun();
  };

  private handleRetry = (): void => {
    if (this.state !== 'dead' && this.state !== 'victory') return;
    this.input.requestLock();
    void this.restartRun();
  };

  private async restartRun(): Promise<void> {
    this.state = 'starting';
    this.ui.hideScreens();
    this.ui.hidePause();
    this.audio.playMusic('none');
    await this.ui.fadeToBlack(260);
    this.createRun();
    this.state = 'ready';
    this.ui.beginGameplay();
    this.ui.showMessage('Возьмите меч', 'Нажмите, чтобы вернуться в бой', 0);
    if (this.input.isPointerLocked) this.startPlaying();
    await this.ui.fadeFromBlack(550);
    if (this.state === 'ready' && this.input.isPointerLocked) this.startPlaying();
  }

  private handleMainMenu = (): void => {
    if (this.state !== 'paused' && this.state !== 'dead' && this.state !== 'victory') return;
    this.state = 'menu';
    this.input.exitLock();
    this.cleanupRun();
    this.ui.hideScreens();
    this.ui.showMainMenu();
    this.ui.fadeFromBlack(350);
    this.camera.clearCinematic();
    this.audio.playMusic('menu');
    this.pendingResume = false;
    this.readyAfterBoss = false;
  };

  /* ------------------------------------------------------------------ */
  /* Callbacks from combat                                              */
  /* ------------------------------------------------------------------ */

  private handleEnemyKilled = (enemy: EnemyLike): void => {
    this.stats.kills = Math.min(99, this.stats.kills + 1);
    this.player?.creditRageKill();
    this.ui.queueRageHealing(this.player?.healFromRageKill() ?? 0);
    if (this.lockedTarget === (enemy as unknown as LockTarget)) this.lockedTarget = null;
    if (this.stats.kills >= 99 && !this.pendingBoss && !this.bossSpawned) {
      this.pendingBoss = true;
      this.bossSpawnTimer = 2.2;
      this.ui.showMessage('Сотня разбита', 'В лесу стало тихо', 2100);
    }
  };

  private handlePlayerDamaged = (_damage: number, _blocked: boolean): void => {
    this.ui.flashDamage();
  };

  private handleGuardBreak = (): void => {
    this.ui.showMessage('Блок пробит', 'Переведите дух', 950);
  };

  private handlePlayerDeath = (): void => {
    if (this.state !== 'playing') return;
    this.state = 'dying';
    this.deathTimer = 2.65;
    this.lockedTarget = null;
    if (this.playerContext) this.playerContext.lockedTarget = null;
    this.input.exitLock();
    this.director?.freeze();
    this.ui.hideMessage();
    this.ui.hideLetterbox();
    this.audio.playMusic('none');
    this.audio.playSfx('death', null, 0.8);
  };

  private handleBossKilled = (_boss: Samson): void => {
    if (this.state === 'victorySequence' || this.state === 'victory') return;
    this.state = 'victorySequence';
    this.bossKilled = true;
    this.lockedTarget = null;
    if (this.playerContext) this.playerContext.lockedTarget = null;
    this.ui.queueRageHealing(this.player?.healFromRageKill() ?? 0);
    this.player?.celebrate();
    this.input.exitLock();
    this.ui.hideMessage();
    this.ui.showLetterbox();
    this.ui.showMessage('Убийца сотни воинов', 'Ночь миновала. Кровь осталась.', 0);
    this.audio.playMusic('ending');
    void this.runVictorySequence();
  };

  private async runVictorySequence(): Promise<void> {
    await delay(4300);
    if (this.state !== 'victorySequence') return;
    await this.ui.fadeToBlack(900);
    if (this.state !== 'victorySequence') return;
    this.state = 'endingCutscene';
    this.ui.hideLetterbox();
    this.ui.hideGameplayHud();
    this.ui.hideMessage();
    if (this.endingAvailability) this.audio.playMusic('none');
    await this.cutscene.play(ASSETS.endingVideo);
    this.ui.showVictoryScreen(this.stats);
    this.state = 'victory';
    this.camera.clearCinematic();
    if (this.audio.currentMusicTrack === 'none') this.audio.playMusic('ending');
    await this.ui.fadeFromBlack(900);
  }

  /* ------------------------------------------------------------------ */
  /* Frame loop                                                        */
  /* ------------------------------------------------------------------ */

  private frame = (now: number): void => {
    if (this.disposed) return;
    requestAnimationFrame(this.frame);
    const rawDt = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    const dt = clamp(rawDt, 0, 0.05);
    this.elapsed += dt;
    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < 5) {
      this.fixedUpdate(FIXED_DT);
      this.accumulator -= FIXED_DT;
      steps++;
    }
    if (steps === 5) this.accumulator = Math.min(this.accumulator, FIXED_DT);

    ps1Uniforms.uPs1Time.value = this.elapsed;
    this.updateCamera(dt);
    this.camera.camera.updateMatrixWorld(true);
    this.audio.updateListener(this.camera.camera);

    const focus = this.player ? this.player.position : this.camera.camera.position;
    this.world.update(dt, this.elapsed, focus);
    this.updateHud();
    this.renderer.render(this.scene, this.camera.camera, this.elapsed, this.player?.rageActive ?? false, this.player?.ragePulse ?? 0);
  };

  private fixedUpdate(dt: number): void {
    if (this.hitstop > 0 && (this.state === 'playing' || this.state === 'bossIntro' || this.state === 'dying')) {
      this.hitstop = Math.max(0, this.hitstop - dt);
      this.effects.update(dt * 0.2);
      return;
    }
    switch (this.state) {
      case 'playing':
        this.updatePlaying(dt);
        break;
      case 'bossIntro':
        this.updateBossIntro(dt);
        break;
      case 'dying':
        this.updateDying(dt);
        break;
      case 'victorySequence':
        this.updateVictorySequence(dt);
        break;
      case 'ready':
        this.updateReady(dt);
        break;
      default:
        break;
    }
  }

  private updateReady(dt: number): void {
    if (!this.player || !this.playerContext) return;
    this.playerContext.lockedTarget = null;
    this.player.updateIdlePreview(dt, this.playerContext);
    if (this.boss && this.bossContext) this.boss.update(dt, this.bossContext);
    this.effects.update(dt);
  }

  private updatePlaying(dt: number): void {
    if (!this.player || !this.playerContext || !this.director) return;
    if (this.input.consume('pause')) {
      this.enterPause();
      return;
    }
    this.stats.time += dt;
    this.validateTarget();
    if (this.input.consume('target')) this.cycleTarget();
    this.playerContext.lockedTarget = this.lockedTarget;
    this.playerContext.boss = this.boss;

    this.player.update(dt, this.input, this.camera.yaw, this.playerContext);
    if (this.state !== 'playing') {
      this.effects.update(dt);
      return;
    }

    this.director.update(dt);
    if (this.state !== 'playing') {
      this.effects.update(dt);
      return;
    }

    if (this.boss && this.bossContext) {
      this.boss.update(dt, this.bossContext);
      if (this.state !== 'playing') {
        this.effects.update(dt);
        return;
      }
      if (this.boss.phase === 2 && !this.phaseTwoAnnounced) {
        this.phaseTwoAnnounced = true;
        this.ui.showMessage('Вторая фаза', 'Зверь под сталью', 2000);
        this.ui.flashDamage();
      }
    }

    this.effects.update(dt);
    this.updateMilestones();
    this.updatePendingBoss(dt);
    this.validateTarget();
  }

  private updateMilestones(): void {
    if (this.pendingBoss || this.boss) return;
    if (this.stats.kills >= 82) {
      this.milestoneIndex = 3;
      return;
    }
    if (this.milestoneIndex === 0 && this.stats.kills >= 25) {
      this.milestoneIndex = 1;
      this.ui.showMessage('Четверть сотни пала', 'Кольцо сжимается', 1700);
    } else if (this.milestoneIndex === 1 && this.stats.kills >= 50) {
      this.milestoneIndex = 2;
      this.ui.showMessage('Половина сотни пала', 'Меч тяжелеет', 1700);
    } else if (this.milestoneIndex === 2 && this.stats.kills >= 75) {
      this.milestoneIndex = 3;
      this.ui.showMessage('Строй разбит', 'Остались сильнейшие', 1700);
    }
  }

  private updatePendingBoss(dt: number): void {
    if (this.stats.kills >= 99 && !this.bossSpawned && !this.pendingBoss) {
      this.pendingBoss = true;
      this.bossSpawnTimer = 2.2;
      this.ui.showMessage('Сотня разбита', 'В лесу стало тихо', 2100);
    }
    if (!this.pendingBoss || this.bossSpawned || !this.player || this.player.isDead) return;
    this.bossSpawnTimer -= dt;
    if (this.bossSpawnTimer <= 0) {
      this.spawnBoss();
    }
  }

  private spawnBoss(): void {
    if (!this.player || this.bossSpawned) return;
    this.bossSpawned = true;
    this.pendingBoss = false;
    this.director?.stopSpawning();
    // Samson emerges from the fog close enough for the reveal to matter, but
    // not close enough to attack the player before the cinematic ends.
    const outward = Math.atan2(this.player.position.x, this.player.position.z) + this.bossSpawnRng.range(-0.8, 0.8);
    let spawnX = this.player.position.x + Math.sin(outward) * 15;
    let spawnZ = this.player.position.z + Math.cos(outward) * 15;
    const spawnRadius = Math.hypot(spawnX, spawnZ);
    if (spawnRadius > 30) {
      spawnX *= 30 / spawnRadius;
      spawnZ *= 30 / spawnRadius;
    }
    let spawn = new THREE.Vector3(spawnX, this.world.getHeight(spawnX, spawnZ), spawnZ);
    for (let attempt = 0; attempt < 10; attempt++) {
      const near = this.world.getObstaclesNear(spawn.x, spawn.z, 3.2);
      if (near.length === 0) break;
      const angle = this.bossSpawnRng.range(0, TAU);
      const px = this.player.position.x + Math.sin(angle) * this.bossSpawnRng.range(13, 17);
      const pz = this.player.position.z + Math.cos(angle) * this.bossSpawnRng.range(13, 17);
      const dist = Math.hypot(px, pz);
      const scale = dist > 30 ? 30 / dist : 1;
      spawn.set(px * scale, 0, pz * scale);
      spawn.y = this.world.getHeight(spawn.x, spawn.z);
    }
    this.bossIntroAngle = Math.atan2(this.player.position.x - spawn.x, this.player.position.z - spawn.z) + 0.6;
    const difficulty = DIFFICULTIES[this.ui.settings.difficulty];
    this.boss = new Samson(this.scene, difficulty);
    this.boss.spawn(spawn.x, spawn.z);
    this.boss.group.position.y = this.world.getHeight(spawn.x, spawn.z);
    this.boss.yaw = Math.atan2(this.player.position.x - spawn.x, this.player.position.z - spawn.z);
    this.bossContext = {
      world: this.world,
      player: this.player,
      effects: this.effects,
      audio: this.audio,
      camera: this.camera,
      onPhaseTwo: () => {
        this.audio.playSfx('bossRoar', this.boss?.position ?? null, 1);
      },
    };
    if (this.playerContext) this.playerContext.boss = this.boss;
    this.bossFightStarted = false;
    this.state = 'bossIntro';
    this.bossIntroTimer = BOSS.introDuration;
    this.lockedTarget = null;
    if (this.playerContext) this.playerContext.lockedTarget = null;
    this.input.clearTransient();
    this.ui.hideMessage();
    this.ui.hideGameplayHud();
    this.ui.showLetterbox();
    this.ui.showCinematicTitle('Самсон Корбольвиц', 'Младший брат Адона');
    this.ui.setBossVisible(false);
    this.audio.playMusic('boss');
    this.audio.playSfx('bossRoar', this.boss.position, 1);
    this.camera.addShake(0.7);
  }

  private updateBossIntro(dt: number): void {
    if (!this.player || !this.playerContext) return;
    this.playerContext.lockedTarget = null;
    this.player.updateIdlePreview(dt, this.playerContext);
    if (this.boss && this.bossContext) this.boss.update(dt, this.bossContext);
    this.effects.update(dt);
    this.bossIntroTimer -= dt;
    if (this.bossIntroTimer > 0) return;

    this.bossFightStarted = true;
    this.ui.hideLetterbox();
    this.ui.hideMessage();
    this.input.clearTransient();
    if (this.input.isPointerLocked) {
      this.activateBossFight();
    } else {
      this.state = 'ready';
      this.readyAfterBoss = true;
      this.ui.hideCinematicTitle();
      this.ui.beginGameplay();
      this.ui.showMessage('Нажмите, чтобы сразиться с Самсоном', 'Младший брат Адона', 0);
    }
  }

  private activateBossFight(): void {
    if (!this.player) return;
    this.state = 'playing';
    this.boss?.activate();
    this.lockedTarget = this.boss;
    if (this.playerContext) this.playerContext.lockedTarget = this.lockedTarget;
    this.camera.clearCinematic();
    if (this.boss) {
      this.camera.yaw = Math.atan2(this.boss.position.x - this.player.position.x, this.boss.position.z - this.player.position.z);
      this.camera.pitch = CAMERA.pitchDefault;
    }
    this.input.clearTransient();
    this.ui.beginGameplay();
    this.ui.hideMessage();
    this.ui.hideCinematicTitle();
    this.ui.setBossVisible(true);
    this.audio.playMusic('boss');
    this.ui.showMessage('Самсон Корбольвиц', 'Младший брат Адона', 2200);
  }

  private updateDying(dt: number): void {
    if (!this.player || !this.playerContext) return;
    this.playerContext.lockedTarget = null;
    this.playerContext.boss = this.boss;
    this.player.update(dt, this.input, this.camera.yaw, this.playerContext);
    this.effects.update(dt);
    this.deathTimer -= dt;
    if (this.deathTimer <= 0) {
      this.state = 'dead';
      this.markDeathScreen();
    }
  }

  private markDeathScreen(): void {
    this.ui.hideGameplayHud();
    this.ui.showDeathScreen(this.stats.kills, this.stats.time);
    this.ui.hideLetterbox();
    this.ui.setBossVisible(false);
    this.audio.playMusic('menu');
    this.input.exitLock();
  }

  private updateVictorySequence(dt: number): void {
    if (!this.player || !this.playerContext) return;
    this.playerContext.lockedTarget = null;
    this.playerContext.boss = this.boss;
    this.player.update(dt, this.input, this.camera.yaw, this.playerContext);
    if (this.boss && this.bossContext) this.boss.update(dt, this.bossContext);
    this.director?.update(dt);
    this.effects.update(dt);
  }

  private validateTarget(): void {
    if (this.lockedTarget && !this.lockedTarget.alive) {
      this.lockedTarget = null;
      if (this.playerContext) this.playerContext.lockedTarget = null;
    }
  }

  private cycleTarget(): void {
    if (!this.player) return;
    const candidates: LockTarget[] = [];
    if (this.director) {
      for (const enemy of this.director.enemies) {
        if (enemy.alive) candidates.push(enemy);
      }
    }
    if (this.boss && this.boss.alive && this.bossFightStarted) candidates.push(this.boss);
    candidates.sort((a, b) => {
      const da = a.position.distanceToSquared(this.player!.position);
      const db = b.position.distanceToSquared(this.player!.position);
      return da - db;
    });
    if (candidates.length === 0) {
      this.lockedTarget = null;
      return;
    }
    const currentIndex = this.lockedTarget ? candidates.indexOf(this.lockedTarget) : -1;
    this.lockedTarget = candidates[(currentIndex + 1) % candidates.length];
    this.audio.playSfx('target', null, 0.8);
  }

  /* ------------------------------------------------------------------ */
  /* Camera                                                             */
  /* ------------------------------------------------------------------ */

  private updateCamera(dt: number): void {
    const mouse = this.input.consumeMouseDelta();
    if (this.state === 'playing' && this.input.isPointerLocked) {
      this.camera.addLook(mouse.dx, mouse.dy, this.ui.settings.sensitivity);
    }

    if (this.state === 'menu' || this.state === 'boot') {
      this.camera.updateMenu(dt, this.elapsed, this.world);
      return;
    }

    if (this.state === 'bossIntro' && this.boss) {
      const t = 1 - clamp(this.bossIntroTimer / BOSS.introDuration, 0, 1);
      const bossPos = this.boss.position;
      let bestAngle = this.bossIntroAngle + t * 0.5;
      let bestOcclusion = -1;
      for (let i = 0; i < 8; i++) {
        const testAngle = this.bossIntroAngle + t * 0.35 + (i / 8) * TAU;
        const testRadius = 6.6;
        const testX = bossPos.x + Math.sin(testAngle) * testRadius;
        const testZ = bossPos.z + Math.cos(testAngle) * testRadius;
        const occlusion = this.world.cameraOcclusion(bossPos.x, bossPos.z, testX, testZ, 0.3);
        if (occlusion > bestOcclusion) {
          bestOcclusion = occlusion;
          bestAngle = testAngle;
        }
      }
      const angle = bestAngle;
      const radius = 6.6 + Math.sin(t * Math.PI) * 1.3;
      this.camera.setCinematic(
        new THREE.Vector3(
          bossPos.x + Math.sin(angle) * radius,
          bossPos.y + 2.7 + t * 0.7,
          bossPos.z + Math.cos(angle) * radius,
        ),
        new THREE.Vector3(bossPos.x, bossPos.y + 1.8, bossPos.z),
      );
      this.camera.update(dt, this.player?.position ?? bossPos, this.world);
      return;
    }

    if (this.state === 'ready' && this.player) {
      if (this.readyAfterBoss && this.boss) {
        const angle = this.elapsed * 0.08 + 2.1;
        this.camera.setCinematic(
          new THREE.Vector3(
            this.boss.position.x + Math.sin(angle) * 8.5,
            this.boss.position.y + 3.4,
            this.boss.position.z + Math.cos(angle) * 8.5,
          ),
          new THREE.Vector3(this.boss.position.x, this.boss.position.y + 2.1, this.boss.position.z),
        );
      } else {
        const angle = this.elapsed * 0.13 + this.player.yaw + 2.5;
        this.camera.setCinematic(
          new THREE.Vector3(
            this.player.position.x + Math.sin(angle) * 5.0,
            this.player.position.y + 2.25,
            this.player.position.z + Math.cos(angle) * 5.0,
          ),
          new THREE.Vector3(this.player.position.x, this.player.position.y + 1.2, this.player.position.z),
        );
      }
      this.camera.update(dt, this.player.position, this.world);
      return;
    }

    if (this.state === 'victorySequence' && this.player) {
      const angle = this.elapsed * 0.18 + 0.5;
      const target = this.player.position;
      this.camera.setCinematic(
        new THREE.Vector3(target.x + Math.sin(angle) * 7.5, target.y + 3.2, target.z + Math.cos(angle) * 7.5),
        new THREE.Vector3(target.x, target.y + 1.2, target.z),
      );
      this.camera.update(dt, target, this.world);
      return;
    }

    if (this.player) {
      this.camera.update(dt, this.player.position, this.world);
    } else {
      this.camera.updateMenu(dt, this.elapsed, this.world);
    }
  }

  private updateHud(): void {
    if (!this.player) return;
    if (
      this.state === 'menu' ||
      this.state === 'boot' ||
      this.state === 'starting' ||
      this.state === 'bossIntro' ||
      this.state === 'cutscene' ||
      this.state === 'endingCutscene' ||
      this.state === 'dead' ||
      this.state === 'victory'
    ) {
      return;
    }
    this.hudState.player = this.player;
    this.hudState.stats = this.stats;
    this.hudState.target = this.lockedTarget;
    this.hudState.boss = this.boss;
    this.hudState.showBoss = this.bossFightStarted && this.boss !== null;
    this.hudState.bossKilled = this.bossKilled;
    this.hudState.battlePhase = this.getBattlePhaseText();
    this.ui.updateHud(this.hudState, this.camera.camera);
  }

  private getBattlePhaseText(): string {
    if (this.boss) return 'Самсон Корбольвиц';
    const kills = this.stats.kills;
    if (kills < 25) return 'Первые ряды';
    if (kills < 55) return 'Лес смыкается';
    if (kills < 82) return 'Кровопролитие';
    return 'Последние из сотни';
  }

  /* ------------------------------------------------------------------ */
  /* Misc                                                               */
  /* ------------------------------------------------------------------ */

  get currentState(): GameState {
    return this.state;
  }

  get playerHealth(): number {
    return this.player?.health ?? 0;
  }

  get currentStats(): RunStats {
    return this.stats;
  }

  setMusic(track: MusicTrack): void {
    this.audio.playMusic(track);
  }

  dispose(): void {
    this.disposed = true;
    this.input.dispose();
    this.audio.dispose();
    this.ui.dispose();
    this.cleanupRun();
    this.effects.dispose();
    this.renderer.dispose();
    this.cutscene.abort();
  }
}

// Type-only convenience: the callback receives an Enemy, but naming it this
// way keeps the game module from importing the combat entity at runtime.
type EnemyLike = import('../entities/Enemy').Enemy;
