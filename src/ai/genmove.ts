/**
 * Move generation — a port of MisaMino's `GenMoving` (genmove.cpp).
 *
 * The search never asks "where could this piece go?" one placement at a time.
 * It asks "which resting places can the piece *reach*", which is a breadth-first
 * walk over `(column, row, rotation)` where the edges are the player's real
 * inputs: shift left, shift right, soft drop, rotate clockwise / anticlockwise /
 * 180° with the game's kick tables, and hard drop.
 *
 * That walk is what makes tucks and spin slots appear at all: a piece can fall,
 * then rotate under an overhang, then settle. A plain "drop it in every rotation
 * and column" enumeration cannot see those, so it could not plan a T-spin even
 * when one was being handed to it.
 *
 * This is the hottest loop in the bot, so the visited set is a stamped typed
 * array (no allocation, no hashing) and gravity is solved from the column
 * heights instead of stepping the piece down a row at a time.
 *
 * Ported from MisaMino (https://github.com/mat1jaczyyy/MisaMinoNET); see
 * `NOTICE.md` in this folder for provenance and licence.
 */

import { COLS, GEMTYPE_T, GEM_BEG_X, GEM_BEG_Y, DIR_180, DIR_CCW, DIR_CW, getGem, kickOffsets } from './gems';
import { Field } from './field';

export interface Move {
  x: number;
  y: number;
  spin: number;
  /** 0 = no rotation credit, 1 = spin, 2 = kick / mini */
  wallkickSpin: number;
  /** the piece came out of hold */
  hold: boolean;
  /** reaching this placement required soft dropping */
  softdrop: boolean;
}

interface Node {
  x: number;
  y: number;
  spin: number;
  wk: number;
  sd: boolean;
  /** true once the node has already been dropped to its resting row */
  landed: boolean;
}

/** Visited-grid geometry: rows -12..27, columns -12..27, 4 rotations, 3 spin states. */
const GY = 40;
const GX = 40;
const GY0 = 12;
const GX0 = 12;

const seenStamp = new Uint32Array(GY * 4 * GX * 3);
const dropStamp = new Uint32Array(GY * 4 * GX * 3);
let stamp = 1;

const nodePool: Node[] = [];
let nodeUsed = 0;
const queue: Node[] = [];
const tops = new Int32Array(COLS);

const take = (): Node => {
  if (nodeUsed < nodePool.length) return nodePool[nodeUsed++];
  const n: Node = { x: 0, y: 0, spin: 0, wk: 0, sd: false, landed: false };
  nodePool.push(n);
  nodeUsed++;
  return n;
};

/** First filled row of every column, with the floor as the default. */
function columnTops(field: Field): void {
  const rows = field.rows;
  const off = 6;
  const h = field.h;
  for (let x = 0; x < COLS; x++) {
    let y = 1;
    for (; y <= h; y++) if (rows[y + off] & (1 << x)) break;
    tops[x] = y;
  }
}

/**
 * Every distinct placement reachable from (x, y) with piece `num` in its spawn
 * rotation. `allowedSpins` follows MisaMino: 0 means only T pieces are scored,
 * so rotation credit is ignored for everything else.
 */
export function genMoves(
  field: Field,
  num: number,
  x: number,
  y: number,
  allowedSpins = 0,
  allow180 = true,
  useHoldFlag = false,
): Move[] {
  const out: Move[] = [];
  const spawn = getGem(num, 0);
  if (field.isCollide(x, y, spawn)) return out;

  nodeUsed = 0;
  queue.length = 0;
  if (++stamp >= 0xfffffff0) {
    seenStamp.fill(0);
    dropStamp.fill(0);
    stamp = 1;
  }
  columnTops(field);

  const baseIdx = (nx: number, ny: number, nspin: number) =>
    ((ny + GY0) * 4 + nspin) * GX + (nx + GX0);

  const push = (nx: number, ny: number, nspin: number, nwk: number, sd: boolean, landed: boolean) => {
    if (ny < -GY0 || ny >= GY - GY0 || nx < -GX0 || nx >= GX - GX0) return;
    const i = baseIdx(nx, ny, nspin) * 3 + nwk;
    if (seenStamp[i] === stamp) return;
    seenStamp[i] = stamp;
    const n = take();
    n.x = nx;
    n.y = ny;
    n.spin = nspin;
    n.wk = nwk;
    n.sd = sd;
    n.landed = landed;
    queue.push(n);
  };

  const start = take();
  start.x = x;
  start.y = y;
  start.spin = 0;
  start.wk = 0;
  start.sd = false;
  start.landed = false;
  queue.push(start);
  seenStamp[baseIdx(x, y, 0) * 3] = stamp;

  while (queue.length) {
    const node = queue.pop() as Node;
    const gem = getGem(num, node.spin);
    const spinAllowed = allowedSpins >= 1 || num === GEMTYPE_T;

    // --- gravity: solve the resting row from the column heights --------
    let rest = 0x3fffffff;
    const cols = gem.cols;
    for (let i = 0; i < cols.length; i++) {
      const cx = cols[i];
      const col = node.x + cx;
      if (col < 0 || col >= COLS) continue;
      const stop = tops[col] - gem.colH[cx];
      if (stop < rest) rest = stop;
    }
    if (rest === 0x3fffffff) rest = node.y;
    if (rest < node.y) {
      // The piece is already inside a cavity: settle it one row at a time.
      rest = node.y;
      while (!field.isCollide(node.x, rest + 1, gem)) rest++;
    }

    const di = baseIdx(node.x, rest, node.spin) * 3 + node.wk;
    if (dropStamp[di] !== stamp) {
      dropStamp[di] = stamp;
      out.push({
        x: node.x,
        y: rest,
        spin: node.spin,
        wallkickSpin: node.wk,
        hold: useHoldFlag,
        softdrop: node.sd,
      });
    }

    // After landing the player can still slide and rotate, so the landing spot
    // is a state of its own (MisaMino's `MOV_DD`).
    if (rest !== node.y && !node.landed) push(node.x, rest, node.spin, node.wk, true, true);

    // Shift left / right.
    if (!field.isCollide(node.x - 1, node.y, gem)) push(node.x - 1, node.y, node.spin, 0, node.sd, false);
    if (!field.isCollide(node.x + 1, node.y, gem)) push(node.x + 1, node.y, node.spin, 0, node.sd, false);

    if (gem.mod <= 1) continue;

    // Rotations: clockwise, anticlockwise and (optionally) 180°.
    for (let t = 0; t < (allow180 ? 3 : 2); t++) {
      const dir = t === 0 ? DIR_CW : t === 1 ? DIR_CCW : DIR_180;
      const step = t === 0 ? 1 : t === 1 ? 3 : 2;
      const ns = (node.spin + step) % gem.mod;
      if (ns === node.spin) continue;
      const target = getGem(num, ns);
      let nx = node.x;
      let ny = node.y;
      let wk = 1;
      if (field.isCollide(nx, ny, target)) {
        const offsets = kickOffsets(num, dir, node.spin, ns);
        let hit = false;
        for (let k = 0; k < offsets.length; k += 2) {
          const kx = node.x + offsets[k];
          const ky = node.y + offsets[k + 1];
          if (!field.isCollide(kx, ky, target)) {
            nx = kx;
            ny = ky;
            hit = true;
            break;
          }
        }
        if (!hit) continue;
        wk = 2;
      }
      if (!spinAllowed) wk = 0;
      push(nx, ny, ns, wk, node.sd, false);
    }
  }

  return out;
}

/** Generate from the standard spawn position. */
export function genMovesFromSpawn(
  field: Field,
  num: number,
  allowedSpins = 0,
  allow180 = true,
  useHoldFlag = false,
): Move[] {
  return genMoves(field, num, GEM_BEG_X[num], GEM_BEG_Y, allowedSpins, allow180, useHoldFlag);
}

export { GEM_BEG_X, GEM_BEG_Y };
