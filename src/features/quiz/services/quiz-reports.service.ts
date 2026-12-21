import {
  QUIZ_REPORT_REASON_MAX,
  type QuizCatchUpPlan,
  type QuizCatchUpSummary,
  type QuizParticipationRecord,
  type QuizQuestionSnapshot,
  type QuizReportActionResult,
  type QuizReportOutcome,
  type QuizQuestionModerationView,
  type QuizQuestionOverrideRecord,
  type QuizReportRecord,
  type QuizSessionQuestion,
  type QuizReportsAdminView,
} from '../quiz-reports.types';
import type { QuizReportsDeps } from './quiz-reports.ports';
import { toParisDayYMD } from '../../../shared/time/day-split';
import { restoreQuizStreak, shiftDateKey } from './quiz-streak-restore';

const BASE_PACKS = 2;
const FIRST_BONUS = 1;
const STREAK_BONUS_EVERY = 5;
const STATS_WRITE_ATTEMPTS = 3;

export interface ReportedQuestion {
  sessionId: string;
  dateKey: string;
  questionId: string;
  snapshot: QuizQuestionSnapshot;
}

export interface QuizReportsOptions {
  revealHour: number;
}

export const catchUpReceipt = (participation: Pick<QuizParticipationRecord, 'sessionId' | 'userId'>) =>
  `quiz-catchup:${participation.sessionId}:${participation.userId}`;

export function normalizeReason(raw: string | null | undefined): string | null {
  const reason = (raw ?? '').trim().slice(0, QUIZ_REPORT_REASON_MAX);
  return reason || null;
}

function countTiers(tiers: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const tier of tiers) counts[tier] = (counts[tier] ?? 0) + 1;
  return counts;
}

const latestFirst = (a: QuizReportRecord, b: QuizReportRecord) => b.createdAt.getTime() - a.createdAt.getTime();

const RECENT_SESSIONS = 3;

const userQueues = new Map<string, Promise<unknown>>();

// Bot et serveur web de l'Admin partagent le processus : une file en mémoire suffit à sérialiser un joueur.
async function serializedFor<T>(userId: string, task: () => Promise<T>): Promise<T> {
  const run = (userQueues.get(userId) ?? Promise.resolve()).catch(() => {}).then(task);
  const tail = run.catch(() => {});
  userQueues.set(userId, tail);
  try {
    return await run;
  } finally {
    if (userQueues.get(userId) === tail) userQueues.delete(userId);
  }
}

const isStreakMilestone = (previousStreak: number | null) =>
  previousStreak !== null && (previousStreak + 1) % STREAK_BONUS_EVERY === 0;

const isCredited = (record: QuizParticipationRecord) => record.isCorrect || Boolean(record.catchUp?.completedAt);

/**
 * Série d'avant la session, reconstruite jour par jour : une veille créditée (bonne réponse ou rattrapage)
 * prolonge la chaîne, une veille ratée la coupe, et sans veille archivée on garde le `previousStreak` noté
 * à la réponse. L'ordre des corrections ne change donc pas le résultat.
 */
function previousStreakIn(byDay: ReadonlyMap<string, QuizParticipationRecord>, record: QuizParticipationRecord): number | null {
  const eve = byDay.get(shiftDateKey(record.dateKey, -1));
  if (!eve) return record.previousStreak;
  return isCredited(eve) ? (previousStreakIn(byDay, eve) ?? 0) + 1 : 0;
}
const NOT_FOUND = { ok: false, status: 404, error: 'Question introuvable : ni signalement ouvert, ni quiz récent.' } as const;

export const snapshotOf = (question: QuizSessionQuestion): QuizQuestionSnapshot => ({
  question: question.question,
  choices: question.choices,
  answer: question.answer,
  theme: question.theme ?? null,
  subtheme: question.subtheme ?? null,
});

interface ModerationTarget {
  reports: QuizReportRecord[];
  choices: string[];
  sessionIds: string[];
}

export class QuizReportsService {
  constructor(private readonly deps: QuizReportsDeps, private readonly options: QuizReportsOptions) {}

  alreadyReported(guildId: string, sessionId: string, questionId: string, reporterId: string): Promise<boolean> {
    return this.deps.reports.exists(guildId, sessionId, questionId, reporterId);
  }

  async report(guildId: string, question: ReportedQuestion, reporterId: string, reason: string | null): Promise<'created' | 'duplicate'> {
    const override = await this.deps.overrides.find(question.questionId);
    const corrected = override?.correctChoiceText ? question.snapshot.choices.indexOf(override.correctChoiceText) : -1;
    const snapshot = corrected === -1 ? question.snapshot : { ...question.snapshot, answer: corrected };
    const outcome = await this.deps.reports.create({
      guildId,
      sessionId: question.sessionId,
      dateKey: question.dateKey,
      questionId: question.questionId,
      snapshot,
      reporterId,
      reason: normalizeReason(reason),
      createdAt: this.deps.now(),
    });
    if (outcome === 'created') {
      await this.deps.log(`<@${reporterId}> a signalé la question \`${question.questionId}\` du quiz du ${question.dateKey}`);
    }
    return outcome;
  }

  async view(guildId: string): Promise<QuizReportsAdminView> {
    const [open, sessions, activeSessionId, overrides] = await Promise.all([
      this.deps.reports.open(guildId),
      this.deps.sessions.recent(RECENT_SESSIONS),
      this.deps.sessions.activeSessionId(),
      this.deps.overrides.all(),
    ]);
    const overrideOf = (questionId: string) => overrides.find(o => o.questionId === questionId) ?? null;
    const openByQuestion = new Map<string, QuizReportRecord[]>();
    for (const report of open) openByQuestion.set(report.questionId, [...(openByQuestion.get(report.questionId) ?? []), report]);

    const groups = await Promise.all(
      [...openByQuestion.values()].map(async reports => {
        const sorted = reports.sort(latestFirst);
        const latest = sorted[0]!;
        const sessionIds = [...new Set(sorted.map(report => report.sessionId))];
        const moderation = await this.moderation(latest.questionId, latest.snapshot, sessionIds, overrideOf(latest.questionId), sorted.length);
        return {
          ...moderation,
          reportCount: sorted.length,
          reports: sorted.map(report => ({
            reporterId: report.reporterId,
            reporterName: this.deps.memberName(report.reporterId) ?? report.reporterId,
            reason: report.reason,
            dateKey: report.dateKey,
            createdAt: report.createdAt.toISOString(),
          })),
          sessions: [...new Set(sorted.map(report => report.dateKey))].sort(),
        };
      }),
    );
    groups.sort((a, b) => b.reportCount - a.reportCount || b.reports[0]!.createdAt.localeCompare(a.reports[0]!.createdAt));

    const recent = await Promise.all(
      sessions.map(async session => ({
        sessionId: session.sessionId,
        dateKey: session.dateKey,
        active: session.sessionId === activeSessionId,
        questions: await Promise.all(
          session.questions.map(question =>
            this.moderation(
              question.id,
              snapshotOf(question),
              [session.sessionId],
              overrideOf(question.id),
              openByQuestion.get(question.id)?.length ?? 0,
            ),
          ),
        ),
      })),
    );
    return { openCount: open.length, groups, sessions: recent };
  }

  private async moderation(
    questionId: string,
    snapshot: QuizQuestionSnapshot,
    sessionIds: string[],
    override: QuizQuestionOverrideRecord | null,
    openReports: number,
  ): Promise<QuizQuestionModerationView> {
    const participations = await this.deps.participations.forQuestion(sessionIds, questionId);
    const corrected = override?.correctChoiceText ? snapshot.choices.indexOf(override.correctChoiceText) : -1;
    return {
      questionId,
      theme: snapshot.theme,
      subtheme: snapshot.subtheme,
      question: snapshot.question,
      choices: snapshot.choices,
      answer: corrected === -1 ? snapshot.answer : corrected,
      votes: participations.length ? snapshot.choices.map(choice => participations.filter(p => p.choiceText === choice).length) : null,
      disabled: override?.disabled === true,
      corrected: corrected !== -1,
      openReports,
    };
  }

  /** Question visée par une action : ses signalements ouverts et, si l'Admin la prend dans un quiz récent, sa session. */
  private async target(guildId: string, questionId: string, sessionId: unknown): Promise<ModerationTarget | null> {
    const reports = (await this.deps.reports.open(guildId)).filter(report => report.questionId === questionId).sort(latestFirst);
    const session = typeof sessionId === 'string' && sessionId ? await this.deps.sessions.find(sessionId) : null;
    const question = session?.questions.find(q => q.id === questionId);
    if (typeof sessionId === 'string' && sessionId && !question) return null;
    if (!reports.length && !question) return null;
    return {
      reports,
      choices: question?.choices ?? reports[0]!.snapshot.choices,
      sessionIds: [...new Set([...reports.map(report => report.sessionId), ...(session && question ? [session.sessionId] : [])])],
    };
  }

  async correct(
    guildId: string,
    questionId: string,
    choice: unknown,
    catchUp: boolean,
    actorId: string,
    sessionId?: unknown,
  ): Promise<QuizReportOutcome> {
    const target = await this.target(guildId, questionId, sessionId);
    if (!target) return NOT_FOUND;
    if (typeof choice !== 'string' || !target.choices.includes(choice)) {
      return { ok: false, status: 400, error: 'Choisis la nouvelle bonne réponse parmi les options de la question.' };
    }

    await this.deps.overrides.setCorrectChoice(questionId, choice, actorId);
    await this.deps.snapshots.applyCorrection(questionId, choice);

    const summary = catchUp ? await this.catchUp(target.sessionIds, questionId, choice) : null;
    if (summary?.failed) {
      return {
        ok: false,
        status: 502,
        error: `Bonne réponse corrigée, mais ${summary.failed} rattrapage(s) ont échoué : relance « Corriger » pour les reprendre, rien ne sera versé deux fois.`,
      };
    }

    const closed = await this.deps.reports.close(guildId, questionId, 'corrected', actorId, this.deps.now());
    await this.deps.log(
      `<@${actorId}> a corrigé la bonne réponse de \`${questionId}\` en « ${choice} »` +
        (summary ? ` — ${summary.credited} joueur(s) crédité(s), ${summary.streaksRestored} série(s) restaurée(s)` : ''),
    );
    return { ok: true, data: { action: 'corrected', closed, catchUp: summary, view: await this.view(guildId) } };
  }

  async disable(guildId: string, questionId: string, actorId: string, sessionId?: unknown): Promise<QuizReportOutcome> {
    if (!(await this.target(guildId, questionId, sessionId))) return NOT_FOUND;
    await this.deps.overrides.disable(questionId, actorId);
    const closed = await this.deps.reports.close(guildId, questionId, 'disabled', actorId, this.deps.now());
    await this.deps.log(`<@${actorId}> a désactivé la question \`${questionId}\` du quiz`);
    return { ok: true, data: { action: 'disabled', closed, catchUp: null, view: await this.view(guildId) } };
  }

  async ignore(guildId: string, questionId: string, actorId: string): Promise<QuizReportOutcome> {
    const target = await this.target(guildId, questionId, null);
    if (!target?.reports.length) return { ok: false, status: 404, error: 'Aucun signalement ouvert pour cette question.' };
    const closed = await this.deps.reports.close(guildId, questionId, 'ignored', actorId, this.deps.now());
    await this.deps.log(`<@${actorId}> a ignoré ${closed} signalement(s) de la question \`${questionId}\``);
    return { ok: true, data: { action: 'ignored', closed, catchUp: null, view: await this.view(guildId) } };
  }

  /** Crédite chaque joueur des sessions qui avait choisi `choiceText` sans avoir été crédité ; rejouable sans double versement. */
  async catchUp(sessionIds: string[], questionId: string, choiceText: string): Promise<QuizCatchUpSummary> {
    const participations = await this.deps.participations.forQuestion(sessionIds, questionId);
    const candidates = participations
      .filter(p => !p.isCorrect && p.choiceText === choiceText)
      .sort((a, b) => a.answeredAt.getTime() - b.answeredAt.getTime());
    const summary: QuizCatchUpSummary = { participants: candidates.length, credited: 0, streaksRestored: 0, alreadyCredited: 0, failed: 0 };
    const firstTaken = new Set(participations.filter(p => p.catchUp?.first).map(p => p.sessionId));

    for (const participation of candidates) {
      try {
        const outcome = await serializedFor(participation.userId, () => this.catchUpOne(participation, choiceText, !firstTaken.has(participation.sessionId)));
        if (outcome.first) firstTaken.add(participation.sessionId);
        if (outcome.kind === 'already') summary.alreadyCredited++;
        else {
          summary.credited++;
          if (outcome.restored) summary.streaksRestored++;
        }
      } catch (error) {
        summary.failed++;
        await this.deps.log(`Rattrapage du quiz en échec pour <@${participation.userId}> (${participation.dateKey}) : ${(error as Error).message}`, 'warning');
      }
    }
    return summary;
  }

  private async catchUpOne(
    participation: QuizParticipationRecord,
    choiceText: string,
    first: boolean,
  ): Promise<{ kind: 'already' | 'credited'; first: boolean; restored: boolean }> {
    const previousStreak = await this.effectivePreviousStreak(participation);
    const plan = await this.deps.participations.planCatchUp(participation.id, this.plan(previousStreak, choiceText, first));
    if (!plan) throw new Error('participation introuvable');
    if (plan.completedAt) {
      await this.reconcileMilestones(participation.userId);
      return { kind: 'already', first: plan.first, restored: false };
    }
    const receipt = catchUpReceipt(participation);
    await this.deps.rewards.credit(participation.userId, receipt, countTiers(plan.tiers));
    const restored = await this.restoreStats(participation, previousStreak, receipt);
    await this.deps.participations.completeCatchUp(participation.id, this.deps.now(), restored);
    await this.reconcileMilestones(participation.userId);
    await this.deps.log(
      `<@${participation.userId}> rattrapé sur le quiz du ${participation.dateKey} : **${plan.tiers.length} expédition(s)**${restored ? ', série 🔥 restaurée' : ''}`,
    );
    return { kind: 'credited', first: plan.first, restored };
  }

  private async historyByDay(userId: string): Promise<Map<string, QuizParticipationRecord>> {
    return new Map((await this.deps.participations.history(userId)).map(p => [p.dateKey, p]));
  }

  private async effectivePreviousStreak(participation: QuizParticipationRecord): Promise<number | null> {
    return previousStreakIn(await this.historyByDay(participation.userId), participation);
  }

  /**
   * Verse l'expédition de palier d'un jour crédité (bonne réponse d'origine ou rattrapage) quand un
   * rattrapage d'une veille l'a rendue due après coup, comme si la correction avait précédé la réponse.
   */
  private async reconcileMilestones(userId: string): Promise<void> {
    const byDay = await this.historyByDay(userId);
    for (const record of byDay.values()) {
      if (!isCredited(record) || record.milestoneCompletedAt) continue;
      const alreadyPaid = record.isCorrect ? isStreakMilestone(record.previousStreak) : record.catchUp!.streakBonus;
      if (alreadyPaid || !isStreakMilestone(previousStreakIn(byDay, record))) continue;
      const tiers = record.milestoneTiers ?? (await this.deps.participations.planBonus(record.id, [this.deps.rewards.rollTier()]));
      if (!tiers) continue;
      await this.deps.rewards.credit(userId, `quiz-palier:${record.sessionId}:${userId}`, countTiers(tiers));
      await this.deps.participations.completeBonus(record.id, this.deps.now());
      await this.deps.log(`<@${userId}> reçoit l'expédition de palier de série du quiz du ${record.dateKey} après un rattrapage`);
    }
  }

  private plan(previousStreak: number | null, choiceText: string, first: boolean): QuizCatchUpPlan {
    const streakBonus = isStreakMilestone(previousStreak);
    const packs = BASE_PACKS + (first ? FIRST_BONUS : 0) + (streakBonus ? 1 : 0);
    return {
      choiceText,
      first,
      tiers: Array.from({ length: packs }, () => this.deps.rewards.rollTier()),
      plannedAt: this.deps.now(),
      completedAt: null,
      streakRestored: false,
      streakBonus,
    };
  }

  private async restoreStats(participation: QuizParticipationRecord, previousStreak: number | null, receipt: string): Promise<boolean> {
    const lastGlobalReset = await this.deps.snapshots.weeklyResetAt();
    for (let attempt = 0; attempt < STATS_WRITE_ATTEMPTS; attempt++) {
      const current = await this.deps.players.get(participation.userId);
      if (!current) return false;
      const answeredLater =
        (current.lastAnsweredAt !== null && toParisDayYMD(current.lastAnsweredAt) > participation.dateKey) ||
        (await this.deps.participations.answeredAfter(participation.userId, participation.dateKey));
      const { update, restored } = restoreQuizStreak({
        dateKey: participation.dateKey,
        answeredAt: participation.answeredAt,
        previousStreak,
        current,
        answeredLater,
        now: this.deps.now(),
        revealHour: this.options.revealHour,
        weeklyResetAt: current.weeklyResetAt ?? lastGlobalReset,
      });
      const outcome = await this.deps.players.applyCatchUp(participation.userId, receipt, current, update);
      if (outcome === 'applied') return restored;
      if (outcome === 'already' || outcome === 'missing') return false;
    }
    throw new Error('série modifiée pendant le rattrapage, réessaie');
  }
}
