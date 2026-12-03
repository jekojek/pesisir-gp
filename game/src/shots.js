// The screenshot scenes behind ?shot=start|play|corner|end. Each one plays
// the real race forward from the grid for a fixed time, with the player
// autopiloted by the same AI that drives the rivals, so the frame is what
// a real race looks like — and the same seed always gives the same frame.

import { DRIVERS, createCar } from './car.js';
import { LENGTH } from './track.js';
import { buildResults, createRace, stepRace } from './race.js';
import { SCREEN_COUNTDOWN, SCREEN_RACE, SCREEN_RESULTS } from './render.js';

const STEP = 1 / 60;

function freshRace(seed) {
  const cars = DRIVERS.map((d, i) => {
    const car = createCar(d);
    car.aiOffset = d.aiOffset;
    return car;
  });
  return { race: createRace(cars, 0), seed };
}

/** Step the race from t=0 to t=end (seconds), autopiloting everyone. */
function simulate(race, end, random, onFx, onStep) {
  for (let t = 0; t < end; t += STEP) {
    if (t >= race.goAt) stepRace(race, null, STEP, t, random, onFx);
    if (onStep) onStep(STEP);
  }
}

export function stageShot(name, seed, onFx, onStep) {
  // A tiny seeded source for the fx dice, so smoke is deterministic too.
  let a = (seed >>> 0) || 1;
  const rand = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const { race } = freshRace(seed);

  if (name === 'start') {
    // On the grid, one second from the green light: two lamps lit.
    return { screen: SCREEN_COUNTDOWN, race, time: 2.0, results: null };
  }

  if (name === 'play') {
    // Fourteen seconds of racing: the field spread through the S-curves.
    simulate(race, 17, rand, onFx, onStep);
    return { screen: SCREEN_RACE, race, time: 17, results: null };
  }

  if (name === 'corner') {
    // Run until the player reaches the hairpin (about a quarter of the
    // lap), where the braking and the drift show.
    const target = 0.28 * LENGTH;
    for (let t = 0; t < 120; t += STEP) {
      if (t >= race.goAt) stepRace(race, null, STEP, t, rand, onFx);
      if (onStep) onStep(STEP);
      if (race.cars[0].trackDistance > target && race.cars[0].lap === 0) {
        return { screen: SCREEN_RACE, race, time: t, results: null };
      }
    }
    return { screen: SCREEN_RACE, race, time: 120, results: null };
  }

  if (name === 'end') {
    // Run the whole race to the flag. The shot waits for every car to
    // finish (not just the player), so the results table has a total
    // time on every row.
    for (let t = 0; t < 300; t += STEP) {
      if (t >= race.goAt) stepRace(race, null, STEP, t, rand, onFx);
      if (onStep) onStep(STEP);
      if (race.cars.every((c) => c.finished)) {
        return { screen: SCREEN_RESULTS, race, time: t, results: buildResults(race, t) };
      }
    }
    return { screen: SCREEN_RESULTS, race, time: 300, results: buildResults(race, 300) };
  }

  throw new Error(`unknown shot: ${name}`);
}
