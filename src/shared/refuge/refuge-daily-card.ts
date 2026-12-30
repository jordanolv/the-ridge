import type { RefugeSettings } from '../../features/refuge/refuge.types';
import { contextualButtons } from '../../features/refuge/services/refuge-contextual-buttons';
import { DAILY_CARD_BUTTONS, type DailyCardButton } from '../../features/user/services/daily.view';

export interface DailyCardContext {
  streakMilestones: number[];
  buttons: DailyCardButton[];
}

export type DailyCardSettings = Pick<RefugeSettings, 'highlights' | 'contextualButtonsEnabled' | 'actions' | 'activityButtons'>;

const isDailyCardButton = (view: string): view is DailyCardButton => (DAILY_CARD_BUTTONS as readonly string[]).includes(view);

/** Config illisible : ni palier annoncé ni bouton, la carte part quand même. */
export function dailyCardContextOf(settings: DailyCardSettings | null, inThread: boolean): DailyCardContext {
  if (!settings) return { streakMilestones: [], buttons: [] };
  const { highlights } = settings;
  return {
    streakMilestones: highlights.enabled && highlights.dailyStreakEnabled ? highlights.dailyStreakMilestones : [],
    buttons: contextualButtons('daily', settings, { inThread }).flatMap(button => (button.kind === 'activity' && isDailyCardButton(button.view) ? [button.view] : [])),
  };
}
