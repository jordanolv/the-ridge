import { NOTIF_GAMES, type NotifGame } from './games-hub.types';

export const GAMES_HUB_PREFIX = 'games-hub:';

export const GAMES_HUB_BUTTONS = ['winners', 'quiz', 'faq', 'notifications'] as const;
export type GamesHubButton = (typeof GAMES_HUB_BUTTONS)[number];

export const gamesHubButtonId = (button: GamesHubButton) => `${GAMES_HUB_PREFIX}${button}`;

export function parseGamesHubButtonId(customId: string): GamesHubButton | null {
  if (!customId.startsWith(GAMES_HUB_PREFIX)) return null;
  const button = customId.slice(GAMES_HUB_PREFIX.length);
  return (GAMES_HUB_BUTTONS as readonly string[]).includes(button) ? (button as GamesHubButton) : null;
}

export interface NotificationToggle {
  game: NotifGame;
  enabled: boolean;
}

const NOTIF_TOGGLE_PREFIX = `${GAMES_HUB_PREFIX}notif:`;

export const notificationToggleId = ({ game, enabled }: NotificationToggle) => `${NOTIF_TOGGLE_PREFIX}${game}:${enabled ? 'on' : 'off'}`;

export function parseNotificationToggleId(customId: string): NotificationToggle | null {
  if (!customId.startsWith(NOTIF_TOGGLE_PREFIX)) return null;
  const [game, state] = customId.slice(NOTIF_TOGGLE_PREFIX.length).split(':');
  if (!(NOTIF_GAMES as readonly string[]).includes(game) || (state !== 'on' && state !== 'off')) return null;
  return { game: game as NotifGame, enabled: state === 'on' };
}
