import { Field } from '../../src/ai/field';
import { genMoves } from '../../src/ai/genmove';
import { evaluate, DEFAULT_PARAM } from '../../src/ai/evaluate';
import { getGem, GEM_BEG_X, GEM_BEG_Y } from '../../src/ai/gems';
import { wallKickValue } from '../../src/ai/search';

// Board: bottom row missing column 5 only.
const f = new Field();
f.setRow(20, ((1 << 10) - 1) & ~(1 << 5));

const out = { clearScore: 0, avgHeight: 0 };
const param = { ...DEFAULT_PARAM, hole: DEFAULT_PARAM.hole + DEFAULT_PARAM.open_hole };

for (const num of [1, 2, 3, 4, 5, 6, 7]) {
  const moves = genMoves(f, num, GEM_BEG_X[num], GEM_BEG_Y, 0, true);
  const scored = moves.map(mv => {
    const g = f.clone();
    const wk = wallKickValue(g, num, mv.x, mv.y, mv.spin, mv.wallkickSpin);
    g.paste(mv.x, mv.y, getGem(num, mv.spin));
    const res = g.clearLines(wk);
    const score = evaluate(out, param, f, g, num, 0, res.attack, res.clear, res.attack, res.clear, wk, -1, 14, 0);
    return { mv, res, score };
  }).sort((a, b) => a.score - b.score);
  console.log(`piece ${num}: best ${scored[0].score.toFixed(0)} ${JSON.stringify(scored[0].mv)} clear=${scored[0].res.clear}`);
  for (const s of scored.slice(0, 3)) console.log(`    ${s.score.toFixed(0)} x=${s.mv.x} y=${s.mv.y} r=${s.mv.spin} clear=${s.res.clear}`);
  const withClear = scored.find(s => s.res.clear > 0);
  console.log(`    best clearing: ${withClear ? `${withClear.score.toFixed(0)} (x=${withClear.mv.x} y=${withClear.mv.y} r=${withClear.mv.spin})` : 'none'}`);
}
