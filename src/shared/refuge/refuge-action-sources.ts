import { BotClient } from '../../bot/client';
import type { RefugeActionSources, RlCards } from '../../features/refuge/actions/refuge-action.sources';
import { expeditionEntryCard } from '../../features/expedition/services/expedition-cards';
import { expeditionCardDeps } from '../../features/expedition/services/expedition.runtime';
import { RlConfigRepository } from '../../features/rocket-league/repositories/rl-config.repository';
import { RlTournamentRepository } from '../../features/rocket-league/repositories/rl-tournament.repository';
import { RlRankCards, type RlCardResult } from '../../features/rocket-league/services/rl-rank.replies';
import { upcomingTournamentsCard } from '../../features/rocket-league/services/rl-views';
import { rlRankServices } from '../../features/rocket-league/services/rl.runtime';
import { isFollowedTournament } from '../../features/rocket-league/services/schedule.rules';
import { loadLeaderboardData, renderLeaderboardCard } from '../../features/stats/services/leaderboard.view';
import { DailyService } from '../../features/user/services/daily.service';
import { dailyRefusalMessage, dailyRewardCard, nextStreakMilestone } from '../../features/user/services/daily.view';
import { buildTabMessage, resolveTarget } from '../../features/user/services/me-ui.service';
import { DEFAULT_TAB } from '../../features/user/services/profile-card/tabs';
import { UserService } from '../../features/user/services/user.service';
import { xpProgress } from '../../features/user/services/xp-progress';
import { discordFiles } from '../discord/banners';
import { dailyCardContextOf } from './refuge-daily-card';

const GENERAL_LEADERBOARD = 'messages';
const TOURNAMENTS_FETCHED = 20;

function toRlCards(result: RlCardResult, inThread: boolean): RlCards {
  if (result.status !== 'ok') return result;
  return { status: 'ok', reply: result.render(!inThread), share: result.render(false) };
}

const rlCards = () => new RlRankCards(rlRankServices());

export const refugeActionSources: Omit<RefugeActionSources, 'roles' | 'balanceBanner' | 'balanceThumbnail'> = {
  async expedition({ guild, user }) {
    const { components, expiresAfterMs } = await expeditionEntryCard(expeditionCardDeps(), guild.id, user.id);
    return { card: { components, componentsV2: true }, expiresAfterMs };
  },

  async profile({ guild, user }) {
    const target = await resolveTarget(guild, user.id);
    if (!target) return null;
    const message = await buildTabMessage(DEFAULT_TAB, target, user.id);
    return { reply: message, share: { files: message.files } };
  },

  async balance(userId) {
    const [account, daily] = await Promise.all([UserService.getUserByDiscordId(userId), DailyService.status(userId)]);
    if (!account) return null;
    const level = account.profil?.lvl ?? 1;
    const { current, required } = xpProgress(level, account.profil?.exp ?? 0);
    return {
      money: account.profil?.money ?? 0,
      level,
      xp: { current, required },
      daily: { canClaim: daily.canClaim, nextAvailableAt: daily.nextAvailableAt },
      streak: daily.streak,
    };
  },

  async claimDaily({ user, inThread }, settings) {
    const result = await DailyService.claim(user.id, user.displayName);
    if ('reason' in result) return { status: 'refused', message: dailyRefusalMessage(result) };
    const { streakMilestones, buttons } = dailyCardContextOf(settings, inThread);
    const nextMilestone = nextStreakMilestone(streakMilestones, result.status.streak);
    const card = dailyRewardCard(result, { nextMilestone, buttons });
    const share = dailyRewardCard(result, { nextMilestone, banner: null });
    return {
      status: 'claimed',
      reply: { components: [card.container], files: discordFiles(card.files), componentsV2: true },
      share: { components: [share.container], componentsV2: true },
      streak: result.status.streak,
      specialReward: Boolean(result.mountain && !result.mountain.isDuplicate && result.mountain.rarity === 'legendary'),
      streakAnnounced: result.streakHighlight?.status === 'published' || result.streakHighlight?.status === 'duplicate',
    };
  },

  async leaderboard({ user, inThread }, settings) {
    const client = BotClient.getInstance();
    const data = await loadLeaderboardData(user, client, GENERAL_LEADERBOARD, 1);
    const reply = renderLeaderboardCard(data, {
      page: 1,
      navigation: true,
      audience: 'self',
      showActivityButton: !inThread && settings.contextualButtonsEnabled,
    });
    const share = renderLeaderboardCard(data, {
      page: 1,
      navigation: false,
      audience: 'public',
      banner: null,
      showActivityButton: false,
    });
    return {
      reply: { components: [reply.container], files: discordFiles(reply.files), componentsV2: true },
      share: { components: [share.container], componentsV2: true },
    };
  },

  async rlRank({ guild, user, inThread }) {
    return toRlCards(await rlCards().rank({ guild, client: guild.client }, user.id, user.id), inThread);
  },

  async rlLeaderboard({ user, inThread }) {
    return toRlCards(await rlCards().leaderboard(user.id), inThread);
  },

  async rlTournaments({ guild }) {
    const nowS = Math.floor(Date.now() / 1000);
    const [settings, active] = await Promise.all([RlConfigRepository.get(), RlTournamentRepository.findActive(nowS, TOURNAMENTS_FETCHED)]);
    return {
      components: [upcomingTournamentsCard(active.filter(tournament => isFollowedTournament(tournament, settings)), guild.id)],
      componentsV2: true,
    };
  },
};
