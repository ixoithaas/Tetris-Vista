import { Field } from '../../src/ai/field';
import { genMoves } from '../../src/ai/genmove';
import { evaluate, DEFAULT_PARAM } from '../../src/ai/evaluate';
import { getGem, GEM_BEG_X, GEM_BEG_Y } from '../../src/ai/gems';
import { search } from '../../src/ai/search';
import { DIFFICULTIES_CONFIG } from '../../src/ai/params';

const f = new Field();
const heights = [8, 8, 8, 8, 8, 8, 8, 8, 8, 9];
for (let x = 0; x < 10; x++) for (let i = 0; i < heights[x]; i++) f.setRow(20 - i, f.row(20 - i) | (1 << x));
f.setRow(20, f.row(20) & ~(1 << 9));

const out = { clearScore: 0, avgHeight: 0 };
let acc = 0;
function time(name: string, n: number, fn: (i: number) => void) {
  for (let i = 0; i < n; i++) fn(i); // warm
  const t = performance.now();
  for (let i = 0; i < n; i++) fn(i);
  const us = ((performance.now() - t) / n) * 1000;
  console.log(`${name.padEnd(26)} ${us.toFixed(2)} us`);
}

let moves = 0;
time('genMoves (mid board)', 5000, i => { moves += genMoves(f, (i % 7) + 1, GEM_BEG_X[(i % 7) + 1], GEM_BEG_Y, 0, true).length; });
time('evaluate', 50000, i => { acc += evaluate(out, DEFAULT_PARAM, f, f, (i % 7) + 1, 1, 10, 2, 4, 1, 0, 1, 3, 0); });
time('clone+paste+clear', 50000, i => { const c = f.clone(); c.paste(3, 10, getGem((i % 7) + 1, i % 4)); c.clearLines(0); });

const queue = [1, 2, 3, 4, 5, 6, 7];
for (const [name, intel, prev] of [['low', 10, 2], ['mid', 30, 4], ['hi', 60, 5], ['max', 100, 6]] as const) {
  const cfg = { ...DIFFICULTIES_CONFIG.expert, param: DIFFICULTIES_CONFIG.expert.style.param, previews: prev, intelligence: intel, timeBudgetMs: 1000, maxNodes: 1e9 };
  const t = performance.now();
  const res = search(f, 3, queue, true, 0, {
    param: cfg.param, previews: prev, intelligence: intel, holdAllowed: true,
    allowedSpins: 0, allow180: true, timeBudgetMs: 1000, maxNodes: 1e9,
  });
  console.log(`search ${name.padEnd}(intel ${intel}, prev ${prev}): ${(performance.now() - t).toFixed(1)} ms, ${res.nodes} nodes, depth ${res.depth}`);
}
console.log(acc > 0 || moves > 0 ? '' : '');
