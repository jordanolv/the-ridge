export interface ObservedRlRank {
  playlist: string;
  playlistLabel: string;
  tier: number;
  label: string;
  color: string | null;
}

export interface ObservedRlMember {
  discordId: string;
  ranks: ObservedRlRank[];
}

export interface RlRanksObservedEvent {
  members: ObservedRlMember[];
}

declare module '../events/bot-event-bus' {
  interface BotEventMap {
    'rocket-league:ranks:observed': RlRanksObservedEvent;
  }
}

export interface DailyStreakReached {
  userId: string;
  streak: number;
  /** Jour (Paris, `YYYY-MM-DD`) où la série en cours a commencé : distingue deux séries qui atteignent le même palier. */
  seriesStartDay: string;
}

/**
 * `published` : l'annonce publique du palier vient d'être faite par la Vie du serveur.
 * `duplicate` : ce palier a déjà été annoncé pour cette série.
 * Dans les deux cas, aucune autre entrée (action Refuge `daily`…) ne doit republier ce palier.
 */
export type DailyStreakHighlightStatus = 'published' | 'duplicate' | 'disabled' | 'no-channel' | 'failed';

export interface DailyStreakHighlight {
  milestone: number;
  status: DailyStreakHighlightStatus;
}
