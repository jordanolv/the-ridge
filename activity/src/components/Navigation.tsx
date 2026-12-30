import { useState, type ReactNode } from 'react';
import { Ellipsis, X } from 'lucide-react';
import type { ActivityUser } from '../../../src/features/activity/activity.types';
import { MY_PROFILE_VIEW_ID } from '../../../src/features/activity/views/me.view';
import type { ActivityView } from '../views/view';
import { Avatar } from './Avatar';
import { DailyPill } from './daily/DailyPill';
import { Logo } from './Logo';
import { useBranding } from '../lib/branding';

interface NavigationProps {
  views: readonly ActivityView[];
  active: string;
  onSelect: (view: string) => void;
  user: ActivityUser;
  unreadViews?: ReadonlySet<string>;
}

/** Au-delà, la barre du bas devient illisible à 390 px : les vues suivantes passent dans « Plus ». */
const BOTTOM_NAV_SLOTS = 5;

export function Sidebar({ views, active, onSelect, user, unreadViews }: NavigationProps) {
  const { brandName } = useBranding();
  return (
    <aside className="thieves relative hidden w-60 shrink-0 flex-col border-r border-thieves-line bg-thieves-rail px-3 pb-4 pt-below-overlay-5 md:flex">
      <div className="flex items-center gap-3 px-2 pb-6">
        <Logo />
        <div className="min-w-0">
          <p className="thieves-display truncate text-xl leading-none">{brandName}</p>
          <p className="thieves-kicker mt-1.5 text-[0.62rem]">Camp de base</p>
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto">
        {views.map(({ id, label, icon: Icon }) => {
          const selected = id === active;
          const hasUnread = unreadViews?.has(id) ?? false;
          return (
            <button
              key={id}
              onClick={() => onSelect(id)}
              aria-current={selected ? 'page' : undefined}
              className={`group flex items-center gap-3 px-3 py-2.5 text-left text-sm font-bold transition ${
                selected ? 'thieves-marker' : 'text-thieves-cream/80 hover:bg-thieves-card hover:text-thieves-cream'
              }`}
            >
              <Icon size={18} className={selected ? '' : 'text-thieves-muted transition group-hover:text-thieves-sky'} />
              <span className="min-w-0 flex-1 truncate">{label}</span>
              {hasUnread && <span className={`h-2 w-2 shrink-0 ${selected ? 'bg-thieves-rail' : 'bg-thieves-sky'}`} aria-label="Nouveauté non lue" />}
            </button>
          );
        })}
      </nav>

      <ProfileLink user={user} active={active} onSelect={onSelect} className="gap-2.5 border p-2.5">
        <Avatar userId={user.id} name={user.displayName} size={36} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold">{user.displayName}</p>
          <p className="truncate font-mono text-xs text-thieves-muted">@{user.username}</p>
        </div>
      </ProfileLink>
    </aside>
  );
}

type ProfileLinkProps = Pick<NavigationProps, 'user' | 'active' | 'onSelect'> & { className: string; children: ReactNode };

function ProfileLink({ user, active, onSelect, className, children }: ProfileLinkProps) {
  const selected = active === MY_PROFILE_VIEW_ID;
  return (
    <button
      type="button"
      onClick={() => onSelect(MY_PROFILE_VIEW_ID)}
      aria-current={selected ? 'page' : undefined}
      aria-label={`Mon profil : ${user.displayName}`}
      title="Mon profil"
      data-testid="my-profile-link"
      className={`flex min-w-0 items-center text-left transition ${className} ${
        selected ? 'border-thieves-sky bg-thieves-card shadow-[inset_3px_0_0_0_var(--color-thieves-sky)]' : 'border-thieves-line bg-thieves-card hover:border-thieves-sky/60'
      }`}
    >
      {children}
    </button>
  );
}

export function TopBar({ user, active, onSelect }: Pick<NavigationProps, 'user' | 'active' | 'onSelect'>) {
  return (
    <div data-testid="top-bar" className="thieves mb-4 flex items-center justify-end gap-2.5 md:mb-3">
      <ProfileLink user={user} active={active} onSelect={onSelect} className="flex-1 gap-2.5 border px-2 py-1.5 md:hidden">
        <Avatar userId={user.id} name={user.displayName} size={28} />
        <p className="min-w-0 truncate text-sm font-semibold">{user.displayName}</p>
      </ProfileLink>
      <DailyPill />
    </div>
  );
}

function TabButton({
  view,
  selected,
  unread = false,
  onSelect,
}: {
  view: Pick<ActivityView, 'label' | 'icon'>;
  selected: boolean;
  unread?: boolean;
  onSelect: () => void;
}) {
  const Icon = view.icon;
  return (
    <button
      onClick={onSelect}
      aria-current={selected ? 'page' : undefined}
      className={`relative flex min-w-0 flex-1 flex-col items-center gap-1 py-2 text-[11px] font-bold transition ${selected ? 'text-thieves-sky' : 'text-thieves-muted'}`}
    >
      {selected && <span aria-hidden className="thieves-marker absolute inset-x-3 top-0 h-1" />}
      <span className="relative">
        <Icon size={20} />
        {unread && <span className="absolute -right-1 -top-0.5 h-2 w-2 bg-thieves-sky" aria-label="Nouveauté non lue" />}
      </span>
      <span className="max-w-full truncate px-0.5 tracking-tight">{view.label}</span>
    </button>
  );
}

export function BottomNav({ views, active, onSelect, unreadViews }: Omit<NavigationProps, 'user'>) {
  const [moreOpen, setMoreOpen] = useState(false);
  const overflowing = views.length > BOTTOM_NAV_SLOTS;
  const tabs = overflowing ? views.slice(0, BOTTOM_NAV_SLOTS - 1) : views;
  const more = overflowing ? views.slice(BOTTOM_NAV_SLOTS - 1) : [];
  const moreHasUnread = more.some(view => unreadViews?.has(view.id));
  const select = (view: string) => {
    setMoreOpen(false);
    onSelect(view);
  };

  return (
    <>
      {moreOpen && (
        <div className="fixed inset-0 z-20 flex items-end bg-thieves-rail/70 px-2 pb-20 pt-2 md:hidden" onClick={() => setMoreOpen(false)}>
          <div className="thieves grid w-full grid-cols-3 gap-1 border border-thieves-line bg-thieves-rail p-2" onClick={event => event.stopPropagation()}>
            {more.map(view => (
              <TabButton
                key={view.id}
                view={view}
                selected={view.id === active}
                unread={unreadViews?.has(view.id)}
                onSelect={() => select(view.id)}
              />
            ))}
          </div>
        </div>
      )}
      <nav className="thieves fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-thieves-line bg-thieves-rail px-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] md:hidden">
        {tabs.map(view => (
          <TabButton
            key={view.id}
            view={view}
            selected={view.id === active}
            unread={unreadViews?.has(view.id)}
            onSelect={() => select(view.id)}
          />
        ))}
        {overflowing && (
          <TabButton
            view={{ label: moreOpen ? 'Fermer' : 'Plus', icon: moreOpen ? X : Ellipsis }}
            selected={more.some(view => view.id === active)}
            unread={moreHasUnread}
            onSelect={() => setMoreOpen(open => !open)}
          />
        )}
      </nav>
    </>
  );
}
