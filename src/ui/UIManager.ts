import * as THREE from 'three';
import { DEFAULT_SETTINGS, DIFFICULTIES, RAGE, type GameSettings } from '../config/gameConfig';
import type { LockTarget } from '../combat/types';
import type { Samson } from '../entities/Samson';
import type { Player } from '../entities/Player';
import type { RunStats } from '../core/RunStats';
import { formatTime } from '../core/RunStats';

export interface UIEvents {
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onMainMenu: () => void;
  onRetry: () => void;
  onSettingsChanged: (settings: GameSettings) => void;
  onUiSound: () => void;
}

export type UIPanelReturn = 'menu' | 'pause';

const STORAGE_KEY = 'berserk-hundred-settings-v1';
const RESOLUTIONS = new Set([288, 360, 450, 540]);
const DIFFICULTY_VALUES = new Set(['easy', 'normal', 'hard']);

export function loadStoredSettings(): GameSettings {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(stored) as Partial<GameSettings>;
    const merged = { ...DEFAULT_SETTINGS, ...parsed };
    merged.sensitivity = Math.max(0.25, Math.min(2.5, Number(merged.sensitivity) || 1));
    merged.musicVolume = Math.max(0, Math.min(1, Number(merged.musicVolume) || 0));
    merged.sfxVolume = Math.max(0, Math.min(1, Number(merged.sfxVolume) || 0));
    merged.difficulty = DIFFICULTY_VALUES.has(merged.difficulty) ? merged.difficulty : 'normal';
    merged.resolution = RESOLUTIONS.has(Number(merged.resolution)) ? Number(merged.resolution) : 360;
    return merged;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export interface HudState {
  player: Player;
  stats: RunStats;
  target: LockTarget | null;
  boss: Samson | null;
  showBoss: boolean;
  battlePhase: string;
  bossKilled: boolean;
}

export class UIManager {
  readonly settings: GameSettings;
  private readonly events: UIEvents;
  private readonly mainMenu = document.getElementById('main-menu') as HTMLElement;
  private readonly pauseMenu = document.getElementById('pause-menu') as HTMLElement;
  private readonly settingsMenu = document.getElementById('settings-menu') as HTMLElement;
  private readonly controlsMenu = document.getElementById('controls-menu') as HTMLElement;
  private readonly deathScreen = document.getElementById('death-screen') as HTMLElement;
  private readonly victoryScreen = document.getElementById('victory-screen') as HTMLElement;
  private readonly loadingScreen = document.getElementById('loading') as HTMLElement;
  private readonly bootCover = document.getElementById('boot-cover') as HTMLElement;
  private readonly hud = document.getElementById('hud') as HTMLElement;
  private readonly fadeEl = document.getElementById('fade') as HTMLElement;
  private readonly letterbox = document.getElementById('letterbox') as HTMLElement;
  private readonly healthFill = document.getElementById('health-fill') as HTMLElement;
  private readonly rageHealing = document.getElementById('rage-healing') as HTMLElement;
  private pendingRageHealing = 0;
  private rageHealingAnimation: Animation | null = null;
  private readonly rageBar = document.getElementById('rage-bar') as HTMLElement;
  private readonly rageFill = document.getElementById('rage-fill') as HTMLElement;
  private readonly ragePrompt = document.getElementById('rage-prompt') as HTMLElement;
  private lastRage = -1;
  private readonly staminaText = document.getElementById('stamina-text') as HTMLElement;
  private readonly staminaFill = document.getElementById('stamina-fill') as HTMLElement;
  private readonly healthText = document.getElementById('health-text') as HTMLElement;
  private readonly killCount = document.getElementById('kill-count') as HTMLElement;
  private readonly battlePhase = document.getElementById('battle-phase') as HTMLElement;
  private readonly targetPanel = document.getElementById('target-panel') as HTMLElement;
  private readonly targetName = document.getElementById('target-name') as HTMLElement;
  private readonly targetHp = document.getElementById('target-hp') as HTMLElement;
  private readonly worldMarker = document.getElementById('world-marker') as HTMLElement;
  private readonly worldMarkerDistance = document.getElementById('world-marker-distance') as HTMLElement;
  private readonly bossUI = document.getElementById('boss-ui') as HTMLElement;
  private readonly bossFill = document.getElementById('boss-fill') as HTMLElement;
  private readonly messageBanner = document.getElementById('message-banner') as HTMLElement;
  private readonly messageMain = document.getElementById('message-main') as HTMLElement;
  private readonly messageSub = document.getElementById('message-sub') as HTMLElement;
  private readonly cinematicTitle = document.getElementById('cinematic-title') as HTMLElement;
  private readonly cinematicMain = document.getElementById('cinematic-main') as HTMLElement;
  private readonly cinematicSub = document.getElementById('cinematic-sub') as HTMLElement;
  private readonly lowHealth = document.getElementById('low-health-vignette') as HTMLElement;
  private readonly damageFlashEl = document.getElementById('damage-flash') as HTMLElement;
  private readonly hitMarker = document.getElementById('hit-marker') as HTMLElement;
  private readonly deathKills = document.getElementById('death-kills') as HTMLElement;
  private readonly deathTime = document.getElementById('death-time') as HTMLElement;
  private readonly victoryTime = document.getElementById('victory-time') as HTMLElement;
  private readonly victoryTaken = document.getElementById('victory-taken') as HTMLElement;
  private readonly victoryDealt = document.getElementById('victory-dealt') as HTMLElement;
  private readonly victoryNormal = document.getElementById('victory-normal') as HTMLElement;
  private readonly victoryHeavy = document.getElementById('victory-heavy') as HTMLElement;
  private readonly victorySpin = document.getElementById('victory-spin') as HTMLElement;
  private readonly victoryDodges = document.getElementById('victory-dodges') as HTMLElement;
  private readonly victoryBlocks = document.getElementById('victory-blocks') as HTMLElement;
  private readonly sensitivityInput = document.getElementById('set-sensitivity') as HTMLInputElement;
  private readonly musicInput = document.getElementById('set-music') as HTMLInputElement;
  private readonly sfxInput = document.getElementById('set-sfx') as HTMLInputElement;
  private readonly difficultyInput = document.getElementById('set-difficulty') as HTMLSelectElement;
  private readonly resolutionInput = document.getElementById('set-resolution') as HTMLSelectElement;
  private readonly ditherInput = document.getElementById('set-dither') as HTMLInputElement;
  private readonly grainInput = document.getElementById('set-grain') as HTMLInputElement;
  private readonly vignetteInput = document.getElementById('set-vignette') as HTMLInputElement;
  private readonly jitterInput = document.getElementById('set-jitter') as HTMLInputElement;
  private readonly scanlinesInput = document.getElementById('set-scanlines') as HTMLInputElement;
  private readonly shakeInput = document.getElementById('set-shake') as HTMLInputElement;
  private readonly sensitivityOut = document.getElementById('out-sensitivity') as HTMLOutputElement;
  private readonly musicOut = document.getElementById('out-music') as HTMLOutputElement;
  private readonly sfxOut = document.getElementById('out-sfx') as HTMLOutputElement;

  private panelReturn: UIPanelReturn = 'menu';
  private messageTimer = 0;
  private hitMarkerTimer = 0;
  private markerVector = new THREE.Vector3();
  private cameraForward = new THREE.Vector3();
  private cameraToTarget = new THREE.Vector3();
  private lastHealth = -1;
  private lastStamina = -1;
  private lastKills = -1;
  private lastTargetName = '';
  private lastTargetHp = '';
  private lastBattlePhase = '';
  private lastBossRatio = -1;
  private lastHitsDealt = -1;
  private targetMarkerVisible = false;
  private bossVisible = false;
  private panelsOpen = false;

  constructor(events: UIEvents, initialSettings: GameSettings) {
    this.events = events;
    this.settings = { ...initialSettings };
    const rageControls = document.getElementById('rage-controls') as HTMLElement;
    rageControls.textContent = `Активация ярости при полной шкале. Пока действует ярость, Гатс неуязвим и восстанавливает до ${RAGE.healingPerKill} ед. здоровья за каждого убитого врага.`;
    this.bindButtons();
    this.bindSettings();
    this.createEmbers();
    this.applySettingsToInputs();
    this.events.onSettingsChanged(this.settings);
    window.addEventListener('keydown', this.onGlobalKeyDown, true);
    window.addEventListener('resize', this.onResize);
  }

  private createEmbers(): void {
    const container = document.getElementById('menu-embers');
    if (!container) return;
    for (let i = 0; i < 22; i++) {
      const ember = document.createElement('span');
      ember.className = 'ember';
      ember.style.left = `${Math.random() * 100}%`;
      ember.style.animationDuration = `${8 + Math.random() * 14}s`;
      ember.style.animationDelay = `${-Math.random() * 18}s`;
      ember.style.opacity = `${0.15 + Math.random() * 0.5}`;
      container.appendChild(ember);
    }
  }

  private bindButtons(): void {
    document.querySelectorAll<HTMLButtonElement>('button[data-action]').forEach((button) => {
      button.addEventListener('click', () => {
        const action = button.dataset.action;
        this.events.onUiSound();
        switch (action) {
          case 'start':
            this.events.onStart();
            break;
          case 'resume':
            this.events.onResume();
            break;
          case 'restart':
            this.events.onRestart();
            break;
          case 'main-menu':
            this.events.onMainMenu();
            break;
          case 'retry':
            this.events.onRetry();
            break;
          case 'settings':
            this.openSettings('menu');
            break;
          case 'settings-pause':
            this.openSettings('pause');
            break;
          case 'controls':
            this.openControls();
            break;
          case 'settings-back':
          case 'controls-back':
            this.closePanel();
            break;
          default:
            break;
        }
      });
    });
  }

  private bindSettings(): void {
    this.sensitivityInput.addEventListener('input', () => this.readSettings(true));
    this.musicInput.addEventListener('input', () => this.readSettings(true));
    this.sfxInput.addEventListener('input', () => this.readSettings(true));
    this.difficultyInput.addEventListener('change', () => this.readSettings(false));
    this.resolutionInput.addEventListener('change', () => this.readSettings(false));
    for (const input of [this.ditherInput, this.grainInput, this.vignetteInput, this.jitterInput, this.scanlinesInput, this.shakeInput]) {
      input.addEventListener('change', () => this.readSettings(false));
    }
    this.updateSettingOutputs();
  }

  private readSettings(live: boolean): void {
    this.settings.sensitivity = Number(this.sensitivityInput.value);
    this.settings.musicVolume = Number(this.musicInput.value);
    this.settings.sfxVolume = Number(this.sfxInput.value);
    this.settings.difficulty = this.difficultyInput.value as GameSettings['difficulty'];
    this.settings.resolution = Number(this.resolutionInput.value);
    this.settings.dither = this.ditherInput.checked;
    this.settings.grain = this.grainInput.checked;
    this.settings.vignette = this.vignetteInput.checked;
    this.settings.jitter = this.jitterInput.checked;
    this.settings.scanlines = this.scanlinesInput.checked;
    this.settings.screenShake = this.shakeInput.checked;
    this.updateSettingOutputs();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch {
      // storage can be unavailable in private mode; the current session still works
    }
    this.events.onSettingsChanged(this.settings);
    void live;
  }

  private updateSettingOutputs(): void {
    this.sensitivityOut.textContent = this.settings.sensitivity.toFixed(2);
    this.musicOut.textContent = Math.round(this.settings.musicVolume * 100).toString();
    this.sfxOut.textContent = Math.round(this.settings.sfxVolume * 100).toString();
  }

  private applySettingsToInputs(): void {
    const s = this.settings;
    this.sensitivityInput.value = String(s.sensitivity);
    this.musicInput.value = String(s.musicVolume);
    this.sfxInput.value = String(s.sfxVolume);
    this.difficultyInput.value = s.difficulty;
    this.resolutionInput.value = String(s.resolution);
    this.ditherInput.checked = s.dither;
    this.grainInput.checked = s.grain;
    this.vignetteInput.checked = s.vignette;
    this.jitterInput.checked = s.jitter;
    this.scanlinesInput.checked = s.scanlines;
    this.shakeInput.checked = s.screenShake;
    this.updateSettingOutputs();
  }

  private onGlobalKeyDown = (event: KeyboardEvent): void => {
    if (!this.panelsOpen) return;
    if (event.code === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      this.closePanel();
    }
  };

  private onResize = (): void => {
    this.targetMarkerVisible = false;
  };

  openSettings(returnTo: UIPanelReturn): void {
    this.panelReturn = returnTo;
    this.panelsOpen = true;
    this.hideScreens();
    this.settingsMenu.classList.remove('hidden');
  }

  openControls(): void {
    this.panelReturn = 'menu';
    this.panelsOpen = true;
    this.hideScreens();
    this.controlsMenu.classList.remove('hidden');
  }

  closePanel(): void {
    this.panelsOpen = false;
    this.settingsMenu.classList.add('hidden');
    this.controlsMenu.classList.add('hidden');
    if (this.panelReturn === 'pause') {
      this.pauseMenu.classList.remove('hidden');
    } else {
      this.mainMenu.classList.remove('hidden');
    }
  }

  hideScreens(): void {
    this.mainMenu.classList.add('hidden');
    this.pauseMenu.classList.add('hidden');
    this.settingsMenu.classList.add('hidden');
    this.controlsMenu.classList.add('hidden');
    this.deathScreen.classList.add('hidden');
    this.victoryScreen.classList.add('hidden');
    this.loadingScreen.classList.add('hidden');
    this.hideCinematicTitle();
    this.panelsOpen = false;
  }

  showCinematicTitle(main: string, sub = ''): void {
    this.cinematicMain.textContent = main;
    this.cinematicSub.textContent = sub;
    this.cinematicTitle.classList.remove('hidden');
    this.cinematicTitle.style.animation = 'none';
    void this.cinematicTitle.offsetWidth;
    this.cinematicTitle.style.animation = '';
  }

  hideCinematicTitle(): void {
    this.cinematicTitle.classList.add('hidden');
  }

  hideBootCover(): void {
    this.bootCover.classList.add('hidden');
  }

  showMainMenu(): void {
    this.hideScreens();
    this.hud.classList.add('hidden');
    this.bossUI.classList.add('hidden');
    this.hideLetterbox();
    this.hideMessage();
    this.hideCinematicTitle();
    this.mainMenu.classList.remove('hidden');
  }

  beginGameplay(): void {
    this.hideScreens();
    this.hud.classList.remove('hidden');
    this.hud.setAttribute('aria-hidden', 'false');
    this.lastHealth = -1;
    this.lastStamina = -1;
    this.lastKills = -1;
    this.lastTargetName = '';
    this.lastTargetHp = '';
    this.lastBattlePhase = '';
    this.lastBossRatio = -1;
    this.lastHitsDealt = -1;
    this.targetPanel.classList.add('hidden');
    this.worldMarker.classList.add('hidden');
    this.bossUI.classList.add('hidden');
    this.bossUI.classList.remove('phase-two');
    this.bossFill.style.width = '100%';
  }

  hideGameplayHud(): void {
    this.hud.classList.add('hidden');
    this.hud.setAttribute('aria-hidden', 'true');
  }

  showPause(): void {
    this.pauseMenu.classList.remove('hidden');
  }

  hidePause(): void {
    this.pauseMenu.classList.add('hidden');
  }

  showDeathScreen(kills: number, time: number): void {
    this.hideGameplayHud();
    this.deathKills.textContent = `${kills} / 100`;
    this.deathTime.textContent = formatTime(time);
    this.deathScreen.classList.remove('hidden');
  }

  showVictoryScreen(stats: RunStats): void {
    this.hideGameplayHud();
    this.bossUI.classList.add('hidden');
    this.victoryTime.textContent = formatTime(stats.time);
    this.victoryTaken.textContent = String(stats.hitsTaken);
    this.victoryDealt.textContent = String(stats.hitsDealt);
    this.victoryNormal.textContent = String(stats.normalStrikes);
    this.victoryHeavy.textContent = String(stats.heavyStrikes);
    this.victorySpin.textContent = String(stats.whirlwinds);
    this.victoryDodges.textContent = String(stats.dodges);
    this.victoryBlocks.textContent = String(stats.blocks);
    this.victoryScreen.classList.remove('hidden');
  }

  showLoading(visible: boolean): void {
    this.loadingScreen.classList.toggle('hidden', !visible);
  }

  queueRageHealing(amount: number): void {
    this.pendingRageHealing += amount;
  }

  updateHud(state: HudState, camera: THREE.PerspectiveCamera): void {
    const player = state.player;
    const health = Math.round(player.health);
    const healed = this.pendingRageHealing;
    this.pendingRageHealing = 0;
    if (healed > 0) {
      this.rageHealing.textContent = `+${Math.round(healed)} HP`;
      this.rageHealingAnimation?.cancel();
      this.rageHealingAnimation = this.rageHealing.animate(
        [{ opacity: 1 }, { opacity: 1, offset: 0.65 }, { opacity: 0 }],
        950,
      );
    }
    if (health !== this.lastHealth || healed > 0) {
      this.lastHealth = health;
      this.healthFill.style.transition = healed > 0 ? 'none' : '';
      this.healthFill.style.width = `${Math.max(0, player.healthRatio) * 100}%`;
      this.healthText.textContent = `${health} / ${player.maxHealth}`;
    }
    const staminaPct = Math.round(player.staminaRatio * 100);
    if (staminaPct !== this.lastStamina) {
      this.lastStamina = staminaPct;
      this.staminaText.textContent = String(staminaPct);
      this.staminaFill.style.width = `${staminaPct}%`;
      this.staminaFill.classList.toggle('exhausted', player.exhausted);
    }

    const rage = Math.round(player.rageRatio * 100);
    if (rage !== this.lastRage) {
      this.lastRage = rage;
      this.rageFill.style.width = `${rage}%`;
    }
    const rageLabel = player.rageActive ? 'Ярость активна' : player.rageReady ? 'Нажмите R, чтобы активировать ярость' : '';
    if (this.ragePrompt.textContent !== rageLabel) {
      this.ragePrompt.textContent = rageLabel;
      this.rageBar.classList.toggle('ready', player.rageReady);
      this.rageBar.classList.toggle('active', player.rageActive);
    }

    const totalKills = state.stats.kills + (state.bossKilled ? 1 : 0);
    if (totalKills !== this.lastKills) {
      this.lastKills = totalKills;
      this.killCount.textContent = String(Math.min(100, totalKills));
    }
    if (state.battlePhase !== this.lastBattlePhase) {
      this.lastBattlePhase = state.battlePhase;
      this.battlePhase.textContent = state.battlePhase;
    }

    this.lowHealth.classList.toggle('active', player.healthRatio < 0.3 && !player.isDead);

    if (this.lastHitsDealt >= 0 && state.stats.hitsDealt > this.lastHitsDealt) {
      this.showHitMarker();
    }
    this.lastHitsDealt = state.stats.hitsDealt;

    if (state.target && state.target.alive) {
      this.targetPanel.classList.remove('hidden');
      if (state.target.targetLabel !== this.lastTargetName) {
        this.lastTargetName = state.target.targetLabel;
        this.targetName.textContent = state.target.targetLabel;
      }
      const targetHp =
        state.target.isBoss && state.boss
          ? `${Math.ceil(state.boss.healthRatio * 100)}%`
          : this.getTargetHpText(state.target);
      if (targetHp !== this.lastTargetHp) {
        this.lastTargetHp = targetHp;
        this.targetHp.textContent = targetHp;
      }
      this.updateWorldMarker(state.target, camera);
    } else {
      this.targetPanel.classList.add('hidden');
      this.worldMarker.classList.add('hidden');
      this.targetMarkerVisible = false;
    }

    if (state.boss && state.showBoss) {
      if (this.bossUI.classList.contains('hidden')) {
        this.bossUI.classList.remove('hidden');
        this.bossVisible = true;
      }
      const ratio = state.boss.healthRatio;
      if (Math.abs(ratio - this.lastBossRatio) > 0.0005) {
        this.lastBossRatio = ratio;
        this.bossFill.style.width = `${ratio * 100}%`;
      }
      this.bossUI.classList.toggle('phase-two', state.boss.phase === 2);
    } else {
      this.bossUI.classList.add('hidden');
      this.bossVisible = false;
    }
  }

  private getTargetHpText(target: LockTarget): string {
    if (target.isBoss && target instanceof Object && 'healthRatio' in target) {
      return `${Math.ceil((target as unknown as { healthRatio: number }).healthRatio * 100)}%`;
    }
    if ('healthRatio' in target) {
      return `${Math.ceil((target as unknown as { healthRatio: number }).healthRatio * 100)}%`;
    }
    return '';
  }

  private updateWorldMarker(target: LockTarget, camera: THREE.PerspectiveCamera): void {
    this.markerVector.copy(target.position);
    this.markerVector.y += target.isBoss ? 3.7 : 2.15;
    camera.getWorldDirection(this.cameraForward);
    this.cameraToTarget.copy(this.markerVector).sub(camera.position);
    if (this.cameraToTarget.dot(this.cameraForward) <= 0) {
      this.worldMarker.classList.add('hidden');
      return;
    }
    this.markerVector.project(camera);
    if (this.markerVector.z > 1 || this.markerVector.z < -1) {
      this.worldMarker.classList.add('hidden');
      return;
    }
    // The HUD itself is constrained to the same 16:9 frame as the canvas.
    const w = this.hud.clientWidth || window.innerWidth;
    const h = this.hud.clientHeight || window.innerHeight;
    const x = (this.markerVector.x * 0.5 + 0.5) * w;
    const y = (-this.markerVector.y * 0.5 + 0.5) * h;
    this.worldMarker.style.left = `${x.toFixed(1)}px`;
    this.worldMarker.style.top = `${y.toFixed(1)}px`;
    const distance = camera.position.distanceTo(target.position);
    this.worldMarkerDistance.textContent = `${Math.round(distance)} м`;
    this.worldMarker.classList.remove('hidden');
    this.targetMarkerVisible = true;
  }

  setBossVisible(visible: boolean): void {
    if (visible) this.bossUI.classList.remove('hidden');
    else this.bossUI.classList.add('hidden');
    this.bossVisible = visible;
  }

  flashDamage(): void {
    this.damageFlashEl.classList.remove('flash');
    void this.damageFlashEl.offsetWidth;
    this.damageFlashEl.classList.add('flash');
  }

  showHitMarker(): void {
    window.clearTimeout(this.hitMarkerTimer);
    this.hitMarker.classList.remove('hidden');
    this.hitMarker.style.animation = 'none';
    void this.hitMarker.offsetWidth;
    this.hitMarker.style.animation = '';
    this.hitMarkerTimer = window.setTimeout(() => this.hitMarker.classList.add('hidden'), 170);
  }

  showMessage(main: string, sub = '', duration = 2600): void {
    window.clearTimeout(this.messageTimer);
    this.messageMain.textContent = main;
    this.messageSub.textContent = sub;
    this.messageBanner.classList.remove('hidden');
    this.messageBanner.style.animation = 'none';
    void this.messageBanner.offsetWidth;
    this.messageBanner.style.animation = '';
    if (duration > 0) {
      this.messageTimer = window.setTimeout(() => this.messageBanner.classList.add('hidden'), duration);
    }
  }

  hideMessage(): void {
    window.clearTimeout(this.messageTimer);
    this.messageBanner.classList.add('hidden');
  }

  showLetterbox(): void {
    this.letterbox.classList.remove('hidden');
    this.letterbox.classList.add('active');
  }

  hideLetterbox(): void {
    this.letterbox.classList.remove('active');
    window.setTimeout(() => this.letterbox.classList.add('hidden'), 700);
  }

  fadeToBlack(duration = 700): Promise<void> {
    this.fadeEl.style.transitionDuration = `${duration}ms`;
    this.fadeEl.classList.add('opaque');
    return new Promise((resolve) => {
      window.setTimeout(resolve, duration + 40);
    });
  }

  fadeFromBlack(duration = 800): Promise<void> {
    this.fadeEl.style.transitionDuration = `${duration}ms`;
    this.fadeEl.classList.remove('opaque');
    return new Promise((resolve) => {
      window.setTimeout(resolve, duration + 30);
    });
  }

  get isPanelOpen(): boolean {
    return this.panelsOpen;
  }

  get isBossVisible(): boolean {
    return this.bossVisible;
  }

  getSettings(): GameSettings {
    return this.settings;
  }

  getDifficultyLabel(): string {
    return DIFFICULTIES[this.settings.difficulty].label;
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onGlobalKeyDown, true);
    window.removeEventListener('resize', this.onResize);
    window.clearTimeout(this.messageTimer);
    window.clearTimeout(this.hitMarkerTimer);
  }
}
