import type { ContainerBuilder } from 'discord.js';
import type { GamesHubButton } from '../games-hub-ids';
import type { ActiveHubGame, HubQuizState, HubResult } from '../games-hub.types';
import type { GamesHubPanelData } from './games-hub-panel.view';
import { faqReply, quizAnswersReply, winnersReply } from './games-hub-replies';

export const RECENT_RESULTS_FETCHED = 20;

export interface GamesHubSources {
  panelData(): Promise<GamesHubPanelData>;
  recentResults(limit: number): Promise<HubResult[]>;
  activeGames(): Promise<ActiveHubGame[]>;
  quiz(): Promise<HubQuizState>;
}

export async function gamesHubReply(button: GamesHubButton, sources: GamesHubSources, now = new Date()): Promise<ContainerBuilder> {
  if (button === 'faq') return faqReply(await sources.quiz());
  if (button === 'quiz') return quizAnswersReply({ quiz: await sources.quiz(), now });
  const [results, active, quiz] = await Promise.all([sources.recentResults(RECENT_RESULTS_FETCHED), sources.activeGames(), sources.quiz()]);
  return winnersReply({ results, active, quiz, now });
}
