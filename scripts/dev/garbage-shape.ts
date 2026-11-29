/**
 * Is the bot bad at garbage, or is the garbage hard to dig?
 * Run: npx tsx scripts/dev/garbage-shape.ts
 *
 * The game gives every garbage row its own random hole, so a dump is ten
 * separate 1-wide wells. Classic tetris gives each dump one hole column, which
 * can be dug as a well.
 */
import { playOut } from '../scorecard';

const SEEDS = [811, 1234, 5678];
const PIECES = 300;

for (const garbage of [0.5, 1]) {
  console.log(`\n--- ${garbage} row(s) per piece ---`);
  for (const garbageHoles of ['random', 'shared'] as const) {
    let pieces = 0, deaths = 0, surviv = 0, sent = 0, taken = 0, maxH = 0;
    for (const seed of SEEDS) {
      const c = playOut('expert', PIECES, garbage, seed, undefined, { garbageHoles });
      pieces += c.pieces; sent += c.sent; taken += c.garbageTaken;
      maxH = Math.max(maxH, c.maxH);
      if (c.dead) { deaths++; surviv += c.pieces; } else surviv += PIECES;
    }
    console.log(
      `  holes ${garbageHoles.padEnd(7)}: survived ${(surviv / SEEDS.length).toFixed(0)}/${PIECES} pieces  ` +
      `deaths ${deaths}/${SEEDS.length}  sent ${(sent / pieces).toFixed(3)}/pc  ` +
      `taken ${(taken / pieces).toFixed(2)}/pc  maxH ${maxH}`,
    );
  }
}
