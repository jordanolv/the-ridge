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

function overflowLine(hidden: number): string {
  return `-# … et ${hidden} autre${hidden > 1 ? 's' : ''}`;
}

export function fitLines(lines: string[], budget: number): string[] {
  const length = (selection: string[]) => selection.join('\n').length;
  if (length(lines) <= budget) return lines;

  const kept: string[] = [];
  for (const line of lines) {
    if (length([...kept, line, overflowLine(lines.length - kept.length - 1)]) > budget) break;
    kept.push(line);
  }
  return [...kept, overflowLine(lines.length - kept.length)];
}
