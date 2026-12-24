import { useState } from 'react';
import { Ellipsis, X } from 'lucide-react';
import type { ActivityUser } from '../../../src/features/activity/activity.types';
import type { ActivityView } from '../views/view';
import { Avatar } from './Avatar';
import { FrostedBackdrop } from './Backdrop';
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
    <aside className="glass-frame relative isolate m-3 mt-below-overlay-3 hidden w-60 shrink-0 flex-col p-4 md:flex">
      <FrostedBackdrop />
      <div className="flex items-center gap-3 px-2 pb-6 pt-1">
        <Logo />
        <div>
          <p className="text-lg font-black leading-tight tracking-tight">{brandName}</p>
          <p className="text-xs text-white/50">Camp de base</p>
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto">
        {views.map(({ id, label, icon: Icon }) => {
          const selected = id === active;
          const hasUnread = unreadViews?.has(id) ?? false;
          return (
            <button
              key={id}
              onClick={() => onSelect(id)}
              className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition ${
                selected ? 'bg-white/10 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12)]' : 'text-white/60 hover:bg-white/5 hover:text-white'
              }`}
            >
              <Icon size={18} className={selected ? 'text-glow-violet' : 'transition group-hover:text-glow-cyan'} />
              <span className="min-w-0 flex-1 truncate">{label}</span>
              {hasUnread && <span className="h-2 w-2 shrink-0 rounded-full bg-glow-cyan" aria-label="Nouveauté non lue" />}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-2.5 rounded-xl bg-white/5 p-2.5">
        <Avatar userId={user.id} name={user.displayName} size={36} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{user.displayName}</p>
          <p className="truncate text-xs text-white/50">@{user.username}</p>
        </div>
      </div>
    </aside>
  );
}

export function TopBar({ user }: { user: ActivityUser }) {
  return (
    <div data-testid="top-bar" className="mb-4 flex items-center justify-end gap-2.5 md:mb-3">
      <div className="flex min-w-0 flex-1 items-center gap-2.5 md:hidden">
        <Avatar userId={user.id} name={user.displayName} size={28} />
        <p className="min-w-0 truncate text-sm font-semibold">{user.displayName}</p>
      </div>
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
      className={`relative flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-medium transition ${selected ? 'bg-white/10 text-white' : 'text-white/55'}`}
    >
      <span className="relative">
        <Icon size={20} className={selected ? 'text-glow-violet' : ''} />
        {unread && <span className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-glow-cyan" aria-label="Nouveauté non lue" />}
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
        <div className="fixed inset-0 z-20 flex items-end bg-black/50 px-2 pb-20 pt-2 md:hidden" onClick={() => setMoreOpen(false)}>
          <div className="glass grid w-full grid-cols-3 gap-1 p-2" onClick={event => event.stopPropagation()}>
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
      <nav className="glass fixed inset-x-2 bottom-2 z-30 flex justify-around p-1.5 md:hidden">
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
