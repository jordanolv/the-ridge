import { ChevronRight, Sparkles } from 'lucide-react';
import { Badge } from '../ui';

export function WhatsNewBanner({ version, unread, onOpen, className = '' }: { version: string | null; unread: boolean; onOpen: () => void; className?: string }) {
  return (
    <button
      onClick={onOpen}
      aria-label={unread ? 'Nouveautés, nouvelle version non lue' : 'Nouveautés'}
      className={`animate-rise group flex w-full min-w-0 items-center gap-3 rounded-2xl border border-glow-violet/25 bg-gradient-to-r from-glow-violet/[0.12] via-white/[0.03] to-transparent p-3 text-left transition hover:border-glow-violet/45 hover:from-glow-violet/[0.2] ${className}`}
      style={{ animationDelay: '20ms' }}
    >
      <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-glow-violet/15 text-glow-violet">
        <Sparkles size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-2">
          <span className="font-bold text-white">Nouveautés</span>
          {version && <Badge className="shrink-0 text-[11px] text-glow-violet">v{version}</Badge>}
          {unread && <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-glow-cyan" />}
        </span>
        <span className="block truncate text-sm text-white/55">
          {unread ? 'Une nouvelle version t’attend : patchnotes et guide du serveur' : 'Patchnotes et guide du serveur'}
        </span>
      </span>
      <ChevronRight size={18} className="shrink-0 text-white/40 transition group-hover:translate-x-0.5 group-hover:text-white/75" />
    </button>
  );
}
