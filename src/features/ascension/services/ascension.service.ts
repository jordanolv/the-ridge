import { LogService } from '../../../shared/logs/logs.service';
import type { AscensionFinishResult, AscensionLeaderboard, AscensionLeaderboardEntry, AscensionRunStart } from '../ascension.types';
import { courseById, CURRENT_COURSE } from '../game/courses';
import { levelForSeed } from '../game/level';
import { AscensionRecordRepository } from '../repositories/ascension-record.repository';
import { RunTickets } from './run-tickets';
import { judgeRun } from './run-verdict';

const LEADERBOARD_SIZE = 10;
const TICKET_TTL_MS = 2 * 60 * 60 * 1000;
const REJECTION_LOG_INTERVAL_MS = 10 * 60 * 1000;

const tickets = new RunTickets(TICKET_TTL_MS);
const lastRejectionLog = new Map<string, number>();

async function logRejection(player: AscensionPlayer, reason: string, now: number): Promise<void> {
  if (now - (lastRejectionLog.get(player.id) ?? 0) < REJECTION_LOG_INTERVAL_MS) return;
  lastRejectionLog.set(player.id, now);
  await LogService.warning(`Course refusée pour <@${player.id}> : ${reason}`, { feature: 'ascension', title: 'Ascension' });
}

/** Les ex aequo partagent la même place, comme le calcule `countFaster`. */
export function rankRecords(records: { userId: string; displayName: string; bestMs?: number }[]): AscensionLeaderboardEntry[] {
  const entries: AscensionLeaderboardEntry[] = [];
  records.forEach((record, i) => {
    const previous = entries[i - 1];
    const rank = previous && previous.bestMs === record.bestMs ? previous.rank : i + 1;
    entries.push({ rank, userId: record.userId, displayName: record.displayName, bestMs: record.bestMs! });
  });
  return entries;
}

export interface AscensionPlayer {
  id: string;
  displayName: string;
}

export class AscensionService {
  static start(player: AscensionPlayer): AscensionRunStart {
    const ticket = tickets.issue(player.id, CURRENT_COURSE.id);
    return { runId: ticket.runId, course: { id: CURRENT_COURSE.id, name: CURRENT_COURSE.name }, seed: CURRENT_COURSE.seed };
  }

  static async finish(player: AscensionPlayer, runId: unknown, inputs: unknown): Promise<AscensionFinishResult> {
    const ticket = typeof runId === 'string' ? tickets.redeem(runId, player.id) : null;
    const course = ticket ? courseById(ticket.courseId) : null;
    if (!ticket || !course) return { ok: false, reason: 'unknown-run' };

    const now = Date.now();
    const verdict = judgeRun(inputs, levelForSeed(course.seed), now - ticket.issuedAt);
    if ('reason' in verdict) {
      await logRejection(player, verdict.reason, now);
      return { ok: false, reason: verdict.reason };
    }

    const { bestMs, improved } = await AscensionRecordRepository.recordFinish(player.id, course.id, player.displayName, verdict.timeMs, new Date(now));
    const [faster, players] = await Promise.all([AscensionRecordRepository.countFaster(course.id, bestMs), AscensionRecordRepository.countRanked(course.id)]);
    return { ok: true, timeMs: verdict.timeMs, bestMs, improved, rank: faster + 1, players };
  }

  static async leaderboard(userId: string): Promise<AscensionLeaderboard> {
    const courseId = CURRENT_COURSE.id;
    const [top, mine, players] = await Promise.all([
      AscensionRecordRepository.top(courseId, LEADERBOARD_SIZE),
      AscensionRecordRepository.find(userId, courseId),
      AscensionRecordRepository.countRanked(courseId),
    ]);

    const entries = rankRecords(top);
    const listed = entries.find(entry => entry.userId === userId) ?? null;
    const me = listed ?? (mine?.bestMs != null ? { rank: (await AscensionRecordRepository.countFaster(courseId, mine.bestMs)) + 1, userId, displayName: mine.displayName, bestMs: mine.bestMs } : null);

    return { course: { id: courseId, name: CURRENT_COURSE.name }, players, top: entries, me };
  }
}
