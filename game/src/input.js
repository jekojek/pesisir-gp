// Keyboard + mouse. Arrow keys and WASD drive; Enter or a click starts;
// R restarts, P pauses, M mutes. The same object feeds the human car and
// the menus, so a mouse-only player can still start a race.

export function createInput(canvas) {
  const keys = {
    left: false,
    right: false,
    up: false,
    down: false,
  };
  let clicked = false;
  let clickX = 0;
  let clickY = 0;
  const pressed = new Set(); // keys pressed since last read (edge-triggered)

  const KEYMAP = {
    ArrowLeft: 'left',
    KeyA: 'left',
    ArrowRight: 'right',
    KeyD: 'right',
    ArrowUp: 'up',
    KeyW: 'up',
    ArrowDown: 'down',
    KeyS: 'down',
  };

  function onKeyDown(event) {
    const name = KEYMAP[event.code];
    if (name) {
      keys[name] = true;
      event.preventDefault();
    }
    if (['Enter', 'Space', 'KeyR', 'KeyP', 'KeyM', 'Escape'].includes(event.code)) {
      pressed.add(event.code);
      event.preventDefault();
    }
  }
  function onKeyUp(event) {
    const name = KEYMAP[event.code];
    if (name) keys[name] = false;
  }
  function onMouseDown(event) {
    const rect = canvas.getBoundingClientRect();
    clickX = (event.clientX - rect.left) * (canvas.width / rect.width);
    clickY = (event.clientY - rect.top) * (canvas.height / rect.height);
    clicked = true;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('mousedown', onMouseDown);

  return {
    keys,
    /** True once for a key pressed since the last call. */
    wasPressed(code) {
      if (pressed.has(code)) {
        pressed.delete(code);
        return true;
      }
      return false;
    },
    /** True once for a mouse click since the last call; gives canvas coords. */
    takeClick() {
      if (!clicked) return null;
      clicked = false;
      return { x: clickX, y: clickY };
    },
  };
}
