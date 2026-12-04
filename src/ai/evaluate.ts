/**
 * Board evaluation — a line-by-line port of MisaMino's `Evaluate`
 * (tetris_ai.cpp). This is the intelligence of the bot: how much it dislikes a
 * board, in "cost" units, where lower is better.
 *
 * The original is a hand-tuned evaluation of Chinese-workshop lineage, and its
 * behaviour comes from a lot of individually small terms interacting:
 *
 *   transitions / holes       keep the stack flat and hole-free
 *   "open" holes              holes a future piece can still slide into
 *   hole distance             how far the nearest hole is from the surface
 *   height difference         bumpiness, with the deepest column excused
 *   variance                  overall roughness around the mean surface
 *   height guard              hard penalty once the spawn area fills up
 *   attack bookkeeping        value clears by the garbage they actually send
 *   T-slot recognition        pay for a ready T-spin single/double, and more
 *                             for a T-spin triple footprint
 *   4-wide                    (exact 4W combo builds, off by default in Zetris)
 *   b2b                       keeps a back-to-back chain alive when it is safe
 *
 * Every term is transcribed with its original name and sign, and the C++
 * integer truncations are preserved, because the tuned weights are only
 * meaningful relative to them. All parameters are multiplied by hand-tuned
 * constants, so "it looks like it does nothing" is usually wrong: a term that
 * looks tiny is often the tiebreak between two otherwise identical stacks.
 *
 * Ported from MisaMino (https://github.com/mat1jaczyyy/MisaMinoNET); see
 * `NOTICE.md` in this folder for provenance and licence.
 */

import { GEMTYPE_I, GEMTYPE_T, GEM_BEG_X } from './gems';
import { FLOOR_ROW, Field, ROW_OFF, W_MASK } from './field';

/** MisaMino's weight set (`AI_Param`). */
export interface AIParam {
  /** score based on maximum height */
  miny_factor: number;
  /** hole penalty */
  hole: number;
  /** open hole penalty (a hole a future piece can still be tucked into) */
  open_hole: number;
  /** vertical (horizontal-run) transition coefficient */
  v_transitions: number;
  /** base score for a T-spin triple shape */
  tspin3: number;

  /** line clear efficiency coefficient */
  clear_efficient: number;
  /** upcoming attack base coefficient */
  upcomeAtt: number;
  /** height difference coefficient */
  h_factor: number;
  /** hole distance coefficient 2 */
  hole_dis_factor2: number;
  /** hole distance score */
  hole_dis: number;

  /** hole distance coefficient */
  hole_dis_factor: number;
  /** T-spin coefficient */
  tspin: number;
  /** hold-T coefficient */
  hold_T: number;
  /** hold-I coefficient */
  hold_I: number;
  /** useless line clear penalty */
  clear_useless_factor: number;

  /** deviation factor */
  dif_factor: number;
  /** back-to-back coefficient */
  b2b: number;
  /** combo coefficient */
  combo: number;
  /** soft drop avoidance */
  avoid_softdrop: number;
  /** T-spin mini coefficient (0 = avoid minis entirely) */
  tmini: number;

  /** all-spin-single bonus */
  ass_bonus: number;
  /** 4-wide strategy strength (0 = off) */
  strategy_4w: number;
}

export const DEFAULT_PARAM: AIParam = {
  miny_factor: 16,
  hole: 9,
  open_hole: 11,
  v_transitions: 17,
  tspin3: 17,
  clear_efficient: 25,
  upcomeAtt: 39,
  h_factor: 2,
  hole_dis_factor2: 12,
  hole_dis: 19,
  hole_dis_factor: 7,
  tspin: 24,
  hold_T: 18,
  hold_I: 7,
  clear_useless_factor: 14,
  dif_factor: 19,
  b2b: 99,
  combo: 14,
  avoid_softdrop: 19,
  tmini: 0,
  ass_bonus: 0,
  strategy_4w: 0,
};

const trunc = Math.trunc;

/** Scratch buffers: the evaluation runs thousands of times per decision. */
const minY = new Int32Array(32);
const emptys = new Int32Array(40);
const xHoles = new Int32Array(40);
const yHoles = new Int32Array(40);
const xOpHoles = new Int32Array(40);
const firstHoleY = new Int32Array(32);
const xRenHoles = new Int32Array(40);
const rowY = new Int32Array(5);

export interface EvalOut {
  /** bonus/penalty carried by the clear itself (e.g. T-spin credit) */
  clearScore: number;
  /** stack height as the original defines it, used by soft-drop avoidance */
  avgHeight: number;
}

/**
 * Scores `pool` (the board *after* a placement) in the context of the search.
 *
 * `lastPool` is the board before the move, `curNum` the piece that was placed,
 * `clears`/`clearAtt` what it just cleared and sent, `totalClears`/`totalClearAtt`
 * the sums along the whole searched line, and `upcomeAtt` the garbage on its way
 * in (negative while the bot is in "tank" mode).
 */
export function evaluate(
  out: EvalOut,
  p: AIParam,
  lastPool: Field,
  pool: Field,
  curNum: number,
  curDepth: number,
  totalClearAtt: number,
  totalClears: number,
  clearAtt: number,
  clears: number,
  wallkickSpin: number,
  lastCombo: number,
  tDis: number,
  upcomeAtt: number,
): number {
  let score = 0;
  out.clearScore = 0;
  out.avgHeight = 0;
  const poolW = pool.w;
  const poolH = pool.h;
  // Direct row access: this is the innermost loop of the whole bot.
  const rw = pool.rows;
  const row = (y: number) => rw[y + ROW_OFF];

  // --- surface ---------------------------------------------------------
  minY.fill(0);
  emptys.fill(0);
  xHoles.fill(0);
  yHoles.fill(0);
  xOpHoles.fill(0);
  firstHoleY.fill(0);
  xRenHoles.fill(0);

  let maxyIndex = 31;
  let maxyCnt = 0;
  let maxyFlatCnt = 0;
  let minyVal = 31;
  let totalHole = 0;
  let begY = -5;
  minY[31] = -1;

  {
    begY = -5;
    while (row(begY) === 0) ++begY;

    for (let x = 0; x < poolW; ++x) {
      for (let y = begY, ey = poolH + 1; y <= ey; ++y) {
        if (row(y) & (1 << x)) {
          minY[x] = y;
          minyVal = Math.min(minyVal, y);
          if (y > minY[maxyIndex]) {
            maxyIndex = x;
            maxyCnt = 0;
          } else if (y === minY[maxyIndex]) {
            ++maxyCnt;
          }
          break;
        }
      }
    }

    let transitions = 0;
    for (let y = begY; y <= poolH; ++y) {
      let last = 1;
      if (row(y) > 0) {
        for (let x = 0; x < poolW; ++x) {
          if (row(y) & (1 << x)) {
            if (last === 0) ++transitions;
            last = 1;
          } else {
            if (last === 1) ++transitions;
            last = 0;
            ++emptys[y];
          }
        }
      } else {
        emptys[y] = poolW;
      }
      transitions += last ? 0 : 1;
    }
    score += trunc((p.v_transitions * transitions) / 10);
  }
  minY[poolW] = minY[poolW - 2];

  if (pool.hold === GEMTYPE_I) score -= p.hold_I;
  if (pool.hold === GEMTYPE_T) score -= p.hold_T;

  // The deepest column is normally the piece's landing pit; if there are
  // several equally deep columns, find the widest flat shelf among them so the
  // terms below can excuse it from the "height difference" penalty.
  if (maxyCnt > 0) {
    const ybeg = minY[maxyIndex];
    const rowData = row(ybeg - 1);
    const empty = ~rowData & W_MASK;
    for (let b = maxyIndex; b < poolW; ++b) {
      if (ybeg !== minY[b]) continue;
      let cnt = 1;
      for (let b1 = b + 1; empty & (1 << b1); ++b1) ++cnt;
      if (maxyFlatCnt < cnt) {
        maxyFlatCnt = cnt;
        maxyIndex = b;
      }
    }
  }

  // --- holes -----------------------------------------------------------
  let poolHoleScore = 0;
  {
    let holeScore = 0;
    for (let x = 0; x < poolW; ++x) {
      let last = 0;
      let next = 0;
      firstHoleY[x] = poolH + 1;
      let y = x > 0
        ? Math.min(minY[x] + 1, Math.max(minY[x - 1] + 6, minY[x + 1] + 6))
        : minY[x] + 1;
      for (; y <= poolH; ++y, last = next) {
        if ((row(y) & (1 << x)) === 0) {
          const factor = y < 20 ? 1 + ((20 - y) / 20) * 2 : 1;
          yHoles[x]++;
          next = 1;
          if (x > 1) {
            if (minY[x - 1] > y && minY[x - 2] > y) {
              holeScore += p.open_hole * factor;
              if (y >= 0) ++xOpHoles[y];
              continue;
            }
          }
          if (x < poolW - 2) {
            if (minY[x + 1] > y && minY[x + 2] > y) {
              holeScore += p.open_hole * factor;
              if (y >= 0) ++xOpHoles[y];
              continue;
            }
          }
          if (y >= 0) ++xHoles[y];
          if (firstHoleY[x] > poolH) firstHoleY[x] = y;
          let hs = 0;
          if (last) {
            hs += trunc(p.hole / 2);
            if (y >= 0) ++xRenHoles[y];
          } else {
            hs += p.hole * 2;
          }
          ++totalHole;
          holeScore += hs * factor;
        } else {
          next = 0;
        }
      }
    }

    // A hole close to the surface is far more expensive than a deep one.
    for (let y = 0; y <= poolH; ++y) {
      if (xHoles[y] > 0) {
        score += p.hole_dis * (poolH - y + 1);
        break;
      }
    }

    if (p.hole_dis_factor) {
      for (let y = 0, cnt = 5, index = -1; y <= poolH; ++y) {
        if (xHoles[y] > 0) {
          if (cnt > 0) {
            --cnt;
            ++index;
          } else {
            break;
          }
          for (let x = 0; x <= poolW; ++x) {
            if ((row(y) & (1 << x)) === 0) {
              let h = y - minY[x];
              if (h > 4 - index) h = 4 + trunc(((h - (4 - index)) * cnt) / 4);
              if (h > 0) {
                if ((row(y - 1) & (1 << x)) !== 0) {
                  score += trunc((p.hole_dis_factor * h * cnt) / 5 / 2);
                }
              }
            }
          }
        }
      }
    }

    if (p.hole_dis_factor2) {
      let miny = poolH;
      for (let y = 0, cnt = 0; y <= poolH; ++y) {
        if (xHoles[y] > 0) {
          if (cnt < 4) ++cnt;
          else break;
          for (let x = 0; x <= poolW; ++x) {
            if ((row(y) & (1 << x)) === 0) {
              const vy = minY[x] + cnt;
              if (vy < miny) miny = vy;
            }
          }
        }
      }
      for (let x = 0; x <= poolW; ++x) {
        const vy = minY[x] + 6;
        if (vy < miny) miny = vy;
      }
      let totalEmptys = 0;
      for (let y = Math.max(0, miny); y <= poolH; ++y) {
        totalEmptys += emptys[y] * (y < 10 ? (10 + 10 - y) / 10 : 1);
      }
      score += trunc((p.hole_dis_factor2 * totalEmptys) / 4);
    }
    poolHoleScore = trunc(holeScore);
  }
  score += poolHoleScore;

  // --- height difference (bumpiness) -----------------------------------
  {
    let last = minY[1];
    for (let x = 0; x <= poolW; last = minY[x], ++x) {
      const v = minY[x] - last;
      if (x === maxyIndex) {
        x += maxyFlatCnt;
        continue;
      }
      const absv = Math.abs(v);
      if ((x + 1 === maxyIndex && v > 0) || (x - 2 === maxyIndex && v < 0)) {
        // the landing pit is excused from the rough-surface penalty
      } else {
        score += absv * p.h_factor;
      }
    }
  }

  const center = 10;
  let warningFactor = 1;
  {
    let avg = 0;
    for (let x = 0; x < poolW; ++x) avg += minY[x];

    // Height guard around the spawn columns.
    const bx = GEM_BEG_X[curNum] || 3;
    const h = Math.min(
      Math.min(minY[bx] ?? poolH, minY[bx + 1] ?? poolH),
      Math.min(minY[bx + 2] ?? poolH, minY[bx + 3] ?? poolH),
    );
    if (h < 8) score += trunc(p.miny_factor * (8 - h) * 2);

    if (avg < poolW * center) warningFactor = avg / poolW / center;

    // Variance of the surface.
    let difSum = 0;
    for (let x = 0; x < poolW; ++x) difSum += Math.abs(minY[x] * poolW - avg);
    score += trunc((p.dif_factor * difSum) / poolW / poolW);

    // --- attack bookkeeping -------------------------------------------
    let s = 0;
    const tAtt = totalClearAtt;
    const tClear = totalClears;
    out.avgHeight = poolH + 1 - avg / poolW;
    if (upcomeAtt < 0) out.avgHeight -= upcomeAtt;

    if (pool.b2b) {
      let b2bScore = p.b2b * 5;
      const b2bHeight = out.avgHeight;
      b2bScore /= 1 + Math.pow(5, b2bHeight - 6.5);
      b2bScore += 2;
      s -= trunc(b2bScore);
    }
    if (tClear > 0) {
      s -= trunc(p.clear_efficient * tAtt);
    }
    s += trunc(warningFactor * tClear * p.clear_useless_factor);

    let cs = 0;
    // T-spin credit: a clear that is credited as a spin is worth much more than
    // the same rows cleared normally, so the search happily sets slots up.
    if (curNum === GEMTYPE_T && wallkickSpin !== 0 && clears > 0 && p.tspin > 0) {
      s -= p.hold_T;
      if (clears >= 3) {
        if (clearAtt >= clears * 2) {
          cs -= trunc(warningFactor * (p.tspin3 * 8) + p.hole * 2);
        }
      } else if (clears >= 2) {
        if (clearAtt >= clears * 2) {
          cs -= trunc(warningFactor * (p.tspin * 5 + p.open_hole / 2));
        }
      } else if (wallkickSpin === 1) {
        cs -= trunc(warningFactor * (p.tspin * 1 + p.open_hole / 2));
      } else if (wallkickSpin === 2) {
        cs -= trunc(warningFactor * (p.tmini / 2));
        if (p.tmini === 0) cs += 100000000;
      }
    }
    out.clearScore += cs;

    // Under pressure, prefer clears that cancel the garbage immediately.
    if (clears > 0 && upcomeAtt >= 4 && p.upcomeAtt > 0) {
      let curS = 0;
      curS -= trunc(p.clear_efficient * clearAtt);
      curS += trunc(warningFactor * clears * p.clear_useless_factor);
      if (avg - (12 + upcomeAtt) * poolW > 0 && curS + cs < 0) {
        s -= trunc(
          trunc(trunc(trunc(((curS + cs) * (avg - (12 + upcomeAtt) * poolW)) * p.upcomeAtt) / poolW) / 10) / 20,
        );
      }
    }

    score += s;
  }

  // --- special shapes ---------------------------------------------------
  if (maxyCnt === 0) {
    let ybeg = 0;
    if (maxyIndex > 0 && maxyIndex < poolW - 1 && p.tspin > 0) {
      // T-spin single / double setup: a one-column notch flanked by two equal
      // towers, which is where a T piece can be dropped or spun in.
      ybeg = Math.max(minY[maxyIndex - 1], minY[maxyIndex + 1]);
      if (
        minY[maxyIndex - 1] === minY[maxyIndex + 1] &&
        xHoles[ybeg] === 0 && (!ybeg || xHoles[ybeg - 1] === 0) &&
        xOpHoles[ybeg] === 0 && (!ybeg || xOpHoles[ybeg - 1] === 0)
      ) {
        let cnt = 0;
        if (maxyIndex > 1 && minY[maxyIndex - 2] >= minY[maxyIndex - 1] - 2) ++cnt;
        if (maxyIndex < poolW - 2 && minY[maxyIndex + 2] >= minY[maxyIndex + 1] - 2) ++cnt;
        if (cnt > 0) {
          score -= trunc(warningFactor * p.tspin);
          if ((~row(ybeg) & W_MASK) === (1 << maxyIndex)) {
            score -= trunc(warningFactor * p.tspin);
            if ((~row(ybeg - 1) & W_MASK) === (7 << (maxyIndex - 1))) {
              score -= trunc(warningFactor * (p.tspin * cnt));
            }
          }
        }
      } else if ((ybeg <= 6 && ybeg - tDis > 1) || ybeg > 6) {
        const rowData = row(ybeg - 1);
        if (
          (rowData & (1 << (maxyIndex - 1))) === 0 && (rowData & (1 << (maxyIndex + 1))) === 0 &&
          xHoles[ybeg] === 0 && (!ybeg || xHoles[ybeg - 1] === 0) &&
          xOpHoles[ybeg] === 0 && (!ybeg || xOpHoles[ybeg - 1] <= 1)
        ) {
          if ((row(ybeg) & (1 << (maxyIndex - 1))) && (row(ybeg) & (1 << (maxyIndex + 1)))) {
            const above =
              (row(ybeg - 2) & (1 << (maxyIndex - 1)) ? 1 : 0) +
              (row(ybeg - 2) & (1 << (maxyIndex + 1)) ? 1 : 0);
            if (above === 1) {
              let s = 0;
              let factor = ybeg > 6 ? 0.5 : 1 - (tDis / 6) * 0.5;
              if (warningFactor < 1) {
                factor = ybeg > 6 ? 1 / 5 : 1 / (1 + tDis / 3);
              }
              s += p.open_hole;
              if ((~row(ybeg) & W_MASK) === (1 << maxyIndex)) {
                s += p.tspin + p.tspin * factor;
                if ((~rowData & W_MASK) === (7 << (maxyIndex - 1))) {
                  s += p.tspin * 3 * factor;
                }
              } else {
                s += p.tspin * 1 + (p.tspin * 2 * factor) / 2;
              }
              score -= trunc(warningFactor * s);
            }
          }
        }
      }
    } else {
      if (maxyIndex === 0) ybeg = minY[maxyIndex + 1];
      else ybeg = minY[maxyIndex - 1];
    }
  }

  // --- T-spin triple footprint -----------------------------------------
  // The 5x3 shape whose only completion is a T-spin triple:
  //   3001 / 2000 / 1101 / 1x01 / 1101  (see MisaMino's fumen reference)
  if (p.tspin3 > 0) {
    for (let y = 3; y < poolH; ++y) {
      if (xHoles[y] === 0) continue;
      // The five-row window only depends on the row, so it is built once per
      // row instead of once per column: the pattern scan below is the most
      // expensive thing this evaluation does.
      for (let i = 0; i < 5; ++i) {
        rowY[i] = ((row(y - 3 + i) | (3 << poolW)) << 2) | 3;
      }
      for (let x = 1; x < poolW - 1; ++x) {
        if ((row(y + 1) & (1 << x)) === 0) continue;

        if (((rowY[3] >> (x + 1)) & 7) === 1) {
          if (x === poolW - 2) continue;
          if (
            ((rowY[2] >> (x + 1)) & 7) !== 3 ||
            ((rowY[4] >> (x + 1)) & 13) !== 9 ||
            ((rowY[1] >> (x + 1)) & 7) !== 0
          ) {
            continue;
          }
          if (minY[x] !== y - 1 || minY[x - 1] !== y - 1) continue;
          if ((rowY[0] & (1 << x)) === 0 && (rowY[1] & (1 << x))) continue;
          if (minY[x + 1] > y) {
            if (
              xHoles[y - 1] > 0 || xHoles[y + 1] > 0 || xHoles[y] > 1 ||
              xOpHoles[y - 1] > 0 || xOpHoles[y + 1] > 0 || xOpHoles[y] > 0
            ) {
              continue;
            }
          } else {
            if (
              xHoles[y - 1] > 1 || xHoles[y + 1] > 1 || xHoles[y] > 2 ||
              xOpHoles[y - 1] > 0 || xOpHoles[y + 1] > 0 || xOpHoles[y] > 0
            ) {
              continue;
            }
          }
          if (((rowY[0] >> (x + 3)) & 1) === 0 && y - minY[x + 2] > 3) continue;

          let s = 0;
          s -= trunc(warningFactor * p.tspin3);
          score += s;
          if (y <= poolH - 3 && (row(y + 3) & (1 << x)) === 0) {
            const r = ~row(y + 3) & W_MASK;
            if ((r & (r - 1)) === 0) {
              score -= trunc(warningFactor * (p.tspin * 4 + p.open_hole));
            }
          }
          {
            let e = ~(row(y + 1) | (1 << x)) & W_MASK;
            e &= e - 1;
            if (e !== 0) {
              score -= s;
              continue;
            }
          }
          {
            let e = ~(row(y) | (1 << (x + 2))) & W_MASK;
            e &= e - 1;
            if ((e & (e - 1)) !== 0) {
              if ((row(y) & (1 << (x + 2))) === 0) {
                score -= trunc(warningFactor * p.tspin3 * 3);
              }
              score -= s;
              score -= trunc(warningFactor * (p.tspin3 / 3));
              continue;
            }
          }
          {
            let e = ~row(y - 1) & W_MASK;
            e &= e - 1;
            if (e !== 0) {
              score -= s;
              score -= trunc(warningFactor * p.tspin3);
              continue;
            }
          }
          score -= trunc(warningFactor * p.tspin3 * 3);
          if (row(y - 3) & (1 << (x + 1))) {
            if (tDis < 7) {
              score -= trunc(warningFactor * p.tspin3 + p.hole * 2);
              score -= trunc((warningFactor * p.tspin3 * 3) / (tDis + 1));
            }
          }
        } else if (((rowY[3] >> (x + 1)) & 7) === 4) {
          // mirrored footprint
          if (x === 1) continue;
          if (
            ((rowY[2] >> (x + 1)) & 7) !== 6 ||
            ((rowY[4] >> x) & 11) !== 9 ||
            ((rowY[1] >> (x + 1)) & 7) !== 0
          ) {
            continue;
          }
          if (minY[x] !== y - 1 || minY[x + 1] !== y - 1) continue;
          if ((rowY[0] & (1 << (x + 4))) === 0 && (rowY[1] & (1 << (x + 4)))) continue;
          if (minY[x - 1] > y) {
            if (
              xHoles[y - 1] > 0 || xHoles[y + 1] > 0 || xHoles[y] > 1 ||
              xOpHoles[y - 1] > 0 || xOpHoles[y + 1] > 0 || xOpHoles[y] > 0
            ) {
              continue;
            }
          } else {
            if (
              xHoles[y - 1] > 1 || xHoles[y + 1] > 1 || xHoles[y] > 2 ||
              xOpHoles[y - 1] > 0 || xOpHoles[y + 1] > 0 || xOpHoles[y] > 0
            ) {
              continue;
            }
          }
          if (((rowY[0] >> (x + 1)) & 1) === 0 && y - minY[x - 2] > 3) continue;

          let s = 0;
          s -= trunc(warningFactor * p.tspin3);
          score += s;
          if (y <= poolH - 3 && (row(y + 3) & (1 << x)) === 0) {
            const r = ~row(y + 3) & W_MASK;
            if ((r & (r - 1)) === 0) {
              score -= trunc(warningFactor * (p.tspin * 4 + p.open_hole));
            }
          }
          {
            let e = ~(row(y + 1) | (1 << x)) & W_MASK;
            e &= e - 1;
            if (e !== 0) {
              score -= s;
              continue;
            }
          }
          {
            let e = ~(row(y) | (1 << (x - 2))) & W_MASK;
            e &= e - 1;
            if ((e & (e - 1)) !== 0) {
              if ((row(y) & (1 << (x - 2))) === 0) {
                score -= trunc(warningFactor * p.tspin3 * 3);
              }
              score -= s;
              score -= trunc(warningFactor * (p.tspin3 / 3));
              continue;
            }
          }
          {
            let e = ~row(y - 1) & W_MASK;
            e &= e - 1;
            if (e !== 0) {
              score -= s;
              score -= trunc(warningFactor * p.tspin3);
              continue;
            }
          }
          score -= trunc(warningFactor * p.tspin3 * 3);
          if (row(y - 3) & (1 << (x - 1))) {
            if (tDis < 7) {
              score -= trunc(warningFactor * p.tspin3 + p.hole * 2);
              score -= trunc((warningFactor * p.tspin3 * 3) / (tDis + 1));
            }
          }
        }
      }
    }
  }

  // --- 4-wide combo -----------------------------------------------------
  if (p.strategy_4w > 0 && totalClears < 1) {
    let maxy4w = Math.max(Math.max(minY[3], minY[4]), Math.max(minY[5], minY[6]));
    let maxy4wCombo = Math.max(
      Math.max(Math.max(minY[0], minY[1]), Math.max(minY[2], minY[poolW - 3])),
      Math.max(minY[poolW - 2], minY[poolW - 1]),
    );
    if (
      (minY[4] < minY[3] && minY[4] <= minY[5]) ||
      (minY[5] < minY[6] && minY[5] <= minY[4])
    ) {
      maxy4w = -10;
    } else {
      for (let x = 0; x < poolW; ++x) {
        if (minY[x] > maxy4w) {
          maxy4w = -10;
          break;
        }
      }
    }
    if (maxy4w > 0) {
      if ((poolH - maxy4w) * 2 >= maxy4w - maxy4wCombo) maxy4w = -10;
    }
    if (maxy4w <= poolH - 4) maxy4w = -10;
    if (maxy4w - maxy4wCombo < 9 && poolHoleScore > (p.hole * (maxy4w - maxy4wCombo)) / 2) {
      maxy4w = -10;
    }
    if (maxy4w > 8) {
      let hasHole = false;
      for (let y = maxy4w - 1; y >= 0; --y) {
        if (xHoles[y] || xOpHoles[y]) {
          hasHole = true;
          break;
        }
      }
      if (!hasHole && maxy4w < poolH) {
        if (xHoles[maxy4w] > 1 || xOpHoles[maxy4w] > 1) hasHole = true;
      }
      if (!hasHole) {
        let sum = maxy4w - minY[3] + (maxy4w - minY[4]) + (maxy4w - minY[5]) + (maxy4w - minY[6]);
        let s = 0;
        if (sum === 3 || sum === 0 || sum === 4) {
          const hv = maxy4w - maxy4wCombo + 1 + pool.combo;
          s += p.strategy_4w * hv + (p.hole * 2 + p.tspin * 4);
          if (sum > 0) s -= trunc(p.strategy_4w / 3);
        }
        if (s > 0) score -= s;
      }
    }
  }

  // --- perfect clear ----------------------------------------------------
  const boardheight = pool.boardHeight();
  if (boardheight <= 0) {
    // A cleared board is always worth more than any stack, so make it dominant.
    out.clearScore -= 1000000;
  }

  // All-spin-single bonus, for games that pay for spins on every piece.
  if (p.ass_bonus && ((wallkickSpin !== 0 && clears === 1) || (curNum === GEMTYPE_T && wallkickSpin !== 0 && clears === 2))) {
    const assBonus = [40, 40, 40, 40, 30, 20, 20, 10, 10, 10, 9, 8, 7, 6, 4, 2];
    if (boardheight < assBonus.length && wallkickSpin !== 0 && clears === 1) {
      out.clearScore -= assBonus[boardheight] * p.ass_bonus;
    }
  }

  score += out.clearScore;
  return score;
}

/**
 * Soft-drop avoidance (MisaMino's `score_avoid_softdrop`): a placement that
 * needed a soft drop is slightly worse than one reachable by a hard drop, which
 * keeps the bot's inputs simple — and, in a real client, fast.
 */
export function scoreAvoidSoftdrop(p: AIParam, softdrop: boolean, cur: number, wk: number, avgHeight: number): number {
  const spins = cur === GEMTYPE_T || wk !== 0;
  const raw = softdrop && !spins ? p.avoid_softdrop * 5 : 0;
  return trunc(raw / (1 + Math.pow(5, avgHeight - 6.5)));
}

export { FLOOR_ROW };
