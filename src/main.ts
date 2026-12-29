import { Game } from './game/Game';
const app = document.getElementById('app')!;
const game = new Game(app);
function loop() {
  requestAnimationFrame(loop);
  game.update();
  game.render();
}
loop();
