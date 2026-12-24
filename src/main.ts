import './ui/fonts.css';
import './ui/styles.css';
import { Game } from './core/game';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const ui = document.querySelector<HTMLElement>('#ui')!;
try {
  const game = new Game(canvas, ui);
  game.start();
  Object.assign(window, { goldenHeart: game });
} catch (error) {
  console.error(error);
  ui.innerHTML = '<div class="sheet"><div class="card"><h2>The engine won’t turn over</h2><p>Golden Heart needs WebGL 2 to draw the valley. Try a current version of Chrome, Edge, Firefox or Safari with graphics acceleration turned on.</p></div></div>';
}

// Lets phones install the game and play it offline. The single-file build has nothing to register.
if (import.meta.env.MODE === 'production' && 'serviceWorker' in navigator) {
  addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').then((r) => r.update()).catch(() => { /* Still playable online. */ }); });
}
