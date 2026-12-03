// Boot and the one loop: input is read every frame, the race advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between five screens:
// title, countdown, race, results and paused.
//
// ?seed=N fixes the fx dice. ?shot=start|play|corner|end (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.

import { createRandom } from './random.js';
import { DRIVERS, createCar } from './car.js';
import { buildResults, createRace, raceOver, stepRace } from './race.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_COUNTDOWN, SCREEN_PAUSED, SCREEN_RACE, SCREEN_RESULTS, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

const STEP = 1 / 60;
const MAX_FRAME = 0.25;
const BEST_KEY = 'pesisir-gp-best';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const input = createInput(canvas);
const audio = createAudio();
const renderer = createRenderer(canvas);
const random = createRandom(seed);

function readBest() {
  try {
    return Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '') || null;
  } catch {
    return null;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best time lasts this visit only.
  }
}

let best = readBest();
let screen = SCREEN_TITLE;
let race = null;
let results = null;
let playerLap = 0;
let lastBeep = null;

function newRace(now) {
  const cars = DRIVERS.map((d) => createCar(d));
  race = createRace(cars, now);
  results = null;
  playerLap = 0;
  lastBeep = null;
  screen = SCREEN_COUNTDOWN;
}

function now() {
  return performance.now() / 1000;
}

function setStatus(text) {
  status.textContent = text;
}

function runShot(name) {
  const scene = stageShot(name, seed, (e) => {
    if (e.kind === 'skid') renderer.addSkid(e.x, e.y, e.angle);
    else renderer.addSmoke(e.x, e.y);
  });
  screen = scene.screen;
  race = scene.race;
  results = scene.results;
  let painted = 0;
  function paint() {
    renderer.draw({ screen, race, time: scene.time, results, best, muted: audio.isMuted() });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

// Test hook: the live game state, for the automated checks.
window.__game = {
  get screen() {
    return screen;
  },
  get race() {
    return race;
  },
  get player() {
    return race ? race.cars[0] : null;
  },
};

if (shot) {
  runShot(shot);
} else {
  let last = now();
  function frame() {
    const t = now();
    let frameTime = Math.min(MAX_FRAME, t - last);
    last = t;

    // Edge-triggered keys.
    if (input.wasPressed('KeyM')) audio.setMuted(!audio.isMuted());
    if (screen === SCREEN_TITLE) {
      if (input.wasPressed('Enter') || input.wasPressed('Space') || input.takeClick()) {
        audio.unlock();
        newRace(t);
        setStatus('Race started. Good luck!');
      }
    } else if (screen === SCREEN_RESULTS) {
      if (input.wasPressed('KeyR') || input.wasPressed('Enter') || input.takeClick()) {
        newRace(t);
      }
    } else if (screen === SCREEN_PAUSED) {
      if (input.wasPressed('KeyP') || input.takeClick()) screen = SCREEN_RACE;
      if (input.wasPressed('KeyR')) newRace(t);
    } else {
      if (input.wasPressed('KeyP')) screen = SCREEN_PAUSED;
      if (input.wasPressed('KeyR')) newRace(t);
      if (input.wasPressed('Escape')) screen = SCREEN_PAUSED;
    }

    if (race && (screen === SCREEN_COUNTDOWN || screen === SCREEN_RACE)) {
      // Countdown beeps, one per light.
      const left = race.goAt - t;
      const whole = Math.ceil(left);
      if (screen === SCREEN_COUNTDOWN && whole !== lastBeep && whole >= 1 && whole <= 3) {
        audio.beep(440, 0.14);
        lastBeep = whole;
      }
      if (t >= race.goAt && screen === SCREEN_COUNTDOWN) {
        screen = SCREEN_RACE;
        audio.beep(880, 0.3);
      }
      if (screen === SCREEN_RACE) {
        while (frameTime > 0) {
          const dt = Math.min(STEP, frameTime);
          stepRace(race, input.keys, dt, t, random, (e) => {
            if (e.kind === 'skid') renderer.addSkid(e.x, e.y, e.angle);
            else renderer.addSmoke(e.x, e.y);
          });
          frameTime -= dt;
        }
        const player = race.cars[0];
        if (player.lap > playerLap) {
          playerLap = player.lap;
          audio.chime();
          setStatus(`Lap ${player.lap + 1} of 3.`);
        }
        audio.update(Math.abs(player.speed) / 400, player.drifting, true);
        if (raceOver(race)) {
          results = buildResults(race, t);
          screen = SCREEN_RESULTS;
          const playerRow = results.find((r) => r.car === player);
          if (playerRow && playerRow.total !== null && (best === null || playerRow.total < best)) {
            best = playerRow.total;
            saveBest(best);
          }
          setStatus('Race over.');
        }
      }
    }

    renderer.draw({ screen, race: race ?? placeholderRace(), time: t, results, best, muted: audio.isMuted() });
    requestAnimationFrame(frame);
  }

  // Before the first race the renderer still needs cars on the grid.
  let placeholder = null;
  function placeholderRace() {
    if (!placeholder) {
      const cars = DRIVERS.map((d) => createCar(d));
      placeholder = createRace(cars, 0);
    }
    return placeholder;
  }

  requestAnimationFrame(frame);
}
