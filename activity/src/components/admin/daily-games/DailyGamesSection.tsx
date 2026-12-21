import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AdminArcadeView, AdminFeaturesConfigView, AdminGameForumView, AdminQuizView } from '../../../../../src/web/admin/admin-parity.types';
import type { CreatableChannelType, GuildMeta } from '../../../../../src/web/admin/admin-sections.types';
import type { QuizReportsAdminView } from '../../../../../src/features/quiz/quiz-reports.types';
import { adminApi, errorText } from '../../../lib/admin-sections-api';
import type { Session } from '../../../lib/session';
import { LoadFailure, Skeleton } from '../../ui';
import { NoticeBanner, useNotice } from '../shared/AdminControls';
import { ConfirmDialog, PromptDialog, type ConfirmState, type PromptState } from '../shared/AdminDialogs';
import { ArcadeMiniGamesCard } from './ArcadeMiniGamesCard';
import { DailyGamesControlsCard } from './DailyGamesControlsCard';
import { GameForumCard } from './GameForumCard';
import { QuizCard } from './QuizCard';
import { QuizReportsCard } from './QuizReportsCard';

export function DailyGamesSection({ session }: { session: Session }) {
  const api = useMemo(() => adminApi(session), [session]);
  const { notice, notify, clear } = useNotice();
  const [quiz, setQuiz] = useState<AdminQuizView | null>(null);
  const [quizReports, setQuizReports] = useState<QuizReportsAdminView | null>(null);
  const [arcade, setArcade] = useState<AdminArcadeView | null>(null);
  const [forum, setForum] = useState<AdminGameForumView | null>(null);
  const [config, setConfig] = useState<AdminFeaturesConfigView | null>(null);
  const [meta, setMeta] = useState<GuildMeta | null>(null);
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [prompt, setPrompt] = useState<PromptState | null>(null);

  const load = useCallback(async () => {
    setStatus((current) => (current === 'ready' ? 'ready' : 'loading'));
    try {
      const [quizData, reportsData, arcadeData, forumData, cfgData, metaData] = await Promise.all([
        api.quiz(),
        api.quizReports(),
        api.arcade(),
        api.gameForum(),
        api.featuresConfig(),
        api.guildMeta(),
      ]);
      setQuiz(quizData);
      setQuizReports(reportsData);
      setArcade(arcadeData);
      setForum(forumData);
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
      placeholder: type === 'forum' ? 'jeux' : 'annonces-jeux',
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
  if (status === 'error' || !quiz || !quizReports || !arcade || !forum || !config || !meta) return <LoadFailure onRetry={() => void load()} />;

  return (
    <div className="flex flex-col gap-4">
      <NoticeBanner notice={notice} onClose={clear} />
      <QuizCard api={api} quiz={quiz} enabled={config.quiz.enabled} onReload={load} notify={notify} onConfirm={setConfirm} />
      <QuizReportsCard api={api} view={quizReports} onChange={setQuizReports} notify={notify} onConfirm={setConfirm} />
      <DailyGamesControlsCard api={api} arcade={arcade} onReload={load} notify={notify} onConfirm={setConfirm} />
      <ArcadeMiniGamesCard api={api} arcade={arcade} onReload={load} notify={notify} />
      <GameForumCard api={api} forum={forum} meta={meta} onReload={load} onRequestCreateChannel={requestCreateChannel} notify={notify} />
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
      <PromptDialog state={prompt} onClose={() => setPrompt(null)} />
    </div>
  );
}
