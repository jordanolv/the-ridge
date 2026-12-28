import { escapeMarkdown } from 'discord.js';
import { PARIS_TZ } from '../../../shared/time/day-split';
import type { RefugeProgramItem } from '../refuge-scene.types';

export const MAX_PROGRAM_LINES = 6;

const parisClock = new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS_TZ, hour: '2-digit', minute: '2-digit' });
const parisDay = new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS_TZ, weekday: 'long', day: 'numeric', month: 'long' });

export const parisTime = (date: Date) => parisClock.format(date);

const safe = (text: string) => escapeMarkdown(text).replace(/@/g, '@\u200b');

type ItemStatus = 'live' | 'upcoming' | 'done';

function statusOf(item: RefugeProgramItem, now: Date): ItemStatus {
  if (item.live) return 'live';
  return item.startsAt.getTime() > now.getTime() ? 'upcoming' : 'done';
}

function itemLine(item: RefugeProgramItem, status: ItemStatus): string {
  const detail = item.detail ? ` · ${safe(item.detail)}` : '';
  const title = `${item.emoji} ${safe(item.title)}`;
  if (status === 'done') return `-# ✓ ${parisTime(item.startsAt)} · ${title} · terminé`;
  const live = status === 'live' ? ' · 🟢 **en cours**' : '';
  return `\`${parisTime(item.startsAt)}\` ${item.emoji} **${safe(item.title)}**${detail}${live}`;
}

function nextLine(items: readonly RefugeProgramItem[], now: Date): string {
  const next = items.find(item => statusOf(item, now) === 'upcoming');
  if (next) {
    const unix = Math.floor(next.startsAt.getTime() / 1000);
    return `> ⏭️ Prochain rendez-vous : **${safe(next.title)}** à ${parisTime(next.startsAt)}, <t:${unix}:R>`;
  }
  if (items.some(item => item.live)) return '> 🔥 Ça se passe maintenant, rejoins le mouvement !';
  return '> 🌙 Plus rien au programme aujourd’hui. Rendez-vous demain !';
}

function shownItems(items: readonly RefugeProgramItem[], now: Date): RefugeProgramItem[] {
  if (items.length <= MAX_PROGRAM_LINES) return [...items];
  const pending = items.filter(item => statusOf(item, now) !== 'done');
  const done = items.filter(item => statusOf(item, now) === 'done');
  const doneShown = Math.max(0, MAX_PROGRAM_LINES - pending.length);
  const kept = new Set([...done.slice(done.length - doneShown), ...pending.slice(0, MAX_PROGRAM_LINES)]);
  return items.filter(item => kept.has(item));
}

export function topoText(program: readonly RefugeProgramItem[], now: Date): string {
  const heading = `### 🗺️ Topo du jour · ${parisDay.format(now)}`;
  if (!program.length) return [heading, 'Journée calme : rien au programme aujourd’hui.', '-# Les jeux du midi, le quiz et les soirées s’affichent ici dès qu’ils sont prévus.'].join('\n');

  const items = [...program].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const shown = shownItems(items, now);
  const hidden = items.length - shown.length;
  const more = hidden > 0 ? [`-# + ${hidden} autre${hidden > 1 ? 's' : ''} rendez-vous aujourd’hui.`] : [];
  return [heading, ...shown.map(item => itemLine(item, statusOf(item, now))), ...more, nextLine(items, now)].join('\n');
}
