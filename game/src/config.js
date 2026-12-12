// FLOODRING tuning. One palette ("Blueprint Drowned"), one grid, ten campaign mazes.
export const COLS = 60;
export const ROWS = 40;
export const CELL = 10;              // maze renders 600x400 px
export const RINGS = 5;
export const KEYS_NEEDED = 3;
export const DRAINS = 2;
export const PLAYER_SPEED = 9.2;     // cells per second
export const VIEW_W = 1280;
export const VIEW_H = 480;

export const PALETTE = {
  deep: '#04101f', navy: '#071c33', panel: '#0a2440', panelEdge: '#155e86',
  ink: '#7fe7ff', inkDim: '#2e7fa8', wall: '#9beaff', floor: '#0b2c4a',
  floorAlt: '#0d3355', water: 'rgba(20,184,196,0.55)', waterDeep: 'rgba(8,110,140,0.78)',
  foam: '#d8fbff', amber: '#ffb02e', amberHot: '#ffd166', red: '#ff5d5d',
  green: '#52ffa8', text: '#e8f7ff', muted: '#8fc3dd', ghost: 'rgba(216,251,255,0.55)',
};

// 10 named campaign mazes; the ring clock tightens 12.0s -> 7.5s across the campaign.
export const CAMPAIGN = [
  { name: '01 FIRST TIDE',    seed: 1101, ringSec: 12.0 },
  { name: '02 LOW QUAY',      seed: 2202, ringSec: 11.5 },
  { name: '03 SALT STAIRS',   seed: 3303, ringSec: 11.0 },
  { name: '04 DROWNED ARCH',  seed: 4404, ringSec: 10.5 },
  { name: '05 THE CISTERN',   seed: 5505, ringSec: 10.0 },
  { name: '06 GLASS HARBOR',  seed: 6606, ringSec: 9.5 },
  { name: '07 NINE BELLS',    seed: 7707, ringSec: 9.0 },
  { name: '08 UNDERCURRENT',  seed: 8808, ringSec: 8.5 },
  { name: '09 BLACKWATER',    seed: 9909, ringSec: 8.0 },
  { name: '10 LAST RING',     seed: 10110, ringSec: 7.5 },
];

export const MODES = ['CAMPAIGN', 'DAILY', 'RANDOM'];

export function fmtTime(sec) {
  if (!Number.isFinite(sec)) return '--:--.--';
  const m = Math.floor(sec / 60), s = sec - m * 60;
  return String(m).padStart(2, '0') + ':' + s.toFixed(2).padStart(5, '0');
}
export function dailySeed(date = new Date()) {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}
