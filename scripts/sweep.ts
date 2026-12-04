/**
 * Search-strength sweep.   Run:  npx tsx scripts/sweep.ts [pieces]
 *
 * Plays the same seeds at several (previews, intelligence) settings and prints
 * the attack per piece and the decision time, so the difficulty presets can be
 * chosen from measurements instead of guesses.
 */
import { playOut } from './scorecard';
import { DIFFICULTIES_CONFIG } from '../src/ai/params';

const PIECES = Number(process.argv[2] ?? 200);
const SEEDS = [811, 1234, 5678];

const combos = [
  { previews: 1, intelligence: 5 },
  { previews: 2, intelligence: 12 },
  { previews: 3, intelligence: 8 },
  { previews: 3, intelligence: 12 },
  { previews: 3, intelligence: 18 },
  { previews: 4, intelligence: 10 },
  { previews: 4, intelligence: 14 },
  { previews: 4, intelligence: 18 },
  { previews: 5, intelligence: 14 },
  { previews: 5, intelligence: 20 },
];

console.log(`\n${PIECES} pieces x ${SEEDS.length} seeds\n`);
console.log('previews  intel   sent/pc   tetris  tspin   death   avg ms  max ms');
for (const combo of combos) {
  const preset = { ...DIFFICULTIES_CONFIG.expert, ...combo, blunder: 0, timeBudgetMs: 800 };
  let sent = 0, pieces = 0, quads = 0, tspins = 0, deaths = 0, ms = 0, maxMs = 0;
  for (const seed of SEEDS) {
    const card = playOut('expert', PIECES, 0, seed, preset);
    sent += card.sent; pieces += card.pieces; quads += card.quads; tspins += card.tspins;
    ms += card.ms; maxMs = Math.max(maxMs, card.maxMs);
    if (card.dead) deaths++;
  }
  console.log(
    `${String(combo.previews).padStart(8)} ${String(combo.intelligence).padStart(6)} ` +
    `${(sent / pieces).toFixed(3).padStart(9)} ${String(quads).padStart(8)} ${String(tspins).padStart(6)} ` +
    `${String(deaths).padStart(7)} ${(ms / pieces).toFixed(1).padStart(8)} ${maxMs.toFixed(1).padStart(7)}`,
  );
}
console.log();
