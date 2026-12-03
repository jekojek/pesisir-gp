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
// The race clock: seconds since the current race was created. It only
// advances while the race runs (countdown or racing), so pausing freezes
// the race, its clock and its lap times — the wall clock never does.
let simTime = 0;
let acc = 0; // leftover frame time, carried into the next fixed step
let pausedFrom = null; // screen the game was paused from (countdown/race)
let finishWaitUntil = null; // simTime until rivals may finish after the player

function newRace() {
  const cars = DRIVERS.map((d) => createCar(d));
  race = createRace(cars, 0);
  results = null;
  playerLap = 0;
  lastBeep = null;
  simTime = 0;
  acc = 0;
  pausedFrom = null;
  finishWaitUntil = null;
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
  }, (dt) => renderer.age(dt));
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
  function showResults(player) {
    results = buildResults(race, simTime);
    screen = SCREEN_RESULTS;
    const playerRow = results.find((r) => r.car === player);
    if (playerRow && playerRow.total !== null && (best === null || playerRow.total < best)) {
      best = playerRow.total;
      saveBest(best);
    }
    setStatus('Race over.');
  }

  function frame() {
    const t = now();
    const frameTime = Math.min(MAX_FRAME, t - last);
    last = t;
    // A click is consumed once per frame, here and nowhere else: a click
    // made while racing must not sit queued and resume the game later.
    const click = input.takeClick();

    // Edge-triggered keys.
    if (input.wasPressed('KeyM')) audio.setMuted(!audio.isMuted());
    if (screen === SCREEN_TITLE) {
      if (input.wasPressed('Enter') || input.wasPressed('Space') || click) {
        audio.unlock();
        newRace();
        setStatus('Race started. Good luck!');
      }
    } else if (screen === SCREEN_RESULTS) {
      if (input.wasPressed('KeyR') || input.wasPressed('Enter') || click) {
        newRace();
      }
    } else if (screen === SCREEN_PAUSED) {
      // Resume to the screen the game was paused from: pausing during
      // the countdown must not skip the start.
      if (input.wasPressed('KeyP') || click) screen = pausedFrom ?? SCREEN_RACE;
      if (input.wasPressed('KeyR')) newRace();
    } else {
      if (input.wasPressed('KeyP') || input.wasPressed('Escape')) {
        pausedFrom = screen;
        screen = SCREEN_PAUSED;
      }
      if (input.wasPressed('KeyR')) newRace();
    }

    if (race && (screen === SCREEN_COUNTDOWN || screen === SCREEN_RACE)) {
      // Fixed-step simulation on the race clock: exact 1/60 s steps,
      // the leftover carried over, and the clock advanced once per step.
      // The clock does not run while paused, so a pause charges no time.
      acc += frameTime;
      while (acc >= STEP) {
        acc -= STEP;
        // Countdown beeps, one per light.
        const left = race.goAt - simTime;
        const whole = Math.ceil(left);
        if (screen === SCREEN_COUNTDOWN && whole !== lastBeep && whole >= 1 && whole <= 3) {
          audio.beep(440, 0.14);
          lastBeep = whole;
        }
        if (simTime >= race.goAt && screen === SCREEN_COUNTDOWN) {
          screen = SCREEN_RACE;
          audio.beep(880, 0.3);
        }
        if (screen === SCREEN_RACE) {
          stepRace(race, input.keys, STEP, simTime, random, (e) => {
            if (e.kind === 'skid') renderer.addSkid(e.x, e.y, e.angle);
            else renderer.addSmoke(e.x, e.y);
          });
          renderer.age(STEP);
        }
        simTime += STEP;
      }
      if (screen === SCREEN_RACE) {
        const player = race.cars[0];
        if (player.lap > playerLap) {
          playerLap = player.lap;
          audio.chime();
          setStatus(`Lap ${player.lap + 1} of 3.`);
        }
        audio.update(player.finished ? 0 : Math.abs(player.speed) / 400, player.drifting, true);
        if (raceOver(race)) {
          const allDone = race.cars.every((c) => c.finished);
          if (player.finished && !allDone && finishWaitUntil === null) {
            // The player is home; let the rivals finish (up to 5 s) so
            // the results table has a total time for everyone.
            finishWaitUntil = simTime + 5;
          }
          if (allDone || finishWaitUntil === null || simTime >= finishWaitUntil) {
            showResults(player);
          }
        }
      }
    }

    // No engine hum outside a race: without this, the last gain set
    // while racing keeps playing over the results and pause screens.
    if (screen !== SCREEN_RACE) audio.update(0, false, false);

    renderer.draw({ screen, race: race ?? placeholderRace(), time: race ? simTime : t, results, best, muted: audio.isMuted() });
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
