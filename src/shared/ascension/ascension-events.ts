export interface AscensionRunFinishedEvent {
  courseId: string;
  userId: string;
  rank: number;
  improved: boolean;
}

declare module '../events/bot-event-bus' {
  interface BotEventMap {
    'ascension:run:finished': AscensionRunFinishedEvent;
  }
}
