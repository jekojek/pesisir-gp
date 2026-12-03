// One car: arcade physics, a driver (human or AI), and its drawing.
//
// Steering sign, checked in the browser test: the angle is measured in
// screen coordinates (x east, y south, so a growing angle turns clockwise
// on screen). Pressing LEFT must turn the car counter-clockwise on screen,
// so a left input *decreases* the angle. Reversing flips the steering,
// like a real car.

import { CURVATURE, LENGTH, TRACK_WIDTH, indexAt, pointAt, trackPosition } from './track.js';

export const CAR_LENGTH = 26;
export const CAR_WIDTH = 14;
export const CAR_RADIUS = 13;

// The field: the player plus three rivals, each with its own colour,
// skill, line through the corners — and body shape, so the cars are told
// apart by silhouette, not just by paint.
export const DRIVERS = [
  { name: 'YOU', color: '#ff7a1a', accent: '#ffffff', isPlayer: true, skill: 0.8, aiOffset: 0, shape: 'standard' },
  { name: 'SARI', color: '#14b8a6', accent: '#0f766e', skill: 0.66, aiOffset: -8, shape: 'long' },
  { name: 'BAYU', color: '#e0218a', accent: '#9d174d', skill: 0.72, aiOffset: 8, shape: 'wing' },
  { name: 'RIZKY', color: '#2563eb', accent: '#1e40af', skill: 0.62, aiOffset: -4, shape: 'short' },
];

// Display speed: pixels per second * this factor reads as km/h.
export const KMH = 0.55;

const ACCEL = 400; // px/s^2 at full throttle
const BRAKE = 620; // px/s^2
const REVERSE_TOP = 150; // px/s backwards
const DRAG = 0.22; // 1/s, rolling drag
const MAX_TURN = 2.7; // rad/s at full lock, low speed
const OFFTRACK_DRAG = 1.9; // extra 1/s drag on sand/grass
const OFFTRACK_TOP = 170; // px/s cap off the asphalt

export function topSpeedOf(skill) {
  return 375 + skill * 22;
}

export function createCar(opts) {
  return {
    name: opts.name,
    color: opts.color,
    accent: opts.accent,
    isPlayer: !!opts.isPlayer,
    skill: opts.skill ?? 0.5, // 0..1: top speed, accel, cornering
    x: opts.x,
    y: opts.y,
    angle: opts.angle,
    speed: 0,
    slip: 0, // lateral slide, px/s (drifting)
    steer: 0, // smoothed steering, -1 (right) .. +1 (left)
    throttle: 0,
    braking: false,
    drifting: false,
    offTrack: false,
    trackIndex: 0,
    trackDistance: 0,
    progress: 0, // laps * LENGTH + s, for positions
    lap: 0,
    checkpoints: [false, false, false],
    finished: false,
    finishTime: null,
    lapTimes: [],
    lapStart: 0,
    aiOffset: opts.aiOffset ?? 0, // lateral offset from the racing line
    shape: opts.shape ?? 'standard', // body silhouette (visual only)
    reversing: false, // latched spin recovery: reverse until facing the track
  };
}

/** Human input for one frame: { left, right, up, down } booleans. */
export function humanInput(keys) {
  return {
    steer: (keys.left ? 1 : 0) - (keys.right ? 1 : 0),
    throttle: keys.up ? 1 : 0,
    brake: keys.down ? true : false,
  };
}

/**
 * AI driver: aim at a point ahead on the racing line, brake for the corner
 * coming up. The target speed comes from the curvature ahead, so braking
 * early into a corner is faster than braking late — the same rule a human
 * learns. `playerProgress` rubber-bands the field so the race stays close.
 */
export function aiInput(car, playerProgress, dt) {
  const top = topSpeedOf(car.skill);
  // Off the asphalt, rejoin first: aim at a point ahead of the car's own
  // position on the centreline, not at the racing look-ahead — aiming
  // far ahead while off the road makes the car orbit the target forever.
  // But not too close either: between the hairpin's two legs a near
  // target flips sides and the car circles the infield. 120 px ahead is
  // far enough to give a steady direction back to the road.
  const lookAhead = car.offTrack ? 120 : Math.max(90, car.speed * 0.6);
  const ahead = pointAt(car.trackDistance + lookAhead);
  // Slowest corner in the look-ahead window sets the target speed. The
  // scan reaches further than the steering target, so the car brakes
  // early for a corner it cannot see yet at full speed (the S-curves
  // punish a late brake). The constant is tuned so the target never asks
  // for more turn rate than the car can actually deliver (the Lagoon
  // Loop is the test: too fast there and the car understeers wide off
  // the road).
  let worst = 0;
  const steps = 8;
  const scanAhead = lookAhead + 300;
  for (let i = 0; i < steps; i += 1) {
    const s = car.trackDistance + (scanAhead * i) / steps;
    worst = Math.max(worst, CURVATURE[indexAt(s)]);
  }
  let target = worst > 0.0001 ? Math.sqrt(550 / worst) : top;
  target = Math.min(top, target);
  // Rubber band: pull back when far ahead, push when far behind.
  const gap = playerProgress - car.progress;
  if (gap > 260) target *= 1.12;
  else if (gap < -260) target *= 0.88;

  // Steer toward the look-ahead point, with this car's lateral offset.
  // The gain is deliberately moderate: a hard gain makes the car
  // overcorrect and swing from one edge of the road to the other.
  const nx = Math.cos(ahead.angle + Math.PI / 2);
  const ny = Math.sin(ahead.angle + Math.PI / 2);
  const tx = ahead.x + nx * car.aiOffset;
  const ty = ahead.y + ny * car.aiOffset;
  const want = Math.atan2(ty - car.y, tx - car.x);
  let diff = want - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;

  // Spun around or facing the wrong way (a shove, a bad corner): reverse
  // out of it. The test is the car's heading against the TRACK direction
  // at its own position — not against the moving target point, which can
  // sit behind a car that is merely off the road and make it reverse
  // away from the track instead of rejoining it. The recovery LATCHES:
  // once it starts, it keeps reversing until the nose is within ~0.9 rad
  // of the track direction, or the car flickers between reversing and
  // driving forward and parks itself in the grass. Reversing flips the
  // steering sense, so the steer sign is the opposite of the normal one
  // — the nose swings toward the track direction.
  const here = pointAt(car.trackDistance);
  let dirDiff = here.angle - car.angle;
  while (dirDiff > Math.PI) dirDiff -= 2 * Math.PI;
  while (dirDiff < -Math.PI) dirDiff += 2 * Math.PI;
  if (Math.abs(dirDiff) > 2.2) car.reversing = true;
  if (Math.abs(dirDiff) < 0.9) car.reversing = false;
  if (car.reversing) {
    return {
      steer: Math.max(-1, Math.min(1, dirDiff * 1.6)),
      throttle: 0,
      brake: true,
    };
  }

  const steer = Math.max(-1, Math.min(1, -diff * 1.6));
  return {
    steer,
    throttle: car.speed < target ? 1 : 0,
    brake: car.speed > target + 18,
  };
}

/**
 * One physics step. Returns fx events for the caller to draw:
 * [{ kind: 'skid'|'smoke', x, y, angle }].
 */
export function stepCar(car, input, dt, others, random = Math.random) {
  const fx = [];
  const top = topSpeedOf(car.skill);

  // Smooth the steering so the wheel does not snap.
  const steerTarget = Math.max(-1, Math.min(1, input.steer));
  car.steer += (steerTarget - car.steer) * Math.min(1, dt * 10);
  car.throttle = input.throttle;
  car.braking = input.brake;

  // Longitudinal: throttle, brake/reverse, drag.
  if (input.throttle > 0) car.speed += ACCEL * (0.85 + car.skill * 0.3) * dt;
  if (input.brake) {
    if (car.speed > 12) car.speed -= BRAKE * dt;
    else car.speed -= ACCEL * 0.55 * dt; // reverse
  }
  car.speed -= car.speed * DRAG * dt;
  if (car.speed > top) car.speed = top;
  if (car.speed < -REVERSE_TOP) car.speed = -REVERSE_TOP;

  // Off the asphalt: heavy drag and a low speed cap (from last step's
  // off-track check; the new check runs after this step's move).
  if (car.offTrack) {
    car.speed -= car.speed * OFFTRACK_DRAG * dt;
    if (car.speed > OFFTRACK_TOP) car.speed = OFFTRACK_TOP;
  }

  // Steering: turn rate grows with speed, then falls off near the top so
  // the car stays drivable at full speed. Reversing flips the steering.
  const speedRatio = Math.min(1, Math.abs(car.speed) / top);
  const grip = 0.55 + 0.45 * speedRatio;
  let turn = car.steer * MAX_TURN * grip * (1 - speedRatio * 0.3);
  if (car.speed < 0) turn = -turn;

  // Drift: hard steering at high speed slides the rear out. The car yaws
  // more than the grip allows, bleeds a little speed, and leaves marks.
  // The speed bar is high enough that the AI does not drift by accident
  // in the loop — a drifting car slides sideways and then overcorrects —
  // but low enough that a fast corner still kicks the tail out.
  car.drifting = Math.abs(car.steer) > 0.72 && Math.abs(car.speed) > top * 0.6;
  if (car.drifting) {
    turn *= 1.45;
    car.slip += car.steer * 180 * dt;
    car.speed -= Math.abs(car.speed) * 0.12 * dt;
  } else {
    car.slip *= Math.max(0, 1 - dt * 8);
  }
  car.angle -= turn * dt;

  // Move: forward along the heading, plus the sideways slide.
  const fx0 = Math.cos(car.angle);
  const fy0 = Math.sin(car.angle);
  const px = -fy0;
  const py = fx0;
  car.x += (fx0 * car.speed + px * car.slip) * dt;
  car.y += (fy0 * car.speed + py * car.slip) * dt;

  // Progress along the loop: the car's physical position on the
  // centreline (see trackPosition), so an inside-line car is not
  // under-counted and an outside-line car is not over-counted. The
  // off-track check is the distance to the nearest point on the loop.
  const pos = trackPosition(car.x, car.y, car.trackDistance);
  car.trackDistance = pos.s;
  car.trackIndex = pos.index;
  car.offTrack = pos.distance > TRACK_WIDTH / 2 + 4;

  // Skid marks and smoke while drifting.
  if (car.drifting) {
    const bx = car.x - fx0 * 10;
    const by = car.y - fy0 * 10;
    fx.push({ kind: 'skid', x: bx, y: by, angle: car.angle });
    if (random() < 0.6) fx.push({ kind: 'smoke', x: bx, y: by });
  }

  // Gentle car-to-car push: circles that overlap separate, and the slower
  // car loses a little speed to the faster one. A finished car is a
  // ghost: it sits parked at the line, and it must not form a wall that
  // stops a rival from finishing behind it.
  for (const other of others) {
    if (other === car || other.finished) continue;
    const dx = car.x - other.x;
    const dy = car.y - other.y;
    const d = Math.hypot(dx, dy);
    const min = CAR_RADIUS * 2 - 2;
    if (d > 0.01 && d < min) {
      const push = (min - d) / 2;
      const ux = dx / d;
      const uy = dy / d;
      car.x += ux * push;
      car.y += uy * push;
      if (car.speed < other.speed) car.speed = Math.min(car.speed, other.speed * 0.92);
    }
  }
  return fx;
}

/** Speed in km/h for the speedometer. */
export function kmh(car) {
  return Math.round(Math.abs(car.speed) * KMH);
}

/** Draw one car, top-down: body, nose, cockpit, wing, turning front wheels. */
export function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Body dimensions by silhouette (visual only — collision still uses
  // CAR_RADIUS): long is a slim dart, wing is wide with a big rear wing,
  // short is stubby with a pointed nose.
  const shape = car.shape ?? 'standard';
  const len = CAR_LENGTH + (shape === 'long' ? 6 : shape === 'short' ? -4 : 0);
  const wid = CAR_WIDTH + (shape === 'long' ? -2 : shape === 'wing' ? 2 : 0);
  const hl = len / 2;
  const hw = wid / 2;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  roundRect(ctx, -hl + 2, -hw + 3, len, wid, 6);
  ctx.fill();
  // Wheels: front pair steers with the wheel. A left input turns the
  // chassis counter-clockwise, so the wheels rotate negative too.
  ctx.fillStyle = '#151515';
  const steerAngle = -car.steer * 0.42;
  for (const [wx, wy, front] of [
    [hl - 5, -hw - 1, true],
    [hl - 5, hw + 1, true],
    [-hl + 5, -hw - 1, false],
    [-hl + 5, hw + 1, false],
  ]) {
    ctx.save();
    ctx.translate(wx, wy);
    if (front) ctx.rotate(steerAngle);
    roundRect(ctx, -4.5, -2.2, 9, 4.4, 1.5);
    ctx.fill();
    ctx.restore();
  }
  // Body.
  ctx.fillStyle = car.color;
  roundRect(ctx, -hl, -hw, len, wid, 6);
  ctx.fill();
  // Nose: pointed on the short car, a plain cap on the rest.
  ctx.fillStyle = car.accent;
  if (shape === 'short') {
    ctx.beginPath();
    ctx.moveTo(hl - 4, -hw + 1);
    ctx.lineTo(hl + 3, 0);
    ctx.lineTo(hl - 4, hw - 1);
    ctx.closePath();
    ctx.fill();
  } else {
    roundRect(ctx, hl - 5, -hw + 1, 5, wid - 2, 2);
    ctx.fill();
  }
  // Rear wing: wide on the wing car, a plain bar on the rest.
  ctx.fillStyle = '#111';
  if (shape === 'wing') {
    roundRect(ctx, -hl - 1, -hw - 3, 3.5, wid + 6, 1.5);
  } else {
    roundRect(ctx, -hl - 1, -hw - 1, 3.5, wid + 2, 1.5);
  }
  ctx.fill();
  // Cockpit + driver helmet.
  ctx.fillStyle = '#1b2430';
  roundRect(ctx, -3, -4.5, 8, 9, 3.5);
  ctx.fill();
  ctx.fillStyle = car.accent;
  ctx.beginPath();
  ctx.arc(1.5, 0, 2.6, 0, Math.PI * 2);
  ctx.fill();
  // Centre stripe.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(-hl + 2, -1, 5, 2);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
