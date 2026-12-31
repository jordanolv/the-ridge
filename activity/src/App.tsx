import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ActivityFeatures, HomeSummary } from '../../src/features/activity/activity.types';
import type { ActivityLaunchTarget } from '../../src/features/activity/activity-views';
import { Backdrop, ScreenGrain } from './components/Backdrop';
import { DailyNoticeToast } from './components/daily/DailyNoticeToast';
import { BottomNav, Sidebar, TopBar } from './components/Navigation';
import { PackTheater } from './components/theater/PackTheater';
import { ErrorScreen, SplashScreen } from './components/Screens';
import { fetchHome, fetchLaunchTarget } from './lib/api';
import { ARENA_VIEW_ID } from './lib/arena-disciplines';
import { arenaLiveLabel, hasArenaSpotlight } from './lib/arena-live-label';
import { ArenaSpotlightsProvider, useArenaSpotlightsLoader } from './lib/arena-live';
import { BOOT_BRANDING, DEFAULT_ACTIVITY_FEATURES, InstanceConfigProvider } from './lib/branding';
import { useHasUnreadChangelog } from './lib/changelog-seen';
import { DailyProvider } from './lib/daily';
import { MyPhotosProvider } from './lib/my-photos';
import { createLeaveGuard } from './lib/leave-guard';
import { onLaunchRequest, startLive } from './lib/live';
import { connect, describeError, type Session } from './lib/session';
import { HOME_TARGET, menuViews, resolveTarget, viewOf, viewsFor } from './views/registry';
import type { Navigate } from './views/view';

type State = { status: 'loading' } | { status: 'error'; message: string; detail: string } | { status: 'ready'; session: Session; home: HomeSummary };

const initialTargets = new WeakMap<Session, Promise<ActivityLaunchTarget | null>>();

/** Lue une seule fois par session : le serveur efface la vue demandée dès qu'il l'a rendue. */
function initialTarget(session: Session): Promise<ActivityLaunchTarget | null> {
  let target = initialTargets.get(session);
  if (!target) {
    target = fetchLaunchTarget(session).catch(() => null);
    initialTargets.set(session, target);
  }
  return target;
}

export function App() {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [route, setRoute] = useState<ActivityLaunchTarget>(HOME_TARGET);
  const [leaveGuard] = useState(createLeaveGuard);

  const isAdmin = state.status === 'ready' && state.home.isAdmin;
  const branding = state.status === 'ready' ? state.session.config.branding : BOOT_BRANDING;
  const features = state.status === 'ready' ? state.session.config.features : DEFAULT_ACTIVITY_FEATURES;
  const navigate = useCallback<Navigate>((view, params = {}) => setRoute(resolveTarget({ view, params }, isAdmin, features)), [isAdmin, features]);
  const goTo = useCallback(
    (target: ActivityLaunchTarget | null, admin: boolean, nextFeatures: ActivityFeatures) =>
      target && setRoute(resolveTarget(target, admin, nextFeatures)),
    [],
  );

  const start = useCallback(async () => {
    setState({ status: 'loading' });
    try {
      const session = await connect();
      const [home, target] = await Promise.all([fetchHome(session), initialTarget(session)]);
      setState({ status: 'ready', session, home });
      goTo(target, home.isAdmin, session.config.features);
    } catch (error) {
      console.error(error);
      setState({ status: 'error', message: 'La connexion avec Discord a échoué. Vérifie ta connexion puis réessaie.', detail: describeError(error) });
    }
  }, [goTo]);

  useEffect(() => {
    void start();
  }, [start]);

  useEffect(() => {
    document.title = branding.brandName;
  }, [branding.brandName]);

  const session = state.status === 'ready' ? state.session : null;
  const user = state.status === 'ready' ? state.home.user : null;
  const arena = useArenaSpotlightsLoader(session, features);
  const arenaLive = hasArenaSpotlight(arena.spotlights);

  useEffect(() => {
    if (session && user) return startLive(session, user);
  }, [session, user?.id]);

  useEffect(() => {
    if (!session) return;
    return onLaunchRequest(
      () =>
        void fetchLaunchTarget(session).then(
          target => target && leaveGuard.leave(() => goTo(target, isAdmin, session.config.features)),
          () => undefined,
        ),
    );
  }, [session, goTo, isAdmin, leaveGuard]);

  const refreshHome = useCallback(() => {
    if (!session) return;
    void fetchHome(session).then(home => setState({ status: 'ready', session, home }));
  }, [session]);

  const view = viewOf(route, isAdmin, features);
  const params = view.id === route.view ? route.params : {};
  const views = menuViews(viewsFor(isAdmin, features)).filter(candidate => candidate.id !== ARENA_VIEW_ID || arenaLive || candidate.id === view.id);
  const latestVersion = state.status === 'ready' ? state.home.latestVersion : null;
  const hasUnreadChangelog = useHasUnreadChangelog(latestVersion);
  const unreadViews = useMemo(() => (hasUnreadChangelog ? new Set([HOME_TARGET.view]) : undefined), [hasUnreadChangelog]);
  const arenaLabel = arenaLiveLabel(arena.spotlights);
  const liveViews = useMemo(() => (arenaLabel ? new Map([[ARENA_VIEW_ID, arenaLabel]]) : undefined), [arenaLabel]);

  const page = state.status === 'ready' && <div key={view.id} className={view.fullscreen ? undefined : 'animate-page-in'}>{view.render({ session: state.session, home: state.home, params, navigate, guardLeave: leaveGuard.set })}</div>;

  return (
    <InstanceConfigProvider branding={branding} features={features}>
      <Backdrop />
      {state.status === 'loading' && <SplashScreen />}
      {state.status === 'error' && <ErrorScreen message={state.message} detail={state.detail} onRetry={start} />}
      {state.status === 'ready' && (
        <ArenaSpotlightsProvider value={arena}>
          <DailyProvider session={state.session} onClaimed={refreshHome}>
            <MyPhotosProvider session={state.session}>
              {view.fullscreen ? (
                page
              ) : (
                <div className="flex h-full">
                  <Sidebar views={views} active={view.id} onSelect={navigate} user={state.home.user} unreadViews={unreadViews} liveViews={liveViews} />
                  <main className="min-w-0 flex-1 overflow-y-auto pt-below-overlay-5 px-4 pb-28 md:px-8 md:pb-8">
                    <div className={`mx-auto ${view.wide ? 'max-w-[120rem]' : 'max-w-6xl'}`}>
                      <TopBar user={state.home.user} active={view.id} onSelect={navigate} />
                      {state.session.mode === 'preview' && (
                        <p className="mb-4 inline-block rounded-full border border-amber-300/30 bg-amber-300/10 px-3 py-1 text-xs font-semibold text-amber-200">
                          Aperçu hors Discord — données d'exemple
                        </p>
                      )}
                      {page}
                    </div>
                  </main>
                  <BottomNav views={views} active={view.id} onSelect={navigate} unreadViews={unreadViews} liveViews={liveViews} />
                  <ScreenGrain />
                </div>
              )}
              <PackTheater session={state.session} me={state.home.user} mapboxToken={state.session.config.mapboxToken} onOwnShowEnd={refreshHome} />
              <DailyNoticeToast />
            </MyPhotosProvider>
          </DailyProvider>
        </ArenaSpotlightsProvider>
      )}
    </InstanceConfigProvider>
  );
}
