import './styles/main.css';
import { Game } from './core/Game';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;

if (!canvas) {
  throw new Error('Game canvas not found');
}

const debugMode = new URLSearchParams(window.location.search).get('debug');

if (debugMode === 'animation') {
  void import('./debug/AnimationLab').then((module) => module.startAnimationLab(canvas));
} else {
  const game = new Game(canvas);

  // Useful for manual debugging from the browser console.
  (window as unknown as { game?: Game }).game = game;
}
