import { decide } from '../../src/ai';
import { COLS, ROWS, matrixFor } from "../../src/ai/gems";
import { DIFFICULTIES_CONFIG } from '../../src/ai/params';

const emptyBoard = () => Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
const collides = (board: number[][], rotation: number, x: number, y: number) => {
  const m = matrixFor(curType, rotation);
  for (let yy = 0; yy < m.length; yy++) for (let xx = 0; xx < m[yy].length; xx++) {
    if (!m[yy][xx]) continue;
    const by = y + yy, bx = x + xx;
    if (by < 0) continue;
    if (bx < 0 || bx >= COLS || by >= ROWS) return true;
    if (board[by][bx]) return true;
  }
  return false;
};
let curType = 1;
const show = (b: number[][]) => b.map(r => r.map(v => v ? '#' : '.').join('')).join('\n');

const board = emptyBoard();
const queue = [3, 4, 5, 6, 7, 1, 2, 3, 4, 5, 6, 7, 1];
let hold: number | null = null;
for (let n = 0; n < 14; n++) {
  curType = queue.shift()!;
  const d = decide({
    board, current: curType, queue: queue.slice(0, 5), hold, canHold: true,
    b2b: 0, combo: -1, incomingGarbage: 0, difficulty: 'expert',
    preset: { ...DIFFICULTIES_CONFIG.expert, blunder: 0 },
  });
  if (!d) { console.log('no decision'); break; }
  console.log(`piece ${curType} -> x=${d.placement.x} y=${d.placement.y} rot=${d.placement.rotation} spin=${d.placement.spin} hold=${d.useHold} "${d.label}" (${d.nodes} nodes, ${d.depth} deep, ${d.elapsedMs.toFixed(1)}ms)`);
  const m = matrixFor(curType, d.placement.rotation);
  const bad = collides(board, d.placement.rotation, d.placement.x, d.placement.y);
  if (bad) console.log('  *** ILLEGAL PLACEMENT ***');
  m.forEach((row, yy) => row.forEach((v, x2) => { if (v && board[d.placement.y + yy]) board[d.placement.y + yy][d.placement.x + x2] = curType; }));
  let cleared = 0;
  for (let y = ROWS - 1; y >= 0; y--) if (board[y].every(v => v)) { board.splice(y, 1); board.unshift(new Array(COLS).fill(0)); cleared++; y++; }
  if (cleared) console.log(`  cleared ${cleared}`);
  if (n % 3 === 2) console.log(show(board) + '\n');
}
