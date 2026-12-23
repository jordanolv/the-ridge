import { ChevronRight } from 'lucide-react';
import { useCallback } from 'react';
import type { KickoffSpotlight as Spotlight } from '../../../../src/features/kickoff/kickoff.types';
import { fetchKickoffSpotlight } from '../../lib/kickoff-api';
import type { Session } from '../../lib/session';
import { useResource } from '../../lib/use-resource';
import type { Navigate } from '../../views/view';

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('fr-FR', { weekday: 'long', hour: '2-digit', minute: '2-digit' }) : null;

function pitch(spotlight: Spotlight): { title: string; detail: string } {
  if (spotlight.status === 'registration') {
    return spotlight.registered
      ? { title: 'Tu es inscrit à la Kickoff 1v1', detail: `Tirage du tableau ${when(spotlight.nextEventAt)} · ${spotlight.entrants}/${spotlight.bracketSize} pilotes` }
      : { title: 'Kickoff 1v1 : inscriptions ouvertes', detail: `Crée ton pilote en 1 minute · ${spotlight.entrants}/${spotlight.bracketSize} inscrits · clôture ${when(spotlight.nextEventAt)}` };
  }
  const unseen = spotlight.unseenMatches > 0 ? `${spotlight.unseenMatches} match${spotlight.unseenMatches > 1 ? 's' : ''} à regarder` : 'Tout est vu';
  if (spotlight.status === 'awards') return { title: 'La finale de la Kickoff est jouée', detail: `${unseen} · remise des prix ${when(spotlight.nextEventAt)}` };
  return { title: `Kickoff 1v1 · Édition #${spotlight.number}`, detail: `${unseen} · prochain tour ${when(spotlight.nextEventAt)}` };
}

export function KickoffSpotlight({ session, onNavigate }: { session: Session; onNavigate: Navigate }) {
  const load = useCallback(() => fetchKickoffSpotlight(session), [session]);
  const { resource } = useResource(load);
  if (resource.status !== 'ready' || !resource.data) return null;
  const { title, detail } = pitch(resource.data);

  return (
    <button
      type="button"
      onClick={() => onNavigate('rocket-league', { section: 'kickoff' })}
      data-testid="kickoff-spotlight"
      className="glass animate-rise group relative flex items-center gap-4 overflow-hidden p-4 text-left transition hover:border-white/20"
    >
      <div className="pointer-events-none absolute -left-8 -top-12 h-36 w-36 rounded-full bg-orange-400/20 blur-3xl" />
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-400/30 to-glow-violet/30 text-2xl">🏆</span>
      <span className="min-w-0 flex-1">
        <span className="block font-black">{title}</span>
        <span className="block truncate text-sm text-white/60">{detail}</span>
      </span>
      <ChevronRight size={18} className="text-white/40 transition group-hover:translate-x-0.5 group-hover:text-white" />
    </button>
  );
}
