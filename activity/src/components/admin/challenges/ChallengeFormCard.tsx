import { Check, Eye, Lock, Plus, Save, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { ChallengeConfig, ChallengeRecord } from '../../../../../src/features/challenges/challenge.types';
import type { ChallengePreviewView, NamedOption } from '../../../../../src/web/admin/admin-sections.types';
import type { ChallengeFormValues } from '../../../lib/admin-sections-api';
import { formatNumber } from '../../../lib/format';
import { useBranding } from '../../../lib/branding';
import { Card, CardTitle } from '../../ui';
import { ActionButton, CheckRow, Field, Input, Select, Textarea } from '../shared/AdminControls';
import { ChallengeMarkdown, ChallengePreview } from './ChallengePreview';
import { CH_MILESTONE_LIMITS, validateMilestones, type MilestoneDraftRow, type MilestoneEditContext } from './challenges.helpers';

interface ChallengeFormCardProps {
  defaults: ChallengeConfig;
  editing: ChallengeRecord | null;
  roles: NamedOption[];
  saving: boolean;
  previewing: boolean;
  preview: ChallengePreviewView | null;
  pendingChanges: string[] | null;
  onCancelEdit: () => void;
  onClearChanges: () => void;
  onPreview: (values: ChallengeFormValues) => void;
  onSave: (values: ChallengeFormValues, isPublishedEdit: boolean) => void;
  onConfirmChanges: (values: ChallengeFormValues) => void;
  onValidationError: (message: string) => void;
}

interface FormState {
  title: string;
  unit: string;
  firstTarget: string;
  finalTarget: string;
  increment: string;
  resetAfterMissedDays: string;
  playerCooldownDays: string;
  recapTime: string;
  rewardAmount: string;
  validatorRoleId: string;
  allowSelfValidation: boolean;
  proofOnlyThread: boolean;
  kindVideo: boolean;
  kindImage: boolean;
  rules: string;
  milestones: MilestoneDraftRow[];
}

function stateFromSource(source: ChallengeConfig | ChallengeRecord): FormState {
  const published = 'status' in source && source.status !== 'draft';
  const reached = new Set(published ? source.milestoneAwards.map(award => award.target) : []);
  return {
    title: source.title ?? '',
    unit: source.unit ?? '',
    firstTarget: String(source.firstTarget ?? ''),
    finalTarget: source.finalTarget === null || source.finalTarget === undefined ? '' : String(source.finalTarget),
    increment: String(source.increment ?? ''),
    resetAfterMissedDays: String(source.resetAfterMissedDays ?? ''),
    playerCooldownDays: String(source.playerCooldownDays ?? ''),
    recapTime: source.recapTime ?? '21:00',
    rewardAmount: String(source.rewardAmount ?? 0),
    validatorRoleId: source.validatorRoleId ?? '',
    allowSelfValidation: Boolean(source.allowSelfValidation),
    proofOnlyThread: Boolean(source.proofOnlyThread),
    kindVideo: (source.proofKinds ?? []).includes('video'),
    kindImage: (source.proofKinds ?? []).includes('image'),
    rules: source.rules ?? '',
    milestones: (source.milestones ?? []).map((milestone, index) => ({
      key: `ms-${index}-${milestone.target}`,
      target: String(milestone.target),
      money: String(milestone.reward.money),
      reached: reached.has(milestone.target),
    })),
  };
}

export function ChallengeFormCard({
  defaults,
  editing,
  roles,
  saving,
  previewing,
  preview,
  pendingChanges,
  onCancelEdit,
  onClearChanges,
  onPreview,
  onSave,
  onConfirmChanges,
  onValidationError,
}: ChallengeFormCardProps) {
  const { currencySymbol } = useBranding();
  const [form, setForm] = useState<FormState>(() => stateFromSource(editing ?? defaults));

  useEffect(() => {
    setForm(stateFromSource(editing ?? defaults));
  }, [editing, defaults]);

  const isPublished = Boolean(editing && editing.status !== 'draft');
  const editContext: MilestoneEditContext | null = useMemo(
    () => (editing && isPublished ? { milestones: editing.milestones, record: editing.state.recordTarget, completed: Boolean(editing.state.completedDay) } : null),
    [editing, isPublished],
  );

  const milestoneCheck = useMemo(
    () => validateMilestones(form.milestones, form.firstTarget, form.finalTarget, editContext),
    [form.milestones, form.firstTarget, form.finalTarget, editContext],
  );

  const patch = (update: Partial<FormState>) => {
    setForm(current => ({ ...current, ...update }));
    if (pendingChanges) onClearChanges();
  };

  const toPayload = (): ChallengeFormValues => ({
    title: form.title,
    unit: form.unit,
    rules: form.rules,
    firstTarget: form.firstTarget,
    finalTarget: form.finalTarget,
    increment: form.increment,
    resetAfterMissedDays: form.resetAfterMissedDays,
    playerCooldownDays: form.playerCooldownDays,
    recapTime: form.recapTime,
    rewardAmount: form.rewardAmount,
    allowSelfValidation: form.allowSelfValidation,
    validatorRoleId: form.validatorRoleId,
    proofOnlyThread: form.proofOnlyThread,
    proofKinds: [form.kindVideo && 'video', form.kindImage && 'image'].filter(Boolean),
    milestones: form.milestones
      .filter(row => row.target !== '' || row.money !== '')
      .map(row => ({ target: row.target, reward: { money: row.money } })),
  });

  const guardMilestones = () => {
    if (milestoneCheck.errors.length === 0) return true;
    onValidationError(`Paliers de récompense à corriger : ${milestoneCheck.errors.join(' · ')}`);
    return false;
  };

  const addMilestone = () => {
    if (form.milestones.length >= CH_MILESTONE_LIMITS.count) {
      onValidationError(`${CH_MILESTONE_LIMITS.count} paliers de récompense au maximum.`);
      return;
    }
    patch({
      milestones: [...form.milestones, { key: `ms-${Date.now()}-${Math.random()}`, target: '', money: '', reached: false }],
    });
  };

  const updateMilestone = (key: string, field: 'target' | 'money', value: string) => {
    patch({
      milestones: form.milestones.map(row => (row.key === key ? { ...row, [field]: value } : row)),
    });
  };

  const removeMilestone = (key: string) => {
    patch({ milestones: form.milestones.filter(row => row.key !== key) });
  };

  const lockedLabel = (text: string, locked: boolean) => (
    <span className="inline-flex items-center gap-1">
      {locked && <Lock size={11} className="text-amber-300" />}
      {text}
    </span>
  );

  return (
    <Card delay={100}>
      <CardTitle
        aside={
          editing && (
            <ActionButton size="sm" variant="ghost" icon={<X size={13} />} onClick={onCancelEdit}>
              Annuler la modification
            </ActionButton>
          )
        }
      >
        {editing ? `Modifier « ${editing.title} »` : 'Nouveau relais quotidien'}
      </CardTitle>

      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Intitulé *">
          <Input maxLength={80} placeholder="Relais vitesse" value={form.title} onChange={event => patch({ title: event.target.value })} />
        </Field>
        <Field label={lockedLabel('Unité', isPublished)}>
          <Input maxLength={16} disabled={isPublished} value={form.unit} onChange={event => patch({ unit: event.target.value })} />
        </Field>
        <Field label={lockedLabel('Première cible', isPublished)}>
          <Input type="number" min={0} disabled={isPublished} value={form.firstTarget} onChange={event => patch({ firstTarget: event.target.value })} />
        </Field>
        <Field label={lockedLabel('Cible finale (vide = illimité)', Boolean(editContext?.completed))}>
          <Input
            type="number"
            min={0}
            placeholder="illimité"
            disabled={Boolean(editContext?.completed)}
            value={form.finalTarget}
            onChange={event => patch({ finalTarget: event.target.value })}
          />
        </Field>
        <Field label={lockedLabel('Incrément par palier', isPublished)}>
          <Input type="number" min={1} disabled={isPublished} value={form.increment} onChange={event => patch({ increment: event.target.value })} />
        </Field>
        <Field label="Remise à zéro après (jours sans palier)">
          <Input type="number" min={1} max={30} value={form.resetAfterMissedDays} onChange={event => patch({ resetAfterMissedDays: event.target.value })} />
        </Field>
        <Field label="Délai par joueur (validé à J → éligible à J+N)">
          <Input type="number" min={1} max={30} value={form.playerCooldownDays} onChange={event => patch({ playerCooldownDays: event.target.value })} />
        </Field>
        <Field label="Heure du récap (Paris)">
          <Input type="time" value={form.recapTime} onChange={event => patch({ recapTime: event.target.value })} />
        </Field>
        <Field label={`Récompense par palier (0–50 ${currencySymbol})`}>
          <Input type="number" min={0} max={50} value={form.rewardAmount} onChange={event => patch({ rewardAmount: event.target.value })} />
        </Field>
        <Field label="Rôle validateur Challenges">
          <Select value={form.validatorRoleId} onChange={event => patch({ validatorRoleId: event.target.value })}>
            <option value="">— aucun (admins seulement) —</option>
            {roles.map(role => (
              <option key={role.id} value={role.id}>
                @{role.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="mt-4 flex flex-col gap-2.5">
        <CheckRow checked={form.allowSelfValidation} onChange={allowSelfValidation => patch({ allowSelfValidation })}>
          Autoriser l’autovalidation (l’auteur d’une preuve peut la valider lui-même)
        </CheckRow>
        <CheckRow checked={form.proofOnlyThread} onChange={proofOnlyThread => patch({ proofOnlyThread })}>
          Fil réservé aux preuves : le bot supprime les messages sans pièce jointe acceptée ni lien (admins et rôle validateur exceptés)
        </CheckRow>
        <div className="flex flex-wrap items-center gap-4 pt-1 text-sm text-white/70">
          <span className="text-xs font-medium text-white/55">Preuves acceptées :</span>
          <CheckRow checked={form.kindVideo} onChange={kindVideo => patch({ kindVideo })}>
            Vidéo
          </CheckRow>
          <CheckRow checked={form.kindImage} onChange={kindImage => patch({ kindImage })}>
            Capture
          </CheckRow>
        </div>
      </div>

      <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-white/75">
            Paliers de récompense collectifs (max {CH_MILESTONE_LIMITS.count} paliers, {CH_MILESTONE_LIMITS.money} 💰 chacun, {CH_MILESTONE_LIMITS.total} 💰 au total)
          </p>
          <ActionButton size="sm" variant="ghost" icon={<Plus size={13} />} onClick={addMilestone}>
            Ajouter un palier
          </ActionButton>
        </div>

        {form.milestones.length > 0 && (
          <div className="mt-3 flex flex-col gap-2">
            {form.milestones.map(row => (
              <div key={row.key} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2">
                <Input
                  type="number"
                  step={1}
                  placeholder="Cible (ex. 100)"
                  aria-label="Cible"
                  disabled={row.reached}
                  value={row.target}
                  onChange={event => updateMilestone(row.key, 'target', event.target.value)}
                  className={milestoneCheck.invalidTargets.has(row.key) ? 'border-rose-400/70' : ''}
                />
                <Input
                  type="number"
                  step={1}
                  min={1}
                  max={CH_MILESTONE_LIMITS.money}
                  placeholder={`1 à ${CH_MILESTONE_LIMITS.money} 💰`}
                  aria-label="Récompense"
                  disabled={row.reached}
                  value={row.money}
                  onChange={event => updateMilestone(row.key, 'money', event.target.value)}
                  className={milestoneCheck.invalidMoney.has(row.key) ? 'border-rose-400/70' : ''}
                />
                {row.reached ? (
                  <span className="px-2 text-xs font-semibold text-emerald-300">✅ atteint</span>
                ) : (
                  <button
                    type="button"
                    aria-label="Retirer ce palier"
                    onClick={() => removeMilestone(row.key)}
                    className="rounded-lg border border-white/10 p-2 text-white/60 transition hover:bg-white/10 hover:text-white"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            ))}
            <p className={`text-xs font-semibold ${milestoneCheck.total > CH_MILESTONE_LIMITS.total ? 'text-rose-300' : 'text-white/65'}`}>
              Total : {formatNumber(milestoneCheck.total)} / {CH_MILESTONE_LIMITS.total} 💰
            </p>
            {milestoneCheck.errors.length > 0 && (
              <div className="flex flex-col gap-1 text-xs text-rose-300">
                {milestoneCheck.errors.map(error => (
                  <p key={error}>⚠️ {error}</p>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <div className="mt-4">
        <Field label="Règles">
          <Textarea
            rows={4}
            maxLength={1500}
            placeholder="Ce qui compte comme preuve valide…"
            value={form.rules}
            onChange={event => patch({ rules: event.target.value })}
          />
        </Field>
      </div>

      {isPublished && (
        <p className="mt-3 rounded-xl border border-amber-300/25 bg-amber-300/8 px-3 py-2 text-xs text-amber-100">
          🔒 Défi publié : <strong>unité, première cible et incrément</strong> sont figés. Le reste se modifie : cible finale au-dessus de la cible en cours, paliers non encore atteints au-dessus du record, prime pour les paliers suivants. Une remise à zéro raccourcie ne compte pas les jours déjà manqués.
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <ActionButton
          variant="ghost"
          busy={previewing}
          disabled={saving}
          icon={<Eye size={15} />}
          onClick={() => guardMilestones() && onPreview(toPayload())}
        >
          Prévisualiser
        </ActionButton>
        <ActionButton
          variant="success"
          busy={saving}
          disabled={previewing}
          icon={<Save size={15} />}
          onClick={() => guardMilestones() && onSave(toPayload(), isPublished)}
        >
          {editing ? (isPublished ? 'Vérifier les modifications' : 'Enregistrer') : 'Enregistrer le brouillon'}
        </ActionButton>
      </div>

      {pendingChanges && (
        <div className="mt-4 rounded-xl border border-glow-violet/35 bg-glow-violet/10 p-3.5">
          <p className="mb-2 text-sm font-bold text-white">Ce qui change</p>
          <ChallengeMarkdown text={pendingChanges.join('\n')} roles={roles} />
          <div className="mt-3 flex flex-wrap gap-2">
            <ActionButton size="sm" variant="success" busy={saving} icon={<Check size={14} />} onClick={() => guardMilestones() && onConfirmChanges(toPayload())}>
              Confirmer
            </ActionButton>
            <ActionButton size="sm" variant="ghost" disabled={saving} onClick={onClearChanges}>
              Annuler
            </ActionButton>
          </div>
        </div>
      )}

      {preview && <ChallengePreview preview={preview} roles={roles} />}
    </Card>
  );
}
