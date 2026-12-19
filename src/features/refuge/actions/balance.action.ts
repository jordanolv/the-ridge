import { rc } from '../../../shared/economy/currency';
import { textCard } from '../services/refuge-card';
import type { BalanceSnapshot, RefugeActionSources } from './refuge-action.sources';
import type { RefugeAction } from './refuge-action.runner';
import { NO_PROFILE_MESSAGE } from './profile.action';
import { days } from './refuge-format';

const amount = (value: number) => Math.round(value).toLocaleString('fr-FR');

function dailyLine(daily: BalanceSnapshot['daily']): string {
  if (daily.canClaim) return '🎁 Daily : **disponible**, récupère-le avec le bouton 🎁 Daily';
  const next = daily.nextAvailableAt ? ` · prochain <t:${Math.floor(daily.nextAvailableAt / 1000)}:R>` : '';
  return `🎁 Daily : déjà récupéré aujourd’hui${next}`;
}

export function balanceText(balance: BalanceSnapshot): string {
  return [
    `💰 **${amount(balance.money)}** ${rc()}`,
    `⭐ Niveau **${balance.level}** · ${amount(balance.xp.current)} / ${amount(balance.xp.required)} XP`,
    dailyLine(balance.daily),
    `🔥 Série : ${days(balance.streak)}`,
  ].join('\n');
}

export const balanceAction = (sources: Pick<RefugeActionSources, 'balance'>): RefugeAction => async ({ requester }) => {
  const balance = await sources.balance(requester.user.id);
  if (!balance) return { reply: textCard(NO_PROFILE_MESSAGE) };
  return {
    reply: textCard(balanceText(balance)),
    echo: {
      target: 'activityChannelId',
      headline: `💰 <@${requester.user.id}> fait le point sur son solde`,
      card: textCard(`**${amount(balance.money)}** ${rc()} · niveau **${balance.level}**`),
    },
  };
};
