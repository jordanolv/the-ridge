import { useEffect, useId, useState, type ReactNode } from 'react';
import { Ellipsis, X } from 'lucide-react';
import type { ActivityUser } from '../../../src/features/activity/activity.types';
import { MY_PROFILE_VIEW_ID } from '../../../src/features/activity/views/me.view';
import type { ActivityView } from '../views/view';
import { Avatar } from './Avatar';
import { DailyPill } from './daily/DailyPill';
import { Logo } from './Logo';
import { PhotosReminderPill } from './photos/PhotosReminderPill';
import { useBranding } from '../lib/branding';
import { splitBottomNav } from '../lib/bottom-nav';

interface NavigationProps {
  views: readonly ActivityView[];
  active: string;
  onSelect: (view: string, params?: Record<string, string>) => void;
  user: ActivityUser;
  unreadViews?: ReadonlySet<string>;
  /** Vues avec un événement actif (une édition de l'Arène) et l'étiquette lue de leur pastille. */
  liveViews?: ReadonlyMap<string, string>;
}

function LiveDot({ label, onMarker = false }: { label: string; onMarker?: boolean }) {
  const color = onMarker ? 'bg-thieves-rail' : 'bg-thieves-sky';
  return (
    <span role="img" aria-label={label} title={label} className="relative inline-flex h-2 w-2 shrink-0">
      <span className={`absolute inset-0 animate-ping rounded-full opacity-60 ${color}`} />
      <span className={`relative h-full w-full rounded-full ${color}`} />
    </span>
  );
}

export function Sidebar({ views, active, onSelect, user, unreadViews, liveViews }: NavigationProps) {
  const { brandName } = useBranding();
  return (
    <aside className="thieves relative hidden w-60 shrink-0 flex-col border-r border-thieves-line bg-thieves-rail px-3 pb-4 pt-below-overlay-5 md:flex">
      <div className="flex items-center gap-3 px-2 pb-6">
        <Logo size={26} />
        <div className="min-w-0">
          <p className="thieves-display truncate text-xl leading-none">{brandName}</p>
          <p className="thieves-kicker mt-1.5 text-[0.62rem]">Camp de base</p>
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto">
        {views.map(({ id, label, icon: Icon }) => {
          const selected = id === active;
          const hasUnread = unreadViews?.has(id) ?? false;
          const live = liveViews?.get(id);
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
              {live && <LiveDot label={live} onMarker={selected} />}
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
      <PhotosReminderPill active={active} onSelect={onSelect} />
      <DailyPill />
    </div>
  );
}

function TabButton({
  view,
  selected,
  unread = false,
  live,
  onSelect,
  ...aria
}: {
  view: Pick<ActivityView, 'label' | 'icon' | 'shortLabel'>;
  selected: boolean;
  unread?: boolean;
  live?: string;
  onSelect: () => void;
  'aria-expanded'?: boolean;
  'aria-controls'?: string;
  'aria-haspopup'?: 'dialog';
}) {
  const Icon = view.icon;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected ? 'page' : undefined}
      {...aria}
      className={`relative flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 py-2 text-[11px] font-bold transition active:scale-95 motion-reduce:active:scale-100 ${
        selected || live ? 'text-thieves-sky' : 'text-thieves-muted hover:text-thieves-cream'
      }`}
    >
      {selected && <span aria-hidden className="thieves-marker absolute inset-x-3 top-0 h-1 animate-fade-in" />}
      <span className="relative">
        <Icon size={20} />
        {unread && <span className="absolute -right-1 -top-0.5 h-2 w-2 bg-thieves-sky" aria-label="Nouveauté non lue" />}
      </span>
      <span className="flex max-w-full items-center gap-1 px-0.5 tracking-tight">
        <span className="truncate">{view.shortLabel ?? view.label}</span>
        {live && <LiveDot label={live} />}
      </span>
    </button>
  );
}

export function BottomNav({ views, active, onSelect, unreadViews, liveViews }: Omit<NavigationProps, 'user'>) {
  const [moreOpen, setMoreOpen] = useState(false);
  const sheetId = useId();
  const { tabs, more } = splitBottomNav(views);
  const moreHasUnread = more.some(view => unreadViews?.has(view.id));
  const liveInMore = more.flatMap(view => {
    const label = liveViews?.get(view.id);
    return label ? [`${view.label} : ${label}`] : [];
  });
  const select = (view: string) => {
    setMoreOpen(false);
    onSelect(view);
  };

  useEffect(() => {
    if (!moreOpen) return;
    const close = (event: KeyboardEvent) => event.key === 'Escape' && setMoreOpen(false);
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [moreOpen]);

  return (
    <>
      {moreOpen && (
        <div className="animate-fade-in fixed inset-0 z-20 flex items-end bg-thieves-rail/70 px-2 pb-20 pt-2 md:hidden" onClick={() => setMoreOpen(false)}>
          <div
            id={sheetId}
            role="dialog"
            aria-label="Autres pages"
            data-testid="bottom-nav-more"
            className="animate-sheet-up thieves grid w-full grid-cols-3 gap-1 border border-thieves-line bg-thieves-rail p-2"
            onClick={event => event.stopPropagation()}
          >
            {more.map(view => (
              <TabButton
                key={view.id}
                view={view}
                selected={view.id === active}
                unread={unreadViews?.has(view.id)}
                live={liveViews?.get(view.id)}
                onSelect={() => select(view.id)}
              />
            ))}
          </div>
        </div>
      )}
      <nav aria-label="Navigation principale" className="thieves fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-thieves-line bg-thieves-rail px-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] md:hidden">
        {tabs.map(view => (
          <TabButton
            key={view.id}
            view={view}
            selected={view.id === active}
            unread={unreadViews?.has(view.id)}
            live={liveViews?.get(view.id)}
            onSelect={() => select(view.id)}
          />
        ))}
        {more.length > 0 && (
          <TabButton
            view={{ label: moreOpen ? 'Fermer' : 'Plus', icon: moreOpen ? X : Ellipsis }}
            selected={more.some(view => view.id === active)}
            unread={moreHasUnread}
            live={liveInMore.length > 0 ? liveInMore.join(', ') : undefined}
            onSelect={() => setMoreOpen(open => !open)}
            aria-expanded={moreOpen}
            aria-controls={moreOpen ? sheetId : undefined}
            aria-haspopup="dialog"
          />
        )}
      </nav>
    </>
  );
}
