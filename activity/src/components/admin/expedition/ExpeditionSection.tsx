import { Mountain, RotateCcw, Save } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  EXPEDITION_CATEGORIES,
  EXPEDITION_CATEGORY_META,
  EXPEDITION_RARITIES,
  type ExpeditionCategory,
  type ExpeditionCategoryRules,
  type ExpeditionRules,
} from '../../../../../src/features/expedition/expedition.types';
import type { ExpeditionAdminView } from '../../../../../src/features/expedition/services/expedition-admin.service';
import { errorText } from '../../../lib/admin-sections-api';
import { expeditionAdminApi } from '../../../lib/expedition-admin-api';
import type { Session } from '../../../lib/session';
import { Card, CardTitle, LoadFailure, Skeleton } from '../../ui';
import { ActionButton, Field, Input, NoticeBanner, StatusPill, useNotice } from '../shared/AdminControls';

const RARITY_LABELS = { common: 'Commune', rare: 'Rare', epic: 'Épique', legendary: 'Légendaire' } as const;

const numberOf = (value: string) => (value.trim() === '' ? Number.NaN : Number(value));

function CategoryCard({
  category,
  rules,
  defaults,
  pricesCharged,
  onChange,
}: {
  category: ExpeditionCategory;
  rules: ExpeditionCategoryRules;
  defaults: ExpeditionCategoryRules;
  pricesCharged: boolean;
  onChange: (next: ExpeditionCategoryRules) => void;
}) {
  const meta = EXPEDITION_CATEGORY_META[category];
  const total = EXPEDITION_RARITIES.reduce((sum, rarity) => sum + (rules.rarityWeights[rarity] || 0), 0);
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold text-white">
          {meta.emoji} {meta.label}
        </p>
        <span className="text-xs text-white/45">Proposé : {defaults.durationMinutes / 60} h</span>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Durée (heures)">
          <Input type="number" min={0} step={0.5} value={rules.durationMinutes / 60} onChange={event => onChange({ ...rules, durationMinutes: Math.round(numberOf(event.target.value) * 60) })} />
        </Field>
        <Field label="Chance de booster (%)">
          <Input type="number" min={0} max={100} step={0.5} value={rules.boosterChancePercent} onChange={event => onChange({ ...rules, boosterChancePercent: numberOf(event.target.value) })} />
        </Field>
        <Field label="Fragments min">
          <Input type="number" min={0} value={rules.fragments.min} onChange={event => onChange({ ...rules, fragments: { ...rules.fragments, min: numberOf(event.target.value) } })} />
        </Field>
        <Field label="Fragments max">
          <Input type="number" min={0} value={rules.fragments.max} onChange={event => onChange({ ...rules, fragments: { ...rules.fragments, max: numberOf(event.target.value) } })} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {EXPEDITION_RARITIES.map(rarity => (
          <Field key={rarity} label={RARITY_LABELS[rarity]} hint={total > 0 ? `${Math.round(((rules.rarityWeights[rarity] || 0) / total) * 100)} %` : undefined}>
            <Input
              type="number"
              min={0}
              value={rules.rarityWeights[rarity]}
              onChange={event => onChange({ ...rules, rarityWeights: { ...rules.rarityWeights, [rarity]: numberOf(event.target.value) } })}
            />
          </Field>
        ))}
      </div>
      <Field
        label={pricesCharged ? 'Tarif débité au départ' : 'Tarif envisagé (non débité)'}
        hint={pricesCharged ? 'Bot de test : chaque départ débite ce montant du solde.' : 'Proposition à arbitrer : aucun départ ne coûte rien sur ce bot.'}
      >
        <Input type="number" min={0} value={rules.proposedPrice} onChange={event => onChange({ ...rules, proposedPrice: numberOf(event.target.value) })} />
      </Field>
    </div>
  );
}

export function ExpeditionSection({ session }: { session: Session }) {
  const api = useMemo(() => expeditionAdminApi(session), [session]);
  const { notice, notify, clear } = useNotice();
  const [view, setView] = useState<ExpeditionAdminView | null>(null);
  const [draft, setDraft] = useState<ExpeditionRules | null>(null);
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [saving, setSaving] = useState(false);

  const apply = useCallback((next: ExpeditionAdminView) => {
    setView(next);
    setDraft(structuredClone(next.rules));
    setStatus('ready');
  }, []);

  const load = useCallback(async () => {
    try {
      apply(await api.load());
    } catch (error) {
      console.error(error);
      setStatus(current => (current === 'ready' ? 'ready' : 'error'));
      notify('error', errorText(error));
    }
  }, [api, apply, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (rules: ExpeditionRules) => {
    setSaving(true);
    try {
      apply(await api.save(rules));
      notify('success', 'Réglages enregistrés : ils valent pour les prochains départs.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setSaving(false);
    }
  };

  if (status === 'loading') return <Skeleton className="h-64" />;
  if (status === 'error' || !view || !draft) return <LoadFailure onRetry={() => void load()} />;

  const dirty = JSON.stringify(draft) !== JSON.stringify(view.rules);

  return (
    <div className="flex flex-col gap-4">
      <NoticeBanner notice={notice} onClose={clear} />
      <Card>
        <CardTitle icon={<Mountain size={16} />} aside={view.pricesCharged ? <StatusPill tone="warn">Tarifs débités (bot de test)</StatusPill> : <StatusPill tone="off">Tarifs non débités</StatusPill>}>
          Expédition
        </CardTitle>
        <p className="text-sm text-white/60">
          Un membre part depuis le bouton 🏔️ Expédition du Refuge, une seule expédition à la fois. La montagne, les fragments TCG et le booster sont tirés au départ ;
          le retour est automatique et annoncé dans le salon d’activité. Les valeurs proposées sont provisoires : une expédition déjà partie garde son tirage.
        </p>
        <div className="mt-4 grid gap-3 lg:grid-cols-3">
          {EXPEDITION_CATEGORIES.map(category => (
            <CategoryCard
              key={category}
              category={category}
              rules={draft[category]}
              defaults={view.defaults[category]}
              pricesCharged={view.pricesCharged}
              onChange={next => setDraft(current => (current ? { ...current, [category]: next } : current))}
            />
          ))}
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <ActionButton variant="primary" busy={saving} disabled={!dirty} icon={<Save size={15} />} onClick={() => void save(draft)}>
            Enregistrer
          </ActionButton>
          <ActionButton variant="ghost" disabled={saving} icon={<RotateCcw size={15} />} onClick={() => void save(structuredClone(view.defaults))}>
            Revenir aux valeurs proposées
          </ActionButton>
        </div>
      </Card>
    </div>
  );
}
