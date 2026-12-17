const PARIS = 'Europe/Paris';
const DAY_MS = 86_400_000;

const time = new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS, hour: '2-digit', minute: '2-digit' });
const weekday = new Intl.DateTimeFormat('fr-FR', { timeZone: PARIS, weekday: 'short', day: 'numeric', month: 'short' });
const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: PARIS, year: 'numeric', month: '2-digit', day: '2-digit' });

export const parisTime = (date: Date): string => time.format(date);

export const parisDayKey = (date: Date): string => ymd.format(date);

export function parisWhen(date: Date, now: Date): string {
  const day = parisDayKey(date);
  if (day === parisDayKey(now)) return `Aujourd'hui · ${parisTime(date)}`;
  if (day === parisDayKey(new Date(now.getTime() + DAY_MS))) return `Demain · ${parisTime(date)}`;
  return `${weekday.format(date)} · ${parisTime(date)}`;
}

export function ago(then: number, now: number): string {
  const minutes = Math.max(0, Math.floor((now - then) / 60_000));
  if (minutes < 60) return minutes <= 1 ? "à l'instant" : `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `il y a ${hours} h`;
  return `il y a ${Math.floor(hours / 24)} j`;
}

export const plural = (count: number, one: string, many: string): string => `${count} ${count > 1 ? many : one}`;
