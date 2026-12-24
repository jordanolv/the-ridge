import type { KickoffEventKind, KickoffGoalStyle } from '../rocket-league.types';
import type { Rng } from '../../../rng';

export const GOAL_STYLE_LABELS: Record<KickoffGoalStyle, string> = {
  frappe: 'Frappe pleine lucarne',
  aerienne: 'Reprise aérienne',
  demo: 'Démo puis but dans le vide',
  contre: 'Contre éclair après l’arrêt',
  rush: 'Rush direct depuis le kickoff',
};

type Line = (p: string, o: string) => string;

const LINES: Record<Exclude<KickoffEventKind, 'goal' | 'end'>, readonly Line[]> = {
  kickoff: [
    p => `${p} remporte le kickoff !`,
    p => `Kickoff pour ${p}, ça part tout de suite.`,
    (p, o) => `${p} gagne le duel au centre, ${o} doit reculer.`,
  ],
  aerial: [
    p => `${p} décolle… il est dans les airs !`,
    p => `Envol de ${p}, attention au plafond !`,
    p => `${p} tente le jeu aérien !`,
  ],
  shot: [
    p => `${p} arme sa frappe…`,
    p => `Tir de ${p} !`,
    p => `${p} déclenche de loin !`,
  ],
  save: [
    p => `QUEL ARRÊT de ${p} !`,
    p => `${p} sort la parade, ça ne passe pas !`,
    p => `Main ferme de ${p}, quelle lecture !`,
    p => `${p} ferme la porte !`,
  ],
  miss: [
    p => `À côté ! ${p} manque le cadre.`,
    p => `${p} trouve le poteau… et ça sort !`,
    p => `Trop enlevé pour ${p}.`,
  ],
  demo: [
    (p, o) => `💥 BOOM ! ${p} démolit ${o} !`,
    (p, o) => `💥 BOOM ! ${o} explose sous le choc de ${p} !`,
    (p, o) => `💥 Démo de ${p}, ${o} retourne au respawn !`,
  ],
  clear: [
    p => `${p} intercepte et dégage.`,
    p => `Belle lecture défensive de ${p}.`,
    p => `${p} récupère le ballon, on repart dans l’autre sens.`,
  ],
  overtime: [
    () => 'PROLONGATION ! Le prochain but est décisif.',
    () => 'Égalité au buzzer : on part en prolongation, but en or !',
  ],
};

const GOAL_LINES: readonly Line[] = [
  p => `BUUUT ! ${p} fait trembler les filets !`,
  p => `GOAL ! ${p} ne laisse aucune chance !`,
  p => `Et c’est au fond ! ${p} marque !`,
];

export function commentary(kind: Exclude<KickoffEventKind, 'goal' | 'end'>, rng: Rng, player: string, opponent: string): string {
  return rng.pick(LINES[kind])(player, opponent);
}

export function goalCommentary(rng: Rng, scorer: string, style: KickoffGoalStyle, overtime: boolean): string {
  const prefix = overtime ? 'BUT EN OR ! ' : '';
  return `${prefix}${rng.pick(GOAL_LINES)(scorer, '')} ${GOAL_STYLE_LABELS[style]}.`;
}

export function endCommentary(winner: string, score: [number, number], overtime: boolean): string {
  const [left, right] = score;
  const result = `${Math.max(left, right)}–${Math.min(left, right)}`;
  return overtime ? `C’est fini en prolongation ! ${winner} l’emporte ${result}.` : `C’est terminé ! ${winner} remporte la manche ${result}.`;
}
