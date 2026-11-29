/** Does combo play actually buy survivability under garbage? */
import { playOut } from '../scorecard';
import { DIFFICULTIES_CONFIG } from '../../src/ai/params';
import { DEFAULT_PARAM } from '../../src/ai/evaluate';

const SEEDS = [811, 1234, 5678];
const PIECES = 300;
const GARBAGE = 1;

const variants = [
  { name: 'shipped weights', preset: undefined },
  {
    name: 'no useless-clear penalty',
    preset: {
      ...DIFFICULTIES_CONFIG.expert,
      style: { ...DIFFICULTIES_CONFIG.expert.style, param: { ...DEFAULT_PARAM, clear_useless_factor: 0 } },
    },
  },
  {
    name: 'combo-first (b2b 0, combo 40)',
    preset: {
      ...DIFFICULTIES_CONFIG.expert,
      style: {
        ...DIFFICULTIES_CONFIG.expert.style,
        param: { ...DEFAULT_PARAM, b2b: 0, combo: 40, clear_useless_factor: 0, tspin3: 8 },
      },
    },
  },
];

for (const v of variants) {
  let pieces = 0, deaths = 0, surviv = 0, sent = 0, taken = 0, maxCombo = 0, comboClears = 0;
  for (const seed of SEEDS) {
    const c = playOut('expert', PIECES, GARBAGE, seed, v.preset);
    pieces += c.pieces; sent += c.sent; taken += c.garbageTaken;
    comboClears += c.comboClears; maxCombo = Math.max(maxCombo, c.maxCombo);
    if (c.dead) { deaths++; surviv += c.pieces; } else surviv += PIECES;
  }
  console.log(
    `${v.name.padEnd(30)} pieces survived ${(surviv / SEEDS.length).toFixed(0)}/${PIECES}  ` +
    `deaths ${deaths}/${SEEDS.length}  sent ${(sent / pieces).toFixed(3)}/pc  ` +
    `taken ${(taken / pieces).toFixed(2)}/pc  combo clears ${comboClears}  maxCombo ${maxCombo}`,
  );
}
