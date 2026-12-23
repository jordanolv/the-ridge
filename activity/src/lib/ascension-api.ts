import type { AscensionFinishResult, AscensionLeaderboard, AscensionMenu, AscensionRunStart } from '../../../src/features/ascension/ascension.types';
import {
  sampleAscensionFinish,
  sampleAscensionLeaderboard,
  sampleAscensionMenu,
  sampleAscensionStart,
  setSampleCharacter,
} from './ascension-sample';
import { getJson, postJson } from './http';
import type { Session } from './session';

export async function fetchAscensionMenu(session: Session): Promise<AscensionMenu> {
  if (session.mode === 'preview') return sampleAscensionMenu();
  return getJson<AscensionMenu>('/api/activity/ascension/menu', session.accessToken);
}

export async function saveAscensionCharacter(session: Session, characterId: string): Promise<void> {
  if (session.mode === 'preview') return setSampleCharacter(characterId);
  await postJson('/api/activity/ascension/character', { characterId }, session.accessToken);
}

export async function fetchAscensionLeaderboard(session: Session, courseId: string): Promise<AscensionLeaderboard> {
  if (session.mode === 'preview') return sampleAscensionLeaderboard(courseId);
  return getJson<AscensionLeaderboard>(`/api/activity/ascension/leaderboard?${new URLSearchParams({ course: courseId })}`, session.accessToken);
}

export async function startAscensionRun(session: Session, courseId: string): Promise<AscensionRunStart> {
  if (session.mode === 'preview') return sampleAscensionStart(courseId);
  return postJson<AscensionRunStart>('/api/activity/ascension/start', { courseId }, session.accessToken);
}

export async function finishAscensionRun(session: Session, courseId: string, runId: string, run: { inputs: string; timeMs: number }): Promise<AscensionFinishResult> {
  if (session.mode === 'preview') return sampleAscensionFinish(courseId, run.timeMs);
  return postJson<AscensionFinishResult>('/api/activity/ascension/finish', { runId, inputs: run.inputs }, session.accessToken);
}
