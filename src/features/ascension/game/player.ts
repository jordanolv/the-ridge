import { HAZARDS, PHYSICS, PLAYER_SIZE, STAMINA } from './constants';
import { overlaps, type Rect } from './geometry';
import type { Block } from './level';
import { canGrip, drain, freshStamina, stepStamina, type Stamina } from './stamina';

export type Side = -1 | 1;

export interface PlayerInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  jump: boolean;
}

export const NO_INPUT: PlayerInput = { left: false, right: false, up: false, down: false, jump: false };

export interface Player {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: Side;
  mode: 'ground' | 'air' | 'cling';
  clingSide: Side;
  climbing: boolean;
  stamina: Stamina;
  coyote: number;
  jumpBuffer: number;
  jumpHeld: boolean;
  jumpCuttable: boolean;
  wallJumpLock: number;
  stun: number;
  support: Block | null;
}

export interface Surroundings {
  blocks: Block[];
  width: number;
  windAccel: number;
  windy: boolean;
}

export interface Knockback {
  vx: number;
  vy: number;
  stun: number;
}

export function createPlayer(x: number, y: number): Player {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    facing: 1,
    mode: 'ground',
    clingSide: 1,
    climbing: false,
    stamina: freshStamina(),
    coyote: 0,
    jumpBuffer: 0,
    jumpHeld: false,
    jumpCuttable: false,
    wallJumpLock: 0,
    stun: 0,
    support: null,
  };
}

export const playerBox = (p: Player): Rect => ({ x: p.x, y: p.y, w: PLAYER_SIZE.w, h: PLAYER_SIZE.h });

const firstOverlap = (box: Rect, blocks: Block[]) => blocks.find(block => overlaps(box, block)) ?? null;

/** La prise se fait avec le bas du corps : quand il dépasse le haut de la paroi, le grimpeur se hisse. */
export function wallAt(p: Player, side: Side, blocks: Block[]): Block | null {
  const top = p.y + PLAYER_SIZE.h * 0.35;
  const probe = { x: side === 1 ? p.x + PLAYER_SIZE.w : p.x - 1, y: top, w: 1, h: p.y + PLAYER_SIZE.h - 2 - top };
  return firstOverlap(probe, blocks);
}

const supportUnder = (p: Player, blocks: Block[]) => firstOverlap({ x: p.x, y: p.y + PLAYER_SIZE.h, w: PLAYER_SIZE.w, h: 1 }, blocks);

function moveX(p: Player, dx: number, s: Surroundings): void {
  p.x += dx;
  const hit = firstOverlap(playerBox(p), s.blocks);
  if (hit) {
    p.x = dx > 0 ? hit.x - PLAYER_SIZE.w : hit.x + hit.w;
    p.vx = 0;
  }
  if (p.x < 0 || p.x > s.width - PLAYER_SIZE.w) {
    p.x = Math.min(Math.max(p.x, 0), s.width - PLAYER_SIZE.w);
    p.vx = 0;
  }
}

function moveY(p: Player, dy: number, s: Surroundings): Block | null {
  p.y += dy;
  const hit = firstOverlap(playerBox(p), s.blocks);
  if (!hit) return null;
  p.y = dy > 0 ? hit.y - PLAYER_SIZE.h : hit.y + hit.h;
  p.vy = 0;
  return dy > 0 ? hit : null;
}

function approach(value: number, target: number, step: number): number {
  return value < target ? Math.min(target, value + step) : Math.max(target, value - step);
}

function release(p: Player): void {
  p.mode = 'air';
  p.climbing = false;
}

function wallJump(p: Player): void {
  p.vx = -p.clingSide * PHYSICS.wallJumpX;
  p.vy = -PHYSICS.wallJumpY;
  p.facing = (-p.clingSide) as Side;
  p.stamina = drain(p.stamina, STAMINA.wallJumpCost);
  p.wallJumpLock = PHYSICS.wallJumpLockSeconds;
  p.jumpBuffer = 0;
  p.jumpCuttable = false;
  release(p);
}

/** Le haut du corps a dépassé la paroi : on pose le grimpeur sur le dessus, s'il y a la place. */
function mantle(p: Player, wall: Block, s: Surroundings): void {
  const x = p.clingSide === 1 ? wall.x + 2 : wall.x + wall.w - PLAYER_SIZE.w - 2;
  const spot = { x, y: wall.y - PLAYER_SIZE.h, w: PLAYER_SIZE.w, h: PLAYER_SIZE.h };
  if (firstOverlap(spot, s.blocks)) return;
  p.x = spot.x;
  p.y = spot.y;
  p.vx = 0;
  p.vy = 0;
  p.mode = 'ground';
  p.support = wall;
}

function stepCling(p: Player, input: PlayerInput, dir: number, s: Surroundings, dt: number): void {
  if (p.stun > 0 || !canGrip(p.stamina)) return release(p);
  if (p.jumpBuffer > 0) return wallJump(p);
  if (dir === -p.clingSide) return release(p);

  p.climbing = input.up && !input.down;
  p.vx = 0;
  p.vy = p.climbing ? -PHYSICS.climbUpSpeed : input.down ? PHYSICS.climbDownSpeed : 0;
  p.stamina = stepStamina(p.stamina, p.climbing ? 'climb' : 'hold', dt, s.windy);

  const held = wallAt(p, p.clingSide, s.blocks);
  const landed = moveY(p, p.vy * dt, s);
  if (landed) {
    p.mode = 'ground';
    p.climbing = false;
    p.support = landed;
    return;
  }
  if (!wallAt(p, p.clingSide, s.blocks)) {
    const climbedOver = p.climbing && held;
    release(p);
    if (climbedOver) mantle(p, held, s);
    return;
  }
  if (!canGrip(p.stamina)) release(p);
}

function stepFree(p: Player, input: PlayerInput, dir: number, s: Surroundings, dt: number): void {
  const stunned = p.stun > 0;
  const grounded = p.mode === 'ground';

  if (p.wallJumpLock <= 0) {
    const target = stunned ? 0 : dir * PHYSICS.runSpeed;
    const accel = grounded ? PHYSICS.groundAccel : dir === 0 ? PHYSICS.airDrag : PHYSICS.airAccel;
    p.vx = approach(p.vx, target, accel * dt);
  }
  if (s.windAccel !== 0) {
    p.vx = Math.max(-HAZARDS.windMaxSpeed, Math.min(HAZARDS.windMaxSpeed, p.vx + s.windAccel * dt));
  }

  p.vy = Math.min(PHYSICS.maxFall, p.vy + PHYSICS.gravity * dt);

  if (!stunned && p.jumpBuffer > 0 && (grounded || p.coyote > 0)) {
    p.vy = -PHYSICS.jumpVelocity;
    p.jumpBuffer = 0;
    p.coyote = 0;
    p.jumpCuttable = true;
  }
  if (p.jumpCuttable && !input.jump && p.vy < -PHYSICS.jumpCutVelocity) {
    p.vy = -PHYSICS.jumpCutVelocity;
    p.jumpCuttable = false;
  }
  if (p.vy >= 0) p.jumpCuttable = false;

  moveX(p, p.vx * dt, s);
  const landed = moveY(p, p.vy * dt, s);
  const support = landed ?? (p.vy >= 0 ? supportUnder(p, s.blocks) : null);

  if (support) {
    p.mode = 'ground';
    p.support = support;
    p.stamina = stepStamina(p.stamina, 'rest', dt);
  } else {
    if (grounded) p.coyote = PHYSICS.coyoteSeconds;
    p.mode = 'air';
    p.support = null;
  }

  const wantsGrip = dir !== 0 && !stunned && p.wallJumpLock <= 0 && canGrip(p.stamina) && (p.mode === 'air' || input.up);
  if (wantsGrip && wallAt(p, dir as Side, s.blocks)) {
    p.mode = 'cling';
    p.clingSide = dir as Side;
    p.facing = dir as Side;
    p.vx = 0;
    p.vy = 0;
    p.support = null;
    p.jumpCuttable = false;
  }
}

/** Avance le grimpeur d'un pas fixe ; mute `p` pour éviter d'allouer 120 objets par seconde. */
export function stepPlayer(p: Player, input: PlayerInput, s: Surroundings, dt: number): void {
  p.stun = Math.max(0, p.stun - dt);
  p.wallJumpLock = Math.max(0, p.wallJumpLock - dt);
  p.coyote = Math.max(0, p.coyote - dt);
  p.jumpBuffer = Math.max(0, p.jumpBuffer - dt);
  if (input.jump && !p.jumpHeld) p.jumpBuffer = PHYSICS.jumpBufferSeconds;
  p.jumpHeld = input.jump;

  const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (dir !== 0 && p.stun === 0 && p.mode !== 'cling') p.facing = dir as Side;

  if (p.mode === 'cling') stepCling(p, input, dir, s, dt);
  if (p.mode !== 'cling') stepFree(p, input, dir, s, dt);
}

export function knockBack(p: Player, hit: Knockback): void {
  release(p);
  p.vx = hit.vx;
  p.vy = hit.vy;
  p.stun = hit.stun;
  p.coyote = 0;
  p.jumpBuffer = 0;
  p.support = null;
}
