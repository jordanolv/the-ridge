import { ChevronRight, Sparkles } from 'lucide-react';
import { Badge } from '../ui';

export function WhatsNewBanner({ version, unread, onOpen, className = '' }: { version: string | null; unread: boolean; onOpen: () => void; className?: string }) {
  return (
    <button
      onClick={onOpen}
      aria-label={unread ? 'Nouveautés, nouvelle version non lue' : 'Nouveautés'}
      className={`animate-rise group flex w-full min-w-0 items-center gap-3 border border-thieves-line bg-thieves-card p-4 text-left transition hover:border-thieves-sky ${className}`}
      style={{ animationDelay: '20ms' }}
    >
      <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center border border-thieves-line bg-thieves-rail text-thieves-sky">
        <Sparkles size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="font-bold text-thieves-cream">Nouveautés</span>
          {version && <Badge className="shrink-0 text-[11px] normal-case text-thieves-sky">v{version}</Badge>}
          {unread && <span aria-hidden className="h-2 w-2 shrink-0 bg-thieves-sky" />}
        </span>
        <span className="line-clamp-2 text-sm text-thieves-muted">
          {unread ? 'Une nouvelle version t’attend : patchnotes et guide du serveur' : 'Patchnotes et guide du serveur'}
        </span>
      </span>
      <ChevronRight size={18} className="shrink-0 text-thieves-muted transition group-hover:translate-x-0.5 group-hover:text-thieves-sky" />
    </button>
  );
}
