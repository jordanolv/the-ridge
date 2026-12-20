export const GAMES_HUB_PREFIX = 'games-hub:';

export const GAMES_HUB_BUTTONS = ['winners', 'quiz', 'faq'] as const;
export type GamesHubButton = (typeof GAMES_HUB_BUTTONS)[number];

export const gamesHubButtonId = (button: GamesHubButton) => `${GAMES_HUB_PREFIX}${button}`;

export function parseGamesHubButtonId(customId: string): GamesHubButton | null {
  if (!customId.startsWith(GAMES_HUB_PREFIX)) return null;
  const button = customId.slice(GAMES_HUB_PREFIX.length);
  return (GAMES_HUB_BUTTONS as readonly string[]).includes(button) ? (button as GamesHubButton) : null;
}
