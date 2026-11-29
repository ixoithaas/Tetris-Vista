/**
 * Piece geometry, spawn placement and the game's rotation-kick tables.
 *
 * This is the only place where the AI's view of a piece is defined. The shapes
 * and the rotation helper are copied from the renderer (`App.tsx`), so a
 * rotation index here means exactly the same thing as a rotation index in the
 * game: dropping a piece at `(x, y, rotation)` and handing it to the renderer
 * paints the same four cells the search scored.
 *
 * Piece ids follow the game (1 = I, 2 = J, 3 = L, 4 = O, 5 = S, 6 = T, 7 = Z),
 * not MisaMino's own numbering; the port keeps the game's ids everywhere and
 * only translates them at the port's own enum names (GEMTYPE_T etc.).
 *
 * The kick tables and the gem bitmaps are ported from MisaMino; see `NOTICE.md`
 * in this folder for provenance and licence.
 */

export const COLS = 10;
export const ROWS = 20;

export const GEMTYPE_NULL = 0;
export const GEMTYPE_I = 1;
export const GEMTYPE_J = 2;
export const GEMTYPE_L = 3;
export const GEMTYPE_O = 4;
export const GEMTYPE_S = 5;
export const GEMTYPE_T = 6;
export const GEMTYPE_Z = 7;

/** The game's piece matrices, verbatim from App.tsx. */
export const SHAPES: number[][][] = [
  [],
  [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]], // I
  [[2, 0, 0], [2, 2, 2], [0, 0, 0]], // J
  [[0, 0, 3], [3, 3, 3], [0, 0, 0]], // L
  [[4, 4], [4, 4]], // O
  [[0, 5, 5], [5, 5, 0], [0, 0, 0]], // S
  [[0, 6, 0], [6, 6, 6], [0, 0, 0]], // T
  [[7, 7, 0], [0, 7, 7], [0, 0, 0]], // Z
];

/** The game's rotation helper, verbatim from App.tsx. */
export const rotateMatrix = (matrix: number[][], dir: number): number[][] => {
  const N = matrix.length;
  if (dir === 1) return matrix.map((row, i) => row.map((_val, j) => matrix[N - 1 - j][i]));
  if (dir === -1) return matrix.map((row, i) => row.map((_val, j) => matrix[j][N - 1 - i]));
  if (dir === 2) return matrix.map((row, i) => row.map((_val, j) => matrix[N - 1 - i][N - 1 - j]));
  return matrix;
};

/** The renderer's matrix for a piece in a given rotation state. */
export function matrixFor(num: number, rotation: number): number[][] {
  let m = SHAPES[num];
  for (let i = 0, n = rotation & 3; i < n; i++) m = rotateMatrix(m, 1);
  return m;
}

/** Rotation state count, matching MisaMino's `mod` (O never rotates). */
export const GEM_MOD = [0, 4, 4, 4, 1, 4, 4, 4];

export interface Gem {
  /** piece id (game numbering) */
  num: number;
  /** rotation index 0..3 */
  spin: number;
  /** number of distinct rotation states */
  mod: number;
  /** row bitmaps: bit `x` of `bitmap[h]` is the cell at (x, h) */
  bitmap: Int32Array;
  /** per column, index one past the lowest filled cell (0 = empty column) */
  colH: Int32Array;
  /** column indices that hold at least one cell */
  cols: Int32Array;
  /** lowest filled row index (-1 = empty column) */
  maxH: number;
}

/**
 * Builds every (piece, rotation) combination from the game's matrices.
 *
 * `gem_beg_x` / `gem_beg_y` mirror the game's spawn: a piece appears at row 0
 * with its matrix box centred, so `x` is the box's left column.
 */
function buildGems(): Gem[][] {
  const out: Gem[][] = [];
  for (let num = 0; num <= 7; num++) {
    const perSpin: Gem[] = [];
    const mod = GEM_MOD[num] || 1;
    let matrix = SHAPES[num] ?? [];
    for (let spin = 0; spin < 4; spin++) {
      const bitmap = new Int32Array(4);
      const colH = new Int32Array(4);
      let maxH = -1;
      for (let h = 0; h < matrix.length && h < 4; h++) {
        let bits = 0;
        for (let x = 0; x < matrix[h].length && x < 4; x++) {
          if (matrix[h][x] !== 0) bits |= 1 << x;
        }
        bitmap[h] = bits;
        for (let x = 0; x < 4; x++) {
          if (bits & (1 << x)) {
            colH[x] = h + 1;
            if (h > maxH) maxH = h;
          }
        }
      }
      const cols: number[] = [];
      for (let x = 0; x < 4; x++) if (colH[x] > 0) cols.push(x);
      perSpin.push({ num, spin, mod, bitmap, colH, cols: Int32Array.from(cols), maxH });
      matrix = rotateMatrix(matrix, 1);
    }
    out.push(perSpin);
  }
  return out;
}

export const GEMS: Gem[][] = buildGems();

/** Spawn column of each rotation state, exactly like the game's spawnPiece. */
export const GEM_BEG_X: number[] = (() => {
  const out = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let num = 1; num <= 7; num++) {
    const width = SHAPES[num][0].length;
    out[num] = Math.floor(COLS / 2) - Math.floor(width / 2);
  }
  return out;
})();

/**
 * Spawn row. The field uses MisaMino's row frame (row 1 is the top playable
 * row, row 20 the bottom, row 21 the floor), while the game's board row 0 maps
 * to field row 1 — so a piece spawns at field row 1, i.e. game row 0.
 */
export const GEM_BEG_Y = 1;

export const getGem = (num: number, spin: number): Gem => GEMS[num][spin];

/* ------------------------------------------------------------------ */
/* Kick tables (the game's own SRS tables, verbatim from App.tsx)       */
/* ------------------------------------------------------------------ */

interface Kick { x: number; y: number }

const toKicks = (table: Record<string, Kick[]>): Map<string, Kick[]> => {
  const m = new Map<string, Kick[]>();
  for (const key of Object.keys(table)) m.set(key, table[key]);
  return m;
};

const KICK_JLSTZ = toKicks({
  '0->1': [{ x: 0, y: 0 }, { x: -1, y: 0 }, { x: -1, y: -1 }, { x: 0, y: 2 }, { x: -1, y: 2 }],
  '1->0': [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: -2 }, { x: 1, y: -2 }],
  '1->2': [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: -2 }, { x: 1, y: -2 }],
  '2->1': [{ x: 0, y: 0 }, { x: -1, y: 0 }, { x: -1, y: -1 }, { x: 0, y: 2 }, { x: -1, y: 2 }],
  '2->3': [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: -1 }, { x: 0, y: 2 }, { x: 1, y: 2 }],
  '3->2': [{ x: 0, y: 0 }, { x: -1, y: 0 }, { x: -1, y: 1 }, { x: 0, y: -2 }, { x: -1, y: -2 }],
  '3->0': [{ x: 0, y: 0 }, { x: -1, y: 0 }, { x: -1, y: 1 }, { x: 0, y: -2 }, { x: -1, y: -2 }],
  '0->3': [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: -1 }, { x: 0, y: 2 }, { x: 1, y: 2 }],
});

const KICK_I = toKicks({
  '0->1': [{ x: 0, y: 0 }, { x: -2, y: 0 }, { x: 1, y: 0 }, { x: -2, y: 1 }, { x: 1, y: -2 }],
  '1->0': [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: -1, y: 0 }, { x: 2, y: -1 }, { x: -1, y: 2 }],
  '1->2': [{ x: 0, y: 0 }, { x: -1, y: 0 }, { x: 2, y: 0 }, { x: -1, y: -2 }, { x: 2, y: 1 }],
  '2->1': [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: -2, y: 0 }, { x: 1, y: 2 }, { x: -2, y: -1 }],
  '2->3': [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: -1, y: 0 }, { x: 2, y: -1 }, { x: -1, y: 2 }],
  '3->2': [{ x: 0, y: 0 }, { x: -2, y: 0 }, { x: 1, y: 0 }, { x: -2, y: 1 }, { x: 1, y: -2 }],
  '3->0': [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: -2, y: 0 }, { x: 1, y: 2 }, { x: -2, y: -1 }],
  '0->3': [{ x: 0, y: 0 }, { x: -1, y: 0 }, { x: 2, y: 0 }, { x: -1, y: -2 }, { x: 2, y: 1 }],
});

const KICK_180 = toKicks({
  '0->2': [{ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }, { x: -1, y: 1 }, { x: 1, y: 0 }, { x: -1, y: 0 }],
  '1->3': [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 2 }, { x: 1, y: 1 }, { x: 0, y: 2 }, { x: 0, y: 1 }],
  '2->0': [{ x: 0, y: 0 }, { x: 0, y: -1 }, { x: -1, y: -1 }, { x: 1, y: -1 }, { x: -1, y: 0 }, { x: 1, y: 0 }],
  '3->1': [{ x: 0, y: 0 }, { x: -1, y: 0 }, { x: -1, y: 2 }, { x: -1, y: 1 }, { x: 0, y: 2 }, { x: 0, y: 1 }],
});

/**
 * Kick offsets for a rotation, in board coordinates (y grows downwards).
 *
 * The game stores the offsets with y pointing up and applies `y -= kick.y`, so
 * every offset is negated on the way in — that way the rest of the port only
 * ever deals with one convention.
 */
const kickTable = (num: number, dir: number): Map<string, Kick[]> => {
  if (dir === 2) return KICK_180;
  return num === GEMTYPE_I ? KICK_I : KICK_JLSTZ;
};

const EMPTY = new Int32Array(0);

/**
 * Kick offsets, flattened into `[dx0, dy0, dx1, dy1, ...]` in board coordinates
 * (y grows downwards). The game stores the offsets with y pointing up and
 * applies `y -= kick.y`, so they are negated once here; the rest of the port
 * then only has to deal with one convention.
 */
const KICK_TABLES: Int32Array[][][][] = (() => {
  const out: Int32Array[][][][] = [];
  for (let num = 0; num <= 7; num++) {
    const perDir: Int32Array[][][] = [];
    for (let d = 0; d < 3; d++) {
      const table = d === 2 ? KICK_180 : num === GEMTYPE_I ? KICK_I : KICK_JLSTZ;
      const perFrom: Int32Array[][] = [];
      for (let from = 0; from < 4; from++) {
        const perTo: Int32Array[] = [];
        for (let to = 0; to < 4; to++) {
          const kicks = table.get(`${from}->${to}`);
          if (!kicks) {
            perTo.push(EMPTY);
            continue;
          }
          const flat: number[] = [];
          for (const k of kicks) flat.push(k.x, -k.y);
          perTo.push(Int32Array.from(flat));
        }
        perFrom.push(perTo);
      }
      perDir.push(perFrom);
    }
    out.push(perDir);
  }
  return out;
})();

/** Rotation direction indices for the kick tables. */
export const DIR_CW = 0;
export const DIR_CCW = 1;
export const DIR_180 = 2;

/** Flat `[dx, dy, ...]` offsets for a rotation from `from` towards `to`. */
export function kickOffsets(num: number, dir: number, from: number, to: number): Int32Array {
  return KICK_TABLES[num]?.[dir]?.[from]?.[to] ?? EMPTY;
}
