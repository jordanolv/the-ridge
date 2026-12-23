import type { Climber } from '../../../../../src/features/ascension/game/climber';
import { JETE, REACH } from '../../../../../src/features/ascension/game/constants';
import { JETE_KEY, type HoldKey } from '../../../../../src/features/ascension/game/keys';
import { firstHoldAbove, type Level } from '../../../../../src/features/ascension/game/level';
import { comboTier } from '../../../../../src/features/ascension/game/pace';
import { reachTargets, type ReachOrigin, type ReachTarget } from '../../../../../src/features/ascension/game/reach';
import type { KeyLabels } from '../keyboard-layout';
import { sx, sy, type View } from './camera';

export interface KeyOverlay {
  labels: KeyLabels;
  /** 1 au moment d'une glissade, retombe à 0. */
  slip: number;
  time: number;
}

const TIER_COLORS = ['#67e8f9', '#67e8f9', '#a78bfa', '#f472b6', '#fbbf24'];
const JETE_COLOR = '#fbbf24';
const SLIP_COLOR = '#f87171';
const UPCOMING_ABOVE = JETE.radius + REACH.radius;

/** Pendant un mouvement, on montre déjà les touches de l'arrivée : on peut préparer la suivante. */
export function originOf(climber: Climber): { origin: ReachOrigin; arriving: boolean } {
  const move = climber.move;
  if (climber.mode !== 'move' || !move) return { origin: climber, arriving: false };
  const { target } = move;
  const hold = target.kind === 'hold';
  return { origin: { mode: hold ? 'hang' : 'stand', x: target.x, y: target.y, hold: hold ? target.id : -1, ledge: hold ? -1 : target.id }, arriving: true };
}

export function litTargets(level: Level, climber: Climber): { targets: ReachTarget[]; arriving: boolean } {
  const { origin, arriving } = originOf(climber);
  return { targets: reachTargets(level, origin), arriving };
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function badge(ctx: CanvasRenderingContext2D, key: HoldKey, labels: KeyLabels, x: number, y: number, size: number, stroke: string | null, alpha: number): void {
  const jete = key === JETE_KEY;
  const w = jete ? size * 1.7 : size;
  const h = size;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(8,10,28,0.82)';
  roundedRect(ctx, x - w / 2, y - h / 2, w, h, size * 0.26);
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(1.5, size * 0.1);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(x - w / 2 + size * 0.18, y + h / 2 - size * 0.2, w - size * 0.36, size * 0.07);
  }
  const ink = jete ? JETE_COLOR : '#ffffff';
  if (jete) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(1.6, size * 0.12);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.3, y - size * 0.14);
    ctx.lineTo(x - w * 0.3, y + size * 0.14);
    ctx.lineTo(x + w * 0.3, y + size * 0.14);
    ctx.lineTo(x + w * 0.3, y - size * 0.14);
    ctx.stroke();
  } else {
    ctx.fillStyle = ink;
    ctx.font = `900 ${Math.round(size * 0.62)}px "Inter Variable", Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(labels[key], x, y + size * 0.04);
  }
  ctx.globalAlpha = 1;
}

/**
 * Les touches allumées sont celles qu'une frappe attrape maintenant ; les prises qui arrivent
 * au-dessus gardent leur touche en sourdine, pour lire la voie d'avance.
 */
export function drawKeyBadges(ctx: CanvasRenderingContext2D, view: View, level: Level, climber: Climber, overlay: KeyOverlay): ReachTarget[] {
  if (climber.mode === 'summit' || climber.mode === 'caught' || climber.mode === 'air') return [];
  const { targets, arriving } = litTargets(level, climber);
  const size = Math.max(17, 12.5 * view.scale);
  const lift = Math.max(19, 16 * view.scale);
  const litHolds = new Set(targets.filter(target => target.kind === 'hold').map(target => target.id));

  const { holds } = level;
  const from = climber.y - REACH.below;
  for (let i = firstHoldAbove(holds, from); i < holds.length && holds[i].y <= climber.y + UPCOMING_ABOVE; i++) {
    const hold = holds[i];
    if (litHolds.has(hold.id) || hold.id === climber.hold) continue;
    badge(ctx, hold.key, overlay.labels, sx(view, hold.x), sy(view, hold.y) - lift, size * 0.7, null, 0.42);
  }

  const tierColor = TIER_COLORS[comboTier(climber.combo)];
  const shake = overlay.slip > 0 ? Math.sin(overlay.time * 70) * 2.5 * overlay.slip : 0;
  for (const target of targets) {
    const jete = target.key === JETE_KEY;
    const stroke = overlay.slip > 0.05 ? SLIP_COLOR : jete ? JETE_COLOR : tierColor;
    const pulse = arriving ? 1 : 1 + Math.sin(overlay.time * 6) * 0.04;
    const anchorY = target.kind === 'ledge' ? level.ledges[target.id].y : target.y;
    badge(ctx, target.key, overlay.labels, sx(view, target.x) + shake, sy(view, anchorY) - lift, size * pulse, stroke, arriving ? 0.75 : 1);
  }
  return targets;
}
