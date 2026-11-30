/**
 * Guards the Gamepad API reading against its sparse-list shape.
 * Run: npx tsx scripts/gamepad-check.ts
 *
 * The bug this exists for: the game read `navigator.getGamepads()[0]`, which is
 * null whenever the pad is not in slot 0 — input and rebinding both went dead
 * with no error anywhere.
 */
import { buttonLabel, detectPadFamily, getPrimaryGamepad, pressedButtons, probeGamepad } from '../src/gamepad';

let fails = 0;
const check = (name: string, ok: boolean, extra = '') => {
  if (!ok) fails++;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${extra ? `  (${extra})` : ''}`);
};

const pad = (id: string, connected = true, pressedIdx: number[] = []): Gamepad => ({
  id,
  connected,
  index: 0,
  mapping: 'standard',
  timestamp: 0,
  axes: [0, 0, 0, 0],
  buttons: Array.from({ length: 17 }, (_, i) => ({
    pressed: pressedIdx.includes(i),
    touched: false,
    value: pressedIdx.includes(i) ? 1 : 0,
  })),
  vibrationActuator: null,
});

const withGamepads = (pads: (Gamepad | null)[]) => {
  Object.defineProperty(globalThis.navigator, 'getGamepads', {
    value: () => pads,
    configurable: true,
    writable: true,
  });
};

console.log('\n== primary gamepad ==');
withGamepads([pad('Xbox', true), null, null, null]);
check('slot 0 is used when the pad is there', getPrimaryGamepad()?.id === 'Xbox');

withGamepads([null, pad('DualSense', true), null, null]);
check('a pad in another slot is still found', getPrimaryGamepad()?.id === 'DualSense',
  'the old code read [0] and got null');

withGamepads([null, null, null, null]);
check('no pads means null', getPrimaryGamepad() === null);

withGamepads([pad('Stale', false), pad('Live', true), null, null]);
check('a disconnected slot is skipped', getPrimaryGamepad()?.id === 'Live');

Object.defineProperty(globalThis.navigator, 'getGamepads', {
  value: () => { throw new Error('permission denied'); },
  configurable: true,
  writable: true,
});
check('a throwing getGamepads degrades to null', getPrimaryGamepad() === null);
check('a blocked page is reported as blocked, not as "no pad"', probeGamepad().status === 'blocked');

withGamepads([null, null, null, null]);
check('no pads is reported as none', probeGamepad().status === 'none');
withGamepads([null, pad('DualSense', true), null, null]);
{
  const probe = probeGamepad();
  check('a working pad is reported with its id', probe.status === 'ok' && probe.pad.id === 'DualSense');
}

console.log('\n== button labels ==');

const XBOX_ID = 'Xbox 360 Controller (XINPUT STANDARD GAMEPAD)';
const DS4_ID = 'Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)';
const DUALSENSE_ID = 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)';
const SWITCH_ID = 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)';
const GENERIC_ID = 'USB Gamepad';

const padOf = (id: string, mapping: string | null = 'standard'): { id: string; mapping: string | null } => ({ id, mapping });

check('Xbox face buttons', buttonLabel(1, padOf(XBOX_ID)) === 'B (1)', buttonLabel(1, padOf(XBOX_ID)));
check('Xbox shoulders and D-pad',
  buttonLabel(4, padOf(XBOX_ID)) === 'LB (4)' && buttonLabel(12, padOf(XBOX_ID)) === 'D-pad up (12)');

check('PlayStation face buttons use the shapes',
  ['Cross (0)', 'Circle (1)', 'Square (2)', 'Triangle (3)'].every((want, i) => buttonLabel(i, padOf(DS4_ID)) === want),
  buttonLabel(1, padOf(DS4_ID)));
check('DualSense is detected as PlayStation too', detectPadFamily(DUALSENSE_ID) === 'playstation');
check('PlayStation shoulders', buttonLabel(4, padOf(DS4_ID)) === 'L1 (4)' && buttonLabel(7, padOf(DS4_ID)) === 'R2 (7)');

check('Nintendo face buttons are swapped, not renamed',
  ['B (0)', 'A (1)', 'Y (2)', 'X (3)'].every((want, i) => buttonLabel(i, padOf(SWITCH_ID)) === want),
  buttonLabel(1, padOf(SWITCH_ID)));
check('Nintendo triggers and system buttons',
  buttonLabel(6, padOf(SWITCH_ID)) === 'ZL (6)' && buttonLabel(9, padOf(SWITCH_ID)) === 'Plus (9)');

check('an unknown pad keeps the Xbox names (standard positions)', buttonLabel(1, padOf(GENERIC_ID)) === 'B (1)');
check('a non-standard pad falls back to numbers', buttonLabel(1, padOf(XBOX_ID, '')) === 'Button 1');
check('no pad falls back to numbers', buttonLabel(0, null) === 'Button 0');
check('an out-of-range index falls back too', buttonLabel(20, padOf(XBOX_ID)) === 'Button 20');

console.log('\n== pressed buttons ==');
withGamepads([pad('Xbox', true, [0, 4])]);
check('held buttons are reported', pressedButtons(getPrimaryGamepad()).join(',') === '0,4');
check('a missing pad reports nothing', pressedButtons(null).length === 0);

console.log(fails ? `\n${fails} check(s) failed\n` : '\nall checks passed\n');
process.exit(fails ? 1 : 0);
