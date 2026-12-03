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
  // Checkpoints only count on the asphalt: cutting across the grass
  // cannot bank them, and a lap only counts the same way.
  if (!car.offTrack) {
    // Checkpoints, in order, since the last start-line crossing.
    for (let i = 0; i < CHECKPOINTS.length; i += 1) {
      if (!car.checkpoints[i] && s >= CHECKPOINTS[i] - 40 && s < CHECKPOINTS[i] + 120) {
        car.checkpoints[i] = true;
      }
    }
  }
  // Start-line crossing: the track distance wrapped from near LENGTH to
  // near 0 while moving forward. `progress` below uses the lap count, so
  // detect the wrap from the previous distance stored on the car.
  const prev = car._prevS ?? s;
  car._prevS = s;
  if (prev > LENGTH - 60 && s < 60) {
    if (!car.offTrack && car.checkpoints.every(Boolean)) {
      car.lap += 1;
      const lapTime = now - car.lapStart;
      car.lapTimes.push(lapTime);
      car.lapStart = now;
      car.checkpoints = [false, false, false];
      if (car.lap >= TOTAL_LAPS) {
        car.finished = true;
        car.finishTime = now; // absolute timestamp; total = finishTime - goAt
      }
    } else {
      // Crossed the line without the checkpoints: no lap, keep going.
      car.checkpoints = [false, false, false];
    }
  }
  car.progress = car.lap * LENGTH + s;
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

/** Format seconds as M:SS.mmm. */
export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}
