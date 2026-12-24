export type CourseDifficulty = 'facile' | 'moyen' | 'difficile';

export interface CourseShape {
  height: number;
  pitch: readonly [number, number];
  spacing: readonly [number, number];
  overhang: number;
  chimney: number;
  gap: number;
  traverse: number;
  extraHolds: number;
}

export interface AscensionCourse {
  id: string;
  name: string;
  tagline: string;
  difficulty: CourseDifficulty;
  seed: number;
  baseAltitude: number;
  shape: CourseShape;
}

export const COURSES: readonly AscensionCourse[] = [
  {
    id: 'meleze',
    name: 'Le Mélèze',
    tagline: 'Une face douce au-dessus des forêts, pour apprendre à lire les prises.',
    difficulty: 'facile',
    seed: 322078,
    baseAltitude: 1180,
    shape: { height: 3600, pitch: [420, 560], spacing: [40, 54], overhang: 0.08, chimney: 0.18, gap: 0.12, traverse: 0.18, extraHolds: 0.7 },
  },
  {
    id: 'ridge',
    name: 'Le Ridge',
    tagline: "La voie maison : cheminées, surplombs et une arête balayée par le vent.",
    difficulty: 'moyen',
    seed: 20292899,
    baseAltitude: 1520,
    shape: { height: 6200, pitch: [460, 620], spacing: [44, 60], overhang: 0.22, chimney: 0.2, gap: 0.14, traverse: 0.18, extraHolds: 0.6 },
  },
  {
    id: 'dent-du-givre',
    name: 'La Dent du Givre',
    tagline: 'Longue, raide et glacée. Chaque glissade se paie jusqu’au sommet.',
    difficulty: 'difficile',
    seed: 124527,
    baseAltitude: 2140,
    shape: { height: 9000, pitch: [520, 680], spacing: [48, 64], overhang: 0.3, chimney: 0.16, gap: 0.26, traverse: 0.16, extraHolds: 0.35 },
  },
];

export const DEFAULT_COURSE = COURSES[1];

/**
 * À monter quand le moteur change au point que les temps ne se comparent plus : les records d'avant
 * restent en base mais sortent de tous les classements, Refuge compris. La version 1 rangeait les
 * records sous l'id seul.
 */
export const RANKING_VERSION = 2;

export const rankingKey = (course: AscensionCourse) => `${course.id}@v${RANKING_VERSION}`;

export const courseById = (id: unknown) => COURSES.find(course => course.id === id) ?? null;
