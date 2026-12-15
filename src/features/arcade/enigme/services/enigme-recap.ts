import type { Solver } from '../models/enigme-state.model';

/** Discord refuse un message Components V2 dont les textes cumulés dépassent 4 000 caractères. */
export const COMPONENTS_V2_TEXT_LIMIT = 4000;

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h} h ${String(m).padStart(2, '0')} min`;
  if (m > 0) return `${m} min ${String(s).padStart(2, '0')} s`;
  return `${s} s`;
}

export function hasChrono(solver: Solver): boolean {
  return Number.isFinite(solver.durationMs);
}

export function chronoLine(solver: Solver): string {
  return `${solver.usedHint ? '💡' : '🧠'} <@${solver.userId}> · ${formatDuration(solver.durationMs)}`;
}

export const CHRONOS_FILE_NAME = 'chronos-enigme.txt';
export const MESSAGE_CONTENT_LIMIT = 2000;

export function overflowLine(hidden: number, published = true): string {
  const count = `-# … et ${hidden} autre${hidden > 1 ? 's' : ''}`;
  return published ? `${count} : tous les chronos sont publiés à la révélation, juste en dessous` : count;
}

export interface FittedLines {
  shown: string[];
  hidden: string[];
}

/** La place réservée est celle de la note la plus longue, pour que `hidden` ne dépende pas de la note finalement affichée. */
export function fitLines(lines: string[], budget: number): FittedLines {
  const length = (selection: string[]) => selection.join('\n').length;
  if (length(lines) <= budget) return { shown: lines, hidden: [] };

  const kept: string[] = [];
  for (const line of lines) {
    if (length([...kept, line, overflowLine(lines.length - kept.length - 1)]) > budget) break;
    kept.push(line);
  }
  return { shown: kept, hidden: lines.slice(kept.length) };
}

export function paginateLines(lines: string[], limit: number): string[] {
  const pages: string[] = [];
  for (const line of lines) {
    const last = pages.at(-1);
    if (last !== undefined && last.length + 1 + line.length <= limit) pages[pages.length - 1] = `${last}\n${line}`;
    else pages.push(line);
  }
  return pages;
}

const MEDALS = ['🥇', '🥈', '🥉'];

/** Liste complète en texte brut : un fichier joint n'affiche pas les mentions, d'où les pseudos. */
export function buildChronosFile(title: string, ranked: Solver[], podiumIds: string[], nameOf: (userId: string) => string): string {
  const rows = ranked.filter(hasChrono).map((s, i) => {
    const place = podiumIds.indexOf(s.userId);
    const mark = place >= 0 ? `${MEDALS[place]} ` : '';
    const hint = s.usedHint ? ' (indice, hors podium)' : '';
    return `${i + 1}. ${mark}${nameOf(s.userId)} · ${formatDuration(s.durationMs)}${hint}`;
  });
  return [title, '', ...rows, ''].join('\n');
}
