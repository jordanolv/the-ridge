import {
  ArrowRight,
  Cake,
  Coins,
  Compass,
  Flag,
  Flame,
  Gift,
  HelpCircle,
  Link2,
  Loader2,
  Lock,
  Mountain,
  Package,
  PartyPopper,
  Sparkles,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, type ReactNode } from 'react';
import type {
  ExpeditionTierName,
  HomeActionCard,
  HomeActionKind,
  HomeEmptyState,
  HomeSummary,
} from '../../../src/features/activity/activity.types';
import { HOME_VIEW_ID } from '../../../src/features/activity/activity-views';
import type { ProfileSummary } from '../../../src/features/activity/profile.types';
import { HOME_DISCOVER_SECTION } from '../../../src/features/activity/views/home.view';
import { PEAK_HUNTERS_VIEW_ID } from '../../../src/features/activity/views/peak-hunters.view';
import { Avatar } from '../components/Avatar';
import { WhatsNewBanner } from '../components/home/WhatsNewBanner';
import { ArenaSpotlight } from '../components/arena/ArenaSpotlight';
import { ParticipantStack, PartyCover } from '../components/parties/PartyParts';
import { birthdayKpi, RanksCard, SalaryCard, WeekCard } from '../components/profile/ProfileCards';
import { RarityProgressList } from '../components/profile/RarityProgressList';
import { Badge, Card, CardTitle, Kpi, LoadFailure, ProgressBar, Skeleton } from '../components/ui';
import { useArenaSpotlights } from '../lib/arena-live';
import { useBranding, useInstanceFeatures } from '../lib/branding';
import { useHasUnreadChangelog } from '../lib/changelog-seen';
import { useDaily } from '../lib/daily';
import { formatNumber, formatPartyDate, greeting, plural } from '../lib/format';
import { fetchProfile } from '../lib/member-api';
import type { Session } from '../lib/session';
import { useResource, type Resource } from '../lib/use-resource';
import { STATS_LEADERBOARDS_SECTION, STATS_VIEW_ID, TCG_PEAK_HUNTERS_SECTION, TCG_VIEW_ID } from '../lib/view-redirects';
import { hasView, VIEWS } from '../views/registry';
import type { Navigate } from '../views/view';

const TIERS: { id: ExpeditionTierName; label: string; color: string }[] = [
  { id: 'sentier', label: 'Sentier', color: 'bg-tier-sentier' },
  { id: 'falaise', label: 'Falaise', color: 'bg-tier-falaise' },
  { id: 'sommet', label: 'Sommet', color: 'bg-tier-sommet' },
];

interface Shortcut {
  view: string;
  params?: Record<string, string>;
  label?: string;
  icon?: LucideIcon;
}

const SHORTCUTS: readonly Shortcut[] = [
  { view: TCG_VIEW_ID },
  { view: TCG_VIEW_ID, params: { section: TCG_PEAK_HUNTERS_SECTION }, label: 'Peak Hunters', icon: Mountain },
  { view: 'shop' },
  { view: 'parties' },
  { view: STATS_VIEW_ID, params: { section: STATS_LEADERBOARDS_SECTION }, label: 'Classements', icon: Trophy },
  { view: STATS_VIEW_ID, label: 'Stats' },
  { view: 'inventory' },
  { view: 'rocket-league' },
];

const ACTION_ICONS: Record<HomeActionKind, ReactNode> = {
  daily: <Gift size={18} />,
  packs: <Package size={18} />,
  expeditions: <Compass size={18} />,
  challenge: <Flag size={18} />,
  enigme: <HelpCircle size={18} />,
  quiz: <HelpCircle size={18} />,
  'rl-tournament': <Trophy size={18} />,
  party: <PartyPopper size={18} />,
  'rl-link': <Link2 size={18} />,
};

const CATEGORY_STYLE: Record<HomeActionCard['category'], string> = {
  reward: 'border-glow-cyan/25 bg-gradient-to-br from-glow-cyan/[0.08] via-white/[0.03] to-transparent',
  event: 'border-glow-violet/25 bg-gradient-to-br from-glow-violet/[0.09] via-white/[0.03] to-transparent',
  party: 'border-glow-pink/25 bg-gradient-to-br from-glow-pink/[0.08] via-white/[0.03] to-transparent',
  setup: 'border-white/10 bg-white/[0.03]',
};

const ICON_ACCENT: Record<HomeActionCard['category'], string> = {
  reward: 'bg-glow-cyan/15 text-glow-cyan',
  event: 'bg-glow-violet/15 text-glow-violet',
  party: 'bg-glow-pink/15 text-glow-pink',
  setup: 'bg-white/10 text-white/75',
};

const MAX_ACTIONS_BESIDE_HIGHLIGHTS = 2;

const today = () => new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

function DailyClaimButton({ label }: { label?: string }) {
  const { claim, claiming, showInlineClaim } = useDaily();
  useEffect(showInlineClaim, [showInlineClaim]);
  return (
    <button
      onClick={claim}
      disabled={claiming}
      className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-glow-violet to-glow-cyan px-3.5 py-2 text-xs font-semibold text-night-950 transition hover:brightness-110 disabled:opacity-60"
    >
      {claiming ? <Loader2 size={14} className="animate-spin" /> : <Gift size={14} />}
      {label ?? 'Réclamer'}
    </button>
  );
}

function ActionTile({ action, onNavigate }: { action: HomeActionCard; onNavigate: Navigate }) {
  const canOpen = hasView(action.targetView);
  const target = canOpen ? action.targetView : null;

  return (
    <article
      className={`flex min-w-0 flex-col justify-between gap-3 rounded-2xl border p-4 transition hover:border-white/20 ${CATEGORY_STYLE[action.category]}`}
    >
      <div className="flex items-start gap-3">
        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${ICON_ACCENT[action.category]}`}>
          {ACTION_ICONS[action.kind]}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold leading-snug text-balance text-white">{action.title}</h3>
            {action.badge && <Badge className="shrink-0 text-[11px] text-white/75">{action.badge}</Badge>}
          </div>
          <p className="mt-1 text-sm leading-relaxed text-white/60">{action.subtitle}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        {action.discordCommand ? (
          <code className="rounded-lg border border-white/10 bg-night-950/60 px-2.5 py-1 text-xs font-semibold text-glow-cyan">
            {action.discordCommand}
          </code>
        ) : (
          <span />
        )}
        {action.kind === 'daily' ? (
          <DailyClaimButton label={action.actionLabel} />
        ) : target && (
          <button
            onClick={() => onNavigate(target)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              action.category === 'setup'
                ? 'border border-white/15 text-white/85 hover:bg-white/10'
                : 'bg-gradient-to-r from-glow-violet to-glow-cyan text-night-950 hover:brightness-110'
            }`}
          >
            {action.actionLabel ?? 'Ouvrir'}
            <ArrowRight size={14} />
          </button>
        )}
      </div>
    </article>
  );
}

function EmptyStateCard({ emptyState, onNavigate }: { emptyState: HomeEmptyState; onNavigate: Navigate }) {
  return (
    <Card delay={60} className="border-glow-violet/25">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-glow-cyan">
            {emptyState.variant === 'new-member' ? 'Premiers pas' : 'À jour'}
          </p>
          <h2 className="mt-1 text-xl font-black tracking-tight">{emptyState.title}</h2>
          <p className="mt-1 text-sm text-white/65">{emptyState.description}</p>
        </div>
      </div>

      {emptyState.tips.length > 0 && (
        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {emptyState.tips.map(tip => {
            const target = hasView(tip.targetView) ? tip.targetView : null;
            return (
              <div key={tip.id} className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
                <div>
                  <p className="font-semibold text-white">{tip.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-white/60">{tip.detail}</p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {tip.discordCommand && (
                    <code className="rounded-md border border-white/10 bg-night-950/60 px-2 py-0.5 text-xs font-semibold text-glow-cyan">
                      {tip.discordCommand}
                    </code>
                  )}
                  {target && (
                    <button
                      onClick={() => onNavigate(target)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-white/85 transition hover:bg-white/10"
                    >
                      {tip.actionLabel ?? 'Ouvrir'}
                      <ArrowRight size={13} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

function MyProgress({ profile, onRetry, onNavigate }: { profile: Resource<ProfileSummary>; onRetry: () => void; onNavigate: Navigate }) {
  return (
    <section aria-labelledby="my-progress" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="my-progress" className="text-lg font-black tracking-tight">
          Ma progression
        </h2>
        <Badge className="text-white/60">
          <Lock size={12} /> Visible par toi seul
        </Badge>
      </div>
      {profile.status === 'loading' && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      )}
      {profile.status === 'error' && <LoadFailure onRetry={onRetry} />}
      {profile.status === 'ready' && (
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          {profile.data.week && <WeekCard week={profile.data.week} delay={260} />}
          <SalaryCard salary={profile.data.salary} delay={300} />
          <div className="lg:col-span-2 xl:col-span-1">
            <RanksCard ranks={profile.data.ranks} delay={340} onNavigate={onNavigate} />
          </div>
        </div>
      )}
    </section>
  );
}

export function Home({ session, home, onNavigate }: { session: Session; home: HomeSummary; onNavigate: Navigate }) {
  const { currencyName, currencySymbol } = useBranding();
  const features = useInstanceFeatures();
  const loadProfile = useCallback(() => fetchProfile(session), [session, home]);
  const { resource: myProfile, reload: reloadProfile } = useResource(loadProfile);
  const fresh = myProfile.status === 'ready' ? myProfile.data : home;
  const { user } = home;
  const { profile, peakHunters } = fresh;
  const packCount = TIERS.reduce((total, tier) => total + peakHunters.packs[tier.id], 0);
  const hasUnreadChangelog = useHasUnreadChangelog(home.latestVersion);
  const canOpenPeakHunters = hasView(PEAK_HUNTERS_VIEW_ID, features);
  const canOpenParties = hasView('parties', features);
  const shortcuts = SHORTCUTS.flatMap(shortcut => {
    const view = VIEWS.find(candidate => candidate.id === shortcut.view && hasView(candidate.id, features));
    return view ? [{ ...shortcut, label: shortcut.label ?? view.label, icon: shortcut.icon ?? view.icon }] : [];
  });
  const { spotlights, refresh: refreshArena } = useArenaSpotlights();
  useEffect(refreshArena, [refreshArena]);
  const hasActions = home.actions.length > 0;
  const besideActions = hasActions && spotlights.length > 0 && home.actions.length <= MAX_ACTIONS_BESIDE_HIGHLIGHTS;
  const highlightCount = 1 + spotlights.length;
  const highlightGrid = highlightCount > 1 ? (highlightCount % 2 === 0 ? '@2xl:grid-cols-2' : '@2xl:grid-cols-2 @5xl:grid-cols-3') : '';

  return (
    <div className="flex flex-col gap-5">
      <header className="animate-rise flex flex-wrap items-center gap-4">
        <div className="animate-float">
          <Avatar userId={user.id} name={user.displayName} size={64} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm capitalize text-white/55">{today()}</p>
          <h1 className="truncate text-3xl font-black tracking-tight md:text-4xl">
            {greeting()}, <span className="text-gradient">{user.displayName}</span>
          </h1>
          <p className="truncate text-sm text-white/45">@{user.username}</p>
        </div>
      </header>

      {shortcuts.length > 0 && (
        <nav aria-label="Raccourcis rapides" data-testid="home-shortcuts" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap sm:overflow-visible">
          {shortcuts.map(({ view, params, label, icon: Icon }) => (
            <button
              key={`${view}:${label}`}
              onClick={() => onNavigate(view, params)}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-sm font-medium text-white/80 transition hover:border-white/25 hover:bg-white/10 hover:text-white"
            >
              <Icon size={15} className="text-glow-cyan" />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      )}

      <div className="@container" data-testid="home-top">
        <div className={`grid grid-cols-1 gap-4 ${besideActions ? '@4xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]' : ''}`}>
          <div
            data-testid="home-highlights"
            className={`grid min-w-0 auto-rows-fr gap-4 ${besideActions ? '@2xl:grid-cols-2 @4xl:grid-cols-1' : highlightGrid}`}
          >
            <WhatsNewBanner
              className={highlightCount % 2 === 1 && highlightCount > 1 ? '@2xl:@max-5xl:col-span-2' : ''}
              version={home.latestVersion}
              unread={hasUnreadChangelog}
              onOpen={() => onNavigate(HOME_VIEW_ID, { section: HOME_DISCOVER_SECTION })}
            />
            {spotlights.map(spotlight => (
              <ArenaSpotlight key={spotlight.discipline.id} spotlight={spotlight} onNavigate={onNavigate} />
            ))}
          </div>
          {hasActions && (
            <Card delay={40} className="@container/actions min-w-0">
              <CardTitle icon={<Sparkles size={16} />} aside={<Badge className="text-glow-cyan">{plural(home.actions.length, 'action')}</Badge>}>
                Quoi faire maintenant
              </CardTitle>
              <div className={`grid grid-cols-1 gap-3 ${home.actions.length > 1 ? '@xl/actions:grid-cols-2' : ''}`} data-testid="home-actions">
                {home.actions.map(action => (
                  <ActionTile key={action.id} action={action} onNavigate={onNavigate} />
                ))}
              </div>
            </Card>
          )}
        </div>
      </div>

      {home.emptyState && <EmptyStateCard emptyState={home.emptyState} onNavigate={onNavigate} />}

      {profile && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <Kpi
            delay={100}
            icon={<Coins size={14} />}
            label="Solde"
            value={`${formatNumber(profile.money)} ${currencySymbol}`}
            detail={
              profile.packBudget
                ? `Budget packs : ${formatNumber(profile.packBudget.remaining)} / ${formatNumber(profile.packBudget.cap)} ${currencySymbol}`
                : currencyName
            }
          />
          <Kpi
            delay={150}
            icon={<Sparkles size={14} />}
            label="Niveau"
            value={String(profile.level)}
            detail={
              <div className="mt-1 flex flex-col gap-1.5">
                <ProgressBar value={profile.xp.current} max={profile.xp.required} className="from-amber-400 to-yellow-200" />
                <span>
                  {formatNumber(profile.xp.current)} / {formatNumber(profile.xp.required)} XP
                </span>
              </div>
            }
          />
          <Kpi
            delay={200}
            icon={<Flame size={14} />}
            label="Série active"
            value={plural(profile.streak, 'jour')}
            detail={profile.streak > 0 ? 'Continue comme ça !' : 'Passe sur le serveur pour la lancer'}
          />
          {myProfile.status === 'loading' ? (
            <Skeleton className="min-h-28" />
          ) : (
            <Kpi delay={250} icon={<Cake size={14} />} {...birthdayKpi(myProfile.status === 'ready' ? myProfile.data.birthday : null)} />
          )}
        </div>
      )}

      {profile && <MyProgress profile={myProfile} onRetry={reloadProfile} onNavigate={onNavigate} />}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card delay={300} className="flex flex-col">
          <CardTitle icon={<Package size={16} />} aside={packCount > 0 && <Badge className="text-glow-cyan">{packCount} à ouvrir</Badge>}>
            Packs
          </CardTitle>
          <div className="flex flex-1 flex-col gap-3">
            {TIERS.map(tier => (
              <div key={tier.id} className="flex items-center gap-3 rounded-xl bg-white/[0.03] px-3 py-2.5">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${tier.color}`} />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{tier.label}</p>
                  <p className="truncate text-xs text-white/45">{plural(peakHunters.expeditions[tier.id], 'expédition')} en attente</p>
                </div>
                <p className="text-right">
                  <span className="text-2xl font-black">{peakHunters.packs[tier.id]}</span>
                  <span className="ml-1 text-xs text-white/45">{peakHunters.packs[tier.id] > 1 ? 'packs' : 'pack'}</span>
                </p>
              </div>
            ))}
          </div>
          {canOpenPeakHunters && (
            <button onClick={() => onNavigate(PEAK_HUNTERS_VIEW_ID, { section: 'packs' })} className="mt-4 rounded-xl bg-gradient-to-r from-glow-violet to-glow-cyan py-2.5 font-semibold text-night-950 transition hover:brightness-110">
              Ouvrir mes packs
            </button>
          )}
        </Card>

        <Card delay={360} className="flex flex-col">
          <CardTitle icon={<Mountain size={16} />}>Collection</CardTitle>
          <div className="flex items-baseline gap-2">
            <span className="text-5xl font-black tracking-tight">{peakHunters.owned}</span>
            <span className="text-white/50">/ {peakHunters.total} sommets</span>
          </div>
          <div className="mt-3">
            <ProgressBar value={peakHunters.owned} max={peakHunters.total} />
          </div>
          <div className="mt-5">
            <RarityProgressList rarities={peakHunters.byRarity} />
          </div>
          <div className="mt-auto pt-5">
            <div className="mb-1.5 flex justify-between text-sm text-white/55">
              <span>Fragments</span>
              <span className="font-semibold text-white/80">
                {peakHunters.fragments} / {peakHunters.fragmentsPerExpedition}
              </span>
            </div>
            <ProgressBar value={peakHunters.fragments} max={peakHunters.fragmentsPerExpedition} className="from-emerald-300 to-glow-cyan" />
            {canOpenPeakHunters && (
              <button onClick={() => onNavigate(PEAK_HUNTERS_VIEW_ID, { section: 'collection' })} className="mt-4 w-full rounded-xl border border-white/15 py-2.5 text-sm font-semibold text-white/80 transition hover:bg-white/5">
                Explorer la collection
              </button>
            )}
          </div>
        </Card>

        <Card delay={420} className="flex flex-col">
          <CardTitle icon={<PartyPopper size={16} />} aside={home.nextParty?.status === 'started' && <Badge className="text-rose-200">En cours</Badge>}>
            Soirées
          </CardTitle>
          {home.nextParty ? (
            <div className="flex flex-1 flex-col gap-3">
              <PartyCover party={home.nextParty} className="h-28 rounded-xl" />
              <div>
                <p className="truncate font-bold">{home.nextParty.name}</p>
                <p className="truncate text-sm text-white/55">
                  {home.nextParty.status === 'started' ? `${home.nextParty.game} · en ce moment` : `${formatPartyDate(home.nextParty.startsAt)} · ${home.nextParty.game}`}
                </p>
              </div>
              <ParticipantStack party={home.nextParty} />
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 py-4 text-center">
              <PartyPopper size={36} className="text-glow-pink/70" />
              <p className="font-semibold">Aucune soirée prévue</p>
              <p className="text-sm text-white/55">Les soirées du serveur apparaîtront ici dès qu'elles sont annoncées.</p>
            </div>
          )}
          {canOpenParties && (
            <button onClick={() => onNavigate('parties')} className="mt-4 rounded-xl border border-white/15 py-2.5 font-semibold text-white/80 transition hover:bg-white/5">
              Voir les soirées
            </button>
          )}
        </Card>
      </div>

    </div>
  );
}
