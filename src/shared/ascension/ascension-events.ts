export interface AscensionRunFinishedEvent {
  courseId: string;
  userId: string;
  rank: number;
  improved: boolean;
  courseName?: string;
  difficulty?: string;
  timeMs?: number;
  previousBestMs?: number | null;
  players?: number;
  characterId?: string;
  serverRecord?: boolean;
  previousServerBestMs?: number | null;
  dethronedUserId?: string | null;
}

declare module '../events/bot-event-bus' {
  interface BotEventMap {
    'ascension:run:finished': AscensionRunFinishedEvent;
  }
}
