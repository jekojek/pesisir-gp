// Everything the eye sees: the coastal park, the circuit, the cars, and
// the HUD. The world is one fixed 1280x720 frame so the whole track is
// readable in a single screenshot; the HUD stays off the road.

import { POINTS, START_LINE, TRACK_WIDTH } from './track.js';
import { drawCar, kmh } from './car.js';
import { TOTAL_LAPS, formatTime } from './race.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACE = 'race';
export const SCREEN_RESULTS = 'results';
export const SCREEN_PAUSED = 'paused';

// Palm trees: fixed seed, kept clear of the asphalt.
const TREES = (() => {
  const random = createRandom(20261202);
  const trees = [];
  let guard = 0;
  while (trees.length < 46 && guard < 900) {
    guard += 1;
    const x = 60 + random() * 1160;
    const y = 60 + random() * 600;
    let clear = true;
    for (let i = 0; i < POINTS.length; i += 8) {
      if (Math.hypot(POINTS[i][0] - x, POINTS[i][1] - y) < TRACK_WIDTH / 2 + 34) {
        clear = false;
        break;
      }
    }
    // Keep the lagoon, the beach strip and the grandstand clear too.
    if (Math.hypot(x - 230, y - 330) < 96) clear = false;
    if (y > 636) clear = false;
    if (x > 400 && x < 640 && y > 510 && y < 580) clear = false;
    if (clear) trees.push({ x, y, s: 0.8 + random() * 0.5, lean: random() * Math.PI * 2 });
  }
  return trees;
})();

function strokePath(ctx, points, close = true) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i][0], points[i][1]);
  if (close) ctx.closePath();
}

function drawWorld(ctx, time) {
  // Grass.
  ctx.fillStyle = '#4a9e57';
  ctx.fillRect(0, 0, 1280, 720);
  // Mown stripes across the infield, for depth.
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  for (let y = 0; y < 720; y += 72) ctx.fillRect(0, y, 1280, 36);

  // Lagoon inside the Loop, with a slow shimmer.
  ctx.fillStyle = '#2fa8c9';
  ctx.beginPath();
  ctx.ellipse(230, 330, 74, 56, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.beginPath();
  ctx.ellipse(212 + Math.sin(time * 0.7) * 6, 318, 26, 8, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(252 - Math.sin(time * 0.5) * 5, 344, 18, 6, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e8d9a0';
  ctx.beginPath();
  ctx.ellipse(230, 330, 82, 63, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2fa8c9';
  ctx.beginPath();
  ctx.ellipse(230, 330, 74, 56, 0, 0, Math.PI * 2);
  ctx.fill();

  // Beach + sea along the bottom edge.
  ctx.fillStyle = '#ecd9a4';
  ctx.fillRect(0, 648, 1280, 44);
  ctx.fillStyle = '#1f8fc4';
  ctx.fillRect(0, 690, 1280, 30);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  for (let x = 0; x < 1280; x += 90) {
    const y = 696 + Math.sin(time * 1.4 + x * 0.02) * 2.5;
    ctx.beginPath();
    ctx.ellipse(x + 30, y, 26, 3, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Kerbs: red/white dashes under the asphalt.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.setLineDash([26, 26]);
  ctx.lineWidth = TRACK_WIDTH + 18;
  ctx.strokeStyle = '#d23b2e';
  strokePath(ctx, POINTS);
  ctx.stroke();
  ctx.lineDashOffset = 26;
  ctx.strokeStyle = '#f5f2e8';
  strokePath(ctx, POINTS);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;

  // Asphalt.
  ctx.lineWidth = TRACK_WIDTH;
  ctx.strokeStyle = '#3a3f46';
  strokePath(ctx, POINTS);
  ctx.stroke();
  ctx.lineWidth = TRACK_WIDTH - 10;
  ctx.strokeStyle = '#41464e';
  strokePath(ctx, POINTS);
  ctx.stroke();

  // Centre dashed line.
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(245,242,232,0.75)';
  ctx.setLineDash([20, 26]);
  strokePath(ctx, POINTS);
  ctx.stroke();
  ctx.setLineDash([]);

  // Start/finish: checkered band across the road.
  const s = START_LINE;
  const nx = Math.cos(s.angle + Math.PI / 2);
  const ny = Math.sin(s.angle + Math.PI / 2);
  const half = TRACK_WIDTH / 2;
  for (let r = -2; r < 2; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      const dark = (r + c) % 2 === 0;
      ctx.fillStyle = dark ? '#111' : '#f5f2e8';
      const bx = s.x + Math.cos(s.angle) * (r * 5) + nx * (-half + c * (TRACK_WIDTH / 8));
      const by = s.y + Math.sin(s.angle) * (r * 5) + ny * (-half + c * (TRACK_WIDTH / 8));
      ctx.save();
      ctx.translate(bx, by);
      ctx.rotate(s.angle);
      ctx.fillRect(-2.5, -TRACK_WIDTH / 16, 5, TRACK_WIDTH / 8);
      ctx.restore();
    }
  }

  // Grandstand north of the beach straight.
  ctx.fillStyle = '#8a6d4b';
  ctx.fillRect(420, 516, 210, 26);
  ctx.fillStyle = '#e8e2d0';
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 14; c += 1) {
      ctx.fillStyle = ['#d23b2e', '#2563eb', '#f2b705', '#14b8a6'][(r + c) % 4];
      ctx.beginPath();
      ctx.arc(432 + c * 14, 524 + r * 7, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = '#274b73';
  ctx.fillRect(414, 508, 222, 8);

  // Gantry over the start line.
  ctx.strokeStyle = '#222';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(s.x + nx * (half + 6), s.y + ny * (half + 6));
  ctx.lineTo(s.x + nx * (half + 6), s.y + ny * (half + 6) - 46);
  ctx.moveTo(s.x - nx * (half + 6), s.y - ny * (half + 6));
  ctx.lineTo(s.x - nx * (half + 6), s.y - ny * (half + 6) - 46);
  ctx.stroke();
  ctx.save();
  ctx.translate(s.x, s.y - 46);
  ctx.rotate(s.angle);
  ctx.fillStyle = '#16202b';
  ctx.fillRect(-half - 6, -11, (half + 6) * 2, 22);
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('PESISIR GP', 0, 0);
  ctx.restore();

  // Palm trees.
  for (const t of TREES) drawPalm(ctx, t);
}

function drawPalm(ctx, t) {
  ctx.save();
  ctx.translate(t.x, t.y);
  ctx.rotate(t.lean * 0.1);
  ctx.strokeStyle = '#7a5230';
  ctx.lineWidth = 3.5 * t.s;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(3 * t.s, -12 * t.s, 5 * t.s, -20 * t.s);
  ctx.stroke();
  ctx.fillStyle = '#2e7d32';
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.ellipse(5 * t.s + Math.cos(a) * 9 * t.s, -20 * t.s + Math.sin(a) * 5 * t.s, 10 * t.s, 3.5 * t.s, a, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#6d4c2a';
  ctx.beginPath();
  ctx.arc(5 * t.s, -19 * t.s, 2.5 * t.s, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(10,16,24,0.72)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawHud(ctx, race, player, time, muted) {
  const pos = race.cars.slice().sort((a, b) => b.progress - a.progress).indexOf(player) + 1;
  // Top-left: lap + position.
  panel(ctx, 16, 14, 168, 74);
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(`LAP ${Math.min(player.lap + 1, TOTAL_LAPS)}/${TOTAL_LAPS}`, 30, 44);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText(`POS ${pos}/4`, 30, 72);

  // Top-centre: race clock.
  panel(ctx, 540, 14, 200, 44);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(formatTime(Math.max(0, time - race.goAt)), 640, 45);

  // Top-right: best lap.
  const best = player.lapTimes.length ? Math.min(...player.lapTimes) : null;
  panel(ctx, 1096, 14, 168, 74);
  ctx.fillStyle = '#9fb4c8';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('BEST LAP', 1110, 34);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText(formatTime(best), 1110, 62);
  ctx.fillStyle = '#9fb4c8';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText(muted ? 'M: sound off' : 'M: sound on', 1110, 80);

  // Bottom-right: speedometer.
  panel(ctx, 1108, 600, 156, 104);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(String(kmh(player)), 1236, 656);
  ctx.fillStyle = '#9fb4c8';
  ctx.font = 'bold 13px system-ui, sans-serif';
  ctx.fillText('km/h', 1248, 678);
  const ratio = Math.min(1, Math.abs(player.speed) / 400);
  ctx.fillStyle = '#22303d';
  ctx.fillRect(1122, 686, 128, 8);
  ctx.fillStyle = ratio > 0.85 ? '#ff5a3c' : '#ffd23e';
  ctx.fillRect(1122, 686, 128 * ratio, 8);
  if (player.offTrack) {
    ctx.fillStyle = '#ff5a3c';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('OFF TRACK — SLOW!', 1186, 592);
  }
  if (player.drifting) {
    ctx.fillStyle = '#ffd23e';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DRIFT!', 1186, 572);
  }
}

function drawCountdown(ctx, secondsLeft) {
  const n = Math.ceil(secondsLeft);
  ctx.fillStyle = 'rgba(10,16,24,0.45)';
  ctx.fillRect(0, 0, 1280, 720);
  // Three lights, then green.
  for (let i = 0; i < 3; i += 1) {
    const lit = secondsLeft < COUNTDOWN_SECONDS - i;
    ctx.fillStyle = lit ? '#ff3b30' : '#3a3f46';
    ctx.beginPath();
    ctx.arc(590 + i * 50, 300, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 120px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(String(Math.max(1, n)), 640, 480);
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillStyle = '#ffd23e';
  ctx.fillText('GET READY — lights out on green', 640, 530);
}

function drawResults(ctx, results, player) {
  ctx.fillStyle = 'rgba(10,16,24,0.6)';
  ctx.fillRect(0, 0, 1280, 720);
  panel(ctx, 390, 130, 500, 400);
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const playerRow = results.findIndex((r) => r.car === player);
  ctx.fillText(playerRow === 0 ? 'YOU WIN!' : `P${playerRow + 1} — RACE OVER`, 640, 182);
  ctx.font = 'bold 18px system-ui, sans-serif';
  ctx.fillStyle = '#fff';
  results.forEach((row, i) => {
    const y = 232 + i * 52;
    ctx.textAlign = 'left';
    ctx.fillStyle = row.car.color;
    ctx.fillRect(424, y - 16, 18, 18);
    ctx.fillStyle = '#fff';
    ctx.fillText(`${i + 1}. ${row.car.name}`, 452, y);
    ctx.textAlign = 'right';
    ctx.fillText(formatTime(row.total), 760, y);
    ctx.fillStyle = '#9fb4c8';
    ctx.font = '15px system-ui, sans-serif';
    ctx.fillText(`best ${formatTime(row.best)}`, 856, y);
    ctx.font = 'bold 18px system-ui, sans-serif';
  });
  ctx.fillStyle = '#9fb4c8';
  ctx.font = '16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Press R or click to race again', 640, 480);
}

function drawTitle(ctx, best) {
  ctx.fillStyle = 'rgba(10,16,24,0.55)';
  ctx.fillRect(0, 0, 1280, 720);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = 'bold 84px system-ui, sans-serif';
  ctx.fillText('PESISIR GP', 640, 250);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('Neon Coast Grand Prix — 3 laps, 4 cars', 640, 296);
  ctx.fillStyle = '#cfe0ee';
  ctx.font = '18px system-ui, sans-serif';
  ctx.fillText('Brake early, drift the hairpin, own the Lagoon Loop.', 640, 332);
  ctx.font = 'bold 17px system-ui, sans-serif';
  ctx.fillStyle = '#fff';
  ctx.fillText('↑ accelerate · ↓ brake / reverse · ← → steer · P pause · M sound', 640, 400);
  ctx.fillText('Mouse: click to start', 640, 428);
  if (best !== null) {
    ctx.fillStyle = '#ffd23e';
    ctx.fillText(`Your best race: ${formatTime(best)}`, 640, 470);
  }
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  const pulse = 0.65 + Math.sin(Date.now() / 350) * 0.35;
  ctx.globalAlpha = pulse;
  ctx.fillText('PRESS ENTER OR CLICK TO RACE', 640, 540);
  ctx.globalAlpha = 1;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const skidMarks = [];
  const smoke = [];

  function addSkid(x, y, angle) {
    skidMarks.push({ x, y, angle, life: 1 });
    if (skidMarks.length > 500) skidMarks.shift();
  }
  function addSmoke(x, y) {
    smoke.push({ x, y, r: 3, life: 1 });
    if (smoke.length > 160) smoke.shift();
  }

  // Age the effects by simulation time, not by rendered frames. Drawing
  // used to do this, so a staged screenshot (drawn twice after a 14 s
  // simulation) showed every smoke puff from the whole race at once.
  // Skids fade over ~4 s, smoke over ~0.55 s.
  function age(dt) {
    for (const m of skidMarks) m.life -= dt * 0.24;
    while (skidMarks.length && skidMarks[0].life <= 0) skidMarks.shift();
    for (const p of smoke) {
      p.r += dt * 30;
      p.life -= dt * 1.8;
    }
    while (smoke.length && smoke[0].life <= 0) smoke.shift();
  }

  function draw(state) {
    const { screen, race, time, results, best, muted } = state;
    ctx.clearRect(0, 0, 1280, 720);
    drawWorld(ctx, time);

    // Skid marks fade slowly; smoke puffs grow and fade. Neither is
    // aged here — see age(dt) above.
    for (const m of skidMarks) {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angle);
      ctx.fillStyle = `rgba(15,15,18,${0.5 * m.life})`;
      ctx.fillRect(-7, -2.5, 14, 5);
      ctx.restore();
    }

    for (const p of smoke) {
      ctx.fillStyle = `rgba(230,230,230,${0.4 * p.life})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cars, slowest first so the leader paints on top.
    const cars = [...race.cars].sort((a, b) => a.progress - b.progress);
    for (const car of cars) drawCar(ctx, car);

    const player = race.cars[0];
    if (screen === SCREEN_TITLE) drawTitle(ctx, best);
    else if (screen === SCREEN_COUNTDOWN) {
      drawHud(ctx, race, player, time, muted);
      drawCountdown(ctx, race.goAt - time);
    } else if (screen === SCREEN_RACE) {
      drawHud(ctx, race, player, time, muted);
    } else if (screen === SCREEN_RESULTS) {
      drawHud(ctx, race, player, time, muted);
      drawResults(ctx, results, player);
    } else if (screen === SCREEN_PAUSED) {
      drawHud(ctx, race, player, time, muted);
      ctx.fillStyle = 'rgba(10,16,24,0.55)';
      ctx.fillRect(0, 0, 1280, 720);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 44px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('PAUSED', 640, 360);
      ctx.font = '18px system-ui, sans-serif';
      ctx.fillText('Press P or click to keep racing', 640, 400);
    }
  }

  return { draw, addSkid, addSmoke, age };
}

const COUNTDOWN_SECONDS = 3;
