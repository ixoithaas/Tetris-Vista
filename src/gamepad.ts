/**
 * Reading the Gamepad API without tripping over its shape.
 *
 * Three things bite here and all of them are silent:
 *
 *   1. `navigator.getGamepads()` is a *sparse, fixed-length* list. Slots with no
 *      controller are `null`, and a pad is not guaranteed to be in slot 0 — a
 *      stale entry or a second device can hold it. Reading `[0]` therefore
 *      misses a perfectly good controller, which reads to the player as "the
 *      gamepad doesn't work".
 *   2. A browser only reports a pad after it has seen input on it, so "none"
 *      and "not touched yet" look identical from here.
 *   3. Inside a cross-origin iframe the call throws when the embedder did not
 *      grant the `gamepad` permission policy. That is not the same problem as
 *      "no controller plugged in", so it is reported separately.
 */

export type GamepadProbe =
  | { status: 'ok'; pad: Gamepad }
  | { status: 'blocked' }
  | { status: 'unsupported' }
  | { status: 'none' };

/** What the Gamepad API currently offers, and why not when it offers nothing. */
export function probeGamepad(): GamepadProbe {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return { status: 'unsupported' };
  }

  let pads: (Gamepad | null)[];
  try {
    pads = Array.from(navigator.getGamepads());
  } catch {
    return { status: 'blocked' };
  }

  for (const gp of pads) {
    if (gp && gp.connected) return { status: 'ok', pad: gp };
  }
  return { status: 'none' };
}

/** The first controller that is actually connected, or null. */
export function getPrimaryGamepad(): Gamepad | null {
  const probe = probeGamepad();
  return probe.status === 'ok' ? probe.pad : null;
}

/**
 * Controller families.
 *
 * The Gamepad API never reports what a button is *called* — `mapping ===
 * 'standard'` only fixes the *positions*: index 0 is the bottom face button, 1
 * the right, 2 the left, 3 the top, 4/5 the shoulders, 6/7 the triggers, and
 * 12-15 the D-pad. The letters printed on the plastic differ per family, so the
 * family has to be inferred from `gamepad.id`:
 *
 *   Xbox         A(bottom) B(right) X(left)  Y(top)
 *   PlayStation  Cross     Circle    Square  Triangle
 *   Nintendo     B(bottom) A(right) Y(left)  X(top)
 *
 * In other words a binding stays on the same physical button; only its label
 * changes. That is what this file does.
 */
export type PadFamily = 'xbox' | 'playstation' | 'nintendo';

const FAMILY_NAMES: Record<PadFamily, string> = {
  xbox: 'Xbox layout',
  playstation: 'PlayStation layout',
  nintendo: 'Nintendo layout',
};

/** Sony vendor id is 054c, Nintendo's is 057e; the names are a fallback for ids that omit them. */
export function detectPadFamily(id: string | null | undefined): PadFamily {
  const s = (id ?? '').toLowerCase();
  if (/(054c|dualshock|dualsense|playstation|sony|wireless controller)/.test(s)) return 'playstation';
  if (/(057e|nintendo|switch|joy-?con|pro controller)/.test(s)) return 'nintendo';
  return 'xbox';
}

/** A human name for the family, for the settings readout. */
export function padFamilyName(family: PadFamily): string {
  return FAMILY_NAMES[family];
}

/** Button names per family, indexed by the W3C standard button number. */
const BUTTON_NAMES: Record<PadFamily, string[]> = {
  xbox: [
    'A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT',
    'Back', 'Start', 'LS', 'RS',
    'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Guide',
  ],
  playstation: [
    'Cross', 'Circle', 'Square', 'Triangle', 'L1', 'R1', 'L2', 'R2',
    'Create', 'Options', 'L3', 'R3',
    'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'PS',
  ],
  nintendo: [
    'B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR',
    'Minus', 'Plus', 'L3', 'R3',
    'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Home',
  ],
};

/**
 * Human label for a button index, e.g. `Circle (1)` on a DualSense, `A (1)` on a
 * Switch Pro, `B (1)` on an Xbox pad. Falls back to the raw number when the pad
 * does not report the standard mapping, or when nothing is connected (we cannot
 * know the family then).
 */
export function buttonLabel(
  index: number,
  pad: { id: string; mapping: string | null } | null | undefined,
): string {
  if (!pad || pad.mapping !== 'standard') return `Button ${index}`;
  const name = BUTTON_NAMES[detectPadFamily(pad.id)][index];
  return name ? `${name} (${index})` : `Button ${index}`;
}

/** Indices of every button currently held down. */
export function pressedButtons(gp: Gamepad | null): number[] {
  if (!gp) return [];
  const pressed: number[] = [];
  for (let i = 0; i < gp.buttons.length; i++) {
    if (gp.buttons[i]?.pressed) pressed.push(i);
  }
  return pressed;
}
