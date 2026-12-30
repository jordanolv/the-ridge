import { ActivityPanelRepository } from '../../features/activity/repositories/activity-panel.repository';
import { AvalancheRepository } from '../../features/arcade/avalanche/repositories/avalanche.repository';
import { BingoRepository } from '../../features/arcade/bingo/repositories/bingo.repository';
import { EnigmeRepository } from '../../features/arcade/enigme/repositories/enigme.repository';
import { JustePrixRepository } from '../../features/arcade/juste-prix/repositories/juste-prix.repository';
import { ArcadeScheduleService } from '../../features/arcade/schedule/services/arcade-schedule.service';
import { BetRepository } from '../../features/bet/repositories/bet.repository';
import { ChristmasGiftMessageRepository } from '../../features/christmas-gift/repositories/christmas-gift.repository';
import { QuizConfigRepository } from '../../features/quiz/repositories/quiz-config.repository';
import { RefugeConfigRepository } from '../../features/refuge/repositories/refuge-config.repository';
import { collectPersistentMessageIds, type PersistentMessageSources } from '../discord/persistent-messages';

const liveGameMessages = (state: { activeMessageId?: string; announceMessageId?: string } | null) => [state?.activeMessageId, state?.announceMessageId];

/** Messages permanents des autres features : le nettoyage du salon des jeux n’y touche jamais, quel que soit leur salon. */
export const PERSISTENT_MESSAGE_SOURCES: PersistentMessageSources = {
  refugePanel: async guildId => [(await RefugeConfigRepository.find(guildId))?.panel.messageId],
  activityPanels: async guildId => (await ActivityPanelRepository.all()).filter(panel => panel.guildId === guildId).map(panel => panel.messageId),
  christmasGift: async guildId => [(await ChristmasGiftMessageRepository.find(guildId)).messageId],
  bingo: async () => liveGameMessages(await BingoRepository.get()),
  justePrix: async () => liveGameMessages(await JustePrixRepository.get()),
  avalanche: async () => liveGameMessages(await AvalancheRepository.get()),
  enigme: async () => liveGameMessages(await EnigmeRepository.get()),
  quiz: async () => liveGameMessages(await QuizConfigRepository.get()),
  arcadeSchedule: () => ArcadeScheduleService.persistentMessageIds(),
  openBets: () => BetRepository.unsettledMessageIds(),
};

export const persistentMessageIds = (guildId: string) => collectPersistentMessageIds(PERSISTENT_MESSAGE_SOURCES, guildId);
