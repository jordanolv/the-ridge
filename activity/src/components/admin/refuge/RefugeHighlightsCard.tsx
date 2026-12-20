import { Save, Sparkles } from 'lucide-react';
import type { RefugeHighlights, RefugeSettings } from '../../../../../src/features/refuge/refuge.types';
import { Card, CardTitle } from '../../ui';
import { useInstanceFeatures } from '../../../lib/branding';
import { ActionButton, CheckRow, Field, Input } from '../shared/AdminControls';

interface RefugeHighlightsCardProps {
  highlights: RefugeHighlights;
  milestonesText: string;
  busy: boolean;
  onMilestonesTextChange: (value: string) => void;
  onChange: (updater: (current: RefugeSettings) => RefugeSettings) => void;
  onSave: () => void;
}

export function RefugeHighlightsCard({ highlights, milestonesText, busy, onMilestonesTextChange, onChange, onSave }: RefugeHighlightsCardProps) {
  const { rocketLeague } = useInstanceFeatures();
  const update = (patch: Partial<RefugeHighlights>) => {
    onChange(current => ({ ...current, highlights: { ...current.highlights, ...patch } }));
  };

  return (
    <Card delay={160}>
      <CardTitle
        icon={<Sparkles size={16} />}
        aside={
          <ActionButton size="sm" variant="primary" busy={busy} onClick={onSave} icon={<Save size={13} />}>
            Enregistrer
          </ActionButton>
        }
      >
        Vie du serveur (annonces automatiques)
      </CardTitle>

      <div className="flex flex-col gap-3">
        <CheckRow checked={highlights.enabled} onChange={enabled => update({ enabled })}>
          <span className="font-semibold text-white">Annonces automatiques activées</span>
        </CheckRow>

        <div className="flex flex-wrap gap-x-5 gap-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
          {rocketLeague && (
            <CheckRow checked={highlights.rlRankUpEnabled} onChange={rlRankUpEnabled => update({ rlRankUpEnabled })}>
              Montée de rank Rocket League
            </CheckRow>
          )}
          <CheckRow checked={highlights.leaderboardLeaderEnabled} onChange={leaderboardLeaderEnabled => update({ leaderboardLeaderEnabled })}>
            Nouveau n°1 du classement
          </CheckRow>
          <CheckRow checked={highlights.dailyStreakEnabled} onChange={dailyStreakEnabled => update({ dailyStreakEnabled })}>
            Paliers de série Daily
          </CheckRow>
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Paliers de série Daily (jours, séparés par des virgules)">
            <Input value={milestonesText} placeholder="7, 14, 30, 60, 100" onChange={event => onMilestonesTextChange(event.target.value)} />
          </Field>
          <Field label="Délai minimum entre deux annonces (secondes)">
            <Input
              type="number"
              min={0}
              step={60}
              value={highlights.highlightCooldownSeconds}
              onChange={event => update({ highlightCooldownSeconds: Number(event.target.value || 0) })}
            />
          </Field>
        </div>
      </div>
    </Card>
  );
}
