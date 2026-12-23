export const ARENA = {
  halfLength: 52,
  halfWidth: 36,
  corner: 9,
  goalHalfWidth: 9,
  goalHeight: 8,
  goalDepth: 6,
  ceiling: 20,
} as const;

export const GRAVITY = 9;
export const SAMPLE = 0.5;
export const SCAN_STEP = 1 / 30;

export const BALL = {
  radius: 1.5,
  restitution: 0.6,
  bounceGrip: 0.88,
  settleSpeed: 2,
  rollingDecel: 2.6,
  restSpeed: 0.3,
  maxSpeed: 55,
} as const;

export const CAR = {
  halfLength: 2.5,
  centerHeight: 0.7,
  hitboxReach: 2.6,
  contactGap: 2.2,
  maxSpeed: 23,
  minSpeed: 2,
  boostSpeed: 14,
  accel: 15,
  brake: 30,
  softBrake: 16,
  turnRadius: 2.5,
  turnRadiusPerSpeed: 0.42,
  wallGap: 1.4,
  limit: [ARENA.halfLength - 1.4, ARENA.halfWidth - 1.4],
  cornerLimit: (ARENA.halfLength + ARENA.halfWidth - ARENA.corner) / Math.SQRT2 - 1.4,
  jumpSpeed: 7,
  flipSpeed: 4,
  aerialSpeed: 6,
  aerialThrust: 12,
  respawnDelay: 2.2,
} as const;

export const CONTACT_DISTANCE = BALL.radius + CAR.contactGap;
export const TOUCH_DISTANCE = BALL.radius + CAR.hitboxReach;
export const DEMO_DISTANCE = CAR.halfLength * 2 + 0.4;
export const PHYSICS_ENGINE_VERSION = 3;
