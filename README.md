# BERSERK: THE HUNDRED

A playable, self-contained browser tribute to the 1997 *Berserk* anime and the
night Guts stood against a hundred soldiers. This is a non-commercial fan
project and is not affiliated with the rights holders.

The entire game runs in the browser with **Three.js**, **TypeScript**, **Vite**,
HTML/CSS and the Web Audio API. There is no backend, database, React or physics
engine. Character animation, environment, audio and effects are procedural.

## Run

```bash
npm install
npm run dev
```

Production build:

```bash
npm run build
npm run preview
```

The build produces a static site in `dist/`. Node 20+ is recommended.

### Single-file offline build

Run `npm run build:standalone` to regenerate `BERSERK.html` in the repository
root. Open that file directly in Chrome, Edge, or Firefox. To open Animation
Lab, append `?debug=animation` to the file URL.

The build embeds the game code, styles and any supplied media in
`public/assets/`. The optional files use the same paths as the regular build.
Without those files, the game skips cutscenes and uses procedural music.

## What is in the game

- A single continuous night battle against exactly **99 soldiers** in a dark
  forest arena, followed by **Samson Korbolwitz**, a unique two-phase flail boss.
- Four soldier archetypes: swordsmen, shield bearers, spearmen and heavy
  brutes. They have procedural models, armour/helmet variants, shields, spears
  and axes.
- A crowd Combat Director with attack tokens (3–5 simultaneous attackers,
  scaling by phase/difficulty), surround slots, separation, obstacle avoidance,
  aggression phases and reinforcement waves.
- Guts' combat kit: three-hit combo, heavy guard-breaking strike, wide frontal sweep,
  frontal guard with guard break, stamina-gated sprint and directional dodge
  with i-frames.
- A rebuilt Golden Age Guts with custom lofted anatomy instead of stacked
  boxes: broad chest, tapered waist, muscular bare arms, layered curved
  breastplate and back plate, shoulder domes with lames, leather harness,
  bracers, tassets and tall boots. The face is a single deformed low-poly head
  with a painted 256×256 face atlas (narrow eyes, heavy scowl, nose scar,
  stubble), and the black hair is built from curved ribbon locks and a shaped
  cap, with a folded red mantle and a worn linen wrap on the sword arm. The
  2.52 m greatsword has a dark slab blade, bright cutting bevels, a semicircular
  guard and a wrapped two-handed grip.
- An anatomical procedural rig with pelvis, spine, chest, neck, head, shoulder,
  elbow, wrist, hip, knee and ankle pivots. A chest weapon socket plus analytic
  two-bone IK keeps both hands locked to the grip during two-handed stances,
  attacks and recoveries. The off hand uses a mirrored wrist roll, and the
  weapon is pulled toward the chest if either grip leaves arm reach.
- A dedicated animation controller with authored key poses, spherical weapon
  direction interpolation, combo-to-combo pose carry, blended idle, combat
  idle, walk, run, sprint, backward and strafe gaits, turn/start/stop inertia,
  guard footwork, dodge, hurt, death and celebration. Stride phase is derived
  from actual speed and stance feet are solved to world-space targets with
  two-bone leg IK, including per-foot terrain height.
- Wind-up / active / recovery combat phases. Damage is sampled from the actual
  world-space blade segment against enemy capsules, once per target per swing,
  so hit timing matches the visible steel. The Q sweep uses a broad frontal blade
  arc while the fighter keeps his aim direction. Hitstop,
  camera shake, blood, sparks, dust, blade trails and enemy hit reactions are
  preserved.
- Enemies use tapered armour silhouettes, wrist markers and two-handed IK for
  spears and heavy axes. Samson's tower shield counter-rotates against his arm
  chain so it reads as a shield through idle, chase, bash and recovery.
- A full run flow: main menu → optional intro video → battle → Samson reveal →
  boss fight → optional ending video → victory, plus death, pause, settings,
  retry and main-menu screens.
- Optional HTML5 video cutscenes; missing files are skipped automatically.
- Optional external music; otherwise procedural Web Audio music and ambience.
- Settings for sensitivity, music/SFX volume, difficulty, render resolution,
  dithering, grain, vignette, PS1 jitter, scanlines and camera shake. Settings
  are saved to `localStorage`.

## Controls

| Input | Action |
| --- | --- |
| `W A S D` | Move relative to camera |
| Mouse | Camera / pointer lock |
| Left click | Three-hit sword combo (buffer the next cut during the swing) |
| `E` | Heavy strike — breaks normal guard |
| `Q` | Wide sweep through enemies ahead |
| Right click (hold) | Guard |
| `Shift` | Sprint |
| `Space` | Directional dodge with i-frames; also cancels early attack recovery |
| `Tab` | Target / cycle target |
| `Esc` | Pause (releases pointer lock) |

## Showcase

![Guts in the Golden Age armour](docs/showcase/04-guts-ready.png)
![Face close-up](docs/showcase/03-guts-face-clean.png)
![Animation lab](docs/showcase/08-animation-lab.png)

These captures were taken from the running game with the internal resolution
raised for inspection; the actual game keeps its 640×360 retro render target by
default.

## Animation lab

Open **`http://127.0.0.1:5173/?debug=animation`** for a standalone, neutral-lit
character inspection mode. It is dynamically imported and does not add to the
normal game bundle. It includes:

- Orbit camera (drag), wheel zoom and front / 3-4 / side / back / face presets.
- Every clip: idle, walk, run, sprint, backpedal, strafes, guard, all three
  combo cuts, full combo, heavy cleave, wide sweep, dodges, light/heavy hurt,
  guard break, death and victory.
- Play/pause, single-frame step, 0.05–2× time scale, looping and a treadmill
  ground so locomotion can be judged in place.
- Skeleton overlay, grip markers, live blade trajectory, blade segment and a
  target capsule for hitbox checking.
- Live grip error, blade length and attack-time readout.

## Optional media

Drop files here (they are included in the static build automatically):

```text
public/assets/cutscenes/intro.mp4
public/assets/cutscenes/ending.mp4
public/assets/audio/menu.mp3
public/assets/audio/battle.mp3
public/assets/audio/boss.mp3
public/assets/audio/ending.mp3
```

When a cutscene file is absent or cannot be decoded, the game shows a short
fade and continues. When a music file is absent, a procedural track for that
mood is generated instead. Sound effects are always procedural. Only use media
you have rights to use.

## Balance and configuration

Most tuning lives in:

- `src/config/gameConfig.ts` — player stats, attack data, enemy archetypes,
  difficulty presets, Combat Director, boss attacks/phases, camera, effects,
  asset paths.
- `src/world/terrain.ts` — deterministic terrain heightfield.
- `src/styles/main.css` — HUD and menu presentation.

The forest uses a fixed seed (`WORLD.seed`), so the arena layout is reproducible.

## Replacing the procedural Guts model

The gameplay layer talks to a `GutsRig` (a hierarchy of joint `Object3D`s),
two sword grip markers and a chest weapon socket. `Player` accepts a
`rigFactory` in its constructor and exposes `setExternalAnimationMixer(mixer)`:
once a mixer is attached, procedural joint posing is skipped and the supplied
`AnimationMixer` drives the skeleton. Damage is calculated from the live blade
markers, not from the mesh, so replacing the art does not require rewriting
combat.

The procedural builders are in `src/models/`. They use low-poly lofted forms,
curved armour shells, painted canvas textures and shared cached materials to
keep the retro style and draw-call count under control. The greatsword lives in
`WeaponModels.ts`; the reusable loft/ribbon/cape geometry helpers live in
`CharacterGeometry.ts`; canvas atlases are generated in `CharacterTextures.ts`;
the animation layers live in `src/animation/`.

## Performance notes

Optimisations present in the project:

- `InstancedMesh` for trees, rocks, shrubs, grass, leaves and branches.
- Shared geometry/material caches for enemy variants.
- Particle pools with fixed capacities.
- Spatial hash for crowd separation/neighbour queries and static obstacle
  queries for movement/camera collision.
- AI decision throttling based on distance; dead bodies stop AI/physics and
  settle after their fall animation.
- Fixed simulation step with delta clamping, pooled temporary vectors in hot
  paths and a depth of 4 dynamic torch lights.
- Internal low-resolution render target (default 640×360) upscaled with nearest
  filtering, and a single full-screen post shader for dithering, grain,
  vignette, scanlines and palette quantisation.

Measured during development: **60.3 FPS** in Chrome headless (ANGLE / D3D11,
AMD Radeon 760M) at a 1280×720 window with the default 640×360 internal
resolution, a 14-enemy mixed crowd, full Guts rig, foot IK, two-hand arm IK and
blade-trail sampling active. Performance varies by hardware and by the chosen
resolution/effect settings; the target is 60 FPS on a typical modern desktop.

## Project structure

```text
src/
  main.ts
  config/gameConfig.ts
  core/Game.ts, Renderer.ts, InputManager.ts, RunStats.ts
  camera/ThirdPersonCamera.ts
  world/World.ts, terrain.ts
  models/GutsModel.ts, WeaponModels.ts, CharacterGeometry.ts, CharacterTextures.ts,
    EnemyModel.ts, SamsonModel.ts
  animation/GutsAnimator.ts, TwoBoneIK.ts
  debug/AnimationLab.ts
  entities/Player.ts, Enemy.ts, Samson.ts
  combat/CombatDirector.ts, types.ts
  ai (state logic lives inside Enemy.ts and Samson.ts)
  effects/EffectsManager.ts, ParticlePool.ts, SwordTrail.ts, BlobShadow.ts
  audio/AudioManager.ts
  ui/UIManager.ts, CutscenePlayer.ts
  utils (math, RNG, geometry, materials, spatial hash)
  styles/main.css
public/assets/... (optional drop-in media)
```

## Credits

Fan tribute to *Berserk* (1997) by Kentaro Miura. All original characters and
setting belong to their respective rights holders. This project contains no
copied anime footage, music or other media. All geometry, textures and audio in
this repository are generated procedurally at runtime.
