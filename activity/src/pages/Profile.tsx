import { Backpack, BarChart3, Cake, Coins, Flame, Lock, Mountain, Package, PartyPopper, Sparkles, Store, Trophy, type LucideIcon } from 'lucide-react';
import { useCallback } from 'react';
import type { ProfileSummary } from '../../../src/features/activity/profile.types';
import { Avatar } from '../components/Avatar';
import { formatYmd, PeakHuntersCard, RanksCard, SalaryCard, WeekCard } from '../components/profile/ProfileCards';
import { Badge, Card, Kpi, LoadFailure, PageHeader, ProgressBar, Skeleton } from '../components/ui';
import { formatNumber, plural } from '../lib/format';
import { useBranding } from '../lib/branding';
import { useDaily } from '../lib/daily';
import { fetchProfile } from '../lib/member-api';
import type { Session } from '../lib/session';
import { useResource } from '../lib/use-resource';
import { hasView } from '../views/registry';
import type { Navigate } from '../views/view';
import { PEAK_HUNTERS_VIEW_ID } from '../../../src/features/activity/views/peak-hunters.view';

/** Un raccourci dont la vue n'existe pas encore (`shop`) reste masqué. */
const QUICK_LINKS: { view: string; params?: Record<string, string>; label: string; icon: LucideIcon }[] = [
  { view: PEAK_HUNTERS_VIEW_ID, params: { section: 'packs' }, label: 'Ouvrir mes packs', icon: Package },
  { view: PEAK_HUNTERS_VIEW_ID, params: { section: 'collection' }, label: 'Ma collection', icon: Mountain },
  { view: 'shop', label: 'Boutique', icon: Store },
  { view: 'inventory', label: 'Inventaire', icon: Backpack },
  { view: 'stats', label: 'Mes stats', icon: BarChart3 },
  { view: 'leaderboards', label: 'Classements', icon: Trophy },
  { view: 'parties', label: 'Soirées', icon: PartyPopper },
];

function QuickLinks({ onNavigate }: { onNavigate: Navigate }) {
  const links = QUICK_LINKS.filter(link => hasView(link.view));
  return (
    <nav aria-label="Raccourcis" className="animate-rise -mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:flex-wrap">
      {links.map(({ view, params, label, icon: Icon }) => (
        <button
          key={label}
          onClick={() => onNavigate(view, params)}
          className="flex shrink-0 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm font-medium text-white/80 transition hover:border-white/20 hover:bg-white/[0.08] hover:text-white"
        >
          <Icon size={16} className="text-glow-cyan" />
          {label}
        </button>
      ))}
    </nav>
  );
}

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

function birthdayKpi(birthday: ProfileSummary['birthday']): { label: string; value: string; detail: string } {
  if (!birthday) return { label: 'Anniversaire', value: '—', detail: 'Ajoute-le avec /profile sur le serveur' };
  return {
    label: 'Anniversaire',
    value: `${birthday.day === 1 ? '1er' : birthday.day} ${MONTHS[birthday.month - 1]}`,
    detail: birthday.daysUntil === 0 ? "C'est aujourd'hui, bon anniversaire !" : `Dans ${plural(birthday.daysUntil, 'jour')}`,
  };
}

function ProfileHeader({ data }: { data: ProfileSummary }) {
  const { user, profile } = data;
  return (
    <header className="animate-rise flex flex-wrap items-center gap-4">
      <Avatar userId={user.id} name={user.displayName} size={72} />
      <div className="min-w-48 flex-1">
        <h1 className="truncate text-3xl font-black tracking-tight md:text-4xl">{user.displayName}</h1>
        <p className="truncate text-white/55">
          @{user.username}
          {profile && ` · niveau ${profile.level}`}
        </p>
      </div>
      <Badge className="text-white/60">
        <Lock size={12} /> Visible par toi seul
      </Badge>
    </header>
  );
}

function ProfileContent({ data, onNavigate }: { data: ProfileSummary; onNavigate: Navigate }) {
  const { currencyName, currencySymbol } = useBranding();
  const { profile, streak } = data;
  return (
    <>
      <ProfileHeader data={data} />
      <QuickLinks onNavigate={onNavigate} />

      {!profile && (
        <Card className="border-glow-violet/30">
          <p className="font-semibold">Ton profil n'existe pas encore.</p>
          <p className="text-sm text-white/60">Écris un message sur le serveur ou passe en vocal : il se crée tout seul.</p>
        </Card>
      )}

      {profile && (
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <Kpi delay={60} icon={<Coins size={14} />} label="Solde" value={`${formatNumber(profile.money)} ${currencySymbol}`} detail={currencyName} />
          <Kpi
            delay={120}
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
          <Kpi delay={180} icon={<Flame size={14} />} label="Série" value={plural(streak.days, 'jour')} detail={streak.since ? `depuis ${formatYmd(streak.since)}` : 'Passe sur le serveur pour la lancer'} />
          <Kpi delay={240} icon={<Cake size={14} />} {...birthdayKpi(data.birthday)} />
        </div>
      )}

      {profile && (
        <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
          <SalaryCard salary={data.salary} delay={300} />
          {data.week && <WeekCard week={data.week} delay={360} />}
          <div className="lg:col-span-2 xl:col-span-1">
            <RanksCard ranks={data.ranks} delay={420} onNavigate={onNavigate} />
          </div>
        </div>
      )}

      <PeakHuntersCard peakHunters={data.peakHunters} delay={480} onNavigate={onNavigate} />
    </>
  );
}

export function Profile({ session, onNavigate }: { session: Session; onNavigate: Navigate }) {
  const { claimedThisSession } = useDaily();
  const load = useCallback(() => fetchProfile(session), [session, claimedThisSession]);
  const { resource, reload } = useResource(load);

  return (
    <div className="flex flex-col gap-5">
      {resource.status === 'loading' && (
        <>
          <Skeleton className="h-20" />
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-32" />
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Skeleton className="h-64" />
            <Skeleton className="h-64" />
            <Skeleton className="h-64" />
          </div>
        </>
      )}
      {resource.status === 'error' && (
        <>
          <PageHeader title="Profil" subtitle="Ton solde, ton salaire et tes rangs, visibles par toi seul." />
          <LoadFailure onRetry={reload} />
        </>
      )}
      {resource.status === 'ready' && <ProfileContent data={resource.data} onNavigate={onNavigate} />}
    </div>
  );
}
