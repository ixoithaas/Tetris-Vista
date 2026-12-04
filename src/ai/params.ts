/**
 * Bot configurations.
 *
 * Zetris exposes two independent dials: a **Style** (the MisaMino weight set,
 * i.e. the bot's personality) and the thinking settings (Previews / Intelligence
 * / Speed). This file keeps both: `ZETRIS_STYLES` is the style list shipped with
 * Zetris's PPT client, and `DIFFICULTIES` is the strength ladder the game's UI
 * shows, each level mapping onto a style plus a search budget.
 *
 * The style presets come from Zetris; see `NOTICE.md` in this folder for
 * provenance and licence.
 */

import { AIParam, DEFAULT_PARAM } from './evaluate';

export type Difficulty = 'easy' | 'medium' | 'hard' | 'expert';

export const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard', 'expert'];

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
  expert: 'Expert',
};

/** A weight set taken verbatim from Zetris.PPT/Preferences.cs. */
export interface Style {
  name: string;
  param: AIParam;
}

const style = (name: string, param: Partial<AIParam>): Style => ({
  name,
  param: { ...DEFAULT_PARAM, ...param },
});

/**
 * The styles Zetris ships with. "T-Spin+ B2B" is its default and is the one the
 * higher difficulties use; the others are here because they are part of the
 * style system and are genuinely different opponents (TST goes hunting for
 * T-spin triples, 20 TSD refuses to clear anything else).
 */
export const ZETRIS_STYLES: Style[] = [
  style('T-Spin+ B2B', {}),
  style('T-Spin+', {
    miny_factor: 13, hole: 9, open_hole: 17, v_transitions: 10, tspin3: 29,
    clear_efficient: 25, upcomeAtt: 39, h_factor: 2, hole_dis_factor2: 12, hole_dis: 19,
    hole_dis_factor: 7, tspin: 24, hold_T: 21, hold_I: 16, clear_useless_factor: 14,
    dif_factor: 19, b2b: 0, combo: 30, avoid_softdrop: 0, tmini: 24, ass_bonus: 0,
  }),
  style('TST', {
    miny_factor: 16, hole: 9, open_hole: 11, v_transitions: 17, tspin3: 500,
    clear_efficient: 25, upcomeAtt: 39, h_factor: 2, hole_dis_factor2: 12, hole_dis: 19,
    hole_dis_factor: 7, tspin: 1, hold_T: 18, hold_I: 7, clear_useless_factor: 14,
    dif_factor: 19, b2b: 25, combo: 30, avoid_softdrop: 18, tmini: 19, ass_bonus: 0,
  }),
  style('Ultra', {
    miny_factor: 16, hole: 9, open_hole: 11, v_transitions: 23, tspin3: 20,
    clear_efficient: 1, upcomeAtt: 39, h_factor: 2, hole_dis_factor2: 12, hole_dis: 19,
    hole_dis_factor: 7, tspin: 24, hold_T: 32, hold_I: 16, clear_useless_factor: 1,
    dif_factor: 19, b2b: 500, combo: 0, avoid_softdrop: 63, tmini: 0, ass_bonus: 0,
  }),
  style('20 TSD', {
    miny_factor: 0, hole: 0, open_hole: 0, v_transitions: 500, tspin3: 0,
    clear_efficient: 0, upcomeAtt: 0, h_factor: 2, hole_dis_factor2: 12, hole_dis: 19,
    hole_dis_factor: 7, tspin: 74, hold_T: 0, hold_I: 0, clear_useless_factor: 0,
    dif_factor: 19, b2b: 500, combo: 0, avoid_softdrop: 0, tmini: 0, ass_bonus: 0,
  }),
];

/**
 * "Flat": the casual personality.
 *
 * It is the Zetris default with the spin machinery switched off (no T-spin
 * hunting, no back-to-back hoarding) and the hole/height weights turned up. It
 * plays a clean, honest stack and takes its clears as they come — which is what
 * a club-level human does, and exactly what the Easy level should look like.
 */
export const FLAT_STYLE: Style = style('Flat', {
  tspin: 0,
  tspin3: 0,
  hold_T: 0,
  b2b: 0,
  combo: 8,
  hole: 11,
  open_hole: 13,
  miny_factor: 18,
  h_factor: 3,
});

export interface BotPreset {
  style: Style;
  /** pieces of lookahead */
  previews: number;
  /** beam width multiplier, 100 = the port's reference widths */
  intelligence: number;
  /** chance of taking the runner-up move instead of the best one */
  blunder: number;
  /** nominal per-decision budget (ms) before the frame budget is applied */
  timeBudgetMs: number;
}

export const DIFFICULTIES_CONFIG: Record<Difficulty, BotPreset> = {
  easy: {
    style: FLAT_STYLE,
    previews: 1,
    intelligence: 5,
    blunder: 0.35,
    timeBudgetMs: 4,
  },
  medium: {
    style: ZETRIS_STYLES[0],
    previews: 2,
    intelligence: 12,
    blunder: 0.12,
    timeBudgetMs: 10,
  },
  hard: {
    style: ZETRIS_STYLES[0],
    previews: 3,
    intelligence: 18,
    blunder: 0,
    timeBudgetMs: 20,
  },
  expert: {
    style: ZETRIS_STYLES[0],
    previews: 4,
    intelligence: 20,
    blunder: 0,
    timeBudgetMs: 30,
  },
};

/** Short description of what a level's brain is, for the UI. */
export const DIFFICULTY_NOTES: Record<Difficulty, string> = {
  easy: 'MisaMino "Flat": clean stacking, no spin hunting, one piece ahead.',
  medium: 'Zetris "T-Spin+ B2B": keeps a back-to-back chain, two pieces ahead.',
  hard: 'Zetris "T-Spin+ B2B": three pieces ahead, hunts T-spins and tetrises.',
  expert: 'Zetris "T-Spin+ B2B": four pieces ahead at a wide beam.',
};

export function clampDifficulty(d: string): Difficulty {
  return d === 'easy' || d === 'medium' || d === 'hard' || d === 'expert' ? d : 'medium';
}
