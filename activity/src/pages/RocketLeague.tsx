import { CalendarClock, ChevronRight, RefreshCw, ShoppingBag, Swords, Trophy } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type {
  RlRegistrationResponse,
  RlTournamentAction,
  RocketLeagueSection,
  RocketLeagueSummary,
} from '../../../src/features/activity/rocket-league.types';
import { RanksSection } from '../components/rocket-league/RanksSection';
import { ShopSection } from '../components/rocket-league/ShopSection';
import { TournamentsSection } from '../components/rocket-league/TournamentsSection';
import { Badge, LoadFailure, PageHeader, Segmented, Skeleton } from '../components/ui';
import { arenaTarget } from '../lib/arena-disciplines';
import { useArenaSpotlights } from '../lib/arena-live';
import { hasArenaSpotlight } from '../lib/arena-live-label';
import { fetchRocketLeague, registerRlTournament } from '../lib/rocket-league-api';
import type { Session } from '../lib/session';
import { useResource } from '../lib/use-resource';
import type { Navigate } from '../views/view';

type Section = Exclude<RocketLeagueSection, 'kickoff'>;

const SECTIONS: Section[] = ['ranks', 'tournaments', 'shop'];

function parseSection(raw?: string): Section {
  return raw && SECTIONS.includes(raw as Section) ? (raw as Section) : 'ranks';
}

function ArenaLink({ navigate }: { navigate: Navigate }) {
  const { view, params } = arenaTarget('rocket-league');
  return (
    <button
      type="button"
      onClick={() => navigate(view, params)}
      data-testid="rocket-league-arena-link"
      className="glass group flex items-center gap-3 p-3 text-left text-sm transition hover:border-white/20"
    >
      <Swords size={18} className="shrink-0 text-orange-300" />
      <span className="min-w-0 flex-1">
        <span className="font-bold">L’Arène a sa propre page</span>
        <span className="block truncate text-white/55">Tableau, classements, replays et éditions passées des tournois simulés.</span>
      </span>
      <ChevronRight size={16} className="text-white/40 transition group-hover:translate-x-0.5" />
    </button>
  );
}

export function RocketLeague({ session, myId, params, navigate }: { session: Session; myId: string; params: Record<string, string>; navigate: Navigate }) {
  const [section, setSection] = useState<Section>(() => parseSection(params.section));
  const [override, setOverride] = useState<RocketLeagueSummary | null>(null);

  useEffect(() => {
    if (params.section) setSection(parseSection(params.section));
  }, [params]);

  const load = useCallback(async () => {
    const fresh = await fetchRocketLeague(session);
    setOverride(null);
    return fresh;
  }, [session]);

  const { resource, reload } = useResource(load);
  const data = override ?? (resource.status === 'ready' ? resource.data : null);
  const { spotlights, refresh: refreshArena } = useArenaSpotlights();
  useEffect(refreshArena, [refreshArena]);
  const arenaVisible = hasArenaSpotlight(spotlights, 'rocket-league');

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
        subtitle="Rangs, classement serveur, podium hebdomadaire, tournois et boutique du jour."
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
        <Segmented<Section>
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

      {resource.status === 'loading' && !data && (
        <div className="flex flex-col gap-4">
          <Skeleton className="h-44" />
          <Skeleton className="h-64" />
        </div>
      )}

      {resource.status === 'error' && !data && <LoadFailure onRetry={reload} />}

      {data && (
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
      {arenaVisible && <ArenaLink navigate={navigate} />}
    </div>
  );
}
