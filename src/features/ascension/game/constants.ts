export const STEPS_PER_SECOND = 120;
export const STEP_SECONDS = 1 / STEPS_PER_SECOND;

export const PHYSICS = {
  gravity: 1400,
  maxFall: 900,
  runSpeed: 220,
  groundAccel: 2400,
  airAccel: 1300,
  airDrag: 350,
  jumpVelocity: 560,
  jumpCutVelocity: 260,
  coyoteSeconds: 0.09,
  jumpBufferSeconds: 0.12,
  climbUpSpeed: 110,
  climbDownSpeed: 170,
  wallJumpX: 250,
  wallJumpY: 520,
  wallJumpLockSeconds: 0.16,
} as const;

export const PLAYER_SIZE = { w: 18, h: 30 } as const;

export const STAMINA = {
  max: 100,
  holdDrainPerSecond: 9,
  climbDrainPerSecond: 22,
  windDrainMultiplier: 2,
  wallJumpCost: 14,
  regenPerSecond: 70,
  recoverThreshold: 25,
} as const;

export const HAZARDS = {
  rockWarningSeconds: 0.7,
  rockGravity: 900,
  rockMaxFall: 650,
  rockStunSeconds: 0.55,
  avalancheWarningSeconds: 1.2,
  avalancheSpeed: 760,
  avalancheThickness: 70,
  avalancheStunSeconds: 0.85,
  windWarningSeconds: 0.9,
  windMaxSpeed: 320,
} as const;

export const PIXELS_PER_METER = 2.5;
