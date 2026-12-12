// Keyboard and mouse input. Keys step immediately (holding a key repeats
// through the browser's own key repeat); clicking a maze cell queues a
// walk along the shortest open route. Buttons in the rail mirror the
// shortcut keys so the whole game is playable with either device.

import { DIRS } from './maze.js';
import { BUTTONS, cellAtPoint } from './render.js';

const KEY_DIRS = {
  ArrowUp: DIRS[0],
  KeyW: DIRS[0],
  ArrowRight: DIRS[1],
  KeyD: DIRS[1],
  ArrowDown: DIRS[2],
  KeyS: DIRS[2],
  ArrowLeft: DIRS[3],
  KeyA: DIRS[3],
};

/**
 * Wire input to callbacks: onMove(dir), onWalk(cell), onAction(id) where id
 * is new | replay | pause | help. `toStage` converts client pixels to the
 * 1280x800 stage coordinates the renderer uses.
 */
export function attachInput(canvas, world, toStage, handlers) {
  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const dir = KEY_DIRS[event.code];
    if (dir) {
      event.preventDefault();
      handlers.onMove(dir);
      return;
    }
    if (event.code === 'KeyN') handlers.onAction('new');
    else if (event.code === 'KeyR') handlers.onAction('replay');
    else if (event.code === 'KeyP' || event.code === 'Escape') handlers.onAction('pause');
    else if (event.code === 'KeyH') handlers.onAction('help');
  });

  canvas.addEventListener('pointerdown', (event) => {
    const point = toStage(event.clientX, event.clientY);
    for (const button of BUTTONS) {
      if (point.x >= button.x && point.x <= button.x + button.w
        && point.y >= button.y && point.y <= button.y + button.h) {
        handlers.onAction(button.id);
        return;
      }
    }
    const cell = cellAtPoint(world, point.x, point.y);
    if (cell >= 0) handlers.onWalk(cell);
  });
}
