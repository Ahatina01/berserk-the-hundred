import './styles/main.css';
import { Game } from './core/Game';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;

if (!canvas) {
  throw new Error('Game canvas not found');
}

const game = new Game(canvas);

// Useful for manual debugging from the browser console.
(window as unknown as { game?: Game }).game = game;
