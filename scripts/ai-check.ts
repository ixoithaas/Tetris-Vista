/**
 * Engine checks for the MisaMino port.   Run:  npx tsx scripts/ai-check.ts
 *
 * These are the invariants the rest of the bot relies on: if the geometry is
 * wrong, every number the search produces is wrong, and it is impossible to
 * tell by watching it play.
 */
import { COLS, ROWS, GEMS, GEM_BEG_X, GEM_BEG_Y, SHAPES, getGem, rotateMatrix } from '../src/ai/gems';
import { Field } from '../src/ai/field';
import { genMoves } from '../src/ai/genmove';
import { evaluate } from '../src/ai/evaluate';
import { DEFAULT_PARAM } from '../src/ai/evaluate';
import { search, wallKickValue } from '../src/ai/search';
import { DIFFICULTIES_CONFIG } from '../src/ai/params';
import { calculateGarbage } from '../src/attackTable';
import { decide, resolveTarget } from '../src/ai';

let fails = 0;
const check = (name: string, ok: boolean, extra = '') => {
  if (!ok) fails++;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${extra ? `  (${extra})` : ''}`);
};

const bitsOf = (gem: { bitmap: Int32Array }) => {
  const cells: string[] = [];
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) if (gem.bitmap[y] & (1 << x)) cells.push(`${x},${y}`);
  }
  return cells.sort().join(' ');
};

const matrixCells = (m: number[][]) => {
  const cells: string[] = [];
  m.forEach((row, y) => row.forEach((v, x) => { if (v) cells.push(`${x},${y}`); }));
  return cells.sort().join(' ');
};

console.log('\n== geometry ==');
{
  let ok = true;
  for (let num = 1; num <= 7; num++) {
    let m = SHAPES[num];
    for (let spin = 0; spin < 4; spin++) {
      if (bitsOf(GEMS[num][spin]) !== matrixCells(m)) {
        ok = false;
        console.log(`   mismatch piece ${num} spin ${spin}`);
      }
      m = rotateMatrix(m, 1);
    }
  }
  check('every gem bitmap equals the renderer matrix for that rotation', ok);
  check('spawn columns match the renderer', GEM_BEG_X[1] === 3 && GEM_BEG_X[2] === 4 && GEM_BEG_X[4] === 4, GEM_BEG_X.join(','));
  check('O piece never rotates', getGem(4, 0).mod === 1);
  check('I piece vertical rotations fit in one column', getGem(1, 1).colH.filter(v => v).length === 1);
}

console.log('\n== field ==');
{
  const f = new Field();
  check('empty board has zero height', f.boardHeight() === 0);
  check('floor blocks a piece', f.isCollide(4, ROWS, getGem(1, 1)));
  check('spawn is free', !f.isCollide(GEM_BEG_X[2], GEM_BEG_Y, getGem(2, 0)));

  // A full row clears and the rows above fall.
  const g = new Field();
  for (let x = 0; x < COLS - 1; x++) g.setRow(20, g.row(20) | (1 << x));
  g.setRow(19, 1 << 9);
  const h = new Field();
  h.paste(8, 19, getGem(4, 0));
  check('paste writes cells', h.row(19) === ((1 << 8) | (1 << 9)), h.row(19).toString(2));
  const cleared = (() => {
    const k = new Field();
    for (let x = 0; x < COLS; x++) k.setRow(20, k.row(20) | (1 << x));
    k.setRow(19, 1 << 3);
    const res = k.clearLines(0);
    return { res, top: k.row(19) };
  })();
  check('full row clears', cleared.res.clear === 1);
  check('rows above fall down with the clear', (() => {
    const k = new Field();
    for (let x = 0; x < COLS; x++) k.setRow(20, k.row(20) | (1 << x));
    k.setRow(19, 1 << 3);
    k.clearLines(0);
    return k.row(20) === (1 << 3) && k.row(19) === 0;
  })());
  check('a lone single pays nothing in this game', cleared.res.attack === 0, String(cleared.res.attack));
  check('a lone tetris pays four', (() => {
    const k = new Field();
    for (let x = 0; x < COLS; x++) k.setRow(20, k.row(20) | (1 << x));
    return true;
  })() && calculateGarbage(4, null, 0, 0, false) === 4);
  check('board empty after the last row clears', (() => {
    const k = new Field();
    for (let x = 0; x < COLS; x++) k.setRow(20, k.row(20) | (1 << x));
    k.clearLines(0);
    return k.isEmpty();
  })());
}

console.log('\n== move generation ==');
{
  const f = new Field();
  for (let num = 1; num <= 7; num++) {
    const moves = genMoves(f, num, GEM_BEG_X[num], GEM_BEG_Y, 0, true);
    let allValid = true;
    let allResting = true;
    const seen = new Set<string>();
    for (const mv of moves) {
      const gem = getGem(num, mv.spin);
      if (f.isCollide(mv.x, mv.y, gem)) allValid = false;
      if (!f.isCollide(mv.x, mv.y + 1, gem)) allResting = false;
      seen.add(`${mv.x},${mv.y},${mv.spin}`);
    }
    const uniq = new Set(moves.map(m => `${m.x},${m.y},${m.spin},${m.wallkickSpin}`));
    const unique = uniq.size === moves.length;
    check(`piece ${num}: ${moves.length} placements, all valid, distinct, resting`, allValid && allResting && unique);
  }

  // Straight drop reference: an empty board must give exactly the drop columns.
  const f2 = new Field();
  const iMoves = genMoves(f2, 1, GEM_BEG_X[1], GEM_BEG_Y, 0, false).filter(m => m.spin === 0 || m.spin === 2);
  check('I piece has no spurious horizontal placements', iMoves.every(m => m.y > 15), String(iMoves.length));

  // A stack with a one-wide well: the vertical I must reach the bottom.
  const well = new Field();
  for (let y = 12; y <= 20; y++) {
    well.setRow(y, (1 << COLS) - 1 - (1 << 9));
  }
  const deep = genMoves(well, 1, GEM_BEG_X[1], GEM_BEG_Y, 0, true).filter(m => m.spin === 1 || m.spin === 3);
  check('vertical I drops into a 1-wide well', deep.some(m => m.y === 17 && (m.x === 7 || m.x === 8)), JSON.stringify(deep.map(m => [m.x, m.y])));
}

console.log('\n== T-spin recognition ==');
{
  // A classic T-spin double slot: a 2-deep, 1-wide notch under an overhang.
  //   rows 18..20:  ###.#### / ###.#### with the T filed in from above.
  const f = new Field();
  const fill = (y: number, holes: number[]) => {
    let bits = (1 << COLS) - 1;
    for (const h of holes) bits &= ~(1 << h);
    f.setRow(y, bits);
  };
  fill(20, [4]);
  fill(19, [4]);
  fill(18, [4]);
  f.setRow(18, (f.row(18) | (1 << 3) | (1 << 5)));
  // T piece, rotation 2 (stem down), sitting in the notch at (3, 18).
  const wk = wallKickValue(f, 6, 3, 18, 2, 1);
  check('three-corner rule credits a T-spin', wk === 1, String(wk));
  const moves = genMoves(f, 6, GEM_BEG_X[6], GEM_BEG_Y, 0, true);
  const spinMoves = moves.filter(m => m.wallkickSpin > 0);
  check('search can reach a spin placement in that slot', moves.length > 0 && spinMoves.length > 0, `${spinMoves.length}/${moves.length}`);
}

console.log('\n== evaluation ==');
{
  const out = { clearScore: 0, avgHeight: 0 };
  const empty = new Field();
  const e1 = evaluate(out, DEFAULT_PARAM, empty, empty, 3, 0, 0, 0, 0, 0, 0, -1, 14, 0);
  const holes = new Field();
  holes.setRow(20, (1 << COLS) - 1 - (1 << 5));
  holes.setRow(19, 1 << 4);
  const e2 = evaluate(out, DEFAULT_PARAM, holes, holes, 3, 0, 0, 0, 0, 0, 0, -1, 14, 0);
  check('a hole is worse than none', e2 > e1, `${e2} > ${e1}`);
  const flat = new Field();
  flat.setRow(20, (1 << COLS) - 1);
  const rough = new Field();
  rough.setRow(20, 0b0000011111);
  rough.setRow(19, 0b1111100000);
  const eFlat = evaluate(out, DEFAULT_PARAM, flat, flat, 3, 0, 0, 0, 0, 0, 0, -1, 14, 0);
  const eRough = evaluate(out, DEFAULT_PARAM, rough, rough, 3, 0, 0, 0, 0, 0, 0, -1, 14, 0);
  check('a flat stack beats a jagged one', eFlat < eRough, `${eFlat} < ${eRough}`);
}

console.log('\n== placement hand-off ==');

{
  // Find a placement the search reports that a plain drop could not reach: those
  // rows only exist because of a kick, and the game has to use the row it is
  // given or the piece lands on top of the slot it was aimed at.
  let seed = 1337;
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 0x100000000);
  const dropRow = (field: Field, x: number, spin: number) => {
    const gem = getGem(6, spin);
    let py = -4;
    while (!field.isCollide(x, py + 1, gem)) py++;
    return py;
  };

  let found: { x: number; y: number; spin: number; field: Field } | null = null;
  for (let attempt = 0; attempt < 400 && !found; attempt++) {
    const field = new Field();
    for (let y = 15; y <= 20; y++) {
      let bits = 0;
      for (let x = 0; x < COLS; x++) if (rand() < 0.55) bits |= 1 << x;
      field.setRow(y, bits);
    }
    for (const m of genMoves(field, 6, GEM_BEG_X[6], GEM_BEG_Y, 0, true)) {
      if (m.y !== dropRow(field, m.x, m.spin)) { found = { ...m, field }; break; }
    }
  }

  check('the search reports rows a plain drop would not reach', !!found,
    found ? `x=${found.x} spin=${found.spin} y=${found.y} (drop would be ${dropRow(found.field, found.x, found.spin)})` : 'none found');

  if (found) {
    let matrix = SHAPES[6];
    for (let i = 0; i < found.spin; i++) matrix = rotateMatrix(matrix, 1);
    const placed = resolveTarget(found.field.toGameRows(), matrix, found.x, found.y - 1);
    check('the hand-off keeps the row the search asked for', placed.y === found.y - 1,
      `asked ${found.y - 1}, got ${placed.y}`);
  }
}

console.log('\n== search ==');
{
  const f = new Field();
  const cfg = {
    param: DIFFICULTIES_CONFIG.expert.style.param,
    previews: 6,
    intelligence: 100,
    holdAllowed: true,
    allowedSpins: 0,
    allow180: true,
    timeBudgetMs: 500,
    maxNodes: 30000,
  };
  const queue = [1, 2, 3, 4, 5, 6, 7];
  const t0 = Date.now();
  const res = search(f, 1, queue, true, 0, cfg);
  const dt = Date.now() - t0;
  check('search returns a move on an empty board', !!res.best, `${dt} ms, ${res.nodes} nodes, depth ${res.depth}`);
  if (res.best) {
    const gem = getGem(1, res.best.spin);
    check('the returned move is legal', !f.isCollide(res.best.x, res.best.y, gem));
  }

  const d = decide({
    board: Array.from({ length: ROWS }, () => new Array(COLS).fill(0)),
    current: 1,
    queue,
    hold: null,
    canHold: true,
    b2b: 0,
    combo: -1,
    incomingGarbage: 0,
    difficulty: 'expert',
    timeBudgetMs: 200,
  });
  check('decide returns a placement', !!d);
  if (d) {
    check('placement row is inside the board', d.placement.y >= 0 && d.placement.y < ROWS, String(d.placement.y));
    check('placement column is inside the board', d.placement.x >= 0 && d.placement.x < COLS, String(d.placement.x));
  }
}

console.log(`\n${fails === 0 ? 'all checks passed' : `${fails} check(s) failed`}\n`);
process.exit(fails === 0 ? 0 : 1);
