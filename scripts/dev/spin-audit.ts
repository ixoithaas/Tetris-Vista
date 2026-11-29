/**
 * Does the placement the bot asks for actually reach the game intact?
 * Run: npx tsx scripts/dev/spin-audit.ts
 *
 * Replays a game applying each decision the way App.tsx does — teleport to the
 * bot's own row when that is legal, otherwise hard-drop from above — and then
 * scores the spin with the game's own corner rule. The gap between "the search
 * thought it made a T-spin" and "the game granted one" is what this measures.
 */
import { decide } from '../../src/ai';
import { COLS, ROWS, SHAPES, matrixFor } from '../../src/ai/gems';
import { DIFFICULTIES_CONFIG } from '../../src/ai/params';
import { calculateGarbage } from '../../src/attackTable';

const emptyBoard = () => Array.from({ length: ROWS }, () => new Array(COLS).fill(0));

function collides(board: number[][], matrix: number[][], x: number, y: number) {
  for (let yy = 0; yy < matrix.length; yy++) for (let xx = 0; xx < matrix[yy].length; xx++) {
    if (!matrix[yy][xx]) continue;
    const by = y + yy, bx = x + xx;
    if (by < 0) continue;
    if (bx < 0 || bx >= COLS || by >= ROWS) return true;
    if (board[by][bx] !== 0) return true;
  }
  return false;
}

/** The game's rule, transcribed from App.tsx. */
function getSpinType(board: number[][], typeId: number, x: number, y: number, rot: number, kickIndex: number) {
  if (typeId !== 6) return null;
  const corners = [{ x, y }, { x: x + 2, y }, { x: x + 2, y: y + 2 }, { x, y: y + 2 }];
  const occupied = corners.map(c =>
    c.y < 0 || c.y >= ROWS || c.x < 0 || c.x >= COLS || board[c.y][c.x] !== 0);
  if (occupied.filter(Boolean).length < 3) return null;
  let front = 0;
  if (rot === 0) front = (occupied[0] ? 1 : 0) + (occupied[1] ? 1 : 0);
  else if (rot === 1) front = (occupied[1] ? 1 : 0) + (occupied[2] ? 1 : 0);
  else if (rot === 2) front = (occupied[2] ? 1 : 0) + (occupied[3] ? 1 : 0);
  else front = (occupied[3] ? 1 : 0) + (occupied[0] ? 1 : 0);
  if (kickIndex === 4) return 'normal';
  if (front === 2) return 'normal';
  return 'mini';
}

/** Mirrors resolveAiTarget in App.tsx. */
function resolveAiTarget(board: number[][], matrix: number[][], x: number, y: number) {
  if (!collides(board, matrix, x, y)) return { x, y, fellBack: false };
  let py = -matrix.length;
  while (!collides(board, matrix, x, py + 1)) py++;
  return { x, y: py, fellBack: true };
}

export function audit(seed: number, pieces = 300) {
  let rngState = (seed * 2654435761) >>> 0;
  const rand = () => ((rngState = (rngState * 1664525 + 1013904223) >>> 0) / 0x100000000);
  const bag: number[] = [];
  const draw = (n: number) => {
    while (bag.length < n) {
      const b = [1, 2, 3, 4, 5, 6, 7];
      for (let i = 6; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
      bag.push(...b);
    }
    return bag.splice(0, n);
  };

  let board = emptyBoard();
  let hold: number | null = null;
  let canHold = true;
  let b2b = 0, combo = -1;
  const queue = draw(8);

  const stats = { placed: 0, fellBack: 0, claimedSpin: 0, grantedSpin: 0, claimedMini: 0, grantedNormalForMini: 0, missed: 0 };
  const examples: string[] = [];

  for (let n = 0; n < pieces; n++) {
    const current = queue.shift() as number;
    while (queue.length < 6) queue.push(...draw(1));
    const d = decide({
      board, current, queue: queue.slice(0, 4), hold, canHold, b2b, combo,
      incomingGarbage: 0, difficulty: 'expert',
      preset: { ...DIFFICULTIES_CONFIG.expert, blunder: 0 },
      rng: rand,
    });
    if (!d) break;

    let type = current;
    if (d.useHold && canHold) {
      if (hold === null) { hold = current; type = queue.shift() as number; while (queue.length < 6) queue.push(...draw(1)); }
      else { const h = hold; hold = current; type = h; }
      canHold = false;
    }

    const matrix = matrixFor(type, d.placement.rotation);
    const legal = !collides(board, matrix, d.placement.x, d.placement.y);
    const at = resolveAiTarget(board, matrix, d.placement.x, d.placement.y);
    if (at.fellBack) stats.fellBack++;

    // App only marks the move as a rotation when the search claimed a spin; a
    // plain placement is a hard drop, which can never be a spin.
    const kickIndex = d.placement.spin === 'mini' ? 0 : 4;
    const granted = d.placement.spin
      ? getSpinType(board, type, at.x, at.y, d.placement.rotation, kickIndex)
      : null;
    if (d.placement.spin) stats.claimedSpin++;
    if (d.placement.spin === 'mini') stats.claimedMini++;
    if (granted) stats.grantedSpin++;
    if (granted === 'normal' && d.placement.spin === 'mini') stats.grantedNormalForMini++;
    if (d.placement.spin && !granted) {
      stats.missed++;
      if (examples.length < 6) {
        examples.push(
          `  piece ${n} type=${type}: bot asked spin=${d.placement.spin} @(${d.placement.x},${d.placement.y}) r=${d.placement.rotation} ` +
          `legal=${legal} fellBack=${at.fellBack} -> landed (${at.x},${at.y}) granted=${granted} score=${d.score.toFixed(0)}`,
        );
      }
    }

    // apply whatever actually landed
    const m = matrixFor(type, d.placement.rotation);
    m.forEach((row, yy) => row.forEach((v, xx) => {
      const by = at.y + yy, bx = at.x + xx;
      if (v && by >= 0 && by < ROWS && bx >= 0 && bx < COLS) board[by][bx] = type;
    }));

    let cleared = 0;
    for (let y = ROWS - 1; y >= 0; y--) {
      if (board[y].every(v => v !== 0)) {
        board.splice(y, 1); board.unshift(new Array(COLS).fill(0)); cleared++; y++;
      }
    }
    if (cleared > 0) {
      combo++;
      const spin = getSpinType(board, type, at.x, at.y, d.placement.rotation, kickIndex);
      const att = calculateGarbage(cleared, spin, b2b > 0 ? b2b : 0, Math.max(0, combo), false);
      if (cleared === 4 || spin) b2b++; else b2b = 0;
      void att;
    } else combo = -1;
    canHold = true;
    stats.placed++;
  }
  return { stats, examples };
}

const total = { placed: 0, fellBack: 0, claimedSpin: 0, grantedSpin: 0, claimedMini: 0, grantedNormalForMini: 0, missed: 0 };
let ex: string[] = [];
for (const seed of [811, 1234, 5678]) {
  const { stats, examples } = audit(seed, 300);
  for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += stats[k];
  if (!ex.length) ex = examples;
}
console.log(`pieces placed      ${total.placed}`);
console.log(`needed hard-drop   ${total.fellBack}`);
console.log(`bot claimed spins  ${total.claimedSpin}  (${total.claimedMini} mini)`);
console.log(`game granted spins ${total.grantedSpin}`);
console.log(`claimed but lost   ${total.missed}`);
console.log(`mini upgraded      ${total.grantedNormalForMini}`);
if (ex.length) console.log(`\nexamples:\n${ex.join('\n')}`);
