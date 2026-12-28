import { ActionRowBuilder, ButtonBuilder, ContainerBuilder, MessageFlags, SeparatorBuilder, TextDisplayBuilder } from 'discord.js';
import { BotClient } from '../../bot/client';
import { GameResultRepository, type Champion } from '../../features/arcade/results/repositories/game-result.repository';
import { GamesForumService } from '../../features/discord/services/games-forum.service';
import { ArcadeScheduleService, weekDays } from '../../features/arcade/schedule/services/arcade-schedule.service';
import { discordCanAttachFiles } from '../discord/attach-files';
import { discordFiles, optionalBanner, withBanner } from '../discord/banners';
import type { PanelFile } from '../discord/panel-messages';
import { withPersistentMessagesLock } from '../discord/persistent-messages';
import { getGuildId } from '../guild';
import { PARIS_TZ, parisMidnightUTC } from '../time/day-split';
import { LogService } from '../logs/logs.service';

export interface ActivityScore {
  userId: string;
  points: number;
}

const MEDALS = ['🥇', '🥈', '🥉'];
const GAME_EMOJI: Record<string, string> = { bingo: '🎯', justePrix: '💰', avalanche: '🏔️', enigme: '🧩' };
const ACCENT_COLOR = 0xdac1ff;
const SCHEDULE_ACCENT_COLOR = 0xf4a261;

const fmtDate = (d: Date) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: PARIS_TZ });

export const activityLine = (score: ActivityScore, index: number) => `${MEDALS[index]} <@${score.userId}> — **${score.points.toLocaleString('fr-FR')}** pts`;

export function championLine(champion: Champion, index: number): string {
  const games = Object.entries(GAME_EMOJI).map(([game, emoji]) => emoji.repeat(champion.byGame[game as keyof typeof champion.byGame] ?? 0)).join('');
  return `${MEDALS[index]} <@${champion.userId}> — **${champion.wins}** victoire${champion.wins > 1 ? 's' : ''} · ${games}`;
}

export interface LastWeekRecap {
  guildName: string;
  lastMonday: Date;
  lastSunday: Date;
  activityLines: string[];
  championLines: string[];
  wins: number;
  salaryButton?: ButtonBuilder | null;
  banner: PanelFile | null;
}

export function lastWeekContainer(recap: LastWeekRecap): ContainerBuilder {
  const { activityLines, championLines, wins } = recap;
  const lastWeek = withBanner(new ContainerBuilder().setAccentColor(ACCENT_COLOR), 'champions', recap.banner)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `# 🗞️ La semaine passée sur ${recap.guildName}\n-# Du ${fmtDate(recap.lastMonday)} au ${fmtDate(recap.lastSunday)}`,
    ))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      ['## 🏆 Activité de la semaine', ...(activityLines.length ? activityLines : ['*Personne n\'a été actif cette semaine…*']), '-# Voc et messages confondus · les rôles d\'activité viennent d\'être mis à jour'].join('\n'),
    ));
  if (recap.salaryButton) lastWeek.addActionRowComponents(new ActionRowBuilder<ButtonBuilder>().addComponents(recap.salaryButton));
  return lastWeek
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      ['## 🎮 Champions des jeux', ...(championLines.length ? championLines : ['*Aucune victoire cette semaine…*']), `-# ${wins} partie${wins > 1 ? 's' : ''} remportée${wins > 1 ? 's' : ''} cette semaine`].join('\n'),
    ));
}

export interface NextWeekRecap {
  thisMonday: Date;
  thisSunday: Date;
  lines: string[];
  footer: string;
}

export function nextWeekContainer({ thisMonday, thisSunday, lines, footer }: NextWeekRecap): ContainerBuilder {
  return new ContainerBuilder()
    .setAccentColor(SCHEDULE_ACCENT_COLOR)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `# 📅 La semaine qui arrive\n-# Du ${fmtDate(thisMonday)} au ${fmtDate(thisSunday)}`,
    ))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join('\n')))
    .addSeparatorComponents(new SeparatorBuilder().setDivider(false))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${footer} · bonne semaine ! 🎉`));
}

/** Message unique du lundi : top activité, champions des jeux, planning de la semaine. */
export class WeeklyRecapService {
  static async post(client: BotClient, activity: ActivityScore[], salaryButton?: ButtonBuilder | null): Promise<void> {
    const now = new Date();
    const thisWeek = weekDays(now).map(parisMidnightUTC);
    const lastMonday = new Date(thisWeek[0].getTime() - 7 * 86_400_000);
    const lastSunday = new Date(thisWeek[0].getTime() - 86_400_000);
    const thisMonday = thisWeek[0];
    const thisSunday = thisWeek[6];

    const [champions, schedule] = await Promise.all([
      GameResultRepository.championsBetween(lastMonday, thisMonday),
      ArcadeScheduleService.buildCurrentWeek(client),
    ]);

    const activityLines = activity.slice(0, 3).map(activityLine);
    const championLines = champions.top.map(championLine);

    const guildName = client.guilds.cache.get(getGuildId())?.name ?? 'le serveur';
    const config = await GamesForumService.getConfig();
    const channelId = config.scheduleChannelId ?? config.announceChannelId;
    const banner = channelId && discordCanAttachFiles(client)(getGuildId(), channelId) ? optionalBanner('champions') : null;

    const lastWeek = lastWeekContainer({ guildName, lastMonday, lastSunday, activityLines, championLines, wins: champions.total, salaryButton, banner });

    const nextWeek = nextWeekContainer({ thisMonday, thisSunday, ...schedule });

    await withPersistentMessagesLock(async () => {
      const messageId = await GamesForumService.announce(
        client,
        { components: [lastWeek, nextWeek], flags: MessageFlags.IsComponentsV2, ...(banner ? { files: discordFiles([banner]) } : {}) },
        config.scheduleChannelId,
      );
      if (messageId) await ArcadeScheduleService.recordRecap(messageId);
    });

    LogService.info(
      [`**Activité** : ${activityLines.join(' · ') || 'aucune'}`, `**Jeux** : ${championLines.join(' · ') || 'aucune victoire'}`].join('\n'),
      { feature: '🗞️ Récap hebdo', title: '📅 Lundi' },
    ).catch(() => {});
  }
}
