import { ChevronRight } from 'lucide-react';
import type { ArenaSpotlight as Spotlight } from '../../../../src/features/arena/arena.types';
import { arenaTarget } from '../../lib/arena-disciplines';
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

export function ArenaSpotlight({ spotlight, onNavigate, className = '' }: { spotlight: Spotlight; onNavigate: Navigate; className?: string }) {
  const { title, detail } = pitch(spotlight);
  const { view, params } = arenaTarget(spotlight.discipline.id);

  return (
    <button
      type="button"
      onClick={() => onNavigate(view, params)}
      data-testid={`arena-spotlight-${spotlight.discipline.id}`}
      className={`animate-rise group relative flex min-w-0 items-center gap-4 overflow-hidden border border-thieves-line bg-thieves-card p-4 text-left transition hover:border-thieves-sky ${className}`}
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center border border-thieves-line bg-thieves-rail text-2xl">{spotlight.discipline.emoji}</span>
      <span className="min-w-0 flex-1">
        <span className="block font-black leading-snug text-balance">{title}</span>
        <span className="block text-sm text-thieves-muted">{detail}</span>
      </span>
      <ChevronRight size={18} className="shrink-0 text-thieves-muted transition group-hover:translate-x-0.5 group-hover:text-thieves-sky" />
    </button>
  );
}
