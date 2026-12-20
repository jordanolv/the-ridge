import { KeyRound, RefreshCw, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { GuildMeta, RocketLeagueOverview, RocketLeagueSettingsView } from '../../../../../src/web/admin/admin-sections.types';
import { adminApi, errorText } from '../../../lib/admin-sections-api';
import type { Session } from '../../../lib/session';
import { Card, LoadFailure, Skeleton } from '../../ui';
import { NoticeBanner, StatusPill, useNotice } from '../shared/AdminControls';
import { ConfirmDialog, PromptDialog, type ConfirmState, type PromptState } from '../shared/AdminDialogs';
import { RlRanksCard } from './RlRanksCard';
import { RlShopCard } from './RlShopCard';
import { RlTournamentsCard } from './RlTournamentsCard';
import { RlUpcomingCard } from './RlUpcomingCard';

export function RocketLeagueSection({ session }: { session: Session }) {
  const api = useMemo(() => adminApi(session), [session]);
  const { notice, notify, clear } = useNotice();
  const [overview, setOverview] = useState<RocketLeagueOverview | null>(null);
  const [draft, setDraft] = useState<RocketLeagueSettingsView | null>(null);
  const [meta, setMeta] = useState<GuildMeta | null>(null);
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [prompt, setPrompt] = useState<PromptState | null>(null);

  const load = useCallback(async () => {
    setStatus(current => (current === 'ready' ? 'ready' : 'loading'));
    try {
      const [rlOverview, rlSettings, guildMeta] = await Promise.all([api.rocketLeague(), api.rocketLeagueSettings(), api.guildMeta()]);
      setOverview(rlOverview);
      setDraft(structuredClone(rlSettings));
      setMeta(guildMeta);
      setStatus('ready');
    } catch (error) {
      console.error(error);
      setStatus(current => (current === 'ready' ? 'ready' : 'error'));
      notify('error', errorText(error));
    }
  }, [api, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const appendChannel = useCallback((channel: { id: string; name: string }) => {
    setMeta(current =>
      current ? { ...current, channels: [...current.channels, channel].sort((a, b) => a.name.localeCompare(b.name)) } : current,
    );
  }, []);

  const save = async () => {
    if (!draft) return;
    setBusy('save');
    try {
      await api.saveRocketLeagueSettings(draft);
      notify('success', 'Rocket League enregistré.');
      await load();
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const testAnnounce = async () => {
    setBusy('test-announce');
    try {
      const result = await api.testRlAnnounce();
      notify('success', `${result.title} posté${result.basedOn ? '' : ' (tournoi factice)'}${result.fictiveSecondChance ? ', seconde chance fictive' : ''}.`);
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const requestPublishShop = () => {
    setConfirm({
      title: 'Publier la boutique maintenant ?',
      message: 'Publier la boutique maintenant dans le salon configuré ? La publication quotidienne aura lieu quand même.',
      confirmLabel: 'Publier la boutique',
      tone: 'primary',
      onConfirm: async () => {
        setBusy('publish-shop');
        try {
          await api.publishRlShop();
          notify('success', 'Boutique publiée.');
        } catch (error) {
          notify('error', errorText(error));
        } finally {
          setBusy(null);
        }
      },
    });
  };

  const requestTestPodium = () => {
    setConfirm({
      title: 'Poster un podium de test ?',
      message: 'Poster un podium de test dans le salon du podium ? Calculé sur les données actuelles, sans récompense ni relevé enregistré. Interroge Prime pour chaque membre lié.',
      confirmLabel: 'Tester le podium',
      tone: 'primary',
      onConfirm: async () => {
        setBusy('test-podium');
        try {
          const result = await api.testRlPodium();
          notify('success', `Podium de test posté (${result.participants} joueur(s) suivis).`);
        } catch (error) {
          notify('error', errorText(error));
        } finally {
          setBusy(null);
        }
      },
    });
  };

  const syncRoles = async () => {
    setBusy('sync-roles');
    try {
      const result = await api.syncRlRankRoles();
      if (result.problem) notify('error', result.problem);
      else notify('success', `Rôles synchronisés : ${result.changed} membre(s) modifié(s).`);
      await load();
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  if (status === 'loading') {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-64" />
        <Skeleton className="h-48" />
        <Skeleton className="h-72" />
      </div>
    );
  }

  if (status === 'error' || !overview || !draft || !meta) return <LoadFailure onRetry={() => void load()} />;

  return (
    <div className="flex flex-col gap-4">
      <NoticeBanner notice={notice} onClose={clear} />

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <KeyRound size={14} className="text-white/55" />
          <StatusPill tone={overview.tokenConfigured ? 'ok' : 'off'}>
            {overview.tokenConfigured ? 'Jeton Prime configuré (côté serveur)' : 'PRIME_API_TOKEN absent'}
          </StatusPill>
          <span className="text-white/50">Le secret reste uniquement dans l’environnement du bot.</span>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          aria-label="Actualiser Rocket League"
          className="rounded-lg p-1.5 text-white/55 transition hover:bg-white/10 hover:text-white"
        >
          <RefreshCw size={14} />
        </button>
      </div>

      {!overview.tokenConfigured && (
        <Card className="border-rose-400/35 bg-rose-400/10">
          <div className="flex items-start gap-2.5 text-sm text-rose-100">
            <TriangleAlert size={18} className="mt-0.5 shrink-0 text-rose-300" />
            <p>Sans jeton Prime dans l’environnement du bot, le planning n’est pas récupéré et aucune annonce ni boutique n’est publiée.</p>
          </div>
        </Card>
      )}

      <RlTournamentsCard
        overview={overview}
        draft={draft}
        meta={meta}
        api={api}
        busy={busy}
        onChange={updater => setDraft(current => (current ? updater(current) : current))}
        onChannelCreated={appendChannel}
        onPrompt={setPrompt}
        onNotice={notify}
        onSave={() => void save()}
        onTestAnnounce={() => void testAnnounce()}
      />

      <RlShopCard
        overview={overview}
        draft={draft}
        meta={meta}
        api={api}
        busy={busy}
        onChange={updater => setDraft(current => (current ? updater(current) : current))}
        onChannelCreated={appendChannel}
        onPrompt={setPrompt}
        onNotice={notify}
        onSave={() => void save()}
        onPublishShop={requestPublishShop}
      />

      <RlRanksCard
        overview={overview}
        draft={draft}
        meta={meta}
        api={api}
        busy={busy}
        onChange={updater => setDraft(current => (current ? updater(current) : current))}
        onChannelCreated={appendChannel}
        onPrompt={setPrompt}
        onNotice={notify}
        onSave={() => void save()}
        onTestPodium={requestTestPodium}
        onSyncRoles={() => void syncRoles()}
      />

      <RlUpcomingCard upcoming={overview.upcoming} />

      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
      <PromptDialog state={prompt} onClose={() => setPrompt(null)} />
    </div>
  );
}
