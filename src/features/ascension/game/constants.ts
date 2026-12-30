export const STEPS_PER_SECOND = 120;
export const STEP_SECONDS = 1 / STEPS_PER_SECOND;

/** Pixels de jeu par mètre affiché : l'altitude du HUD en découle. */
export const PIXELS_PER_METER = 2.6;

export const WALL_WIDTH = 420;
export const WALL_MARGIN = 14;

export const REACH = {
  radius: 80,
  /** cos² de l'ouverture du cône : une prise doit être dans la direction visée à ±52° près. */
  coneCos2: 0.38,
  /** Debout sur une vire, les mains partent de cette hauteur au-dessus des pieds. */
  standingHands: 44,
  moveBaseSteps: 30,
  moveStepsPerPx2: 1 / 160,
  ledgeSlack: 10,
  /** Une prise plus basse que la main de plus de ça ne s'allume pas : on ne désescalade pas. */
  below: 24,
  /** Une prise attrapée depuis une vire doit être au moins à cette hauteur au-dessus des pieds. */
  aboveFeet: 8,
} as const;

export const JETE = {
  radius: 136,
  steps: 40,
} as const;

export const WALK_SPEED = 96;

/**
 * Mauvaise touche : on glisse sans lâcher, la main ne répond plus pendant `steps` pas et le chrono
 * prend `penaltySteps`, jusqu'à `penaltyStepsAtTop` de plus au sommet et `gustPenaltySteps` de plus
 * dans une rafale.
 */
export const SLIP = {
  steps: 36,
  penaltySteps: 120,
  penaltyStepsAtTop: 36,
  gustPenaltySteps: 60,
} as const;

/**
 * Une bonne touche enchaînée dans la fenêtre fait monter le combo ; chaque palier de `tierSize`
 * retire `bonusSteps` pas au chrono à chaque prise. La fenêtre se resserre avec l'altitude.
 */
export const COMBO = {
  windowSteps: 120,
  windowStepsAtTop: 54,
  tierSize: 5,
  maxTier: 4,
  bonusSteps: 6,
  /** Une touche frappée dans la fin d'un mouvement est gardée et jouée à l'arrivée. */
  bufferSteps: 12,
} as const;

export type HoldKind = 'jug' | 'crimp' | 'sloper' | 'ice';

export const WIND = {
  periodSteps: 8 * STEPS_PER_SECOND,
  warningSteps: 1 * STEPS_PER_SECOND,
  gustSteps: 3 * STEPS_PER_SECOND,
  /** Fraction de la hauteur au-dessus de laquelle le vent souffle. */
  fromHeight: 0.45,
} as const;
