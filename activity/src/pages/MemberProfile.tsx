import { Flame, Globe, Mountain, Sparkles, UserX } from 'lucide-react';
import { useCallback } from 'react';
import type { MemberProfile as MemberProfileData } from '../../../src/features/activity/profile.types';
import { PEAK_HUNTERS_VIEW_ID } from '../../../src/features/activity/views/peak-hunters.view';
import { Avatar } from '../components/Avatar';
import { RanksCard } from '../components/profile/ProfileCards';
import { RarityProgressList } from '../components/profile/RarityProgressList';
import { Badge, Card, CardTitle, Kpi, LoadFailure, PageHeader, ProgressBar, Skeleton } from '../components/ui';
import { formatNumber, plural } from '../lib/format';
import { fetchMemberProfile } from '../lib/member-api';
import type { Session } from '../lib/session';
import { useResource } from '../lib/use-resource';
import { hasView } from '../views/registry';
import type { Navigate } from '../views/view';

function MemberHeader({ member }: { member: MemberProfileData }) {
  const { user } = member;
  return (
    <header className="animate-rise flex flex-wrap items-center gap-4">
      <Avatar userId={user.id} name={user.displayName} size={72} />
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-3xl font-black tracking-tight md:text-4xl">{user.displayName}</h1>
        <p className="truncate text-white/55">@{user.username}</p>
      </div>
      <Badge className="text-white/60">
        <Globe size={12} /> Profil public
      </Badge>
    </header>
  );
}

function MemberContent({ member, onNavigate }: { member: MemberProfileData; onNavigate: Navigate }) {
  const { level, collection } = member;
  return (
    <>
      <MemberHeader member={member} />
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <Kpi
          delay={60}
          icon={<Sparkles size={14} />}
          label="Niveau"
          value={level ? String(level.level) : '—'}
          detail={
            level ? (
              <div className="mt-1 flex flex-col gap-1.5">
                <ProgressBar value={level.xp.current} max={level.xp.required} className="from-amber-400 to-yellow-200" />
                <span>
                  {formatNumber(level.xp.current)} / {formatNumber(level.xp.required)} XP
                </span>
              </div>
            ) : (
              'Pas encore de profil'
            )
          }
        />
        <Kpi delay={120} icon={<Flame size={14} />} label="Série" value={plural(member.streak, 'jour')} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card delay={180} className="flex flex-col">
          <CardTitle icon={<Mountain size={16} />}>Collection</CardTitle>
          <div className="flex items-baseline gap-2">
            <span className="text-4xl font-black tracking-tight">{collection.owned}</span>
            <span className="text-white/50">/ {collection.total} sommets</span>
          </div>
          <div className="mb-4 mt-2">
            <ProgressBar value={collection.owned} max={collection.total} />
          </div>
          <RarityProgressList rarities={collection.byRarity} />
          {hasView(PEAK_HUNTERS_VIEW_ID) && (
            <div className="mt-auto pt-4">
              <button
                onClick={() => onNavigate(PEAK_HUNTERS_VIEW_ID, { section: 'collection', user: member.user.id })}
                className="w-full rounded-xl border border-white/15 py-2.5 text-sm font-semibold text-white/80 transition hover:bg-white/5"
              >
                Voir sa collection
              </button>
            </div>
          )}
        </Card>
        <RanksCard ranks={member.ranks} delay={240} onNavigate={onNavigate} title="Ses rangs" />
      </div>
    </>
  );
}

export function MemberProfile({ session, userId, onNavigate }: { session: Session; userId: string; onNavigate: Navigate }) {
  const load = useCallback(() => fetchMemberProfile(session, userId), [session, userId]);
  const { resource, reload } = useResource(load);

  return (
    <div className="flex flex-col gap-5">
      {resource.status === 'loading' && (
        <>
          <Skeleton className="h-20" />
          <div className="grid grid-cols-2 gap-4">
            <Skeleton className="h-32" />
            <Skeleton className="h-32" />
          </div>
          <Skeleton className="h-64" />
        </>
      )}
      {resource.status === 'error' && (
        <>
          <PageHeader title="Profil" subtitle="Le profil public d'un membre du serveur." />
          <LoadFailure onRetry={reload} />
        </>
      )}
      {resource.status === 'ready' && resource.data.member && <MemberContent member={resource.data.member} onNavigate={onNavigate} />}
      {resource.status === 'ready' && !resource.data.member && (
        <Card className="flex items-start gap-3">
          <UserX size={20} className="mt-0.5 shrink-0 text-white/50" />
          <div>
            <p className="font-semibold">Profil indisponible</p>
            <p className="text-sm text-white/60">Ce membre n'est plus sur le serveur, ou son profil ne peut pas être affiché.</p>
          </div>
        </Card>
      )}
    </div>
  );
}
