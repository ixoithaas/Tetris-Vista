/**
 * Does the bot actually use the combo table?
 * Run: npx tsx scripts/dev/combo-probe.ts
 *
 * The game pays 0 for the first two clears of a chain and 1+ from the third on,
 * so a bot that refuses to clear singles leaves that on the table. This compares
 * the shipped weights against a copy with the "useless clear" penalty removed.
 */
import { playOut } from '../scorecard';
import { DIFFICULTIES_CONFIG } from '../../src/ai/params';
import { DEFAULT_PARAM } from '../../src/ai/evaluate';

const SEEDS = [811, 1234, 5678];
const PIECES = 400;

const variants = [
  { name: 'shipped weights', preset: undefined },
  {
    name: 'clear_useless_factor = 0',
    preset: {
      ...DIFFICULTIES_CONFIG.expert,
      style: {
        ...DIFFICULTIES_CONFIG.expert.style,
        param: { ...DEFAULT_PARAM, clear_useless_factor: 0 },
      },
    },
  },
  {
    name: 'combo 30 / useless 0',
    preset: {
      ...DIFFICULTIES_CONFIG.expert,
      style: {
        ...DIFFICULTIES_CONFIG.expert.style,
        param: { ...DEFAULT_PARAM, combo: 30, clear_useless_factor: 0 },
      },
    },
  },
];

for (const v of variants) {
  let sent = 0, comboAttack = 0, comboClears = 0, clears = 0, pieces = 0, deaths = 0, maxCombo = 0, ms = 0;
  for (const seed of SEEDS) {
    const c = playOut('expert', PIECES, 0, seed, v.preset);
    sent += c.sent; comboAttack += c.comboAttack; comboClears += c.comboClears;
    clears += c.singles + c.doubles + c.triples + c.quads;
    pieces += c.pieces; ms += c.ms; maxCombo = Math.max(maxCombo, c.maxCombo);
    if (c.dead) deaths++;
  }
  console.log(
    `${v.name.padEnd(26)} sent ${(sent / pieces).toFixed(3)}/pc  ` +
    `clears ${(clears / pieces).toFixed(3)}/pc  ` +
    `combo clears ${comboClears} (${((100 * comboClears) / clears).toFixed(0)}%)  ` +
    `combo attack ${(comboAttack / Math.max(1, sent) * 100).toFixed(0)}% of sent  ` +
    `maxCombo ${maxCombo}  deaths ${deaths}/${SEEDS.length}  ${(ms / pieces).toFixed(1)} ms/pc`,
  );
}
