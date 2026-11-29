/**
 * How often does the bot actually see pending garbage, and does it matter?
 * Run: npx tsx scripts/dev/garbage-probe.ts
 */
import { playOut } from '../scorecard';
import { DIFFICULTIES_CONFIG } from '../../src/ai/params';

const SEEDS = [811, 1234, 5678];

for (const garbage of [1, 2, 3]) {
  console.log(`\n--- ${garbage} garbage row(s) per piece ---`);
  for (const blind of [true, false]) {
    let sent = 0, taken = 0, pieces = 0, deaths = 0, ms = 0, maxH = 0;
    for (const seed of SEEDS) {
      const card = playOut('expert', 200, garbage, seed, undefined, { blindToGarbage: blind });
      sent += card.sent; taken += card.garbageTaken; pieces += card.pieces; ms += card.ms;
      maxH = Math.max(maxH, card.maxH);
      if (card.dead) deaths++;
    }
    console.log(
      `${blind ? '  blind to pending garbage' : '  sees pending garbage   '}: ` +
      `sent ${(sent / pieces).toFixed(3)}/pc  taken ${(taken / Math.max(1, pieces)).toFixed(2)}/pc  ` +
      `deaths ${deaths}/${SEEDS.length}  maxH ${maxH}  ${(ms / pieces).toFixed(1)} ms/pc`,
    );
  }
}
