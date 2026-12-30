import { PermissionFlagsBits, type Client } from 'discord.js';
import { ArcadeScheduleService } from '../../features/arcade/schedule/services/arcade-schedule.service';
import type { PartyEvent } from '../../features/party/models/party-event.model';
import { PartyService } from '../../features/party/services/party.service';
import { QUIZ_POST_HOUR, QUIZ_REVEAL_HOUR } from '../../features/quiz/cron/quiz.cron';
import { QuizConfigRepository } from '../../features/quiz/repositories/quiz-config.repository';
import type { RefugeProgramSource } from '../../features/refuge/refuge-scene.types';
import { readHubActivity } from '../games/games-hub-activity';
import { toParisDayYMD } from '../time/day-split';
import { dayProgram } from './refuge-day-program';

function openToEveryone(client: Client, guildId: string, channelId: string): boolean {
  const guild = client.guilds.cache.get(guildId);
  const channel = guild?.channels.cache.get(channelId);
  if (!guild || !channel) return false;
  return Boolean(channel.permissionsFor(guild.roles.everyone)?.has(PermissionFlagsBits.ViewChannel));
}

const publicParties = (client: Client, guildId: string, events: PartyEvent[]) =>
  events
    .filter(event => openToEveryone(client, guildId, event.discord.channelId))
    .map(event => ({ name: event.eventInfo.name, game: event.eventInfo.game, startsAt: new Date(event.eventInfo.dateTime), started: event.status === 'started' }));

export function refugeDayProgramSource(client: Client): RefugeProgramSource {
  return async (guildId, now) => {
    const day = toParisDayYMD(now);
    const [middayGame, activity, quiz, parties] = await Promise.all([
      ArcadeScheduleService.scheduledGame(day),
      readHubActivity(now),
      QuizConfigRepository.get(),
      PartyService.getActiveEvents(),
    ]);
    return dayProgram({
      day,
      middayGame,
      liveGames: activity.live.map(live => live.game),
      quiz: {
        enabled: quiz?.enabled ?? true,
        running: Boolean(quiz?.activeMessageId && quiz.activeQuestions?.length),
        postHour: QUIZ_POST_HOUR,
        revealHour: QUIZ_REVEAL_HOUR,
      },
      parties: publicParties(client, guildId, parties),
    });
  };
}
