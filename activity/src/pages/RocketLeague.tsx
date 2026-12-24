import { RefreshCw, ShoppingBag, Trophy, CalendarClock } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  RlRegistrationResponse,
  RlTournamentAction,
  RocketLeagueSection,
  RocketLeagueSummary,
} from '../../../src/features/activity/rocket-league.types';
import { ArenaSection } from '../components/arena/ArenaSection';
import { rocketLeagueView } from '../components/arena/modules/rocket-league';
import { RanksSection } from '../components/rocket-league/RanksSection';
import { ShopSection } from '../components/rocket-league/ShopSection';
import { TournamentsSection } from '../components/rocket-league/TournamentsSection';
import { Badge, LoadFailure, PageHeader, Segmented, Skeleton } from '../components/ui';
import { fetchRocketLeague, registerRlTournament } from '../lib/rocket-league-api';
import type { Session } from '../lib/session';
import { useResource } from '../lib/use-resource';

const SECTIONS: RocketLeagueSection[] = ['ranks', 'tournaments', 'kickoff', 'shop'];

function parseSection(raw?: string): RocketLeagueSection {
  return raw && SECTIONS.includes(raw as RocketLeagueSection) ? (raw as RocketLeagueSection) : 'ranks';
}

export function RocketLeague({ session, myId, params }: { session: Session; myId: string; params: Record<string, string> }) {
  const [section, setSection] = useState<RocketLeagueSection>(() => parseSection(params.section));
  const [override, setOverride] = useState<RocketLeagueSummary | null>(null);
  const [arenaFocus, setArenaFocus] = useState<Record<string, string> | undefined>(params);
  const clearArenaFocus = useCallback(() => setArenaFocus(undefined), []);

  useEffect(() => {
    if (params.section) setSection(parseSection(params.section));
    setArenaFocus(params);
  }, [params]);

  const load = useCallback(async () => {
    const fresh = await fetchRocketLeague(session);
    setOverride(null);
    return fresh;
  }, [session]);

  const { resource, reload } = useResource(load);
  const data = override ?? (resource.status === 'ready' ? resource.data : null);

  const handleTournamentAction = useCallback(
    async (tournamentId: string, action: RlTournamentAction): Promise<RlRegistrationResponse> => {
      const result = await registerRlTournament(session, tournamentId, action);
      if (result.ok) {
        setOverride((current) => {
          const base = current ?? (resource.status === 'ready' ? resource.data : null);
          if (!base) return current;
          return {
            ...base,
            tournaments: base.tournaments.map((t) => (t.id === result.tournament.id ? result.tournament : t)),
          };
        });
      } else if (result.reason === 'closed' || result.reason === 'second-chance-closed' || result.reason === 'unknown') {
        reload();
      }
      return result;
    },
    [session, resource, reload],
  );

  const activeTournamentCount = data?.tournaments.length ?? 0;

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <PageHeader
        title="Rocket League"
        subtitle="Rangs, classement serveur, podium hebdomadaire, tournois, Arène 1v1 et boutique du jour."
        aside={
          <div className="flex items-center gap-2">
            {data?.me.linked && data.me.epicName && <Badge className="text-glow-cyan">{data.me.epicName}</Badge>}
            <button
              type="button"
              onClick={reload}
              aria-label="Actualiser Rocket League"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-white/75 transition hover:bg-white/10 hover:text-white"
            >
              <RefreshCw size={13} /> Actualiser
            </button>
          </div>
        }
      />

      <div className="max-w-full overflow-x-auto pb-1">
        <Segmented<RocketLeagueSection>
          value={section}
          onChange={setSection}
          options={[
            {
              id: 'ranks',
              label: (
                <>
                  <Trophy size={14} /> Rangs
                </>
              ),
            },
            {
              id: 'tournaments',
              label: (
                <>
                  <CalendarClock size={14} /> Tournois
                  {activeTournamentCount > 0 && (
                    <span className="rounded-full bg-white/12 px-1.5 py-0.2 text-[11px] font-bold tabular-nums">
                      {activeTournamentCount}
                    </span>
                  )}
                </>
              ),
            },
            {
              id: 'kickoff',
              label: <>🏆 Arène</>,
            },
            {
              id: 'shop',
              label: (
                <>
                  <ShoppingBag size={14} /> Boutique
                </>
              ),
            },
          ]}
        />
      </div>

      {section === 'kickoff' && (
        <div className="animate-fade-in">
          <ArenaSection session={session} discipline="rocket-league" module={rocketLeagueView as never} focus={arenaFocus} onFocusUsed={clearArenaFocus} />
        </div>
      )}

      {section !== 'kickoff' && resource.status === 'loading' && !data && (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-44" />
          <Skeleton className="h-64" />
        </div>
      )}

      {section !== 'kickoff' && resource.status === 'error' && !data && <LoadFailure onRetry={reload} />}

      {section !== 'kickoff' && data && (
        <div key={section} className="animate-fade-in">
          {section === 'ranks' && <RanksSection data={data} myId={myId} />}
          {section === 'tournaments' && (
            <TournamentsSection
              tournaments={data.tournaments}
              restricted={data.tournamentsRestricted}
              myId={myId}
              onAction={handleTournamentAction}
            />
          )}
          {section === 'shop' && <ShopSection shop={data.shop} />}
        </div>
      )}
    </div>
  );
}
