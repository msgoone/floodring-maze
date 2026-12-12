// Blueprint Drowned renderer: navy blueprint grid, cyan ink walls, amber player,
// translucent teal flood with a foam edge, graded vignette. Canvas 2D, no assets.
import { COLS, ROWS, CELL, RINGS, KEYS_NEEDED, PALETTE as P, CAMPAIGN, MODES, fmtTime } from './config.js';
import { idx, ringOf, isFlooded, floodTime } from './maze.js';
import { hash2 } from './random.js';

export const MAZE_X = 18, MAZE_Y = 70;
export const cellPx = (x) => MAZE_X + x * CELL;
export const cellPy = (y) => MAZE_Y + y * CELL;

export function layoutButtons(state) {
  const btns = [];
  MODES.forEach((m, i) => btns.push({ id: 'mode:' + m, x: 838 + i * 104, y: 12, w: 96, h: 34, label: m, active: state.mode === m }));
  btns.push({ id: 'pause', x: 1158, y: 12, w: 50, h: 34, label: state.status === 'paused' ? '▶' : '❚❚' });
  btns.push({ id: 'mute', x: 1214, y: 12, w: 50, h: 34, label: state.audio.muted ? 'MUTE' : 'SOUND' });
  CAMPAIGN.forEach((c, i) => btns.push({
    id: 'level:' + i, x: 648 + (i % 5) * 122, y: 404 + Math.floor(i / 5) * 30, w: 114, h: 24,
    label: c.name, active: state.mode === 'CAMPAIGN' && state.levelIdx === i,
  }));
  return btns;
}

function panel(ctx, x, y, w, h, title) {
  ctx.fillStyle = P.panel; ctx.strokeStyle = P.panelEdge; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.fill(); ctx.stroke();
  if (title) {
    ctx.fillStyle = P.ink; ctx.font = '700 13px ui-monospace, monospace'; ctx.textAlign = 'left';
    ctx.fillText(title, x + 12, y + 20);
  }
}
function chip(ctx, x, y, text, color = P.text, bg = 'rgba(10,36,64,0.92)') {
  ctx.font = '700 15px ui-monospace, monospace';
  const w = ctx.measureText(text).width + 18;
  ctx.fillStyle = bg; ctx.strokeStyle = P.panelEdge; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.roundRect(x, y, w, 30, 6); ctx.fill(); ctx.stroke();
  ctx.fillStyle = color; ctx.textAlign = 'left'; ctx.fillText(text, x + 9, y + 20);
  return w;
}

export function drawGame(ctx, s) {
  const W = 1280, H = 480;
  ctx.save();
  if (s.shake > 0) ctx.translate((hash2(s.frame, 1) - 0.5) * s.shake, (hash2(s.frame, 2) - 0.5) * s.shake);
  // Blueprint paper
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#0a2a4d'); grad.addColorStop(0.55, P.navy); grad.addColorStop(1, P.deep);
  ctx.fillStyle = grad; ctx.fillRect(-8, -8, W + 16, H + 16);
  ctx.strokeStyle = 'rgba(127,231,255,0.07)'; ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  for (let y = 0; y <= H; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

  drawHud(ctx, s);
  drawMaze(ctx, s);
  drawSide(ctx, s);
  if (s.status === 'win' || s.status === 'lose' || s.status === 'paused') drawOverlay(ctx, s);
  // Grade: vignette + screen-edge waterline creeping with the flood.
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, W * 0.72);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,4,12,0.55)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  const creep = s.waterFrac * 26;
  ctx.fillStyle = 'rgba(20,184,196,0.20)';
  ctx.fillRect(0, H - creep, W, creep); ctx.fillRect(0, 0, creep * 0.5, H); ctx.fillRect(W - creep * 0.5, 0, creep * 0.5, H);
  ctx.restore();
}

function drawHud(ctx, s) {
  ctx.textAlign = 'left';
  ctx.fillStyle = P.amberHot; ctx.font = '900 30px system-ui, sans-serif';
  ctx.fillText('FLOODRING', 18, 36);
  ctx.fillStyle = P.muted; ctx.font = '600 12.5px system-ui, sans-serif';
  ctx.fillText('The maze floods one ring at a time, outside-in. 3 keys open the center exit.', 18, 54);
  // Countline: 8 live numbers, every frame.
  const ringNow = Math.min(RINGS, Math.floor((s.t + s.drainOffset) / s.ringSec) + 1);
  const items = [
    [`RING ${ringNow}/${RINGS}`, P.ink],
    [`WATER ${Math.round(s.waterFrac * 100)}%`, '#4de3ff'],
    [`KEYS ${s.keysGot.filter(Boolean).length}/${KEYS_NEEDED}`, P.amberHot],
    [`DRAINS ${s.drainsLeft}`, P.green],
    [`TIME ${fmtTime(s.t)}`, P.text],
  ];
  let x = 318;
  for (const [text, color] of items) x += chip(ctx, x, 12, text, color) + 6;
  for (const b of layoutButtons(s).slice(0, 5)) {
    ctx.fillStyle = b.active ? P.amber : 'rgba(10,36,64,0.92)';
    ctx.strokeStyle = b.active ? P.amberHot : P.panelEdge; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = b.active ? '#231300' : P.text;
    ctx.font = '800 12px ui-monospace, monospace'; ctx.textAlign = 'center';
    ctx.fillText(b.label, b.x + b.w / 2, b.y + 21);
  }
  ctx.textAlign = 'left';
}

function drawMaze(ctx, s) {
  const { maze } = s;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(MAZE_X - 6, MAZE_Y - 6, COLS * CELL + 12, ROWS * CELL + 12, 10); ctx.clip();
  // Floor checker
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    ctx.fillStyle = (x + y) % 2 ? P.floor : P.floorAlt;
    ctx.fillRect(cellPx(x), cellPy(y), CELL, CELL);
  }
  // Flood: drowned cells deep, next ring rising translucent, foam on the edge.
  const tEff = s.t + s.drainOffset;
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const ft = floodTime(x, y, s.ringSec);
    if (tEff >= ft) { ctx.fillStyle = P.waterDeep; ctx.fillRect(cellPx(x), cellPy(y), CELL, CELL); }
    else if (tEff >= ft - s.ringSec) {
      const a = 0.10 + 0.34 * ((tEff - (ft - s.ringSec)) / s.ringSec);
      ctx.fillStyle = `rgba(20,184,196,${a.toFixed(3)})`;
      ctx.fillRect(cellPx(x), cellPy(y), CELL, CELL);
    }
    if (isFlooded(x, y, s.t, s.ringSec, s.drainOffset)) {
      const dryNeighbor = [[1,0],[-1,0],[0,1],[0,-1]].some(([dx, dy]) =>
        x + dx >= 0 && y + dy >= 0 && x + dx < COLS && y + dy < ROWS &&
        !isFlooded(x + dx, y + dy, s.t, s.ringSec, s.drainOffset));
      if (dryNeighbor) {
        ctx.fillStyle = P.foam;
        for (let i = 0; i < 3; i++) {
          const hx = hash2(x * 3 + i, y, s.frame >> 3), hy = hash2(x, y * 3 + i, s.frame >> 3);
          ctx.globalAlpha = 0.35 + hx * 0.6;
          ctx.beginPath(); ctx.arc(cellPx(x) + 2 + hx * 6, cellPy(y) + 2 + hy * 6, 1.1 + hy * 1.3, 0, 7); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }
  }
  // Explored tint: where you have been reads brighter (the map fills as you go).
  ctx.fillStyle = 'rgba(127,231,255,0.10)';
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++)
    if (s.explored[idx(x, y)]) ctx.fillRect(cellPx(x), cellPy(y), CELL, CELL);
  // Path preview (click a cell): dashed amber route with ETA.
  if (s.pathPreview.length > 1) {
    ctx.strokeStyle = P.amber; ctx.lineWidth = 2.4; ctx.setLineDash([6, 5]);
    ctx.beginPath();
    s.pathPreview.forEach(([x, y], i) => {
      const px = cellPx(x) + 5, py = cellPy(y) + 5;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    });
    ctx.stroke(); ctx.setLineDash([]);
  }
  // Walls: cyan ink.
  ctx.strokeStyle = P.wall; ctx.lineWidth = 2; ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(127,231,255,0.55)'; ctx.shadowBlur = 3;
  ctx.beginPath();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const w = maze.walls[idx(x, y)], px = cellPx(x), py = cellPy(y);
    if (w & 1) { ctx.moveTo(px, py); ctx.lineTo(px + CELL, py); }
    if (w & 8) { ctx.moveTo(px, py); ctx.lineTo(px, py + CELL); }
    if (x === COLS - 1 && (w & 2)) { ctx.moveTo(px + CELL, py); ctx.lineTo(px + CELL, py + CELL); }
    if (y === ROWS - 1 && (w & 4)) { ctx.moveTo(px, py + CELL); ctx.lineTo(px + CELL, py + CELL); }
  }
  ctx.stroke(); ctx.shadowBlur = 0;
  // Ring boundary guides (the shrinking safe zone, drawn as blueprint arcs).
  ctx.strokeStyle = 'rgba(255,176,46,0.35)'; ctx.lineWidth = 1.4; ctx.setLineDash([8, 7]);
  for (let r = 1; r < RINGS; r++) {
    const inset = r * 6;
    ctx.strokeRect(cellPx(inset), cellPy(inset / 1.48), (COLS - inset * 2) * CELL, (ROWS - inset * 2 / 1.48) * CELL);
  }
  ctx.setLineDash([]);
  drawMarkers(ctx, s);
  // Ghost of the best/solver run.
  if (s.ghostPos) {
    ctx.fillStyle = P.ghost;
    ctx.beginPath(); ctx.arc(cellPx(s.ghostPos.x) + 5, cellPy(s.ghostPos.y) + 5, 4.2, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(216,251,255,0.8)'; ctx.font = '700 9px ui-monospace, monospace'; ctx.textAlign = 'center';
    ctx.fillText('GHOST', cellPx(s.ghostPos.x) + 5, cellPy(s.ghostPos.y) - 4);
  }
  // Player trail + body.
  s.trail.forEach((p, i) => {
    ctx.fillStyle = `rgba(255,176,46,${(i / s.trail.length) * 0.35})`;
    ctx.beginPath(); ctx.arc(cellPx(p.x) + 5, cellPy(p.y) + 5, 3.4, 0, 7); ctx.fill();
  });
  const px = cellPx(s.player.x) + 5, py = cellPy(s.player.y) + 5;
  ctx.shadowColor = P.amber; ctx.shadowBlur = 14;
  ctx.fillStyle = P.amber; ctx.beginPath(); ctx.arc(px, py, 7.6, 0, 7); ctx.fill();
  ctx.shadowBlur = 0; ctx.fillStyle = '#fff7e0';
  ctx.beginPath(); ctx.arc(px, py, 2.8, 0, 7); ctx.fill();
  ctx.strokeStyle = '#231300'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(px, py);
  ctx.lineTo(px + Math.cos(s.facing) * 9, py + Math.sin(s.facing) * 9); ctx.stroke();
  // Particles + floaters.
  for (const p of s.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.font = '900 17px ui-monospace, monospace'; ctx.textAlign = 'center';
  for (const f of s.floaters) {
    ctx.globalAlpha = Math.max(0, f.life / f.maxLife);
    ctx.fillStyle = f.color; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  ctx.strokeStyle = P.panelEdge; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(MAZE_X - 6, MAZE_Y - 6, COLS * CELL + 12, ROWS * CELL + 12, 10); ctx.stroke();
  if (s.toast && s.t < 6 && s.status === 'play') {
    ctx.font = '800 15px ui-monospace, monospace'; ctx.textAlign = 'center';
    const w = ctx.measureText(s.toast).width + 28;
    ctx.fillStyle = 'rgba(4,16,31,0.88)'; ctx.strokeStyle = P.amber;
    ctx.beginPath(); ctx.roundRect(MAZE_X + 300 - w / 2, MAZE_Y + 12, w, 32, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = P.amberHot; ctx.fillText(s.toast, MAZE_X + 300, MAZE_Y + 33);
  }
}

function drawMarkers(ctx, s) {
  const { maze } = s;
  // Start
  ctx.fillStyle = P.green; ctx.font = '800 9px ui-monospace, monospace'; ctx.textAlign = 'center';
  ctx.fillText('START', cellPx(maze.start.x) + 5, cellPy(maze.start.y) - 3);
  ctx.strokeStyle = P.green; ctx.lineWidth = 1.6;
  ctx.strokeRect(cellPx(maze.start.x) + 1, cellPy(maze.start.y) + 1, 8, 8);
  // Keys: amber diamonds with a numbered tag.
  maze.keys.forEach((k, i) => {
    if (s.keysGot[i]) return;
    const px = cellPx(k.x) + 5, py = cellPy(k.y) + 5;
    const bob = Math.sin(s.frame / 14 + i * 2) * 1.6;
    ctx.shadowColor = P.amber; ctx.shadowBlur = 12;
    ctx.fillStyle = P.amberHot;
    ctx.beginPath();
    ctx.moveTo(px, py - 7 + bob); ctx.lineTo(px + 5, py + bob);
    ctx.lineTo(px, py + 7 + bob); ctx.lineTo(px - 5, py + bob); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#231300'; ctx.font = '900 8px ui-monospace, monospace';
    ctx.fillText(String(i + 1), px, py + 3 + bob);
    ctx.fillStyle = P.amberHot; ctx.font = '800 9px ui-monospace, monospace';
    ctx.fillText('KEY ' + (i + 1), px, py - 11 + bob);
  });
  // Drains: teal whirlpools that push the flood back one ring.
  maze.drains.forEach((d, i) => {
    if (s.drainsUsed[i]) return;
    const px = cellPx(d.x) + 5, py = cellPy(d.y) + 5;
    ctx.strokeStyle = '#4de3ff'; ctx.lineWidth = 2;
    for (let r = 7; r >= 2; r -= 2.5) {
      ctx.beginPath();
      ctx.arc(px, py, r, s.frame / 18 + r, s.frame / 18 + r + 4.4); ctx.stroke();
    }
    ctx.fillStyle = '#4de3ff'; ctx.font = '800 9px ui-monospace, monospace';
    ctx.fillText('DRAIN −1 RING', px, py - 12);
  });
  // Exit: amber gate at the center, locked until 3 keys.
  const ex = cellPx(maze.exit.x) + 5, ey = cellPy(maze.exit.y) + 5;
  const unlocked = s.keysGot.every(Boolean);
  ctx.shadowColor = unlocked ? P.green : P.amber; ctx.shadowBlur = 16;
  ctx.strokeStyle = unlocked ? P.green : P.amber; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(ex, ey, 13 + Math.sin(s.frame / 10) * 1.6, 0, 7); ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.fillStyle = unlocked ? P.green : P.amberHot;
  ctx.font = '900 11px ui-monospace, monospace';
  ctx.fillText(unlocked ? 'EXIT OPEN' : `EXIT 🔒 ${s.keysGot.filter(Boolean).length}/3`, ex, ey - 19);
  ctx.font = '900 14px system-ui, sans-serif';
  ctx.fillText('⚑', ex, ey + 5);
}

function drawSide(ctx, s) {
  // Minimap: explored cells + flood overlay (the map that fills as you go).
  panel(ctx, 632, 70, 308, 202, `MAP — EXPLORED ${Math.round(s.exploredFrac * 100)}% · FLOOD ${Math.round(s.waterFrac * 100)}%`);
  const mx = 644, my = 98, mw = 284, mh = 160, cw = mw / COLS, ch = mh / ROWS;
  ctx.fillStyle = '#06182c'; ctx.fillRect(mx, my, mw, mh);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const flooded = isFlooded(x, y, s.t, s.ringSec, s.drainOffset);
    if (flooded) { ctx.fillStyle = 'rgba(20,184,196,0.75)'; ctx.fillRect(mx + x * cw, my + y * ch, cw, ch); }
    else if (s.explored[idx(x, y)]) { ctx.fillStyle = 'rgba(127,231,255,0.5)'; ctx.fillRect(mx + x * cw, my + y * ch, cw, ch); }
  }
  const dot = (x, y, color, r = 3) => {
    ctx.fillStyle = color; ctx.beginPath();
    ctx.arc(mx + (x + 0.5) * cw, my + (y + 0.5) * ch, r, 0, 7); ctx.fill();
  };
  s.maze.keys.forEach((k, i) => { if (!s.keysGot[i]) dot(k.x, k.y, P.amberHot, 3.4); });
  s.maze.drains.forEach((d, i) => { if (!s.drainsUsed[i]) dot(d.x, d.y, '#4de3ff', 3); });
  dot(s.maze.exit.x, s.maze.exit.y, P.green, 4);
  dot(s.player.x, s.player.y, '#ffffff', 3.6);
  ctx.fillStyle = P.muted; ctx.font = '600 11px ui-monospace, monospace'; ctx.textAlign = 'left';
  ctx.fillText('■ explored  ■ flood  ● key  ● drain  ● exit', mx, my + mh + 14);

  // Objective + flood clock.
  panel(ctx, 952, 70, 310, 202, 'OBJECTIVE — BEAT THE RINGS');
  const rows = [
    [`◆ KEYS  ${s.keysGot.filter(Boolean).length}/${KEYS_NEEDED}`, s.keysGot.every(Boolean) ? P.green : P.amberHot],
    [`◎ DRAINS LEFT  ${s.drainsLeft}  (each −1 ring)`, P.ink],
    [`⚑ EXIT  ${s.keysGot.every(Boolean) ? 'OPEN — GO CENTER' : 'LOCKED AT CENTER'}`, s.keysGot.every(Boolean) ? P.green : P.text],
    [`✓ SOLVABLE — route ${s.maze.solverPath} cells / ${s.maze.solverSec.toFixed(1)}s`, P.green],
    [`◷ FLOOD ETA ${s.floodEta} · YOUR ETA ${s.pathEta}`, P.text],
  ];
  ctx.font = '700 12.5px ui-monospace, monospace';
  rows.forEach(([text, color], i) => { ctx.fillStyle = color; ctx.fillText(text, 966, 104 + i * 24); });
  // Ring gauge: 5 segments draining toward the center.
  const tEff = s.t + s.drainOffset;
  for (let r = 0; r < RINGS; r++) {
    const x = 966 + r * 57, y = 232, w = 50, h = 22;
    const frac = Math.max(0, Math.min(1, (tEff - r * s.ringSec) / s.ringSec));
    ctx.fillStyle = '#06182c'; ctx.strokeStyle = P.panelEdge;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = frac >= 1 ? '#0e7490' : frac > 0 ? '#22d3ee' : 'rgba(127,231,255,0.15)';
    if (frac > 0) { ctx.beginPath(); ctx.roundRect(x + 2, y + 2, (w - 4) * frac, h - 4, 4); ctx.fill(); }
    ctx.fillStyle = P.text; ctx.font = '800 11px ui-monospace, monospace'; ctx.textAlign = 'center';
    ctx.fillText('R' + (r + 1), x + w / 2, y + 15);
  }
  ctx.textAlign = 'left'; ctx.fillStyle = P.muted; ctx.font = '600 11.5px ui-monospace, monospace';
  const nextIn = Math.max(0, (Math.floor(tEff / s.ringSec) + 1) * s.ringSec - tEff);
  ctx.fillText(`next ring in ${nextIn.toFixed(1)}s · clock ${s.ringSec.toFixed(1)}s · seed ${s.seed}`, 966, 268);

  // Stats, splits, campaign, controls.
  panel(ctx, 632, 282, 630, 188, `RUN — ${s.mode} · ${s.levelName} · seed ${s.seed}`);
  const stats = [
    ['TIME', fmtTime(s.t)], ['BEST', fmtTime(s.best)], ['MOVES', String(s.moves)],
    ['CELLS FLOODED', `${s.floodedCells}/2400`], ['EXPLORED', `${Math.round(s.exploredFrac * 100)}%`],
    ['GHOST', s.ghostLabel],
  ];
  stats.forEach(([k, v], i) => {
    const x = 648 + (i % 3) * 204, y = 316 + Math.floor(i / 3) * 26;
    ctx.fillStyle = P.muted; ctx.font = '700 11px ui-monospace, monospace'; ctx.fillText(k, x, y);
    ctx.fillStyle = P.text; ctx.font = '800 15px ui-monospace, monospace'; ctx.fillText(v, x + 104, y);
  });
  ctx.fillStyle = P.amberHot; ctx.font = '700 12.5px ui-monospace, monospace';
  const splitText = s.splits.length
    ? 'KEY SPLITS  ' + s.splits.map((sp, i) => `K${i + 1} ${fmtTime(sp)}`).join('   ')
    : 'KEY SPLITS  —  grab a key to start the clock splits';
  ctx.fillText(splitText, 648, 382);
  for (const b of layoutButtons(s).slice(5)) {
    ctx.fillStyle = b.active ? P.amber : 'rgba(10,36,64,0.9)';
    ctx.strokeStyle = b.active ? P.amberHot : P.panelEdge; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(b.x, b.y, b.w, b.h, 6); ctx.fill(); ctx.stroke();
    ctx.fillStyle = b.active ? '#231300' : P.muted;
    ctx.font = '700 10.5px ui-monospace, monospace'; ctx.textAlign = 'center';
    ctx.fillText(b.label, b.x + b.w / 2, b.y + 16);
  }
  ctx.textAlign = 'left'; ctx.fillStyle = P.muted; ctx.font = '600 12px ui-monospace, monospace';
  ctx.fillText('WASD move · click = path + ETA · Space follow · P pause · R restart · M mute', 648, 462);
}

function drawOverlay(ctx, s) {
  const x = 140, y = 108, w = 400, h = 272;
  ctx.fillStyle = 'rgba(4,16,31,0.92)'; ctx.strokeStyle = s.status === 'win' ? P.green : s.status === 'lose' ? P.red : P.amber;
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill(); ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = s.status === 'win' ? P.green : s.status === 'lose' ? P.red : P.amberHot;
  ctx.font = '900 33px system-ui, sans-serif';
  ctx.fillText(s.status === 'win' ? `ESCAPED — RANK ${s.rank}` : s.status === 'lose' ? 'DROWNED' : 'PAUSED', x + w / 2, y + 56);
  ctx.fillStyle = P.text; ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText(s.endLine || '', x + w / 2, y + 84);
  const rows = [
    ['TIME', fmtTime(s.t)], ['BEST', fmtTime(s.best)], ['MOVES', String(s.moves)],
    ['KEYS', `${s.keysGot.filter(Boolean).length}/3`], ['DRAINS USED', String(s.drainsUsed.filter(Boolean).length)],
    ['WATER', `${Math.round(s.waterFrac * 100)}% of 2400 cells`],
    ['SOLVER ROUTE', `${s.maze.solverPath} cells / ${s.maze.solverSec.toFixed(1)}s`],
  ];
  ctx.font = '700 14px ui-monospace, monospace';
  rows.forEach(([k, v], i) => {
    ctx.textAlign = 'left'; ctx.fillStyle = P.muted; ctx.fillText(k, x + 52, y + 116 + i * 20);
    ctx.textAlign = 'right'; ctx.fillStyle = P.text; ctx.fillText(v, x + w - 52, y + 116 + i * 20);
  });
  ctx.textAlign = 'center'; ctx.fillStyle = P.amberHot; ctx.font = '800 14px ui-monospace, monospace';
  ctx.fillText(s.status === 'paused' ? 'P resume · R restart' : 'ENTER next · R retry · pick a maze →', x + w / 2, y + h - 16);
  ctx.textAlign = 'left';
}
