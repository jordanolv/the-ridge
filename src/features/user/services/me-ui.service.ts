import { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, type Guild } from 'discord.js';
import { getTheme, type ProfileTheme } from './profile-card/engine/themes';
import { ProfileCardService } from './profile-card/profile-card.service';
import { TABS, type TabTarget } from './profile-card/tabs';
import type { ProfileTab } from './profile-card/tabs/tab';
import { UserService } from './user.service';

export const ME_BUTTON_PREFIX = 'me';

/** `me:<onglet>:<profil affiché>:<auteur de la commande>` */
export const tabButtonId = (tabId: string, targetId: string, ownerId: string) => `${ME_BUTTON_PREFIX}:${tabId}:${targetId}:${ownerId}`;

export function parseTabButtonId(customId: string): { tabId: string; targetId: string; ownerId: string } {
  const [, tabId, targetId, ownerId] = customId.split(':');
  return { tabId, targetId, ownerId };
}

export async function resolveTarget(guild: Guild, userId: string): Promise<TabTarget | null> {
  const [account, member] = await Promise.all([UserService.getUserByDiscordId(userId), guild.members.fetch(userId).catch(() => null)]);
  if (!account) return null;
  const user = member?.user ?? (await guild.client.users.fetch(userId).catch(() => null));
  return user ? { user, member, account } : null;
}

function tabButtons(active: ProfileTab<unknown>, targetId: string, ownerId: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    TABS.map(tab =>
      new ButtonBuilder()
        .setCustomId(tabButtonId(tab.id, targetId, ownerId))
        .setLabel(tab.label)
        .setEmoji(tab.emoji)
        .setStyle(tab.id === active.id ? ButtonStyle.Primary : ButtonStyle.Secondary)
        .setDisabled(tab.id === active.id),
    ),
  );
}

/** La carte prend le design de celui qui a lancé la commande, même devant le profil d'un autre. */
export async function viewerTheme(
  target: TabTarget,
  viewerId: string,
  readCardTheme: (userId: string) => Promise<string | null> = id => UserService.cardThemeOf(id),
): Promise<ProfileTheme> {
  if (viewerId === target.user.id) return getTheme(target.account.profil?.cardTheme);
  return getTheme(await readCardTheme(viewerId).catch(() => null));
}

export async function buildTabMessage(tab: ProfileTab<unknown>, target: TabTarget, ownerId: string) {
  const { image, data } = await ProfileCardService.render(tab, target, await viewerTheme(target, ownerId));
  const actions = target.user.id === ownerId ? (tab.actions?.(data, ownerId) ?? []) : [];
  return {
    files: [new AttachmentBuilder(image, { name: `${tab.id}.png` })],
    components: [tabButtons(tab, target.user.id, ownerId), ...actions],
  };
}
