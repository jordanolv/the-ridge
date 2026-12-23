import type { KickoffCarBody } from '../../../../src/features/kickoff/kickoff.types';

export interface CarShape {
  hull: string;
  canopy: string;
  stripe: string;
  wheels: [number, number][];
}

export const CAR_SHAPES: Record<KickoffCarBody, CarShape> = {
  fleche: {
    hull: 'M50 0 L26 -20 L-38 -24 Q-48 -24 -48 -14 L-48 14 Q-48 24 -38 24 L26 20 Z',
    canopy: 'M14 -11 L-12 -14 L-12 14 L14 11 Q20 0 14 -11 Z',
    stripe: 'M-46 -3 L36 -3 L40 0 L36 3 L-46 3 Z',
    wheels: [[24, -22], [24, 22], [-30, -25], [-30, 25]],
  },
  bloc: {
    hull: 'M42 -26 Q48 -26 48 -20 L48 20 Q48 26 42 26 L-42 26 Q-48 26 -48 20 L-48 -20 Q-48 -26 -42 -26 Z',
    canopy: 'M16 -16 L-14 -16 L-14 16 L16 16 Q20 0 16 -16 Z',
    stripe: 'M-46 -4 L46 -4 L46 4 L-46 4 Z',
    wheels: [[28, -27], [28, 27], [-28, -27], [-28, 27]],
  },
  raie: {
    hull: 'M48 -6 Q44 -30 8 -30 L-42 -28 Q-48 -26 -48 -18 L-48 18 Q-48 26 -42 28 L8 30 Q44 30 48 6 Z',
    canopy: 'M12 -10 L-14 -12 L-14 12 L12 10 Q18 0 12 -10 Z',
    stripe: 'M-46 -18 L30 -22 L30 -16 L-46 -13 Z M-46 18 L30 22 L30 16 L-46 13 Z',
    wheels: [[26, -29], [26, 29], [-30, -28], [-30, 28]],
  },
  chamois: {
    hull: 'M36 -24 Q46 -24 46 -12 L46 12 Q46 24 36 24 L-32 24 Q-44 24 -44 12 L-44 -12 Q-44 -24 -32 -24 Z',
    canopy: 'M18 -14 L-10 -15 L-10 15 L18 14 Q24 0 18 -14 Z',
    stripe: 'M-42 -5 L-26 -5 L-26 5 L-42 5 Z M30 -5 L44 -5 L44 5 L30 5 Z',
    wheels: [[26, -25], [26, 25], [-26, -25], [-26, 25]],
  },
};

export const WHEEL_SIZE: [number, number] = [16, 7];
