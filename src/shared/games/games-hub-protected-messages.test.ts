import { afterEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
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
import { persistentMessageIds } from './games-hub-protected-messages';

const GUILD = 'guild1';
const stub = <T extends object>(target: T, method: keyof T, value: unknown) =>
  mock.method(target, method as never, (async () => value) as never);

afterEach(() => mock.restoreAll());

function stubEverySource() {
  stub(RefugeConfigRepository, 'find', { guildId: GUILD, settings: {}, panel: { channelId: 'c', messageId: 'refuge-panel', signature: null } });
  stub(ActivityPanelRepository, 'all', [
    { guildId: GUILD, channelId: 'c1', messageId: 'activity-panel', signature: 's' },
    { guildId: 'other-guild', channelId: 'c2', messageId: 'activity-panel-elsewhere', signature: 's' },
  ]);
  stub(ChristmasGiftMessageRepository, 'find', { channelId: 'c', messageId: 'christmas-gift', signature: null });
  stub(BingoRepository, 'get', { activeMessageId: 'bingo-board', announceMessageId: 'bingo-announce' });
  stub(JustePrixRepository, 'get', { activeMessageId: 'juste-prix-board', announceMessageId: 'juste-prix-announce' });
  stub(AvalancheRepository, 'get', { activeMessageId: 'avalanche-board', announceMessageId: 'avalanche-announce' });
  stub(EnigmeRepository, 'get', { activeMessageId: 'enigme-board', announceMessageId: 'enigme-announce' });
  stub(QuizConfigRepository, 'get', { activeMessageId: 'quiz-board', announceMessageId: 'quiz-announce' });
  stub(ArcadeScheduleService, 'persistentMessageIds', ['week-schedule', 'weekly-recap']);
  stub(BetRepository, 'unsettledMessageIds', ['open-bet']);
}

test('la liste réelle protège chaque message permanent connu du bot', async () => {
  stubEverySource();
  assert.deepEqual((await persistentMessageIds(GUILD)).sort(), [
    'activity-panel',
    'avalanche-announce',
    'avalanche-board',
    'bingo-announce',
    'bingo-board',
    'christmas-gift',
    'enigme-announce',
    'enigme-board',
    'juste-prix-announce',
    'juste-prix-board',
    'open-bet',
    'quiz-announce',
    'quiz-board',
    'refuge-panel',
    'week-schedule',
    'weekly-recap',
  ]);
});

test('sans document, aucune source ne lève et rien n’est protégé', async () => {
  stub(RefugeConfigRepository, 'find', null);
  stub(ActivityPanelRepository, 'all', []);
  stub(ChristmasGiftMessageRepository, 'find', { channelId: null, messageId: null, signature: null });
  for (const repository of [BingoRepository, JustePrixRepository, AvalancheRepository, EnigmeRepository, QuizConfigRepository]) stub(repository, 'get', null);
  stub(ArcadeScheduleService, 'persistentMessageIds', [undefined, undefined]);
  stub(BetRepository, 'unsettledMessageIds', []);
  assert.deepEqual(await persistentMessageIds(GUILD), []);
});
