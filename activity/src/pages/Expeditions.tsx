import {
  CheckCircle2,
  Compass,
  Flame,
  Mountain,
  Puzzle,
  Sparkles,
  Swords,
  Ticket,
  Timer,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import type {
  ActiveRaidStatus,
  DailyMountainStatus,
  ExpeditionsSummary,
  ExpeditionTierInfo,
  ExpeditionTierName,
  LaunchExpeditionResult,
} from '../../../src/features/activity/activity.types';
import { MAX_EXPEDITIONS_PER_LAUNCH } from '../../../src/features/activity/activity.types';
import { Badge, Card, CardTitle, LoadFailure, PageHeader, ProgressBar, Skeleton } from '../components/ui';
import { fetchExpeditions, launchExpedition } from '../lib/api';
import { formatDuration, formatNumber, timeUntil } from '../lib/format';
import type { Session } from '../lib/session';
import { useResource } from '../lib/use-resource';
import type { Navigate } from '../views/view';
import { PEAK_HUNTERS_VIEW_ID } from '../../../src/features/activity/views/peak-hunters.view';

type ExpeditionSuccess = Extract<LaunchExpeditionResult, { ok: true }>;

const EXPEDITIONS_REFRESH_MS = 30_000;

function MountainPreviewImage({ src, alt, color, className = '' }: { src: string; alt: string; color: string; className?: string }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed) {
    return (
      <div
        className={`grid place-items-center bg-gradient-to-br from-night-800 to-night-950 ${className}`}
        style={{ backgroundImage: `radial-gradient(circle at 30% 25%, ${color}44, transparent 70%)` }}
      >
        <Mountain size={36} style={{ color }} />
      </div>
    );
  }

  return <img src={src} alt={alt} onError={() => setFailed(true)} className={`object-cover ${className}`} />;
}

function DailyMountainCard({ daily }: { daily: DailyMountainStatus | null }) {
  if (!daily) {
    return (
      <Card delay={60}>
        <CardTitle icon={<Compass size={16} />}>Montagne du jour</CardTitle>
        <p className="text-sm text-white/55">
          Aucune montagne du jour n’est encore tirée. Passe en vocal pour suivre la prochaine ascension.
        </p>
      </Card>
    );
  }

  const remainingSeconds = Math.max(0, daily.unlockSecondsRequired - daily.voiceSecondsToday);
  const progressSeconds = daily.rewardClaimed
    ? daily.unlockSecondsRequired
    : Math.min(daily.voiceSecondsToday, daily.unlockSecondsRequired);

  return (
    <Card delay={60} flush>
      <div className="grid sm:grid-cols-[220px_1fr]">
        <div className="relative h-44 sm:h-full">
          <MountainPreviewImage src={daily.image} alt={daily.label} color={daily.color} className="h-full w-full" />
          <div className="absolute inset-0 bg-gradient-to-t from-night-950/90 via-transparent to-transparent sm:bg-gradient-to-r sm:from-transparent sm:to-night-950/70" />
          <span
            className="absolute left-3 top-3 rounded-full px-2.5 py-0.5 text-xs font-bold text-night-950"
            style={{ backgroundColor: daily.color }}
          >
            {daily.rarityLabel}
          </span>
        </div>

        <div className="flex flex-col justify-between gap-4 p-5">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-white/55">
                <Compass size={14} /> Montagne du jour
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                {daily.owned && (
                  <Badge className="border-white/15 bg-white/5 text-white/80">
                    <CheckCircle2 size={12} className="text-emerald-300" /> Déjà en collection
                  </Badge>
                )}
                {daily.rewardClaimed ? (
                  <Badge className="border-emerald-400/30 bg-emerald-400/10 text-emerald-200">
                    <CheckCircle2 size={12} /> Récompense du jour obtenue
                  </Badge>
                ) : remainingSeconds === 0 ? (
                  <Badge className="text-glow-cyan">
                    <Timer size={12} /> Attribution en cours…
                  </Badge>
                ) : (
                  <Badge className="text-glow-cyan">
                    <Timer size={12} /> {formatDuration(remainingSeconds)} de voc restant
                  </Badge>
                )}
              </div>
            </div>

            <h2 className="mt-2 text-2xl font-black tracking-tight">{daily.label}</h2>
            <p className="mt-1 text-sm text-white/60">
              {daily.altitude} · {daily.flags.map((flag, idx) => `${flag} ${daily.countries[idx] ?? ''}`).join(' · ')}
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 text-xs text-white/60">
              <span>
                {daily.owned && !daily.rewardClaimed
                  ? `Vocal du jour (+${formatNumber(daily.duplicateFragments)} fragment${daily.duplicateFragments > 1 ? 's' : ''} doublon)`
                  : 'Vocal du jour'}
              </span>
              <span className="font-semibold text-white">
                {formatDuration(progressSeconds)} / {formatDuration(daily.unlockSecondsRequired)}
              </span>
            </div>
            <ProgressBar
              value={progressSeconds}
              max={daily.unlockSecondsRequired}
              className={daily.rewardClaimed ? 'from-emerald-400 to-teal-300' : 'from-glow-cyan to-glow-violet'}
            />
          </div>
        </div>
      </div>
    </Card>
  );
}

function ActiveRaidCard({ raid }: { raid: ActiveRaidStatus }) {
  const damaged = Math.max(0, raid.maxHp - raid.currentHp);
  return (
    <Card delay={90} className="border-amber-300/20">
      <CardTitle
        icon={<Swords size={16} className="text-amber-300" />}
        aside={
          <Badge className="text-amber-200">
            Fin {timeUntil(raid.endsAt)}
          </Badge>
        }
      >
        Raid en cours
      </CardTitle>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-lg font-black">
            {raid.mountainLabel}{' '}
            <span className="text-sm font-semibold" style={{ color: raid.color }}>
              · {raid.rarityLabel}
            </span>
          </p>
          <p className="text-xs text-white/55">
            {raid.altitude} · {formatNumber(raid.participants)} participants · Ta contribution : {formatNumber(raid.userContribution)} pts
          </p>
        </div>
        <p className="text-sm font-bold text-amber-200">
          {formatNumber(raid.currentHp)} / {formatNumber(raid.maxHp)} PV
        </p>
      </div>
      <div className="mt-3">
        <ProgressBar value={damaged} max={raid.maxHp} className="from-amber-400 to-rose-400" />
      </div>
    </Card>
  );
}

const plural = (count: number, word: string) => `${formatNumber(count)} ${word}${count > 1 ? 's' : ''}`;

function batchSizes(tickets: number): number[] {
  const all = Math.min(tickets, MAX_EXPEDITIONS_PER_LAUNCH);
  return [1, 5, all].filter((size, index, sizes) => size <= tickets && size > 0 && sizes.indexOf(size) === index);
}

function batchLabel(size: number, tickets: number): string {
  if (size === 1) return '×1';
  if (size === Math.min(tickets, MAX_EXPEDITIONS_PER_LAUNCH) && size !== 5) return tickets > MAX_EXPEDITIONS_PER_LAUNCH ? `×${size}` : `Tout (${size})`;
  return `×${size}`;
}

function OutcomeBadge({ result }: { result: ExpeditionSuccess }) {
  const { card, batch } = result;
  if (batch.count > 1) {
    return (
      <Badge className="shrink-0 border-emerald-400/30 bg-emerald-400/15 text-emerald-200">
        <Sparkles size={12} /> {plural(batch.discoveries, 'nouvelle')} · {plural(batch.duplicates, 'doublon')}
      </Badge>
    );
  }
  return card.isDuplicate ? (
    <Badge className="shrink-0 border-amber-300/30 bg-amber-300/10 text-amber-200">
      Doublon · +{plural(card.fragmentsGained, 'fragment')}
    </Badge>
  ) : (
    <Badge className="shrink-0 border-emerald-400/30 bg-emerald-400/15 text-emerald-200">
      <Sparkles size={12} /> Nouvelle montagne !
    </Badge>
  );
}

function ResultDetails({ result }: { result: ExpeditionSuccess }) {
  const { batch, cards, card } = result;
  if (batch.count === 1) {
    return card.expeditionsAwarded > 0 ? (
      <p className="inline-flex max-w-full items-center gap-1.5 self-start truncate rounded-xl border border-glow-cyan/30 bg-glow-cyan/10 px-3 py-1 text-xs font-semibold text-glow-cyan">
        <Flame size={14} className="shrink-0" /> +{plural(card.expeditionsAwarded, 'ticket')} bonus grâce aux fragments !
      </p>
    ) : null;
  }
  return (
    <ul aria-label="Tirages du lot" className="flex min-h-0 flex-wrap content-start gap-1 overflow-y-auto">
      {cards.map((drawn, index) => (
        <li
          key={`${drawn.id}-${index}`}
          className={`inline-flex max-w-[11rem] items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
            drawn.isDuplicate ? 'border-white/10 bg-white/[0.04] text-white/55' : 'border-emerald-400/30 bg-emerald-400/10 text-emerald-100'
          }`}
        >
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: drawn.color }} />
          <span className="truncate">{drawn.label}</span>
          {!drawn.isDuplicate && <Sparkles size={10} className="shrink-0" />}
        </li>
      ))}
    </ul>
  );
}

function resultMeta(result: ExpeditionSuccess): string {
  const { card, batch } = result;
  if (batch.count === 1) return [card.altitude, ...card.flags.map((flag, idx) => `${flag} ${card.countries[idx] ?? ''}`)].join(' · ');
  const parts = [`Meilleur tirage : ${card.rarityLabel} · ${card.altitude}`];
  if (batch.fragmentsGained > 0) parts.push(`+${plural(batch.fragmentsGained, 'fragment')}`);
  if (batch.expeditionsAwarded > 0) parts.push(`+${plural(batch.expeditionsAwarded, 'ticket')} bonus`);
  return parts.join(' · ');
}

/** Hauteur figée quel que soit le tirage : le bouton Relancer ne doit jamais bouger sous le curseur entre deux clics. */
function LaunchResultCard({
  result,
  launching,
  onLaunchAgain,
  onViewCollection,
  onDismiss,
}: {
  result: ExpeditionSuccess;
  launching: boolean;
  onLaunchAgain: (count: number) => void;
  onViewCollection: () => void;
  onDismiss: () => void;
}) {
  const { card, batch } = result;
  const remainingForTier = result.tickets[result.tier];
  const relaunchCount = Math.min(batch.count, remainingForTier);

  return (
    <Card flush className="border-2" delay={0}>
      <div
        data-testid="expedition-result"
        className="grid h-[384px] grid-rows-[128px_minmax(0,1fr)] sm:h-[232px] sm:grid-cols-[260px_minmax(0,1fr)] sm:grid-rows-1"
        style={{ boxShadow: `inset 0 0 60px ${card.color}22` } as CSSProperties}
      >
        <div className="relative min-h-0 overflow-hidden">
          <MountainPreviewImage src={card.image} alt={card.label} color={card.color} className="absolute inset-0 h-full w-full" />
          <div className="absolute inset-0 bg-gradient-to-t from-night-950/90 via-transparent to-transparent" />
          <span
            className="absolute left-3 top-3 rounded-full px-3 py-1 text-xs font-black text-night-950 shadow"
            style={{ backgroundColor: card.color }}
          >
            {card.rarityLabel}
          </span>
        </div>

        <div className="flex min-h-0 min-w-0 flex-col gap-2 p-4 sm:p-5">
          <div className="flex shrink-0 items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2 overflow-hidden">
              <Badge className="shrink-0 text-white/80">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: result.tierColor }} />
                {batch.count > 1 ? `${batch.count} expéditions ${result.tierLabel}` : `Expédition ${result.tierLabel}`}
              </Badge>
              <OutcomeBadge result={result} />
            </div>
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Fermer le résultat"
              className="shrink-0 rounded-lg p-1 text-white/50 transition hover:bg-white/10 hover:text-white"
            >
              <X size={16} />
            </button>
          </div>

          <div className="shrink-0">
            <h2 className="truncate text-2xl font-black leading-8 tracking-tight sm:text-3xl sm:leading-9">{card.label}</h2>
            <p className="truncate text-sm leading-5 text-white/65">{resultMeta(result)}</p>
          </div>

          <div className="flex min-h-0 flex-1 flex-col">
            <ResultDetails result={result} />
          </div>

          <div className="flex shrink-0 flex-col gap-2 border-t border-white/10 pt-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
            <p className="truncate text-xs leading-4 text-white/55">
              Collection : <span className="font-semibold text-white">{formatNumber(result.totalUnlocked)} / {formatNumber(result.totalMountains)}</span> · Tickets {result.tierLabel} restants : <span className="font-semibold text-white">{formatNumber(remainingForTier)}</span>
            </p>
            <div className="flex shrink-0 gap-2">
              {relaunchCount > 0 && (
                <button
                  type="button"
                  disabled={launching}
                  onClick={() => onLaunchAgain(relaunchCount)}
                  className="h-9 whitespace-nowrap rounded-xl px-4 text-sm font-bold text-night-950 transition enabled:hover:brightness-110 disabled:cursor-wait disabled:opacity-50"
                  style={{ background: `linear-gradient(90deg, ${result.tierColor}, #67e8f9)` }}
                >
                  {launching ? 'Lancement…' : relaunchCount > 1 ? `Relancer ×${relaunchCount}` : `Relancer (${formatNumber(remainingForTier)})`}
                </button>
              )}
              <button
                type="button"
                onClick={onViewCollection}
                className="h-9 whitespace-nowrap rounded-xl border border-white/15 bg-white/5 px-4 text-sm font-semibold text-white/85 transition hover:bg-white/10"
              >
                Voir la collection
              </button>
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}

function TierCard({
  tier,
  delay,
  launching,
  launchingCount,
  onLaunch,
}: {
  tier: ExpeditionTierInfo;
  delay: number;
  launching: boolean;
  launchingCount: number | null;
  onLaunch: (count: number) => void;
}) {
  const empty = tier.tickets <= 0;
  const [single, ...batches] = batchSizes(tier.tickets);

  return (
    <Card delay={delay} className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-black tracking-tight" style={{ color: tier.color }}>
            {tier.label}
          </h3>
          <p className="mt-1 text-sm text-white/55">{tier.description}</p>
        </div>
        <span
          className={`grid h-10 min-w-10 place-items-center rounded-xl px-2.5 text-base font-black ${
            empty ? 'bg-white/5 text-white/35' : 'text-night-950 shadow-lg'
          }`}
          style={empty ? undefined : { backgroundColor: tier.color }}
        >
          {formatNumber(tier.tickets)}
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {tier.odds.map(odd => (
          <span
            key={odd.rarity}
            className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] font-medium text-white/75"
          >
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: odd.color }} />
            {odd.label} {odd.chance}%
          </span>
        ))}
      </div>

      <p className="text-xs text-white/45">
        {formatNumber(tier.opened)} expédition{tier.opened > 1 ? 's' : ''} lancée{tier.opened > 1 ? 's' : ''} au total
      </p>

      <div className="mt-auto flex gap-2">
        <button
          type="button"
          disabled={empty || launching}
          onClick={() => onLaunch(1)}
          className="flex h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl text-sm font-bold text-night-950 transition enabled:hover:brightness-110 disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-white/35"
          style={empty || launching ? undefined : { background: `linear-gradient(90deg, ${tier.color}, #67e8f9)` }}
        >
          <Ticket size={16} className="shrink-0" />
          <span className="truncate">{empty ? 'Aucun ticket' : launchingCount === single ? 'En cours…' : 'Lancer ×1'}</span>
        </button>
        {batches.map(size => (
          <button
            key={size}
            type="button"
            disabled={launching}
            onClick={() => onLaunch(size)}
            aria-label={`Lancer ${size} expéditions ${tier.label}`}
            className="h-10 shrink-0 whitespace-nowrap rounded-xl border border-white/15 bg-white/5 px-3 text-sm font-bold text-white/85 transition enabled:hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {launchingCount === size ? '…' : batchLabel(size, tier.tickets)}
          </button>
        ))}
      </div>
    </Card>
  );
}

export function Expeditions({ session, navigate }: { session: Session; navigate: Navigate }) {
  const loader = useCallback(() => fetchExpeditions(session), [session]);
  const { resource, reload } = useResource(loader);
  const [data, setData] = useState<ExpeditionsSummary | null>(null);
  const [launching, setLaunching] = useState<{ tier: ExpeditionTierName; count: number } | null>(null);
  const [lastResult, setLastResult] = useState<ExpeditionSuccess | null>(null);
  const [error, setError] = useState<string | null>(null);
  const retryRequestRef = useRef<{ tier: ExpeditionTierName; count: number; requestId: string } | null>(null);
  const launchingRef = useRef(false);
  const dataVersionRef = useRef(0);

  useEffect(() => {
    if (resource.status === 'ready') {
      dataVersionRef.current += 1;
      setData(resource.data);
    }
  }, [resource]);

  useEffect(() => {
    if (resource.status !== 'ready' || session.mode === 'preview') return;
    let cancelled = false;
    let inFlight = false;

    const refresh = () => {
      if (cancelled || inFlight || launchingRef.current || document.visibilityState === 'hidden') return;
      inFlight = true;
      const version = dataVersionRef.current;
      fetchExpeditions(session)
        .then(fresh => {
          if (!cancelled && !launchingRef.current && dataVersionRef.current === version) {
            setData(fresh);
          }
        })
        .catch(() => {})
        .finally(() => {
          inFlight = false;
        });
    };

    const timer = window.setInterval(refresh, EXPEDITIONS_REFRESH_MS);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [resource.status, session]);

  const handleLaunch = async (tier: ExpeditionTierName, count: number) => {
    if (launchingRef.current) return;
    launchingRef.current = true;
    dataVersionRef.current += 1;
    setLaunching({ tier, count });
    setError(null);

    const retry = retryRequestRef.current;
    const requestId = retry?.tier === tier && retry.count === count ? retry.requestId : crypto.randomUUID();
    retryRequestRef.current = { tier, count, requestId };

    try {
      const result = await launchExpedition(session, tier, requestId, count);
      retryRequestRef.current = null;

      if (!result.ok) {
        setError(
          result.reason === 'no-ticket'
            ? count > 1
              ? 'Tu n’as plus assez de tickets pour ce lot. Lance-les un par un ou passe en vocal pour en gagner.'
              : 'Tu n’as plus de ticket pour ce palier. Passe en vocal pour en gagner.'
            : 'Erreur lors du tirage de l’expédition. Réessaie dans un instant.',
        );
        return;
      }

      setLastResult(result);
      dataVersionRef.current += 1;
      setData(current => {
        if (!current) return current;
        return {
          ...current,
          fragments: result.fragments,
          fragmentsPerExpedition: result.fragmentsPerExpedition,
          totalUnlocked: result.totalUnlocked,
          totalMountains: result.totalMountains || current.totalMountains,
          dailyMountain:
            current.dailyMountain && result.cards.some(card => card.id === current.dailyMountain?.id)
              ? { ...current.dailyMountain, owned: true }
              : current.dailyMountain,
          tiers: current.tiers.map(t => ({
            ...t,
            tickets: result.tickets[t.id],
            opened: t.id === result.tier && !result.replayed ? t.opened + result.batch.count : t.opened,
          })),
        };
      });
    } catch {
      setError('Impossible de lancer l’expédition pour le moment. Réessaie.');
    } finally {
      launchingRef.current = false;
      setLaunching(null);
    }
  };

  if (resource.status === 'error') {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader title="Expéditions" subtitle="Lance tes tickets pour explorer de nouveaux sommets." />
        <LoadFailure onRetry={reload} />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader title="Expéditions" subtitle="Lance tes tickets pour explorer de nouveaux sommets." />
        <Skeleton className="h-44" />
        <div className="grid gap-4 sm:grid-cols-3">
          <Skeleton className="h-56" />
          <Skeleton className="h-56" />
          <Skeleton className="h-56" />
        </div>
      </div>
    );
  }

  const totalTickets = data.tiers.reduce((sum, t) => sum + t.tickets, 0);
  const errorBanner = error && (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-100">
      <span>{error}</span>
      <button type="button" onClick={() => setError(null)} aria-label="Fermer l’erreur" className="text-rose-200/70 hover:text-white">
        <X size={16} />
      </button>
    </div>
  );

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Expéditions"
        subtitle="Lance tes tickets gagnés en vocal pour débloquer des sommets Peak Hunters."
        aside={
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="text-white/80">
              <Mountain size={13} /> {formatNumber(data.totalUnlocked)} / {formatNumber(data.totalMountains)}
            </Badge>
            <button
              type="button"
              onClick={() => navigate(PEAK_HUNTERS_VIEW_ID, { section: 'collection' })}
              className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white/85 transition hover:bg-white/10"
            >
              Collection
            </button>
          </div>
        }
      />

      {lastResult && (
        <LaunchResultCard
          result={lastResult}
          launching={launching !== null}
          onLaunchAgain={count => void handleLaunch(lastResult.tier, count)}
          onViewCollection={() => navigate(PEAK_HUNTERS_VIEW_ID, { section: 'collection' })}
          onDismiss={() => setLastResult(null)}
        />
      )}

      {errorBanner}

      <div className="grid gap-4 sm:grid-cols-3">
        {data.tiers.map((tier, index) => (
          <TierCard
            key={tier.id}
            tier={tier}
            delay={40 + index * 50}
            launching={launching !== null}
            launchingCount={launching?.tier === tier.id ? launching.count : null}
            onLaunch={count => void handleLaunch(tier.id, count)}
          />
        ))}
      </div>

      <Card delay={200}>
        <CardTitle
          icon={<Puzzle size={16} className="text-amber-300" />}
          aside={
            <Badge className="text-white/75">
              {formatNumber(data.fragments)} / {formatNumber(data.fragmentsPerExpedition)} fragments
            </Badge>
          }
        >
          Fragments de doublons
        </CardTitle>
        <ProgressBar value={data.fragments} max={data.fragmentsPerExpedition} className="from-amber-400 to-glow-violet" />
        <p className="mt-2.5 text-xs text-white/50">
          Chaque palier de {formatNumber(data.fragmentsPerExpedition)} fragments se convertit automatiquement en un ticket d’expédition bonus.
          {totalTickets === 0 ? ' Passe en vocal ou dans la boutique pour obtenir de nouvelles cartes.' : ''}
        </p>
      </Card>

      <DailyMountainCard daily={data.dailyMountain} />

      {data.activeRaid && <ActiveRaidCard raid={data.activeRaid} />}
    </div>
  );
}
