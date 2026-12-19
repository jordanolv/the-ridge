import { formatNumber } from './format';

const asDate = (day: string) => new Date(`${day}T12:00:00Z`);

export const dayLabel = (day: string) => asDate(day).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

export const weekdayInitial = (day: string) => asDate(day).toLocaleDateString('fr-FR', { weekday: 'short', timeZone: 'UTC' }).replace('.', '');

export const measure = (value: number, unit: string) => `${formatNumber(value)}${unit ? ` ${unit}` : ''}`;
