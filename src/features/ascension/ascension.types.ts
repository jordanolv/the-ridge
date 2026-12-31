/** Contrat de l'API Ascension, importé tel quel par l'Activity (`activity/`). */

import type { CourseDifficulty } from './game/courses';

export interface AscensionCourseInfo {
  id: string;
  name: string;
}

export interface AscensionCourseSummary extends AscensionCourseInfo {
  tagline: string;
  difficulty: CourseDifficulty;
  baseAltitude: number;
  summitAltitude: number;
  players: number;
  bestMs: number | null;
  rank: number | null;
}

export interface AscensionMenu {
  activeSkin: { id: string; expiresAt: number } | null;
  characterId: string;
  courses: AscensionCourseSummary[];
}

export interface AscensionRunStart {
  runId: string;
  course: AscensionCourseInfo;
}

export type AscensionRejection = 'unknown-run' | 'invalid-run' | 'summit-not-reached' | 'clock-mismatch';

export type AscensionFinishResult =
  | { ok: true; timeMs: number; bestMs: number; improved: boolean; rank: number; players: number }
  | { ok: false; reason: AscensionRejection };

export interface AscensionLeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  bestMs: number;
  characterId: string;
}

export interface AscensionLeaderboard {
  course: AscensionCourseInfo;
  players: number;
  top: AscensionLeaderboardEntry[];
  me: AscensionLeaderboardEntry | null;
}
