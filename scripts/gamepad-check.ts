/**
 * Guards the Gamepad API reading against its sparse-list shape.
 * Run: npx tsx scripts/gamepad-check.ts
 *
 * The bug this exists for: the game read `navigator.getGamepads()[0]`, which is
 * null whenever the pad is not in slot 0 — input and rebinding both went dead
 * with no error anywhere.
 */
import { buttonLabel, getPrimaryGamepad, pressedButtons, probeGamepad } from '../src/gamepad';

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
check('standard mapping gets names', buttonLabel(1, 'standard') === 'B (1)', buttonLabel(1, 'standard'));
check('d-pad gets names', buttonLabel(12, 'standard') === 'D-pad up (12)');
check('a non-standard pad falls back to the number', buttonLabel(1, '') === 'Button 1');
check('an out-of-range index falls back too', buttonLabel(20, 'standard') === 'Button 20');

console.log('\n== pressed buttons ==');
withGamepads([pad('Xbox', true, [0, 4])]);
check('held buttons are reported', pressedButtons(getPrimaryGamepad()).join(',') === '0,4');
check('a missing pad reports nothing', pressedButtons(null).length === 0);

console.log(fails ? `\n${fails} check(s) failed\n` : '\nall checks passed\n');
process.exit(fails ? 1 : 0);
