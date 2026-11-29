/**
 * The board model the search runs on — a line-by-line port of MisaMino's
 * `GameField` (gamepool.h).
 *
 * Rows are bitmasks: bit `x` of `rows[y]` is the cell at column `x`. A row
 * compaction after a clear is therefore a handful of integer copies instead of
 * hundreds of cell moves, and a collision test is four ANDs.
 *
 * Row numbering is MisaMino's, not the renderer's: row 1 is the top playable
 * row, row 20 the bottom one, and row 21 is the floor sentinel (all ones). The
 * game's board row 0 is field row 1, so `fieldRow = gameRow + 1` everywhere.
 * Keeping the port's own frame means every constant and loop below can stay
 * identical to the original, with the translation confined to
 * `fromGameRows` / the decision's `y`.
 *
 * Ported from MisaMino (https://github.com/mat1jaczyyy/MisaMinoNET); see
 * `NOTICE.md` in this folder for provenance and licence.
 */

import { calculateGarbage } from '../attackTable';
import { COLS, ROWS, Gem } from './gems';

/** Lowest row index the field tracks (rows above it are always empty). */
export const ROW_MIN = -6;
/** Highest row index the field tracks (the floor sentinel lives at ROWS + 1). */
export const ROW_MAX = ROWS + 3;
const ROW_OFF = -ROW_MIN;
const ROW_COUNT = ROW_MAX - ROW_MIN + 1;

export const W_MASK = (1 << COLS) - 1;

/** The floor sentinel: every row at or below it is solid. */
const FLOOR_ROW = ROWS + 1;

export type SpinKind = 'normal' | 'mini' | null;

export interface ClearResult {
  /** rows removed by this placement */
  clear: number;
  /** garbage the game would send for it */
  attack: number;
  spin: SpinKind;
}

export class Field {
  w = COLS;
  h = ROWS;
  rows = new Int32Array(ROW_COUNT);
  hold = 0;
  /** the game's combo counter: -1 before any clear, 0 after the first */
  combo = -1;
  /** back-to-back chain length, exactly as the game counts it */
  b2b = 0;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.rows.fill(0);
    for (let y = FLOOR_ROW; y <= ROW_MAX; y++) this.rows[y + ROW_OFF] = W_MASK;
    this.hold = 0;
    this.combo = -1;
    this.b2b = 0;
  }

  clone(): Field {
    const f = new Field();
    f.rows.set(this.rows);
    f.hold = this.hold;
    f.combo = this.combo;
    f.b2b = this.b2b;
    return f;
  }

  copyFrom(other: Field): void {
    this.rows.set(other.rows);
    this.hold = other.hold;
    this.combo = other.combo;
    this.b2b = other.b2b;
  }

  row(y: number): number {
    const i = rowIndex(y);
    return this.rows[i];
  }

  setRow(y: number, value: number): void {
    this.rows[rowIndex(y)] = value;
  }

  /** True when the piece at (x, y) overlaps a wall, the floor or the stack. */
  isCollide(x: number, y: number, gem: Gem): boolean {
    const bitmap = gem.bitmap;
    for (let h = 0; h < 4; h++) {
      let bits = bitmap[h];
      if (!bits) continue;
      if (x < 0) {
        if (bits & ((1 << (-x)) - 1)) return true;
        bits >>= -x;
      } else {
        if ((bits << x) & ~W_MASK) return true;
        bits <<= x;
      }
      const ry = y + h;
      if (ry > this.h) return true;
      if (this.rows[rowIndex(ry)] & bits) return true;
    }
    return false;
  }

  /** Writes a piece into the board. Does not clear lines. */
  paste(x: number, y: number, gem: Gem): void {
    const bitmap = gem.bitmap;
    const h = gem.maxH;
    for (let i = 0; i <= h; i++) {
      const bits = bitmap[i];
      if (!bits) continue;
      const ry = y + i;
      this.rows[rowIndex(ry)] |= x >= 0 ? bits << x : bits >> -x;
    }
  }

  /**
   * True when the piece is resting at (x, y): it fits where it is, and moving
   * it down one row would not.
   */
  isResting(x: number, y: number, gem: Gem): boolean {
    return !this.isCollide(x, y, gem) && this.isCollide(x, y + 1, gem);
  }

  /** Lowest row the piece can fall to from (x, y), or -1 if it cannot be there. */
  dropY(x: number, y: number, gem: Gem): number {
    if (this.isCollide(x, y, gem)) return -1;
    let ny = y;
    while (!this.isCollide(x, ny + 1, gem)) ny++;
    return ny;
  }

  /** Rows completely filled right now. */
  fullRows(): number {
    let n = 0;
    for (let y = 1; y <= this.h; y++) if (this.rows[rowIndex(y)] === W_MASK) n++;
    return n;
  }

  /** Height of the stack measured from the floor (0 = empty board). */
  boardHeight(): number {
    for (let y = 1; y <= this.h; y++) {
      if (this.rows[rowIndex(y)] !== 0) return FLOOR_ROW - y;
    }
    return 0;
  }

  isEmpty(): boolean {
    for (let y = 1; y <= this.h; y++) if (this.rows[rowIndex(y)] !== 0) return false;
    return true;
  }

  /** Number of filled cells. */
  filled(): number {
    let n = 0;
    for (let y = 1; y <= this.h; y++) n += popcount(this.rows[rowIndex(y)]);
    return n;
  }

  /**
   * Applies MisaMino's `clearLines`: compacts every full row away, then updates
   * the combo and back-to-back counters with the game's rules and returns the
   * attack the game's own table pays out.
   */
  clearLines(wallkickSpin: number): ClearResult {
    const spin: SpinKind = wallkickSpin > 0 ? (wallkickSpin === 2 ? 'mini' : 'normal') : null;
    const b2bBefore = this.b2b;

    let cleared = 0;
    let write = this.h;
    for (let y = this.h; y >= ROW_MIN; y--) {
      const value = this.rows[rowIndex(y)];
      if (value !== W_MASK) {
        this.rows[rowIndex(write--)] = value;
      } else {
        cleared++;
      }
    }
    for (let y = write; y >= ROW_MIN; y--) this.rows[rowIndex(y)] = 0;

    if (cleared > 0) {
      this.combo++;
      if (cleared === 4 || wallkickSpin > 0) this.b2b++;
      else this.b2b = 0;
    } else {
      this.combo = -1;
    }

    const perfect = cleared > 0 && this.isEmpty();
    const attack = cleared > 0
      ? calculateGarbage(cleared, spin, b2bBefore, Math.max(0, this.combo), perfect)
      : 0;
    return { clear: cleared, attack, spin };
  }

  /** Pushes a garbage row in from the bottom, shifting the stack up. */
  addRow(rowdata: number): void {
    for (let y = ROW_MIN + 1; y <= this.h; y++) {
      this.rows[rowIndex(y - 1)] = this.rows[rowIndex(y)];
    }
    this.rows[rowIndex(this.h)] = rowdata;
  }

  /**
   * A cheap, allocation-free digest of the position. The search uses it to
   * throw away transpositions; collisions would only cost a pruned branch, and
   * the packed key below includes the counters, so they stay harmless.
   */
  hashBoard(): number {
    let h = 0x811c9dc5;
    for (let y = 1; y <= this.h; y++) {
      h ^= this.rows[rowIndex(y)];
      h = Math.imul(h, 0x01000193);
    }
    return h >>> 0;
  }

  /** Exact state key for transposition detection. */
  stateKey(att: number, clear: number): string {
    return `${this.hashBoard()}|${this.hold}|${this.combo}|${this.b2b}|${att}|${clear}`;
  }

  /** Debug view: the board as rows of piece ids (0 = empty). */
  toGameRows(): number[][] {
    const out: number[][] = [];
    for (let gy = 0; gy < ROWS; gy++) {
      const bits = this.rows[rowIndex(gy + 1)];
      const row: number[] = [];
      for (let x = 0; x < COLS; x++) row.push(bits & (1 << x) ? 8 : 0);
      out.push(row);
    }
    return out;
  }

  /** Loads a renderer board (row 0 = top) into the field frame. */
  static fromGameRows(rows: number[][]): Field {
    const f = new Field();
    for (let gy = 0; gy < ROWS; gy++) {
      let bits = 0;
      const src = rows[gy] ?? [];
      for (let x = 0; x < COLS; x++) if ((src[x] ?? 0) !== 0) bits |= 1 << x;
      f.rows[rowIndex(gy + 1)] = bits;
    }
    return f;
  }
}

/** Maps a logical row index to its slot in the backing array. */
function rowIndex(y: number): number {
  const i = y + ROW_OFF;
  if (i < 0 || i >= ROW_COUNT) throw new RangeError(`row out of range: ${y}`);
  return i;
}

function popcount(v: number): number {
  let n = 0;
  while (v) {
    v &= v - 1;
    n++;
  }
  return n;
}

export { ROW_COUNT, ROW_OFF, FLOOR_ROW, rowIndex };
