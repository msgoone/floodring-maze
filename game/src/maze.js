// Seeded maze generation + BFS solver. Every shipped maze is solver-validated:
// a route start -> 3 keys -> center exit exists and fits inside the flood clock.
import { COLS, ROWS, RINGS, PLAYER_SPEED } from './config.js';
import { makeRng } from './random.js';

export const idx = (x, y) => y * COLS + x;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
// Wall bits per cell: 1=N 2=E 4=S 8=W
export const DIRS = [
  { dx: 0, dy: -1, bit: 1, opp: 4 }, { dx: 1, dy: 0, bit: 2, opp: 8 },
  { dx: 0, dy: 1, bit: 4, opp: 1 }, { dx: -1, dy: 0, bit: 8, opp: 2 },
];

export function ringOf(x, y) {
  const d = Math.min(x, COLS - 1 - x, y * 1.48, (ROWS - 1 - y) * 1.48);
  return Math.min(RINGS - 1, Math.floor(d / 6));
}
export function floodTime(x, y, ringSec) { return (ringOf(x, y) + 1) * ringSec; }
export function isFlooded(x, y, t, ringSec, drainOffset = 0) {
  return t + drainOffset >= floodTime(x, y, ringSec);
}
export function floodedCount(t, ringSec, drainOffset = 0) {
  let n = 0;
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++)
    if (isFlooded(x, y, t, ringSec, drainOffset)) n++;
  return n;
}

function carve(seed) {
  const rng = makeRng(seed);
  const walls = new Uint8Array(COLS * ROWS).fill(15);
  const seen = new Uint8Array(COLS * ROWS);
  const stack = [[1, 1]]; seen[idx(1, 1)] = 1;
  while (stack.length) {
    const [x, y] = stack[stack.length - 1];
    const opts = DIRS.filter(d => inBounds(x + d.dx, y + d.dy) && !seen[idx(x + d.dx, y + d.dy)]);
    if (!opts.length) { stack.pop(); continue; }
    const d = opts[Math.floor(rng() * opts.length)];
    walls[idx(x, y)] &= ~d.bit;
    walls[idx(x + d.dx, y + d.dy)] &= ~d.opp;
    seen[idx(x + d.dx, y + d.dy)] = 1;
    stack.push([x + d.dx, y + d.dy]);
  }
  // Braid: knock out ~9% of remaining interior walls so routes loop and races stay fair.
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    for (const d of [DIRS[1], DIRS[2]]) {
      const nx = x + d.dx, ny = y + d.dy;
      if (inBounds(nx, ny) && (walls[idx(x, y)] & d.bit) && rng() < 0.09) {
        walls[idx(x, y)] &= ~d.bit; walls[idx(nx, ny)] &= ~d.opp;
      }
    }
  }
  // Open a small plaza around the center exit so the endgame reads at a glance.
  const ex = 30, ey = 20;
  for (let y = ey - 1; y <= ey + 1; y++) for (let x = ex - 1; x <= ex + 1; x++)
    for (const d of DIRS) {
      const nx = x + d.dx, ny = y + d.dy;
      if (nx >= ex - 1 && nx <= ex + 1 && ny >= ey - 1 && ny <= ey + 1) {
        walls[idx(x, y)] &= ~d.bit; walls[idx(nx, ny)] &= ~d.opp;
      }
    }
  return walls;
}

export function bfs(walls, sx, sy) {
  const dist = new Int32Array(COLS * ROWS).fill(-1);
  const prev = new Int32Array(COLS * ROWS).fill(-1);
  const q = [idx(sx, sy)]; dist[idx(sx, sy)] = 0;
  for (let head = 0; head < q.length; head++) {
    const cur = q[head], x = cur % COLS, y = (cur / COLS) | 0;
    for (const d of DIRS) {
      const nx = x + d.dx, ny = y + d.dy;
      if (!inBounds(nx, ny) || (walls[cur] & d.bit)) continue;
      const ni = idx(nx, ny);
      if (dist[ni] === -1) { dist[ni] = dist[cur] + 1; prev[ni] = cur; q.push(ni); }
    }
  }
  return { dist, prev };
}
export function pathTo(prev, tx, ty) {
  const path = []; let cur = idx(tx, ty);
  while (cur !== -1) { path.push([cur % COLS, (cur / COLS) | 0]); cur = prev[cur]; }
  return path.reverse();
}

function pickSpaced(cands, count, minGap) {
  const picked = [];
  for (const c of cands) {
    if (picked.every(p => Math.abs(p.x - c.x) + Math.abs(p.y - c.y) >= minGap)) picked.push(c);
    if (picked.length === count) break;
  }
  return picked;
}

export function generateMaze(seed, ringSec) {
  for (let attempt = 0; attempt < 400; attempt++) {
    const walls = carve(seed + attempt * 7919);
    const start = { x: 1, y: 20 }, exit = { x: 30, y: 20 };
    const fromStart = bfs(walls, start.x, start.y);
    const fromExit = bfs(walls, exit.x, exit.y);
    // Keys: far from start, spread apart, not in the first ring to drown.
    const cands = [];
    for (let y = 2; y < ROWS - 2; y++) for (let x = 4; x < COLS - 2; x++) {
      const ds = fromStart.dist[idx(x, y)], de = fromExit.dist[idx(x, y)];
      if (ds > 40 && de > 18 && ringOf(x, y) >= 2)
        cands.push({ x, y, score: ds + de + ((x * 31 + y * 17 + seed) % 23) });
    }
    cands.sort((a, b) => b.score - a.score);
    const keys = pickSpaced(cands, 3, 22);
    if (keys.length < 3) continue;
    const drainCands = cands.filter(c => keys.every(k => Math.abs(k.x - c.x) + Math.abs(k.y - c.y) > 12));
    const drains = pickSpaced(drainCands, 2, 26);
    if (drains.length < 2) continue;
    // Solver: best key order, total route must beat the flood clock with margin.
    const orders = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
    let best = null;
    for (const order of orders) {
      let total = 0, from = start, ok = true;
      for (const ki of order) {
        const b = bfs(walls, from.x, from.y);
        const d = b.dist[idx(keys[ki].x, keys[ki].y)];
        if (d < 0) { ok = false; break; }
        total += d; from = keys[ki];
      }
      if (!ok) continue;
      const dExit = bfs(walls, from.x, from.y).dist[idx(exit.x, exit.y)];
      if (dExit < 0) continue;
      total += dExit;
      if (!best || total < best.total) best = { total, order };
    }
    if (!best) continue;
    const routeSec = best.total / PLAYER_SPEED;
    if (routeSec > ringSec * RINGS - 6) continue;   // must be beatable, not theoretical
    // Per-cell flood timing: the solver route must never stand in a drowned ring.
    const candidate = {
      walls, start, exit, keys: keys.map(k => ({ x: k.x, y: k.y })),
      drains: drains.map(d => ({ x: d.x, y: d.y })),
      solverPath: best.total, solverSec: routeSec, attempt, order: best.order,
    };
    const route = solverRoute(candidate);
    const dry = route.every(([x, y], i) => i / PLAYER_SPEED < floodTime(x, y, ringSec) - 0.1);
    if (!dry) continue;
    return candidate;
  }
  throw new Error('no solvable maze for seed ' + seed);
}

// Full solver route (cells) for ghost / autopilot / path preview.
export function solverRoute(maze) {
  const order = maze.order || maze.keys.map((k, i) => i);
  let from = maze.start, route = [[from.x, from.y]];
  for (const ki of order) {
    const next = maze.keys[ki];
    const b = bfs(maze.walls, from.x, from.y);
    route = route.concat(pathTo(b.prev, next.x, next.y).slice(1));
    from = next;
  }
  const b = bfs(maze.walls, from.x, from.y);
  return route.concat(pathTo(b.prev, maze.exit.x, maze.exit.y).slice(1));
}
