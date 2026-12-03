// The circuit: one closed loop through the coastal park, sampled as a dense
// polyline with a Catmull-Rom spline so the road is smooth and the cars, the
// AI line and the lap logic all share the same geometry.
//
// The shape is the point of the track: a beach straight along the south, a
// tight hairpin at the east end, a fast S over the north straight, and a
// near-full circle — the Lagoon Loop — around the lagoon at the west end.
// The start/finish line sits on the beach straight, under the gantry.

export const WORLD = { width: 1280, height: 720 };
export const TRACK_WIDTH = 66;
export const KERB_WIDTH = 9;

// Control points, in driving order (y grows downwards on screen).
// The loop exit flows onto the beach straight: from the loop's south
// point it sweeps down and merges onto the straight heading east —
// no point reverses direction, so the spline stays smooth (an earlier
// west U-turn kinked the spline at the start line and confused the AI).
const CONTROL = [
  [420, 610], // start straight (start line sits near here)
  [500, 608],
  [850, 600],
  [1050, 578], // run down to the hairpin
  [1135, 498], // hairpin east
  [1105, 380],
  [1062, 222], // east straight, climbing north
  [950, 142],
  [762, 116], // north straight, first crest
  [602, 166], // the S dips south
  [432, 116],
  [310, 130], // run into the Lagoon Loop
  [175, 210], // loop north
  [80, 330], // loop west
  [150, 455], // loop south
  [230, 505], // sweeping down to the beach straight
  [300, 555],
  [360, 595],
];

const SAMPLES_PER_SEGMENT = 24;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildPoints() {
  const n = CONTROL.length;
  const points = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let j = 0; j < SAMPLES_PER_SEGMENT; j += 1) {
      points.push(catmullRom(p0, p1, p2, p3, j / SAMPLES_PER_SEGMENT));
    }
  }
  return points;
}

export const POINTS = buildPoints();

// Cumulative distance along the loop; LENGTH is one lap in pixels.
export const CUMULATIVE = [0];
for (let i = 1; i <= POINTS.length; i += 1) {
  const a = POINTS[i - 1];
  const b = POINTS[i % POINTS.length];
  CUMULATIVE.push(CUMULATIVE[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
}
export const LENGTH = CUMULATIVE[POINTS.length];

// Direction (radians, screen coords: +x east, +y south) at each sample.
export const ANGLES = POINTS.map((p, i) => {
  const q = POINTS[(i + 1) % POINTS.length];
  return Math.atan2(q[1] - p[1], q[0] - p[0]);
});

// Curvature (1/px) at each sample, from the turn between neighbours.
export const CURVATURE = POINTS.map((p, i) => {
  const a0 = ANGLES[(i - 1 + POINTS.length) % POINTS.length];
  const a1 = ANGLES[(i + 1) % POINTS.length];
  let d = a1 - a0;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  const ds = CUMULATIVE[(i + 1) % POINTS.length + 1] - CUMULATIVE[i];
  return Math.abs(d) / Math.max(ds, 1);
});

function wrapDistance(s) {
  let v = s % LENGTH;
  if (v < 0) v += LENGTH;
  return v;
}

/** Index of the sample at distance s along the loop. */
export function indexAt(s) {
  const d = wrapDistance(s);
  let lo = 0;
  let hi = CUMULATIVE.length - 1;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (CUMULATIVE[mid] <= d) lo = mid;
    else hi = mid;
  }
  return lo % POINTS.length;
}

/** { x, y, angle } on the centreline at distance s along the loop. */
export function pointAt(s) {
  const i = indexAt(s);
  const d = wrapDistance(s);
  const span = CUMULATIVE[i + 1] - CUMULATIVE[i] || 1;
  const t = Math.min(1, Math.max(0, (d - CUMULATIVE[i]) / span));
  const a = POINTS[i];
  const b = POINTS[(i + 1) % POINTS.length];
  return {
    x: a[0] + (b[0] - a[0]) * t,
    y: a[1] + (b[1] - a[1]) * t,
    angle: ANGLES[i],
  };
}

/**
 * Advance a distance `s` along the loop by the car's own displacement
 * (dx, dy): project the move onto the track tangent at `s`. This is how
 * progress is tracked — it moves only as far as the car actually drove,
 * so it can never jump across the loop where two legs run close together
 * (the start straight and the sweeper approach are ~40 px apart, and a
 * nearest-point search snaps between them and loses laps).
 */
export function advanceS(dx, dy, s) {
  const p = pointAt(s);
  const ds = dx * Math.cos(p.angle) + dy * Math.sin(p.angle);
  return wrapDistance(s + ds);
}

/**
 * Nearest centreline sample to (x, y), searching a window around `hint`
 * (the caller's last index). Returns { index, distance, s }.
 * Only the distance is trusted for off-track checks; `s` here is the
 * sample's own distance and must NOT drive lap progress.
 */
export function nearestOnTrack(x, y, hint) {
  const window = 48;
  let best = { index: hint, distance: Infinity };
  for (let k = -window; k <= window; k += 1) {
    const i = (((hint + k) % POINTS.length) + POINTS.length) % POINTS.length;
    const p = POINTS[i];
    const d = Math.hypot(p[0] - x, p[1] - y);
    if (d < best.distance) best = { index: i, distance: d };
  }
  return { index: best.index, distance: best.distance, s: CUMULATIVE[best.index] };
}

/** True when (x, y) is on the asphalt (centreline distance within half width). */
export function onTrack(x, y, hint) {
  return nearestOnTrack(x, y, hint).distance <= TRACK_WIDTH / 2 + 4;
}

// Checkpoints: quarter, half and three-quarter lap. A lap only counts when
// the car crossed all three after the previous start-line crossing.
export const CHECKPOINTS = [0.25, 0.5, 0.75].map((f) => f * LENGTH);

/** Grid slots just past the start line: [x, y, angle] for each of 4 cars. */
export function gridSlot(slot) {
  const row = slot % 2;
  const col = Math.floor(slot / 2);
  const s = 14 + col * 34;
  const p = pointAt(s);
  const nx = Math.cos(p.angle + Math.PI / 2);
  const ny = Math.sin(p.angle + Math.PI / 2);
  const lateral = (row === 0 ? -16 : 16);
  return { x: p.x + nx * lateral, y: p.y + ny * lateral, angle: p.angle, s };
}

/** The start/finish line: centre point + angle, for the gantry and the flag. */
export const START_LINE = pointAt(0);
