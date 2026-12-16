import { ChallengeConfig, ChallengeDeps, ChallengeRecord, MessageView, ProofRecord } from '../challenge.types';
import { DEFAULT_CONFIG, parseConfig } from './challenge-config';
import { mutateChallenge, newDraft, toMutable } from './challenge-record';
import { applySettingsEdit, describeSettingsChanges, settingsEditErrors } from './challenge-edit';
import { findPayout, listPayouts, withPayoutReward } from './challenge-payouts';
import { awardMilestones } from './milestone.rules';
import { planSummary, renderHeader, renderProofCard, renderRecap } from './challenge-views';
import { addDays, applyValidation, finalPlan, memberTotals, parisDay, reviewQueue } from './relay.rules';
import { ChallengeReviewService } from './challenge-review.service';
import { ChallengePublicationService } from './challenge-publication.service';
import { ChallengeDailyService } from './challenge-daily.service';
import { ChallengeThreadGuardService } from './challenge-thread-guard.service';

export type AdminResult<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

const fail = (status: number, error: string): AdminResult<never> => ({ ok: false, status, error });

export interface ChallengePreview {
  header: MessageView;
  proofCard: MessageView;
  recap: MessageView;
  finalRecap: MessageView | null;
  milestoneRecap: MessageView | null;
  plan: string;
}

export class ChallengeAdminService {
  constructor(
    private readonly deps: ChallengeDeps,
    private readonly review: ChallengeReviewService,
    private readonly publication: ChallengePublicationService,
    private readonly daily: ChallengeDailyService,
    private readonly threadGuard: ChallengeThreadGuardService,
  ) {}

  defaults(): ChallengeConfig {
    return DEFAULT_CONFIG;
  }

  async list(): Promise<ChallengeRecord[]> {
    return this.deps.challenges.list();
  }

  async create(input: Record<string, unknown>): Promise<AdminResult<ChallengeRecord>> {
    const parsed = parseConfig(input);
    if (parsed.ok === false) return fail(400, parsed.errors.join(' · '));
    const created = await this.deps.challenges.create(newDraft(parsed.config));
    await this.deps.log('info', 'Défi créé', `Brouillon « ${created.title} » créé depuis le dashboard.`);
    return { ok: true, value: created };
  }

  private async parseEdit(id: string, input: Record<string, unknown>): Promise<AdminResult<{ current: ChallengeRecord; config: ChallengeConfig }>> {
    const current = await this.deps.challenges.get(id);
    if (!current) return fail(404, 'Défi introuvable');
    if (current.status === 'closed') return fail(409, 'Défi terminé : plus modifiable');
    const parsed = parseConfig(input, current);
    if (parsed.ok === false) return fail(400, parsed.errors.join(' · '));
    const errors = settingsEditErrors(current, parsed.config);
    if (errors.length) return fail(409, errors.join(' · '));
    return { ok: true, value: { current, config: parsed.config } };
  }

  async previewUpdate(id: string, input: Record<string, unknown>): Promise<AdminResult<{ changes: string[] }>> {
    const edit = await this.parseEdit(id, input);
    if (edit.ok === false) return edit;
    const { current, config } = edit.value;
    const next = applySettingsEdit(current, config, parisDay(this.deps.now()));
    return { ok: true, value: { changes: describeSettingsChanges(current, config, next.state) } };
  }

  async update(id: string, input: Record<string, unknown>): Promise<AdminResult<ChallengeRecord>> {
    const edit = await this.parseEdit(id, input);
    if (edit.ok === false) return edit;
    const { config } = edit.value;
    const today = parisDay(this.deps.now());

    let closed = false;
    let rejected: string[] = [];
    let changes: string[] = [];
    const saved = await mutateChallenge(this.deps.challenges, id, latest => {
      closed = latest.status === 'closed';
      rejected = closed ? [] : settingsEditErrors(latest, config);
      if (closed || rejected.length) return null;
      const next = applySettingsEdit(latest, config, today);
      changes = describeSettingsChanges(latest, config, next.state);
      return next;
    });
    if (!saved) return fail(404, 'Défi introuvable');
    if (closed) return fail(409, 'Défi terminé : plus modifiable');
    if (rejected.length) return fail(409, `Le défi a changé entre-temps : ${rejected.join(' · ')}`);
    if (saved.status === 'published') {
      await this.review.markPendingCardsStale(id);
      await this.publication.syncHeader(id);
      await this.threadGuard.warnIfUnenforceable(saved);
      if (changes.length) await this.deps.log('info', 'Défi modifié', `« ${saved.title} » :\n${changes.join('\n')}`);
    }
    return { ok: true, value: saved };
  }

  preview(input: Record<string, unknown>): AdminResult<ChallengePreview> {
    const parsed = parseConfig(input);
    if (parsed.ok === false) return fail(400, parsed.errors.join(' · '));
    const now = this.deps.now();
    const today = parisDay(now);
    const sample: ChallengeRecord = {
      ...newDraft(parsed.config),
      id: 'apercu',
      kind: 'daily-relay',
      revision: 0,
      status: 'published',
      discord: { channelId: null, headerMessageId: null, threadId: null, headerSyncedRevision: 0, headerInvalidations: 0, lastError: null },
      createdAt: now,
    };
    const proof: ProofRecord = {
      id: 'apercu', challengeId: 'apercu', threadId: '0', messageId: '0', userId: 'membre', postedAt: now, day: today,
      attachments: [], status: 'pending', reason: null, eligibleFrom: null, target: null, reviewerId: null,
      reviewedAt: null, lockedAt: null, lockToken: null, cardMessageId: null, cardSynced: false,
    };
    const contribution = (target: number) => ({
      proofId: 'apercu', userId: 'membre', day: today, target, reviewerId: 'admin', validatedAt: now,
      reward: { amount: parsed.config.rewardAmount, status: 'paid' as const, claimedAt: now, paidAt: now, error: null },
    });
    const validated = applyValidation(parsed.config, sample.state, today);
    const afterOneTier: ChallengeRecord = { ...sample, state: validated.state, contributions: [contribution(validated.target)] };
    return {
      ok: true,
      value: {
        header: renderHeader(sample),
        proofCard: renderProofCard(sample, proof),
        recap: renderRecap(afterOneTier, today),
        finalRecap: this.previewFinalRecap(sample, contribution, today),
        milestoneRecap: this.previewMilestoneRecap(sample, contribution, today),
        plan: planSummary(parsed.config),
      },
    };
  }

  private previewFinalRecap(
    sample: ChallengeRecord,
    contribution: (target: number) => ChallengeRecord['contributions'][number],
    today: string,
  ): MessageView | null {
    const plan = finalPlan(sample);
    if (!plan) return null;
    const { finalTarget } = sample;
    const reaching = contribution(finalTarget);
    const announcedBefore = awardMilestones(sample.milestones, [], [reaching], reaching)
      .map(a => ({ ...a, recapDay: addDays(today, -1) }));
    return renderRecap({
      ...sample,
      state: {
        ...sample.state,
        currentTarget: finalTarget,
        streak: plan.tiers,
        recordTarget: finalTarget,
        recordStreak: plan.tiers,
        recordDay: today,
        lastValidatedDay: today,
        completedDay: today,
      },
      contributions: [reaching],
      milestoneAwards: announcedBefore,
    }, today);
  }

  private previewMilestoneRecap(
    sample: ChallengeRecord,
    contribution: (target: number) => ChallengeRecord['contributions'][number],
    today: string,
  ): MessageView | null {
    const [first] = sample.milestones;
    if (!first) return null;
    const reaching = contribution(first.target);
    const award = awardMilestones(sample.milestones, [], [reaching], reaching)[0];
    const paid = { ...award, payouts: award.payouts.map(p => ({ ...p, reward: { ...p.reward, status: 'paid' as const } })) };
    return renderRecap({ ...sample, contributions: [reaching], milestoneAwards: [paid] }, today);
  }

  async publish(id: string): Promise<AdminResult<ChallengeRecord>> {
    const result = await this.publication.publish(id);
    if (!result.challenge) return fail(404, result.message);
    if (!result.ok) return fail(409, result.message);
    return { ok: true, value: result.challenge };
  }

  async close(id: string): Promise<AdminResult<ChallengeRecord>> {
    let wrongStatus = false;
    const saved = await mutateChallenge(this.deps.challenges, id, current => {
      wrongStatus = current.status !== 'published';
      return wrongStatus ? null : { ...toMutable(current), status: 'closed', closedAt: this.deps.now() };
    });
    if (!saved) return fail(404, 'Défi introuvable');
    if (wrongStatus && saved.status !== 'closed') return fail(409, 'Seul un défi publié peut être terminé');
    await this.daily.syncClosed(id);
    return { ok: true, value: (await this.deps.challenges.get(id)) ?? saved };
  }

  async remove(id: string): Promise<AdminResult<true>> {
    const current = await this.deps.challenges.get(id);
    if (!current) return fail(404, 'Défi introuvable');
    const removed = current.status === 'draft' && !current.discord.headerMessageId
      && await this.deps.challenges.removeDraft(id);
    if (!removed) return fail(409, 'Seul un brouillon jamais publié peut être supprimé');
    return { ok: true, value: true };
  }

  async resolveReward(id: string, payoutId: string, paid: boolean): Promise<AdminResult<ChallengeRecord>> {
    let found = false;
    const saved = await mutateChallenge(this.deps.challenges, id, current => {
      const payout = findPayout(current, payoutId);
      found = !!payout && this.daily.isPaymentAbandoned(payout.reward, payoutId);
      if (!found) return null;
      return withPayoutReward(current, payoutId, paid
        ? { status: 'paid', paidAt: this.deps.now(), error: null }
        : { status: 'failed', error: 'À reverser (décision admin)' });
    });
    if (!saved) return fail(404, 'Défi introuvable');
    if (!found) return fail(409, 'Cette prime n\'est pas un versement interrompu à vérifier (peut-être encore en cours)');
    await this.deps.log('warning', 'Prime de challenge tranchée',
      `Prime ${payoutId} marquée ${paid ? 'versée' : 'à reverser au prochain récap'} depuis le dashboard.`);
    return { ok: true, value: saved };
  }

  async resync(id: string): Promise<AdminResult<ChallengeRecord>> {
    const challenge = await this.deps.challenges.get(id);
    if (!challenge) return fail(404, 'Défi introuvable');
    await this.deps.challenges.invalidateHeader(id);
    if (challenge.status === 'closed') {
      await this.daily.syncClosed(id);
    } else {
      await this.review.syncCards(id);
      await this.publication.syncHeader(id);
    }
    return { ok: true, value: (await this.deps.challenges.get(id)) ?? challenge };
  }

  async details(id: string) {
    const challenge = await this.deps.challenges.get(id);
    if (!challenge) return null;
    const proofs = await this.deps.proofs.listByChallenge(id);
    const queue = reviewQueue(proofs);
    const payouts = listPayouts(challenge);
    return {
      challenge,
      queue,
      recentProofs: [...proofs].sort((a, b) => b.postedAt.getTime() - a.postedAt.getTime()).slice(0, 50),
      members: memberTotals(challenge.contributions, challenge.milestoneAwards),
      rewardsToCheck: payouts.filter(p => this.daily.isPaymentAbandoned(p.reward, p.id)),
      rewardsFailed: payouts.filter(p => p.reward.status === 'failed'),
      unsyncedCards: proofs.filter(p => !p.cardSynced).length,
      moderation: await this.threadGuard.status(challenge),
    };
  }
}
