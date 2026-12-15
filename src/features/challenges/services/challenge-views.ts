import { rc } from '../../../shared/economy/currency';
import { ChallengeConfig, ChallengeRecord, MessageView, ProofRecord, RelayState } from '../challenge.types';
import { CHALLENGE_PROOF_PREFIX } from '../challenge.constants';
import { MemberTotal, finalPlan, isCompleted, memberTotals, missedDays } from './relay.rules';

const ACCENT = 0xf5a623;
const ACCENT_DONE = 0x3fb47f;
const ACCENT_MUTED = 0x4f545c;
const MEDALS = ['🥇', '🥈', '🥉'];
const KIND_LABELS = { video: 'vidéo', image: 'capture' } as const;

export function formatDay(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
  });
}

const plural = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;
const measure = (config: Pick<ChallengeConfig, 'unit'>, value: number) =>
  `${value.toLocaleString('fr-FR')}${config.unit ? ` ${config.unit}` : ''}`;

function recordLine(config: ChallengeConfig, state: RelayState): string {
  if (state.recordTarget === null || !state.recordDay) return '🏆 Record : aucun palier validé pour l\'instant';
  return `🏆 Record : **${measure(config, state.recordTarget)}** · série de ${state.recordStreak}, ${formatDay(state.recordDay)}`;
}

function statusLines(config: ChallengeConfig, state: RelayState, targetLabel = 'Cible'): string[] {
  if (isCompleted(state)) {
    return [
      `🏁 Cible finale atteinte : **${measure(config, config.finalTarget ?? state.currentTarget)}** · ${formatDay(state.completedDay)}`,
      `🔥 Série finale : **${plural(state.streak, 'palier')}**`,
      recordLine(config, state),
    ];
  }
  return [
    `🎯 ${targetLabel} : **${measure(config, state.currentTarget)}**`,
    `🔥 Série : **${plural(state.streak, 'palier')}**`,
    recordLine(config, state),
  ];
}

export function planSummary(config: ChallengeConfig): string {
  const plan = finalPlan(config);
  if (!plan) return '♾️ Sans cible finale : le relais monte sans fin.';
  const capped = plan.lastStep > 0 && plan.lastStep < config.increment
    ? ` · dernier pas plafonné à +${measure(config, plan.lastStep)} pour tomber pile sur la cible`
    : '';
  return `🏁 Cible finale : ${measure(config, config.finalTarget)}, atteinte en ${plural(plan.tiers, 'palier')}${capped}. Le relais se termine une fois ce palier validé.`;
}

function reviewersLine(config: ChallengeConfig): string {
  const role = config.validatorRoleId ? ` et <@&${config.validatorRoleId}>` : '';
  const self = config.allowSelfValidation ? ' · autovalidation permise' : ' · jamais leur propre preuve';
  return `🛡️ Preuves examinées par les admins${role}${self}.`;
}

function ruleLines(config: ChallengeConfig): string[] {
  const kinds = config.proofKinds.map(k => KIND_LABELS[k]).join(' ou ');
  const lines = [
    `📎 Dépose ta preuve (${kinds}) dans ce fil : elle compte pour le jour où tu la postes.`,
    `🗓️ Un palier par jour, +${measure(config, config.increment)} à chaque palier. Le suivant ouvre le lendemain.`,
    planSummary(config),
    `⏳ Un palier validé le jour J : de nouveau éligible à J+${config.playerCooldownDays}.`,
    `💤 ${plural(config.resetAfterMissedDays, 'jour')} d'affilée sans palier : retour à ${measure(config, config.firstTarget)}, le record reste.`,
    `🕘 Récap chaque jour à ${config.recapTime}.`,
  ];
  if (config.rewardAmount > 0) lines.push(`${rc()} **${config.rewardAmount}** par palier validé.`);
  lines.push(reviewersLine(config));
  return lines;
}

export function renderHeader(challenge: Pick<ChallengeRecord, 'title' | 'rules' | 'status' | 'state'> & ChallengeConfig): MessageView {
  const closed = challenge.status === 'closed';
  const completed = isCompleted(challenge.state);
  const subtitle = completed ? '-# Relais terminé · cible finale atteinte' : closed ? '-# Défi terminé' : '-# Relais quotidien';
  const blocks = [[`## 🏁 ${challenge.title}`, subtitle].join('\n')];
  if (challenge.rules) blocks.push(challenge.rules);
  blocks.push(ruleLines(challenge).join('\n'));
  blocks.push(statusLines(challenge, challenge.state).join('\n'));
  return { accent: completed ? ACCENT_DONE : closed ? ACCENT_MUTED : ACCENT, blocks, buttons: [] };
}

const REASONS: Record<string, string> = {
  'day-done': '⏭️ Le palier de ce jour est déjà validé : le suivant ouvre le lendemain.',
  reset: '💤 La série a été remise à zéro avant cette preuve.',
  completed: '🏁 Le relais est terminé : la cible finale est déjà atteinte.',
  closed: '🔒 Le défi est terminé.',
  withdrawn: '🗑️ Message de preuve supprimé.',
};

export function renderProofCard(challenge: ChallengeRecord, proof: ProofRecord): MessageView {
  const head = `📎 Preuve de <@${proof.userId}> · ${formatDay(proof.day)}`;
  switch (proof.status) {
    case 'pending':
    case 'validating':
      return {
        accent: ACCENT,
        blocks: [`${head}\n⏳ En attente · palier visé : **${measure(challenge, challenge.state.currentTarget)}**`],
        buttons: [
          { id: `${CHALLENGE_PROOF_PREFIX}:validate:${proof.id}`, label: 'Valider', style: 'success' },
          { id: `${CHALLENGE_PROOF_PREFIX}:refuse:${proof.id}`, label: 'Refuser', style: 'danger' },
        ],
      };
    case 'validated':
      return {
        accent: ACCENT_DONE,
        blocks: [`${head}\n✅ Palier **${measure(challenge, proof.target ?? 0)}** validé par <@${proof.reviewerId}>`],
        buttons: [],
      };
    case 'refused':
      return { accent: ACCENT_MUTED, blocks: [`${head}\n❌ Refusée par <@${proof.reviewerId}>`], buttons: [] };
    case 'ineligible':
      return {
        accent: ACCENT_MUTED,
        blocks: [`${head}\n⏳ Pas encore éligible : de nouveau à partir du ${formatDay(proof.eligibleFrom ?? proof.day)}.`],
        buttons: [],
      };
    case 'superseded':
      return { accent: ACCENT_MUTED, blocks: [`${head}\n${REASONS[proof.reason ?? 'day-done'] ?? REASONS['day-done']}`], buttons: [] };
  }
}

function contributionLines(totals: MemberTotal[]): string[] {
  if (!totals.length) return ['Aucune contribution validée pour l\'instant.'];
  return totals.slice(0, 15).map((t, i) =>
    `${MEDALS[i] ?? `**${i + 1}.**`} <@${t.userId}> — ${plural(t.tiers, 'palier')}${t.earned > 0 ? ` · ${t.earned} ${rc()}` : ''}`);
}

function recapDayLine(challenge: ChallengeRecord, today: string): string {
  const { state } = challenge;
  const finalTier = isCompleted(state) ? challenge.contributions.find(c => c.day === state.completedDay) : undefined;
  if (finalTier) {
    return `🏆 Cible finale **${measure(challenge, finalTier.target)}** atteinte par <@${finalTier.userId}> : le relais est terminé, bravo à toutes et tous !`;
  }
  const validatedToday = challenge.contributions.find(c => c.day === today);
  if (validatedToday) return `✅ Palier du jour : **${measure(challenge, validatedToday.target)}** par <@${validatedToday.userId}>`;
  const resetTonight = state.streak > 0 && missedDays(state, today) + 1 >= challenge.resetAfterMissedDays;
  return `➖ Pas encore de palier validé aujourd'hui${resetTonight ? ' · ⚠️ sans palier d\'ici minuit, la série repart de zéro' : ''}`;
}

export function renderRecap(challenge: ChallengeRecord, today: string): MessageView {
  const heading = isCompleted(challenge.state) ? 'récap final' : `récap du ${formatDay(today)}`;
  return {
    accent: isCompleted(challenge.state) ? ACCENT_DONE : ACCENT,
    blocks: [
      `## 🏁 ${challenge.title} — ${heading}`,
      [recapDayLine(challenge, today), ...statusLines(challenge, challenge.state, 'Prochaine cible')].join('\n'),
      ['### 🙌 Contributions', ...contributionLines(memberTotals(challenge.contributions))].join('\n'),
    ],
    buttons: [],
  };
}
