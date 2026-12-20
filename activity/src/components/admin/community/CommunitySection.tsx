import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AdminChatGamingView,
  AdminFeaturesConfigView,
  AdminPartyView,
  AdminPersonalityTestView,
} from '../../../../../src/web/admin/admin-parity.types';
import type { CreatableChannelType, GuildMeta } from '../../../../../src/web/admin/admin-sections.types';
import { adminApi, errorText } from '../../../lib/admin-sections-api';
import type { Session } from '../../../lib/session';
import { LoadFailure, Skeleton } from '../../ui';
import { NoticeBanner, useNotice } from '../shared/AdminControls';
import { ConfirmDialog, PromptDialog, type ConfirmState, type PromptState } from '../shared/AdminDialogs';
import { ChatGamingCard } from './ChatGamingCard';
import { PartyCard } from './PartyCard';
import { PersonalityTestCard } from './PersonalityTestCard';

export function CommunitySection({ session }: { session: Session }) {
  const api = useMemo(() => adminApi(session), [session]);
  const { notice, notify, clear } = useNotice();
  const [party, setParty] = useState<AdminPartyView | null>(null);
  const [chatGaming, setChatGaming] = useState<AdminChatGamingView | null>(null);
  const [ptest, setPtest] = useState<AdminPersonalityTestView | null>(null);
  const [config, setConfig] = useState<AdminFeaturesConfigView | null>(null);
  const [meta, setMeta] = useState<GuildMeta | null>(null);
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [prompt, setPrompt] = useState<PromptState | null>(null);

  const load = useCallback(async () => {
    setStatus((current) => (current === 'ready' ? 'ready' : 'loading'));
    try {
      const [partyData, cgData, ptData, cfgData, metaData] = await Promise.all([
        api.party(),
        api.chatGaming(),
        api.personalityTest(),
        api.featuresConfig(),
        api.guildMeta(),
      ]);
      setParty(partyData);
      setChatGaming(cgData);
      setPtest(ptData);
      setConfig(cfgData);
      setMeta(metaData);
      setStatus('ready');
    } catch (error) {
      setStatus((current) => (current === 'ready' ? 'ready' : 'error'));
      notify('error', errorText(error));
    }
  }, [api, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const requestCreateChannel = (type: CreatableChannelType, onCreated: (id: string) => void) => {
    setPrompt({
      title: type === 'forum' ? 'Créer un forum' : 'Créer un salon textuel',
      label: 'Nom du channel',
      placeholder: type === 'forum' ? 'soirees' : 'tests-perso',
      confirmLabel: 'Créer',
      onSubmit: async (name) => {
        const created = await api.createChannel(name, type);
        setMeta(await api.guildMeta());
        onCreated(created.id);
        notify('success', `Channel « ${created.name} » créé.`);
      },
    });
  };

  if (status === 'loading') return <Skeleton className="h-72" />;
  if (status === 'error' || !party || !chatGaming || !ptest || !config || !meta) return <LoadFailure onRetry={() => void load()} />;

  return (
    <div className="flex flex-col gap-4">
      <NoticeBanner notice={notice} onClose={clear} />
      <PartyCard
        api={api}
        party={party}
        enabled={config.party.enabled}
        chatGames={chatGaming.games}
        meta={meta}
        onReload={load}
        onRequestCreateChannel={requestCreateChannel}
        notify={notify}
        onConfirm={setConfirm}
        onPrompt={setPrompt}
      />
      <ChatGamingCard
        api={api}
        chatGaming={chatGaming}
        meta={meta}
        onReload={load}
        onRequestCreateChannel={requestCreateChannel}
        notify={notify}
        onConfirm={setConfirm}
      />
      <PersonalityTestCard
        api={api}
        ptest={ptest}
        meta={meta}
        onReload={load}
        onRequestCreateChannel={requestCreateChannel}
        notify={notify}
        onConfirm={setConfirm}
      />
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
      <PromptDialog state={prompt} onClose={() => setPrompt(null)} />
    </div>
  );
}
