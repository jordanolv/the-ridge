import { FlaskConical, Rocket, Save } from 'lucide-react';
import type { GuildMeta, RocketLeagueOverview, RocketLeagueSettingsView } from '../../../../../src/web/admin/admin-sections.types';
import type { AdminApi } from '../../../lib/admin-sections-api';
import { Card, CardTitle } from '../../ui';
import { ActionButton, CheckRow, Field, Select } from '../shared/AdminControls';
import type { PromptState } from '../shared/AdminDialogs';
import { RlChannelPicker } from './RlChannelPicker';

interface RlTournamentsCardProps {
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
  onTestAnnounce: () => void;
}

export function RlTournamentsCard({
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
  onTestAnnounce,
}: RlTournamentsCardProps) {
  const modes = [...new Set([...overview.knownModes, ...draft.modes])];

  const toggleMode = (mode: string, checked: boolean) => {
    onChange(current => ({
      ...current,
      modes: checked ? [...new Set([...current.modes, mode])] : current.modes.filter(item => item !== mode),
    }));
  };

  const toggleSize = (size: number, checked: boolean) => {
    onChange(current => ({
      ...current,
      teamSizes: checked ? [...new Set([...current.teamSizes, size])] : current.teamSizes.filter(item => item !== size),
    }));
  };

  const lastSync = !overview.lastSync
    ? 'Planning jamais récupéré.'
    : overview.lastSync.outcome === 'synced'
      ? `Dernière synchro Prime : ${new Date(overview.lastSync.at).toLocaleString('fr-FR')} ✅`
      : `Dernière synchro Prime : ${new Date(overview.lastSync.at).toLocaleString('fr-FR')} ⚠️ échec (${overview.lastSync.error ?? 'inconnu'}), ${overview.lastSync.estimatedAdded} créneau(x) estimé(s).`;

  const nextSync = new Date(overview.nextSync).toLocaleString('fr-FR', {
    timeZone: 'Europe/Paris',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <Card delay={40}>
      <CardTitle
        icon={<Rocket size={16} />}
        aside={
          <ActionButton size="sm" variant="primary" busy={busy === 'save'} disabled={busy !== null} icon={<Save size={13} />} onClick={onSave}>
            Enregistrer
          </ActionButton>
        }
      >
        Tournois Rocket League (Europe · PC)
      </CardTitle>

      <CheckRow checked={draft.enabled} onChange={enabled => onChange(current => ({ ...current, enabled }))}>
        Annonces activées (une seule, 30 min avant le tournoi principal, avec le rôle et la seconde chance)
      </CheckRow>

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <RlChannelPicker
          label="Salon des annonces (salon ou forum)"
          value={draft.channelId}
          report={overview.channels.reminders}
          meta={meta}
          api={api}
          onChange={channelId => onChange(current => ({ ...current, channelId }))}
          onChannelCreated={onChannelCreated}
          onPrompt={onPrompt}
          onNotice={onNotice}
        />

        <Field label="Rôle à mentionner">
          <Select value={draft.roleId ?? ''} onChange={event => onChange(current => ({ ...current, roleId: event.target.value || null }))}>
            <option value="">— aucun —</option>
            {meta.roles.map(role => (
              <option key={role.id} value={role.id}>
                @{role.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="mt-4">
        <p className="text-xs font-medium text-white/60">Modes suivis (aucun coché = tous)</p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
          {modes.map(mode => (
            <CheckRow key={mode} checked={draft.modes.includes(mode)} onChange={checked => toggleMode(mode, checked)}>
              {mode}
            </CheckRow>
          ))}
        </div>
      </div>

      <div className="mt-4">
        <p className="text-xs font-medium text-white/60">Tailles d’équipe (aucune cochée = toutes)</p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">
          {overview.teamSizes.map(size => (
            <CheckRow key={size} checked={draft.teamSizes.includes(size)} onChange={checked => toggleSize(size, checked)}>
              {size}v{size}
            </CheckRow>
          ))}
        </div>
      </div>

      <p className="mt-4 text-xs text-white/55">
        {lastSync} Synchros à {overview.syncTimes.join(', ')} (heure de Paris), une tentative chacune ; prochaine : {nextSync}.
      </p>

      <div className="mt-4 flex flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-white/60">
          Poste dans le salon des annonces une copie « [TEST] » du prochain tournoi (ou d’un tournoi factice), sans notifier le rôle ni toucher au vrai tournoi.
        </p>
        <ActionButton size="sm" variant="ghost" busy={busy === 'test-announce'} disabled={busy !== null} icon={<FlaskConical size={13} />} onClick={onTestAnnounce}>
          Tester l’annonce
        </ActionButton>
      </div>
    </Card>
  );
}
