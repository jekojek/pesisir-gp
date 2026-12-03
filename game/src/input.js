// Keyboard + mouse. Arrow keys and WASD drive; Enter or a click starts;
// R restarts, P pauses, M mutes. The same object feeds the human car and
// the menus, so a mouse-only player can still start a race.
//
// Two rules that bit the game before: a held key must not re-trigger a
// menu action (key repeat), and releasing one of two keys for the same
// direction must not cancel the other one still held. So the driving
// state is derived from the set of physically held codes, not from
// individual keydown/keyup events.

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
  const held = new Set(); // physical key codes currently held down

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

  function refresh() {
    keys.left = held.has('ArrowLeft') || held.has('KeyA');
    keys.right = held.has('ArrowRight') || held.has('KeyD');
    keys.up = held.has('ArrowUp') || held.has('KeyW');
    keys.down = held.has('ArrowDown') || held.has('KeyS');
  }

  function onKeyDown(event) {
    if (event.repeat) return; // a held key fires once, not on every repeat
    held.add(event.code);
    refresh();
    if (['Enter', 'Space', 'KeyR', 'KeyP', 'KeyM', 'Escape'].includes(event.code)) {
      pressed.add(event.code);
      event.preventDefault();
    }
    if (KEYMAP[event.code]) event.preventDefault();
  }
  function onKeyUp(event) {
    held.delete(event.code);
    refresh();
  }
  function onBlur() {
    // Alt-tabbing away must not leave a key stuck down.
    held.clear();
    pressed.clear();
    clicked = false;
    refresh();
  }
  function onMouseDown(event) {
    const rect = canvas.getBoundingClientRect();
    clickX = (event.clientX - rect.left) * (canvas.width / rect.width);
    clickY = (event.clientY - rect.top) * (canvas.height / rect.height);
    clicked = true;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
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
