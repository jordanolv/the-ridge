import type { ChallengeStatus, ProofStatus, RelayMilestone, RelayState } from '../../../../../src/features/challenges/challenge.types';
import { formatNumber } from '../../../lib/format';
import type { PillTone } from '../shared/AdminControls';

export const CH_STATUS: Record<ChallengeStatus, { tone: PillTone; label: string }> = {
  draft: { tone: 'warn', label: 'Brouillon' },
  publishing: { tone: 'warn', label: 'Publication…' },
  published: { tone: 'ok', label: 'Publié' },
  closed: { tone: 'off', label: 'Terminé' },
};

export const CH_PROOF_STATUS: Record<ProofStatus, string> = {
  pending: '⏳ En attente',
  validating: '🔒 En validation',
  validated: '✅ Validée',
  refused: '❌ Refusée',
  superseded: '⏭️ Close',
  ineligible: '⏳ Pas encore éligible',
};

export const CH_MILESTONE_LIMITS = { count: 5, money: 100, total: 250 };

export function formatMeasure(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined) return '—';
  return unit ? `${formatNumber(value)} ${unit}` : formatNumber(value);
}

export function formatChallengeDay(day: string | null | undefined): string {
  if (!day) return '—';
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export function formatChallengeDate(value: Date | string | null | undefined): string {
  if (!value) return '—';
  return new Date(value).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
}

export function formatTargetSummary(challenge: { finalTarget: number | null; unit: string; state: RelayState }): string {
  if (challenge.state.completedDay) {
    return `🏁 cible finale ${formatMeasure(challenge.finalTarget, challenge.unit)} atteinte le ${formatChallengeDay(challenge.state.completedDay)}`;
  }
  const finalLabel = challenge.finalTarget === null || challenge.finalTarget === undefined ? '♾️' : formatMeasure(challenge.finalTarget, challenge.unit);
  return `🎯 ${formatMeasure(challenge.state.currentTarget, challenge.unit)} → 🏁 ${finalLabel}`;
}

export interface MilestoneDraftRow {
  key: string;
  target: string;
  money: string;
  reached: boolean;
}

export interface MilestoneEditContext {
  milestones: RelayMilestone[];
  record: number | null;
  completed: boolean;
}

const isIntegerText = (raw: string) => raw.trim() !== '' && Number.isInteger(Number(raw));

export function validateMilestones(
  rows: MilestoneDraftRow[],
  firstRaw: string,
  finalRaw: string,
  editContext: MilestoneEditContext | null,
): { errors: string[]; total: number; invalidTargets: Set<string>; invalidMoney: Set<string> } {
  const first = Number(firstRaw);
  const final = finalRaw.trim() === '' ? null : Number(finalRaw);
  const errors: string[] = [];
  const seen = new Set<number>();
  const invalidTargets = new Set<string>();
  const invalidMoney = new Set<string>();
  let total = 0;

  rows.forEach((row, index) => {
    const blank = row.target === '' && row.money === '';
    const target = Number(row.target);
    const money = Number(row.money);
    const record = editContext?.record ?? null;
    const promised = (editContext?.milestones ?? []).some(m => String(m.target) === row.target && String(m.reward.money) === row.money);
    const belowRecord = record !== null && !row.reached && target <= record && !promised;
    const targetOk = blank || (isIntegerText(row.target) && target > first && (final === null || target <= final) && !seen.has(target) && !belowRecord);
    const moneyOk = blank || (isIntegerText(row.money) && money >= 1 && money <= CH_MILESTONE_LIMITS.money);

    if (!targetOk) {
      invalidTargets.add(row.key);
      errors.push(
        seen.has(target)
          ? `Palier ${index + 1} : cible déjà utilisée`
          : belowRecord && isIntegerText(row.target)
            ? `Palier ${index + 1} : au-dessus du record (${formatNumber(record)}), sinon il serait attribué sans avoir été franchi`
            : `Palier ${index + 1} : cible entière au-dessus de la première cible (${formatNumber(first)})${final === null ? '' : ` et au plus la cible finale (${formatNumber(final)})`}`,
      );
    }
    if (!moneyOk) {
      invalidMoney.add(row.key);
      errors.push(`Palier ${index + 1} : récompense entière de 1 à ${CH_MILESTONE_LIMITS.money} 💰 (saisi : ${row.money || 'rien'})`);
    }
    if (!blank) seen.add(target);
    if (Number.isFinite(money)) total += money;
  });

  if (total > CH_MILESTONE_LIMITS.total) {
    errors.push(`Total ${formatNumber(total)} 💰 : ${CH_MILESTONE_LIMITS.total} 💰 au maximum`);
  }

  return { errors, total, invalidTargets, invalidMoney };
}
