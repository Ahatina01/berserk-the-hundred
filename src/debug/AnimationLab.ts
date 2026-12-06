import * as THREE from 'three';
import { buildGuts } from '../models/GutsModel';
import {
  GutsAnimator,
  type AttackKind,
  type GutsAnimationInput,
  type GutsAnimState,
  type HurtKind,
} from '../animation/GutsAnimator';
import { BOSS, DIFFICULTIES, ENEMY_TYPES, PLAYER, RAGE, type EnemyTypeId } from '../config/gameConfig';
import { BladeSweep } from '../combat/BladeSweep';
import { createEnemyModel } from '../models/EnemyModel';
import { SamsonModel } from '../models/SamsonModel';
import { Enemy } from '../entities/Enemy';
import { Samson } from '../entities/Samson';
import { clamp } from '../utils/math';

type ClipKind = 'idle' | 'move' | 'block' | 'attack' | 'dodge' | 'hurt' | 'death' | 'victory';

interface Clip {
  id: string;
  label: string;
  kind: ClipKind;
  speed?: number;
  localX?: number;
  localZ?: number;
  sprint?: boolean;
  rage?: boolean;
  rageActivation?: boolean;
  attackKind?: AttackKind;
  comboIndex?: number;
  hurtKind?: HurtKind;
  direction?: 'forward' | 'left' | 'right';
}

const STATE_LABELS: Record<string, string> = {
  idle: 'Стойка', move: 'Движение', approach: 'Сближение', strafe: 'Боковой шаг',
  retreat: 'Отступление', attack: 'Атака', block: 'Блок', stagger: 'Оглушение',
  dodge: 'Уклонение', hurt: 'Ранение', guardBreak: 'Блок пробит', dead: 'Гибель',
};

const CLIPS: Clip[] = [
  { id: 'idle', label: 'Боевая стойка', kind: 'idle' },
  { id: 'rage-start', label: 'Ярость — активация', kind: 'idle', rage: true, rageActivation: true },
  { id: 'rage-idle', label: 'Ярость — боевая стойка', kind: 'idle', rage: true },
  { id: 'rage-attack', label: 'Ярость — горизонтальный удар', kind: 'attack', rage: true, attackKind: 'normal', comboIndex: 0 },
  { id: 'rage-heavy', label: 'Ярость — тяжёлый удар', kind: 'attack', rage: true, attackKind: 'heavy' },
  { id: 'rage-spin', label: 'Ярость — размашистая атака', kind: 'attack', rage: true, attackKind: 'spin' },
  { id: 'walk', label: 'Ходьба', kind: 'move', speed: 4.5, localZ: 1 },
  { id: 'run', label: 'Бег', kind: 'move', speed: 7.3, localZ: 1 },
  { id: 'sprint', label: 'Спринт', kind: 'move', speed: 9.8, localZ: 1, sprint: true },
  { id: 'back', label: 'Шаг назад', kind: 'move', speed: 3.2, localZ: -1 },
  { id: 'strafeL', label: 'Шаг влево', kind: 'move', speed: 3.2, localX: -1 },
  { id: 'strafeR', label: 'Шаг вправо', kind: 'move', speed: 3.2, localX: 1 },
  { id: 'guard', label: 'Блок', kind: 'block' },
  { id: 'attack1', label: 'Серия 1 — горизонтальный удар', kind: 'attack', attackKind: 'normal', comboIndex: 0 },
  { id: 'attack2', label: 'Серия 2 — обратный удар', kind: 'attack', attackKind: 'normal', comboIndex: 1 },
  { id: 'attack3', label: 'Серия 3 — удар сверху', kind: 'attack', attackKind: 'normal', comboIndex: 2 },
  { id: 'combo', label: 'Серия из трёх ударов', kind: 'attack', attackKind: 'normal', comboIndex: 0 },
  { id: 'heavy', label: 'Тяжёлый удар', kind: 'attack', attackKind: 'heavy' },
  { id: 'spin', label: 'Размашистая атака (Q)', kind: 'attack', attackKind: 'spin' },
  { id: 'dodgeF', label: 'Уклонение вперёд', kind: 'dodge', direction: 'forward' },
  { id: 'dodgeL', label: 'Уклонение влево', kind: 'dodge', direction: 'left' },
  { id: 'dodgeR', label: 'Уклонение вправо', kind: 'dodge', direction: 'right' },
  { id: 'hurtL', label: 'Лёгкое попадание', kind: 'hurt', hurtKind: 'light' },
  { id: 'hurtH', label: 'Тяжёлое попадание', kind: 'hurt', hurtKind: 'heavy' },
  { id: 'break', label: 'Пробитие блока', kind: 'hurt', hurtKind: 'guardBreak' },
  { id: 'death', label: 'Гибель', kind: 'death' },
  { id: 'victory', label: 'Победа', kind: 'victory' },
];

function makeCheckerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#3a4045';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#31363a';
  ctx.fillRect(0, 0, 32, 32);
  ctx.fillRect(32, 32, 32, 32);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(32, 32);
  texture.magFilter = THREE.NearestFilter;
  return texture;
}

export function startAnimationLab(canvas: HTMLCanvasElement): void {
  document.body.classList.add('anim-lab-body');
  // The lab owns the canvas; hide every gameplay shell still present in the
  // document so the model is judged in neutral light, not through the menu.
  for (const id of [
    'boot-cover', 'main-menu', 'pause-menu', 'settings-menu', 'controls-menu',
    'death-screen', 'victory-screen', 'loading', 'cutscene', 'hud', 'letterbox',
    'fade', 'message-banner', 'hint-bar',
  ]) {
    const element = document.getElementById(id);
    if (element) (element as HTMLElement).style.display = 'none';
  }
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x202830);
  scene.fog = null;
  const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.05, 100);

  scene.add(new THREE.HemisphereLight(0xdfeaf7, 0x38342d, 2.1));
  const key = new THREE.DirectionalLight(0xffe7cd, 2.6);
  key.position.set(3.2, 5.0, 4.0);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x8fbce0, 1.3);
  rim.position.set(-4.0, 3.0, -3.0);
  scene.add(rim);
  scene.add(new THREE.AmbientLight(0xffffff, 0.35));

  const groundTexture = makeCheckerTexture();
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(90, 90),
    new THREE.MeshLambertMaterial({ map: groundTexture, color: 0x8f9aa3 }),
  );
  ground.rotation.x = -Math.PI * 0.5;
  scene.add(ground);

  const grid = new THREE.GridHelper(20, 40, 0x67727d, 0x394148);
  grid.position.y = 0.003;
  scene.add(grid);

  const rig = buildGuts();
  scene.add(rig.root);
  const animator = new GutsAnimator(rig);

  const dummy = new THREE.Group();
  scene.add(dummy);
  const targetRadius = ENEMY_TYPES.swordsman.radius;
  const targets = Array.from({ length: 5 }, (_, i) => {
    const soldier = createEnemyModel('swordsman', ENEMY_TYPES.swordsman, 100 + i);
    const height = 1.76 * soldier.scale;
    const capsule = new THREE.Mesh(
      new THREE.CapsuleGeometry(targetRadius, height - 2 * targetRadius, 4, 8),
      new THREE.MeshBasicMaterial({ color: 0xb4503c, transparent: true, opacity: 0.22, depthWrite: false }),
    );
    capsule.position.y = height * 0.5;
    dummy.add(capsule);
    return { capsule, ground: capsule.position.clone().setY(0), height };
  });
  const comparison = new THREE.Group();
  const soldier = createEnemyModel('swordsman', ENEMY_TYPES.swordsman, 100);
  soldier.root.position.x = -1.55;
  const samson = new SamsonModel();
  samson.group.position.x = 2.15;
  comparison.add(soldier.root, samson.group);
  comparison.visible = false;
  scene.add(comparison);
  const previewEnemies = new Map(
    (Object.keys(ENEMY_TYPES) as EnemyTypeId[]).map((id, i) => {
      const enemy = new Enemy(scene, id, 100 + i, DIFFICULTIES.normal, 0, 0, 0);
      enemy.group.visible = false;
      return [id, enemy] as const;
    }),
  );
  const previewBoss = new Samson(scene, DIFFICULTIES.normal);
  const sweep = new BladeSweep();
  const previousBase = new THREE.Vector3();
  const previousTip = new THREE.Vector3();
  const hits = new Set<number>();

  // Skeleton points and bones.
  const joints = [
    rig.hips,
    rig.spine,
    rig.chest,
    rig.neck,
    rig.head,
    rig.shoulderL,
    rig.elbowL,
    rig.wristL,
    rig.shoulderR,
    rig.elbowR,
    rig.wristR,
    rig.legL,
    rig.kneeL,
    rig.ankleL,
    rig.legR,
    rig.kneeR,
    rig.ankleR,
  ];
  const bones: Array<[number, number]> = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [2, 5], [5, 6], [6, 7],
    [2, 8], [8, 9], [9, 10],
    [0, 11], [11, 12], [12, 13],
    [0, 14], [14, 15], [15, 16],
  ];
  const jointPositions = new Float32Array(joints.length * 3);
  const jointGeo = new THREE.BufferGeometry();
  jointGeo.setAttribute('position', new THREE.BufferAttribute(jointPositions, 3));
  const jointPoints = new THREE.Points(
    jointGeo,
    new THREE.PointsMaterial({ color: 0x7fe7ff, size: 0.045, sizeAttenuation: true, depthTest: false }),
  );
  jointPoints.renderOrder = 5;
  const bonePositions = new Float32Array(bones.length * 6);
  const boneGeo = new THREE.BufferGeometry();
  boneGeo.setAttribute('position', new THREE.BufferAttribute(bonePositions, 3));
  const boneLines = new THREE.LineSegments(
    boneGeo,
    new THREE.LineBasicMaterial({ color: 0x5fbcd8, transparent: true, opacity: 0.8, depthTest: false }),
  );
  boneLines.renderOrder = 4;
  const skeletonGroup = new THREE.Group();
  skeletonGroup.add(jointPoints, boneLines);
  skeletonGroup.visible = false;
  scene.add(skeletonGroup);

  // Grip markers.
  const markerGeo = new THREE.SphereGeometry(0.028, 6, 4);
  const gripMainMesh = new THREE.Mesh(markerGeo, new THREE.MeshBasicMaterial({ color: 0xffd166 }));
  const gripOffMesh = new THREE.Mesh(markerGeo, new THREE.MeshBasicMaterial({ color: 0x7fe7ff }));
  const tipMesh = new THREE.Mesh(markerGeo, new THREE.MeshBasicMaterial({ color: 0xff6b6b }));
  scene.add(gripMainMesh, gripOffMesh, tipMesh);
  const gripGroup = new THREE.Group();
  gripGroup.add(gripMainMesh, gripOffMesh, tipMesh);

  // Blade trajectory.
  const MAX_TRAIL = 240;
  const trailPositions = new Float32Array(MAX_TRAIL * 3);
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
  trailGeo.setDrawRange(0, 0);
  const trailLine = new THREE.Line(
    trailGeo,
    new THREE.LineBasicMaterial({ color: 0xffb35c, transparent: true, opacity: 0.85 }),
  );
  trailLine.frustumCulled = false;
  scene.add(trailLine);
  const trail: THREE.Vector3[] = [];

  // Blade / hitbox line.
  const bladeGeo = new THREE.BufferGeometry();
  bladeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
  const bladeLine = new THREE.Line(
    bladeGeo,
    new THREE.LineBasicMaterial({ color: 0xffdd88, depthTest: false }),
  );
  bladeLine.renderOrder = 6;
  bladeLine.visible = false;
  scene.add(bladeLine);
  dummy.visible = false;

  // UI.
  const ui = document.createElement('div');
  ui.id = 'anim-lab-ui';
  ui.innerHTML = `
    <style>
      .anim-lab-body { margin:0; overflow:hidden; background:#14181c; }
      #anim-lab-ui { position:fixed; inset:0; pointer-events:none; font-family:"Trebuchet MS",Verdana,"DejaVu Sans",Arial,sans-serif; color:#d8dee4; }
      #anim-lab-ui .panel { position:absolute; top:16px; left:16px; width:min(318px, calc(100vw - 32px)); max-height:calc(100vh - 32px); overflow:auto; padding:14px 16px; background:rgba(12,16,20,.9); border:1px solid #444d55; box-shadow:0 8px 30px rgba(0,0,0,.55); pointer-events:auto; }
      #anim-lab-ui h1 { margin:0 0 4px; font-size:17px; letter-spacing:.12em; color:#e8d9b2; font-weight:600; }
      #anim-lab-ui .sub { margin:0 0 12px; font-size:10px; letter-spacing:.18em; color:#8d979f; }
      #anim-lab-ui label { display:block; margin:9px 0 4px; font-size:10px; letter-spacing:.14em; color:#96a0a8; }
      #anim-lab-ui select, #anim-lab-ui button { font-family:inherit; }
      #anim-lab-ui select { width:100%; padding:7px 8px; background:#1b2229; color:#e0e6eb; border:1px solid #4a545c; font-size:13px; }
      #anim-lab-ui .row { display:flex; gap:6px; margin-top:8px; flex-wrap:wrap; }
      #anim-lab-ui button { flex:1; min-width:58px; padding:6px 4px; background:#252d34; color:#cfd6dc; border:1px solid #4a545c; font-size:10px; letter-spacing:.03em; cursor:pointer; }
      #anim-lab-ui button:hover { background:#333d46; color:#fff; }
      #anim-lab-ui button.active { background:#7d6431; border-color:#c6a45f; color:#fff5dd; }
      #anim-lab-ui input[type=range] { width:100%; accent-color:#c6a45f; }
      #anim-lab-ui .checks { display:grid; grid-template-columns:1fr 1fr; gap:5px 8px; margin-top:10px; font-size:11px; }
      #anim-lab-ui .checks label { display:flex; align-items:center; gap:5px; margin:0; letter-spacing:.02em; color:#c4ccd2; font-size:11px; }
      #anim-lab-ui .stats { position:absolute; left:16px; bottom:16px; padding:10px 14px; background:rgba(12,16,20,.86); border:1px solid #3f484f; font-family:Consolas,monospace; font-size:11px; line-height:1.55; color:#aeb8c0; pointer-events:none; }
      #anim-lab-ui .stats b { color:#e8d9b2; font-weight:500; }
      #anim-lab-ui .help { position:absolute; right:16px; bottom:16px; font-size:10px; letter-spacing:.08em; color:#77828a; text-align:right; }
      #anim-lab-ui .badge { display:inline-block; padding:2px 6px; border:1px solid #4c5a63; font-size:9px; letter-spacing:.1em; color:#91a0aa; }
    </style>
    <div class="panel">
      <h1>Лаборатория анимаций</h1>
      <p class="sub">Гатс · Золотой век</p>
      <label for="clip">Анимация</label>
      <select id="clip"></select>
      <label for="fighter">Боец</label>
      <select id="fighter">
        <option value="guts">Гатс</option><option value="swordsman">Мечник</option>
        <option value="shieldman">Щитоносец</option><option value="spearman">Копейщик</option>
        <option value="heavy">Тяжёлый воин</option><option value="samson">Самсон</option>
      </select>
      <select id="fighter-clip" aria-label="Анимация бойца" hidden></select>
      <div class="row">
        <button id="play">Пауза</button>
        <button id="step">Кадр +1</button>
        <button id="reset">Сброс</button>
      </div>
      <label for="speed">Скорость <span id="speedVal">1.00×</span></label>
      <input id="speed" type="range" min="0.05" max="2" step="0.05" value="1">
      <label>Камера</label>
      <div class="row">
        <button data-cam="front">Спереди</button>
        <button data-cam="three">3/4</button>
        <button data-cam="side">Сбоку</button>
        <button data-cam="back">Сзади</button>
        <button data-cam="game">Игровая</button>
        <button data-cam="face">Лицо</button>
      </div>
      <div class="checks">
        <label><input id="skeleton" type="checkbox"> Скелет</label>
        <label><input id="grips" type="checkbox" checked> Точки хвата</label>
        <label><input id="trailCheck" type="checkbox" checked> След клинка</label>
        <label><input id="hitbox" type="checkbox"> Клинок и цели</label>
        <label><input id="comparison" type="checkbox"> Сравнить бойцов</label>
        <label><input id="groundCheck" type="checkbox" checked> Поверхность</label>
        <label><input id="turntable" type="checkbox"> Вращение</label>
      </div>
    </div>
    <div class="stats" id="stats"></div>
    <div class="help">Перетаскивание — поворот · Колесо — масштаб<br>Space — пауза · Стрелки — кадр</div>
  `;
  document.body.appendChild(ui);

  const clipSelect = ui.querySelector<HTMLSelectElement>('#clip')!;
  for (const clip of CLIPS) {
    const option = document.createElement('option');
    option.value = clip.id;
    option.textContent = clip.label;
    clipSelect.append(option);
  }
  const fighterSelect = ui.querySelector<HTMLSelectElement>('#fighter')!;
  const fighterClip = ui.querySelector<HTMLSelectElement>('#fighter-clip')!;
  const playButton = ui.querySelector<HTMLButtonElement>('#play')!;
  const stepButton = ui.querySelector<HTMLButtonElement>('#step')!;
  const resetButton = ui.querySelector<HTMLButtonElement>('#reset')!;
  const speedInput = ui.querySelector<HTMLInputElement>('#speed')!;
  const speedVal = ui.querySelector<HTMLSpanElement>('#speedVal')!;
  const stats = ui.querySelector<HTMLDivElement>('#stats')!;
  const skeletonCheck = ui.querySelector<HTMLInputElement>('#skeleton')!;
  const gripsCheck = ui.querySelector<HTMLInputElement>('#grips')!;
  const trailCheck = ui.querySelector<HTMLInputElement>('#trailCheck')!;
  const hitboxCheck = ui.querySelector<HTMLInputElement>('#hitbox')!;
  const groundCheck = ui.querySelector<HTMLInputElement>('#groundCheck')!;
  const turntableCheck = ui.querySelector<HTMLInputElement>('#turntable')!;

  let clip = CLIPS[0];
  let paused = false;
  let timeScale = 1;
  let stepRequest = 0;
  let elapsed = 0;
  let attackElapsed = 0;
  let comboIndex = 0;
  let deathTime = 0;
  let celebrating = false;
  let cameraYaw = 0.55;
  let cameraPitch = 0.18;
  let cameraDistance = 6.32;
  let faceCloseup = false;
  let dragging = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let turntableAngle = 0;
  let lastTrailSample = -1;
  let groundOffset = 0;

  const setCamera = (yaw: number, pitch: number): void => {
    cameraYaw = yaw;
    cameraPitch = pitch;
  };
  ui.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((button) => {
    button.addEventListener('click', () => {
      const mode = button.dataset.cam;
      faceCloseup = mode === 'face';
      if (mode === 'front') setCamera(0, 0.15);
      else if (mode === 'three') setCamera(0.55, 0.18);
      else if (mode === 'face') setCamera(0.32, 0.02);
      else if (mode === 'game') setCamera(Math.PI + 0.08, 0.33);
      else if (mode === 'side') setCamera(Math.PI * 0.5, 0.12);
      else setCamera(Math.PI, 0.15);
    });
  });
  clipSelect.addEventListener('change', () => {
    clip = CLIPS.find((c) => c.id === clipSelect.value) ?? CLIPS[0];
    resetClip();
  });
  fighterSelect.addEventListener('change', () => {
    const hero = fighterSelect.value === 'guts';
    clipSelect.hidden = !hero;
    fighterClip.hidden = hero;
    fighterClip.replaceChildren();
    const clips = fighterSelect.value === 'samson'
      ? ['idle', 'move', 'attack', 'stagger', 'dead']
      : ['idle', 'approach', 'strafe', 'retreat', 'attack', 'block', 'stagger', 'dead'];
    for (const id of clips) fighterClip.add(new Option(STATE_LABELS[id], id));
    for (const [id, enemy] of previewEnemies) enemy.group.visible = fighterSelect.value === id;
    previewBoss.group.visible = fighterSelect.value === 'samson';
    rig.root.visible = hero;
    resetClip();
  });
  fighterClip.addEventListener('change', resetClip);
  playButton.addEventListener('click', () => {
    paused = !paused;
    playButton.textContent = paused ? 'Воспроизвести' : 'Пауза';
    playButton.classList.toggle('active', paused);
  });
  stepButton.addEventListener('click', () => { stepRequest += 1 / 60; });
  resetButton.addEventListener('click', resetClip);
  speedInput.addEventListener('input', () => {
    timeScale = Number(speedInput.value);
    speedVal.textContent = `${timeScale.toFixed(2)}×`;
  });
  skeletonCheck.addEventListener('change', () => { skeletonGroup.visible = skeletonCheck.checked; });
  gripsCheck.addEventListener('change', () => { gripGroup.visible = gripsCheck.checked; });
  trailCheck.addEventListener('change', () => { trailLine.visible = trailCheck.checked; });
  hitboxCheck.addEventListener('change', () => {
    dummy.visible = hitboxCheck.checked;
    bladeLine.visible = hitboxCheck.checked;
  });
  groundCheck.addEventListener('change', () => {
    ground.visible = groundCheck.checked;
    grid.visible = groundCheck.checked;
  });
  turntableCheck.addEventListener('change', () => { turntableAngle = 0; });

  canvas.addEventListener('pointerdown', (event) => {
    dragging = true;
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    cameraYaw -= (event.clientX - lastPointerX) * 0.008;
    cameraPitch = THREE.MathUtils.clamp(cameraPitch + (event.clientY - lastPointerY) * 0.006, -0.15, 1.1);
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
  });
  canvas.addEventListener('pointerup', (event) => {
    dragging = false;
    canvas.releasePointerCapture(event.pointerId);
  });
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    cameraDistance = THREE.MathUtils.clamp(cameraDistance + event.deltaY * 0.003, 1.8, 9);
  }, { passive: false });
  window.addEventListener('keydown', (event) => {
    if (event.code === 'Space') {
      event.preventDefault();
      paused = !paused;
      playButton.textContent = paused ? 'Воспроизвести' : 'Пауза';
      playButton.classList.toggle('active', paused);
    } else if (event.code === 'ArrowRight') {
      event.preventDefault();
      stepRequest += 1 / 60;
    }
  });

  ui.querySelector<HTMLInputElement>('#comparison')!.addEventListener('change', (event) => {
    comparison.visible = (event.currentTarget as HTMLInputElement).checked;
    if (comparison.visible) setCamera(0, 0.08);
  });

  function resetHits(): void {
    hits.clear();
    for (const { capsule } of targets) capsule.material.color.setHex(0xb4503c);
  }

  function resetClip(): void {
    animator.reset();
    resetHits();
    targets.forEach(({ capsule, ground }, i) => {
      const spinning = clip.attackKind === 'spin';
      const angle = (i - 2) * (spinning ? 0.68 : 0.46);
      const distance = spinning ? 2.18 : 2.15;
      ground.set(Math.sin(angle) * distance, 0, Math.cos(angle) * distance);
      capsule.position.x = ground.x;
      capsule.position.z = ground.z;
    });
    elapsed = 0;
    attackElapsed = 0;
    comboIndex = clip.comboIndex ?? 0;
    deathTime = 0;
    celebrating = clip.kind === 'victory';
    trail.length = 0;
    trailGeo.setDrawRange(0, 0);
    lastTrailSample = -1;
    groundOffset = 0;
    const state = clip.kind === 'move' ? 'move' : clip.kind === 'block' ? 'block' : clip.kind === 'attack' ? 'attack' : clip.kind === 'dodge' ? 'dodge' : clip.kind === 'hurt' ? 'hurt' : 'idle';
    rig.root.position.set(0, 0.05, 0);
    rig.root.rotation.set(0, state === 'move' ? Math.PI : 0, 0);
    if (clip.kind === 'dodge') {
      rig.root.position.x = clip.direction === 'left' ? -0.5 : clip.direction === 'right' ? 0.5 : 0;
      rig.root.position.z = clip.direction === 'forward' ? 0.4 : 0;
    }
  }

  function attackTotal(): number {
    const def = getAttackDef();
    return def ? def.windup + def.active + def.recover : 1;
  }

  function getAttackDef() {
    if (!clip.attackKind) return null;
    if (clip.attackKind === 'normal') return PLAYER.attacks.normal[comboIndex];
    return clip.attackKind === 'heavy' ? PLAYER.attacks.heavy : PLAYER.attacks.spin;
  }

  function currentInput(dt: number): GutsAnimationInput {
    const moving = clip.kind === 'move';
    const attackDef = clip.kind === 'attack' ? getAttackDef() : null;
    const state: GutsAnimState =
      clip.kind === 'move' ? 'move'
        : clip.kind === 'block' ? 'block'
          : clip.kind === 'attack' ? 'attack'
            : clip.kind === 'dodge' ? 'dodge'
              : clip.kind === 'hurt' ? (clip.hurtKind === 'guardBreak' ? 'guardBreak' : 'hurt')
                : 'idle';
    return {
      state,
      speed: moving ? clip.speed ?? 0 : 0,
      localMoveX: moving ? clip.localX ?? 0 : 0,
      localMoveZ: moving ? clip.localZ ?? 0 : 0,
      turnRate: 0,
      sprinting: !!clip.sprint,
      blocking: clip.kind === 'block',
      attackKind: clip.kind === 'attack' ? clip.attackKind ?? 'normal' : null,
      attackDef,
      attackElapsed,
      rage: clip.rage,
      ragePulse: clip.rageActivation ? clamp(1 - (elapsed % 2) / RAGE.activationDuration, 0, 1) : 0,
      comboIndex,
      dodgeTime: clip.kind === 'dodge' ? Math.min(0.4, elapsed) : 0,
      hurtKind: clip.hurtKind ?? 'light',
      blockRecoil: 0,
      celebrating,
      isDead: clip.kind === 'death',
      deathTime,
      preview: false,
      onGround: true,
    };
  }

  let lastTs = performance.now();
  function frame(now: number): void {
    requestAnimationFrame(frame);
    const realDt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
    lastTs = now;
    let dt = realDt * timeScale;
    if (paused) dt = 0;
    if (stepRequest > 0) {
      dt = stepRequest;
      stepRequest = 0;
    }
    if (fighterSelect.value !== 'guts') {
      elapsed += dt;
      const selection = fighterClip.value;
      const enemy = previewEnemies.get(fighterSelect.value as EnemyTypeId);
      if (enemy) {
        const { type } = enemy;
        const t = elapsed % (type.windup + type.active + type.recover + 0.3);
        if (selection !== 'attack') {
          if (selection === 'idle' || selection === 'approach' || selection === 'strafe' ||
              selection === 'retreat' || selection === 'block' || selection === 'stagger' || selection === 'dead') {
            enemy.previewPose(selection, elapsed % 2, dt);
          }
        } else if (t < type.windup) {
          enemy.previewPose('windup', t, dt);
        } else if (t < type.windup + type.active) {
          enemy.previewPose('attack', t - type.windup, dt);
        } else {
          enemy.previewPose('recover', t - type.windup - type.active, dt);
        }
      } else if (selection === 'idle' || selection === 'move' || selection === 'attack' ||
                 selection === 'stagger' || selection === 'dead') {
        const sweep = BOSS.attacks[0];
        const period = selection === 'attack' ? sweep.windup + sweep.active + sweep.recover : 4;
        previewBoss.previewPose(selection, elapsed % period, dt);
      }
      const overlays = [skeletonGroup, gripGroup, trailLine, bladeLine, dummy, comparison];
      const show = overlays.map(object => object.visible);
      overlays.forEach(object => { object.visible = false; });
      const distance = enemy ? cameraDistance : Math.max(cameraDistance, 8.6);
      const height = enemy ? 1.02 : 1.9;
      camera.position.set(
        Math.sin(cameraYaw) * Math.cos(cameraPitch) * distance,
        height + Math.sin(cameraPitch) * distance,
        Math.cos(cameraYaw) * Math.cos(cameraPitch) * distance,
      );
      camera.lookAt(0, height, 0);
      renderer.render(scene, camera);
      overlays.forEach((object, i) => { object.visible = show[i]; });
      const label = `${fighterSelect.selectedOptions[0].textContent} / ${STATE_LABELS[selection] ?? ""}`;
      if (stats.textContent !== label) stats.textContent = label;
      return;
    }
    const previousElapsed = attackElapsed;
    let newSwing = false;
    if (dt > 0) {
      elapsed += dt;
      if (clip.kind === 'attack') {
        attackElapsed += dt * (clip.rage ? RAGE.attackSpeed : 1);
        const def = getAttackDef()!;
        const activeEnd = def.windup + def.active;
        const comboLink = clip.id === 'combo' && comboIndex < 2;
        if (attackElapsed >= (comboLink ? activeEnd + 0.15 : attackTotal())) {
          if (clip.id === 'combo') comboIndex = (comboIndex + 1) % 3;
          attackElapsed = 0;
          newSwing = true;
          resetHits();
          if (comboIndex === 0) rig.root.position.z = 0;
        } else {
          const start = def.windup * 0.8;
          const movementTime = Math.max(0, Math.min(attackElapsed, activeEnd) - Math.max(previousElapsed, start));
          rig.root.position.z += movementTime * def.lunge / (activeEnd - start);
        }

      } else if (clip.kind === 'dodge') {
        if (elapsed > 0.4) elapsed = 0;
      } else if (clip.kind === 'hurt') {
        if (elapsed > 0.95) elapsed = 0;
      } else if (clip.kind === 'death') {
        deathTime = Math.min(2.4, deathTime + dt);
      }
      if (clip.kind === 'move') {
        groundOffset += (clip.speed ?? 0) * dt * 0.095;
        groundTexture.offset.y = -groundOffset;
      }
    }
    if (turntableCheck.checked) {
      turntableAngle += dt * 0.5;
      cameraYaw = turntableAngle;
    }
    const input = currentInput(dt);
    animator.update(dt, input);

    rig.root.updateMatrixWorld(true);

    // Skeleton and markers.
    for (let i = 0; i < joints.length; i++) {
      const p = joints[i].getWorldPosition(new THREE.Vector3());
      jointPositions[i * 3] = p.x;
      jointPositions[i * 3 + 1] = p.y;
      jointPositions[i * 3 + 2] = p.z;
    }
    jointGeo.getAttribute('position').needsUpdate = true;
    for (let i = 0; i < bones.length; i++) {
      const [a, b] = bones[i];
      const pa = joints[a].getWorldPosition(new THREE.Vector3());
      const pb = joints[b].getWorldPosition(new THREE.Vector3());
      bonePositions[i * 6] = pa.x;
      bonePositions[i * 6 + 1] = pa.y;
      bonePositions[i * 6 + 2] = pa.z;
      bonePositions[i * 6 + 3] = pb.x;
      bonePositions[i * 6 + 4] = pb.y;
      bonePositions[i * 6 + 5] = pb.z;
    }
    boneGeo.getAttribute('position').needsUpdate = true;

    rig.gripMain.getWorldPosition(gripMainMesh.position);
    rig.gripOff.getWorldPosition(gripOffMesh.position);
    rig.swordTip.getWorldPosition(tipMesh.position);

    // Blade segment and optional trajectory.
    const base = rig.swordBase.getWorldPosition(new THREE.Vector3());
    const tip = rig.swordTip.getWorldPosition(new THREE.Vector3());
    const attack = input.attackDef;
    if (dt > 0 && !newSwing && attack && previousElapsed < attack.windup + attack.active && attackElapsed >= attack.windup) {
      sweep.set(previousBase, previousTip, base, tip,
        clamp((attack.windup - previousElapsed) / (attackElapsed - previousElapsed), 0, 1),
        clamp((attack.windup + attack.active - previousElapsed) / (attackElapsed - previousElapsed), 0, 1),
      );
      targets.forEach(({ capsule, ground, height }, i) => {
        if (hits.has(i) || !sweep.intersects(ground, targetRadius, height)) return;
        hits.add(i);
        capsule.material.color.setHex(0xead276);
      });
    }
    previousBase.copy(base);
    previousTip.copy(tip);
    const bladePos = bladeGeo.getAttribute('position') as THREE.BufferAttribute;
    bladePos.setXYZ(0, base.x, base.y, base.z);
    bladePos.setXYZ(1, tip.x, tip.y, tip.z);
    bladePos.needsUpdate = true;
    if (trailCheck.checked && clip.kind === 'attack') {
      if (elapsed - lastTrailSample > 0.012) {
        trail.push(tip.clone());
        if (trail.length > MAX_TRAIL) trail.shift();
        lastTrailSample = elapsed;
      }
    }
    if (clip.kind !== 'attack') {
      trail.length = 0;
    }
    for (let i = 0; i < trail.length; i++) {
      trailPositions[i * 3] = trail[i].x;
      trailPositions[i * 3 + 1] = trail[i].y;
      trailPositions[i * 3 + 2] = trail[i].z;
    }
    trailGeo.setDrawRange(0, trail.length);
    trailGeo.getAttribute('position').needsUpdate = true;

    // Camera.
    const target = comparison.visible
      ? new THREE.Vector3(0.28, 1.96, 0)
      : faceCloseup
        ? rig.head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.11, 0))
        : new THREE.Vector3(0, 1.24, rig.root.position.z * 0.55);
    const distance = comparison.visible ? Math.max(cameraDistance, 8.6) : faceCloseup ? 0.86 : cameraDistance;
    const cosPitch = Math.cos(cameraPitch);
    camera.position.set(
      target.x + Math.sin(cameraYaw) * cosPitch * distance,
      target.y + Math.sin(cameraPitch) * distance + 0.1,
      target.z + Math.cos(cameraYaw) * cosPitch * distance,
    );
    camera.lookAt(target);
    renderer.render(scene, camera);

    // Stats.
    const gripL = rig.wristL.getWorldPosition(new THREE.Vector3()).distanceTo(gripOffMesh.position);
    const gripR = rig.wristR.getWorldPosition(new THREE.Vector3()).distanceTo(gripMainMesh.position);
    const def = getAttackDef();
    stats.innerHTML = [
      `<b>Анимация</b> ${clip.label}`,
      `<b>Состояние</b> ${STATE_LABELS[input.state]}${paused ? ' / пауза' : ''}`,
      `<b>Атака</b> ${def ? `${def.name} ${attackElapsed.toFixed(2)} / ${attackTotal().toFixed(2)} с` : '—'}`,
      `<b>Хват</b> левая ${gripL.toFixed(3)} м · правая ${gripR.toFixed(3)} м`,
      `<b>Клинок</b> ${base.distanceTo(tip).toFixed(2)} м · Меч ${rig.swordModel.overallLength.toFixed(2)} м`,
      `<b>Цели</b> ${hits.size} / ${targets.length}`,
    ].join('<br>');
  }

  window.addEventListener('resize', () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  });

  resetClip();
  // Small inspection hook for automated checks; not part of gameplay.
  (window as unknown as { __animLab?: unknown }).__animLab = {
    scene,
    rig,
    animator,
    previewEnemies,
    comparison,
    camera,
    dummy,
    bladeLine,
    skeletonGroup,
  };
  requestAnimationFrame(frame);
}
