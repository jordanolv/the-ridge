import { ExternalLink } from 'lucide-react';
import type { DiscordLink } from '../../../../src/features/activity/games.types';
import { openDiscordLink, type Session } from '../../lib/session';

export function DiscordLinkButton({ session, link, className = '' }: { session: Session; link: DiscordLink | null; className?: string }) {
  if (!link) return null;
  return (
    <button
      onClick={() => void openDiscordLink(session, link.url).catch(error => console.error(error))}
      className={`inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-white/85 transition hover:bg-white/10 ${className}`}
    >
      <ExternalLink size={14} /> {link.label}
    </button>
  );
}
