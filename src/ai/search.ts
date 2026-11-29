/**
 * The search — a port of MisaMino's `AISearch` (tetris_ai.cpp).
 *
 * It is a beam search over the piece queue, with two structural twists that
 * matter more than the beam width:
 *
 *   1. **Every node is scored on the board it leaves behind**, cumulatively.
 *      A clear is not "worth points" on its own; it is worth whatever it does
 *      to the position the bot has to keep playing on.
 *   2. **Hold is a branch, not a heuristic.** The search can spend the hold to
 *      bring in a different piece, so a piece is only held when search proves
 *      the reordering helps.
 *
 * The piece stream is walked with a pointer (`dPos`) that slides by one per
 * piece when the hold is empty, which is how the original keeps hold branches
 * consistent with the queue the game will actually feed it.
 *
 * Everything is scored as a *cost*: the search minimises. That sign convention
 * is MisaMino's, and it is why the evaluation's rewards are all negative.
 *
 * Ported from MisaMino (https://github.com/mat1jaczyyy/MisaMinoNET); see
 * `NOTICE.md` in this folder for provenance and licence.
 */

import { AIParam, EvalOut, evaluate, scoreAvoidSoftdrop } from './evaluate';
import { Field } from './field';
import { GEMTYPE_T, GEM_BEG_X, GEM_BEG_Y, getGem } from './gems';
import { Move, genMoves } from './genmove';

export interface SearchConfig {
  param: AIParam;
  /** how many queued pieces to look at */
  previews: number;
  /** beam width multiplier; 100 = this port's default proportions */
  intelligence: number;
  /** allow spending the hold */
  holdAllowed: boolean;
  /** 0 = T-spins only (this game), 1/2 = all spins */
  allowedSpins: number;
  /** allow 180° rotations (the game has them) */
  allow180: boolean;
  /** wall-clock budget for the whole search, in ms */
  timeBudgetMs: number;
  /** hard cap on generated placements, as a safety net */
  maxNodes?: number;
}

export interface SearchResult {
  best: Move | null;
  /** the winning line starts by holding */
  hold: boolean;
  depth: number;
  nodes: number;
  /** cost of the winning line (lower is better) */
  score: number;
  /** the surviving root moves, best first — used for the easy levels' misses */
  roots: RootMove[];
}

export interface RootMove {
  move: Move;
  hold: boolean;
  score: number;
}

interface State {
  field: Field;
  /** the root move of the line that reached this state — the one we will play */
  first: Move | null;
  firstHold: boolean;
  /** cumulative clears and attack along the line */
  att: number;
  clear: number;
  combo: number;
  maxCombo: number;
  upcomeAtt: number;
  score: number;
}

/**
 * Base beam widths per depth.
 *
 * MisaMino uses {40, 300, 200, 150, 100}; the same shape is kept here (a narrow
 * root, then a wide first expansion), scaled down because a browser gets ~10 ms
 * where the original had a thread pool. `intelligence` scales them together,
 * exactly like Zetris's Intelligence dial scales `sw_map_multiplier`.
 */
const SW_MAP = [40, 300, 200, 150, 100];

const evalOut: EvalOut = { clearScore: 0, avgHeight: 0 };

const now = typeof performance !== 'undefined' && performance.now
  ? () => performance.now()
  : () => Date.now();

export function search(
  baseField: Field,
  current: number,
  queue: number[],
  canHold: boolean,
  upcomeAttIn: number,
  cfg: SearchConfig,
): SearchResult {
  const param: AIParam = { ...cfg.param };
  // MisaMino folds the open-hole weight into the hole weight once, up front.
  if (param.hole < 0) param.hole = 0;
  param.hole += param.open_hole;

  const next = queue.slice(0, Math.max(1, Math.min(cfg.previews, queue.length)));
  const maxDeep = next.length + 1;
  const deadline = cfg.timeBudgetMs > 0 ? now() + cfg.timeBudgetMs : Infinity;
  const maxNodes = cfg.maxNodes ?? 30000;
  let nodes = 0;
  let outOfTime = false;

  const swMap = SW_MAP.map(v => Math.max(2, Math.trunc((v * cfg.intelligence) / 100)));
  const nextAdd = baseField.hold === 0 ? 1 : 0;
  const upcomeAtt = Math.min(upcomeAttIn, baseField.h - GEM_BEG_Y - 1);

  const timeout = () => nodes > maxNodes || now() > deadline;

  /** Index of the next T piece at or after `from`, or 14 when there is none. */
  const tDistance = (from: number): number => {
    for (let i = from; i < next.length; i++) if (next[i] === GEMTYPE_T) return i - from;
    return 14;
  };

  /**
   * Plays `num` in every reachable way on a copy of `parent`, scoring each
   * result. `first`/`firstHold` are carried through unchanged: only the root
   * decides what the bot will actually do next.
   */
  const expand = (
    parent: Field,
    num: number,
    depth: number,
    line: { att: number; clear: number; maxCombo: number; upcomeAtt: number; first: Move | null; firstHold: boolean },
    tDis: number,
    spawnY: number,
    out: State[],
    holdMove: boolean,
    isRoot: boolean,
  ): void => {
    const moves = genMoves(parent, num, GEM_BEG_X[num], spawnY, cfg.allowedSpins, cfg.allow180, holdMove);
    for (let i = 0; i < moves.length; i++) {
      if (outOfTime) return;
      if (nodes >= maxNodes || now() > deadline) {
        outOfTime = true;
        return;
      }
      const mv = moves[i];
      nodes++;

      const field = parent.clone();
      // Rotation credit is judged on the board *before* the piece is written in,
      // using the same three-corner rule the game scores with.
      const wk = wallKickValue(field, num, mv.x, mv.y, mv.spin, mv.wallkickSpin);
      field.paste(mv.x, mv.y, getGem(num, mv.spin));
      const res = field.clearLines(wk);

      let upcomeAttNext = line.upcomeAtt;
      if (res.clear > 0) {
        if (line.upcomeAtt > 0) upcomeAttNext = Math.max(0, line.upcomeAtt - res.attack);
      } else if (line.upcomeAtt > 0) {
        upcomeAttNext = -line.upcomeAtt;
      }

      const att = line.att + res.attack;
      const clear = line.clear + res.clear;
      const state: State = {
        field,
        first: isRoot ? { ...mv, hold: holdMove } : line.first,
        firstHold: line.firstHold,
        att,
        clear,
        combo: field.combo,
        maxCombo: Math.max(line.maxCombo, Math.max(0, field.combo)),
        upcomeAtt: upcomeAttNext,
        score: 0,
      };

      state.score = evaluate(
        evalOut,
        param,
        baseField,
        field,
        num,
        depth,
        att,
        clear,
        res.attack,
        res.clear,
        wk,
        field.combo,
        tDis,
        line.upcomeAtt,
      );
      // A rotation that needed no kick is very slightly preferred to one that did.
      if (wk === 0 && mv.wallkickSpin !== 0) state.score += 1;
      state.score += scoreAvoidSoftdrop(param, mv.softdrop, num, mv.wallkickSpin, evalOut.avgHeight);

      out.push(state);
    }
  };

  /* ---------------- depth 0: the piece in play + the hold branch ------- */

  let beam: State[] = [];
  {
    const line = { att: 0, clear: 0, maxCombo: 0, upcomeAtt, first: null as Move | null, firstHold: false };
    // The first piece is scored with the distance to the first T in the queue.
    const rootTDis = baseField.hold === GEMTYPE_T ? 0 : tDistance(0);
    expand(baseField, current, 0, line, rootTDis, GEM_BEG_Y, beam, false, true);

    const held = baseField.hold !== 0 ? baseField.hold : next[0];
    if (canHold && held !== undefined && held !== current) {
      if (!baseField.isCollide(GEM_BEG_X[held], GEM_BEG_Y, getGem(held, 0))) {
        const swapped = baseField.clone();
        swapped.hold = current;
        const swapLine = { ...line, first: null, firstHold: true };
        const swapTDis = current === GEMTYPE_T ? 0 : tDistance(nextAdd ? 0 : 1);
        const temp: State[] = [];
        expand(swapped, held, 0, swapLine, swapTDis, GEM_BEG_Y, temp, true, true);
        beam.push(...temp);
      }
    }
  }

  if (!beam.length) return { best: null, hold: false, depth: 0, nodes, score: 0, roots: [] };

  beam = pickBest(beam, swMap[0]);
  let searchDeep = 1;

  /* ---------------- beam search over the rest of the queue ------------ */

  for (let depth = 0; depth < maxDeep; depth++) {
    if (outOfTime || now() > deadline) break;

    const wide = swMap[depth > 4 ? 4 : depth];
    const base = swMap[0];
    let selectBest = Math.min(wide - Math.trunc(wide / 4), base);
    if (selectBest < base) selectBest = Math.min(base, Math.max(15, wide));

    const nextBeam: State[] = [];
    const seen = new Set<string>();

    for (let i = 0; i < beam.length; i++) {
      if (outOfTime || timeout()) {
        outOfTime = true;
        break;
      }
      const state = beam[i];
      if (i !== 0 && state.score > 50000000) break; // explode-proofing

      const gs = state.field.stateKey(state.att, state.clear);
      if (seen.has(gs)) continue;
      seen.add(gs);

      let dPos = depth;
      if (nextAdd && state.field.hold !== 0) dPos = depth + 1;

      if (dPos >= next.length) {
        // Out of previews: this board is a leaf of the line.
        nextBeam.push(state);
        continue;
      }

      const num = next[dPos];
      const tDis = state.field.hold === GEMTYPE_T ? 0 : tDistance(dPos + 1);
      // While tanking (negative upcomeAtt) the piece effectively spawns lower.
      const spawnY = GEM_BEG_Y - Math.min(0, state.upcomeAtt);

      const children: State[] = [];
      expand(
        state.field,
        num,
        depth + 1,
        { att: state.att, clear: state.clear, maxCombo: state.maxCombo, upcomeAtt: state.upcomeAtt, first: state.first, firstHold: state.firstHold },
        tDis,
        spawnY,
        children,
        false,
        false,
      );

      if (!children.length) {
        nextBeam.push({ ...state, score: state.score + 100000000 });
        continue;
      }

      children.sort(byScore);
      const keep = Math.min(selectBest, children.length);
      for (let k = 0; k < keep; k++) nextBeam.push(children[k]);

      // Hold branch: swap in the piece that would otherwise be held.
      if (cfg.holdAllowed && canHold && depth + nextAdd < next.length) {
        const dPos2 = depth + nextAdd;
        const incoming = next[dPos2];
        if (state.field.hold !== incoming) {
          const num2 = state.field.hold ? state.field.hold : incoming;
          const swapped = state.field.clone();
          swapped.hold = incoming;
          const holdChildren: State[] = [];
          expand(
            swapped,
            num2,
            depth + 1,
            { att: state.att, clear: state.clear, maxCombo: state.maxCombo, upcomeAtt: state.upcomeAtt, first: state.first, firstHold: state.firstHold },
            state.field.hold === GEMTYPE_T ? 0 : 14,
            GEM_BEG_Y,
            holdChildren,
            true,
            false,
          );
          holdChildren.sort(byScore);
          const keepH = Math.min(selectBest, holdChildren.length);
          for (let k = 0; k < keepH; k++) nextBeam.push(holdChildren[k]);
        }
      }
    }

    if (!nextBeam.length) break;
    beam = pickBest(nextBeam, wide);
    searchDeep = depth + 2;
  }

  /* ---------------- pick the winner ---------------------------------- */

  let best = beam[0];
  for (let i = 1; i < beam.length; i++) if (beam[i].score < best.score) best = beam[i];

  // Root-move alternatives: one entry per distinct first move among the lines
  // that survived, best first. This is what the easy levels pick from.
  const roots: RootMove[] = [];
  const rootKeys = new Set<string>();
  const sorted = [...beam].sort(byScore);
  for (const s of sorted) {
    if (!s.first) continue;
    const k = `${s.first.x},${s.first.y},${s.first.spin},${s.firstHold ? 1 : 0}`;
    if (rootKeys.has(k)) continue;
    rootKeys.add(k);
    roots.push({ move: { ...s.first }, hold: s.firstHold, score: s.score });
  }

  if (!best.first) return { best: null, hold: false, depth: searchDeep, nodes, score: best.score, roots };
  return {
    best: { ...best.first },
    hold: best.firstHold,
    depth: searchDeep,
    nodes,
    score: best.score,
    roots,
  };
}

const byScore = (a: State, b: State) => a.score - b.score;

function pickBest(states: State[], count: number): State[] {
  if (states.length > count) {
    states.sort(byScore);
    states.length = count;
  } else {
    states.sort(byScore);
  }
  return states;
}

/**
 * MisaMino's `WallKickValue`: turns "this placement was reached by a rotation"
 * into the game's spin verdict — 0 for none, 1 for a full spin, 2 for a mini.
 *
 * The corner test is the game's three-corner rule, so a spin the search claims
 * is a spin the game will award.
 */
export function wallKickValue(field: Field, num: number, x: number, y: number, spin: number, wallkickSpin: number): number {
  if (wallkickSpin === 0) return 0;
  if (!isWallKickSpin(field, num, x, y)) return 0;
  if (num !== GEMTYPE_T) return 0; // only T pieces are awarded spins in this game
  if (wallkickSpin === 2) {
    const gem = getGem(num, spin);
    if (!field.isCollide(x, y, getGem(num, (spin + 2) % gem.mod))) return 1;
  }
  return wallkickSpin;
}

/** The three-corner rule, matching `getSpinType` in App.tsx. */
function isWallKickSpin(field: Field, num: number, x: number, y: number): boolean {
  if (num !== GEMTYPE_T) return false;
  let cnt = 0;
  if (x < 0 || (field.row(y) & (1 << x))) cnt++;
  if (x < 0 || y + 2 > field.h || (field.row(y + 2) & (1 << x))) cnt++;
  if (x + 2 >= field.w || (field.row(y) & (1 << (x + 2)))) cnt++;
  if (x + 2 >= field.w || y + 2 > field.h || (field.row(y + 2) & (1 << (x + 2)))) cnt++;
  return cnt >= 3;
}
