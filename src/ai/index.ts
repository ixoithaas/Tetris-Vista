/**
 * The bot's public interface.
 *
 * `decide()` takes the renderer's board (rows of piece ids, row 0 at the top),
 * the piece in play, the queue and the game's counters, and returns the
 * placement the bot wants to make in the *game's* coordinates. Everything below
 * this file is the MisaMino port; everything above it is the game.
 *
 * Ported from Zetris (https://github.com/ZetrisAI/Zetris) and MisaMino; see
 * `NOTICE.md` in this folder for provenance and licence.
 */

import { calculateGarbage } from '../attackTable';
import { Field } from './field';
import { COLS, GEM_BEG_X, GEM_BEG_Y, getGem } from './gems';
import { Move } from './genmove';
import { SearchResult, search, wallKickValue } from './search';
import { DIFFICULTIES_CONFIG, Difficulty, BotPreset, clampDifficulty } from './params';

export type { Difficulty };
export { DIFFICULTIES, DIFFICULTY_LABELS, DIFFICULTY_NOTES, ZETRIS_STYLES, DIFFICULTIES_CONFIG } from './params';

export interface Placement {
  /** piece id (game numbering) */
  type: number;
  /** rotation index, the same one the renderer uses */
  rotation: number;
  /** matrix top-left column */
  x: number;
  /** matrix top-left row, in game rows (0 = top) */
  y: number;
  /** the game will award a spin for this placement */
  spin: 'normal' | 'mini' | null;
}

export interface DecideInput {
  /** renderer board: `board[row][col]`, row 0 at the top */
  board: number[][];
  /** piece in play (game id) */
  current: number;
  /** upcoming pieces, `queue[0]` is the next one */
  queue: number[];
  /** piece in the hold, if any */
  hold: number | null;
  /** is the hold available right now */
  canHold: boolean;
  /** back-to-back chain length, as the game counts it */
  b2b: number;
  /** combo counter, as the game counts it (-1 before a clear) */
  combo: number;
  /** garbage lines waiting to be added */
  incomingGarbage: number;
  difficulty: string;
  /** frame budget for this decision, in ms */
  timeBudgetMs?: number;
  /** override the preset (tests / tuning) */
  preset?: BotPreset;
  /** injected randomness so games are reproducible */
  rng?: () => number;
}

export interface Decision {
  placement: Placement;
  useHold: boolean;
  /** search cost of the chosen line (lower is better; only useful relative to other moves) */
  score: number;
  /** what the placement achieves, for the HUD */
  label: string;
  /** what the bot is currently trying to do, for the HUD */
  intent: string;
  /** pieces of lookahead actually searched */
  depth: number;
  /** placements evaluated */
  nodes: number;
  /** how long the decision took */
  elapsedMs: number;
}

/**
 * Runs the bot.
 *
 * Returns `null` only when the bot cannot see any legal placement at all, in
 * which case the game should let the piece fall where it is.
 */
export function decide(input: DecideInput): Decision | null {
  const difficulty = clampDifficulty(input.difficulty);
  const preset = input.preset ?? DIFFICULTIES_CONFIG[difficulty];
  const rng = input.rng ?? Math.random;

  const started = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const board = new Field();
  loadBoard(board, input.board);
  board.hold = input.hold ?? 0;
  board.combo = input.combo;
  board.b2b = input.b2b;

  const budget = Math.min(
    preset.timeBudgetMs,
    input.timeBudgetMs && input.timeBudgetMs > 0 ? input.timeBudgetMs : Infinity,
  );

  const result = search(
    board,
    input.current,
    input.queue,
    input.canHold,
    input.incomingGarbage,
    {
      param: preset.style.param,
      previews: preset.previews,
      intelligence: preset.intelligence,
      holdAllowed: true,
      allowedSpins: 0,
      allow180: true,
      timeBudgetMs: budget,
      maxNodes: 30000,
    },
  );

  let chosen = result.best;
  let useHold = result.hold;

  // Easy and Medium occasionally take the second-best move. It stays inside the
  // moves the search actually proved playable, so the bot is beatable rather
  // than careless.
  if (chosen && preset.blunder > 0 && rng() < preset.blunder) {
    const alt = pickRunnerUp(result, chosen);
    if (alt) {
      chosen = alt.move;
      useHold = alt.hold;
    }
  }

  // The hold is only real if the game will let us use it. If not, take the best
  // line that does not hold, so the placement always matches the piece the game
  // is actually going to hand us.
  if (useHold && !input.canHold) {
    useHold = false;
    const alt = result.roots.find(r => !r.hold);
    chosen = alt ? alt.move : result.best;
  }

  if (!chosen) {
    const fallback = fallbackMove(board, input.current);
    if (!fallback) return null;
    chosen = fallback;
    useHold = false;
  }

  // Which piece will actually be played: holding with an empty slot pulls the
  // next piece out of the queue, which is *not* the piece in play.
  const playedType = useHold ? (input.hold ?? input.queue[0]) : input.current;
  if (!playedType) {
    useHold = false;
  }
  const type = useHold ? playedType : input.current;

  const placement = toPlacement(board, type, chosen);
  if (!placement) return null;

  const elapsedMs = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - started;
  const label = describePlacement(board, placement);

  return {
    placement,
    useHold,
    score: result.score,
    label,
    intent: describeIntent(board, label, input),
    depth: result.depth,
    nodes: result.nodes,
    elapsedMs,
  };
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function loadBoard(field: Field, rows: number[][]): void {
  for (let gy = 0; gy < field.h; gy++) {
    let bits = 0;
    const src = rows[gy] ?? [];
    for (let x = 0; x < COLS; x++) if ((src[x] ?? 0) !== 0) bits |= 1 << x;
    field.setRow(gy + 1, bits);
  }
}

/**
 * Where the renderer should put a piece it has been told to place at `(x, y)`.
 *
 * The search reports a row the piece can really rest on, including the tucked
 * rows that only a spin reaches, so that row is used verbatim when it fits the
 * live board. Only if it does not (a stale plan, or a piece spawned into a
 * different board) does this fall back to dropping the matrix from above, so the
 * game never places a piece inside the stack.
 */
export function resolveTarget(
  board: number[][],
  matrix: number[][],
  x: number,
  y: number,
): { x: number; y: number } {
  const fits = (py: number) => {
    for (let yy = 0; yy < matrix.length; yy++) {
      for (let xx = 0; xx < matrix[yy].length; xx++) {
        if (matrix[yy][xx] === 0) continue;
        const by = py + yy;
        const bx = x + xx;
        if (by < 0) continue;
        if (bx < 0 || bx >= COLS || by >= board.length) return false;
        if (board[by] && board[by][bx] !== 0) return false;
      }
    }
    return true;
  };

  if (fits(y)) return { x, y };

  let py = -matrix.length;
  while (!fits(py + 1)) py++;
  return { x, y: py };
}

/**
 * Converts a search move into a placement the renderer can apply.
 *
 * The search works in the field's row frame (row 1 = the game's row 0), so this
 * is where that single off-by-one is undone. It also refuses placements the
 * renderer would not be able to apply, which keeps a bug in the port from
 * corrupting a live game.
 */
function toPlacement(board: Field, type: number, move: Move): Placement | null {
  const gem = getGem(type, move.spin);
  const y = move.y - 1;
  if (board.isCollide(move.x, move.y, gem)) return null;
  if (!board.isCollide(move.x, move.y + 1, gem)) {
    // Not resting: the renderer applies hard drops, so snap to the resting row.
    return { type, rotation: move.spin, x: move.x, y: board.dropY(move.x, move.y, gem) - 1, spin: null };
  }
  const wk = wallKickValue(board, type, move.x, move.y, move.spin, move.wallkickSpin);
  const spin = wk === 1 ? 'normal' : wk === 2 ? 'mini' : null;
  return { type, rotation: move.spin, x: move.x, y, spin };
}

/**
 * Last resort when the search finds nothing: straight drops in every rotation,
 * scored by nothing but "does not make the stack taller".
 */
function fallbackMove(board: Field, num: number): Move | null {
  let best: Move | null = null;
  let bestY = -Infinity;
  for (let spin = 0; spin < getGem(num, 0).mod; spin++) {
    for (let x = -3; x < COLS; x++) {
      const gem = getGem(num, spin);
      if (board.isCollide(x, GEM_BEG_Y, gem)) continue;
      const y = board.dropY(x, GEM_BEG_Y, gem);
      if (y < 0) continue;
      if (y > bestY) {
        bestY = y;
        best = { x, y, spin, wallkickSpin: 0, hold: false, softdrop: true };
      }
    }
  }
  return best;
}

/** The second-best distinct root move, if the search kept one. */
function pickRunnerUp(result: SearchResult, best: Move): { move: Move; hold: boolean } | null {
  for (const alt of result.roots) {
    if (alt.hold === result.hold && alt.move.x === best.x && alt.move.y === best.y && alt.move.spin === best.spin) {
      continue;
    }
    return { move: alt.move, hold: alt.hold };
  }
  return null;
}

/** Names the clear this placement produces, using the game's own attack table. */
function describePlacement(board: Field, placement: Placement): string {
  const trial = board.clone();
  const gem = getGem(placement.type, placement.rotation);
  trial.paste(placement.x, placement.y + 1, gem);
  const wk = placement.spin === 'mini' ? 2 : placement.spin === 'normal' ? 1 : 0;
  const res = trial.clearLines(wk);
  if (res.clear === 0) return '';
  if (trial.isEmpty()) return res.clear === 4 ? 'TETRIS PERFECT CLEAR' : 'PERFECT CLEAR';
  if (res.spin === 'normal') return ['', 'T-SPIN SINGLE', 'T-SPIN DOUBLE', 'T-SPIN TRIPLE'][res.clear] ?? `${res.clear} lines`;
  if (res.spin === 'mini') return 'T-SPIN MINI';
  return ['', 'SINGLE', 'DOUBLE', 'TRIPLE', 'TETRIS'][res.clear] ?? `${res.clear} lines`;
}

/** A one-line description of the bot's current plan, for the HUD. */
function describeIntent(board: Field, label: string, input: DecideInput): string {
  if (label) return label.toLowerCase();
  if (input.incomingGarbage > 0) return 'digging out';
  const height = board.boardHeight();
  if (height > 12) return 'surviving';
  if (input.b2b > 0) return 'keeping the chain alive';
  if (input.combo > 0) return 'comboing';
  return 'stacking clean';
}

export { calculateGarbage };
