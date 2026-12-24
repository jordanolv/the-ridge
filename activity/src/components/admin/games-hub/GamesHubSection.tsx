import { Eraser, Gamepad2, Pin, RefreshCw, Save } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { GamesHubSettings } from '../../../../../src/features/games-hub/games-hub.types';
import type { GamesHubAdminSnapshot } from '../../../../../src/web/admin/admin-sections.types';
import { adminApi, errorText } from '../../../lib/admin-sections-api';
import type { Session } from '../../../lib/session';
import { Card, CardTitle, LoadFailure, Skeleton } from '../../ui';
import { ActionButton, CheckRow, Field, NoticeBanner, Select, StatusPill, useNotice } from '../shared/AdminControls';
import { ConfirmDialog, type ConfirmState } from '../shared/AdminDialogs';
import { ChannelNameSettings } from './ChannelNameSettings';

const PUBLISH_MESSAGES = {
  created: 'Panneau publié.',
  updated: 'Panneau mis à jour.',
  moved: 'Panneau déplacé.',
};

export function GamesHubSection({ session }: { session: Session }) {
  const api = useMemo(() => adminApi(session), [session]);
  const { notice, notify, clear } = useNotice();
  const [snapshot, setSnapshot] = useState<GamesHubAdminSnapshot | null>(null);
  const [draft, setDraft] = useState<GamesHubSettings | null>(null);
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [busy, setBusy] = useState<'save' | 'publish' | 'clean' | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  const applySnapshot = useCallback((data: GamesHubAdminSnapshot) => {
    setSnapshot(data);
    setDraft({ ...data.config });
    setStatus('ready');
  }, []);

  const load = useCallback(async () => {
    setStatus(current => (current === 'ready' ? 'ready' : 'loading'));
    try {
      applySnapshot(await api.gamesHub());
    } catch (error) {
      console.error(error);
      setStatus(current => (current === 'ready' ? 'ready' : 'error'));
      notify('error', errorText(error));
    }
  }, [api, applySnapshot, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const channelName = (id: string | null) => {
    if (!id) return '—';
    const found = snapshot?.channels.find(channel => channel.id === id);
    return `#${found?.name ?? id}`;
  };

  const isDirty = Boolean(
    snapshot && draft && (Object.keys(draft) as (keyof GamesHubSettings)[]).some(key => snapshot.config[key] !== draft[key]),
  );

  const save = async () => {
    if (!draft) return;
    setBusy('save');
    try {
      const saved = await api.saveGamesHub(draft);
      applySnapshot(saved);
      if (saved.panelSync.outcome === 'failed') {
        notify('error', `Enregistré, mais panneau non déplacé : ${saved.panelSync.error}`);
      } else {
        notify('success', 'Salon des jeux enregistré.');
      }
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const publish = async () => {
    if (!draft) return;
    setBusy('publish');
    try {
      if (isDirty) {
        const saved = await api.saveGamesHub(draft);
        applySnapshot(saved);
        if (saved.panelSync.outcome === 'failed') throw new Error(saved.panelSync.error);
      }
      const published = await api.publishGamesHubPanel();
      applySnapshot(published);
      notify('success', PUBLISH_MESSAGES[published.outcome]);
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const requestClean = () => {
    setConfirm({
      title: 'Nettoyer le salon des jeux maintenant ?',
      message: 'Supprimer tous les messages du salon des jeux, y compris ceux d’un jeu en cours ? Le panneau et les messages épinglés sont conservés.',
      confirmLabel: 'Nettoyer maintenant',
      tone: 'danger',
      onConfirm: async () => {
        setBusy('clean');
        try {
          const cleaned = await api.cleanGamesHub();
          applySnapshot(cleaned);
          notify(cleaned.cleanup.stoppedBy ? 'error' : 'success', cleaned.summary);
        } catch (error) {
          notify('error', errorText(error));
        } finally {
          setBusy(null);
        }
      },
    });
  };

  if (status === 'loading') return <Skeleton className="h-64" />;
  if (status === 'error' || !snapshot || !draft) return <LoadFailure onRetry={() => void load()} />;

  const { config, panel, channels, channelWarning } = snapshot;
  const missingChannel = draft.channelId && !channels.some(channel => channel.id === draft.channelId);

  return (
    <div className="flex flex-col gap-4">
      <NoticeBanner notice={notice} onClose={clear} />

      <Card delay={40}>
        <CardTitle
          icon={<Gamepad2 size={16} />}
          aside={
            <div className="flex items-center gap-2">
              <StatusPill tone={!config.channelId ? 'info' : panel.published ? 'ok' : 'warn'}>
                {!config.channelId ? 'Mode forum' : panel.published ? 'Panneau publié' : 'Panneau à publier'}
              </StatusPill>
              <button
                type="button"
                onClick={() => void load()}
                aria-label="Actualiser le statut"
                className="rounded-lg p-1.5 text-white/55 transition hover:bg-white/10 hover:text-white"
              >
                <RefreshCw size={14} />
              </button>
            </div>
          }
        >
          Salon unique des jeux
        </CardTitle>

        <p className="text-sm text-white/60">
          Quand un salon est choisi, les jeux du midi et le Quiz du jour y sont publiés au lieu des posts du forum, sous un panneau permanent (programme de la semaine, boutons Gagnants, Réponses du quiz, FAQ). Sans salon, le forum reste utilisé comme avant.
        </p>

        <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-sm text-white/75">
          {!config.channelId ? (
            <span>Aucun salon choisi : les jeux restent dans les posts du forum.</span>
          ) : (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>
                Salon : <strong className="text-white">{channelName(config.channelId)}</strong>
              </span>
              <span className="text-white/30">·</span>
              <span>
                {panel.published ? (
                  <>
                    Panneau publié dans <strong className="text-white">{channelName(panel.channelId)}</strong>
                  </>
                ) : (
                  <span className="text-amber-200">Panneau pas encore publié</span>
                )}
              </span>
              <span className="text-white/30">·</span>
              <span>{config.midnightCleanupEnabled ? 'Nettoyage à minuit activé' : 'Nettoyage à minuit désactivé'}</span>
              <span className="text-white/30">·</span>
              <span>{config.dynamicNameEnabled ? 'Nom dynamique' : 'Nom fixe'}</span>
            </div>
          )}
        </div>

        {channelWarning && (
          <p className="mt-3 rounded-xl border border-amber-300/30 bg-amber-300/10 px-3.5 py-2.5 text-sm text-amber-100">⚠️ {channelWarning}</p>
        )}

        <div className="mt-4 grid gap-4 md:grid-cols-2 md:items-end">
          <Field label="Salon des jeux (vide = forum)">
            <Select
              value={draft.channelId ?? ''}
              onChange={event => setDraft(current => (current ? { ...current, channelId: event.target.value || null } : current))}
            >
              <option value="">— aucun (forum) —</option>
              {missingChannel && <option value={draft.channelId ?? ''}>⚠️ salon introuvable ({draft.channelId})</option>}
              {channels.map(channel => (
                <option key={channel.id} value={channel.id}>
                  #{channel.name}
                </option>
              ))}
            </Select>
          </Field>

          <div className="pb-1">
            <CheckRow
              checked={draft.midnightCleanupEnabled}
              onChange={midnightCleanupEnabled => setDraft(current => (current ? { ...current, midnightCleanupEnabled } : current))}
            >
              Nettoyage automatique à minuit (panneaux permanents et messages épinglés toujours conservés)
            </CheckRow>
          </div>
        </div>

        <ChannelNameSettings value={draft} onChange={patch => setDraft(current => (current ? { ...current, ...patch } : current))} />

        <div className="mt-5 flex flex-wrap gap-2">
          <ActionButton variant="primary" busy={busy === 'save'} disabled={busy !== null} icon={<Save size={15} />} onClick={() => void save()}>
            Enregistrer
          </ActionButton>
          <ActionButton variant="success" busy={busy === 'publish'} disabled={busy !== null || !draft.channelId} icon={<Pin size={15} />} onClick={() => void publish()}>
            {panel.published ? 'Mettre à jour le panneau' : 'Publier le panneau'}
          </ActionButton>
          <ActionButton variant="ghost" busy={busy === 'clean'} disabled={busy !== null || !config.channelId} icon={<Eraser size={15} />} onClick={requestClean}>
            Nettoyer maintenant
          </ActionButton>
        </div>
      </Card>

      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}
