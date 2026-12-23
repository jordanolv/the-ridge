import type { HubGame } from '../games-hub.types';

export const CHANNEL_NAME_MAX_LENGTH = 100;
export const GAME_PLACEHOLDER = '{jeu}';
export const PROGRESS_PLACEHOLDER = '{progression}';

const GAME_SLUGS: Record<HubGame, string> = {
  bingo: 'bingo',
  justePrix: 'juste-prix',
  avalanche: 'avalanche',
  enigme: 'énigme',
};

const INVISIBLE = /[\p{Cc}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/gu;

export const hasInvisibleCharacters = (value: string) => new RegExp(INVISIBLE.source, 'u').test(value);

const SEPARATORS = /[\s!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~’‘“”«»…–—]+/gu;

export function sanitizeChannelName(raw: string): string {
  const name = raw
    .normalize('NFC')
    .replace(INVISIBLE, '')
    .toLocaleLowerCase('fr-FR')
    .replace(SEPARATORS, '-')
    .replace(/-{2,}/g, '-')
    .replace(/-*・-*/g, '・')
    .replace(/^-+|-+$/g, '');
  return truncate(name).replace(/-+$/, '');
}

function truncate(name: string): string {
  if (name.length <= CHANNEL_NAME_MAX_LENGTH) return name;
  let out = '';
  for (const char of name) {
    if (out.length + char.length > CHANNEL_NAME_MAX_LENGTH) break;
    out += char;
  }
  return out;
}

export function renderTemplate(template: string, game: HubGame, progress: string): string {
  return template.split(GAME_PLACEHOLDER).join(GAME_SLUGS[game]).split(PROGRESS_PLACEHOLDER).join(progress);
}
