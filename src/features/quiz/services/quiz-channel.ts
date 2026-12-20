export interface QuizChannelSource<C> {
  fetch(channelId: string): Promise<C | null>;
  route(): Promise<C | null>;
}

export function activeQuizChannel<C>(activeChannelId: string | null | undefined, source: QuizChannelSource<C>): Promise<C | null> {
  return activeChannelId ? source.fetch(activeChannelId) : source.route();
}
