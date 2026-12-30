import { Minus, Plus } from 'lucide-react';
import { useState } from 'react';
import { ARCHETYPES, CAR_BODIES, CAR_COLORS, DECALS, DEFAULT_CAR, HITBOX_LABELS, HITBOX_TRAITS, STAT_BUDGET, STAT_LABELS, STAT_MAX, STAT_MIN, statTotal } from '../../../../../../src/features/arena/modules/rocket-league/rocket-league.rules';
import {
  KICKOFF_CAR_BODIES,
  KICKOFF_DECALS,
  KICKOFF_STATS,
  type KickoffCar,
  type KickoffCarBody,
  type KickoffProfile,
  type KickoffStat,
  type KickoffStats,
} from '../../../../../../src/features/arena/modules/rocket-league/rocket-league.types';
import type { ArenaProfileRecord } from '../../../../../../src/features/arena/arena.types';
import { Card, CardTitle } from '../../../ui';
import { CarPreview } from './CarPreview';
import { CarSprite } from './CarSprite';

import type { ProfileAction } from '../module';

const signed = (value: number) => `${value > 0 ? '+' : '−'}${String(Math.abs(value)).replace('.', ',')}`;

function hitboxTraits(body: KickoffCarBody): string {
  const traits = Object.entries(HITBOX_TRAITS[CAR_BODIES[body].hitbox]) as [KickoffStat, number][];
  if (traits.length === 0) return 'Gabarit de référence, sans bonus ni malus';
  return traits.map(([stat, value]) => `${signed(value)} ${STAT_LABELS[stat].label}`).join(' · ');
}

function StatRow({ stat, value, remaining, onChange }: { stat: KickoffStat; value: number; remaining: number; onChange: (value: number) => void }) {
  const meta = STAT_LABELS[stat];
  return (
    <div className="flex items-center gap-3" data-testid={`kickoff-stat-${stat}`}>
      <div className="w-36 shrink-0">
        <p className="text-sm font-semibold">
          {meta.emoji} {meta.label}
        </p>
        <p className="text-[11px] leading-tight text-white/45">{meta.hint}</p>
      </div>
      <button
        type="button"
        aria-label={`Retirer un point en ${meta.label}`}
        onClick={() => onChange(value - 1)}
        disabled={value <= STAT_MIN}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] transition hover:bg-white/10 disabled:opacity-30"
      >
        <Minus size={13} />
      </button>
      <div className="flex flex-1 gap-1" aria-hidden="true">
        {Array.from({ length: STAT_MAX }, (_, index) => (
          <span key={index} className={`h-3 flex-1 rounded-sm ${index < value ? 'bg-gradient-to-r from-glow-cyan to-glow-violet' : 'bg-white/10'}`} />
        ))}
      </div>
      <button
        type="button"
        aria-label={`Ajouter un point en ${meta.label}`}
        onClick={() => onChange(value + 1)}
        disabled={value >= STAT_MAX || remaining <= 0}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.05] transition hover:bg-white/10 disabled:opacity-30"
      >
        <Plus size={13} />
      </button>
      <span className="w-5 text-right text-sm font-black tabular-nums">{value}</span>
    </div>
  );
}

function ColorPicker({ label, value, onChange }: { label: string; value: string; onChange: (color: string) => void }) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-semibold text-white/55">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {CAR_COLORS.map(color => (
          <button
            key={color}
            type="button"
            aria-label={`${label} ${color}`}
            aria-pressed={color === value}
            onClick={() => onChange(color)}
            className={`h-7 w-7 rounded-full border-2 transition ${color === value ? 'scale-110 border-white' : 'border-white/10 hover:border-white/40'}`}
            style={{ background: color }}
          />
        ))}
      </div>
    </div>
  );
}

export function PilotBuilder({
  profile,
  name,
  canJoin,
  busy,
  onSubmit,
}: {
  profile: ArenaProfileRecord<KickoffProfile> | null;
  name: string;
  canJoin: boolean;
  busy: boolean;
  onSubmit: (input: KickoffProfile, action: ProfileAction) => void;
}) {
  const [stats, setStats] = useState<KickoffStats>(profile?.profile.stats ?? ARCHETYPES[4].stats);
  const [car, setCar] = useState<KickoffCar>(profile?.profile.car ?? DEFAULT_CAR);
  const remaining = STAT_BUDGET - statTotal(stats);
  const archetype = ARCHETYPES.find(candidate => KICKOFF_STATS.every(stat => candidate.stats[stat] === stats[stat]));
  const valid = remaining === 0;

  const setStat = (stat: KickoffStat, value: number) => setStats(current => ({ ...current, [stat]: Math.min(STAT_MAX, Math.max(STAT_MIN, value)) }));

  return (
    <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
      <Card>
        <CardTitle aside={<span className={`text-xs font-bold tabular-nums ${remaining === 0 ? 'text-emerald-300' : 'text-amber-300'}`} data-testid="kickoff-budget">{remaining} pt{Math.abs(remaining) > 1 ? 's' : ''} à répartir</span>}>
          Stats du pilote
        </CardTitle>
        <div className="mb-4 flex flex-wrap gap-1.5">
          {ARCHETYPES.map(candidate => (
            <button
              key={candidate.id}
              type="button"
              onClick={() => setStats(candidate.stats)}
              aria-pressed={archetype?.id === candidate.id}
              title={candidate.pitch}
              className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                archetype?.id === candidate.id ? 'border-glow-cyan/50 bg-glow-cyan/10 text-white' : 'border-white/10 bg-white/[0.04] text-white/65 hover:text-white'
              }`}
            >
              {candidate.emoji} {candidate.label}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-3">
          {KICKOFF_STATS.map(stat => (
            <StatRow key={stat} stat={stat} value={stats[stat]} remaining={remaining} onChange={value => setStat(stat, value)} />
          ))}
        </div>
        <p className="mt-4 text-xs text-white/45">
          {STAT_BUDGET} points à répartir, de {STAT_MIN} à {STAT_MAX} par stat. Aucun profil ne gagne à coup sûr : la Muraille gêne les buteurs, le Démolisseur fait tomber la Muraille, le Voltigeur passe au-dessus du Démolisseur.
        </p>
      </Card>

      <Card delay={60}>
        <CardTitle>Voiture</CardTitle>
        <div className="mb-3 flex flex-col items-center gap-1 rounded-2xl bg-gradient-to-b from-white/[0.06] to-transparent py-3">
          <CarPreview car={car} />
          <p className="mt-1 font-bold">{name}</p>
          <p className="text-xs text-white/45">
            {CAR_BODIES[car.body].label} · {archetype ? `${archetype.emoji} ${archetype.label}` : 'Profil sur mesure'}
          </p>
          <p className="text-[11px] text-white/45" data-testid="kickoff-hitbox">
            {HITBOX_LABELS[CAR_BODIES[car.body].hitbox]} : {hitboxTraits(car.body)}
          </p>
        </div>
        <div className="mb-3 grid grid-cols-2 gap-1.5" data-testid="kickoff-bodies">
          {KICKOFF_CAR_BODIES.map(body => (
            <button
              key={body}
              type="button"
              onClick={() => setCar(current => ({ ...current, body }))}
              aria-pressed={car.body === body}
              aria-label={`${CAR_BODIES[body].label} (${HITBOX_LABELS[CAR_BODIES[body].hitbox]})`}
              className={`flex items-center gap-2 rounded-xl border px-2 py-1.5 text-left transition ${
                car.body === body ? 'border-glow-cyan/50 bg-glow-cyan/10' : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07]'
              }`}
            >
              <CarSprite car={{ ...car, body }} size={52} className="shrink-0" />
              <span className="min-w-0">
                <span className="block text-xs font-bold">{CAR_BODIES[body].label}</span>
                <span className="block text-[10px] leading-tight text-white/45">{CAR_BODIES[body].pitch}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-3">
          <ColorPicker label="Carrosserie" value={car.primary} onChange={primary => setCar(current => ({ ...current, primary }))} />
          <ColorPicker label="Liseré" value={car.accent} onChange={accent => setCar(current => ({ ...current, accent }))} />
          <div>
            <p className="mb-1.5 text-xs font-semibold text-white/55">Décor</p>
            <div className="flex flex-wrap gap-1.5" data-testid="kickoff-decals">
              {KICKOFF_DECALS.map(decal => (
                <button
                  key={decal}
                  type="button"
                  onClick={() => setCar(current => ({ ...current, decal }))}
                  aria-pressed={car.decal === decal}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                    car.decal === decal ? 'border-glow-cyan/50 bg-glow-cyan/10 text-white' : 'border-white/10 bg-white/[0.03] text-white/65 hover:text-white'
                  }`}
                >
                  {DECALS[decal]}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {canJoin && (
            <button
              type="button"
              disabled={!valid || busy}
              onClick={() => onSubmit({ stats, car }, 'save-and-join')}
              data-testid="kickoff-join"
              className="flex-1 rounded-xl bg-gradient-to-r from-glow-cyan to-glow-violet px-4 py-2 text-sm font-bold text-slate-950 transition disabled:opacity-40"
            >
              Enregistrer et m’inscrire
            </button>
          )}
          <button
            type="button"
            disabled={!valid || busy}
            onClick={() => onSubmit({ stats, car }, 'save')}
            data-testid="kickoff-save"
            className="flex-1 rounded-xl border border-white/15 px-4 py-2 text-sm font-semibold text-white/80 transition hover:bg-white/5 disabled:opacity-40"
          >
            Enregistrer le pilote
          </button>
        </div>
      </Card>
    </div>
  );
}
