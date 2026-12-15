import {
  ChallengeDeps,
  ChallengeRecord,
  MessageView,
  ProofAttachment,
  ProofKind,
  ProofRecord,
  RelayContribution,
} from '../challenge.types';
import { randomUUID } from 'crypto';
import { STALE_LOCK_MS } from '../challenge.constants';
import { Closure, applyValidation, closureFor, isCompleted, parisDay, reviewQueue, revertibleReset, undoReset } from './relay.rules';
import { discordNonce, mutateChallenge, toMutable } from './challenge-record';
import { awardMilestones } from './milestone.rules';
import { renderProofCard } from './challenge-views';

export interface IncomingMessage {
  threadId: string;
  messageId: string;
  authorId: string;
  postedAt: Date;
  attachments: { url: string; name: string; contentType: string | null }[];
}

export interface ReviewActor {
  id: string;
  isAdmin: boolean;
  roleIds: string[];
}

export interface ReviewRequest {
  proofId: string;
  action: 'validate' | 'refuse';
  actor: ReviewActor;
}

export function canReview(challenge: Pick<ChallengeRecord, 'validatorRoleId'>, actor: ReviewActor): boolean {
  return actor.isAdmin || (!!challenge.validatorRoleId && actor.roleIds.includes(challenge.validatorRoleId));
}

export type ReviewResult = { ok: boolean; message: string };

const VIDEO_EXT = /\.(mp4|mov|webm|mkv|avi|m4v)$/i;
const IMAGE_EXT = /\.(png|jpe?g|gif|webp|heic|avif)$/i;

function kindOf(attachment: IncomingMessage['attachments'][number]): ProofKind | null {
  const type = attachment.contentType ?? '';
  if (type.startsWith('video/') || VIDEO_EXT.test(attachment.name)) return 'video';
  if (type.startsWith('image/') || IMAGE_EXT.test(attachment.name)) return 'image';
  return null;
}

const SUPERSEDED_MESSAGES = {
  completed: 'Le relais est terminé, la cible finale est atteinte : preuve close.',
  reset: 'La série a été remise à zéro avant cette preuve : preuve close.',
  'day-done': 'Le palier de ce jour est déjà validé : preuve close.',
} as const;

function closureMessage(closure: Closure): string {
  if (closure.status === 'ineligible') return 'Ce joueur n\'est pas encore éligible : preuve close.';
  return SUPERSEDED_MESSAGES[closure.reason];
}

function alreadyHandled(proof: ProofRecord): string {
  if (proof.status === 'validating') return 'Cette preuve est en cours de validation par un autre admin.';
  return 'Cette preuve a déjà été traitée.';
}

export class ChallengeReviewService {
  private readonly activeLocks = new Set<string>();

  constructor(private readonly deps: ChallengeDeps) {}

  async submit(message: IncomingMessage): Promise<ProofRecord | null> {
    const challenge = await this.deps.challenges.findByThread(message.threadId);
    if (!challenge || challenge.status !== 'published') return null;

    const attachments: ProofAttachment[] = message.attachments
      .map(a => ({ url: a.url, name: a.name, kind: kindOf(a) }))
      .filter((a): a is ProofAttachment => a.kind !== null && challenge.proofKinds.includes(a.kind));
    if (!attachments.length) return null;

    const day = parisDay(message.postedAt);
    const closure = closureFor(challenge, challenge.state, challenge.contributions, { userId: message.authorId, day });

    const { proof, created } = await this.deps.proofs.insert({
      challengeId: challenge.id,
      threadId: message.threadId,
      messageId: message.messageId,
      userId: message.authorId,
      postedAt: message.postedAt,
      day,
      attachments,
      status: closure?.status ?? 'pending',
      reason: closure?.reason ?? null,
      eligibleFrom: closure?.status === 'ineligible' ? closure.eligibleFrom : null,
      target: null,
      reviewerId: null,
      reviewedAt: null,
      lockedAt: null,
      lockToken: null,
      cardMessageId: null,
      cardSynced: false,
    });
    if (!created) return proof;

    const latest = await this.deps.challenges.get(challenge.id);
    if (latest && latest.status !== 'published') return this.closeLateProof(latest, proof);
    if (latest && proof.status === 'pending' && revertibleReset(latest.state, proof.day)) await this.settlePending(latest);
    await this.syncCard(proof.id);
    return proof;
  }

  /**
   * Preuve insérée pendant la fin du défi : la clôture a pu passer sans la voir. Remettre
   * l'entête à resynchroniser fait revenir le défi dans le suivi du cron, qui la clôt s'il le faut.
   */
  private async closeLateProof(challenge: ChallengeRecord, proof: ProofRecord): Promise<ProofRecord> {
    await this.deps.challenges.invalidateHeader(challenge.id);
    const closed = await this.deps.proofs.transition(proof.id, ['pending'], { status: 'superseded', reason: 'closed', cardSynced: false });
    await this.syncCard(proof.id);
    return closed ?? proof;
  }

  async review({ proofId, action, actor }: ReviewRequest): Promise<ReviewResult> {
    const proof = await this.deps.proofs.get(proofId);
    if (!proof) return { ok: false, message: 'Preuve introuvable.' };
    const challenge = await this.deps.challenges.get(proof.challengeId);
    if (challenge && !canReview(challenge, actor)) {
      return { ok: false, message: 'Seuls les admins et le rôle validateur de ce défi peuvent valider ou refuser une preuve.' };
    }
    if (!challenge || challenge.status !== 'published') return { ok: false, message: 'Ce défi n\'est plus en cours.' };
    if (proof.status !== 'pending') return { ok: false, message: closureOrHandled(proof) };
    if (action === 'validate' && proof.userId === actor.id && !challenge.allowSelfValidation) {
      return { ok: false, message: 'Tu ne peux pas valider ta propre preuve : un autre validateur s\'en charge.' };
    }

    await this.settlePending(challenge);
    const queue = reviewQueue(await this.deps.proofs.listByChallenge(challenge.id, ['pending', 'validating']));
    const head = queue[0];
    if (!head || head.id !== proof.id) {
      const fresh = await this.deps.proofs.get(proof.id);
      if (!head || (fresh && fresh.status !== 'pending')) return { ok: false, message: closureOrHandled(fresh ?? proof) };
      return {
        ok: false,
        message: `Examine d'abord la preuve de <@${head.userId}> (https://discord.com/channels/${process.env.GUILD_ID ?? '@me'}/${head.threadId}/${head.messageId}) : refuse-la pour passer à la suivante.`,
      };
    }

    return action === 'refuse' ? this.refuse(proof, actor.id) : this.validate(proof, actor.id);
  }

  private async refuse(proof: ProofRecord, reviewerId: string): Promise<ReviewResult> {
    const refused = await this.deps.proofs.transition(proof.id, ['pending'], {
      status: 'refused', reviewerId, reviewedAt: this.deps.now(), cardSynced: false,
    });
    if (!refused) return { ok: false, message: 'Cette preuve vient d\'être traitée par un autre admin.' };
    await this.syncCard(proof.id);
    await this.deps.log('info', 'Preuve refusée', `<@${reviewerId}> a refusé la preuve de <@${proof.userId}> (${proof.day}).`);
    return { ok: true, message: 'Preuve refusée. La suivante peut être examinée.' };
  }

  private async validate(proof: ProofRecord, reviewerId: string): Promise<ReviewResult> {
    const lockToken = randomUUID();
    const locked = await this.deps.proofs.transition(proof.id, ['pending'], {
      status: 'validating', reviewerId, lockedAt: this.deps.now(), lockToken,
    });
    if (!locked) return { ok: false, message: 'Cette preuve vient d\'être traitée par un autre admin.' };

    this.activeLocks.add(lockToken);
    try {
      return await this.validateLocked(proof, reviewerId, lockToken);
    } finally {
      this.activeLocks.delete(lockToken);
    }
  }

  private async validateLocked(proof: ProofRecord, reviewerId: string, lockToken: string): Promise<ReviewResult> {
    let voided = false;
    let rejection: Closure | null = null;
    let saved: ChallengeRecord | null;
    try {
      saved = await mutateChallenge(this.deps.challenges, proof.challengeId, current => {
        rejection = null;
        voided = current.voidedLocks.includes(lockToken);
        if (voided) return null;
        if (current.status !== 'published') return null;
        if (current.contributions.some(c => c.proofId === proof.id)) return null;
        rejection = closureFor(current, current.state, current.contributions, proof);
        if (rejection) return null;
        const outcome = applyValidation(current, current.state, proof.day);
        const contribution: RelayContribution = {
          proofId: proof.id,
          userId: proof.userId,
          day: proof.day,
          target: outcome.target,
          reviewerId,
          validatedAt: this.deps.now(),
          reward: {
            amount: current.rewardAmount,
            status: current.rewardAmount > 0 ? 'pending' : 'none',
            claimedAt: null,
            paidAt: null,
            error: null,
          },
        };
        const contributions = [...current.contributions, contribution];
        const reached = awardMilestones(current.milestones, current.milestoneAwards, contributions, contribution);
        return {
          ...toMutable(current),
          state: outcome.state,
          contributions,
          milestoneAwards: [...current.milestoneAwards, ...reached],
        };
      });
    } catch (error) {
      await this.deps.proofs.transition(proof.id, ['validating'], { status: 'pending', reviewerId: null, lockedAt: null, lockToken: null }, lockToken);
      throw error;
    }

    if (voided) {
      return { ok: false, message: 'Validation abandonnée car trop longue : la preuve a été remise en attente, réessaie.' };
    }

    const contribution = saved?.contributions.find(c => c.proofId === proof.id);
    if (saved?.status === 'closed') {
      await this.deps.challenges.invalidateHeader(saved.id);
      await this.deps.proofs.transition(proof.id, ['validating'], { status: 'superseded', reason: 'closed', lockedAt: null, lockToken: null, cardSynced: false }, lockToken);
      await this.syncCard(proof.id);
      return { ok: false, message: 'Ce défi est terminé : preuve close.' };
    }

    if (!saved || !contribution) {
      const closure = rejection as Closure | null;
      await this.deps.proofs.transition(proof.id, ['validating'], closure
        ? { status: closure.status, reason: closure.reason, eligibleFrom: closure.status === 'ineligible' ? closure.eligibleFrom : null, lockedAt: null, lockToken: null, cardSynced: false }
        : { status: 'pending', reviewerId: null, lockedAt: null, lockToken: null }, lockToken);
      await this.syncCard(proof.id);
      return { ok: false, message: closure ? closureMessage(closure) : 'Ce défi n\'est plus en cours.' };
    }

    await this.finalize(saved, contribution);
    await this.deps.log('info', 'Palier validé',
      `<@${reviewerId}> a validé le palier ${contribution.target} ${saved.unit} de <@${proof.userId}> (${proof.day}).`);
    const reached = saved.milestoneAwards.filter(a => a.proofId === proof.id);
    const bonus = reached.map(a => ` — 🎁 palier de récompense ${a.target} ${saved.unit} atteint`).join('');
    if (isCompleted(saved.state)) {
      await this.deps.log('info', 'Cible finale atteinte',
        `« ${saved.title} » : ${contribution.target} ${saved.unit} validé, le relais se termine au prochain récap.`);
      return { ok: true, message: `Palier **${contribution.target} ${saved.unit}** validé ✅${bonus} — cible finale atteinte, le relais est terminé 🏁` };
    }
    return { ok: true, message: `Palier **${contribution.target} ${saved.unit}** validé ✅${bonus}` };
  }

  private async finalize(challenge: ChallengeRecord, contribution: RelayContribution): Promise<void> {
    const finalized = await this.deps.proofs.transition(contribution.proofId, ['validating', 'pending'], {
      status: 'validated',
      target: contribution.target,
      reviewerId: contribution.reviewerId,
      reviewedAt: contribution.validatedAt,
      lockedAt: null,
      cardSynced: false,
    });
    if (finalized) await this.logReachedMilestones(challenge, contribution.proofId);
    await this.settlePending(challenge);
    await this.markPendingCardsStale(challenge.id);
    await this.syncCards(challenge.id);
  }

  private async logReachedMilestones(challenge: ChallengeRecord, proofId: string): Promise<void> {
    for (const award of challenge.milestoneAwards.filter(a => a.proofId === proofId)) {
      await this.deps.log('info', 'Palier de récompense atteint',
        `« ${challenge.title} » : ${award.target} ${challenge.unit} atteint, ${award.payouts.length} membre(s) récompensé(s) au prochain récap.`);
    }
  }

  /** Reprise après crash : une preuve verrouillée suit ce que dit le document du challenge. */
  async reconcile(challenge: ChallengeRecord): Promise<void> {
    const locked = await this.deps.proofs.listByChallenge(challenge.id, ['validating']);
    for (const proof of locked) {
      if (proof.lockToken && this.activeLocks.has(proof.lockToken)) continue;
      const contribution = challenge.contributions.find(c => c.proofId === proof.id);
      if (contribution) {
        await this.finalize(challenge, contribution);
        continue;
      }
      const stale = !proof.lockedAt || this.deps.now().getTime() - proof.lockedAt.getTime() > STALE_LOCK_MS;
      if (stale) await this.releaseStaleLock(challenge.id, proof);
    }
  }

  /**
   * Le jeton du verrou est annulé dans le document du challenge avant de rendre la preuve :
   * une validation encore en vol dans un autre processus verra son jeton annulé et n'écrira rien.
   */
  private async releaseStaleLock(challengeId: string, proof: ProofRecord): Promise<void> {
    let validated: RelayContribution | undefined;
    const saved = await mutateChallenge(this.deps.challenges, challengeId, current => {
      validated = current.contributions.find(c => c.proofId === proof.id);
      if (validated || !proof.lockToken || current.voidedLocks.includes(proof.lockToken)) return null;
      return { ...toMutable(current), voidedLocks: [...current.voidedLocks, proof.lockToken] };
    });
    if (saved && validated) {
      await this.finalize(saved, validated);
      return;
    }
    await this.deps.proofs.transition(proof.id, ['validating'], { status: 'pending', reviewerId: null, lockedAt: null, lockToken: null }, proof.lockToken);
  }

  async settlePending(known: ChallengeRecord): Promise<void> {
    const pending = await this.deps.proofs.listByChallenge(known.id, ['pending']);
    const rescued = pending.find(p => revertibleReset(known.state, p.day));
    const challenge = (rescued && await this.undoReset(known.id, rescued)) || known;
    for (const proof of pending) {
      const closure = closureFor(challenge, challenge.state, challenge.contributions, proof);
      if (!closure) continue;
      await this.deps.proofs.transition(proof.id, ['pending'], {
        status: closure.status,
        reason: closure.reason,
        eligibleFrom: closure.status === 'ineligible' ? closure.eligibleFrom : null,
        cardSynced: false,
      });
    }
  }

  private async undoReset(id: string, proof: ProofRecord): Promise<ChallengeRecord | null> {
    let undone = false;
    const saved = await mutateChallenge(this.deps.challenges, id, current => {
      undone = current.status === 'published' && revertibleReset(current.state, proof.day);
      return undone ? { ...toMutable(current), state: undoReset(current.state) } : null;
    });
    if (!undone || !saved) return saved;
    await this.markPendingCardsStale(id);
    await this.deps.log('info', 'Remise à zéro annulée',
      `« ${saved.title} » : preuve de <@${proof.userId}> du ${proof.day} arrivée après la remise à zéro, série rétablie à ${saved.state.streak} en attendant sa revue.`);
    return saved;
  }

  async closeAllPending(challengeId: string): Promise<void> {
    const pending = await this.deps.proofs.listByChallenge(challengeId, ['pending']);
    for (const proof of pending) {
      await this.deps.proofs.transition(proof.id, ['pending'], { status: 'superseded', reason: 'closed', cardSynced: false });
    }
  }

  /** La carte d'une preuve en attente affiche la cible du moment : elle change avec l'état. */
  async markPendingCardsStale(challengeId: string): Promise<void> {
    const pending = await this.deps.proofs.listByChallenge(challengeId, ['pending']);
    for (const proof of pending) await this.deps.proofs.patchCard(proof.id, { cardSynced: false });
  }

  async syncCards(challengeId: string): Promise<void> {
    const proofs = await this.deps.proofs.listUnsyncedCards(challengeId);
    for (const proof of proofs) await this.syncCard(proof.id);
  }

  /**
   * Deux éditions Discord peuvent aboutir dans le désordre : la carte n'est marquée à jour que si
   * ce qu'on vient d'afficher correspond encore à l'état, sinon le prochain passage la refait.
   */
  private async confirmCard(proofId: string, shown: MessageView): Promise<void> {
    const proof = await this.deps.proofs.get(proofId);
    const challenge = proof && await this.deps.challenges.get(proof.challengeId);
    if (!proof || !challenge) return;
    if (JSON.stringify(renderProofCard(challenge, proof)) !== JSON.stringify(shown)) {
      await this.deps.proofs.patchCard(proofId, { cardSynced: false });
      if (challenge.status === 'closed') await this.deps.challenges.invalidateHeader(challenge.id);
      return;
    }
    if (!proof.cardSynced) await this.deps.proofs.transition(proofId, [proof.status], { cardSynced: true });
  }

  private async syncCard(proofId: string): Promise<void> {
    const proof = await this.deps.proofs.get(proofId);
    if (!proof || proof.cardSynced) return;
    const challenge = await this.deps.challenges.get(proof.challengeId);
    if (!challenge) return;

    const view = renderProofCard(challenge, proof);
    try {
      let cardMessageId = proof.cardMessageId;
      if (cardMessageId) {
        await this.deps.discord.editMessage(proof.threadId, cardMessageId, view);
      } else {
        cardMessageId = await this.deps.discord.postMessage(proof.threadId, view, discordNonce(`card:${proof.id}`), proof.messageId);
        await this.deps.proofs.patchCard(proof.id, { cardMessageId });
      }
      await this.confirmCard(proof.id, view);
    } catch (error) {
      await this.deps.log('warning', 'Carte de preuve non synchronisée',
        `Preuve ${proof.id} : ${error instanceof Error ? error.message : String(error)} — nouvel essai au prochain passage.`);
    }
  }
}

function closureOrHandled(proof: ProofRecord): string {
  if (proof.status === 'superseded' || proof.status === 'ineligible') {
    return closureMessage(proof.status === 'ineligible'
      ? { status: 'ineligible', reason: 'cooldown', eligibleFrom: proof.eligibleFrom ?? proof.day }
      : { status: 'superseded', reason: proof.reason in SUPERSEDED_MESSAGES ? proof.reason as keyof typeof SUPERSEDED_MESSAGES : 'day-done' });
  }
  return alreadyHandled(proof);
}
