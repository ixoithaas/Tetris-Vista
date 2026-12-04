/**
 * Plays complete games with the game's own rules and reports what the bot
 * achieves.   Run:  npx tsx scripts/scorecard.ts [pieces] [garbagePerPiece]
 *
 * This is the number that matters: how much garbage the bot sends per piece,
 * how often it dies, and that it actually builds the things it claims to
 * (tetrises, T-spins, all clears) rather than just surviving.
 */
import { COLS, ROWS, SHAPES, matrixFor } from '../src/ai/gems';
import { decide, Difficulty, DIFFICULTIES } from '../src/ai';
import type { BotPreset } from '../src/ai/params';
import { DIFFICULTIES_CONFIG } from '../src/ai/params';
import { calculateGarbage } from '../src/attackTable';


export interface Card {
  pieces: number;
  lines: number;
  sent: number;
  quads: number;
  tspins: number;
  tst: number;
  pcs: number;
  singles: number;
  doubles: number;
  triples: number;
  holds: number;
  maxH: number;
  holes: number;
  /** garbage rows actually added to the board */
  garbageTaken: number;
  /** highest combo index a clear used (0 = the first clear of a chain) */
  maxCombo: number;
  /** clears that happened at combo >= 2, and the attack they paid */
  comboClears: number;
  comboAttack: number;
  dead: boolean;
  ms: number;
  maxMs: number;
}

/** Deterministic 7-bag. */
function makeBag(seed: number) {
  let s = seed >>> 0;
  const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 0x100000000);
  const b: number[] = [];
  return (n: number) => {
    while (b.length < n) {
      const bag = [1, 2, 3, 4, 5, 6, 7];
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      b.push(...bag);
    }
    return b.splice(0, n);
  };
}

const emptyBoard = (): number[][] => Array.from({ length: ROWS }, () => new Array(COLS).fill(0));

const heightOf = (b: number[][]) => {
  for (let y = 0; y < ROWS; y++) if (b[y].some(v => v !== 0)) return ROWS - y;
  return 0;
};

const holesOf = (b: number[][]) => {
  let h = 0;
  for (let x = 0; x < COLS; x++) {
    let covered = false;
    for (let y = 0; y < ROWS; y++) {
      if (b[y][x] !== 0) covered = true;
      else if (covered) h++;
    }
  }
  return h;
};

export interface PlayOptions {
  /** hide the pending garbage from the bot, to measure what knowing costs */
  blindToGarbage?: boolean;
  /**
   * 'random' is what the game does: a fresh hole column in every row.
   * 'shared' is classic tetris: one column per dump, so the rows can be dug as
   * a well. Comparing the two says whether the bot's weakness is its play or
   * the shape of the garbage it is handed.
   */
  garbageHoles?: 'random' | 'shared';
}

export function playOut(
  difficulty: Difficulty,
  pieces: number,
  garbage = 0,
  seed = 811,
  preset?: BotPreset,
  opts: PlayOptions = {},
): Card {
  const cfg = preset ?? DIFFICULTIES_CONFIG[difficulty];
  const bag = makeBag(seed);
  let rngState = (seed * 2654435761) >>> 0;
  const rand = () => ((rngState = (rngState * 1664525 + 1013904223) >>> 0) / 0x100000000);

  let board = emptyBoard();
  let b2b = 0;
  let combo = -1;
  let hold: number | null = null;
  let canHold = true;
  let queue = bag(8);
  // Fractional garbage rates are kept in a carry so `garbage = 0.5` really means
  // one row every other piece instead of rounding up to one every piece.
  let incomingCarry = 0;
  let incoming = 0;
  let dead = false;

  const card: Card = {
    pieces: 0, lines: 0, sent: 0, quads: 0, tspins: 0, tst: 0, pcs: 0,
    singles: 0, doubles: 0, triples: 0, holds: 0, maxH: 0, holes: 0, garbageTaken: 0,
    maxCombo: 0, comboClears: 0, comboAttack: 0, dead: false, ms: 0, maxMs: 0,
  };

  for (let n = 0; n < pieces && !dead; n++) {
    const current = queue.shift() as number;
    while (queue.length < 6) queue.push(...bag(1));

    // The game applies queued garbage on lock, i.e. after this piece is placed.
    // So the bot decides on the pre-garbage board and can still cancel rows with
    // its clear — which is exactly how `incomingGarbage` reaches the search.
    const pending = incoming;
    let leftToApply = pending;
    incoming = 0;

    // top out if the spawn cell is occupied
    const spawnX = Math.floor(COLS / 2) - Math.floor(SHAPES[current][0].length / 2);
    if (collides(board, current, 0, spawnX, 0)) {
      if (process.env.DEBUG_DEATH) console.log(`piece ${n}: spawn blocked (h=${heightOf(board)})`);
      dead = true;
      break;
    }

    const t0 = performance.now();
    const decision = decide({
      board,
      current,
      queue: queue.slice(0, cfg.previews),
      hold,
      canHold,
      b2b,
      combo,
      incomingGarbage: opts.blindToGarbage ? 0 : pending,
      difficulty,
      preset: cfg,
      rng: rand,
    });
    const dt = performance.now() - t0;
    card.ms += dt;
    if (dt > card.maxMs) card.maxMs = dt;

    if (!decision) {
      if (process.env.DEBUG_DEATH) console.log(`piece ${n}: no decision (h=${heightOf(board)})`);
      dead = true;
      break;
    }

    let type = current;
    if (decision.useHold && canHold) {
      card.holds++;
      if (hold === null) {
        hold = current;
        type = queue.shift() as number;
        while (queue.length < 6) queue.push(...bag(1));
      } else {
        const swap = hold;
        hold = current;
        type = swap;
      }
      canHold = false;
    }

    const { x, y, rotation, spin } = decision.placement;
    const matrix = matrixFor(type, rotation);
    if (collides(board, type, rotation, x, y)) {
      if (process.env.DEBUG_DEATH) {
        console.log(`piece ${n}: illegal placement type=${type} (cur=${current} hold=${hold} useHold=${decision.useHold}) x=${x} y=${y} r=${rotation} h=${heightOf(board)}`);
        console.log(board.map((r, i) => `${String(i).padStart(2)} ${r.map(v => v ? '#' : '.').join('')}`).join('\n'));
      }
      // the decision was not applicable to the live board — treat it as a death
      // so the simulation never silently cheats
      dead = true;
      break;
    }
    merge(board, matrix, x, y);

    // clear
    let cleared = 0;
    for (let yy = ROWS - 1; yy >= 0; yy--) {
      if (board[yy].every(v => v !== 0)) {
        board.splice(yy, 1);
        board.unshift(new Array(COLS).fill(0));
        cleared++;
        yy++;
      }
    }

    if (cleared > 0) {
      card.lines += cleared;
      combo++;
      if (cleared === 1) card.singles++;
      else if (cleared === 2) card.doubles++;
      else if (cleared === 3) card.triples++;
      else card.quads++;
      if (spin) card.tspins++;
      if (spin === 'normal' && cleared === 3) card.tst++;

      const pc = board.every(row => row.every(v => v === 0));
      if (pc) card.pcs++;

      const b2bClear = cleared === 4 || spin !== null;
      const attack = calculateGarbage(cleared, spin, b2bClear ? b2b : 0, Math.max(0, combo), pc);
      card.sent += attack;
      card.maxCombo = Math.max(card.maxCombo, combo);
      if (combo >= 2) {
        card.comboClears++;
        card.comboAttack += attack;
      }
      // The game spends the attack on its own queued garbage first — a clear is
      // what cancels incoming rows, exactly as the search assumes.
      leftToApply = Math.max(0, leftToApply - attack);
      if (b2bClear) b2b++;
      else b2b = 0;
    } else {
      combo = -1;
    }
    if (leftToApply > 0) {
      board = applyGarbage(board, leftToApply, rand, opts.garbageHoles ?? 'random');
      card.garbageTaken += leftToApply;
    }
    // Garbage arrives at a fixed rate per piece, like an opponent's pressure.
    incomingCarry += garbage;
    const whole = Math.floor(incomingCarry);
    incomingCarry -= whole;
    incoming += whole;

    card.pieces++;
    card.maxH = Math.max(card.maxH, heightOf(board));
    canHold = true;
  }

  card.dead = dead;
  card.holes = holesOf(board);
  return card;
}

function collides(board: number[][], type: number, rotation: number, x: number, y: number): boolean {
  const m = matrixFor(type, rotation);
  for (let yy = 0; yy < m.length; yy++) {
    for (let xx = 0; xx < m[yy].length; xx++) {
      if (m[yy][xx] === 0) continue;
      const by = y + yy;
      const bx = x + xx;
      if (by < 0) continue;
      if (bx < 0 || bx >= COLS || by >= ROWS) return true;
      if (board[by][bx] !== 0) return true;
    }
  }
  return false;
}

function merge(board: number[][], m: number[][], x: number, y: number) {
  m.forEach((row, yy) => row.forEach((v, x2) => {
    if (v && board[y + yy]) board[y + yy][x + x2] = v;
  }));
}

function applyGarbage(
  board: number[][],
  lines: number,
  rand: () => number,
  holeMode: 'random' | 'shared' = 'random',
) {
  const b = board.map(r => [...r]);
  const sharedHole = Math.floor(rand() * COLS);
  for (let i = 0; i < lines; i++) {
    b.shift();
    const hole = holeMode === 'shared' ? sharedHole : Math.floor(rand() * COLS);
    const row = new Array(COLS).fill(8);
    row[hole] = 0;
    b.push(row);
  }
  return b;
}

/* ------------------------------------------------------------------ */

const args = process.argv.slice(2);
const PIECES = Number(args[0] ?? 400);
const GARBAGE = Number(args[1] ?? 0);
const SEEDS = [811, 1234, 5678, 99, 4242];

const rows = [] as { difficulty: Difficulty; card: Card; deaths: number }[];
for (const difficulty of DIFFICULTIES) {
  let cards: Card[] = [];
  for (const seed of SEEDS) cards.push(playOut(difficulty, PIECES, GARBAGE, seed));
  const sum = cards.reduce((a, c) => ({
    ...a,
    pieces: a.pieces + c.pieces,
    lines: a.lines + c.lines,
    sent: a.sent + c.sent,
    quads: a.quads + c.quads,
    tspins: a.tspins + c.tspins,
    tst: a.tst + c.tst,
    pcs: a.pcs + c.pcs,
    singles: a.singles + c.singles,
    doubles: a.doubles + c.doubles,
    triples: a.triples + c.triples,
    holds: a.holds + c.holds,
    maxH: Math.max(a.maxH, c.maxH),
    holes: a.holes + c.holes,
    dead: a.dead || c.dead,
    ms: a.ms + c.ms,
    maxMs: Math.max(a.maxMs, c.maxMs),
  }), { ...cards[0], pieces: 0, lines: 0, sent: 0, quads: 0, tspins: 0, tst: 0, pcs: 0, singles: 0, doubles: 0, triples: 0, holds: 0, maxH: 0, holes: 0, dead: false, ms: 0, maxMs: 0 } as Card);
  const deaths = cards.filter(c => c.dead).length;
  rows.push({ difficulty, card: sum, deaths });
}

console.log(`\n=== ${PIECES} pieces x ${SEEDS.length} seeds, ${GARBAGE} garbage/piece ===`);
console.log('level    pieces deaths  lines   sent  sent/pc  tetris  tspin  tst   pc  maxH  holes  avg ms  max ms');
for (const { difficulty, card, deaths } of rows) {
  const per = card.sent / Math.max(1, card.pieces);
  console.log(
    `${difficulty.padEnd(8)} ${String(card.pieces).padStart(6)} ${String(deaths).padStart(6)} ` +
    `${String(card.lines).padStart(6)} ${String(card.sent).padStart(6)} ${per.toFixed(3).padStart(8)} ` +
    `${String(card.quads).padStart(7)} ${String(card.tspins).padStart(6)} ${String(card.tst).padStart(4)} ${String(card.pcs).padStart(4)} ` +
    `${String(card.maxH).padStart(5)} ${String(Math.round(card.holes / SEEDS.length)).padStart(6)} ` +
    `${(card.ms / Math.max(1, card.pieces)).toFixed(1).padStart(8)} ${card.maxMs.toFixed(1).padStart(7)}`,
  );
}
console.log();
