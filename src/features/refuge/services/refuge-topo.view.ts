import { escapeMarkdown } from 'discord.js';
import { PARIS_TZ } from '../../../shared/time/day-split';
import type { RefugeProgramItem } from '../refuge-scene.types';

export const MAX_TOPO_ITEMS = 4;
export const TOPO_HEADING = '### 📍 Topo du jour';

const parisClock = new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS_TZ, hour: 'numeric', minute: '2-digit', hourCycle: 'h23' });

export function parisHour(date: Date): string {
  const parts = parisClock.formatToParts(date);
  const hour = parts.find(part => part.type === 'hour')?.value ?? '';
  const minute = parts.find(part => part.type === 'minute')?.value ?? '00';
  return minute === '00' ? `${hour} h` : `${hour} h ${minute}`;
}

const safe = (text: string) => escapeMarkdown(text).replace(/@/g, '@\u200b');

const isOver = (item: RefugeProgramItem, now: Date) => !item.live && item.startsAt.getTime() <= now.getTime();

function itemText(item: RefugeProgramItem): string {
  if (item.live) return `🟢 **${safe(item.title)}** en cours`;
  return `**${parisHour(item.startsAt)}**　${safe(item.title)}`;
}

function topoLine(program: readonly RefugeProgramItem[], now: Date): string {
  if (!program.length) return 'Journée calme : rien au programme aujourd’hui.';
  const pending = [...program].filter(item => !isOver(item, now)).sort((a, b) => Number(b.live) - Number(a.live) || a.startsAt.getTime() - b.startsAt.getTime());
  if (!pending.length) return 'Plus rien au programme aujourd’hui. Rendez-vous demain !';
  const shown = pending.slice(0, MAX_TOPO_ITEMS).map(itemText);
  const hidden = pending.length - shown.length;
  return [...shown, ...(hidden > 0 ? [`+ ${hidden}`] : [])].join('　·　');
}

export function topoText(program: readonly RefugeProgramItem[], now: Date): string {
  return `${TOPO_HEADING}\n${topoLine(program, now)}`;
}
