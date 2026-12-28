import { Megaphone, Save } from 'lucide-react';
import { ECHOLESS_REFUGE_ACTION_KEYS, type PublicEchoMode, type RefugeActionKey, type RefugeSettings, type RefugeTargetChannel } from '../../../../../src/features/refuge/refuge.types';
import type { RefugeAdminSnapshot } from '../../../../../src/web/admin/admin-sections.types';
import { Card, CardTitle } from '../../ui';
import { useInstanceFeatures } from '../../../lib/branding';
import { ActionButton, CheckRow, Field, Input, Select } from '../shared/AdminControls';
import { refugeChannelLabel, RefugeChannelOptions } from './RefugePanelCard';

export const REFUGE_TARGETS: readonly { key: RefugeTargetChannel; label: string }[] = [
  { key: 'activityChannelId', label: 'Salon activité / commandes' },
  { key: 'rocketLeagueChannelId', label: 'Salon ou fil Rocket League' },
  { key: 'collectionChannelId', label: 'Salon collection' },
  { key: 'challengesChannelId', label: 'Salon challenges' },
];

const ECHO_MODES: readonly { value: PublicEchoMode; label: string }[] = [
  { value: 'off', label: 'Désactivé' },
  { value: 'always', label: 'Toujours' },
  { value: 'milestone_only', label: 'Paliers uniquement' },
];

interface RefugeEchoCardProps {
  snapshot: RefugeAdminSnapshot;
  draft: RefugeSettings;
  busy: boolean;
  onChange: (updater: (current: RefugeSettings) => RefugeSettings) => void;
  onSave: () => void;
}

export function RefugeEchoCard({ snapshot, draft, busy, onChange, onSave }: RefugeEchoCardProps) {
  const { rocketLeague } = useInstanceFeatures();
  const { channels, targets, catalog } = snapshot;
  const visibleTargets = REFUGE_TARGETS.filter(target => rocketLeague || target.key !== 'rocketLeagueChannelId');
  const echoActions = catalog.actions.filter(key => !ECHOLESS_REFUGE_ACTION_KEYS.includes(key));

  const actionLabel = (key: RefugeActionKey) => {
    const button = catalog.sections.flatMap(section => section.buttons).find(item => item.kind === 'action' && item.key === key);
    return button ? `${button.emoji} ${button.label}` : key;
  };

  const updateAction = (key: RefugeActionKey, patch: Partial<RefugeSettings['actions'][RefugeActionKey]>) => {
    onChange(current => ({
      ...current,
      actions: { ...current.actions, [key]: { ...current.actions[key], ...patch } },
    }));
  };

  return (
    <Card delay={100}>
      <CardTitle
        icon={<Megaphone size={16} />}
        aside={
          <ActionButton size="sm" variant="primary" busy={busy} onClick={onSave} icon={<Save size={13} />}>
            Enregistrer
          </ActionButton>
        }
      >
        Salons publics & écho par action
      </CardTitle>

      <p className="mb-4 text-sm text-white/60">
        La réponse au membre reste toujours privée et immédiate. L’écho publie en plus le résultat dans le salon cible, au plus une fois par membre et par action pendant le délai anti-spam.
      </p>

      <div className="grid gap-3 md:grid-cols-2">
        {visibleTargets.map(({ key, label }) => {
          const target = targets[key];
          const emptyLabel =
            target.source === 'fallback'
              ? `Par défaut : ${refugeChannelLabel(channels, target.channelId)}`
              : target.source === 'refuge'
                ? 'Par défaut (réglage existant)'
                : '— aucun —';
          return (
            <Field key={key} label={label}>
              <Select
                value={draft[key] ?? ''}
                onChange={event => onChange(current => ({ ...current, [key]: event.target.value || null }))}
              >
                <RefugeChannelOptions channels={channels} current={draft[key]} emptyLabel={emptyLabel} />
              </Select>
            </Field>
          );
        })}
      </div>

      <div className="mt-4 flex flex-col gap-2.5 sm:hidden">
        {echoActions.map(key => {
          const rule = draft.actions[key];
          return (
            <div key={key} className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-white">
                <span>{actionLabel(key)}</span>
                {!rule.enabled && <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-white/55">masqué du panneau</span>}
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <Field label="Écho public">
                  <Select value={rule.publicEcho} onChange={event => updateAction(key, { publicEcho: event.target.value as PublicEchoMode })}>
                    {ECHO_MODES.map(mode => (
                      <option key={mode.value} value={mode.value}>
                        {mode.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Anti-spam (s)">
                  <Input
                    type="number"
                    min={0}
                    max={catalog.limits.maxCooldownSeconds}
                    step={30}
                    value={rule.cooldownSeconds}
                    onChange={event => updateAction(key, { cooldownSeconds: Number(event.target.value || 0) })}
                  />
                </Field>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 hidden overflow-x-auto sm:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-white/10 text-xs uppercase tracking-wider text-white/45">
              <th className="py-2 pr-3 font-semibold">Action</th>
              <th className="px-3 py-2 font-semibold">Écho public</th>
              <th className="py-2 pl-3 font-semibold">Anti-spam (s)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {echoActions.map(key => {
              const rule = draft.actions[key];
              return (
                <tr key={key}>
                  <td className="py-2.5 pr-3 font-medium text-white">
                    <span className="inline-flex flex-wrap items-center gap-1.5">
                      {actionLabel(key)}
                      {!rule.enabled && <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-medium text-white/55">masqué du panneau</span>}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">
                    <Select value={rule.publicEcho} onChange={event => updateAction(key, { publicEcho: event.target.value as PublicEchoMode })}>
                      {ECHO_MODES.map(mode => (
                        <option key={mode.value} value={mode.value}>
                          {mode.label}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td className="w-36 py-2.5 pl-3">
                    <Input
                      type="number"
                      min={0}
                      max={catalog.limits.maxCooldownSeconds}
                      step={30}
                      value={rule.cooldownSeconds}
                      onChange={event => updateAction(key, { cooldownSeconds: Number(event.target.value || 0) })}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-4 border-t border-white/10 pt-3">
        <CheckRow checked={draft.contextualButtonsEnabled} onChange={checked => onChange(current => ({ ...current, contextualButtonsEnabled: checked }))}>
          Boutons « faire pareil en 1 clic » sous les publications publiques
        </CheckRow>
      </div>
    </Card>
  );
}
