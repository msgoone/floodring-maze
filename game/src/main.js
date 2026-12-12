// FLOODRING — game state, input, loop, ghost, shots, autopilot and fuzz harness.
// Twist: the maze floods one ring at a time from the outside in, so the safe
// route is always shrinking toward the exit at the center.
import { COLS, ROWS, CELL, RINGS, PLAYER_SPEED, CAMPAIGN, fmtTime, dailySeed } from './config.js';
import { generateMaze, solverRoute, bfs, pathTo, idx, isFlooded, floodedCount, ringOf } from './maze.js';
import { drawGame, layoutButtons, MAZE_X, MAZE_Y } from './render.js';
import { FloodAudio } from './audio.js';
import { hash2 } from './random.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const AUTOPLAY = params.has('autoplay');
const FUZZ = params.has('fuzz');

const audio = new FloodAudio();
let state = null;
let keysDown = new Set();
let lastTs = 0;

function bestKey(seed) { return 'floodring-best-' + seed; }
function loadBest(seed) {
  try { const v = Number(localStorage.getItem(bestKey(seed))); return v > 0 ? v : Infinity; }
  catch { return Infinity; }
}
function saveBest(seed, t, ghost) {
  try {
    localStorage.setItem(bestKey(seed), String(t));
    localStorage.setItem(bestKey(seed) + '-ghost', JSON.stringify(ghost));
  } catch { /* private mode: ghost just will not persist */ }
}
function loadGhost(seed) {
  try { return JSON.parse(localStorage.getItem(bestKey(seed) + '-ghost') || 'null'); }
  catch { return null; }
}

function newRun(mode = 'CAMPAIGN', levelIdx = 4, seedOverride = null) {
  let seed, ringSec, levelName;
  if (mode === 'DAILY') { seed = dailySeed(); ringSec = 10; levelName = 'DAILY ' + seed; }
  else if (mode === 'RANDOM') { seed = seedOverride ?? Math.floor(Math.random() * 900000 + 10000); ringSec = 10; levelName = 'RANDOM ' + seed; }
  else { const c = CAMPAIGN[levelIdx]; seed = seedOverride ?? c.seed; ringSec = c.ringSec; levelName = c.name; }
  const maze = generateMaze(seed, ringSec);
  const route = solverRoute(maze);
  const savedGhost = loadGhost(seed);
  state = {
    mode, levelIdx, seed, ringSec, levelName, maze, route,
    player: { x: maze.start.x, y: maze.start.y }, facing: 0,
    keysGot: [false, false, false], drainsUsed: [false, false], drainsLeft: 2,
    t: 0, drainOffset: 0, moves: 0, lastCell: idx(maze.start.x, maze.start.y),
    explored: new Uint8Array(COLS * ROWS), exploredFrac: 0,
    waterFrac: 0, floodedCells: 0, best: loadBest(seed),
    splits: [], particles: [], floaters: [], trail: [],
    pathPreview: [], pathEta: '--', floodEta: fmtTime(ringSec * RINGS),
    status: 'play', rank: '-', endLine: '', shake: 0, frame: 0,
    ghost: savedGhost, ghostLabel: savedGhost ? 'YOUR BEST' : 'SOLVER',
    ghostPos: null, record: [], recordTimer: 0,
    autoPath: null, toast: '3 KEYS → CENTER EXIT · RING 1 FLOODS IN ' + ringSec.toFixed(0) + 's',
    audio, lastRing: 0,
  };
  markExplored();
  refreshDerived();
  announce(`${levelName}. Collect 3 keys, reach the center exit before ring ${RINGS} floods.`);
  return state;
}

function announce(msg) { if (statusEl) statusEl.textContent = msg; }

function markExplored() {
  const px = Math.round(state.player.x), py = Math.round(state.player.y);
  for (let y = py - 7; y <= py + 7; y++) for (let x = px - 7; x <= px + 7; x++) {
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
    if ((x - px) ** 2 + (y - py) ** 2 <= 52) state.explored[idx(x, y)] = 1;
  }
}
function refreshDerived() {
  state.floodedCells = floodedCount(state.t, state.ringSec, state.drainOffset);
  state.waterFrac = state.floodedCells / (COLS * ROWS);
  let ex = 0; for (const v of state.explored) ex += v;
  state.exploredFrac = ex / (COLS * ROWS);
  state.floodEta = fmtTime(Math.max(0, state.ringSec * RINGS - state.t - state.drainOffset));
  // Ghost: your recorded best, or the solver route at solver pace.
  if (state.ghost && state.ghost.length) {
    const i = Math.min(state.ghost.length - 1, Math.floor(state.t * 10));
    state.ghostPos = state.ghost[i];
  } else {
    const step = Math.min(state.route.length - 1, Math.floor(state.t * PLAYER_SPEED));
    const [gx, gy] = state.route[step];
    state.ghostPos = { x: gx, y: gy };
  }
}

function burst(cx, cy, color, n = 26, speed = 130) {
  for (let i = 0; i < n; i++) {
    const a = hash2(i, state.frame, cx) * Math.PI * 2;
    const v = speed * (0.35 + hash2(i, cy, state.frame));
    state.particles.push({
      x: MAZE_X + cx * CELL + 5, y: MAZE_Y + cy * CELL + 5,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      r: 1.4 + hash2(i, 9, cx) * 2.6, color,
      life: 0.9, maxLife: 0.9,
    });
  }
}
function floater(cx, cy, text, color) {
  state.floaters.push({
    x: MAZE_X + cx * CELL + 5, y: MAZE_Y + cy * CELL - 8,
    text, color, life: 1.6, maxLife: 1.6,
  });
}

// Circle vs nearby wall segments: same-frame input, no tunneling at game speed.
function collide(p) {
  const r = 0.32;
  const cx = Math.floor(p.x + 0.5), cy = Math.floor(p.y + 0.5);
  for (let y = cy - 1; y <= cy + 1; y++) for (let x = cx - 1; x <= cx + 1; x++) {
    if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
    const w = state.maze.walls[idx(x, y)];
    const segs = [];
    if (w & 1) segs.push([x - 0.5, y - 0.5, x + 0.5, y - 0.5]);
    if (w & 8) segs.push([x - 0.5, y - 0.5, x - 0.5, y + 0.5]);
    if (w & 2) segs.push([x + 0.5, y - 0.5, x + 0.5, y + 0.5]);
    if (w & 4) segs.push([x - 0.5, y + 0.5, x + 0.5, y + 0.5]);
    for (const [x1, y1, x2, y2] of segs) {
      const dx = x2 - x1, dy = y2 - y1;
      const tt = Math.max(0, Math.min(1, ((p.x - x1) * dx + (p.y - y1) * dy) / (dx * dx + dy * dy)));
      const qx = x1 + dx * tt, qy = y1 + dy * tt;
      let ox = p.x - qx, oy = p.y - qy;
      const d2 = ox * ox + oy * oy;
      if (d2 < r * r && d2 > 1e-9) {
        const d = Math.sqrt(d2);
        p.x = qx + (ox / d) * r; p.y = qy + (oy / d) * r;
      }
    }
  }
  p.x = Math.max(0, Math.min(COLS - 1, p.x));
  p.y = Math.max(0, Math.min(ROWS - 1, p.y));
}

function endRun(won, line) {
  state.status = won ? 'win' : 'lose';
  state.endLine = line;
  if (won) {
    const ratio = state.t / state.maze.solverSec;
    state.rank = ratio < 1.25 ? 'S' : ratio < 1.6 ? 'A' : ratio < 2.1 ? 'B' : 'C';
    if (state.t < state.best) { state.best = state.t; saveBest(state.seed, state.t, state.record); }
    burst(state.maze.exit.x, state.maze.exit.y, '#52ffa8', 60, 190);
    audio.win();
  } else {
    burst(state.player.x, state.player.y, '#4de3ff', 50, 160);
    audio.lose();
  }
  announce(line);
}

function update(dt) {
  if (state.status !== 'play') { updateFx(dt); return; }
  state.t += dt;
  state.frame++;
  // Input vector (keyboard, or follow the clicked path).
  let vx = 0, vy = 0;
  if (keysDown.has('a') || keysDown.has('arrowleft')) vx -= 1;
  if (keysDown.has('d') || keysDown.has('arrowright')) vx += 1;
  if (keysDown.has('w') || keysDown.has('arrowup')) vy -= 1;
  if (keysDown.has('s') || keysDown.has('arrowdown')) vy += 1;
  if ((vx || vy) && state.autoPath) state.autoPath = null;
  if (!vx && !vy && state.autoPath && state.autoPath.length) {
    const [tx, ty] = state.autoPath[0];
    const dx = tx - state.player.x, dy = ty - state.player.y;
    if (Math.hypot(dx, dy) < 0.18) state.autoPath.shift();
    else { vx = dx; vy = dy; }
  }
  if (vx || vy) {
    const len = Math.hypot(vx, vy);
    state.facing = Math.atan2(vy, vx);
    state.player.x += (vx / len) * PLAYER_SPEED * dt;
    state.player.y += (vy / len) * PLAYER_SPEED * dt;
    collide(state.player);
  }
  const cell = idx(Math.round(state.player.x), Math.round(state.player.y));
  if (cell !== state.lastCell) { state.moves++; state.lastCell = cell; }
  state.trail.push({ x: state.player.x, y: state.player.y });
  if (state.trail.length > 22) state.trail.shift();
  state.recordTimer -= dt;
  if (state.recordTimer <= 0) {
    state.recordTimer = 0.1;
    state.record.push({ x: +state.player.x.toFixed(2), y: +state.player.y.toFixed(2) });
  }
  markExplored();
  // Ring alarm + shake when a new ring starts drowning.
  const ringNow = Math.floor((state.t + state.drainOffset) / state.ringSec);
  if (ringNow > state.lastRing && ringNow < RINGS) {
    state.lastRing = ringNow; state.shake = 7;
    audio.ringAlarm(ringNow);
    floater(state.player.x, state.player.y - 1, `RING ${ringNow} DROWNED`, '#ff5d5d');
  }
  state.shake = Math.max(0, state.shake - dt * 26);
  // Pickups.
  const px = Math.round(state.player.x), py = Math.round(state.player.y);
  state.maze.keys.forEach((k, i) => {
    if (!state.keysGot[i] && Math.hypot(state.player.x - k.x, state.player.y - k.y) < 0.55) {
      state.keysGot[i] = true; state.splits.push(state.t);
      burst(k.x, k.y, '#ffd166', 34, 150);
      floater(k.x, k.y, `KEY ${state.keysGot.filter(Boolean).length}/3`, '#ffd166');
      audio.key(state.keysGot.filter(Boolean).length);
      announce(`Key ${state.keysGot.filter(Boolean).length} of 3.`);
    }
  });
  state.maze.drains.forEach((d, i) => {
    if (!state.drainsUsed[i] && Math.hypot(state.player.x - d.x, state.player.y - d.y) < 0.55) {
      state.drainsUsed[i] = true; state.drainsLeft--;
      state.drainOffset -= state.ringSec;
      state.lastRing = Math.max(0, Math.floor((state.t + state.drainOffset) / state.ringSec));
      burst(d.x, d.y, '#4de3ff', 46, 180);
      floater(d.x, d.y, `DRAIN! FLOOD −1 RING (+${state.ringSec.toFixed(0)}s)`, '#4de3ff');
      audio.drain();
    }
  });
  refreshDerived();
  audio.tick(dt, state.waterFrac);
  // Win / lose.
  if (Math.hypot(state.player.x - state.maze.exit.x, state.player.y - state.maze.exit.y) < 0.6) {
    if (state.keysGot.every(Boolean)) endRun(true, `Out with ${fmtTime(state.ringSec * RINGS - state.t - state.drainOffset)} of dry ring to spare.`);
    else if (!state.lockToast || state.t - state.lockToast > 3) {
      state.lockToast = state.t;
      floater(state.maze.exit.x, state.maze.exit.y, `LOCKED — ${3 - state.keysGot.filter(Boolean).length} KEYS LEFT`, '#ffb02e');
    }
  }
  if (state.status === 'play' && isFlooded(px, py, state.t, state.ringSec, state.drainOffset))
    endRun(false, `Ring ${ringOf(px, py) + 1} took you at ${fmtTime(state.t)} with ${state.keysGot.filter(Boolean).length}/3 keys.`);
  if (state.status === 'play' && state.t + state.drainOffset >= state.ringSec * RINGS)
    endRun(false, 'The last ring flooded the center.');
  updateFx(dt);
}
function updateFx(dt) {
  for (const p of state.particles) {
    p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt;
  }
  state.particles = state.particles.filter(p => p.life > 0);
  for (const f of state.floaters) { f.life -= dt; f.y -= 26 * dt; }
  state.floaters = state.floaters.filter(f => f.life > 0);
}

// Click-to-path: BFS preview with your ETA against the flood ETA.
function previewPath(tx, ty) {
  const sx = Math.round(state.player.x), sy = Math.round(state.player.y);
  const b = bfs(state.maze.walls, sx, sy);
  if (b.dist[idx(tx, ty)] < 0) return;
  state.pathPreview = pathTo(b.prev, tx, ty);
  state.pathEta = (b.dist[idx(tx, ty)] / PLAYER_SPEED).toFixed(1) + 's';
  return state.pathPreview;
}

// ---- deterministic shot staging (real gameplay state, frozen) ----
function stageShot(name) {
  newRun('CAMPAIGN', 4, 5505);
  const route = state.route;
  const placeAt = (frac) => {
    const i = Math.min(route.length - 1, Math.floor(route.length * frac));
    state.player = { x: route[i][0], y: route[i][1] };
    state.facing = -0.4;
    for (let j = 0; j <= i; j += 2) {
      state.player.x = route[j][0]; state.player.y = route[j][1]; markExplored();
    }
    state.player = { x: route[i][0], y: route[i][1] };
    state.trail = route.slice(Math.max(0, i - 22), i).map(([x, y]) => ({ x, y }));
    state.moves = i;
    return i;
  };
  if (name === 'hero') {
    state.t = state.ringSec * 2.55;              // ring 3 flooding, foam edge mid-maze
    placeAt(0.52);
    state.keysGot = [true, true, false]; state.splits = [11.42, 23.87];
    state.best = 41.20; state.toast = '';
    burst(state.player.x + 2, state.player.y, '#d8fbff', 20, 90);
    floater(state.player.x, state.player.y - 1, 'RING 3 DROWNING — 2 KEYS HELD', '#ffd166');
  } else if (name === 'drain') {
    state.t = state.ringSec * 2.9;
    const d = state.maze.drains[0];
    placeAt(0.34);
    state.player = { x: d.x, y: d.y };
    state.keysGot = [true, false, false]; state.splits = [12.05];
    state.drainsUsed = [true, false]; state.drainsLeft = 1;
    state.drainOffset = -state.ringSec; state.best = 41.20; state.toast = '';
    burst(d.x, d.y, '#4de3ff', 70, 210);
    burst(d.x, d.y, '#d8fbff', 40, 150);
    floater(d.x, d.y - 1, `DRAIN! FLOOD −1 RING (+${state.ringSec.toFixed(0)}s)`, '#4de3ff');
  } else if (name === 'map') {
    state.t = state.ringSec * 1.35;
    placeAt(0.44);
    state.keysGot = [true, false, false]; state.splits = [10.88];
    state.best = 41.20; state.toast = '';
    const target = state.maze.keys.find((k, i) => !state.keysGot[i]);
    previewPath(target.x, target.y);
    floater(state.player.x, state.player.y - 1, 'PATH ETA ' + state.pathEta + ' vs FLOOD ' + fmtTime(state.ringSec * RINGS - state.t), '#ffd166');
  } else if (name === 'win') {
    state.t = 38.64;
    placeAt(0.97);
    state.player = { x: state.maze.exit.x, y: state.maze.exit.y };
    state.keysGot = [true, true, true]; state.splits = [10.42, 21.87, 31.05];
    state.drainsUsed = [true, false]; state.drainsLeft = 1;
    state.drainOffset = -state.ringSec; state.best = 38.64; state.toast = '';
    state.status = 'win'; state.rank = 'S';
    state.endLine = 'Out with 00:21.36 of dry ring to spare.';
    burst(state.maze.exit.x, state.maze.exit.y, '#52ffa8', 70, 200);
    burst(state.maze.exit.x, state.maze.exit.y, '#ffd166', 40, 150);
  } else if (name === 'fail') {
    state.t = state.ringSec * 3.05;
    placeAt(0.3);
    state.keysGot = [true, false, false]; state.splits = [12.4]; state.toast = '';
    state.status = 'lose';
    state.endLine = `Ring 3 took you at ${fmtTime(state.t)} with 1/3 keys.`;
    burst(state.player.x, state.player.y, '#4de3ff', 60, 170);
  }
  state.frame = 240;
  refreshDerived();
}

// Fuzz harness: solver autopilot must win every campaign maze inside its clock.
export function runFuzz() {
  const results = CAMPAIGN.map((c) => {
    const maze = generateMaze(c.seed, c.ringSec);
    return { name: c.name, path: maze.solverPath, sec: +maze.solverSec.toFixed(2), budget: c.ringSec * RINGS, ok: maze.solverSec < c.ringSec * RINGS - 6 };
  });
  return results;
}

function resize() {
  const scale = Math.min(innerWidth / 1280, innerHeight / 480);
  canvas.width = Math.round(1280 * scale * devicePixelRatio);
  canvas.height = Math.round(480 * scale * devicePixelRatio);
  ctx.setTransform(canvas.width / 1280, 0, 0, canvas.height / 480, 0, 0);
}
addEventListener('resize', resize);

function toGame(ev) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (ev.clientX - rect.left) / rect.width * 1280,
    y: (ev.clientY - rect.top) / rect.height * 480,
  };
}
canvas.addEventListener('pointerdown', (ev) => {
  audio.ensure();
  const { x, y } = toGame(ev);
  for (const b of layoutButtons(state)) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      if (b.id.startsWith('mode:')) newRun(b.id.slice(5), state.levelIdx);
      else if (b.id.startsWith('level:')) newRun('CAMPAIGN', Number(b.id.slice(6)));
      else if (b.id === 'pause') togglePause();
      else if (b.id === 'mute') audio.muted = !audio.muted;
      return;
    }
  }
  const cx = Math.floor((x - MAZE_X) / CELL), cy = Math.floor((y - MAZE_Y) / CELL);
  if (cx >= 0 && cy >= 0 && cx < COLS && cy < ROWS && state.status === 'play') {
    const path = previewPath(cx, cy);
    if (path) state.autoPath = path.slice(1);
  }
});
function togglePause() {
  if (state.status === 'play') state.status = 'paused';
  else if (state.status === 'paused') state.status = 'play';
}
addEventListener('keydown', (ev) => {
  audio.ensure();
  const k = ev.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) ev.preventDefault();
  keysDown.add(k);
  if (k === 'p' || k === 'escape') togglePause();
  if (k === 'm') audio.muted = !audio.muted;
  if (k === 'r') newRun(state.mode, state.levelIdx, state.mode === 'RANDOM' ? state.seed : null);
  if (k === ' ' && state.pathPreview.length) state.autoPath = state.pathPreview.slice(1);
  if (k === 'enter' && state.status === 'win')
    newRun('CAMPAIGN', Math.min(CAMPAIGN.length - 1, state.levelIdx + 1));
});
addEventListener('keyup', (ev) => keysDown.delete(ev.key.toLowerCase()));

function frame(ts) {
  const dt = Math.min(0.05, lastTs ? (ts - lastTs) / 1000 : 0.016);
  lastTs = ts;
  if (!SHOT) {
    if (AUTOPLAY && state.status === 'play' && !state.autoPath) {
      // Autopilot demo: follow the solver route key by key.
      const target = state.maze.keys.find((k, i) => !state.keysGot[i]) || state.maze.exit;
      const path = previewPath(target.x, target.y);
      if (path) state.autoPath = path.slice(1);
    }
    update(dt);
  }
  drawGame(ctx, state);
  requestAnimationFrame(frame);
}

// Boot: shot staging first (screenshots), then fuzz, autoplay, or a live run.
resize();
if (SHOT) stageShot(SHOT);
else if (FUZZ) {
  newRun('CAMPAIGN', 4);
  const results = runFuzz();
  state.toast = 'FUZZ ' + results.filter(r => r.ok).length + '/10 MAZES SOLVABLE IN CLOCK';
  console.table(results);
} else newRun(params.get('mode')?.toUpperCase() || 'CAMPAIGN', 4,
  params.get('seed') ? Number(params.get('seed')) : null);
requestAnimationFrame(frame);
