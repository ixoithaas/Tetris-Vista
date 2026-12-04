export type AnimationKey =
  | 'hardDropTrails'
  | 'boardBounce'
  | 'pieceLockJuice'
  | 'lineClearShatter'
  | 'garbageBeams'
  | 'actionCallouts'
  | 'queueAnimations'
  | 'dangerFeverGlow'
  | 'uiTransitions';

export type AnimationSettings = Record<AnimationKey, boolean>;

export const DEFAULT_ANIMATION_SETTINGS: AnimationSettings = {
  hardDropTrails: true,
  boardBounce: true,
  pieceLockJuice: true,
  lineClearShatter: true,
  garbageBeams: true,
  actionCallouts: true,
  queueAnimations: true,
  dangerFeverGlow: true,
  uiTransitions: true,
};

export interface AnimationMeta {
  key: AnimationKey;
  name: string;
  category: 'Canvas VFX' | 'Arena FX' | 'UI & Motion';
  description: string;
  triggerHint: string;
  accent: string;
}

export const ANIMATION_CATALOG: AnimationMeta[] = [
  {
    key: 'hardDropTrails',
    name: 'Hard Drop Trails & Sparks',
    category: 'Canvas VFX',
    description: 'Vertical motion-blur light streaks behind dropped pieces with landing spark bursts.',
    triggerHint: 'Hard drop a piece (Space) or click Test FX.',
    accent: '#06b6d4',
  },
  {
    key: 'boardBounce',
    name: 'Board Bounce & Impact Shake',
    category: 'Canvas VFX',
    description: 'Spring-physics board recoil on hard drops and directional shake on clears & garbage.',
    triggerHint: 'Hard drop or clear lines to feel the board recoil.',
    accent: '#38bdf8',
  },
  {
    key: 'pieceLockJuice',
    name: 'Piece Lock Flash & Kick Trails',
    category: 'Canvas VFX',
    description: 'Bright cell flash on lock, rotation/kick ghost afterimages, and lock-delay danger pulse.',
    triggerHint: 'Rotate pieces and let them lock on the stack.',
    accent: '#a855f7',
  },
  {
    key: 'lineClearShatter',
    name: 'Line Clear Laser & Shatter',
    category: 'Canvas VFX',
    description: 'Sweeping laser beam, shattering color-matched block shards, and Quad shockwave rings.',
    triggerHint: 'Clear 1–4 lines to trigger lasers, shards & shockwaves.',
    accent: '#f97316',
  },
  {
    key: 'garbageBeams',
    name: 'Garbage Attack Beams',
    category: 'Arena FX',
    description: 'Curved energy projectiles flying across the VS arena into the opponent garbage meter.',
    triggerHint: 'Send garbage (Double/Triple/Quad/T-Spin) or click Test FX.',
    accent: '#ef4444',
  },
  {
    key: 'actionCallouts',
    name: 'T-Spin, Combo & B2B Callouts',
    category: 'Arena FX',
    description: 'Kinetic floating banners for Quads, T-Spins, Back-to-Back, Combos & Perfect Clears + confetti.',
    triggerHint: 'Score combos, T-Spins, Quads, or Perfect Clears.',
    accent: '#eab308',
  },
  {
    key: 'queueAnimations',
    name: 'Animated Hold & Next Queue',
    category: 'UI & Motion',
    description: 'Smooth spring pops on Hold swaps and cascading slide transitions in the Next queue.',
    triggerHint: 'Hold a piece (C) or lock pieces to advance Next.',
    accent: '#22c55e',
  },
  {
    key: 'dangerFeverGlow',
    name: 'Danger Vignette & Fever Aura',
    category: 'UI & Motion',
    description: 'Pulsing crimson warning when stacked high/under attack, plus neon aura on B2B/Combo streaks.',
    triggerHint: 'Stack near the top, queue garbage, or chain B2B/Combos.',
    accent: '#ec4899',
  },
  {
    key: 'uiTransitions',
    name: 'UI Motion & Reactive Lighting',
    category: 'UI & Motion',
    description: 'Spring-animated modals & score pops plus ambient background spotlights reacting to clears.',
    triggerHint: 'Open Controls, clear lines, or click Test FX.',
    accent: '#8b5cf6',
  },
];

export interface HardDropTrail {
  x: number;
  startY: number;
  endY: number;
  widthCols: number;
  color: string;
  age: number;
  duration: number;
}

export interface LockFlashCell {
  x: number;
  y: number;
  color: string;
  age: number;
  duration: number;
}

export interface RotationGhost {
  matrix: number[][];
  x: number;
  y: number;
  color: string;
  age: number;
  duration: number;
}

export interface LaserSweep {
  y: number;
  color: string;
  age: number;
  duration: number;
}

export interface ShockwaveRing {
  cx: number;
  cy: number;
  maxRadius: number;
  color: string;
  lineWidth: number;
  age: number;
  duration: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  age: number;
  duration: number;
  gravity: number;
  drag: number;
  rotation: number;
  vRot: number;
  shape: 'square' | 'shard' | 'spark' | 'confetti';
}

export interface CalloutItem {
  id: number;
  title: string;
  subtitle?: string;
  badge?: string;
  color: string;
  accentColor: string;
  createdAt: number;
}

export interface BoardSpringState {
  offsetX: number;
  offsetY: number;
  velX: number;
  velY: number;
}

export interface BoardVfxState {
  trails: HardDropTrail[];
  lockFlashes: LockFlashCell[];
  rotationGhosts: RotationGhost[];
  lasers: LaserSweep[];
  shockwaves: ShockwaveRing[];
  particles: Particle[];
  spring: BoardSpringState;
  ambientColor: string;
  ambientAlpha: number;
  garbageSurgeAlpha: number;
  demoDangerTimer: number;
  demoFeverTimer: number;
}

export function createBoardVfxState(): BoardVfxState {
  return {
    trails: [],
    lockFlashes: [],
    rotationGhosts: [],
    lasers: [],
    shockwaves: [],
    particles: [],
    spring: { offsetX: 0, offsetY: 0, velX: 0, velY: 0 },
    ambientColor: '#06b6d4',
    ambientAlpha: 0,
    garbageSurgeAlpha: 0,
    demoDangerTimer: 0,
    demoFeverTimer: 0,
  };
}

export interface GarbageBeam {
  startX: number;
  startY: number;
  ctrlX: number;
  ctrlY: number;
  endX: number;
  endY: number;
  color: string;
  targetPlayer: 'p1' | 'ai';
  age: number;
  duration: number;
  trailAccum: number;
}

export interface ArenaBurst {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  age: number;
  duration: number;
}

export interface ArenaVfxState {
  beams: GarbageBeam[];
  particles: ArenaBurst[];
  rings: ShockwaveRing[];
}

export function createArenaVfxState(): ArenaVfxState {
  return {
    beams: [],
    particles: [],
    rings: [],
  };
}

function hexToRgba(hex: string, alpha: number): string {
  if (!hex || hex === 'transparent') return `rgba(255,255,255,${alpha})`;
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(6,182,212,${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

export function emitHardDropVfx(
  state: BoardVfxState,
  matrix: number[][],
  x: number,
  startY: number,
  endY: number,
  color: string,
  blockSize: number,
  enabled: boolean
) {
  if (!enabled) return;
  const dist = Math.max(1, endY - startY);

  // Per-column trails so irregular pieces look razor-sharp
  const cols = matrix[0]?.length ?? 0;
  for (let cx = 0; cx < cols; cx++) {
    let topCell = -1;
    let bottomCell = -1;
    for (let cy = 0; cy < matrix.length; cy++) {
      if (matrix[cy][cx] !== 0) {
        if (topCell === -1) topCell = cy;
        bottomCell = cy;
      }
    }
    if (topCell !== -1) {
      state.trails.push({
        x: x + cx,
        startY: startY + topCell,
        endY: endY + bottomCell + 1,
        widthCols: 1,
        color,
        age: 0,
        duration: Math.min(320, 170 + dist * 8),
      });

      // Landing sparks at bottom of each occupied column
      const impactX = (x + cx + 0.5) * blockSize;
      const impactY = (endY + bottomCell + 1) * blockSize;
      const sparkCount = Math.min(5, 2 + Math.floor(dist / 6));
      for (let i = 0; i < sparkCount; i++) {
        const angle = -Math.PI * (0.12 + Math.random() * 0.76);
        const speed = 55 + Math.random() * 145;
        state.particles.push({
          x: impactX + (Math.random() - 0.5) * blockSize * 0.6,
          y: impactY - 2,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed * 0.85,
          size: 2.5 + Math.random() * 3,
          color: Math.random() > 0.35 ? color : '#ffffff',
          alpha: 1,
          age: 0,
          duration: 280 + Math.random() * 200,
          gravity: 420,
          drag: 0.96,
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 10,
          shape: 'spark',
        });
      }
    }
  }
}

export function applyBoardImpulse(
  state: BoardVfxState,
  impulseX: number,
  impulseY: number,
  enabled: boolean
) {
  if (!enabled) return;
  state.spring.velX += impulseX;
  state.spring.velY += impulseY;
}

export function emitLockFlashVfx(
  state: BoardVfxState,
  matrix: number[][],
  offsetX: number,
  offsetY: number,
  colors: string[],
  enabled: boolean
) {
  if (!enabled) return;
  for (let y = 0; y < matrix.length; y++) {
    for (let x = 0; x < matrix[y].length; x++) {
      const val = matrix[y][x];
      if (val !== 0) {
        state.lockFlashes.push({
          x: offsetX + x,
          y: offsetY + y,
          color: colors[val] || '#ffffff',
          age: 0,
          duration: 240,
        });
      }
    }
  }
}

export function emitRotationGhostVfx(
  state: BoardVfxState,
  matrix: number[][],
  x: number,
  y: number,
  color: string,
  enabled: boolean
) {
  if (!enabled) return;
  state.rotationGhosts.push({
    matrix: matrix.map((row) => [...row]),
    x,
    y,
    color,
    age: 0,
    duration: 180,
  });
}

export function emitLineClearVfx(
  state: BoardVfxState,
  clearedRows: { y: number; blocks: number[] }[],
  colors: string[],
  blockSize: number,
  cols: number,
  isBigClear: boolean,
  enabled: boolean
) {
  if (!enabled || clearedRows.length === 0) return;

  let avgY = 0;
  clearedRows.forEach((row) => {
    avgY += row.y;
    const dominantVal = row.blocks.find((v) => v > 0 && v < 8) || 1;
    const rowColor = colors[dominantVal] || '#38bdf8';

    state.lasers.push({
      y: row.y,
      color: rowColor,
      age: 0,
      duration: 280,
    });

    row.blocks.forEach((val, x) => {
      if (val === 0) return;
      const cellColor = colors[val] || '#94a3b8';
      const cx = (x + 0.5) * blockSize;
      const cy = (row.y + 0.5) * blockSize;
      const shardCount = clearedRows.length >= 4 ? 5 : 4;
      for (let i = 0; i < shardCount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 70 + Math.random() * (isBigClear ? 260 : 180);
        state.particles.push({
          x: cx + (Math.random() - 0.5) * blockSize * 0.5,
          y: cy + (Math.random() - 0.5) * blockSize * 0.5,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 65,
          size: 4 + Math.random() * 5,
          color: Math.random() > 0.2 ? cellColor : '#ffffff',
          alpha: 1,
          age: 0,
          duration: 440 + Math.random() * 260,
          gravity: 560,
          drag: 0.98,
          rotation: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 18,
          shape: i % 2 === 0 ? 'shard' : 'square',
        });
      }
    });
  });

  if (isBigClear || clearedRows.length >= 3) {
    avgY /= clearedRows.length;
    const centerColor = clearedRows.length >= 4 ? '#06b6d4' : '#a855f7';
    state.shockwaves.push({
      cx: (cols * blockSize) / 2,
      cy: (avgY + 0.5) * blockSize,
      maxRadius: blockSize * (clearedRows.length >= 4 ? 7.5 : 5.5),
      color: centerColor,
      lineWidth: clearedRows.length >= 4 ? 5 : 3.5,
      age: 0,
      duration: 420,
    });
  }
}

export function emitConfettiVfx(
  state: BoardVfxState,
  blockSize: number,
  cols: number,
  rows: number,
  enabled: boolean
) {
  if (!enabled) return;
  const palette = ['#06b6d4', '#a855f7', '#eab308', '#22c55e', '#f97316', '#ec4899', '#ffffff'];
  const cx = (cols * blockSize) / 2;
  const cy = (rows * blockSize) * 0.35;
  for (let i = 0; i < 36; i++) {
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.4;
    const speed = 110 + Math.random() * 240;
    state.particles.push({
      x: cx + (Math.random() - 0.5) * 90,
      y: cy + (Math.random() - 0.5) * 40,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 40,
      size: 5 + Math.random() * 4,
      color: palette[i % palette.length],
      alpha: 1,
      age: 0,
      duration: 720 + Math.random() * 380,
      gravity: 340,
      drag: 0.985,
      rotation: Math.random() * Math.PI * 2,
      vRot: (Math.random() - 0.5) * 14,
      shape: 'confetti',
    });
  }
}

export function emitGarbageBeamVfx(
  arena: ArenaVfxState,
  fromRect: DOMRect,
  toRect: DOMRect,
  amount: number,
  targetPlayer: 'p1' | 'ai',
  color: string,
  enabled: boolean
) {
  if (!enabled) return;
  const count = Math.min(6, Math.max(1, Math.ceil(amount / 2)));
  const startX = fromRect.left + fromRect.width / 2;
  const startY = fromRect.top + fromRect.height * 0.45;
  const endX = toRect.left + toRect.width / 2;
  const endY = toRect.top + toRect.height * 0.6;
  const midX = (startX + endX) / 2;
  const arcSign = targetPlayer === 'ai' ? -1 : 1;

  for (let i = 0; i < count; i++) {
    const spread = (i - (count - 1) / 2) * 32;
    arena.beams.push({
      startX: startX + (Math.random() - 0.5) * 40,
      startY: startY + (Math.random() - 0.5) * 50,
      ctrlX: midX + (Math.random() - 0.5) * 40,
      ctrlY: Math.min(startY, endY) - 110 + arcSign * 20 + spread,
      endX,
      endY: endY + (Math.random() - 0.5) * 24,
      color,
      targetPlayer,
      age: -i * 55,
      duration: 420 + i * 25,
      trailAccum: 0,
    });
  }
}

export function updateBoardVfx(state: BoardVfxState, dtMs: number) {
  const dt = Math.min(dtMs, 50) / 1000;

  // Spring physics (stiffness & damping)
  const stiffness = 480;
  const damping = 24;
  const ax = -stiffness * state.spring.offsetX - damping * state.spring.velX;
  const ay = -stiffness * state.spring.offsetY - damping * state.spring.velY;
  state.spring.velX += ax * dt;
  state.spring.velY += ay * dt;
  state.spring.offsetX += state.spring.velX * dt;
  state.spring.offsetY += state.spring.velY * dt;
  if (Math.abs(state.spring.offsetX) < 0.05 && Math.abs(state.spring.velX) < 0.5) {
    state.spring.offsetX = 0;
    state.spring.velX = 0;
  }
  if (Math.abs(state.spring.offsetY) < 0.05 && Math.abs(state.spring.velY) < 0.5) {
    state.spring.offsetY = 0;
    state.spring.velY = 0;
  }

  // Ambient and surge decay
  if (state.ambientAlpha > 0) {
    state.ambientAlpha = Math.max(0, state.ambientAlpha - dt * 1.9);
  }
  if (state.garbageSurgeAlpha > 0) {
    state.garbageSurgeAlpha = Math.max(0, state.garbageSurgeAlpha - dt * 2.2);
  }
  if (state.demoDangerTimer > 0) {
    state.demoDangerTimer = Math.max(0, state.demoDangerTimer - dtMs);
  }
  if (state.demoFeverTimer > 0) {
    state.demoFeverTimer = Math.max(0, state.demoFeverTimer - dtMs);
  }

  for (let i = state.trails.length - 1; i >= 0; i--) {
    state.trails[i].age += dtMs;
    if (state.trails[i].age >= state.trails[i].duration) {
      state.trails.splice(i, 1);
    }
  }

  for (let i = state.lockFlashes.length - 1; i >= 0; i--) {
    state.lockFlashes[i].age += dtMs;
    if (state.lockFlashes[i].age >= state.lockFlashes[i].duration) {
      state.lockFlashes.splice(i, 1);
    }
  }

  for (let i = state.rotationGhosts.length - 1; i >= 0; i--) {
    state.rotationGhosts[i].age += dtMs;
    if (state.rotationGhosts[i].age >= state.rotationGhosts[i].duration) {
      state.rotationGhosts.splice(i, 1);
    }
  }

  for (let i = state.lasers.length - 1; i >= 0; i--) {
    state.lasers[i].age += dtMs;
    if (state.lasers[i].age >= state.lasers[i].duration) {
      state.lasers.splice(i, 1);
    }
  }

  for (let i = state.shockwaves.length - 1; i >= 0; i--) {
    state.shockwaves[i].age += dtMs;
    if (state.shockwaves[i].age >= state.shockwaves[i].duration) {
      state.shockwaves.splice(i, 1);
    }
  }

  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.age += dtMs;
    if (p.age >= p.duration) {
      state.particles.splice(i, 1);
      continue;
    }
    const dragFactor = Math.pow(p.drag, dt * 60);
    p.vx *= dragFactor;
    p.vy = p.vy * dragFactor + p.gravity * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.rotation += p.vRot * dt;
    p.alpha = 1 - Math.pow(p.age / p.duration, 1.5);
  }
}

export function hasActiveBoardVfx(state: BoardVfxState): boolean {
  return (
    state.trails.length > 0 ||
    state.lockFlashes.length > 0 ||
    state.rotationGhosts.length > 0 ||
    state.lasers.length > 0 ||
    state.shockwaves.length > 0 ||
    state.particles.length > 0 ||
    state.ambientAlpha > 0.01 ||
    state.garbageSurgeAlpha > 0.01 ||
    state.demoDangerTimer > 0 ||
    state.demoFeverTimer > 0 ||
    Math.abs(state.spring.offsetX) > 0.05 ||
    Math.abs(state.spring.offsetY) > 0.05 ||
    Math.abs(state.spring.velX) > 0.5 ||
    Math.abs(state.spring.velY) > 0.5
  );
}

export function renderBoardVfxUnderlay(
  ctx: CanvasRenderingContext2D,
  state: BoardVfxState,
  settings: AnimationSettings,
  blockSize: number
) {
  if (settings.hardDropTrails) {
    state.trails.forEach((trail) => {
      const t = trail.age / trail.duration;
      const alpha = (1 - t) * (1 - t);
      const px = trail.x * blockSize;
      const py = trail.startY * blockSize;
      const h = Math.max(blockSize, (trail.endY - trail.startY) * blockSize);

      const grad = ctx.createLinearGradient(px, py, px, py + h);
      grad.addColorStop(0, hexToRgba(trail.color, 0));
      grad.addColorStop(0.55, hexToRgba(trail.color, 0.22 * alpha));
      grad.addColorStop(1, hexToRgba(trail.color, 0.55 * alpha));

      ctx.save();
      ctx.fillStyle = grad;
      const inset = t * 4;
      ctx.fillRect(px + inset, py, Math.max(2, blockSize - inset * 2), h);

      // Crisp bright center filament
      ctx.fillStyle = `rgba(255, 255, 255, ${0.35 * alpha})`;
      ctx.fillRect(px + blockSize * 0.42, py + h * 0.25, blockSize * 0.16, h * 0.75);
      ctx.restore();
    });
  }

  if (settings.pieceLockJuice) {
    state.rotationGhosts.forEach((ghost) => {
      const t = ghost.age / ghost.duration;
      const alpha = (1 - t) * 0.5;
      ctx.save();
      ctx.strokeStyle = hexToRgba(ghost.color, alpha);
      ctx.fillStyle = hexToRgba(ghost.color, alpha * 0.35);
      ctx.lineWidth = 2;
      ghost.matrix.forEach((row, y) => {
        row.forEach((val, x) => {
          if (val !== 0) {
            const gx = (ghost.x + x) * blockSize;
            const gy = (ghost.y + y) * blockSize;
            ctx.fillRect(gx + 1, gy + 1, blockSize - 2, blockSize - 2);
            ctx.strokeRect(gx + 1, gy + 1, blockSize - 2, blockSize - 2);
          }
        });
      });
      ctx.restore();
    });
  }
}

export function renderBoardVfxOverlay(
  ctx: CanvasRenderingContext2D,
  state: BoardVfxState,
  settings: AnimationSettings,
  blockSize: number,
  cols: number
) {
  if (settings.pieceLockJuice) {
    state.lockFlashes.forEach((flash) => {
      const t = flash.age / flash.duration;
      const alpha = Math.pow(1 - t, 1.8);
      const px = flash.x * blockSize;
      const py = flash.y * blockSize;
      const expand = t * 4;
      ctx.save();
      ctx.fillStyle = `rgba(255, 255, 255, ${0.75 * alpha})`;
      ctx.fillRect(px, py, blockSize, blockSize);
      ctx.strokeStyle = hexToRgba(flash.color, 0.9 * alpha);
      ctx.lineWidth = 2;
      ctx.strokeRect(px - expand * 0.5, py - expand * 0.5, blockSize + expand, blockSize + expand);
      ctx.restore();
    });
  }

  if (settings.lineClearShatter) {
    const boardWidth = cols * blockSize;
    state.lasers.forEach((laser) => {
      const t = laser.age / laser.duration;
      const alpha = 1 - t;
      const cy = (laser.y + 0.5) * blockSize;
      const sweepX = Math.min(1, t * 1.65) * boardWidth;
      const beamHeight = blockSize * (0.95 - t * 0.65);

      ctx.save();
      const grad = ctx.createLinearGradient(0, cy - beamHeight / 2, 0, cy + beamHeight / 2);
      grad.addColorStop(0, hexToRgba(laser.color, 0));
      grad.addColorStop(0.5, `rgba(255,255,255,${0.95 * alpha})`);
      grad.addColorStop(1, hexToRgba(laser.color, 0));
      ctx.fillStyle = grad;
      ctx.fillRect(0, cy - beamHeight / 2, sweepX, beamHeight);

      // Sweeping leading spark head
      if (t < 0.7) {
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
        ctx.beginPath();
        ctx.arc(sweepX, cy, blockSize * 0.45 * alpha, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });

    state.shockwaves.forEach((ring) => {
      const t = ring.age / ring.duration;
      const eased = 1 - Math.pow(1 - t, 3);
      const radius = 8 + ring.maxRadius * eased;
      const alpha = (1 - t) * 0.85;
      ctx.save();
      ctx.strokeStyle = hexToRgba(ring.color, alpha);
      ctx.lineWidth = Math.max(1, ring.lineWidth * (1 - t));
      ctx.beginPath();
      ctx.arc(ring.cx, ring.cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.65})`;
      ctx.lineWidth = Math.max(1, ring.lineWidth * 0.4 * (1 - t));
      ctx.beginPath();
      ctx.arc(ring.cx, ring.cy, radius * 0.88, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });
  }

  // Particles: sparks belong to hardDropTrails, shards/square belong to lineClearShatter, confetti belongs to actionCallouts
  state.particles.forEach((p) => {
    if (p.shape === 'spark' && !settings.hardDropTrails) return;
    if ((p.shape === 'shard' || p.shape === 'square') && !settings.lineClearShatter) return;
    if (p.shape === 'confetti' && !settings.actionCallouts) return;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha));
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation);
    ctx.fillStyle = p.color;

    if (p.shape === 'spark') {
      ctx.fillRect(-p.size * 1.4, -p.size * 0.35, p.size * 2.8, p.size * 0.7);
    } else if (p.shape === 'shard') {
      ctx.beginPath();
      ctx.moveTo(-p.size * 0.6, -p.size * 0.4);
      ctx.lineTo(p.size * 0.7, -p.size * 0.2);
      ctx.lineTo(0, p.size * 0.7);
      ctx.closePath();
      ctx.fill();
    } else if (p.shape === 'confetti') {
      ctx.fillRect(-p.size * 0.6, -p.size * 0.3, p.size * 1.2, p.size * 0.6);
    } else {
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
    }
    ctx.restore();
  });
}

export function renderLockDelayPulse(
  ctx: CanvasRenderingContext2D,
  matrix: number[][],
  offsetX: number,
  offsetY: number,
  lockRatio: number,
  blockSize: number,
  enabled: boolean
) {
  if (!enabled || lockRatio <= 0.02) return;
  const pulse = 0.45 + 0.55 * Math.sin(performance.now() * 0.024);
  const alpha = Math.min(0.85, lockRatio * 0.75 * pulse);

  ctx.save();
  ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
  ctx.lineWidth = 2.5;
  matrix.forEach((row, y) => {
    row.forEach((val, x) => {
      if (val !== 0) {
        const px = (offsetX + x) * blockSize;
        const py = (offsetY + y) * blockSize;
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha * 0.28})`;
        ctx.fillRect(px, py, blockSize, blockSize);
        ctx.strokeRect(px + 1, py + 1, blockSize - 2, blockSize - 2);
      }
    });
  });
  ctx.restore();
}

export function updateAndRenderArenaBeams(
  ctx: CanvasRenderingContext2D,
  arena: ArenaVfxState,
  dtMs: number,
  onImpact: (targetPlayer: 'p1' | 'ai') => void
) {
  const dt = Math.min(dtMs, 50) / 1000;

  for (let i = arena.beams.length - 1; i >= 0; i--) {
    const beam = arena.beams[i];
    beam.age += dtMs;
    if (beam.age < 0) continue;

    const t = Math.min(1, beam.age / beam.duration);
    const inv = 1 - t;
    const x = inv * inv * beam.startX + 2 * inv * t * beam.ctrlX + t * t * beam.endX;
    const y = inv * inv * beam.startY + 2 * inv * t * beam.ctrlY + t * t * beam.endY;

    // Emit trail sparks
    beam.trailAccum += dtMs;
    if (beam.trailAccum >= 16) {
      beam.trailAccum = 0;
      arena.particles.push({
        x: x + (Math.random() - 0.5) * 6,
        y: y + (Math.random() - 0.5) * 6,
        vx: (Math.random() - 0.5) * 40,
        vy: (Math.random() - 0.5) * 40,
        size: 3 + Math.random() * 3,
        color: Math.random() > 0.3 ? beam.color : '#ffffff',
        age: 0,
        duration: 240,
      });
    }

    // Draw trailing Bezier ribbon
    const tailT = Math.max(0, t - 0.22);
    const tailInv = 1 - tailT;
    const tailX = tailInv * tailInv * beam.startX + 2 * tailInv * tailT * beam.ctrlX + tailT * tailT * beam.endX;
    const tailY = tailInv * tailInv * beam.startY + 2 * tailInv * tailT * beam.ctrlY + tailT * tailT * beam.endY;

    ctx.save();
    const grad = ctx.createLinearGradient(tailX, tailY, x, y);
    grad.addColorStop(0, hexToRgba(beam.color, 0));
    grad.addColorStop(0.6, hexToRgba(beam.color, 0.85));
    grad.addColorStop(1, '#ffffff');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(x, y);
    ctx.stroke();

    // Glowing head orb
    ctx.fillStyle = hexToRgba(beam.color, 0.45);
    ctx.beginPath();
    ctx.arc(x, y, 13, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (t >= 1) {
      // Impact explosion
      onImpact(beam.targetPlayer);
      arena.rings.push({
        cx: beam.endX,
        cy: beam.endY,
        maxRadius: 48,
        color: beam.color,
        lineWidth: 4,
        age: 0,
        duration: 320,
      });
      for (let p = 0; p < 12; p++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 70 + Math.random() * 170;
        arena.particles.push({
          x: beam.endX,
          y: beam.endY,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          size: 3 + Math.random() * 4,
          color: p % 3 === 0 ? '#ffffff' : beam.color,
          age: 0,
          duration: 320 + Math.random() * 140,
        });
      }
      arena.beams.splice(i, 1);
    }
  }

  for (let i = arena.particles.length - 1; i >= 0; i--) {
    const p = arena.particles[i];
    p.age += dtMs;
    if (p.age >= p.duration) {
      arena.particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.94;
    p.vy *= 0.94;
    const alpha = 1 - p.age / p.duration;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * alpha), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (let i = arena.rings.length - 1; i >= 0; i--) {
    const ring = arena.rings[i];
    ring.age += dtMs;
    if (ring.age >= ring.duration) {
      arena.rings.splice(i, 1);
      continue;
    }
    const t = ring.age / ring.duration;
    const radius = 6 + ring.maxRadius * (1 - Math.pow(1 - t, 3));
    ctx.save();
    ctx.strokeStyle = hexToRgba(ring.color, (1 - t) * 0.85);
    ctx.lineWidth = Math.max(1, ring.lineWidth * (1 - t));
    ctx.beginPath();
    ctx.arc(ring.cx, ring.cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

export function hasActiveArenaVfx(arena: ArenaVfxState): boolean {
  return arena.beams.length > 0 || arena.particles.length > 0 || arena.rings.length > 0;
}
