import { ChevronRight } from 'lucide-react';
import { useCallback } from 'react';
import type { ArenaSpotlight as Spotlight } from '../../../../src/features/arena/arena.types';
import { fetchArenaSpotlight } from '../../lib/arena-api';
import { arenaTarget } from '../../lib/arena-disciplines';
import type { Session } from '../../lib/session';
import { useResource } from '../../lib/use-resource';
import type { Navigate } from '../../views/view';

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('fr-FR', { weekday: 'long', hour: '2-digit', minute: '2-digit' }) : null;

function pitch(spotlight: Spotlight): { title: string; detail: string } {
  const { name, participant } = spotlight.discipline;
  const arena = `Arène ${name}`;
  if (spotlight.status === 'registration') {
    return spotlight.registered
      ? { title: `Tu es inscrit à l’${arena}`, detail: `Tirage ${when(spotlight.nextEventAt)} · ${spotlight.entrants}/${spotlight.size} ${participant.many}` }
      : { title: `${arena} : inscriptions ouvertes`, detail: `Crée ton ${participant.one} en 1 minute · ${spotlight.entrants}/${spotlight.size} inscrits · clôture ${when(spotlight.nextEventAt)}` };
  }
  const unseen = spotlight.unseenMatches > 0 ? `${spotlight.unseenMatches} match${spotlight.unseenMatches > 1 ? 's' : ''} à regarder` : 'Tout est vu';
  if (spotlight.status === 'awards') return { title: `La finale de l’${arena} est jouée`, detail: `${unseen} · remise des prix ${when(spotlight.nextEventAt)}` };
  return { title: `${arena} · Édition #${spotlight.number}`, detail: `${unseen} · prochain tour ${when(spotlight.nextEventAt)}` };
}

export function ArenaSpotlight({ session, discipline, onNavigate }: { session: Session; discipline: string; onNavigate: Navigate }) {
  const load = useCallback(() => fetchArenaSpotlight(session, discipline), [session, discipline]);
  const { resource } = useResource(load);
  if (resource.status !== 'ready' || !resource.data) return null;
  const spotlight = resource.data;
  const { title, detail } = pitch(spotlight);
  const { view, params } = arenaTarget(spotlight.discipline.id);

  return (
    <button
      type="button"
      onClick={() => onNavigate(view, params)}
      data-testid={`arena-spotlight-${spotlight.discipline.id}`}
      className="glass animate-rise group relative flex items-center gap-4 overflow-hidden p-4 text-left transition hover:border-white/20"
    >
      <div className="pointer-events-none absolute -left-8 -top-12 h-36 w-36 rounded-full bg-orange-400/20 blur-3xl" />
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-400/30 to-glow-violet/30 text-2xl">{spotlight.discipline.emoji}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-black">{title}</span>
        <span className="block truncate text-sm text-white/60">{detail}</span>
      </span>
      <ChevronRight size={18} className="text-white/40 transition group-hover:translate-x-0.5 group-hover:text-white" />
    </button>
  );
}
