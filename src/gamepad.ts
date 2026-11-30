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
 * Names for the W3C standard gamepad layout, which every Xbox/DualShock pad
 * reports when `gamepad.mapping === 'standard'`. "Button 1" means nothing to a
 * player; "B (1)" does.
 */
const STANDARD_BUTTONS = [
  'A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT',
  'Back', 'Start', 'LS', 'RS',
  'D-pad up', 'D-pad down', 'D-pad left', 'D-pad right', 'Guide',
];

/** Human label for a button index, falling back to the raw number. */
export function buttonLabel(index: number, mapping?: string | null): string {
  if (mapping === 'standard' && STANDARD_BUTTONS[index]) {
    return `${STANDARD_BUTTONS[index]} (${index})`;
  }
  return `Button ${index}`;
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
