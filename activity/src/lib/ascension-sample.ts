import type { AscensionFinishResult, AscensionLeaderboard, AscensionMenu, AscensionRunStart } from '../../../src/features/ascension/ascension.types';
import { sampleOwnedSkinIds } from './sample';
import { CHARACTERS, DEFAULT_CHARACTER_ID } from '../../../src/features/ascension/characters';
import { PIXELS_PER_METER } from '../../../src/features/ascension/game/constants';
import { courseById, COURSES } from '../../../src/features/ascension/game/courses';
import { levelFor } from '../../../src/features/ascension/game/level';

const SAMPLE_NAMES = ['Chamois', 'Bouquetin', 'Marmotte', 'Gypaète', 'Edelweiss', 'Lagopède', 'Myrtille', 'Névé', 'Choucas'];
const SAMPLE_BASE_MS: Record<string, number> = { meleze: 62_000, ridge: 128_000, 'dent-du-givre': 214_000 };
const SAMPLE_ME_ID = '0';

let sampleCharacterId: string = DEFAULT_CHARACTER_ID;
const sampleBest = new Map<string, number>([['ridge', 167_330]]);

function sampleTop(courseId: string) {
  const base = SAMPLE_BASE_MS[courseId] ?? 100_000;
  const others = SAMPLE_NAMES.map((displayName, i) => ({
    userId: String(i + 1),
    displayName,
    bestMs: Math.round(base * (1 + i * 0.11 + (i % 3) * 0.02)),
    characterId: CHARACTERS[(i + courseId.length) % CHARACTERS.length].id,
  }));
  const mine = sampleBest.get(courseId);
  const all = mine === undefined ? others : [...others, { userId: SAMPLE_ME_ID, displayName: 'Grimpeur', bestMs: mine, characterId: sampleCharacterId }];
  return all.sort((a, b) => a.bestMs - b.bestMs).map((entry, i) => ({ ...entry, rank: i + 1 }));
}

export function sampleAscensionMenu(): AscensionMenu {
  return {
    ownedSkinIds: sampleOwnedSkinIds(),
    characterId: sampleCharacterId,
    courses: COURSES.map(course => {
      const top = sampleTop(course.id);
      const me = top.find(entry => entry.userId === SAMPLE_ME_ID) ?? null;
      return {
        id: course.id,
        name: course.name,
        tagline: course.tagline,
        difficulty: course.difficulty,
        baseAltitude: course.baseAltitude,
        summitAltitude: course.baseAltitude + Math.round(levelFor(course).height / PIXELS_PER_METER),
        players: top.length,
        bestMs: me?.bestMs ?? null,
        rank: me?.rank ?? null,
      };
    }),
  };
}

export function sampleAscensionLeaderboard(courseId: string): AscensionLeaderboard {
  const course = courseById(courseId) ?? COURSES[0];
  const top = sampleTop(course.id);
  return { course: { id: course.id, name: course.name }, players: top.length, top: top.slice(0, 10), me: top.find(entry => entry.userId === SAMPLE_ME_ID) ?? null };
}

export function setSampleCharacter(characterId: string): void {
  sampleCharacterId = characterId;
}

export function sampleAscensionStart(courseId: string): AscensionRunStart {
  const course = courseById(courseId) ?? COURSES[0];
  return { runId: 'apercu', course: { id: course.id, name: course.name } };
}

export function sampleAscensionFinish(courseId: string, timeMs: number): AscensionFinishResult {
  const previous = sampleBest.get(courseId);
  const improved = previous === undefined || timeMs < previous;
  if (improved) sampleBest.set(courseId, timeMs);
  const top = sampleTop(courseId);
  const me = top.find(entry => entry.userId === SAMPLE_ME_ID)!;
  return { ok: true, timeMs, bestMs: me.bestMs, improved, rank: me.rank, players: top.length };
}
