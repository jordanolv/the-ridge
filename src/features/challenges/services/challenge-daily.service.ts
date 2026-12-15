import { ChallengeDeps, ChallengeRecord, RelayReward } from '../challenge.types';
import { PAYMENT_ABANDONED_MS, STALE_LOCK_MS } from '../challenge.constants';
import { recapMinutes } from './challenge-config';
import { discordNonce, mutateChallenge, toMutable } from './challenge-record';
import { renderRecap } from './challenge-views';
import { applyReset, isCompleted, parisDay, parisMinuteOfDay, resetDue } from './relay.rules';
import { ChallengeReviewService } from './challenge-review.service';
import { ChallengePublicationService } from './challenge-publication.service';

const RETRYABLE: RelayReward['status'][] = ['pending', 'failed'];
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export class ChallengeDailyService {
  private readonly paying = new Set<string>();

  constructor(
    private readonly deps: ChallengeDeps,
    private readonly review: ChallengeReviewService,
    private readonly publication: ChallengePublicationService,
  ) {}

  async tick(): Promise<void> {
    const tracked = await this.deps.challenges.listTracked();
    for (const challenge of tracked) {
      try {
        await this.process(challenge);
      } catch (error) {
        await this.deps.log('error', 'Challenge : passage du cron échoué', `« ${challenge.title} » : ${errorText(error)}`);
      }
    }
  }

  private async process(challenge: ChallengeRecord): Promise<void> {
    if (challenge.status === 'publishing') {
      await this.publication.resumeIfStalled(challenge);
      return;
    }
    if (challenge.status !== 'published') {
      await this.syncClosed(challenge.id);
      return;
    }

    const today = parisDay(this.deps.now());
    await this.review.reconcile(challenge);
    await this.review.settlePending(challenge);
    await this.resetIfDue(challenge.id, today);

    const current = await this.deps.challenges.get(challenge.id);
    if (current && this.recapDue(current, today)) await this.postRecap(current.id, today);

    await this.review.syncCards(challenge.id);
    await this.publication.syncHeader(challenge.id);
  }

  async syncClosed(id: string): Promise<void> {
    const challenge = await this.deps.challenges.get(id);
    if (!challenge || challenge.status !== 'closed') return;
    await this.review.reconcile(challenge);
    await this.review.closeAllPending(id);
    await this.payRewards(id);
    await this.review.syncCards(id);
    await this.publication.syncHeader(id);
  }

  private async resetIfDue(id: string, today: string): Promise<void> {
    const pending = await this.deps.proofs.listByChallenge(id, ['pending', 'validating']);
    const pendingDays = pending.map(p => p.day);
    let reset = false;
    const saved = await mutateChallenge(this.deps.challenges, id, current => {
      reset = current.status === 'published' && resetDue(current, current.state, today, pendingDays);
      return reset ? { ...toMutable(current), state: applyReset(current, current.state, today) } : null;
    });
    if (!reset || !saved) return;
    await this.review.markPendingCardsStale(id);
    await this.deps.log('info', 'Série remise à zéro',
      `« ${saved.title} » : ${saved.resetAfterMissedDays} jour(s) sans palier, retour à ${saved.firstTarget} ${saved.unit}. Record conservé : ${saved.state.recordTarget ?? '—'}.`);
  }

  private recapDue(challenge: ChallengeRecord, today: string): boolean {
    const now = this.deps.now();
    const recapAt = recapMinutes(challenge.recapTime);
    if (parisMinuteOfDay(now) < recapAt) return false;
    if (challenge.publishedAt && parisDay(challenge.publishedAt) === today && parisMinuteOfDay(challenge.publishedAt) >= recapAt) {
      return false;
    }
    const { recap } = challenge;
    if (recap.day !== today) return true;
    if (recap.status === 'failed') return true;
    return recap.status === 'posting'
      && (!recap.claimedAt || now.getTime() - recap.claimedAt.getTime() > STALE_LOCK_MS);
  }

  /**
   * Revendique chaque prime (`paying`) avant de la verser : un double passage ne paie
   * qu'une fois. Une prime restée `paying` après un crash attend la décision d'un admin.
   */
  async payRewards(id: string): Promise<void> {
    const challenge = await this.deps.challenges.get(id);
    if (!challenge) return;
    const due = challenge.contributions.filter(c => RETRYABLE.includes(c.reward.status));

    for (const contribution of due) {
      let claimed = false;
      await mutateChallenge(this.deps.challenges, id, current => {
        claimed = false;
        const target = current.contributions.find(c => c.proofId === contribution.proofId);
        if (!target || !RETRYABLE.includes(target.reward.status)) return null;
        claimed = true;
        return this.withReward(current, contribution.proofId, { status: 'paying', claimedAt: this.deps.now(), error: null });
      });
      if (!claimed) continue;

      let outcome: Partial<RelayReward>;
      this.paying.add(contribution.proofId);
      try {
        await this.deps.wallet.credit(
          contribution.userId,
          contribution.reward.amount,
          `Challenge « ${challenge.title} » — palier ${contribution.target} ${challenge.unit}`,
        );
        outcome = { status: 'paid', paidAt: this.deps.now() };
      } catch (error) {
        outcome = { status: 'failed', error: errorText(error) };
        await this.deps.log('warning', 'Prime de challenge non versée',
          `<@${contribution.userId}> : ${errorText(error)} — nouvel essai au prochain récap.`);
      } finally {
        this.paying.delete(contribution.proofId);
      }
      await mutateChallenge(this.deps.challenges, id, current =>
        current.contributions.find(c => c.proofId === contribution.proofId)?.reward.status === 'paying'
          ? this.withReward(current, contribution.proofId, outcome)
          : null);
    }
  }

  /**
   * Un versement `paying` n'est abandonné que s'il ne tourne plus dans ce processus et qu'il est
   * assez ancien pour qu'aucun autre processus (redéploiement) ne puisse encore l'achever.
   */
  isPaymentAbandoned(reward: RelayReward, proofId: string): boolean {
    if (reward.status !== 'paying' || this.paying.has(proofId)) return false;
    return !reward.claimedAt || this.deps.now().getTime() - reward.claimedAt.getTime() > PAYMENT_ABANDONED_MS;
  }

  private withReward(current: ChallengeRecord, proofId: string, patch: Partial<RelayReward>) {
    return {
      ...toMutable(current),
      contributions: current.contributions.map(c =>
        c.proofId === proofId ? { ...c, reward: { ...c.reward, ...patch } } : c),
    };
  }

  private async postRecap(id: string, today: string): Promise<void> {
    let claimed = false;
    await mutateChallenge(this.deps.challenges, id, current => {
      claimed = current.status === 'published' && this.recapDue(current, today);
      if (!claimed) return null;
      return { ...toMutable(current), recap: { day: today, status: 'posting', claimedAt: this.deps.now(), messageId: null, final: false } };
    });
    if (!claimed) return;

    await this.payRewards(id);
    const challenge = await this.deps.challenges.get(id);
    if (!challenge?.discord.threadId) return;

    const completed = isCompleted(challenge.state);
    let messageId: string | null = null;
    try {
      messageId = await this.deps.discord.postMessage(
        challenge.discord.threadId,
        renderRecap(challenge, today),
        discordNonce(`recap:${id}:${today}${completed ? ':final' : ''}`),
      );
    } catch (error) {
      await this.deps.challenges.patchDiscord(id, { lastError: `Récap : ${errorText(error)}` });
    }

    const final = Boolean(messageId) && completed;
    let closedNow = false;
    const saved = await mutateChallenge(this.deps.challenges, id, current => {
      closedNow = false;
      if (current.recap.day !== today || current.recap.status !== 'posting') return null;
      const recap = { ...current.recap, status: messageId ? 'posted' as const : 'failed' as const, messageId, final };
      if (!final || current.status !== 'published') return { ...toMutable(current), recap };
      closedNow = true;
      return { ...toMutable(current), recap, status: 'closed', closedAt: this.deps.now() };
    });
    if (closedNow && saved) {
      await this.deps.log('info', 'Relais terminé',
        `« ${saved.title} » : cible finale ${saved.finalTarget} ${saved.unit} atteinte le ${saved.state.completedDay}, récap final publié.`);
    }
  }
}
