export interface AscensionRecordImprovedEvent {
  courseId: string;
  userId: string;
  rank: number;
}

declare module '../events/bot-event-bus' {
  interface BotEventMap {
    'ascension:record:improved': AscensionRecordImprovedEvent;
  }
}
