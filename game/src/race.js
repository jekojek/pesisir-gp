// The race itself: 3 laps, 4 cars, checkpoints that stop shortcut laps,
// positions from total progress, lap times, and the results table.
//
// A lap counts only when the car crosses the start line after passing all
// three checkpoints (quarter, half, three-quarter lap) since the last
// crossing. Cutting across the grass cannot bank a lap.

import { CHECKPOINTS, LENGTH, gridSlot, indexAt } from './track.js';
import { aiInput, humanInput, stepCar } from './car.js';

/**
 * One fixed step for the whole field. `playerKeys` is the human key state
 * (or null when the player is autopiloted, as in a screenshot scene).
 * Returns fx events [{ kind, x, y, angle }] for skid marks and smoke.
 * The same function drives the live game and the staged screenshots, so a
 * screenshot always shows what a real race looks like.
 */
export function stepRace(race, playerKeys, dt, now, random, onFx) {
  const player = race.cars[0];
  const inputs = race.cars.map((car, i) =>
    i === 0
      ? playerKeys
        ? humanInput(playerKeys)
        : aiInput(car, player.progress, dt)
      : aiInput(car, player.progress, dt),
  );
  for (let i = 0; i < race.cars.length; i += 1) {
    const car = race.cars[i];
    if (car.finished) continue;
    const fx = stepCar(car, inputs[i], dt, race.cars, random);
    if (onFx) for (const e of fx) onFx(e);
    updateLap(car, now);
  }
  return inputs;
}


export const TOTAL_LAPS = 3;
export const COUNTDOWN_SECONDS = 3;

export function createRace(cars, now) {
  cars.forEach((car, i) => {
    const slot = gridSlot(i);
    car.x = slot.x;
    car.y = slot.y;
    car.angle = slot.angle;
    car.trackDistance = slot.s;
    car.trackIndex = indexAt(slot.s);
    car.speed = 0;
    car.slip = 0;
    car.reversing = false;
    car._prevS = slot.s;
    car._unwrapped = slot.s; // signed distance driven, never wraps
    car._lapBase = 0; // unwrapped progress at the start of the current lap
    car.lap = 0;
    car.progress = 0;
    car.checkpoints = [false, false, false];
    car.finished = false;
    car.finishTime = null;
    car.lapTimes = [];
    car.lapStart = now + COUNTDOWN_SECONDS; // the clock starts at the green light
  });
  return {
    cars,
    startedAt: now,
    goAt: now + COUNTDOWN_SECONDS,
    countdownEndsAt: now + COUNTDOWN_SECONDS,
    running: false,
    over: false,
    winner: null,
    results: [],
  };
}

/** Update lap/checkpoint state for one car from its track distance. */
export function updateLap(car, now) {
  if (car.finished) return;
  const s = car.trackDistance;
  // Signed, unwrapped progress: the change in station since the last
  // step, corrected for the start/finish wrap. Reversing across the
  // line drives it DOWN instead of jumping it almost a lap forward,
  // so the standings can never put a reversing car first.
  const prev = car._prevS ?? s;
  car._prevS = s;
  let delta = s - prev;
  if (delta > LENGTH / 2) delta -= LENGTH;
  if (delta < -LENGTH / 2) delta += LENGTH;
  car._unwrapped = (car._unwrapped ?? prev) + delta;
  car._lapBase = car._lapBase ?? 0;
  car.progress = car._unwrapped;
  // Checkpoints, in order, since the last start-line crossing: only the
  // NEXT one can be banked, and only on the asphalt. Driving the track
  // backwards banks nothing (the 75% gate is not the next one), and
  // cutting across the grass cannot bank a lap either.
  const next = car.checkpoints.findIndex((c) => !c);
  if (next !== -1 && !car.offTrack) {
    const cp = CHECKPOINTS[next];
    if (s >= cp - 40 && s < cp + 120) car.checkpoints[next] = true;
  }
  // A full lap forward from the lap base: the car crossed the line
  // heading forward. With all three checkpoints it banks the lap; with
  // any missing it crossed by a shortcut, so no lap — but the base
  // still moves on, or the same crossing would count twice.
  if (car._unwrapped - car._lapBase >= LENGTH) {
    // A lap banks on the checkpoints alone. They are the anti-shortcut
    // rule (each one needs the car on the asphalt), so a car that drove
    // the whole lap with all three banked keeps it even if it clips the
    // grass for one step exactly on the line.
    if (car.checkpoints.every(Boolean)) {
      car.lap += 1;
      const lapTime = now - car.lapStart;
      car.lapTimes.push(lapTime);
      car.lapStart = now;
      if (car.lap >= TOTAL_LAPS) {
        car.finished = true;
        car.finishTime = now; // absolute timestamp; total = finishTime - goAt
      }
    }
    car.checkpoints = [false, false, false];
    car._lapBase += LENGTH;
  } else if (car._unwrapped - car._lapBase < 0) {
    // Reversed back across the line: move the base back too, so the
    // next forward crossing is a full lap away again.
    car._lapBase -= LENGTH;
  }
}

/** Cars sorted by progress, best first. Returns [{ car, position }]. */
export function positions(cars) {
  const sorted = [...cars].sort((a, b) => b.progress - a.progress);
  return sorted.map((car, i) => ({ car, position: i + 1 }));
}

export function positionOf(car, cars) {
  return positions(cars).find((p) => p.car === car).position;
}

/** The race is over when every car finished, or the player finished. */
export function raceOver(race) {
  return race.cars.every((c) => c.finished) || race.cars[0].finished;
}

/** Results table: position, name, total time, best lap. */
export function buildResults(race, now) {
  const rows = race.cars.map((car) => {
    const total = car.finished ? car.finishTime - race.goAt : null;
    const best = car.lapTimes.length ? Math.min(...car.lapTimes) : null;
    return { car, total, best, progress: car.progress };
  });
  rows.sort((a, b) => {
    if (a.total !== null && b.total !== null) return a.total - b.total;
    if (a.total !== null) return -1;
    if (b.total !== null) return 1;
    return b.progress - a.progress;
  });
  return rows;
}

/** Format seconds as M:SS.mmm. Rounds to whole milliseconds first, so
 * 59.9998 s reads 1:00.000 and never 0:60.000. */
export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.---';
  const ms = Math.round(seconds * 1000);
  const m = Math.floor(ms / 60000);
  const s = (ms % 60000) / 1000;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}
