import { useCallback, useEffect, useMemo, useState } from 'react';
import type { RefugeSettings } from '../../../../../src/features/refuge/refuge.types';
import type { PanelSync, RefugeAdminSnapshot } from '../../../../../src/web/admin/admin-sections.types';
import { adminApi, errorText, type RefugePatch } from '../../../lib/admin-sections-api';
import type { Session } from '../../../lib/session';
import { LoadFailure, Skeleton } from '../../ui';
import { NoticeBanner, useNotice } from '../shared/AdminControls';
import { ConfirmDialog, type ConfirmState } from '../shared/AdminDialogs';
import { ChristmasGiftCard } from './ChristmasGiftCard';
import { REFUGE_TARGETS, RefugeEchoCard } from './RefugeEchoCard';
import { RefugeHighlightsCard } from './RefugeHighlightsCard';
import { RefugePanelCard } from './RefugePanelCard';

const SYNC_MESSAGES: Record<Exclude<PanelSync['outcome'], 'failed'>, string> = {
  created: 'Refuge enregistré et panneau publié.',
  updated: 'Refuge enregistré et panneau mis à jour.',
  moved: 'Refuge enregistré et panneau déplacé.',
  removed: 'Refuge enregistré et panneau retiré.',
  none: 'Refuge enregistré.',
};

const PUBLISH_MESSAGES = {
  created: 'Panneau publié.',
  updated: 'Panneau mis à jour.',
  moved: 'Panneau déplacé.',
};

export function RefugeSection({ session }: { session: Session }) {
  const api = useMemo(() => adminApi(session), [session]);
  const { notice, notify, clear } = useNotice();
  const [snapshot, setSnapshot] = useState<RefugeAdminSnapshot | null>(null);
  const [draft, setDraft] = useState<RefugeSettings | null>(null);
  const [milestonesText, setMilestonesText] = useState('');
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [busy, setBusy] = useState<'save' | 'publish' | 'remove' | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  const applySnapshot = useCallback((data: RefugeAdminSnapshot) => {
    setSnapshot(data);
    setDraft(structuredClone(data.config));
    setMilestonesText(data.config.highlights.dailyStreakMilestones.join(', '));
    setStatus('ready');
  }, []);

  const load = useCallback(async () => {
    setStatus(current => (current === 'ready' ? 'ready' : 'loading'));
    try {
      applySnapshot(await api.refuge());
    } catch (error) {
      console.error(error);
      setStatus(current => (current === 'ready' ? 'ready' : 'error'));
      notify('error', errorText(error));
    }
  }, [api, applySnapshot, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const buildPatch = (): RefugePatch => {
    if (!snapshot || !draft) throw new Error('Configuration non chargée');
    const milestones = milestonesText
      .split(/[\s,;]+/)
      .filter(Boolean)
      .map(Number);
    if (milestones.some(value => !Number.isInteger(value) || value < 1)) {
      throw new Error('Paliers Daily : uniquement des nombres entiers positifs.');
    }
    const patch: RefugePatch = {
      title: draft.title,
      description: draft.description,
      sections: draft.sections,
      activityButtons: draft.activityButtons,
      actions: draft.actions,
      contextualButtonsEnabled: draft.contextualButtonsEnabled,
      ascensionRecordsEnabled: draft.ascensionRecordsEnabled,
      highlights: { ...draft.highlights, dailyStreakMilestones: milestones },
    };
    const channelKeys = ['panelChannelId', ...REFUGE_TARGETS.map(target => target.key)] as const;
    for (const key of channelKeys) {
      if ((draft[key] ?? null) !== (snapshot.config[key] ?? null)) {
        patch[key] = draft[key] ?? null;
      }
    }
    return patch;
  };

  const save = async () => {
    setBusy('save');
    try {
      const saved = await api.saveRefuge(buildPatch());
      applySnapshot(saved);
      if (saved.panelSync.outcome === 'failed') {
        notify('error', `Enregistré, mais panneau non mis à jour : ${saved.panelSync.error}`);
      } else {
        notify('success', SYNC_MESSAGES[saved.panelSync.outcome]);
      }
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const publish = async () => {
    setBusy('publish');
    try {
      const saved = await api.saveRefuge(buildPatch());
      applySnapshot(saved);
      if (saved.panelSync.outcome === 'failed') throw new Error(saved.panelSync.error);
      const published = await api.publishRefugePanel();
      applySnapshot(published);
      notify('success', PUBLISH_MESSAGES[published.outcome]);
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const requestRemove = () => {
    setConfirm({
      title: 'Retirer le panneau du Refuge ?',
      message: 'Le panneau sera supprimé de Discord. Tous tes réglages restent conservés.',
      confirmLabel: 'Retirer le panneau',
      tone: 'danger',
      onConfirm: async () => {
        setBusy('remove');
        try {
          const removed = await api.removeRefugePanel();
          applySnapshot(removed);
          notify('info', removed.removed ? 'Panneau retiré de Discord.' : 'Aucun panneau publié.');
        } catch (error) {
          notify('error', errorText(error));
        } finally {
          setBusy(null);
        }
      },
    });
  };

  const refreshStatus = async () => {
    try {
      const latest = await api.refuge();
      setSnapshot(current => (current ? { ...current, panel: latest.panel, targets: latest.targets, channels: latest.channels } : latest));
      notify('info', 'Statut du panneau actualisé.');
    } catch (error) {
      notify('error', errorText(error));
    }
  };

  if (status === 'loading') {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-72" />
        <Skeleton className="h-64" />
        <Skeleton className="h-48" />
      </div>
    );
  }

  if (status === 'error' || !snapshot || !draft) return <LoadFailure onRetry={() => void load()} />;

  return (
    <div className="flex flex-col gap-4">
      <NoticeBanner notice={notice} onClose={clear} />
      <RefugePanelCard
        snapshot={snapshot}
        draft={draft}
        busy={busy}
        onChange={updater => setDraft(current => (current ? updater(current) : current))}
        onSave={() => void save()}
        onPublish={() => void publish()}
        onRemove={requestRemove}
        onRefresh={() => void refreshStatus()}
      />
      <RefugeEchoCard
        snapshot={snapshot}
        draft={draft}
        busy={busy === 'save'}
        onChange={updater => setDraft(current => (current ? updater(current) : current))}
        onSave={() => void save()}
      />
      <ChristmasGiftCard api={api} notify={notify} onConfirm={setConfirm} />
      <RefugeHighlightsCard
        highlights={draft.highlights}
        milestonesText={milestonesText}
        busy={busy === 'save'}
        onMilestonesTextChange={setMilestonesText}
        onChange={updater => setDraft(current => (current ? updater(current) : current))}
        onSave={() => void save()}
      />
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}
