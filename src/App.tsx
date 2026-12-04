import React, { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Play, RotateCcw, Settings, X, Download, Upload, Sparkles } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { calculateGarbage } from './attackTable';
import {
  GamepadProbe,
  buttonLabel,
  detectPadFamily,
  getPrimaryGamepad,
  padFamilyName,
  pressedButtons,
  probeGamepad,
} from './gamepad';
import {
  Difficulty,
  DIFFICULTIES,
  DIFFICULTY_LABELS,
  DIFFICULTY_NOTES,
  decide as aiDecide,
  resolveTarget,
} from './ai';
import {
  ANIMATION_CATALOG,
  AnimationKey,
  AnimationSettings,
  CalloutItem,
  DEFAULT_ANIMATION_SETTINGS,
  applyBoardImpulse,
  createArenaVfxState,
  createBoardVfxState,
  emitConfettiVfx,
  emitGarbageBeamVfx,
  emitHardDropVfx,
  emitLineClearVfx,
  emitLockFlashVfx,
  emitRotationGhostVfx,
  hasActiveArenaVfx,
  hasActiveBoardVfx,
  renderBoardVfxOverlay,
  renderBoardVfxUnderlay,
  renderLockDelayPulse,
  updateAndRenderArenaBeams,
  updateBoardVfx,
} from './animations';
import { AnimationStudio } from './AnimationStudio';

const COLS = 10;
const ROWS = 20;
const BLOCK_SIZE = 30;

const SHAPES = [
  [],
  [[0,0,0,0], [1,1,1,1], [0,0,0,0], [0,0,0,0]], // I
  [[2,0,0], [2,2,2], [0,0,0]], // J
  [[0,0,3], [3,3,3], [0,0,0]], // L
  [[4,4], [4,4]], // O
  [[0,5,5], [5,5,0], [0,0,0]], // S
  [[0,6,0], [6,6,6], [0,0,0]], // T
  [[7,7,0], [0,7,7], [0,0,0]]  // Z
];

const COLORS = [
  'transparent',
  '#06b6d4', // cyan-500
  '#3b82f6', // blue-500
  '#f97316', // orange-500
  '#eab308', // yellow-500
  '#22c55e', // green-500
  '#a855f7', // purple-500
  '#ef4444', // red-500
  '#64748b'  // slate-500 (garbage)
];

const DEFAULT_KEYBINDINGS = {
  moveLeft: 'ArrowLeft',
  moveRight: 'ArrowRight',
  softDrop: 'ArrowDown',
  hardDrop: ' ',
  rotate: 'ArrowUp',
  rotateAntiClockwise: 'z',
  rotate180: 'a',
  hold: 'c',
  pause: 'Escape',
  restart: 'r'
};

/** Pretty label for a key value captured from KeyboardEvent.key. */
const keyLabel = (key: string): string => {
  if (key === ' ') return 'Space';
  if (key === 'Escape') return 'Esc';
  if (key.startsWith('Arrow')) return key.slice(5);
  return key.length === 1 ? key.toUpperCase() : key;
};

/**
 * Defaults for a standard-mapping pad (Xbox / DualShock, which is what most
 * controllers report). Index numbers are the W3C "standard gamepad" layout:
 * 0 A/Cross, 1 B/Circle, 2 X/Square, 3 Y/Triangle, 4 LB/L1, 5 RB/R1,
 * 12-14 D-pad up/down/left, 15 D-pad right.
 *
 * Clockwise on B, anticlockwise on A, 180 on X, hold on the right bumper, and
 * the D-pad for movement — the layout that matches what players expect from a
 * pad rather than the keyboard's Z/X/C.
 */
const DEFAULT_GAMEPAD_BINDINGS = {
  moveLeft: 14, // D-pad Left
  moveRight: 15, // D-pad Right
  softDrop: 13, // D-pad Down
  hardDrop: 12, // D-pad Up
  rotate: 1,    // B / Circle
  rotateAntiClockwise: 0, // A / Cross
  rotate180: 2, // X / Square
  hold: 5,      // RB / R1
  pause: 9,     // Start / Options / Plus
  restart: 8    // Back / Create / Minus
};

const DEFAULT_HANDLING = {
  das: 150,
  arr: 20,
  dcd: 0,
  sdf: 20,
  randomizer: '7-bag'
};

const KICK_DATA_JLSTZ: Record<string, {x: number, y: number}[]> = {
  '0->1': [{x:0,y:0}, {x:-1,y:0}, {x:-1,y:-1}, {x:0,y:2}, {x:-1,y:2}],
  '1->0': [{x:0,y:0}, {x:1,y:0}, {x:1,y:1}, {x:0,y:-2}, {x:1,y:-2}],
  '1->2': [{x:0,y:0}, {x:1,y:0}, {x:1,y:1}, {x:0,y:-2}, {x:1,y:-2}],
  '2->1': [{x:0,y:0}, {x:-1,y:0}, {x:-1,y:-1}, {x:0,y:2}, {x:-1,y:2}],
  '2->3': [{x:0,y:0}, {x:1,y:0}, {x:1,y:-1}, {x:0,y:2}, {x:1,y:2}],
  '3->2': [{x:0,y:0}, {x:-1,y:0}, {x:-1,y:1}, {x:0,y:-2}, {x:-1,y:-2}],
  '3->0': [{x:0,y:0}, {x:-1,y:0}, {x:-1,y:1}, {x:0,y:-2}, {x:-1,y:-2}],
  '0->3': [{x:0,y:0}, {x:1,y:0}, {x:1,y:-1}, {x:0,y:2}, {x:1,y:2}],
};

const KICK_DATA_I: Record<string, {x: number, y: number}[]> = {
  '0->1': [{x:0,y:0}, {x:-2,y:0}, {x:1,y:0}, {x:-2,y:1}, {x:1,y:-2}],
  '1->0': [{x:0,y:0}, {x:2,y:0}, {x:-1,y:0}, {x:2,y:-1}, {x:-1,y:2}],
  '1->2': [{x:0,y:0}, {x:-1,y:0}, {x:2,y:0}, {x:-1,y:-2}, {x:2,y:1}],
  '2->1': [{x:0,y:0}, {x:1,y:0}, {x:-2,y:0}, {x:1,y:2}, {x:-2,y:-1}],
  '2->3': [{x:0,y:0}, {x:2,y:0}, {x:-1,y:0}, {x:2,y:-1}, {x:-1,y:2}],
  '3->2': [{x:0,y:0}, {x:-2,y:0}, {x:1,y:0}, {x:-2,y:1}, {x:1,y:-2}],
  '3->0': [{x:0,y:0}, {x:1,y:0}, {x:-2,y:0}, {x:1,y:2}, {x:-2,y:-1}],
  '0->3': [{x:0,y:0}, {x:-1,y:0}, {x:2,y:0}, {x:-1,y:-2}, {x:2,y:1}],
};

const KICK_DATA_180: Record<string, {x: number, y: number}[]> = {
  '0->2': [{x:0,y:0}, {x:0,y:1}, {x:1,y:1}, {x:-1,y:1}, {x:1,y:0}, {x:-1,y:0}],
  '1->3': [{x:0,y:0}, {x:1,y:0}, {x:1,y:2}, {x:1,y:1}, {x:0,y:2}, {x:0,y:1}],
  '2->0': [{x:0,y:0}, {x:0,y:-1}, {x:-1,y:-1}, {x:1,y:-1}, {x:-1,y:0}, {x:1,y:0}],
  '3->1': [{x:0,y:0}, {x:-1,y:0}, {x:-1,y:2}, {x:-1,y:1}, {x:0,y:2}, {x:0,y:1}],
};

const rotateMatrix = (matrix: number[][], dir: number) => {
  const N = matrix.length;
  if (dir === 1) {
    return matrix.map((row, i) =>
      row.map((val, j) => matrix[N - 1 - j][i])
    );
  } else if (dir === -1) {
    return matrix.map((row, i) =>
      row.map((val, j) => matrix[j][N - 1 - i])
    );
  } else if (dir === 2) {
    return matrix.map((row, i) =>
      row.map((val, j) => matrix[N - 1 - i][N - 1 - j])
    );
  }
  return matrix;
};

let audioCtx: AudioContext | null = null;
const getAudioCtx = () => {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
  return audioCtx;
};

const playTone = (frequency: number, type: OscillatorType, duration: number, vol = 0.1) => {
  try {
    const ctx = getAudioCtx();
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, ctx.currentTime);
    
    gainNode.gain.setValueAtTime(vol, ctx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + duration);
    
    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);
    
    oscillator.start();
    oscillator.stop(ctx.currentTime + duration);
  } catch (e) {
    console.error("Audio play failed", e);
  }
};

const playRotateSound = () => playTone(600, 'sine', 0.1, 0.05);
const playClearSound = () => {
  playTone(523.25, 'triangle', 0.1, 0.1);
  setTimeout(() => playTone(659.25, 'triangle', 0.1, 0.1), 100);
  setTimeout(() => playTone(783.99, 'triangle', 0.2, 0.1), 200);
};
const playGameOverSound = () => {
  playTone(300, 'sawtooth', 0.3, 0.1);
  setTimeout(() => playTone(280, 'sawtooth', 0.3, 0.1), 250);
  setTimeout(() => playTone(260, 'sawtooth', 0.5, 0.1), 500);
};

function createEmptyBoard() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(0));
}

/**
 * A piece drawn small, for the Hold and Next boxes.
 *
 * Drawn on a `<canvas>` rather than as a grid of divs. The div version was
 * correct markup but repainted a dozen small bordered boxes with overlays
 * inside a 128 px panel every time the queue moved; at speed the browser's
 * compositor kept stale tiles around, which showed up as cells of different
 * pieces bleeding into each other. A canvas is one element: it is cleared and
 * redrawn in a single paint, so a slot can only ever show one piece.
 *
 * Every preview occupies the same 4x2 cell slot (80x40 px) with the trimmed
 * shape centred inside it, so the queue never changes size and nothing around
 * it moves.
 */
const MINI_CELL = 20;
const MINI_COLS = 4;
const MINI_ROWS = 2;
const MINI_W = MINI_COLS * MINI_CELL;
const MINI_H = MINI_ROWS * MINI_CELL;

/** Shape with its empty rows/columns trimmed away, so it can be centred. */
function trimmedShape(typeId: number): { cells: number[][], w: number, h: number } {
  const matrix = SHAPES[typeId];
  let minX = matrix[0].length;
  let maxX = 0;
  let minY = matrix.length;
  let maxY = 0;

  matrix.forEach((row, y) => {
    row.forEach((val, x) => {
      if (val) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    });
  });

  const cells: number[][] = [];
  for (let y = minY; y <= maxY; y++) {
    const row: number[] = [];
    for (let x = minX; x <= maxX; x++) row.push(matrix[y][x]);
    cells.push(row);
  }
  return { cells, w: maxX - minX + 1, h: maxY - minY + 1 };
}

const MiniPiece = memo(function MiniPiece({ typeId, disabled = false }: { typeId: number, disabled?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Layout effect so the piece is on screen in the same frame the slot changes;
  // a passive effect leaves one blank frame, which is visible at speed.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Back the canvas at the display resolution so the blocks stay crisp.
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (canvas.width !== MINI_W * dpr || canvas.height !== MINI_H * dpr) {
      canvas.width = MINI_W * dpr;
      canvas.height = MINI_H * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, MINI_W, MINI_H);
    if (!typeId) return;

    const { cells, w, h } = trimmedShape(typeId);
    const color = COLORS[typeId];
    const ox = Math.round((MINI_W - w * MINI_CELL) / 2);
    const oy = Math.round((MINI_H - h * MINI_CELL) / 2);

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (!cells[y][x]) continue;
        const px = ox + x * MINI_CELL;
        const py = oy + y * MINI_CELL;

        ctx.fillStyle = color;
        ctx.fillRect(px, py, MINI_CELL, MINI_CELL);

        // Same gloss the board blocks have: a light top edge and left edge.
        ctx.fillStyle = 'rgba(255,255,255,0.20)';
        ctx.fillRect(px, py, MINI_CELL, MINI_CELL / 4);
        ctx.fillRect(px, py, MINI_CELL / 4, MINI_CELL);

        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.lineWidth = 1;
        ctx.strokeRect(px + 0.5, py + 0.5, MINI_CELL - 1, MINI_CELL - 1);
      }
    }
  }, [typeId]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: MINI_W, height: MINI_H, display: 'block' }}
      className={disabled ? 'opacity-50 grayscale' : ''}
    />
  );
});

const checkPerfectClear = (board: number[][]) => {
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (board[y][x] !== 0) return false;
    }
  }
  return true;
};

/**
 * The board-space T-spin rule (three-corner rule + mini detection).
 *
 * This reads the *cleared* board, so any material this piece placed is gone and
 * the corners can only be seen for rows that survived the clear. The renderer and
 * the AI therefore also record the rule result at lock time, when the board still
 * contains the piece; `spinAtLock` is preferred whenever it is available.
 */
const getSpinType = (
  board: number[][],
  piece: { typeId: number, x: number, y: number, rotationState: number },
  lastMove: { type: 'move' | 'rotate' | 'drop' | 'hardDrop', kickIndex?: number } | null
): 'normal' | 'mini' | null => {
  if (!lastMove || lastMove.type !== 'rotate') return null;

  if (piece.typeId === 6) {
    const corners = [
      { x: piece.x, y: piece.y },         // Top-left
      { x: piece.x + 2, y: piece.y },     // Top-right
      { x: piece.x + 2, y: piece.y + 2 }, // Bottom-right
      { x: piece.x, y: piece.y + 2 }      // Bottom-left
    ];

    let occupiedCorners = 0;
    const occupied = corners.map(c => {
      const isOccupied =
        c.y < 0 || c.y >= ROWS || c.x < 0 || c.x >= COLS || board[c.y][c.x] !== 0;
      if (isOccupied) occupiedCorners++;
      return isOccupied;
    });

    if (occupiedCorners < 3) return null;

    let frontCornersOccupied = 0;
    if (piece.rotationState === 0) {
      if (occupied[0]) frontCornersOccupied++;
      if (occupied[1]) frontCornersOccupied++;
    } else if (piece.rotationState === 1) {
      if (occupied[1]) frontCornersOccupied++;
      if (occupied[2]) frontCornersOccupied++;
    } else if (piece.rotationState === 2) {
      if (occupied[2]) frontCornersOccupied++;
      if (occupied[3]) frontCornersOccupied++;
    } else if (piece.rotationState === 3) {
      if (occupied[3]) frontCornersOccupied++;
      if (occupied[0]) frontCornersOccupied++;
    }

    if (lastMove.kickIndex === 4) return 'normal';
    if (frontCornersOccupied === 2) return 'normal';
    return 'mini';
  }
  return null;
};

const getBoardMaxHeight = (board: number[][]): number => {
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (board[y][x] !== 0) return ROWS - y;
    }
  }
  return 0;
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const arenaCanvasRef = useRef<HTMLCanvasElement>(null);
  const p1BoardBoxRef = useRef<HTMLDivElement>(null);
  const aiBoardBoxRef = useRef<HTMLDivElement>(null);
  const p1GarbageBarRef = useRef<HTMLDivElement>(null);
  const aiGarbageBarRef = useRef<HTMLDivElement>(null);
  
  const [score, setScore] = useState(0);
  const [p1Garbage, setP1Garbage] = useState(0);
  const [gameOver, setGameOver] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  
  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'keyboard' | 'gamepad' | 'handling' | 'graphics'>('keyboard');
  const [showAnimations, setShowAnimations] = useState(false);
  
  const [animationSettings, setAnimationSettings] = useState<AnimationSettings>(() => {
    try {
      const saved = localStorage.getItem('tetris-vista-animations');
      if (saved) {
        return { ...DEFAULT_ANIMATION_SETTINGS, ...JSON.parse(saved) };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_ANIMATION_SETTINGS;
  });
  const animSettingsRef = useRef<AnimationSettings>(animationSettings);
  useEffect(() => {
    animSettingsRef.current = animationSettings;
    try {
      localStorage.setItem('tetris-vista-animations', JSON.stringify(animationSettings));
    } catch {
      // ignore storage errors
    }
  }, [animationSettings]);

  const p1VfxRef = useRef(createBoardVfxState());
  const aiVfxRef = useRef(createBoardVfxState());
  const arenaVfxRef = useRef(createArenaVfxState());
  const vfxIdleRequestRef = useRef<number | null>(null);
  const vfxIdleLastTimeRef = useRef(0);

  const [p1Callouts, setP1Callouts] = useState<CalloutItem[]>([]);
  const [aiCallouts, setAiCallouts] = useState<CalloutItem[]>([]);
  const calloutIdRef = useRef(1);
  const demoCalloutStepRef = useRef(0);
  const demoGlowToggleRef = useRef(false);

  const [p1Danger, setP1Danger] = useState(false);
  const [p1Fever, setP1Fever] = useState(false);
  const [aiDanger, setAiDanger] = useState(false);
  const [aiFever, setAiFever] = useState(false);
  const [p1DemoGlow, setP1DemoGlow] = useState<'none' | 'danger' | 'fever'>('none');

  const [p1Ambient, setP1Ambient] = useState<{ color: string; pulseKey: number }>({ color: '#06b6d4', pulseKey: 0 });
  const [aiAmbient, setAiAmbient] = useState<{ color: string; pulseKey: number }>({ color: '#a855f7', pulseKey: 0 });
  const [p1GarbageSurgeKey, setP1GarbageSurgeKey] = useState(0);
  const [aiGarbageSurgeKey, setAiGarbageSurgeKey] = useState(0);
  const [holdAnimKey, setHoldAnimKey] = useState(0);
  const [nextAnimKey, setNextAnimKey] = useState(0);
  const [aiNextAnimKey, setAiNextAnimKey] = useState(0);
  const [demoHoldPiece, setDemoHoldPiece] = useState<number | null>(null);
  const [demoNextPieces, setDemoNextPieces] = useState<number[]>([6, 1, 3]);
  const [scoreDemoPulseKey, setScoreDemoPulseKey] = useState(0);
  
  /**
   * `versus` is the two-board battle; `solo` (shown as "Single Player") is one
   * board with no opponent, no garbage and nothing to do but stack — a marathon
   * run. Single Player is the default: it is the mode the site opens in, and the
   * first option in the switcher.
   */
  const [gameMode, setGameMode] = useState<'versus' | 'solo'>('solo');
  const gameModeRef = useRef(gameMode);
  useEffect(() => { gameModeRef.current = gameMode; }, [gameMode]);
  const [lines, setLines] = useState(0);

  const [isAiEnabled, setIsAiEnabled] = useState(false);
  const isAiEnabledRef = useRef(isAiEnabled);
  useEffect(() => { isAiEnabledRef.current = isAiEnabled; }, [isAiEnabled]);
  
  const [aiPps, setAiPps] = useState(2); // Pieces per second
  const aiPpsRef = useRef(aiPps);
  useEffect(() => { aiPpsRef.current = aiPps; }, [aiPps]);
  
  const [aiDifficulty, setAiDifficulty] = useState<Difficulty>('medium');
  const aiDifficultyRef = useRef(aiDifficulty);
  useEffect(() => { aiDifficultyRef.current = aiDifficulty; }, [aiDifficulty]);
  
  const p1AiTargetRef = useRef<{x: number, y: number, rotation: number, lastMove: any} | null>(null);
  const p1AiTimerRef = useRef(0);

  const [keybindings, setKeybindings] = useState(DEFAULT_KEYBINDINGS);
  const [listeningKey, setListeningKey] = useState<string | null>(null);
  
  const [gamepadBindings, setGamepadBindings] = useState(DEFAULT_GAMEPAD_BINDINGS);
  const [listeningGamepadKey, setListeningGamepadKey] = useState<string | null>(null);
  const [gamepadInfo, setGamepadInfo] = useState<{
    probe: GamepadProbe['status'];
    id: string | null;
    mapping: string | null;
    pressed: number[];
  }>({
    probe: 'none',
    id: null,
    mapping: null,
    pressed: [],
  });
  const padPressedRef = useRef<Set<number>>(new Set());
  
  const [handling, setHandling] = useState(DEFAULT_HANDLING);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  const pieceSequenceRef = useRef<number[]>([]);
  const p1PieceIndexRef = useRef<number>(0);
  const aiPieceIndexRef = useRef<number>(0);

  const nextPiecesRef = useRef<number[]>([]);
  const [nextPieces, setNextPieces] = useState<number[]>([]);
  
  const aiCanvasRef = useRef<HTMLCanvasElement>(null);
  const aiBoardRef = useRef<number[][]>(createEmptyBoard());
  const aiPieceRef = useRef<any>(null);
  const [aiScore, setAiScore] = useState(0);
  const [aiGarbage, setAiGarbage] = useState(0);
  const [aiGameOver, setAiGameOver] = useState(false);
  const aiGameOverRef = useRef(false);
  const aiNextPiecesRef = useRef<number[]>([]);
  const [aiNextPieces, setAiNextPieces] = useState<number[]>([]);
  
  const p1GarbageQueueRef = useRef<number>(0);
  const aiGarbageQueueRef = useRef<number>(0);
  
  const p1ComboRef = useRef<number>(-1);
  const p1B2bCounterRef = useRef<number>(0);
  const p1LastMoveRef = useRef<{ type: 'move' | 'rotate' | 'drop' | 'hardDrop', kickIndex?: number } | null>(null);
  const p1SpinAtLockRef = useRef<'normal' | 'mini' | null>(null);
  
  const aiComboRef = useRef<number>(-1);
  const aiB2bCounterRef = useRef<number>(0);
  const aiLastMoveRef = useRef<{ type: 'move' | 'rotate' | 'drop' | 'hardDrop', kickIndex?: number } | null>(null);
  const aiSpinAtLockRef = useRef<'normal' | 'mini' | null>(null);
  
  const p1ClearingLinesRef = useRef<{ y: number, blocks: number[], timer: number }[]>([]);
  const aiClearingLinesRef = useRef<{ y: number, blocks: number[], timer: number }[]>([]);
  
  const aiDropCounterRef = useRef<number>(0);
  const aiTargetRef = useRef<{x: number, y: number, rotation: number, lastMove: any} | null>(null);
  const aiTimerRef = useRef(0);

  // ---- AI brain state (shared by both boards) ------------------------------
  const [aiHold, setAiHold] = useState<number | null>(null);
  const aiHoldRef = useRef<number | null>(null);
  const aiCanHoldRef = useRef(true);
  const p1CanHoldRef = useRef(true);
  // The garbage queue a plan was made against. If it moves while the piece is
  // still in the air, re-plan: a clear cancels queued rows, but only if the bot
  // knows they are there.
  const p1PlanGarbageRef = useRef(0);
  const aiPlanGarbageRef = useRef(0);
  const [aiStrategy, setAiStrategy] = useState<{ label: string; detail: string } | null>(null);
  const aiStrategyRef = useRef<{ label: string; detail: string } | null>(null);
  const aiDecisionIdRef = useRef(0);
  
  const [heldPiece, setHeldPiece] = useState<number | null>(null);
  const [hasHeld, setHasHeld] = useState(false);
  const hasHeldRef = useRef(false);

  const setHasHeldBoth = useCallback((val: boolean) => {
    hasHeldRef.current = val;
    setHasHeld(val);
  }, []);
  
  const boardRef = useRef(createEmptyBoard());
  const pieceRef = useRef<{matrix: number[][], x: number, y: number, typeId: number, rotationState: number} | null>(null);
  const dropCounterRef = useRef(0);
  const lastTimeRef = useRef(0);
  const requestRef = useRef<number | null>(null);
  const isDraggingRef = useRef(false);
  const dragOffsetXRef = useRef(0);
  const dragOffsetYRef = useRef(0);
  const lastGamepadStateRef = useRef<{ [key: string]: boolean }>({});
  
  const keysRef = useRef({ left: false, right: false, down: false });
  const activeDirRef = useRef<1 | -1 | 0>(0);
  const dasTimerRef = useRef(0);
  const arrTimerRef = useRef(0);
  const dcdTimerRef = useRef(0);
  
  const lockTimerRef = useRef(0);
  const lockResetsRef = useRef(0);
  const lowestYRef = useRef(0);

  const isPlayingRef = useRef(isPlaying);
  const pausedRef = useRef(false);
  /** startGame lives further down the component; the pad poller needs it here. */
  const startGameRef = useRef<() => void>(() => {});
  const gameOverRef = useRef(gameOver);

  useEffect(() => { isPlayingRef.current = isPlaying; }, [isPlaying]);
  useEffect(() => { gameOverRef.current = gameOver; }, [gameOver]);

  /**
   * Pause stops the simulation but leaves the animation loop running, so the
   * controller can still unpause. Held movement keys are dropped on the way in
   * so nothing fires the moment play resumes.
   */
  const togglePause = useCallback(() => {
    if (!isPlayingRef.current || gameOverRef.current) return;
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPaused(next);
    keysRef.current = { left: false, right: false, down: false };
    activeDirRef.current = 0;
    dasTimerRef.current = 0;
    arrTimerRef.current = 0;
    if (!next) lastTimeRef.current = performance.now();
  }, []);

  const collide = useCallback((board: number[][], piece: {matrix: number[][], x: number, y: number}) => {
    const m = piece.matrix;
    for (let y = 0; y < m.length; ++y) {
      for (let x = 0; x < m[y].length; ++x) {
        if (m[y][x] !== 0 &&
           (board[y + piece.y] && board[y + piece.y][x + piece.x]) !== 0) {
          return true;
        }
      }
    }
    return false;
  }, []);

  const merge = useCallback((board: number[][], piece: {matrix: number[][], x: number, y: number}) => {
    piece.matrix.forEach((row, y) => {
      row.forEach((value, x) => {
        if (value !== 0) {
          if (board[y + piece.y]) {
            board[y + piece.y][x + piece.x] = value;
          }
        }
      });
    });
  }, []);


  const drawMatrix = useCallback((matrix: number[][], offset: {x: number, y: number}, ctx: CanvasRenderingContext2D, isGhost: boolean | 'ai' = false) => {
    matrix.forEach((row, y) => {
      row.forEach((value, x) => {
        if (value !== 0) {
          if (isGhost === 'ai') {
            ctx.fillStyle = COLORS[value] + '20'; // 12.5% opacity
            ctx.fillRect((x + offset.x) * BLOCK_SIZE, (y + offset.y) * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
            ctx.strokeStyle = '#06b6d4'; // cyan-500
            ctx.lineWidth = 2;
            ctx.strokeRect((x + offset.x) * BLOCK_SIZE, (y + offset.y) * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
          } else if (isGhost) {
            ctx.fillStyle = COLORS[value] + '40'; // 25% opacity
            ctx.fillRect((x + offset.x) * BLOCK_SIZE, (y + offset.y) * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
            ctx.strokeStyle = COLORS[value] + '80'; // 50% opacity border
            ctx.lineWidth = 2;
            ctx.strokeRect((x + offset.x) * BLOCK_SIZE, (y + offset.y) * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
          } else {
            ctx.fillStyle = COLORS[value];
            ctx.fillRect((x + offset.x) * BLOCK_SIZE, (y + offset.y) * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
            
            ctx.fillStyle = 'rgba(255,255,255,0.2)';
            ctx.fillRect((x + offset.x) * BLOCK_SIZE, (y + offset.y) * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE / 4);
            ctx.fillRect((x + offset.x) * BLOCK_SIZE, (y + offset.y) * BLOCK_SIZE, BLOCK_SIZE / 4, BLOCK_SIZE);
            
            ctx.strokeStyle = 'rgba(0,0,0,0.5)';
            ctx.lineWidth = 1;
            ctx.strokeRect((x + offset.x) * BLOCK_SIZE, (y + offset.y) * BLOCK_SIZE, BLOCK_SIZE, BLOCK_SIZE);
          }
        }
      });
    });
  }, []);

  const pushCallout = useCallback((
    target: 'p1' | 'ai',
    title: string,
    color: string,
    accentColor: string,
    subtitle?: string,
    badge?: string
  ) => {
    if (!animSettingsRef.current.actionCallouts) return;
    const id = calloutIdRef.current++;
    const item: CalloutItem = {
      id,
      title,
      subtitle,
      badge,
      color,
      accentColor,
      createdAt: performance.now(),
    };
    const setter = target === 'p1' ? setP1Callouts : setAiCallouts;
    setter((prev) => [...prev.slice(-2), item]);
    setTimeout(() => {
      setter((prev) => prev.filter((c) => c.id !== id));
    }, 1350);
  }, []);

  const syncDangerFeverState = useCallback(() => {
    const p1MaxH = getBoardMaxHeight(boardRef.current);
    const aiMaxH = getBoardMaxHeight(aiBoardRef.current);
    setP1Danger(p1MaxH >= 15 || p1GarbageQueueRef.current >= 6);
    setP1Fever(p1B2bCounterRef.current >= 2 || p1ComboRef.current >= 2);
    setAiDanger(aiMaxH >= 15 || aiGarbageQueueRef.current >= 6);
    setAiFever(aiB2bCounterRef.current >= 2 || aiComboRef.current >= 2);
  }, []);

  const draw = useCallback(() => {
    const anim = animSettingsRef.current;

    // Apply board bounce spring transforms
    if (p1BoardBoxRef.current) {
      if (anim.boardBounce) {
        const { offsetX, offsetY } = p1VfxRef.current.spring;
        p1BoardBoxRef.current.style.transform =
          Math.abs(offsetX) > 0.05 || Math.abs(offsetY) > 0.05
            ? `translate3d(${offsetX.toFixed(2)}px, ${offsetY.toFixed(2)}px, 0)`
            : '';
      } else {
        p1BoardBoxRef.current.style.transform = '';
      }
    }
    if (aiBoardBoxRef.current) {
      if (anim.boardBounce) {
        const { offsetX, offsetY } = aiVfxRef.current.spring;
        aiBoardBoxRef.current.style.transform =
          Math.abs(offsetX) > 0.05 || Math.abs(offsetY) > 0.05
            ? `translate3d(${offsetX.toFixed(2)}px, ${offsetY.toFixed(2)}px, 0)`
            : '';
      } else {
        aiBoardBoxRef.current.style.transform = '';
      }
    }

    // Draw Player 1
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1;
        for (let i = 0; i <= COLS; i++) {
          ctx.beginPath();
          ctx.moveTo(i * BLOCK_SIZE, 0);
          ctx.lineTo(i * BLOCK_SIZE, canvas.height);
          ctx.stroke();
        }
        for (let i = 0; i <= ROWS; i++) {
          ctx.beginPath();
          ctx.moveTo(0, i * BLOCK_SIZE);
          ctx.lineTo(canvas.width, i * BLOCK_SIZE);
          ctx.stroke();
        }

        renderBoardVfxUnderlay(ctx, p1VfxRef.current, anim, BLOCK_SIZE);
        
        drawMatrix(boardRef.current, {x: 0, y: 0}, ctx);
        
        // Draw clearing lines animation (when shatter FX is enabled)
        if (anim.lineClearShatter) {
          p1ClearingLinesRef.current.forEach(line => {
            const progress = line.timer / 150;
            ctx.save();
            ctx.globalAlpha = progress;
            const scale = 1 + (1 - progress) * 0.2;
            
            line.blocks.forEach((value, x) => {
              if (value !== 0) {
                ctx.fillStyle = COLORS[value];
                
                // Scale from center of block
                const cx = (x + 0.5) * BLOCK_SIZE;
                const cy = (line.y + 0.5) * BLOCK_SIZE;
                
                ctx.translate(cx, cy);
                ctx.scale(scale, scale);
                ctx.fillRect(-BLOCK_SIZE/2, -BLOCK_SIZE/2, BLOCK_SIZE, BLOCK_SIZE);
                
                ctx.strokeStyle = 'rgba(255,255,255,0.75)';
                ctx.lineWidth = 2;
                ctx.strokeRect(-BLOCK_SIZE/2, -BLOCK_SIZE/2, BLOCK_SIZE, BLOCK_SIZE);
                
                ctx.scale(1/scale, 1/scale);
                ctx.translate(-cx, -cy);
              }
            });
            ctx.restore();
          });
        }
        
        if (pieceRef.current) {
          // Draw AI target piece
          if (isAiEnabledRef.current && p1AiTargetRef.current) {
            const target = p1AiTargetRef.current;
            let matrix = SHAPES[pieceRef.current.typeId];
            for(let i=0; i<target.rotation; i++) matrix = rotateMatrix(matrix, 1);
            
            const aiGhost = { ...pieceRef.current, matrix, x: target.x, y: target.y };
            drawMatrix(aiGhost.matrix, aiGhost, ctx, 'ai');
          }

          // Draw ghost piece
          const ghost = { ...pieceRef.current, matrix: pieceRef.current.matrix };
          while (!collide(boardRef.current, ghost)) {
            ghost.y++;
          }
          ghost.y--;
          drawMatrix(ghost.matrix, ghost, ctx, true);

          // Draw actual piece
          drawMatrix(pieceRef.current.matrix, pieceRef.current, ctx);

          // Lock-delay danger pulse on active piece
          if (anim.pieceLockJuice && lockTimerRef.current > 0) {
            renderLockDelayPulse(
              ctx,
              pieceRef.current.matrix,
              pieceRef.current.x,
              pieceRef.current.y,
              lockTimerRef.current / 500,
              BLOCK_SIZE,
              true
            );
          }
        }

        renderBoardVfxOverlay(ctx, p1VfxRef.current, anim, BLOCK_SIZE, COLS);
      }
    }

    // Draw AI
    const aiCanvas = aiCanvasRef.current;
    if (aiCanvas) {
      const ctx = aiCanvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, 0, aiCanvas.width, aiCanvas.height);
        
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 1;
        for (let i = 0; i <= COLS; i++) {
          ctx.beginPath();
          ctx.moveTo(i * BLOCK_SIZE, 0);
          ctx.lineTo(i * BLOCK_SIZE, aiCanvas.height);
          ctx.stroke();
        }
        for (let i = 0; i <= ROWS; i++) {
          ctx.beginPath();
          ctx.moveTo(0, i * BLOCK_SIZE);
          ctx.lineTo(aiCanvas.width, i * BLOCK_SIZE);
          ctx.stroke();
        }

        renderBoardVfxUnderlay(ctx, aiVfxRef.current, anim, BLOCK_SIZE);
        
        drawMatrix(aiBoardRef.current, {x: 0, y: 0}, ctx);
        
        // Draw AI clearing lines animation
        if (anim.lineClearShatter) {
          aiClearingLinesRef.current.forEach(line => {
            const progress = line.timer / 150;
            ctx.save();
            ctx.globalAlpha = progress;
            const scale = 1 + (1 - progress) * 0.2;
            
            line.blocks.forEach((value, x) => {
              if (value !== 0) {
                ctx.fillStyle = COLORS[value];
                
                // Scale from center of block
                const cx = (x + 0.5) * BLOCK_SIZE;
                const cy = (line.y + 0.5) * BLOCK_SIZE;
                
                ctx.translate(cx, cy);
                ctx.scale(scale, scale);
                ctx.fillRect(-BLOCK_SIZE/2, -BLOCK_SIZE/2, BLOCK_SIZE, BLOCK_SIZE);
                
                ctx.strokeStyle = 'rgba(255,255,255,0.75)';
                ctx.lineWidth = 2;
                ctx.strokeRect(-BLOCK_SIZE/2, -BLOCK_SIZE/2, BLOCK_SIZE, BLOCK_SIZE);
                
                ctx.scale(1/scale, 1/scale);
                ctx.translate(-cx, -cy);
              }
            });
            ctx.restore();
          });
        }
        
        if (aiPieceRef.current) {
          if (aiTargetRef.current) {
            const target = aiTargetRef.current;
            let matrix = SHAPES[aiPieceRef.current.typeId];
            for(let i=0; i<target.rotation; i++) matrix = rotateMatrix(matrix, 1);
            
            const aiGhost = { ...aiPieceRef.current, matrix, x: target.x, y: target.y };
            drawMatrix(aiGhost.matrix, aiGhost, ctx, 'ai');
          }

          const ghost = { ...aiPieceRef.current, matrix: aiPieceRef.current.matrix };
          while (!collide(aiBoardRef.current, ghost)) {
            ghost.y++;
          }
          ghost.y--;
          drawMatrix(ghost.matrix, ghost, ctx, true);

          drawMatrix(aiPieceRef.current.matrix, aiPieceRef.current, ctx);
        }

        renderBoardVfxOverlay(ctx, aiVfxRef.current, anim, BLOCK_SIZE, COLS);
      }
    }
  }, [drawMatrix, collide]);

  const stepAndRenderVfx = useCallback((deltaTime: number) => {
    updateBoardVfx(p1VfxRef.current, deltaTime);
    updateBoardVfx(aiVfxRef.current, deltaTime);

    const arenaCanvas = arenaCanvasRef.current;
    if (arenaCanvas) {
      const dpr = window.devicePixelRatio || 1;
      const targetW = Math.floor(window.innerWidth * dpr);
      const targetH = Math.floor(window.innerHeight * dpr);
      if (arenaCanvas.width !== targetW || arenaCanvas.height !== targetH) {
        arenaCanvas.width = targetW;
        arenaCanvas.height = targetH;
      }
      const actx = arenaCanvas.getContext('2d');
      if (actx) {
        actx.setTransform(dpr, 0, 0, dpr, 0, 0);
        actx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        if (animSettingsRef.current.garbageBeams) {
          updateAndRenderArenaBeams(actx, arenaVfxRef.current, deltaTime, (targetPlayer) => {
            if (targetPlayer === 'p1') {
              setP1GarbageSurgeKey((k) => k + 1);
              applyBoardImpulse(p1VfxRef.current, (Math.random() - 0.5) * 90, -110, animSettingsRef.current.boardBounce);
            } else {
              setAiGarbageSurgeKey((k) => k + 1);
              applyBoardImpulse(aiVfxRef.current, (Math.random() - 0.5) * 90, -110, animSettingsRef.current.boardBounce);
            }
          });
        } else {
          arenaVfxRef.current.beams = [];
          arenaVfxRef.current.particles = [];
          arenaVfxRef.current.rings = [];
        }
      }
    }
  }, []);

  const ensureVfxLoop = useCallback(() => {
    if (vfxIdleRequestRef.current !== null) return;
    vfxIdleLastTimeRef.current = performance.now();

    const tick = (now: number) => {
      // If active gameplay RAF loop is already running, let it drive VFX
      if (isPlayingRef.current && !(gameOverRef.current && aiGameOverRef.current)) {
        vfxIdleRequestRef.current = null;
        return;
      }

      const dt = Math.max(0, Math.min(50, now - vfxIdleLastTimeRef.current));
      vfxIdleLastTimeRef.current = now;
      stepAndRenderVfx(dt);
      draw();

      const stillActive =
        hasActiveBoardVfx(p1VfxRef.current) ||
        hasActiveBoardVfx(aiVfxRef.current) ||
        hasActiveArenaVfx(arenaVfxRef.current);

      if (stillActive) {
        vfxIdleRequestRef.current = requestAnimationFrame(tick);
      } else {
        vfxIdleRequestRef.current = null;
        setP1DemoGlow('none');
      }
    };

    vfxIdleRequestRef.current = requestAnimationFrame(tick);
  }, [stepAndRenderVfx, draw]);

  const applyGarbage = (board: number[][], lines: number) => {
    const newBoard = board.map(row => [...row]);
    for (let i = 0; i < lines; i++) {
      newBoard.shift();
      const hole = Math.floor(Math.random() * COLS);
      const newRow = new Array(COLS).fill(8);
      newRow[hole] = 0;
      newBoard.push(newRow);
    }
    return newBoard;
  };

  const emitClearVisuals = useCallback((
    player: 'p1' | 'ai',
    clearedRows: { y: number; blocks: number[] }[],
    tSpinType: 'normal' | 'mini' | null,
    b2bCount: number,
    combo: number,
    isPerfectClear: boolean,
    sentGarbage: number,
    pieceTypeId: number
  ) => {
    const anim = animSettingsRef.current;
    const vfx = player === 'p1' ? p1VfxRef.current : aiVfxRef.current;
    const linesCleared = clearedRows.length;
    const pieceColor = COLORS[pieceTypeId] || '#06b6d4';

    if (linesCleared > 0) {
      const isBigClear = linesCleared >= 4 || tSpinType !== null || isPerfectClear;
      emitLineClearVfx(vfx, clearedRows, COLORS, BLOCK_SIZE, COLS, isBigClear, anim.lineClearShatter);

      // Impact shake
      const shakePower = isPerfectClear ? 220 : linesCleared >= 4 ? 170 : tSpinType ? 150 : 65 + linesCleared * 25;
      applyBoardImpulse(
        vfx,
        (Math.random() - 0.5) * shakePower,
        shakePower * 0.65,
        anim.boardBounce
      );

      // Ambient spotlight pulse
      if (anim.uiTransitions) {
        if (player === 'p1') {
          setP1Ambient((prev) => ({ color: pieceColor, pulseKey: prev.pulseKey + 1 }));
        } else {
          setAiAmbient((prev) => ({ color: pieceColor, pulseKey: prev.pulseKey + 1 }));
        }
      }

      // Action Callout + Confetti
      let title = '';
      let calloutColor = '#38bdf8';
      if (tSpinType === 'normal') {
        title = linesCleared === 1 ? 'T-SPIN SINGLE' : linesCleared === 2 ? 'T-SPIN DOUBLE' : 'T-SPIN TRIPLE';
        calloutColor = '#c084fc';
      } else if (tSpinType === 'mini') {
        title = linesCleared === 1 ? 'T-SPIN MINI' : 'T-SPIN MINI DOUBLE';
        calloutColor = '#e879f9';
      } else if (linesCleared === 4) {
        title = 'QUAD';
        calloutColor = '#22d3ee';
      } else if (linesCleared === 3) {
        title = 'TRIPLE';
        calloutColor = '#fb923c';
      } else if (linesCleared === 2) {
        title = 'DOUBLE';
        calloutColor = '#4ade80';
      } else if (linesCleared === 1) {
        title = 'SINGLE';
        calloutColor = '#94a3b8';
      }

      const badges: string[] = [];
      if (b2bCount > 1) badges.push(`B2B ×${b2bCount - 1}`);
      if (combo > 0) badges.push(`${combo} COMBO`);
      const subtitle = isPerfectClear ? 'PERFECT CLEAR!' : undefined;

      if (linesCleared >= 2 || tSpinType !== null || isPerfectClear || combo > 0 || b2bCount > 1) {
        pushCallout(
          player,
          title,
          isPerfectClear ? '#fde047' : calloutColor,
          pieceColor,
          subtitle,
          badges.join(' • ') || undefined
        );
      }

      if (isBigClear || combo >= 3) {
        emitConfettiVfx(vfx, BLOCK_SIZE, COLS, ROWS, anim.actionCallouts);
      }

      // Garbage Attack Beams across the VS arena
      if (sentGarbage > 0 && anim.garbageBeams) {
        const fromEl = player === 'p1' ? canvasRef.current : aiCanvasRef.current;
        const toEl = player === 'p1' ? aiGarbageBarRef.current : p1GarbageBarRef.current;
        if (fromEl && toEl) {
          emitGarbageBeamVfx(
            arenaVfxRef.current,
            fromEl.getBoundingClientRect(),
            toEl.getBoundingClientRect(),
            sentGarbage,
            player === 'p1' ? 'ai' : 'p1',
            pieceColor,
            true
          );
        }
      }
    } else if (tSpinType !== null) {
      pushCallout(
        player,
        tSpinType === 'mini' ? 'T-SPIN MINI' : 'T-SPIN',
        '#c084fc',
        pieceColor
      );
    }
  }, [pushCallout]);

  const sweep = useCallback(() => {
    let rowCount = 1;
    let newScore = 0;
    let linesCleared = 0;
    const clearedY: number[] = [];
    const clearedBlocks: number[][] = [];
    
    outer: for (let y = boardRef.current.length - 1; y >= 0; --y) {
      for (let x = 0; x < boardRef.current[y].length; ++x) {
        if (boardRef.current[y][x] === 0) {
          continue outer;
        }
      }
      clearedY.push(y);
      clearedBlocks.push([...boardRef.current[y]]);
      
      const row = boardRef.current.splice(y, 1)[0].fill(0);
      boardRef.current.unshift(row);
      ++y;
      newScore += rowCount * 10;
      rowCount *= 2;
      linesCleared++;
    }

    const tSpinType = p1SpinAtLockRef.current
      ?? (pieceRef.current ? getSpinType(boardRef.current, pieceRef.current, p1LastMoveRef.current) : null);
    const pieceTypeId = pieceRef.current?.typeId ?? 1;
    
    if (linesCleared > 0) {
      const originalRows = clearedY.map((y, i) => ({
        y: Math.max(0, y - i),
        blocks: clearedBlocks[i],
      }));

      p1ClearingLinesRef.current.push(...originalRows.map((r) => ({
        y: r.y,
        blocks: r.blocks,
        timer: 150
      })));
      
      p1ComboRef.current++;
      
      const isB2bClear = linesCleared === 4 || tSpinType !== null;
      const isPerfectClear = checkPerfectClear(boardRef.current);
      
      const garbage = calculateGarbage(
        linesCleared,
        tSpinType,
        isB2bClear ? p1B2bCounterRef.current : 0,
        p1ComboRef.current,
        isPerfectClear
      );
      
      if (isB2bClear) {
        p1B2bCounterRef.current++;
      } else {
        p1B2bCounterRef.current = 0;
      }
      
      let remainingGarbage = garbage;
      if (remainingGarbage > 0 && p1GarbageQueueRef.current > 0) {
        if (remainingGarbage >= p1GarbageQueueRef.current) {
          remainingGarbage -= p1GarbageQueueRef.current;
          p1GarbageQueueRef.current = 0;
        } else {
          p1GarbageQueueRef.current -= remainingGarbage;
          remainingGarbage = 0;
        }
      }
      
      if (remainingGarbage > 0 && gameModeRef.current !== 'solo') {
        aiGarbageQueueRef.current += remainingGarbage;
      }
      setAiGarbage(aiGarbageQueueRef.current);
      setP1Garbage(p1GarbageQueueRef.current);

      emitClearVisuals(
        'p1',
        originalRows,
        tSpinType,
        p1B2bCounterRef.current,
        p1ComboRef.current,
        isPerfectClear,
        gameModeRef.current !== 'solo' ? remainingGarbage : 0,
        pieceTypeId
      );
    } else {
      p1ComboRef.current = -1;
      if (tSpinType !== null) {
        emitClearVisuals('p1', [], tSpinType, p1B2bCounterRef.current, 0, false, 0, pieceTypeId);
      }
    }
    
    if (newScore > 0) {
      setScore(prev => prev + newScore);
      playClearSound();
    }
    if (linesCleared > 0) setLines(prev => prev + linesCleared);
  }, [emitClearVisuals]);

  const aiSweep = useCallback(() => {
    let rowCount = 1;
    let newScore = 0;
    let linesCleared = 0;
    const clearedY: number[] = [];
    const clearedBlocks: number[][] = [];
    
    outer: for (let y = aiBoardRef.current.length - 1; y >= 0; --y) {
      for (let x = 0; x < aiBoardRef.current[y].length; ++x) {
        if (aiBoardRef.current[y][x] === 0) {
          continue outer;
        }
      }
      clearedY.push(y);
      clearedBlocks.push([...aiBoardRef.current[y]]);
      
      const row = aiBoardRef.current.splice(y, 1)[0].fill(0);
      aiBoardRef.current.unshift(row);
      ++y;
      newScore += rowCount * 10;
      rowCount *= 2;
      linesCleared++;
    }

    const tSpinType = aiSpinAtLockRef.current
      ?? (aiPieceRef.current ? getSpinType(aiBoardRef.current, aiPieceRef.current, aiLastMoveRef.current) : null);
    const pieceTypeId = aiPieceRef.current?.typeId ?? 1;
    
    if (linesCleared > 0) {
      const originalRows = clearedY.map((y, i) => ({
        y: Math.max(0, y - i),
        blocks: clearedBlocks[i],
      }));

      aiClearingLinesRef.current.push(...originalRows.map((r) => ({
        y: r.y,
        blocks: r.blocks,
        timer: 150
      })));
      
      aiComboRef.current++;
      
      const isB2bClear = linesCleared === 4 || tSpinType !== null;
      const isPerfectClear = checkPerfectClear(aiBoardRef.current);
      
      const garbage = calculateGarbage(
        linesCleared,
        tSpinType,
        isB2bClear ? aiB2bCounterRef.current : 0,
        aiComboRef.current,
        isPerfectClear
      );
      
      if (isB2bClear) {
        aiB2bCounterRef.current++;
      } else {
        aiB2bCounterRef.current = 0;
      }
      
      let remainingGarbage = garbage;
      if (remainingGarbage > 0 && aiGarbageQueueRef.current > 0) {
        if (remainingGarbage >= aiGarbageQueueRef.current) {
          remainingGarbage -= aiGarbageQueueRef.current;
          aiGarbageQueueRef.current = 0;
        } else {
          aiGarbageQueueRef.current -= remainingGarbage;
          remainingGarbage = 0;
        }
      }
      
      if (remainingGarbage > 0) {
        p1GarbageQueueRef.current += remainingGarbage;
      }
      setP1Garbage(p1GarbageQueueRef.current);
      setAiGarbage(aiGarbageQueueRef.current);

      emitClearVisuals(
        'ai',
        originalRows,
        tSpinType,
        aiB2bCounterRef.current,
        aiComboRef.current,
        isPerfectClear,
        remainingGarbage,
        pieceTypeId
      );
    } else {
      aiComboRef.current = -1;
      if (tSpinType !== null) {
        emitClearVisuals('ai', [], tSpinType, aiB2bCounterRef.current, 0, false, 0, pieceTypeId);
      }
    }
    
    if (newScore > 0) {
      setAiScore(prev => prev + newScore);
      playClearSound();
    }
  }, [emitClearVisuals]);

  const getPieceFromSequence = useCallback((index: number) => {
    while (pieceSequenceRef.current.length <= index) {
      if (handling.randomizer === 'random') {
        pieceSequenceRef.current.push(Math.floor(Math.random() * 7) + 1);
      } else {
        const bag = [1, 2, 3, 4, 5, 6, 7];
        for (let i = bag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [bag[i], bag[j]] = [bag[j], bag[i]];
        }
        pieceSequenceRef.current.push(...bag);
      }
    }
    return pieceSequenceRef.current[index];
  }, [handling.randomizer]);

  const initNextPieces = useCallback(() => {
    p1PieceIndexRef.current = 0;
    const pieces = Array.from({ length: 6 }, () => getPieceFromSequence(p1PieceIndexRef.current++));
    nextPiecesRef.current = pieces;
    setNextPieces([...pieces]);
  }, [getPieceFromSequence]);

  const aiInitNextPieces = useCallback(() => {
    aiPieceIndexRef.current = 0;
    const pieces = Array.from({ length: 6 }, () => getPieceFromSequence(aiPieceIndexRef.current++));
    aiNextPiecesRef.current = pieces;
    setAiNextPieces([...pieces]);
  }, [getPieceFromSequence]);

  /**
   * Runs the Zetris/MisaMino search for a board and returns the move to play.
   *
   * Both boards share this; they only differ in which state they read.
   */
  const planAiMove = useCallback((args: {
    board: number[][];
    pieceType: number;
    queue: number[];
    hold: number | null;
    canHold: boolean;
    b2b: number;
    combo: number;
    incomingGarbage: number;
    difficulty: Difficulty;
  }) => {
    return aiDecide({
      board: args.board,
      current: args.pieceType,
      queue: args.queue,
      hold: args.hold,
      canHold: args.canHold,
      b2b: args.b2b,
      combo: args.combo,
      incomingGarbage: args.incomingGarbage,
      difficulty: args.difficulty,
      // Decision time tracks the AI's speed: at 10 PPS there are only 100 ms per
      // piece, so a heavy search must thin out rather than stutter the frame.
      timeBudgetMs: Math.max(8, Math.min(45, (1000 / Math.max(0.5, aiPpsRef.current)) * 0.6)),
    });
  }, []);


  const spawnPiece = useCallback((specificTypeId?: number) => {
    if (nextPiecesRef.current.length === 0) {
      initNextPieces();
    }
    
    let typeId;
    if (specificTypeId) {
      typeId = specificTypeId;
    } else {
      typeId = nextPiecesRef.current.shift()!;
      nextPiecesRef.current.push(getPieceFromSequence(p1PieceIndexRef.current++));
      setNextPieces([...nextPiecesRef.current]);
      setNextAnimKey(k => k + 1);
    }

    const matrix = SHAPES[typeId];
    pieceRef.current = {
      matrix: JSON.parse(JSON.stringify(matrix)),
      x: Math.floor(COLS / 2) - Math.floor(matrix[0].length / 2),
      y: 0,
      typeId,
      rotationState: 0
    };
    
    p1LastMoveRef.current = null;
    p1SpinAtLockRef.current = null;
    
    lowestYRef.current = pieceRef.current.y;
    lockResetsRef.current = 0;
    lockTimerRef.current = 0;
    dcdTimerRef.current = handling.dcd;
    
    if (collide(boardRef.current, pieceRef.current)) {
      setGameOver(true);
      gameOverRef.current = true;
      setIsPlaying(false);
      playGameOverSound();
      ensureVfxLoop();
    } else {
      p1AiTargetRef.current = null;
    }
  }, [collide, initNextPieces, handling.dcd, getPieceFromSequence, ensureVfxLoop]);

  /** Recompute the autopilot target for the piece currently in play (P1). */
  const planP1Move = useCallback(() => {
    if (!pieceRef.current) return;
    const decision = planAiMove({
      board: boardRef.current,
      pieceType: pieceRef.current.typeId,
      queue: nextPiecesRef.current.slice(0, 5),
      hold: heldPiece,
      canHold: p1CanHoldRef.current,
      b2b: p1B2bCounterRef.current,
      combo: p1ComboRef.current,
      incomingGarbage: p1GarbageQueueRef.current,
      difficulty: aiDifficultyRef.current,
    });
    // Stamped even when there is no decision: otherwise a failed plan would
    // re-run the search on every frame while the queue is unchanged.
    p1PlanGarbageRef.current = p1GarbageQueueRef.current;
    if (!decision) {
      p1AiTargetRef.current = null;
      return;
    }
    p1AiTargetRef.current = {
      x: decision.placement.x,
      y: decision.placement.y,
      rotation: decision.placement.rotation,
      lastMove: null,
      spin: decision.placement.spin,
      useHold: decision.useHold,
    };
  }, [planAiMove, heldPiece]);

  /** Recompute the opponent's move for the piece currently in play. */
  const planAiOpponentMove = useCallback(() => {
    if (!aiPieceRef.current) return;
    const decision = planAiMove({
      board: aiBoardRef.current,
      pieceType: aiPieceRef.current.typeId,
      queue: aiNextPiecesRef.current.slice(0, 5),
      hold: aiHoldRef.current,
      canHold: aiCanHoldRef.current,
      b2b: aiB2bCounterRef.current,
      combo: aiComboRef.current,
      incomingGarbage: aiGarbageQueueRef.current,
      difficulty: aiDifficultyRef.current,
    });
    aiPlanGarbageRef.current = aiGarbageQueueRef.current;
    if (!decision) {
      aiTargetRef.current = null;
      return;
    }
    aiTargetRef.current = {
      x: decision.placement.x,
      y: decision.placement.y,
      rotation: decision.placement.rotation,
      lastMove: null,
      spin: decision.placement.spin,
      useHold: decision.useHold,
    };
    aiStrategyRef.current = {
      label: decision.label || decision.intent,
      detail: aiDifficultyRef.current,
    };
    setAiStrategy(aiStrategyRef.current);
  }, [planAiMove]);

  const aiSpawnPiece = useCallback((specificTypeId?: number) => {
    if (aiNextPiecesRef.current.length === 0) {
      aiInitNextPieces();
    }

    let typeId: number;
    if (specificTypeId !== undefined) {
      typeId = specificTypeId;
    } else {
      typeId = aiNextPiecesRef.current.shift()!;
      aiNextPiecesRef.current.push(getPieceFromSequence(aiPieceIndexRef.current++));
      setAiNextPieces([...aiNextPiecesRef.current]);
      setAiNextAnimKey(k => k + 1);
    }

    const matrix = SHAPES[typeId];
    const x = Math.floor(COLS / 2) - Math.floor(matrix[0].length / 2);
    const y = 0;
    
    const piece = { typeId, matrix: JSON.parse(JSON.stringify(matrix)), x, y, rotationState: 0 };
    aiPieceRef.current = piece;
    
    aiLastMoveRef.current = null;
    aiSpinAtLockRef.current = null;
    
    aiTargetRef.current = null;
    if (collide(aiBoardRef.current, piece)) {
      setAiGameOver(true);
      aiGameOverRef.current = true;
      setIsPlaying(false);
      playGameOverSound();
      ensureVfxLoop();
    }
  }, [getPieceFromSequence, aiInitNextPieces, collide, ensureVfxLoop]);

  const lockPiece = useCallback(() => {
    if (!pieceRef.current) return;
    // Judge the spin before the board changes: after the clear the piece's own
    // cells are gone, and for a T-spin whose corners came from this piece the
    // cleared board can no longer prove the spin.
    p1SpinAtLockRef.current = getSpinType(boardRef.current, pieceRef.current, p1LastMoveRef.current);
    emitLockFlashVfx(
      p1VfxRef.current,
      pieceRef.current.matrix,
      pieceRef.current.x,
      pieceRef.current.y,
      COLORS,
      animSettingsRef.current.pieceLockJuice
    );
    merge(boardRef.current, pieceRef.current);
    sweep();
    
    if (p1GarbageQueueRef.current > 0) {
      boardRef.current = applyGarbage(boardRef.current, p1GarbageQueueRef.current);
      applyBoardImpulse(p1VfxRef.current, 0, -140, animSettingsRef.current.boardBounce);
      p1GarbageQueueRef.current = 0;
      setP1Garbage(0);
    }
    
    syncDangerFeverState();
    setHasHeldBoth(false);
    p1CanHoldRef.current = true;
    p1AiTargetRef.current = null;
    spawnPiece();
  }, [merge, sweep, spawnPiece, setHasHeldBoth, syncDangerFeverState]);

  const aiLockPiece = useCallback(() => {
    if (!aiPieceRef.current) return;
    aiSpinAtLockRef.current = getSpinType(aiBoardRef.current, aiPieceRef.current, aiLastMoveRef.current);
    emitLockFlashVfx(
      aiVfxRef.current,
      aiPieceRef.current.matrix,
      aiPieceRef.current.x,
      aiPieceRef.current.y,
      COLORS,
      animSettingsRef.current.pieceLockJuice
    );
    merge(aiBoardRef.current, aiPieceRef.current);
    aiSweep();
    
    if (aiGarbageQueueRef.current > 0) {
      aiBoardRef.current = applyGarbage(aiBoardRef.current, aiGarbageQueueRef.current);
      applyBoardImpulse(aiVfxRef.current, 0, -140, animSettingsRef.current.boardBounce);
      aiGarbageQueueRef.current = 0;
      setAiGarbage(0);
    }

    syncDangerFeverState();
    aiCanHoldRef.current = true;
    aiTargetRef.current = null;
    aiSpawnPiece();
  }, [merge, aiSweep, aiSpawnPiece, syncDangerFeverState]);

  const playerDrop = useCallback(() => {
    if (!pieceRef.current) return;
    pieceRef.current.y++;
    if (collide(boardRef.current, pieceRef.current)) {
      pieceRef.current.y--;
    } else {
      p1LastMoveRef.current = { type: 'drop' };
      if (pieceRef.current.y > lowestYRef.current) {
        lowestYRef.current = pieceRef.current.y;
        lockResetsRef.current = 0;
        lockTimerRef.current = 0;
      }
    }
    dropCounterRef.current = 0;
  }, [collide]);

  const aiRotate = useCallback((dir: number = 1) => {
    if (!aiPieceRef.current) return false;
    const piece = aiPieceRef.current;
    if (piece.typeId === 4) return false;

    const prevMatrix = piece.matrix;
    const prevRotationState = piece.rotationState;
    const newRotationState = (prevRotationState + (dir === 1 ? 1 : dir === -1 ? 3 : 2)) % 4;
    const matrix = rotateMatrix(prevMatrix, dir);
    
    piece.matrix = matrix;
    piece.rotationState = newRotationState;
    
    if (!collide(aiBoardRef.current, piece)) {
      aiLastMoveRef.current = { type: 'rotate', kickIndex: 0 };
      return true;
    }
    
    const kickData = piece.typeId === 1 ? KICK_DATA_I : KICK_DATA_JLSTZ;
    const kickKey = `${prevRotationState}->${newRotationState}`;
    const kicks = kickData[kickKey] || [{x:0, y:0}];
    
    for (let i = 0; i < kicks.length; i++) {
      const kick = kicks[i];
      piece.x += kick.x;
      piece.y -= kick.y;
      if (!collide(aiBoardRef.current, piece)) {
        aiLastMoveRef.current = { type: 'rotate', kickIndex: i };
        return true;
      }
      piece.x -= kick.x;
      piece.y += kick.y;
    }
    
    piece.matrix = prevMatrix;
    piece.rotationState = prevRotationState;
    return false;
  }, [collide]);

  const aiMove = useCallback((dir: number) => {
    if (!aiPieceRef.current) return false;
    aiPieceRef.current.x += dir;
    if (collide(aiBoardRef.current, aiPieceRef.current)) {
      aiPieceRef.current.x -= dir;
      return false;
    }
    aiLastMoveRef.current = { type: 'move' };
    return true;
  }, [collide]);

  const aiHardDrop = useCallback(() => {
    if (!aiPieceRef.current) return;
    const startY = aiPieceRef.current.y;
    let moved = false;
    while (!collide(aiBoardRef.current, aiPieceRef.current)) {
      aiPieceRef.current.y++;
      moved = true;
    }
    aiPieceRef.current.y--;
    const endY = aiPieceRef.current.y;
    if (moved) {
      aiLastMoveRef.current = { type: 'hardDrop' };
      const dist = Math.max(1, endY - startY);
      emitHardDropVfx(
        aiVfxRef.current,
        aiPieceRef.current.matrix,
        aiPieceRef.current.x,
        startY,
        endY,
        COLORS[aiPieceRef.current.typeId],
        BLOCK_SIZE,
        animSettingsRef.current.hardDropTrails
      );
      applyBoardImpulse(
        aiVfxRef.current,
        0,
        Math.min(180, 60 + dist * 7),
        animSettingsRef.current.boardBounce
      );
    }
    aiLockPiece();
  }, [collide, aiLockPiece]);

  const playerHardDrop = useCallback(() => {
    if (!pieceRef.current) return;
    const startY = pieceRef.current.y;
    let moved = false;
    while (!collide(boardRef.current, pieceRef.current)) {
      pieceRef.current.y++;
      moved = true;
    }
    pieceRef.current.y--;
    const endY = pieceRef.current.y;
    if (moved) {
      p1LastMoveRef.current = { type: 'hardDrop' };
      const dist = Math.max(1, endY - startY);
      emitHardDropVfx(
        p1VfxRef.current,
        pieceRef.current.matrix,
        pieceRef.current.x,
        startY,
        endY,
        COLORS[pieceRef.current.typeId],
        BLOCK_SIZE,
        animSettingsRef.current.hardDropTrails
      );
      applyBoardImpulse(
        p1VfxRef.current,
        0,
        Math.min(180, 60 + dist * 7),
        animSettingsRef.current.boardBounce
      );
    }
    lockPiece();
    dropCounterRef.current = 0;
  }, [collide, lockPiece]);

  const playerMove = useCallback((dir: number) => {
    if (!pieceRef.current) return false;
    pieceRef.current.x += dir;
    if (collide(boardRef.current, pieceRef.current)) {
      pieceRef.current.x -= dir;
      return false;
    }
    
    p1LastMoveRef.current = { type: 'move' };
    
    let isTouchingFloor = false;
    pieceRef.current.y++;
    if (collide(boardRef.current, pieceRef.current)) {
      isTouchingFloor = true;
    }
    pieceRef.current.y--;

    if (isTouchingFloor && lockResetsRef.current < 15) {
      lockTimerRef.current = 0;
      lockResetsRef.current++;
    }
    
    return true;
  }, [collide]);

  const playerSoftDropToBottom = useCallback(() => {
    if (!pieceRef.current) return;
    let moved = false;
    while (!collide(boardRef.current, pieceRef.current)) {
      pieceRef.current.y++;
      moved = true;
    }
    pieceRef.current.y--;
    if (moved) {
      p1LastMoveRef.current = { type: 'drop' };
    }
    dropCounterRef.current = 0;
    if (pieceRef.current.y > lowestYRef.current) {
      lowestYRef.current = pieceRef.current.y;
      lockResetsRef.current = 0;
      lockTimerRef.current = 0;
    }
  }, [collide]);

  const playerRotate = useCallback((dir: number = 1) => {
    if (!pieceRef.current) return false;
    
    const piece = pieceRef.current;
    
    // O piece doesn't rotate or kick
    if (piece.typeId === 4) return false;

    const prevMatrix = piece.matrix;
    const prevX = piece.x;
    const prevY = piece.y;
    const prevRotationState = piece.rotationState;
    
    const newRotationState = (prevRotationState + (dir === 1 ? 1 : dir === -1 ? 3 : 2)) % 4;
    const matrix = rotateMatrix(prevMatrix, dir);
    
    piece.matrix = matrix;
    piece.rotationState = newRotationState;
    
    const transition = `${prevRotationState}->${newRotationState}`;
    let kickData;
    if (dir === 2) {
      kickData = KICK_DATA_180[transition];
    } else {
      kickData = piece.typeId === 1 ? KICK_DATA_I[transition] : KICK_DATA_JLSTZ[transition];
    }
    
    let rotated = false;
    let kickIndex = 0;
    for (let i = 0; i < kickData.length; i++) {
      const kick = kickData[i];
      piece.x = prevX + kick.x;
      piece.y = prevY + kick.y;
      
      if (!collide(boardRef.current, piece)) {
        rotated = true;
        kickIndex = i;
        break;
      }
    }
    
    if (rotated) {
      emitRotationGhostVfx(
        p1VfxRef.current,
        prevMatrix,
        prevX,
        prevY,
        COLORS[piece.typeId],
        animSettingsRef.current.pieceLockJuice
      );
      p1LastMoveRef.current = { type: 'rotate', kickIndex };
      playRotateSound();
      
      let isTouchingFloor = false;
      piece.y++;
      if (collide(boardRef.current, piece)) {
        isTouchingFloor = true;
      }
      piece.y--;

      if (isTouchingFloor && lockResetsRef.current < 15) {
        lockTimerRef.current = 0;
        lockResetsRef.current++;
      }
      return true;
    } else {
      // Revert if all kicks failed
      piece.matrix = prevMatrix;
      piece.x = prevX;
      piece.y = prevY;
      piece.rotationState = prevRotationState;
      return false;
    }
  }, [collide]);

  const playerHold = useCallback(() => {
    if (hasHeldRef.current || !pieceRef.current) return;

    const currentTypeId = pieceRef.current.typeId;
    setHoldAnimKey(k => k + 1);

    if (heldPiece === null) {
      setHeldPiece(currentTypeId);
      p1CanHoldRef.current = false;
      spawnPiece();
    } else {
      const previousHeld = heldPiece;
      setHeldPiece(currentTypeId);
      p1CanHoldRef.current = false;
      spawnPiece(previousHeld);
    }

    setHasHeldBoth(true);
  }, [heldPiece, spawnPiece, setHasHeldBoth]);

  /** Hold/swap for the opponent board (mirrors playerHold). */
  const aiHoldPiece = useCallback(() => {
    if (!aiCanHoldRef.current || !aiPieceRef.current) return;
    const currentTypeId = aiPieceRef.current.typeId;
    aiCanHoldRef.current = false;

    if (aiHoldRef.current === null) {
      aiHoldRef.current = currentTypeId;
      setAiHold(currentTypeId);
      aiSpawnPiece();
    } else {
      const previousHeld = aiHoldRef.current;
      aiHoldRef.current = currentTypeId;
      setAiHold(currentTypeId);
      aiSpawnPiece(previousHeld);
    }
  }, [aiSpawnPiece]);

  const pollGamepad = useCallback(() => {
    if (showSettings) return; // Don't process game input while settings are open
    
    const gp = getPrimaryGamepad();
    if (!gp) return;

    const state: { [key: string]: boolean } = {
      left: gp.buttons[gamepadBindings.moveLeft]?.pressed || gp.axes[0] < -0.5,
      right: gp.buttons[gamepadBindings.moveRight]?.pressed || gp.axes[0] > 0.5,
      down: gp.buttons[gamepadBindings.softDrop]?.pressed || gp.axes[1] > 0.5,
      up: gp.buttons[gamepadBindings.hardDrop]?.pressed || gp.axes[1] < -0.5,
      rotate: gp.buttons[gamepadBindings.rotate]?.pressed,
      rotateAntiClockwise: gp.buttons[gamepadBindings.rotateAntiClockwise]?.pressed,
      rotate180: gp.buttons[gamepadBindings.rotate180]?.pressed,
      hold: gp.buttons[gamepadBindings.hold]?.pressed,
    };

    const last = lastGamepadStateRef.current;

    // Pause and restart are read before anything else so they keep working
    // while the simulation is stopped.
    state.pause = gp.buttons[gamepadBindings.pause]?.pressed ?? false;
    state.restart = gp.buttons[gamepadBindings.restart]?.pressed ?? false;
    if (state.pause && !last.pause) togglePause();
    if (state.restart && !last.restart) startGameRef.current();

    const runOver = gameOverRef.current
      && (gameModeRef.current === 'solo' || aiGameOverRef.current);
    if (pausedRef.current || runOver) {
      lastGamepadStateRef.current = state;
      return;
    }

    if (state.left && !last.left) {
      keysRef.current.left = true;
      activeDirRef.current = -1;
      dasTimerRef.current = 0;
      arrTimerRef.current = 0;
      playerMove(-1);
    } else if (!state.left && last.left) {
      keysRef.current.left = false;
      if (activeDirRef.current === -1) {
        activeDirRef.current = keysRef.current.right ? 1 : 0;
        if (activeDirRef.current === 1) {
          dasTimerRef.current = 0;
          arrTimerRef.current = 0;
          playerMove(1);
        }
      }
    }

    if (state.right && !last.right) {
      keysRef.current.right = true;
      activeDirRef.current = 1;
      dasTimerRef.current = 0;
      arrTimerRef.current = 0;
      playerMove(1);
    } else if (!state.right && last.right) {
      keysRef.current.right = false;
      if (activeDirRef.current === 1) {
        activeDirRef.current = keysRef.current.left ? -1 : 0;
        if (activeDirRef.current === -1) {
          dasTimerRef.current = 0;
          arrTimerRef.current = 0;
          playerMove(-1);
        }
      }
    }
    
    if (state.down && !last.down) {
      keysRef.current.down = true;
      if (handling.sdf === Infinity) playerSoftDropToBottom();
      else playerDrop();
    } else if (!state.down && last.down) {
      keysRef.current.down = false;
    }

    if (state.up && !last.up) playerHardDrop();
    if (state.rotate && !last.rotate) playerRotate(1);
    if (state.rotateAntiClockwise && !last.rotateAntiClockwise) playerRotate(-1);
    if (state.rotate180 && !last.rotate180) playerRotate(2);
    if (state.hold && !last.hold) playerHold();

    lastGamepadStateRef.current = state;
  }, [playerMove, playerDrop, playerHardDrop, playerRotate, playerHold, playerSoftDropToBottom, gamepadBindings, showSettings, handling.sdf, togglePause]);

  const update = useCallback((time = 0) => {
    const solo = gameModeRef.current === 'solo';
    const runOver = gameOverRef.current && (solo || aiGameOverRef.current);

    // Clamp the step: requestAnimationFrame stops while a tab is hidden, and the
    // first timestamp after coming back is far in the future. Without this the
    // board would take a second's worth of gravity (or more) in one frame.
    const deltaTime = Math.min(time - lastTimeRef.current, 100);
    lastTimeRef.current = time;

    if (!isPlayingRef.current) return;

    if (runOver || pausedRef.current) {
      // Nothing is simulating, but the loop keeps running so a controller can
      // unpause or restart the run, and active VFX keep animating.
      pollGamepad();
      if (
        hasActiveBoardVfx(p1VfxRef.current) ||
        hasActiveBoardVfx(aiVfxRef.current) ||
        hasActiveArenaVfx(arenaVfxRef.current)
      ) {
        stepAndRenderVfx(deltaTime);
        draw();
      }
      requestRef.current = requestAnimationFrame(update);
      return;
    }
    
    // Process clearing lines animations
    if (p1ClearingLinesRef.current.length > 0) {
      p1ClearingLinesRef.current.forEach(line => line.timer -= deltaTime);
      p1ClearingLinesRef.current = p1ClearingLinesRef.current.filter(line => line.timer > 0);
    }
    if (aiClearingLinesRef.current.length > 0) {
      aiClearingLinesRef.current.forEach(line => line.timer -= deltaTime);
      aiClearingLinesRef.current = aiClearingLinesRef.current.filter(line => line.timer > 0);
    }
    
    // Player 1 Update
    if (!gameOverRef.current) {
      if (isAiEnabledRef.current && pieceRef.current) {
        // Re-plan when the piece changes and when garbage arrives mid-piece:
        // a clear can cancel queued rows, but only if the bot knows about them.
        if (!p1AiTargetRef.current || p1PlanGarbageRef.current !== p1GarbageQueueRef.current) planP1Move();
        if (p1AiTargetRef.current) {
          p1AiTimerRef.current += deltaTime;
          const delayMs = 1000 / aiPpsRef.current;
          if (p1AiTimerRef.current > delayMs) {
            p1AiTimerRef.current -= delayMs;
            if (p1AiTimerRef.current > delayMs) p1AiTimerRef.current = delayMs; // Cap to prevent infinite growth
            const target = p1AiTargetRef.current;
            const piece = pieceRef.current;

            if (target.useHold && !hasHeldRef.current) {
              playerHold();
              p1AiTargetRef.current = null;
            } else {
              const startY = piece.y;
              piece.rotationState = target.rotation;
              let matrix = SHAPES[piece.typeId];
              for (let i = 0; i < target.rotation; i++) matrix = rotateMatrix(matrix, 1);
              const at = resolveTarget(boardRef.current, matrix, target.x, target.y);
              piece.matrix = matrix;
              piece.x = at.x;
              piece.y = at.y;

              if (at.y > startY) {
                emitHardDropVfx(
                  p1VfxRef.current,
                  piece.matrix,
                  piece.x,
                  startY,
                  at.y,
                  COLORS[piece.typeId],
                  BLOCK_SIZE,
                  animSettingsRef.current.hardDropTrails
                );
                applyBoardImpulse(
                  p1VfxRef.current,
                  0,
                  Math.min(160, 50 + (at.y - startY) * 6),
                  animSettingsRef.current.boardBounce
                );
              }

              // A tuck placement is only reachable with a kick, and the corner
              // rule still has the final say. kickIndex 4 registers a finished
              // T-spin as 'normal' (kickIndex 0 lets the corner rule decide a
              // mini), matching how the search scored the move.
              p1LastMoveRef.current = target.spin
                ? { type: 'rotate', kickIndex: target.spin === 'mini' ? 0 : 4 }
                : { type: 'hardDrop' };
              lockPiece();
            }
          }
        }
      } else {
        pollGamepad();

        if (dcdTimerRef.current > 0) {
          dcdTimerRef.current -= deltaTime;
        } else if (activeDirRef.current !== 0) {
          dasTimerRef.current += deltaTime;
          if (dasTimerRef.current >= handling.das) {
            if (handling.arr === 0) {
              while (playerMove(activeDirRef.current)) {}
            } else {
              arrTimerRef.current += deltaTime;
              while (arrTimerRef.current >= handling.arr) {
                arrTimerRef.current -= handling.arr;
                playerMove(activeDirRef.current);
              }
            }
          }
        }

        if (keysRef.current.down) {
          if (handling.sdf === Infinity) {
            playerSoftDropToBottom();
          } else {
            dropCounterRef.current += deltaTime * handling.sdf;
          }
        } else {
          dropCounterRef.current += deltaTime;
        }

        if (dropCounterRef.current > 1000) {
          playerDrop();
        }
        
        let isTouchingFloor = false;
        if (pieceRef.current) {
          pieceRef.current.y++;
          if (collide(boardRef.current, pieceRef.current)) {
            isTouchingFloor = true;
          }
          pieceRef.current.y--;
        }

        if (isTouchingFloor) {
          lockTimerRef.current += deltaTime;
          if (lockTimerRef.current >= 500) {
            lockPiece();
          }
        } else {
          lockTimerRef.current = 0;
        }
      }
    }

    // AI Update
    if (!solo && !aiGameOverRef.current) {
      if (aiPieceRef.current) {
        if (!aiTargetRef.current || aiPlanGarbageRef.current !== aiGarbageQueueRef.current) planAiOpponentMove();
        if (aiTargetRef.current) {
          aiTimerRef.current += deltaTime;
          const delayMs = 1000 / aiPpsRef.current;
          if (aiTimerRef.current > delayMs) {
            aiTimerRef.current -= delayMs;
            if (aiTimerRef.current > delayMs) aiTimerRef.current = delayMs; // Cap to prevent infinite growth
            const target = aiTargetRef.current;
            const piece = aiPieceRef.current;

            if (target.useHold && aiCanHoldRef.current) {
              aiHoldPiece();
              aiTargetRef.current = null;
            } else {
              const startY = piece.y;
              piece.rotationState = target.rotation;
              let matrix = SHAPES[piece.typeId];
              for (let i = 0; i < target.rotation; i++) matrix = rotateMatrix(matrix, 1);
              const at = resolveTarget(aiBoardRef.current, matrix, target.x, target.y);
              piece.matrix = matrix;
              piece.x = at.x;
              piece.y = at.y;

              if (at.y > startY) {
                emitHardDropVfx(
                  aiVfxRef.current,
                  piece.matrix,
                  piece.x,
                  startY,
                  at.y,
                  COLORS[piece.typeId],
                  BLOCK_SIZE,
                  animSettingsRef.current.hardDropTrails
                );
                applyBoardImpulse(
                  aiVfxRef.current,
                  0,
                  Math.min(160, 50 + (at.y - startY) * 6),
                  animSettingsRef.current.boardBounce
                );
              }

              aiLastMoveRef.current = target.spin
                ? { type: 'rotate', kickIndex: target.spin === 'mini' ? 0 : 4 }
                : { type: 'hardDrop' };
              aiLockPiece();
            }
          }
        }
      }
    }
    
    stepAndRenderVfx(deltaTime);
    draw();
    requestRef.current = requestAnimationFrame(update);
  }, [draw, stepAndRenderVfx, playerDrop, pollGamepad, playerMove, playerSoftDropToBottom, handling, lockPiece, collide, playerRotate, playerHardDrop, playerHold, aiRotate, aiMove, aiHardDrop, aiLockPiece, aiHoldPiece, planP1Move, planAiOpponentMove]);

  /** Switching mode mid-run restarts into it; otherwise it just arms the next run. */
  const changeMode = (mode: 'versus' | 'solo') => {
    if (mode === gameMode) return;
    setGameMode(mode);
    gameModeRef.current = mode;
    if (isPlayingRef.current || gameOverRef.current || aiGameOverRef.current) startGame();
  };

  const startGame = () => {
    pausedRef.current = false;
    setPaused(false);

    pieceSequenceRef.current = [];
    p1PieceIndexRef.current = 0;
    aiPieceIndexRef.current = 0;

    boardRef.current = createEmptyBoard();
    aiBoardRef.current = createEmptyBoard();

    setScore(0);
    setAiScore(0);
    setLines(0);

    setGameOver(false);
    setAiGameOver(false);
    gameOverRef.current = false;
    aiGameOverRef.current = false;

    setHeldPiece(null);
    setHasHeldBoth(false);

    // AI brains
    p1AiTargetRef.current = null;
    aiTargetRef.current = null;
    p1CanHoldRef.current = true;
    aiCanHoldRef.current = true;
    aiHoldRef.current = null;
    setAiHold(null);
    aiStrategyRef.current = null;
    setAiStrategy(null);

    p1AiTimerRef.current = 0;
    aiTimerRef.current = 0;
    
    p1GarbageQueueRef.current = 0;
    aiGarbageQueueRef.current = 0;
    setP1Garbage(0);
    setAiGarbage(0);
    
    p1ComboRef.current = -1;
    p1B2bCounterRef.current = 0;
    p1LastMoveRef.current = null;
    
    aiComboRef.current = -1;
    aiB2bCounterRef.current = 0;
    aiLastMoveRef.current = null;
    
    keysRef.current = { left: false, right: false, down: false };
    activeDirRef.current = 0;
    dasTimerRef.current = 0;
    arrTimerRef.current = 0;
    dcdTimerRef.current = 0;
    lockTimerRef.current = 0;
    lockResetsRef.current = 0;
    lowestYRef.current = 0;
    
    aiDropCounterRef.current = 0;

    p1VfxRef.current = createBoardVfxState();
    aiVfxRef.current = createBoardVfxState();
    arenaVfxRef.current = createArenaVfxState();
    setP1Callouts([]);
    setAiCallouts([]);
    setP1Danger(false);
    setP1Fever(false);
    setAiDanger(false);
    setAiFever(false);
    setP1DemoGlow('none');
    
    initNextPieces();
    spawnPiece();
    if (gameModeRef.current !== 'solo') {
      aiInitNextPieces();
      aiSpawnPiece();
    }

    lastTimeRef.current = performance.now();
    dropCounterRef.current = 0;
    setIsPlaying(true);
    isPlayingRef.current = true;
  };

  const handleToggleAnimation = useCallback((key: AnimationKey) => {
    setAnimationSettings((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      animSettingsRef.current = next;
      return next;
    });
  }, []);

  const handleSoloAnimation = useCallback((key: AnimationKey) => {
    const next: AnimationSettings = {
      hardDropTrails: key === 'hardDropTrails',
      boardBounce: key === 'boardBounce',
      pieceLockJuice: key === 'pieceLockJuice',
      lineClearShatter: key === 'lineClearShatter',
      garbageBeams: key === 'garbageBeams',
      actionCallouts: key === 'actionCallouts',
      queueAnimations: key === 'queueAnimations',
      dangerFeverGlow: key === 'dangerFeverGlow',
      uiTransitions: key === 'uiTransitions',
    };
    animSettingsRef.current = next;
    setAnimationSettings(next);
    draw();
  }, [draw]);

  const handleSetAllAnimations = useCallback((enabled: boolean) => {
    const next: AnimationSettings = {
      hardDropTrails: enabled,
      boardBounce: enabled,
      pieceLockJuice: enabled,
      lineClearShatter: enabled,
      garbageBeams: enabled,
      actionCallouts: enabled,
      queueAnimations: enabled,
      dangerFeverGlow: enabled,
      uiTransitions: enabled,
    };
    animSettingsRef.current = next;
    setAnimationSettings(next);
    draw();
  }, [draw]);

  const triggerAnimationDemo = useCallback((key: AnimationKey) => {
    const p1Vfx = p1VfxRef.current;

    if (key === 'hardDropTrails') {
      const pieceIds = [1, 6, 3, 2, 5];
      const id = pieceIds[Math.floor(Math.random() * pieceIds.length)];
      const matrix = SHAPES[id];
      emitHardDropVfx(p1Vfx, matrix, 3, 1, 15, COLORS[id], BLOCK_SIZE, true);
    } else if (key === 'boardBounce') {
      applyBoardImpulse(p1Vfx, 0, 210, true);
      setTimeout(() => {
        applyBoardImpulse(p1VfxRef.current, (Math.random() > 0.5 ? 1 : -1) * 160, 120, true);
      }, 180);
    } else if (key === 'pieceLockJuice') {
      const tMatrix = SHAPES[6];
      const rotatedT = rotateMatrix(tMatrix, 1);
      emitRotationGhostVfx(p1Vfx, tMatrix, 3, 9, COLORS[6], true);
      setTimeout(() => {
        emitRotationGhostVfx(p1VfxRef.current, rotatedT, 4, 11, COLORS[6], true);
        emitLockFlashVfx(p1VfxRef.current, rotatedT, 4, 12, COLORS, true);
        ensureVfxLoop();
      }, 95);
    } else if (key === 'lineClearShatter') {
      const demoRows = [14, 15, 16, 17].map((y, idx) => ({
        y,
        blocks: Array.from({ length: COLS }, (_, x) => ((x + idx) % 7) + 1),
      }));
      emitLineClearVfx(p1Vfx, demoRows, COLORS, BLOCK_SIZE, COLS, true, true);
    } else if (key === 'garbageBeams') {
      const fromEl = canvasRef.current;
      const toEl = aiGarbageBarRef.current;
      if (fromEl && toEl) {
        emitGarbageBeamVfx(
          arenaVfxRef.current,
          fromEl.getBoundingClientRect(),
          toEl.getBoundingClientRect(),
          8,
          'ai',
          '#ef4444',
          true
        );
      } else if (fromEl && p1GarbageBarRef.current) {
        const p1Rect = p1GarbageBarRef.current.getBoundingClientRect();
        const originRect = new DOMRect(p1Rect.right + 280, p1Rect.top + 80, 120, 120);
        emitGarbageBeamVfx(
          arenaVfxRef.current,
          originRect,
          p1Rect,
          8,
          'p1',
          '#ef4444',
          true
        );
      }
    } else if (key === 'actionCallouts') {
      const step = demoCalloutStepRef.current % 3;
      demoCalloutStepRef.current++;
      if (step === 0) {
        pushCallout('p1', 'T-SPIN DOUBLE', '#c084fc', '#a855f7', undefined, 'B2B ×2 • 4 COMBO');
      } else if (step === 1) {
        pushCallout('p1', 'QUAD', '#22d3ee', '#06b6d4', undefined, 'B2B ×3');
      } else {
        pushCallout('p1', 'PERFECT CLEAR', '#fde047', '#eab308', 'ALL CLEAR +10', '6 COMBO');
      }
      emitConfettiVfx(p1Vfx, BLOCK_SIZE, COLS, ROWS, true);
    } else if (key === 'queueAnimations') {
      if (!isPlayingRef.current) {
        setDemoHoldPiece((prev) => (prev === null ? 6 : (prev % 7) + 1));
        setDemoNextPieces((prev) => [prev[1], prev[2], ((prev[2] % 7) + 1)]);
      }
      setHoldAnimKey((k) => k + 1);
      setNextAnimKey((k) => k + 1);
    } else if (key === 'dangerFeverGlow') {
      demoGlowToggleRef.current = !demoGlowToggleRef.current;
      const mode = demoGlowToggleRef.current ? 'danger' : 'fever';
      setP1DemoGlow(mode);
      if (mode === 'danger') {
        p1Vfx.demoDangerTimer = 2400;
        p1Vfx.demoFeverTimer = 0;
      } else {
        p1Vfx.demoFeverTimer = 2400;
        p1Vfx.demoDangerTimer = 0;
      }
    } else if (key === 'uiTransitions') {
      const palette = ['#06b6d4', '#a855f7', '#f97316', '#22c55e'];
      const col = palette[Math.floor(Math.random() * palette.length)];
      setP1Ambient((prev) => ({ color: col, pulseKey: prev.pulseKey + 1 }));
      setScoreDemoPulseKey((k) => k + 1);
    }

    ensureVfxLoop();
  }, [ensureVfxLoop, pushCallout]);

  useEffect(() => { startGameRef.current = startGame; });

  const exportSettings = () => {
    const settings = {
      keybindings,
      gamepadBindings,
      handling,
      animationSettings,
    };
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(settings, null, 2));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href",     dataStr);
    downloadAnchorNode.setAttribute("download", "tetris-settings.json");
    document.body.appendChild(downloadAnchorNode); // required for firefox
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
  };

  const importSettings = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const json = JSON.parse(event.target?.result as string);
        // Spread over the defaults so a file exported before a new action
        // existed still leaves that action bound.
        if (json.keybindings) setKeybindings({ ...DEFAULT_KEYBINDINGS, ...json.keybindings });
        if (json.gamepadBindings) setGamepadBindings({ ...DEFAULT_GAMEPAD_BINDINGS, ...json.gamepadBindings });
        if (json.handling) setHandling({ ...DEFAULT_HANDLING, ...json.handling });
        if (json.animationSettings) setAnimationSettings({ ...DEFAULT_ANIMATION_SETTINGS, ...json.animationSettings });
      } catch (err) {
        console.error("Failed to parse settings file", err);
        alert("Invalid settings file.");
      }
    };
    reader.readAsText(file);
    // Reset input so the same file can be selected again
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  useEffect(() => {
    draw();
  }, [draw]);

  useEffect(() => {
    if (isPlaying) {
      lastTimeRef.current = performance.now();
      requestRef.current = requestAnimationFrame(update);
    }
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, [isPlaying, gameOver, update]);

  useEffect(() => {
    return () => {
      if (vfxIdleRequestRef.current !== null) {
        cancelAnimationFrame(vfxIdleRequestRef.current);
      }
    };
  }, []);

  // Keyboard controls
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (showSettings || listeningKey) return;

      const key = e.key;

      // Pause works whenever a run is live; restart also works on the game-over
      // screen, which is where a keyboard player most wants it.
      if (isPlayingRef.current) {
        if (key === keybindings.pause && !gameOverRef.current) {
          e.preventDefault();
          togglePause();
          return;
        }
        if (key === keybindings.restart) {
          e.preventDefault();
          startGame();
          return;
        }
      }

      if (!isPlayingRef.current || gameOverRef.current || pausedRef.current) return;
      if (isAiEnabledRef.current) return;

      let handled = false;

      if (key === keybindings.moveLeft) {
        keysRef.current.left = true;
        activeDirRef.current = -1;
        dasTimerRef.current = 0;
        arrTimerRef.current = 0;
        playerMove(-1);
        handled = true;
      } else if (key === keybindings.moveRight) {
        keysRef.current.right = true;
        activeDirRef.current = 1;
        dasTimerRef.current = 0;
        arrTimerRef.current = 0;
        playerMove(1);
        handled = true;
      } else if (key === keybindings.softDrop) {
        keysRef.current.down = true;
        if (handling.sdf === Infinity) playerSoftDropToBottom();
        else playerDrop();
        handled = true;
      } else if (key === keybindings.hardDrop) {
        playerHardDrop();
        handled = true;
      } else if (key === keybindings.rotate) {
        playerRotate(1);
        handled = true;
      } else if (key === keybindings.rotateAntiClockwise) {
        playerRotate(-1);
        handled = true;
      } else if (key === keybindings.rotate180) {
        playerRotate(2);
        handled = true;
      } else if (key === keybindings.hold) {
        playerHold();
        handled = true;
      }

      if (handled) {
        e.preventDefault();
        draw();
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const key = e.key;
      if (key === keybindings.moveLeft) {
        keysRef.current.left = false;
        if (activeDirRef.current === -1) {
          activeDirRef.current = keysRef.current.right ? 1 : 0;
          if (activeDirRef.current === 1) {
            dasTimerRef.current = 0;
            arrTimerRef.current = 0;
            playerMove(1);
            draw();
          }
        }
      } else if (key === keybindings.moveRight) {
        keysRef.current.right = false;
        if (activeDirRef.current === 1) {
          activeDirRef.current = keysRef.current.left ? -1 : 0;
          if (activeDirRef.current === -1) {
            dasTimerRef.current = 0;
            arrTimerRef.current = 0;
            playerMove(-1);
            draw();
          }
        }
      } else if (key === keybindings.softDrop) {
        keysRef.current.down = false;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [keybindings, playerMove, playerDrop, playerHardDrop, playerRotate, playerHold, playerSoftDropToBottom, draw, showSettings, listeningKey, handling.sdf, togglePause, startGame]);

  // Keybinding listener
  useEffect(() => {
    if (!listeningKey) return;
    
    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      setKeybindings(prev => ({ ...prev, [listeningKey]: e.key }));
      setListeningKey(null);
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [listeningKey]);

  // Live gamepad state while the settings panel is open: it drives both the
  // status readout and rebinding, so "nothing happens" tells you why.
  useEffect(() => {
    if (!showSettings || settingsTab !== 'gamepad') return;

    let frame = 0;
    let lastKey = '';
    const tick = () => {
      const probe = probeGamepad();
      const gp = probe.status === 'ok' ? probe.pad : null;
      const pressed = pressedButtons(gp);

      const key = `${probe.status}|${gp ? gp.id : ''}|${gp ? gp.mapping : ''}|${pressed.join(',')}`;
      if (key !== lastKey) {
        lastKey = key;
        setGamepadInfo({ probe: probe.status, id: gp ? gp.id : null, mapping: gp ? gp.mapping : null, pressed });
        // Bind on the rising edge only, so a button held down when the row was
        // clicked does not immediately claim the binding.
        if (gp && listeningGamepadKey) {
          const fresh = pressed.find(i => !padPressedRef.current.has(i));
          if (fresh !== undefined) {
            setGamepadBindings(prev => ({ ...prev, [listeningGamepadKey]: fresh }));
            setListeningGamepadKey(null);
          }
        }
      }
      padPressedRef.current = new Set(pressed);

      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [showSettings, settingsTab, listeningGamepadKey]);

  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isPlayingRef.current || gameOverRef.current || pausedRef.current || !pieceRef.current) return;
    if (isAiEnabledRef.current) return;
    
    if (e.button === 2) {
      playerRotate();
      draw();
      return;
    }

    if (e.button === 1) { // Middle click
      e.preventDefault();
      playerHold();
      draw();
      return;
    }
    
    if (e.button === 0) {
      const rect = canvasRef.current!.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const gridX = Math.floor(mouseX / BLOCK_SIZE);
      const gridY = Math.floor(mouseY / BLOCK_SIZE);
      
      dragOffsetXRef.current = gridX - pieceRef.current.x;
      dragOffsetYRef.current = gridY - pieceRef.current.y;
      isDraggingRef.current = true;
      
      handleMouseMove(e);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!isDraggingRef.current || !isPlayingRef.current || gameOverRef.current || !pieceRef.current) return;
    if (isAiEnabledRef.current) return;
    
    const rect = canvasRef.current!.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;
    const gridX = Math.floor(mouseX / BLOCK_SIZE);
    const gridY = Math.floor(mouseY / BLOCK_SIZE);
    
    const targetX = gridX - dragOffsetXRef.current;
    const targetY = gridY - dragOffsetYRef.current;
    
    // Handle horizontal movement
    while (pieceRef.current.x !== targetX) {
      const step = targetX > pieceRef.current.x ? 1 : -1;
      pieceRef.current.x += step;
      if (collide(boardRef.current, pieceRef.current)) {
        pieceRef.current.x -= step;
        break;
      }
    }

    // Handle vertical movement (soft drop)
    // Only allow dragging down, not up
    if (targetY > pieceRef.current.y) {
      while (pieceRef.current.y !== targetY) {
        pieceRef.current.y += 1;
        if (collide(boardRef.current, pieceRef.current)) {
          pieceRef.current.y -= 1;
          break;
        }
      }
      // Reset drop counter when dragging down so it doesn't immediately drop again
      dropCounterRef.current = 0;
      if (pieceRef.current.y > lowestYRef.current) {
        lowestYRef.current = pieceRef.current.y;
        lockResetsRef.current = 0;
        lockTimerRef.current = 0;
      }
    }

    draw();
  };

  const handleMouseUp = () => {
    isDraggingRef.current = false;
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  const p1ShowDanger = animationSettings.dangerFeverGlow && (p1Danger || p1DemoGlow === 'danger');
  const p1ShowFever = animationSettings.dangerFeverGlow && !p1ShowDanger && (p1Fever || p1DemoGlow === 'fever');
  const aiShowDanger = animationSettings.dangerFeverGlow && aiDanger;
  const aiShowFever = animationSettings.dangerFeverGlow && !aiShowDanger && aiFever;

  const displayedHold = isPlaying || gameOver ? heldPiece : demoHoldPiece;
  const displayedNext = isPlaying || gameOver ? nextPieces.slice(0, 3) : (nextPieces.length > 0 ? nextPieces.slice(0, 3) : demoNextPieces);

  return (
    <div className={`min-h-screen bg-slate-950 flex flex-col items-center justify-center font-sans text-slate-100 p-4 relative overflow-x-hidden ${showAnimations ? 'pb-44' : ''}`}>
      {/* Full-viewport overlay canvas for cross-arena garbage beams */}
      <canvas
        ref={arenaCanvasRef}
        className="fixed inset-0 pointer-events-none z-40"
      />

      <div className="mb-6 flex flex-col items-center relative z-10">
        <h1 className="text-5xl font-bold tracking-tight text-white mb-3">Tetris Battle</h1>
        <p className="text-slate-400 text-lg mb-4">
          {gameMode === 'solo' ? 'Single player marathon — nothing but you and the stack.' : 'Play against the AI!'}
        </p>
        <div className="flex items-center gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1">
          {([
            { mode: 'solo' as const, label: 'Single Player' },
            { mode: 'versus' as const, label: 'Versus AI' },
          ]).map(({ mode, label }) => (
            <button
              key={mode}
              onClick={() => changeMode(mode)}
              className={`px-5 py-2 rounded-lg text-sm font-semibold transition-colors ${
                gameMode === mode
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/60'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      
      <div className="flex flex-col xl:flex-row gap-8 items-center xl:items-start justify-center w-full max-w-[1400px] relative z-10">
        {/* Player 1 Area */}
        <div className="flex gap-4 relative">
          {/* Reactive ambient spotlight behind P1 board */}
          {animationSettings.uiTransitions && (
            <motion.div
              key={p1Ambient.pulseKey}
              initial={{ opacity: p1Ambient.pulseKey > 0 ? 0.45 : 0.14, scale: p1Ambient.pulseKey > 0 ? 1.08 : 1 }}
              animate={{ opacity: 0.14, scale: 1 }}
              transition={{ duration: 0.7, ease: 'easeOut' }}
              className="absolute -inset-6 rounded-[40px] blur-3xl pointer-events-none -z-10"
              style={{
                background: `radial-gradient(circle at center, ${p1Ambient.color}55 0%, transparent 70%)`,
              }}
            />
          )}

          <div className="flex flex-col gap-4">
            <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 shadow-xl w-32 flex flex-col items-center">
              <h3 className="text-slate-400 text-sm font-semibold uppercase tracking-wider mb-4 text-center">Hold</h3>
              <div className="h-16 flex items-center justify-center overflow-hidden">
                {displayedHold ? (
                  animationSettings.queueAnimations ? (
                    <motion.div
                      key={`${displayedHold}-${holdAnimKey}`}
                      initial={{ scale: 0.65, y: -10, opacity: 0.2 }}
                      animate={{ scale: 1, y: 0, opacity: 1 }}
                      transition={{ type: 'spring', stiffness: 460, damping: 24 }}
                    >
                      <MiniPiece typeId={displayedHold} disabled={hasHeld} />
                    </motion.div>
                  ) : (
                    <MiniPiece typeId={displayedHold} disabled={hasHeld} />
                  )
                ) : (
                  <span className="text-slate-600 text-sm">Empty</span>
                )}
              </div>
            </div>
            <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 shadow-xl w-32 text-center">
              <h3 className="text-slate-400 text-sm font-semibold uppercase tracking-wider mb-2">Score</h3>
              {animationSettings.uiTransitions ? (
                <motion.div
                  key={`${score}-${scoreDemoPulseKey}`}
                  initial={{ scale: score > 0 || scoreDemoPulseKey > 0 ? 1.24 : 1, color: '#ffffff' }}
                  animate={{ scale: 1, color: '#22d3ee' }}
                  transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                  className="text-2xl font-mono font-bold text-cyan-400"
                >
                  {score}
                </motion.div>
              ) : (
                <div className="text-2xl font-mono font-bold text-cyan-400">{score}</div>
              )}
            </div>
            {gameMode === 'solo' ? (
              <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 shadow-xl w-32 text-center">
                <h3 className="text-slate-400 text-sm font-semibold uppercase tracking-wider mb-2">Lines</h3>
                <div className="text-2xl font-mono font-bold text-cyan-400">{lines}</div>
              </div>
            ) : (
              <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 shadow-xl w-32 text-center">
                <h3 className="text-slate-400 text-sm font-semibold uppercase tracking-wider mb-2">Garbage</h3>
                <div className="text-2xl font-mono font-bold text-red-500">{p1Garbage}</div>
              </div>
            )}
          </div>

          <div
            ref={p1BoardBoxRef}
            className={`relative bg-slate-900 p-4 rounded-3xl border-4 border-slate-800 shadow-2xl flex gap-3 will-change-transform ${
              p1ShowDanger ? 'animate-danger-pulse' : p1ShowFever ? 'animate-fever-aura' : ''
            }`}
          >
            <div
              ref={p1GarbageBarRef}
              className={`w-3 bg-slate-950 rounded-full overflow-hidden flex flex-col justify-end border border-slate-800 relative transition-shadow ${
                animationSettings.garbageBeams && p1Garbage > 0 ? 'shadow-[0_0_12px_rgba(239,68,68,0.65)]' : ''
              }`}
            >
              <div 
                className="bg-red-500 w-full transition-all duration-300 absolute bottom-0" 
                style={{ height: `${Math.min(100, (p1Garbage / ROWS) * 100)}%` }}
              />
              {animationSettings.garbageBeams && p1GarbageSurgeKey > 0 && (
                <motion.div
                  key={p1GarbageSurgeKey}
                  initial={{ opacity: 0.95 }}
                  animate={{ opacity: 0 }}
                  transition={{ duration: 0.4 }}
                  className="absolute inset-0 bg-white pointer-events-none"
                />
              )}
            </div>
            <div className="relative">
              <canvas
                ref={canvasRef}
                width={COLS * BLOCK_SIZE}
                height={ROWS * BLOCK_SIZE}
                className="bg-slate-950 rounded-xl block"
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onMouseLeave={handleMouseUp}
                onContextMenu={e => e.preventDefault()}
              />

              {/* Danger top vignette inside board */}
              {p1ShowDanger && (
                <div
                  className="absolute inset-0 rounded-xl pointer-events-none"
                  style={{
                    background: 'radial-gradient(circle at 50% 15%, rgba(239,68,68,0.28) 0%, transparent 65%)',
                  }}
                />
              )}

              {/* Action Callout Floating Overlay (T-Spin, Combo, B2B, Quad, Perfect Clear) */}
              {animationSettings.actionCallouts && (
                <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center overflow-visible z-20">
                  <AnimatePresence>
                    {p1Callouts.map((c) => (
                      <motion.div
                        key={c.id}
                        initial={{ opacity: 0, scale: 0.55, y: 18 }}
                        animate={{ opacity: 1, scale: 1, y: -14 }}
                        exit={{ opacity: 0, scale: 1.08, y: -42 }}
                        transition={{ type: 'spring', stiffness: 460, damping: 24 }}
                        className="text-center select-none my-1 px-3 py-1 rounded-xl bg-slate-950/65 backdrop-blur-[2px] border border-white/10 shadow-xl"
                        style={{
                          boxShadow: `0 0 24px ${c.accentColor}45`,
                        }}
                      >
                        <div
                          className="text-xl font-black tracking-wider uppercase drop-shadow"
                          style={{ color: c.color }}
                        >
                          {c.title}
                        </div>
                        {c.subtitle && (
                          <div className="text-xs font-extrabold tracking-widest text-yellow-300 uppercase mt-0.5">
                            {c.subtitle}
                          </div>
                        )}
                        {c.badge && (
                          <div className="text-[11px] font-mono font-bold text-cyan-200 mt-0.5">
                            {c.badge}
                          </div>
                        )}
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </div>
              )}
            </div>
            {paused && !gameOver && (
              <div className="absolute inset-0 bg-slate-950/85 backdrop-blur-sm flex flex-col items-center justify-center rounded-2xl gap-3 z-30">
                <h2 className="text-4xl font-black text-cyan-300 tracking-widest uppercase">Paused</h2>
                <p className="text-slate-400 text-sm">
                  Press <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-slate-200">{keyLabel(keybindings.pause)}</kbd> to resume
                  {' · '}
                  <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono text-slate-200">{keyLabel(keybindings.restart)}</kbd> to restart
                </p>
                <div className="flex gap-3 mt-2">
                  <button
                    onClick={togglePause}
                    className="px-5 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold transition-colors"
                  >
                    Resume
                  </button>
                  <button
                    onClick={startGame}
                    className="px-5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold transition-colors"
                  >
                    Restart
                  </button>
                </div>
              </div>
            )}
            {gameOver && (
              animationSettings.uiTransitions ? (
                <motion.div
                  initial={{ opacity: 0, scale: 0.92 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ type: 'spring', stiffness: 320, damping: 26 }}
                  className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm flex flex-col items-center justify-center rounded-2xl z-30"
                >
                  <h2 className="text-4xl font-black text-red-500 mb-2 tracking-widest uppercase">Game Over</h2>
                  <p className="text-slate-300 text-lg">Score: {score}</p>
                  {gameMode === 'solo' && (
                    <p className="text-slate-400 text-sm mt-1">{lines} lines</p>
                  )}
                </motion.div>
              ) : (
                <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm flex flex-col items-center justify-center rounded-2xl z-30">
                  <h2 className="text-4xl font-black text-red-500 mb-2 tracking-widest uppercase">Game Over</h2>
                  <p className="text-slate-300 text-lg">Score: {score}</p>
                  {gameMode === 'solo' && (
                    <p className="text-slate-400 text-sm mt-1">{lines} lines</p>
                  )}
                </div>
              )
            )}
          </div>

          <div className="flex flex-col gap-4">
            <div
              className="bg-slate-900 p-4 rounded-2xl border border-slate-800 shadow-xl w-32 flex flex-col items-center overflow-hidden isolate"
              style={{ transform: 'translateZ(0)' }}
            >
              <h3 className="text-slate-400 text-sm font-semibold uppercase tracking-wider mb-4 text-center">Next</h3>
              <div className="flex flex-col gap-4">
                {displayedNext.map((typeId, i) => (
                  animationSettings.queueAnimations ? (
                    <motion.div
                      key={`${i}-${typeId}-${nextAnimKey}`}
                      initial={{ y: 12, opacity: 0.35, scale: 0.88 }}
                      animate={{ y: 0, opacity: 1, scale: 1 }}
                      transition={{ type: 'spring', stiffness: 420, damping: 26, delay: i * 0.03 }}
                      className="flex justify-center"
                    >
                      <MiniPiece typeId={typeId} />
                    </motion.div>
                  ) : (
                    <div key={i} className="flex justify-center">
                      <MiniPiece typeId={typeId} />
                    </div>
                  )
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* VS Badge / Controls */}
        <div className="flex flex-col gap-4 items-center justify-center xl:mt-24">
          <div className="text-5xl font-black text-slate-700 italic mb-2">VS</div>
          
          <div className="flex flex-col gap-3 w-48">
            {!isPlaying && (!gameOver && !aiGameOver) ? (
              <button 
                onClick={startGame}
                className="flex items-center justify-center gap-2 w-full py-4 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl font-bold transition-colors shadow-lg shadow-cyan-500/20"
              >
                <Play size={20} />
                Start Game
              </button>
            ) : (
              <button 
                onClick={startGame}
                className="flex items-center justify-center gap-2 w-full py-4 bg-slate-800 hover:bg-slate-700 text-white rounded-xl font-bold transition-colors border border-slate-700"
              >
                <RotateCcw size={20} />
                Restart
              </button>
            )}
            
            <button 
              onClick={() => setShowSettings(true)}
              className="flex items-center justify-center gap-2 w-full py-3.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl font-bold transition-colors border border-slate-700"
            >
              <Settings size={20} />
              Options
            </button>
            
            <div className="bg-slate-900 p-4 rounded-xl border border-slate-800 shadow-xl mt-1">
              <div className="flex items-center justify-between mb-4">
                <span className="text-slate-300 font-semibold text-sm">AI Auto-Play (P1)</span>
                <button
                  onClick={() => setIsAiEnabled(!isAiEnabled)}
                  className={`w-12 h-6 rounded-full transition-colors relative ${isAiEnabled ? 'bg-cyan-500' : 'bg-slate-700'}`}
                >
                  <div className={`w-4 h-4 rounded-full bg-white absolute top-1 transition-transform ${isAiEnabled ? 'left-7' : 'left-1'}`} />
                </button>
              </div>
              
              <div className="space-y-4">
                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-slate-400 text-xs">AI Difficulty</span>
                  </div>
                  <select 
                    value={aiDifficulty} 
                    onChange={e => {
                      const next = e.target.value as Difficulty;
                      setAiDifficulty(next);
                      // Drop the cached plan; the next spawn re-plans at the new level.
                      p1AiTargetRef.current = null;
                      aiTargetRef.current = null;
                    }}
                    className="w-full bg-slate-800 text-white border border-slate-700 rounded-lg p-1.5 text-sm outline-none focus:border-cyan-500"
                  >
                    {DIFFICULTIES.map(d => (
                      <option key={d} value={d}>{DIFFICULTY_LABELS[d]}</option>
                    ))}
                  </select>
                  <p className="text-[11px] leading-snug text-slate-500 mt-2">
                    {DIFFICULTY_NOTES[aiDifficulty]}
                  </p>
                  <p className="text-[11px] leading-snug text-slate-600 mt-1">
                    Same search as Zetris: MisaMino beam search over the piece queue.
                  </p>
                </div>

                {gameMode === 'versus' && (
                  <div className="rounded-lg border border-slate-800 bg-slate-950/60 px-2 py-1.5">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-500">AI plan</span>
                      <span className="text-cyan-400 font-mono truncate ml-2 max-w-[9rem] text-right">
                        {aiStrategy?.label || 'thinking'}
                      </span>
                    </div>
                  </div>
                )}

                <div>
                  <div className="flex justify-between mb-1">
                    <span className="text-slate-400 text-xs">AI Speed</span>
                    <span className="text-cyan-400 font-mono text-xs">{aiPps} PPS</span>
                  </div>
                  <input 
                    type="range" 
                    min="0.5" 
                    max="10" 
                    step="0.5"
                    value={aiPps} 
                    onChange={e => setAiPps(Number(e.target.value))}
                    className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Player 2 (AI) Area */}
        {gameMode === 'versus' && (
          <div className="flex gap-4 relative">
            {animationSettings.uiTransitions && (
              <motion.div
                key={aiAmbient.pulseKey}
                initial={{ opacity: aiAmbient.pulseKey > 0 ? 0.45 : 0.14, scale: aiAmbient.pulseKey > 0 ? 1.08 : 1 }}
                animate={{ opacity: 0.14, scale: 1 }}
                transition={{ duration: 0.7, ease: 'easeOut' }}
                className="absolute -inset-6 rounded-[40px] blur-3xl pointer-events-none -z-10"
                style={{
                  background: `radial-gradient(circle at center, ${aiAmbient.color}55 0%, transparent 70%)`,
                }}
              />
            )}

            <div className="flex flex-col gap-4">
              <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 shadow-xl w-32 flex flex-col items-center">
                <h3 className="text-slate-400 text-sm font-semibold uppercase tracking-wider mb-2 text-center">Hold</h3>
                <div className="h-16 flex items-center justify-center overflow-hidden">
                  {aiHold ? (
                    animationSettings.queueAnimations ? (
                      <motion.div
                        key={`ai-hold-${aiHold}`}
                        initial={{ scale: 0.65, y: -10, opacity: 0.2 }}
                        animate={{ scale: 1, y: 0, opacity: 1 }}
                        transition={{ type: 'spring', stiffness: 460, damping: 24 }}
                      >
                        <MiniPiece typeId={aiHold} disabled={!aiCanHoldRef.current} />
                      </motion.div>
                    ) : (
                      <MiniPiece typeId={aiHold} disabled={!aiCanHoldRef.current} />
                    )
                  ) : (
                    <span className="text-slate-600 text-sm">Empty</span>
                  )}
                </div>
              </div>
              <div
                className="bg-slate-900 p-4 rounded-2xl border border-slate-800 shadow-xl w-32 flex flex-col items-center overflow-hidden isolate"
                style={{ transform: 'translateZ(0)' }}
              >
                <h3 className="text-slate-400 text-sm font-semibold uppercase tracking-wider mb-4 text-center">Next</h3>
                <div className="flex flex-col gap-4">
                  {aiNextPieces.slice(0, 3).map((typeId, i) => (
                    animationSettings.queueAnimations ? (
                      <motion.div
                        key={`${i}-${typeId}-${aiNextAnimKey}`}
                        initial={{ y: 12, opacity: 0.35, scale: 0.88 }}
                        animate={{ y: 0, opacity: 1, scale: 1 }}
                        transition={{ type: 'spring', stiffness: 420, damping: 26, delay: i * 0.03 }}
                        className="flex justify-center"
                      >
                        <MiniPiece typeId={typeId} />
                      </motion.div>
                    ) : (
                      <MiniPiece key={i} typeId={typeId} />
                    )
                  ))}
                </div>
              </div>
            </div>

            <div
              ref={aiBoardBoxRef}
              className={`relative bg-slate-900 p-4 rounded-3xl border-4 border-slate-800 shadow-2xl flex gap-3 will-change-transform ${
                aiShowDanger ? 'animate-danger-pulse' : aiShowFever ? 'animate-fever-aura' : ''
              }`}
            >
              <div className="relative">
                <canvas
                  ref={aiCanvasRef}
                  width={COLS * BLOCK_SIZE}
                  height={ROWS * BLOCK_SIZE}
                  className="bg-slate-950 rounded-xl block"
                />

                {aiShowDanger && (
                  <div
                    className="absolute inset-0 rounded-xl pointer-events-none"
                    style={{
                      background: 'radial-gradient(circle at 50% 15%, rgba(239,68,68,0.28) 0%, transparent 65%)',
                    }}
                  />
                )}

                {animationSettings.actionCallouts && (
                  <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center overflow-visible z-20">
                    <AnimatePresence>
                      {aiCallouts.map((c) => (
                        <motion.div
                          key={c.id}
                          initial={{ opacity: 0, scale: 0.55, y: 18 }}
                          animate={{ opacity: 1, scale: 1, y: -14 }}
                          exit={{ opacity: 0, scale: 1.08, y: -42 }}
                          transition={{ type: 'spring', stiffness: 460, damping: 24 }}
                          className="text-center select-none my-1 px-3 py-1 rounded-xl bg-slate-950/65 backdrop-blur-[2px] border border-white/10 shadow-xl"
                          style={{
                            boxShadow: `0 0 24px ${c.accentColor}45`,
                          }}
                        >
                          <div
                            className="text-xl font-black tracking-wider uppercase drop-shadow"
                            style={{ color: c.color }}
                          >
                            {c.title}
                          </div>
                          {c.subtitle && (
                            <div className="text-xs font-extrabold tracking-widest text-yellow-300 uppercase mt-0.5">
                              {c.subtitle}
                            </div>
                          )}
                          {c.badge && (
                            <div className="text-[11px] font-mono font-bold text-cyan-200 mt-0.5">
                              {c.badge}
                            </div>
                          )}
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                )}
              </div>
              <div
                ref={aiGarbageBarRef}
                className={`w-3 bg-slate-950 rounded-full overflow-hidden flex flex-col justify-end border border-slate-800 relative transition-shadow ${
                  animationSettings.garbageBeams && aiGarbage > 0 ? 'shadow-[0_0_12px_rgba(239,68,68,0.65)]' : ''
                }`}
              >
                <div 
                  className="bg-red-500 w-full transition-all duration-300 absolute bottom-0" 
                  style={{ height: `${Math.min(100, (aiGarbage / ROWS) * 100)}%` }}
                />
                {animationSettings.garbageBeams && aiGarbageSurgeKey > 0 && (
                  <motion.div
                    key={aiGarbageSurgeKey}
                    initial={{ opacity: 0.95 }}
                    animate={{ opacity: 0 }}
                    transition={{ duration: 0.4 }}
                    className="absolute inset-0 bg-white pointer-events-none"
                  />
                )}
              </div>
              {aiGameOver && (
                animationSettings.uiTransitions ? (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.92 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ type: 'spring', stiffness: 320, damping: 26 }}
                    className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm flex flex-col items-center justify-center rounded-2xl z-30"
                  >
                    <h2 className="text-4xl font-black text-red-500 mb-2 tracking-widest uppercase">Game Over</h2>
                    <p className="text-slate-300 text-lg">Score: {aiScore}</p>
                  </motion.div>
                ) : (
                  <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm flex flex-col items-center justify-center rounded-2xl z-30">
                    <h2 className="text-4xl font-black text-red-500 mb-2 tracking-widest uppercase">Game Over</h2>
                    <p className="text-slate-300 text-lg">Score: {aiScore}</p>
                  </div>
                )
              )}
            </div>

            <div className="flex flex-col gap-4">
              <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 shadow-xl w-32 text-center">
                <h3 className="text-slate-400 text-sm font-semibold uppercase tracking-wider mb-2">Score</h3>
                {animationSettings.uiTransitions ? (
                  <motion.div
                    key={aiScore}
                    initial={{ scale: aiScore > 0 ? 1.24 : 1, color: '#ffffff' }}
                    animate={{ scale: 1, color: '#22d3ee' }}
                    transition={{ type: 'spring', stiffness: 420, damping: 22 }}
                    className="text-2xl font-mono font-bold text-cyan-400"
                  >
                    {aiScore}
                  </motion.div>
                ) : (
                  <div className="text-2xl font-mono font-bold text-cyan-400">{aiScore}</div>
                )}
              </div>
              <div className="bg-slate-900 p-4 rounded-2xl border border-slate-800 shadow-xl w-32 text-center">
                <h3 className="text-slate-400 text-sm font-semibold uppercase tracking-wider mb-2">Garbage</h3>
                <div className="text-2xl font-mono font-bold text-red-500">{aiGarbage}</div>
              </div>
            </div>
          </div>
        )}
      </div>

      <AnimationStudio
        isOpen={showAnimations}
        onClose={() => setShowAnimations(false)}
        settings={animationSettings}
        onToggle={handleToggleAnimation}
        onSolo={handleSoloAnimation}
        onSetAll={handleSetAllAnimations}
        onTriggerDemo={triggerAnimationDemo}
      />

      <AnimatePresence>
        {showSettings && (
          <motion.div
            initial={animationSettings.uiTransitions ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            exit={animationSettings.uiTransitions ? { opacity: 0 } : undefined}
            className="fixed inset-0 bg-slate-950/80 flex items-center justify-center z-50 backdrop-blur-sm p-4"
          >
            <motion.div
              initial={animationSettings.uiTransitions ? { opacity: 0, scale: 0.92, y: 14 } : false}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={animationSettings.uiTransitions ? { opacity: 0, scale: 0.94, y: 10 } : undefined}
              transition={{ type: 'spring', stiffness: 380, damping: 28 }}
              className="bg-slate-900 p-8 rounded-2xl border border-slate-800 shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto"
            >
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl font-bold text-white">Options</h2>
              <div className="flex items-center gap-2">
                <button 
                  onClick={exportSettings} 
                  className="p-2 text-slate-400 hover:text-cyan-400 hover:bg-slate-800 rounded-lg transition-colors"
                  title="Export Settings"
                >
                  <Download size={20} />
                </button>
                <button 
                  onClick={() => fileInputRef.current?.click()} 
                  className="p-2 text-slate-400 hover:text-cyan-400 hover:bg-slate-800 rounded-lg transition-colors"
                  title="Import Settings"
                >
                  <Upload size={20} />
                </button>
                <input 
                  type="file" 
                  accept=".json" 
                  ref={fileInputRef} 
                  onChange={importSettings} 
                  className="hidden" 
                />
                <button 
                  onClick={() => { setShowSettings(false); setListeningKey(null); setListeningGamepadKey(null); }} 
                  className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors ml-2"
                >
                  <X size={24} />
                </button>
              </div>
            </div>

            <div className="flex gap-2 sm:gap-4 mb-6 border-b border-slate-800 pb-2 overflow-x-auto">
              <button 
                onClick={() => setSettingsTab('keyboard')}
                className={`pb-2 px-2 font-semibold transition-colors whitespace-nowrap ${settingsTab === 'keyboard' ? 'text-cyan-400 border-b-2 border-cyan-400' : 'text-slate-500 hover:text-slate-300'}`}
              >
                Keyboard
              </button>
              <button 
                onClick={() => setSettingsTab('gamepad')}
                className={`pb-2 px-2 font-semibold transition-colors whitespace-nowrap ${settingsTab === 'gamepad' ? 'text-cyan-400 border-b-2 border-cyan-400' : 'text-slate-500 hover:text-slate-300'}`}
              >
                Gamepad
              </button>
              <button 
                onClick={() => setSettingsTab('handling')}
                className={`pb-2 px-2 font-semibold transition-colors whitespace-nowrap ${settingsTab === 'handling' ? 'text-cyan-400 border-b-2 border-cyan-400' : 'text-slate-500 hover:text-slate-300'}`}
              >
                Handling
              </button>
              <button 
                onClick={() => setSettingsTab('graphics')}
                className={`pb-2 px-2 font-semibold transition-colors whitespace-nowrap ${settingsTab === 'graphics' ? 'text-cyan-400 border-b-2 border-cyan-400' : 'text-slate-500 hover:text-slate-300'}`}
              >
                Graphics
              </button>
            </div>
            
            {settingsTab === 'keyboard' && (
              <div className="space-y-4">
                {Object.entries(keybindings).map(([action, key]) => (
                  <div key={action} className="flex justify-between items-center">
                    <span className="text-slate-300 capitalize">{action.replace(/([A-Z])/g, ' $1').trim()}</span>
                    <button 
                      onClick={() => { setListeningKey(action); setListeningGamepadKey(null); }}
                      className={`px-4 py-2 rounded-lg font-mono text-sm border transition-colors min-w-[120px] ${
                        listeningKey === action 
                          ? 'bg-cyan-600/20 border-cyan-500 text-cyan-400' 
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {listeningKey === action ? 'Press key...' : keyLabel(String(key))}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {settingsTab === 'gamepad' && (
              <div className="space-y-4">
                <div className={`rounded-lg px-3 py-2 text-[11px] border ${
                  gamepadInfo.id
                    ? 'border-emerald-700/60 bg-emerald-500/10 text-emerald-300'
                    : 'border-amber-700/60 bg-amber-500/10 text-amber-300'
                }`}>
                  {gamepadInfo.id ? (
                    <span>
                      Controller: <span className="font-mono">{gamepadInfo.id.slice(0, 48)}</span>
                      <span className="text-emerald-400/70 block">
                        {padFamilyName(detectPadFamily(gamepadInfo.id))} — the button names below follow it
                      </span>
                      {gamepadInfo.pressed.length > 0 && (
                        <span className="text-cyan-300 block">buttons pressed: {gamepadInfo.pressed.join(', ')}</span>
                      )}
                    </span>
                  ) : gamepadInfo.probe === 'blocked' ? (
                    <span>
                      This page is not allowed to read controllers (the embedder did not grant the
                      gamepad permission). Open the game in its own browser tab and it will work.
                    </span>
                  ) : gamepadInfo.probe === 'unsupported' ? (
                    <span>This browser does not expose the Gamepad API.</span>
                  ) : (
                    <span>
                      No controller detected. Press a button on it — the browser only reports a pad
                      once it has seen input, and the window has to be focused.
                    </span>
                  )}
                </div>
                {Object.entries(gamepadBindings).map(([action, btnIndex]) => (
                  <div key={action} className="flex justify-between items-center">
                    <span className="text-slate-300 capitalize">{action.replace(/([A-Z])/g, ' $1').trim()}</span>
                    <button 
                      onClick={() => { setListeningGamepadKey(action); setListeningKey(null); }}
                      className={`px-4 py-2 rounded-lg font-mono text-sm border transition-colors min-w-[120px] ${
                        listeningGamepadKey === action 
                          ? 'bg-cyan-600/20 border-cyan-500 text-cyan-400' 
                          : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                      }`}
                    >
                      {listeningGamepadKey === action
                        ? 'Press button...'
                        : buttonLabel(
                            Number(btnIndex),
                            gamepadInfo.id ? { id: gamepadInfo.id, mapping: gamepadInfo.mapping } : null,
                          )}
                    </button>
                  </div>
                ))}
                <p className="text-[11px] leading-snug text-slate-500">
                  Click a row, then press the button you want on the controller. Sticks are always
                  bound to movement. Xbox-style layout: A/B/X/Y, LB/RB, D-pad.
                </p>
              </div>
            )}

            {settingsTab === 'handling' && (
              <div className="space-y-6">
                <div>
                  <div className="flex justify-between mb-1">
                    <label className="text-slate-300 text-sm font-semibold">Randomizer</label>
                  </div>
                  <select 
                    value={handling.randomizer || '7-bag'} 
                    onChange={e => setHandling({...handling, randomizer: e.target.value})}
                    className="w-full bg-slate-800 text-white border border-slate-700 rounded-lg p-2 outline-none focus:border-cyan-500"
                  >
                    <option value="7-bag">7-Bag (Modern)</option>
                    <option value="random">Completely Random (Classic)</option>
                  </select>
                  <p className="text-xs text-slate-500 mt-1">7-Bag ensures you get one of every piece every 7 pieces.</p>
                </div>

                <div>
                  <div className="flex justify-between mb-1">
                    <label className="text-slate-300 text-sm font-semibold">DAS (Delayed Auto Shift)</label>
                    <span className="text-cyan-400 font-mono text-sm">{handling.das} ms</span>
                  </div>
                  <input type="range" min="0" max="500" step="5" value={handling.das} onChange={e => setHandling({...handling, das: Number(e.target.value)})} className="w-full accent-cyan-500" />
                  <p className="text-xs text-slate-500 mt-1">Initial delay before piece starts moving continuously.</p>
                </div>
                
                <div>
                  <div className="flex justify-between mb-1">
                    <label className="text-slate-300 text-sm font-semibold">ARR (Auto Repeat Rate)</label>
                    <span className="text-cyan-400 font-mono text-sm">{handling.arr === 0 ? '0 ms (Instant)' : `${handling.arr} ms`}</span>
                  </div>
                  <input type="range" min="0" max="100" step="1" value={handling.arr} onChange={e => setHandling({...handling, arr: Number(e.target.value)})} className="w-full accent-cyan-500" />
                  <p className="text-xs text-slate-500 mt-1">Speed of continuous movement. 0 is instant to wall.</p>
                </div>

                <div>
                  <div className="flex justify-between mb-1">
                    <label className="text-slate-300 text-sm font-semibold">DCD (DAS Cut Delay)</label>
                    <span className="text-cyan-400 font-mono text-sm">{handling.dcd} ms</span>
                  </div>
                  <input type="range" min="0" max="500" step="5" value={handling.dcd} onChange={e => setHandling({...handling, dcd: Number(e.target.value)})} className="w-full accent-cyan-500" />
                  <p className="text-xs text-slate-500 mt-1">Delay before DAS applies after a piece spawns.</p>
                </div>

                <div>
                  <div className="flex justify-between mb-1">
                    <label className="text-slate-300 text-sm font-semibold">SDF (Soft Drop Factor)</label>
                    <span className="text-cyan-400 font-mono text-sm">{handling.sdf === Infinity ? 'Infinity' : `${handling.sdf}x`}</span>
                  </div>
                  <div className="flex items-center gap-4">
                    <input 
                      type="range" 
                      min="1" 
                      max="41" 
                      step="1" 
                      value={handling.sdf === Infinity ? 41 : handling.sdf} 
                      onChange={e => {
                        const val = Number(e.target.value);
                        setHandling({...handling, sdf: val > 40 ? Infinity : val});
                      }} 
                      className="flex-1 accent-cyan-500" 
                    />
                  </div>
                  <p className="text-xs text-slate-500 mt-1">Soft drop speed multiplier. Max is instant.</p>
                </div>
              </div>
            )}

            {settingsTab === 'graphics' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80">
                  <span className="text-xs font-mono text-slate-400">
                    {Object.values(animationSettings).filter(Boolean).length} / {ANIMATION_CATALOG.length} FX enabled
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSetAllAnimations(true)}
                      className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 transition-colors"
                    >
                      Enable All
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetAllAnimations(false)}
                      className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors"
                    >
                      Disable All
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowSettings(false);
                        setShowAnimations(true);
                      }}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 transition-colors"
                      title="Open interactive one-by-one preview bar on the boards"
                    >
                      <Sparkles size={12} />
                      Preview
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {ANIMATION_CATALOG.map((item) => {
                    const enabled = animationSettings[item.key];
                    return (
                      <div
                        key={item.key}
                        onClick={() => handleToggleAnimation(item.key)}
                        className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800 hover:border-slate-700 transition-colors cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: item.accent }}
                            />
                            <span className="text-sm font-semibold text-slate-100 truncate">
                              {item.name}
                            </span>
                            <span className="text-[10px] uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700/80 shrink-0">
                              {item.category}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 mt-1 leading-snug">
                            {item.description}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleAnimation(item.key);
                          }}
                          className={`w-11 h-6 rounded-full transition-colors relative shrink-0 ${
                            enabled ? 'bg-cyan-500' : 'bg-slate-700'
                          }`}
                          aria-label={`Toggle ${item.name}`}
                        >
                          <div
                            className={`w-4 h-4 rounded-full bg-white absolute top-1 transition-transform ${
                              enabled ? 'translate-x-6' : 'translate-x-1'
                            }`}
                          />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            
            <div className="mt-8 pt-6 border-t border-slate-800">
              <button 
                onClick={() => {
                  if (settingsTab === 'keyboard') setKeybindings(DEFAULT_KEYBINDINGS);
                  else if (settingsTab === 'gamepad') setGamepadBindings(DEFAULT_GAMEPAD_BINDINGS);
                  else if (settingsTab === 'handling') setHandling(DEFAULT_HANDLING);
                  else handleSetAllAnimations(true);
                }}
                className="w-full py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-medium transition-colors"
              >
                Reset to Defaults
              </button>
            </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
