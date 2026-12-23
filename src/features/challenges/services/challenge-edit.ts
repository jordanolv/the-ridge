import { rc } from '../../../shared/economy/currency';
import { ChallengeConfig, ChallengeMutable, RelayMilestone, RelayState } from '../challenge.types';
import { LOCKED_LABELS, lockedChanges } from './challenge-config';
import { toMutable } from './challenge-record';
import { KIND_LABELS, formatDay, measure, plural } from './challenge-views';
import { initialState, isCompleted, lastSafeDay, rescheduleReset, targetForStreak } from './relay.rules';

const sameMilestone = (a: RelayMilestone, b: RelayMilestone) => a.target === b.target && a.reward.money === b.reward.money;

function finalTargetErrors(current: ChallengeMutable, finalTarget: number | null): string[] {
  if ((current.finalTarget ?? null) === finalTarget) return [];
  if (isCompleted(current.state)) return ['Cible finale : le relais est terminé, elle ne bouge plus'];
  if (finalTarget !== null && finalTarget <= current.state.currentTarget) {
    return [`Cible finale : au-dessus de la cible en cours (${measure(current, current.state.currentTarget)})`];
  }
  return [];
}

function milestoneErrors(current: ChallengeMutable, milestones: RelayMilestone[]): string[] {
  const errors: string[] = [];
  const awarded = new Set(current.milestoneAwards.map(a => a.target));
  for (const target of awarded) {
    const promised = current.milestones.find(m => m.target === target);
    const kept = milestones.find(m => m.target === target);
    if (!kept || (promised && !sameMilestone(kept, promised))) {
      errors.push(`Palier de récompense ${measure(current, target)} déjà atteint : ni retiré ni modifié`);
    }
  }
  const record = current.state.recordTarget;
  for (const milestone of milestones) {
    if (awarded.has(milestone.target) || current.milestones.some(m => sameMilestone(m, milestone))) continue;
    if (record !== null && milestone.target <= record) {
      errors.push(`Palier de récompense ${measure(current, milestone.target)} : au-dessus du record (${measure(current, record)}), sinon il serait attribué sans avoir été franchi`);
    }
  }
  return errors;
}

/** Ce qu'un défi publié refuse en plus de `parseConfig`, relu sur la dernière version à chaque écriture. */
export function settingsEditErrors(current: ChallengeMutable, next: ChallengeConfig): string[] {
  if (current.status === 'draft') return [];
  const locked = lockedChanges(current.status, current, next);
  return [
    ...(locked.length ? [`Figés depuis la publication : ${locked.map(key => LOCKED_LABELS[key]).join(', ')}`] : []),
    ...finalTargetErrors(current, next.finalTarget),
    ...milestoneErrors(current, next.milestones),
  ];
}

function editedState(current: ChallengeMutable, next: ChallengeConfig, today: string): RelayState {
  const { state } = current;
  const retargeted: RelayState = isCompleted(state) ? state : {
    ...state,
    currentTarget: targetForStreak(next, state.streak),
    resetUndo: state.resetUndo && { ...state.resetUndo, currentTarget: targetForStreak(next, state.resetUndo.streak) },
  };
  return rescheduleReset(next, retargeted, current.resetAfterMissedDays, today);
}

export function applySettingsEdit(current: ChallengeMutable, next: ChallengeConfig, today: string): ChallengeMutable {
  const state = current.status === 'draft' ? initialState(next) : editedState(current, next, today);
  return { ...toMutable(current), ...next, state };
}

const quoted = (text: string) => `« ${text} »`;
const finalLabel = (config: ChallengeConfig) => (config.finalTarget === null ? 'illimitée' : measure(config, config.finalTarget));
const kindsLabel = (config: ChallengeConfig) => config.proofKinds.map(k => KIND_LABELS[k]).join(' + ');
const roleLabel = (roleId: string | null) => (roleId ? `<@&${roleId}>` : 'aucun');
const onOff = (value: boolean) => (value ? 'activé' : 'désactivé');

function milestoneChanges(current: ChallengeMutable, next: ChallengeConfig): string[] {
  const label = (m: RelayMilestone) => `${measure(next, m.target)} → ${m.reward.money} ${rc()}`;
  const lines: string[] = [];
  for (const m of next.milestones) {
    const before = current.milestones.find(c => c.target === m.target);
    if (!before) lines.push(`🎁 Palier de récompense ajouté : ${label(m)}`);
    else if (!sameMilestone(before, m)) lines.push(`🎁 Palier de récompense ${measure(next, m.target)} : ${before.reward.money} → ${m.reward.money} ${rc()}`);
  }
  for (const m of current.milestones) {
    if (!next.milestones.some(n => n.target === m.target)) lines.push(`🎁 Palier de récompense retiré : ${label(m)}`);
  }
  return lines;
}

function resetChange(current: ChallengeMutable, next: ChallengeConfig, nextState: RelayState): string | null {
  if (current.resetAfterMissedDays === next.resetAfterMissedDays) return null;
  const safeDay = lastSafeDay(next, nextState);
  const deadline = safeDay ? ` · la série tient si un palier est validé au plus tard ${formatDay(safeDay)}` : '';
  return `💤 Remise à zéro : après ${plural(current.resetAfterMissedDays, 'jour')} → ${plural(next.resetAfterMissedDays, 'jour')} sans palier${deadline}`;
}

export function describeSettingsChanges(current: ChallengeMutable, next: ChallengeConfig, nextState: RelayState): string[] {
  const lines: (string | null)[] = [
    current.title !== next.title ? `✏️ Intitulé : ${quoted(current.title)} → ${quoted(next.title)}` : null,
    current.rules !== next.rules ? '✏️ Règles modifiées' : null,
    current.unit !== next.unit ? `📏 Unité : ${quoted(current.unit)} → ${quoted(next.unit)}` : null,
    current.firstTarget !== next.firstTarget ? `🎯 Première cible : ${current.firstTarget} → ${next.firstTarget}` : null,
    current.increment !== next.increment ? `🗓️ Incrément : +${current.increment} → +${next.increment}` : null,
    (current.finalTarget ?? null) !== next.finalTarget
      ? `🏁 Cible finale : ${finalLabel(current)} → ${finalLabel(next)} · prochaine cible ${measure(next, nextState.currentTarget)}`
      : null,
    resetChange(current, next, nextState),
    current.playerCooldownDays !== next.playerCooldownDays
      ? `⏳ Délai par joueur : J+${current.playerCooldownDays} → J+${next.playerCooldownDays} · s'applique aussi aux preuves en attente`
      : null,
    kindsLabel(current) !== kindsLabel(next) ? `📎 Preuves acceptées : ${kindsLabel(current)} → ${kindsLabel(next)}` : null,
    current.recapTime !== next.recapTime ? `🕘 Heure du récap : ${current.recapTime} → ${next.recapTime}` : null,
    current.rewardAmount !== next.rewardAmount
      ? `${rc()} Récompense par palier : ${current.rewardAmount} → ${next.rewardAmount} · pour les paliers validés ensuite, les primes déjà dues ne changent pas`
      : null,
    current.allowSelfValidation !== next.allowSelfValidation
      ? `🛡️ Autovalidation : ${current.allowSelfValidation ? 'permise' : 'interdite'} → ${next.allowSelfValidation ? 'permise' : 'interdite'}`
      : null,
    (current.validatorRoleId ?? null) !== next.validatorRoleId
      ? `🛡️ Rôle validateur : ${roleLabel(current.validatorRoleId)} → ${roleLabel(next.validatorRoleId)}`
      : null,
    current.proofOnlyThread !== next.proofOnlyThread
      ? `🧹 Fil réservé aux preuves : ${onOff(current.proofOnlyThread)} → ${onOff(next.proofOnlyThread)}`
      : null,
    ...milestoneChanges(current, next),
  ];
  return lines.filter((line): line is string => line !== null);
}
