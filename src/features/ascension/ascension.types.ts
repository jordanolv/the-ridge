/** Contrat de l'API Ascension, importé tel quel par l'Activity (`activity/`). */

export interface AscensionCourseInfo {
  id: string;
  name: string;
}

export interface AscensionRunStart {
  runId: string;
  course: AscensionCourseInfo;
  seed: number;
}

export type AscensionRejection = 'unknown-run' | 'invalid-time' | 'too-fast' | 'too-slow' | 'clock-mismatch';

export type AscensionFinishResult =
  | { ok: true; timeMs: number; bestMs: number; improved: boolean; rank: number; players: number }
  | { ok: false; reason: AscensionRejection };

export interface AscensionLeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  bestMs: number;
}

export interface AscensionLeaderboard {
  course: AscensionCourseInfo;
  players: number;
  top: AscensionLeaderboardEntry[];
  me: AscensionLeaderboardEntry | null;
}
