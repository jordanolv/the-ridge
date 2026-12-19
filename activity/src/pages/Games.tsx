import { Flag, Gamepad2, RefreshCw, Ticket, Trophy } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { GamesSummary, QuizStatsCard } from '../../../src/features/activity/games.types';
import { RecentResults, WeekStrip } from '../components/games/ArcadeHistory';
import { BetCard } from '../components/games/BetCard';
import { ChallengeCard } from '../components/games/ChallengeCard';
import { DailyGameCard } from '../components/games/DailyGameCard';
import { QuizCard } from '../components/games/QuizCard';
import { GamesCard } from '../components/stats/GamesCard';
import { Card, CardTitle, LoadFailure, PageHeader, Segmented, Skeleton } from '../components/ui';
import { formatNumber } from '../lib/format';
import { fetchGames } from '../lib/games-api';
import type { Session } from '../lib/session';
import { useResource } from '../lib/use-resource';

export type GamesSection = 'challenges' | 'jeux' | 'paris';

const SECTIONS: GamesSection[] = ['challenges', 'jeux', 'paris'];

export const isGamesSection = (value: string | undefined): value is GamesSection => SECTIONS.includes(value as GamesSection);

function EmptyState({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <Card delay={60} className="flex flex-col items-center gap-2 py-12 text-center">
      {icon}
      <p className="text-lg font-semibold">{title}</p>
      <p className="max-w-sm text-sm text-white/55">{text}</p>
    </Card>
  );
}

function Challenges({ games, session }: { games: GamesSummary; session: Session }) {
  if (games.challenges.length === 0) {
    return (
      <EmptyState
        icon={<Flag size={36} className="text-amber-200/60" />}
        title="Aucun challenge en cours"
        text="Dès qu'un relais est publié dans #challenges, sa progression et ta place du jour apparaissent ici."
      />
    );
  }
  return (
    <>
      {games.challenges.map((challenge, index) => (
        <ChallengeCard key={challenge.id} challenge={challenge} session={session} delay={60 + index * 60} />
      ))}
    </>
  );
}

function QuizStats({ quiz, delay }: { quiz: QuizStatsCard; delay: number }) {
  const rate = quiz.answered > 0 ? Math.round((quiz.correct / quiz.answered) * 100) : 0;
  const cells = [
    { label: 'Bonnes réponses', value: `${formatNumber(quiz.correct)} / ${formatNumber(quiz.answered)}`, detail: `${rate} %` },
    { label: 'Série', value: formatNumber(quiz.streak), detail: `record ${formatNumber(quiz.bestStreak)}` },
    { label: 'Cette semaine', value: formatNumber(quiz.weeklyCorrect), detail: 'bonnes réponses' },
  ];
  return (
    <Card delay={delay}>
      <CardTitle icon={<Trophy size={16} />}>Mon quiz</CardTitle>
      <div className="grid grid-cols-3 gap-2 text-center">
        {cells.map(cell => (
          <div key={cell.label} className="flex flex-col justify-between gap-1 rounded-xl bg-white/[0.04] px-2 py-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">{cell.label}</p>
            <p className="truncate text-base font-black sm:text-lg">{cell.value}</p>
            <p className="text-xs text-white/45">{cell.detail}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}

function DailyGames({ games, session }: { games: GamesSummary; session: Session }) {
  return (
    <>
      {games.daily.length === 0 ? (
        <EmptyState icon={<Gamepad2 size={36} className="text-glow-cyan/60" />} title="Pas de jeu du midi aujourd'hui" text="Le planning de la semaine est juste en dessous." />
      ) : (
        games.daily.map((game, index) => <DailyGameCard key={game.id} game={game} session={session} delay={60 + index * 60} />)
      )}
      <WeekStrip week={games.week} today={games.today} delay={180} />
      {games.quiz && <QuizCard quiz={games.quiz} session={session} delay={240} />}
      <div className="grid gap-5 lg:grid-cols-2">
        <GamesCard games={games.me.games} delay={300} />
        <div className="flex flex-col gap-5">
          <QuizStats quiz={games.me.quiz} delay={330} />
          <RecentResults title="Mes dernières victoires" results={games.me.recentWins} empty="Pas encore de podium : le prochain est peut-être pour toi." delay={360} />
        </div>
      </div>
      <RecentResults title="Derniers résultats du serveur" results={games.recent} empty="Aucun résultat pour l'instant." delay={390} />
      <p className="text-xs text-white/45">Les duels (Shifumi, Puissance 4, Morpion, Battle) se lancent dans Discord et ne se jouent plus avec de l'argent.</p>
    </>
  );
}

function Bets({ games, session }: { games: GamesSummary; session: Session }) {
  if (games.bets.length === 0) {
    return <EmptyState icon={<Ticket size={36} className="text-glow-violet/60" />} title="Aucun pari en cours" text="Les paris ouverts et ceux tranchés cette semaine s'affichent ici." />;
  }
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {games.bets.map((bet, index) => (
        <BetCard key={bet.id} bet={bet} session={session} delay={60 + index * 60} />
      ))}
    </div>
  );
}

function GamesContent({ games, session, initial }: { games: GamesSummary; session: Session; initial?: GamesSection }) {
  const [section, setSection] = useState<GamesSection>(initial ?? (games.challenges.length > 0 ? 'challenges' : 'jeux'));
  const live = games.daily.filter(game => game.phase === 'live').length;
  const openBets = games.bets.filter(bet => bet.status === 'open').length;

  return (
    <>
      <div className="animate-rise overflow-x-auto">
        <Segmented
          value={section}
          onChange={setSection}
          options={[
            { id: 'challenges', label: `Challenges${games.challenges.length ? ` · ${games.challenges.length}` : ''}` },
            { id: 'jeux', label: `Jeux${live ? ` · ${live}` : ''}` },
            { id: 'paris', label: `Paris${openBets ? ` · ${openBets}` : ''}` },
          ]}
        />
      </div>
      {section === 'challenges' && <Challenges games={games} session={session} />}
      {section === 'jeux' && <DailyGames games={games} session={session} />}
      {section === 'paris' && <Bets games={games} session={session} />}
    </>
  );
}

const REFRESH_INTERVAL_MS = 60_000;
const FOCUS_COOLDOWN_MS = 5_000;

export function Games({ session, section }: { session: Session; section?: GamesSection }) {
  const [refreshing, setRefreshing] = useState(false);
  const lastLoadedAt = useRef(0);
  const inFlight = useRef(false);

  const load = useCallback(async () => {
    inFlight.current = true;
    setRefreshing(true);
    try {
      const data = await fetchGames(session);
      lastLoadedAt.current = Date.now();
      return data;
    } finally {
      inFlight.current = false;
      setRefreshing(false);
    }
  }, [session]);

  const { resource, reload } = useResource(load);

  const refresh = useCallback(() => {
    if (inFlight.current) return;
    reload();
  }, [reload]);

  useEffect(() => {
    if (session.mode !== 'discord') return;

    const refreshIfStale = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastLoadedAt.current >= FOCUS_COOLDOWN_MS) refresh();
    };

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, REFRESH_INTERVAL_MS);

    document.addEventListener('visibilitychange', refreshIfStale);
    window.addEventListener('focus', refreshIfStale);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refreshIfStale);
      window.removeEventListener('focus', refreshIfStale);
    };
  }, [session.mode, refresh]);

  const refreshButton = resource.status === 'ready' && (
    <button
      onClick={refresh}
      disabled={refreshing}
      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-white/80 transition hover:bg-white/10 disabled:opacity-50"
    >
      <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
      Actualiser
    </button>
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Jeux & Challenges" subtitle="Le relais en cours, les jeux du jour, les paris et tes scores." aside={refreshButton} />
      {resource.status === 'loading' && (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-10 w-72" />
          <Skeleton className="h-80" />
        </div>
      )}
      {resource.status === 'error' && <LoadFailure onRetry={reload} />}
      {resource.status === 'ready' && <GamesContent games={resource.data} session={session} initial={section} />}
    </div>
  );
}
