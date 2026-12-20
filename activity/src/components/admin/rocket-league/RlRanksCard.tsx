import { FlaskConical, RefreshCw, Save, Trophy } from 'lucide-react';
import type { GuildMeta, RlPodiumCategory, RocketLeagueOverview, RocketLeagueSettingsView } from '../../../../../src/web/admin/admin-sections.types';
import type { AdminApi } from '../../../lib/admin-sections-api';
import { useBranding } from '../../../lib/branding';
import { Card, CardTitle } from '../../ui';
import { ActionButton, CheckRow, Field, Input, Select } from '../shared/AdminControls';
import type { PromptState } from '../shared/AdminDialogs';
import { RlChannelPicker } from './RlChannelPicker';

const PODIUM_CATEGORIES: readonly { id: RlPodiumCategory; label: string }[] = [
  { id: 'wins', label: 'Les plus actifs (victoires)' },
  { id: 'mmr', label: 'Plus grosse montée de MMR' },
  { id: 'mvp', label: 'Meilleur taux de MVP' },
];

interface RlRanksCardProps {
  overview: RocketLeagueOverview;
  draft: RocketLeagueSettingsView;
  meta: GuildMeta;
  api: AdminApi;
  busy: string | null;
  onChange: (updater: (current: RocketLeagueSettingsView) => RocketLeagueSettingsView) => void;
  onChannelCreated: (channel: { id: string; name: string }) => void;
  onPrompt: (prompt: PromptState) => void;
  onNotice: (tone: 'success' | 'error' | 'info', text: string) => void;
  onSave: () => void;
  onTestPodium: () => void;
  onSyncRoles: () => void;
}

export function RlRanksCard({
  overview,
  draft,
  meta,
  api,
  busy,
  onChange,
  onChannelCreated,
  onPrompt,
  onNotice,
  onSave,
  onTestPodium,
  onSyncRoles,
}: RlRanksCardProps) {
  const { currencySymbol } = useBranding();
  const { ranks } = overview;

  const setReward = (category: RlPodiumCategory, place: number, value: number) => {
    onChange(current => {
      const next = [...current.podiumRewards[category]];
      next[place] = value;
      return { ...current, podiumRewards: { ...current.podiumRewards, [category]: next } };
    });
  };

  const setRankRole = (group: string, roleId: string) => {
    onChange(current => {
      const others = current.rankRoles.filter(item => item.group !== group);
      return { ...current, rankRoles: roleId ? [...others, { group, roleId }] : others };
    });
  };

  const podiumStatus = !ranks.lastPodium
    ? 'Aucun podium publié pour l’instant.'
    : ranks.lastPodium.postedAt
      ? `Dernier podium : ${ranks.lastPodium.week}, ${ranks.lastPodium.participants} joueur(s), publié le ${new Date(ranks.lastPodium.postedAt).toLocaleString('fr-FR')}.`
      : `Podium ${ranks.lastPodium.week} calculé mais pas encore publié (${ranks.lastPodium.postAttempts} essai(s)) : voir le journal.`;

  const rolesStatus = ranks.roles.syncedAt
    ? `Dernière synchro : ${new Date(ranks.roles.syncedAt).toLocaleString('fr-FR')}, ${ranks.roles.changed} membre(s) modifié(s). Rien n’est créé : seuls les rôles choisis ici sont attribués.`
    : 'Jamais synchronisés. Rien n’est créé : seuls les rôles choisis ici sont attribués.';

  return (
    <Card delay={140}>
      <CardTitle
        icon={<Trophy size={16} />}
        aside={
          <ActionButton size="sm" variant="primary" busy={busy === 'save'} disabled={busy !== null} icon={<Save size={13} />} onClick={onSave}>
            Enregistrer
          </ActionButton>
        }
      >
        Ranks, podium du lundi et rôles
      </CardTitle>

      <p className="mb-4 text-sm text-white/60">
        {ranks.linked} membre(s) lié(s) avec /rl lier. Les commandes /rl rank et /rl classement marchent sans réglage.
      </p>

      <CheckRow checked={draft.podiumEnabled} onChange={podiumEnabled => onChange(current => ({ ...current, podiumEnabled }))}>
        Publier le podium chaque lundi à 10 h (plus actifs, plus grosse montée de MMR, meilleur taux de MVP)
      </CheckRow>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <RlChannelPicker
          label="Salon du podium (salon ou forum)"
          value={draft.podiumChannelId}
          report={overview.channels.podium}
          meta={meta}
          api={api}
          onChange={podiumChannelId => onChange(current => ({ ...current, podiumChannelId }))}
          onChannelCreated={onChannelCreated}
          onPrompt={onPrompt}
          onNotice={onNotice}
        />

        <Field label="Victoires minimum pour le taux de MVP">
          <Input
            type="number"
            min={1}
            max={50}
            value={draft.podiumMinWins}
            onChange={event => onChange(current => ({ ...current, podiumMinWins: Number(event.target.value || 1) }))}
          />
        </Field>
      </div>

      <div className="mt-4">
        <p className="text-xs text-white/60">
          Récompenses en {currencySymbol} (1ᵉʳ / 2ᵉ / 3ᵉ, de 0 à 50) : une seule par membre et par semaine, la plus haute, 150 {currencySymbol} au plus par semaine pour tout le serveur.
        </p>

        <div className="mt-2.5 flex flex-col gap-2">
          {PODIUM_CATEGORIES.map(({ id, label }) => (
            <div key={id} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <p className="text-xs font-semibold text-white/85">{label}</p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {(['1ᵉʳ', '2ᵉ', '3ᵉ'] as const).map((placeLabel, placeIndex) => (
                  <Field key={placeLabel} label={placeLabel}>
                    <Input
                      type="number"
                      min={0}
                      max={50}
                      value={draft.podiumRewards[id][placeIndex] ?? 0}
                      onChange={event => setReward(id, placeIndex, Number(event.target.value || 0))}
                    />
                  </Field>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <ActionButton size="sm" variant="ghost" busy={busy === 'test-podium'} disabled={busy !== null} icon={<FlaskConical size={13} />} onClick={onTestPodium}>
            Tester le podium
          </ActionButton>
          <p className="text-xs text-white/55">{podiumStatus}</p>
        </div>
      </div>

      <div className="mt-5 border-t border-white/10 pt-4">
        <CheckRow checked={draft.rankRolesEnabled} onChange={rankRolesEnabled => onChange(current => ({ ...current, rankRolesEnabled }))}>
          Rôles de rank (meilleur rank des trois modes, mis à jour chaque jour à 10 h et à la liaison)
        </CheckRow>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {ranks.groups.map(group => {
            const currentRole = draft.rankRoles.find(binding => binding.group === group.id)?.roleId ?? '';
            return (
              <Field
                key={group.id}
                label={
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: group.color }} />
                    {group.label}
                  </span>
                }
              >
                <Select value={currentRole} onChange={event => setRankRole(group.id, event.target.value)}>
                  <option value="">— aucun —</option>
                  {meta.roles.map(role => (
                    <option key={role.id} value={role.id}>
                      @{role.name}
                    </option>
                  ))}
                </Select>
              </Field>
            );
          })}
        </div>

        {ranks.roles.problem && <p className="mt-3 text-xs text-rose-300">⚠️ {ranks.roles.problem}</p>}

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <ActionButton size="sm" variant="ghost" busy={busy === 'sync-roles'} disabled={busy !== null} icon={<RefreshCw size={13} />} onClick={onSyncRoles}>
            Synchroniser les rôles
          </ActionButton>
          <p className="text-xs text-white/55">{rolesStatus}</p>
        </div>
      </div>
    </Card>
  );
}
