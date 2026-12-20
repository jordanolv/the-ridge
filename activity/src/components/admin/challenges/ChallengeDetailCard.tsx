import { Check, ExternalLink, RefreshCw, ShieldAlert, X } from 'lucide-react';
import type { ChallengeDetailsView, ChallengePayoutView, ChallengeProofDecision, ChallengeProofView, NamedOption } from '../../../../../src/web/admin/admin-sections.types';
import { formatNumber } from '../../../lib/format';
import { Card, CardTitle } from '../../ui';
import { ActionButton, StatusPill } from '../shared/AdminControls';
import { CH_PROOF_STATUS, CH_STATUS, formatChallengeDate, formatChallengeDay, formatMeasure } from './challenges.helpers';

interface ChallengeDetailCardProps {
  detail: ChallengeDetailsView;
  roles: NamedOption[];
  resyncing: boolean;
  reviewingProofId: string | null;
  resolvingPayoutId: string | null;
  onResync: () => void;
  onClosePanel: () => void;
  onReviewProof: (proof: ChallengeProofView, action: ChallengeProofDecision) => void;
  onResolveReward: (payout: ChallengePayoutView, paid: boolean) => void;
}

function StatTile({ value, label }: { value: string; label: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-white/8 bg-white/[0.03] p-3">
      <p className="truncate text-lg font-extrabold text-white">{value}</p>
      <p className="mt-0.5 text-[11px] text-white/50">{label}</p>
    </div>
  );
}

export function ChallengeDetailCard({
  detail,
  roles,
  resyncing,
  reviewingProofId,
  resolvingPayoutId,
  onResync,
  onClosePanel,
  onReviewProof,
  onResolveReward,
}: ChallengeDetailCardProps) {
  const { challenge, threadLink, queue, recentProofs, members, rewardsToCheck, rewardsFailed, unsyncedCards, moderation } = detail;
  const unit = challenge.unit;
  const status = CH_STATUS[challenge.status];
  const validatorRole = challenge.validatorRoleId ? roles.find(role => role.id === challenge.validatorRoleId)?.name ?? challenge.validatorRoleId : null;

  const rewardLabel = (payout: ChallengePayoutView) =>
    `${formatNumber(payout.reward.amount)} 💰 · ${payout.source === 'milestone' ? 'palier de récompense' : 'palier'} ${formatMeasure(payout.target, unit)} (${formatChallengeDay(payout.day)})`;

  return (
    <div className="flex flex-col gap-4">
      <Card delay={60}>
        <CardTitle
          aside={
            <div className="flex flex-wrap items-center gap-1.5">
              {threadLink && (
                <a
                  href={threadLink}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-xs font-semibold text-white/80 transition hover:bg-white/[0.09] hover:text-white"
                >
                  Fil <ExternalLink size={12} />
                </a>
              )}
              {challenge.status !== 'draft' && (
                <ActionButton size="sm" variant="ghost" busy={resyncing} icon={<RefreshCw size={13} />} onClick={onResync}>
                  Resync
                </ActionButton>
              )}
              <ActionButton size="sm" variant="ghost" icon={<X size={13} />} onClick={onClosePanel}>
                Fermer
              </ActionButton>
            </div>
          }
        >
          <span className="truncate">{challenge.title}</span>
          <StatusPill tone={status.tone}>{status.label}</StatusPill>
        </CardTitle>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-7">
          <StatTile
            value={challenge.state.completedDay ? `🏁 ${formatMeasure(challenge.finalTarget, unit)}` : formatMeasure(challenge.state.currentTarget, unit)}
            label={challenge.state.completedDay ? `Atteinte · ${formatChallengeDay(challenge.state.completedDay)}` : 'Prochaine cible'}
          />
          <StatTile value={challenge.finalTarget === null ? '♾️' : formatMeasure(challenge.finalTarget, unit)} label="Cible finale" />
          <StatTile value={formatNumber(challenge.state.streak)} label="Série en cours" />
          <StatTile value={formatMeasure(challenge.state.recordTarget, unit)} label={`Record${challenge.state.recordDay ? ` · ${formatChallengeDay(challenge.state.recordDay)}` : ''}`} />
          <StatTile value={formatNumber(challenge.contributions.length)} label="Paliers validés" />
          <StatTile
            value={challenge.recapTime}
            label={`Récap${challenge.recap.day ? ` · ${formatChallengeDay(challenge.recap.day)}${challenge.recap.status === 'failed' ? ' ⚠️' : ''}` : ''}`}
          />
          <StatTile value={formatNumber(queue.length)} label="Preuves en attente" />
        </div>

        <div className="mt-4 flex flex-col gap-1 text-xs text-white/60">
          <p>
            Validation : admins{validatorRole ? ` + @${validatorRole}` : ''}
            {challenge.allowSelfValidation ? ' · autovalidation permise' : ''}
          </p>
          <p>
            Salon : {challenge.channel ?? '—'} · Dernier palier : {formatChallengeDay(challenge.state.lastValidatedDay)} · Cartes à resynchroniser : {unsyncedCards}
          </p>
          {!moderation.active ? (
            <p>💬 Fil libre : les messages hors preuve restent.</p>
          ) : moderation.missingPermission === true ? (
            <p className="text-rose-300">
              ⚠️ Fil réservé aux preuves inactif : le bot n’a pas la permission « Gérer les messages » sur #challenges.
            </p>
          ) : moderation.missingPermission === null ? (
            <p className="text-amber-200">⚠️ Fil réservé aux preuves : permission « Gérer les messages » non vérifiable (Discord injoignable).</p>
          ) : (
            <p>🧹 Fil réservé aux preuves : les messages sans preuve ni lien sont supprimés.</p>
          )}
          {challenge.discord.lastError && <p className="text-rose-300">⚠️ Discord : {challenge.discord.lastError}</p>}
        </div>
      </Card>

      <Card delay={80}>
        <CardTitle aside={<StatusPill tone={queue.length > 0 ? 'warn' : 'ok'}>{queue.length} en attente</StatusPill>}>
          File d’attente des preuves
        </CardTitle>
        <p className="mb-3 text-xs text-white/55">À examiner dans l’ordre de dépôt. Tu peux valider ou refuser directement depuis l’Activity ou ouvrir le message Discord.</p>

        {queue.length === 0 ? (
          <p className="py-3 text-sm text-white/50">Aucune preuve en attente.</p>
        ) : (
          <div className="flex flex-col gap-2.5">
            {queue.map((proof, index) => {
              const busy = reviewingProofId === proof.id;
              return (
                <div key={proof.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-xs font-bold text-white/75">#{index + 1}</span>
                        <strong className="font-semibold text-white">{proof.userName}</strong>
                        <span className="text-xs text-white/55">Compte pour {formatChallengeDay(proof.day)}</span>
                      </div>
                      <p className="mt-1 text-xs text-white/50">
                        Déposée le {formatChallengeDate(proof.postedAt)}
                        {proof.attachments.length > 0 ? ` · ${proof.attachments.map(a => a.name).join(', ')}` : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <a
                        href={proof.link}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-xs font-semibold text-white/80 transition hover:bg-white/[0.09] hover:text-white"
                      >
                        Voir <ExternalLink size={12} />
                      </a>
                      <ActionButton
                        size="sm"
                        variant="success"
                        busy={busy}
                        disabled={reviewingProofId !== null}
                        icon={<Check size={13} />}
                        onClick={() => onReviewProof(proof, 'validate')}
                      >
                        Valider
                      </ActionButton>
                      <ActionButton
                        size="sm"
                        variant="danger"
                        busy={busy}
                        disabled={reviewingProofId !== null}
                        icon={<X size={13} />}
                        onClick={() => onReviewProof(proof, 'refuse')}
                      >
                        Refuser
                      </ActionButton>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {challenge.milestones.length > 0 && (
        <Card delay={100}>
          <CardTitle>Paliers de récompense collectifs</CardTitle>
          <p className="mb-3 text-xs text-white/55">Versés au récap qui suit l’atteinte, à chaque membre qui avait déjà un palier validé à ce moment-là.</p>
          <div className="flex flex-col gap-2">
            {challenge.milestones.map(milestone => {
              const award = challenge.milestoneAwards.find(item => item.target === milestone.target);
              return (
                <div key={milestone.target} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm">
                  <span className="font-semibold text-white">
                    {formatMeasure(milestone.target, unit)} → {formatNumber(milestone.reward.money)} 💰 chacun
                  </span>
                  {award ? (
                    <span className="text-xs text-emerald-200">
                      ✅ atteint {formatChallengeDay(award.day)} · {award.payouts.length} bénéficiaire(s) · {award.payouts.filter(p => p.reward.status === 'paid').length} versé(s)
                      {award.recapDay ? '' : ' · annonce au prochain récap'}
                    </span>
                  ) : (
                    <span className="text-xs text-white/45">à atteindre</span>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {rewardsToCheck.length > 0 && (
        <Card delay={110} className="border-amber-300/35">
          <CardTitle icon={<ShieldAlert size={16} className="text-amber-300" />}>Primes à vérifier</CardTitle>
          <p className="mb-3 text-xs text-white/60">
            Un versement a été interrompu pendant le paiement. Vérifie le solde ou les logs Économie, puis tranche : il n’est jamais retenté seul.
          </p>
          <div className="flex flex-col gap-2">
            {rewardsToCheck.map(payout => (
              <div key={payout.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-sm">
                <span>
                  <strong className="text-white">{payout.name}</strong> — {rewardLabel(payout)}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <ActionButton size="sm" variant="success" busy={resolvingPayoutId === payout.id} onClick={() => onResolveReward(payout, true)}>
                    Déjà versée
                  </ActionButton>
                  <ActionButton size="sm" variant="primary" busy={resolvingPayoutId === payout.id} onClick={() => onResolveReward(payout, false)}>
                    À reverser
                  </ActionButton>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {rewardsFailed.length > 0 && (
        <Card delay={120}>
          <CardTitle>Primes en échec</CardTitle>
          <p className="mb-3 text-xs text-white/55">Retentées automatiquement au prochain récap.</p>
          <div className="flex flex-col gap-2">
            {rewardsFailed.map(payout => (
              <div key={payout.id} className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm">
                <strong className="text-white">{payout.name}</strong> — {rewardLabel(payout)}
                {payout.reward.error && <span className="ml-2 text-xs text-rose-300">{payout.reward.error}</span>}
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card delay={130}>
          <CardTitle>Contributions par membre</CardTitle>
          {members.length === 0 ? (
            <p className="text-sm text-white/50">Aucun palier validé.</p>
          ) : (
            <div className="flex flex-col divide-y divide-white/[0.06]">
              {members.map((member, index) => (
                <div key={member.userId} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span className="min-w-0 truncate">
                    <span className="mr-2 text-xs text-white/40">#{index + 1}</span>
                    <strong className="font-medium text-white">{member.name}</strong>
                  </span>
                  <span className="shrink-0 text-xs text-white/70">
                    {formatNumber(member.tiers)} palier(s) · {formatNumber(member.earned)} 💰
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card delay={140}>
          <CardTitle>Dernières preuves</CardTitle>
          {recentProofs.length === 0 ? (
            <p className="text-sm text-white/50">Aucune preuve déposée.</p>
          ) : (
            <div className="flex flex-col divide-y divide-white/[0.06]">
              {recentProofs.map(proof => (
                <div key={proof.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-white">
                      {proof.userName} · {CH_PROOF_STATUS[proof.status] ?? proof.status}
                      {proof.target !== null ? ` · ${formatMeasure(proof.target, unit)}` : ''}
                      {proof.eligibleFrom ? ` · dès ${formatChallengeDay(proof.eligibleFrom)}` : ''}
                    </p>
                    <p className="text-white/45">
                      {formatChallengeDate(proof.postedAt)}
                      {proof.reviewerName ? ` · par ${proof.reviewerName}` : ''}
                    </p>
                  </div>
                  <a href={proof.link} target="_blank" rel="noreferrer" aria-label="Voir le message Discord" className="shrink-0 rounded-lg p-1.5 text-white/60 transition hover:bg-white/10 hover:text-white">
                    <ExternalLink size={13} />
                  </a>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
