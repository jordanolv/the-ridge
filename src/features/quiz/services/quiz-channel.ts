export interface QuizChannelSource<C> {
  fetch(channelId: string): Promise<C | null>;
  route(): Promise<C | null>;
}

/** Le quiz actif reste dans le salon où il a été publié, même si le routage des prochains quiz a changé depuis. */
export function activeQuizChannel<C>(activeChannelId: string | null | undefined, source: QuizChannelSource<C>): Promise<C | null> {
  return activeChannelId ? source.fetch(activeChannelId) : source.route();
}
