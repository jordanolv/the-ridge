import { ArrowDown, ArrowUp, Compass, RefreshCw, Save, Send, Trash2 } from 'lucide-react';
import type { RefugePanelButton, RefugeSectionPlacement } from '../../../../../src/features/refuge/refuge-panel.catalog';
import type { RefugeActionKey, RefugeActivityButtonKey, RefugeSectionId, RefugeSettings } from '../../../../../src/features/refuge/refuge.types';
import type { RefugeAdminSnapshot, RefugeChannelOption } from '../../../../../src/web/admin/admin-sections.types';
import { Card, CardTitle } from '../../ui';
import { useBranding } from '../../../lib/branding';
import { ActionButton, CheckRow, Field, Select, StatusPill } from '../shared/AdminControls';

export function refugeChannelLabel(channels: RefugeChannelOption[], id: string | null): string {
  if (!id) return '';
  const channel = channels.find(item => item.id === id);
  if (!channel) return `salon introuvable (${id})`;
  return channel.kind === 'thread' ? `🧵 ${channel.parentName ? `${channel.parentName} › ` : ''}${channel.name}` : `#${channel.name}`;
}

export function RefugeChannelOptions({ channels, current, emptyLabel }: { channels: RefugeChannelOption[]; current: string | null; emptyLabel: string }) {
  const missing = current && !channels.some(channel => channel.id === current);
  return (
    <>
      <option value="">{emptyLabel}</option>
      {missing && <option value={current}>⚠️ {refugeChannelLabel(channels, current)}</option>}
      {channels.map(channel => (
        <option key={channel.id} value={channel.id}>
          {refugeChannelLabel(channels, channel.id)}
        </option>
      ))}
    </>
  );
}

interface RefugePanelCardProps {
  snapshot: RefugeAdminSnapshot;
  draft: RefugeSettings;
  busy: 'save' | 'publish' | 'remove' | null;
  onChange: (updater: (current: RefugeSettings) => RefugeSettings) => void;
  onSave: () => void;
  onPublish: () => void;
  onRemove: () => void;
  onRefresh: () => void;
}

export function RefugePanelCard({ snapshot, draft, busy, onChange, onSave, onPublish, onRemove, onRefresh }: RefugePanelCardProps) {
  const { refugeDefaultName } = useBranding();
  const { panel, channels, catalog } = snapshot;

  const statusPill = !panel.published
    ? { tone: 'off' as const, label: 'Non publié' }
    : panel.upToDate
      ? { tone: 'ok' as const, label: 'Publié · à jour' }
      : { tone: 'warn' as const, label: 'Publié · à mettre à jour' };

  const statusText = !panel.published
    ? panel.configuredChannelId
      ? `Prêt à être publié dans ${refugeChannelLabel(channels, panel.configuredChannelId)}.`
      : 'Choisis un salon, enregistre, puis publie le panneau.'
    : panel.upToDate
      ? `Publié dans ${refugeChannelLabel(channels, panel.channelId)} (message ${panel.messageId}).`
      : panel.configuredChannelId && panel.configuredChannelId !== panel.channelId
        ? `Publié dans ${refugeChannelLabel(channels, panel.channelId)} : la mise à jour le déplacera dans ${refugeChannelLabel(channels, panel.configuredChannelId)}.`
        : `Publié dans ${refugeChannelLabel(channels, panel.channelId)} : le message ne reflète pas encore les derniers réglages.`;

  const isButtonEnabled = (button: RefugePanelButton) => (button.kind === 'action' ? draft.actions[button.key].enabled : draft.activityButtons[button.key]);

  const toggleButton = (button: RefugePanelButton, enabled: boolean) => {
    onChange(current =>
      button.kind === 'action'
        ? {
            ...current,
            actions: {
              ...current.actions,
              [button.key]: { ...current.actions[button.key as RefugeActionKey], enabled },
            },
          }
        : {
            ...current,
            activityButtons: { ...current.activityButtons, [button.key as RefugeActivityButtonKey]: enabled },
          },
    );
  };

  const toggleSection = (id: RefugeSectionId, enabled: boolean) => {
    onChange(current => ({
      ...current,
      sections: current.sections.map(section => (section.id === id ? { ...section, enabled } : section)),
    }));
  };

  const placementOf = (id: RefugeSectionId) => catalog.sections.find(item => item.id === id)?.placement;

  const placementIndices = (placement: RefugeSectionPlacement) =>
    draft.sections.flatMap((entry, index) => (placementOf(entry.id) === placement ? [index] : []));

  const moveSection = (indices: readonly number[], position: number, delta: -1 | 1) => {
    const fromIndex = indices[position];
    const toIndex = indices[position + delta];
    if (fromIndex === undefined || toIndex === undefined) return;
    onChange(current => {
      const next = [...current.sections];
      [next[fromIndex], next[toIndex]] = [next[toIndex], next[fromIndex]];
      return { ...current, sections: next };
    });
  };

  return (
    <Card delay={40}>
      <CardTitle
        icon={<Compass size={16} />}
        aside={
          <div className="flex items-center gap-2">
            <StatusPill tone={statusPill.tone}>{statusPill.label}</StatusPill>
            <button
              type="button"
              onClick={onRefresh}
              aria-label="Actualiser le statut du panneau"
              className="rounded-lg p-1.5 text-white/55 transition hover:bg-white/10 hover:text-white"
            >
              <RefreshCw size={14} />
            </button>
          </div>
        }
      >
        Panneau {refugeDefaultName}
      </CardTitle>

      <p className="mb-4 text-sm text-white/60">{statusText}</p>

      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Salon du panneau (salon ou fil)">
          <Select
            value={draft.panelChannelId ?? ''}
            onChange={event => onChange(current => ({ ...current, panelChannelId: event.target.value || null }))}
          >
            <RefugeChannelOptions channels={channels} current={draft.panelChannelId} emptyLabel="— aucun —" />
          </Select>
        </Field>
      </div>

      <div className="mt-4">
        <p className="text-xs font-medium text-white/60">
          Sections et boutons affichés ({catalog.limits.maxRows} lignes au plus, menu des univers compris, et {catalog.limits.maxButtonsPerRow} boutons par ligne : imposé par Discord)
        </p>
        <div className="mt-2.5 flex flex-col gap-4">
          {catalog.placements.map(placement => {
            const indices = placementIndices(placement.id);
            if (!indices.length) return null;
            return (
              <div key={placement.id}>
                <p className="text-xs font-semibold uppercase tracking-wide text-white/75">{placement.label}</p>
                <p className="mt-0.5 text-xs text-white/45">{placement.hint}</p>
                <div className="mt-2 flex flex-col gap-2.5">
                  {indices.map((sectionIndex, position) => {
                    const entry = draft.sections[sectionIndex];
                    const spec = catalog.sections.find(item => item.id === entry.id);
                    if (!spec) return null;
                    return (
                      <div
                        key={entry.id}
                        className={`rounded-xl border border-white/10 bg-white/[0.03] p-3 transition ${entry.enabled ? '' : 'opacity-55'}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <CheckRow checked={entry.enabled} onChange={checked => toggleSection(entry.id, checked)}>
                            <span className="font-semibold text-white">
                              {spec.emoji ? `${spec.emoji} ` : ''}
                              {spec.label}
                            </span>
                          </CheckRow>
                          {indices.length > 1 && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={position === 0}
                                onClick={() => moveSection(indices, position, -1)}
                                aria-label={`Monter ${spec.label}`}
                                className="rounded-lg border border-white/10 p-1.5 text-white/65 transition hover:bg-white/10 hover:text-white disabled:opacity-30"
                              >
                                <ArrowUp size={13} />
                              </button>
                              <button
                                type="button"
                                disabled={position === indices.length - 1}
                                onClick={() => moveSection(indices, position, 1)}
                                aria-label={`Descendre ${spec.label}`}
                                className="rounded-lg border border-white/10 p-1.5 text-white/65 transition hover:bg-white/10 hover:text-white disabled:opacity-30"
                              >
                                <ArrowDown size={13} />
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-2">
                          {spec.buttons.map(button => (
                            <CheckRow
                              key={`${button.kind}-${button.key}`}
                              checked={isButtonEnabled(button)}
                              onChange={checked => toggleButton(button, checked)}
                            >
                              <span className="inline-flex flex-wrap items-center gap-1.5">
                                <span>
                                  {button.emoji} {button.label}
                                </span>
                                {button.kind === 'activity' && (
                                  <span className="rounded-md border border-glow-violet/30 bg-glow-violet/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-200">
                                    Activity
                                  </span>
                                )}
                              </span>
                            </CheckRow>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
        <p className="mt-2.5 text-xs text-white/50">
          Les boutons <span className="font-semibold text-violet-200">Activity</span> ouvrent directement la page correspondante du camp de base. Les autres répondent en privé au membre, comme le menu des univers.
        </p>
      </div>

      <div className="mt-4 border-t border-white/10 pt-3">
        <CheckRow checked={draft.ascensionRecordsEnabled} onChange={checked => onChange(current => ({ ...current, ascensionRecordsEnabled: checked }))}>
          🧗 Bloc « Records Ascension » sous le panneau
        </CheckRow>
        <p className="mt-1.5 text-xs text-white/50">Record absolu et podium de chaque voie, mis à jour tout seul quand un nouveau chrono entre dans le top.</p>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <ActionButton variant="primary" busy={busy === 'save'} disabled={busy !== null} icon={<Save size={15} />} onClick={onSave}>
          Enregistrer
        </ActionButton>
        <ActionButton variant="success" busy={busy === 'publish'} disabled={busy !== null} icon={<Send size={15} />} onClick={onPublish}>
          {panel.published ? 'Mettre à jour le panneau' : 'Publier le panneau'}
        </ActionButton>
        <ActionButton variant="danger" busy={busy === 'remove'} disabled={busy !== null || !panel.published} icon={<Trash2 size={15} />} onClick={onRemove}>
          Retirer le panneau
        </ActionButton>
      </div>
    </Card>
  );
}
