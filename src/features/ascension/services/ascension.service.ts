import '../../../shared/ascension/ascension-events';
import { BotEventBus } from '../../../shared/events/bot-event-bus';
import { LogService } from '../../../shared/logs/logs.service';
import type {
  AscensionCourseSummary,
  AscensionFinishResult,
  AscensionLeaderboard,
  AscensionLeaderboardEntry,
  AscensionMenu,
  AscensionRunStart,
} from '../ascension.types';
import { skinOwnership } from '../../../shared/ascension/skin-ownership';
import { characterById, DEFAULT_CHARACTER_ID } from '../characters';
import { PIXELS_PER_METER } from '../game/constants';
import { courseById, COURSES, type AscensionCourse } from '../game/courses';
import { levelFor } from '../game/level';
import { AscensionProfileRepository } from '../repositories/ascension-profile.repository';
import { AscensionRecordRepository } from '../repositories/ascension-record.repository';
import { RunSettlements } from './run-settlements';
import { RunTickets, type RunTicket } from './run-tickets';
import { judgeRun } from './run-verdict';

const LEADERBOARD_SIZE = 10;
const TICKET_TTL_MS = 2 * 60 * 60 * 1000;
const SETTLEMENT_KEEP_MS = 15 * 60 * 1000;
const REJECTION_LOG_INTERVAL_MS = 10 * 60 * 1000;

const tickets = new RunTickets(TICKET_TTL_MS);
const settlements = new RunSettlements<AscensionFinishResult>(tickets, SETTLEMENT_KEEP_MS);
const lastRejectionLog = new Map<string, number>();

async function logRejection(player: AscensionPlayer, reason: string, now: number): Promise<void> {
  if (now - (lastRejectionLog.get(player.id) ?? 0) < REJECTION_LOG_INTERVAL_MS) return;
  lastRejectionLog.set(player.id, now);
  await LogService.warning(`Course refusée pour <@${player.id}> : ${reason}`, { feature: 'ascension', title: 'Ascension' });
}

/** Les ex aequo partagent la même place, comme le calcule `countFaster`. */
export function rankRecords(records: { userId: string; displayName: string; bestMs?: number; characterId?: string }[]): AscensionLeaderboardEntry[] {
  const entries: AscensionLeaderboardEntry[] = [];
  records.forEach((record, i) => {
    const previous = entries[i - 1];
    const rank = previous && previous.bestMs === record.bestMs ? previous.rank : i + 1;
    entries.push({ rank, userId: record.userId, displayName: record.displayName, bestMs: record.bestMs!, characterId: record.characterId ?? DEFAULT_CHARACTER_ID });
  });
  return entries;
}

export const summitAltitude = (course: AscensionCourse) => course.baseAltitude + Math.round(levelFor(course).height / PIXELS_PER_METER);

export interface AscensionPlayer {
  id: string;
  displayName: string;
}

async function resolveCharacter(userId: string) {
  const [stored, ownedSkinIds] = await Promise.all([AscensionProfileRepository.characterOf(userId), skinOwnership.ownedIds(userId)]);
  if (stored && stored !== DEFAULT_CHARACTER_ID && !ownedSkinIds.includes(stored)) {
    await AscensionProfileRepository.resetIfEquipped(userId, stored);
    return { characterId: DEFAULT_CHARACTER_ID, ownedSkinIds };
  }
  return { characterId: stored ?? DEFAULT_CHARACTER_ID, ownedSkinIds };
}

export class AscensionService {
  static async menu(player: AscensionPlayer): Promise<AscensionMenu> {
    const [selection, courses] = await Promise.all([resolveCharacter(player.id), Promise.all(COURSES.map(course => this.summary(player.id, course)))]);
    return { ...selection, courses };
  }

  private static async summary(userId: string, course: AscensionCourse): Promise<AscensionCourseSummary> {
    const [mine, players] = await Promise.all([AscensionRecordRepository.find(userId, course), AscensionRecordRepository.countRanked(course)]);
    const bestMs = mine?.bestMs ?? null;
    const rank = bestMs === null ? null : (await AscensionRecordRepository.countFaster(course, bestMs)) + 1;
    return {
      id: course.id,
      name: course.name,
      tagline: course.tagline,
      difficulty: course.difficulty,
      baseAltitude: course.baseAltitude,
      summitAltitude: summitAltitude(course),
      players,
      bestMs,
      rank,
    };
  }

  static async setCharacter(player: AscensionPlayer, characterId: unknown): Promise<'unknown' | 'locked' | 'ok'> {
    const character = characterById(characterId);
    if (!character) return 'unknown';
    const { ownedSkinIds } = await resolveCharacter(player.id);
    if (character.id !== DEFAULT_CHARACTER_ID && !ownedSkinIds.includes(character.id)) return 'locked';
    await AscensionProfileRepository.setCharacter(player.id, character.id);
    return 'ok';
  }

  static start(player: AscensionPlayer, courseId: unknown): AscensionRunStart | null {
    const course = courseById(courseId);
    if (!course) return null;
    const ticket = tickets.issue(player.id, course.id);
    return { runId: ticket.runId, course: { id: course.id, name: course.name } };
  }

  static async finish(player: AscensionPlayer, runId: unknown, inputs: unknown): Promise<AscensionFinishResult> {
    const settled = typeof runId === 'string' ? settlements.settle(runId, player.id, ticket => this.judge(player, ticket, inputs)) : null;
    return settled ?? { ok: false, reason: 'unknown-run' };
  }

  private static async judge(player: AscensionPlayer, ticket: RunTicket, inputs: unknown): Promise<AscensionFinishResult> {
    const course = courseById(ticket.courseId);
    if (!course) return { ok: false, reason: 'unknown-run' };

    const now = Date.now();
    const verdict = judgeRun(inputs, levelFor(course), now - ticket.issuedAt);
    if ('reason' in verdict) {
      await logRejection(player, verdict.reason, now);
      return { ok: false, reason: verdict.reason };
    }

    const [{ characterId: resolvedCharacterId }, previousTop] = await Promise.all([
      resolveCharacter(player.id),
      AscensionRecordRepository.top(course, 1),
    ]);
    const previousLeader = previousTop[0] ?? null;
    const previousLeaderBestMs = previousLeader?.bestMs ?? null;
    const { bestMs, previousBestMs, improved } = await AscensionRecordRepository.recordFinish(
      player.id,
      course,
      player.displayName,
      resolvedCharacterId,
      verdict.timeMs,
      new Date(now),
    );
    const [faster, players] = await Promise.all([AscensionRecordRepository.countFaster(course, bestMs), AscensionRecordRepository.countRanked(course)]);
    const rank = faster + 1;
    const serverRecord = improved && rank === 1 && (previousLeaderBestMs === null || bestMs < previousLeaderBestMs);
    const dethronedUserId = serverRecord && previousLeader && previousLeader.userId !== player.id ? previousLeader.userId : null;
    BotEventBus.emit('ascension:run:finished', {
      courseId: course.id,
      courseName: course.name,
      difficulty: course.difficulty,
      userId: player.id,
      rank,
      improved,
      timeMs: bestMs,
      previousBestMs,
      players,
      characterId: resolvedCharacterId,
      serverRecord,
      previousServerBestMs: serverRecord ? previousLeaderBestMs : null,
      dethronedUserId,
    });
    return { ok: true, timeMs: verdict.timeMs, bestMs, improved, rank, players };
  }

  static async leaderboard(userId: string, courseId: unknown): Promise<AscensionLeaderboard | null> {
    const course = courseById(courseId);
    if (!course) return null;
    const [top, mine, players] = await Promise.all([
      AscensionRecordRepository.top(course, LEADERBOARD_SIZE),
      AscensionRecordRepository.find(userId, course),
      AscensionRecordRepository.countRanked(course),
    ]);

    const entries = rankRecords(top);
    const listed = entries.find(entry => entry.userId === userId) ?? null;
    const me =
      listed ??
      (mine?.bestMs != null
        ? { rank: (await AscensionRecordRepository.countFaster(course, mine.bestMs)) + 1, userId, displayName: mine.displayName, bestMs: mine.bestMs, characterId: mine.characterId ?? DEFAULT_CHARACTER_ID }
        : null);

    return { course: { id: course.id, name: course.name }, players, top: entries, me };
  }
}
