import { ButtonInteraction, MessageFlags, ModalSubmitInteraction, StringSelectMenuInteraction } from 'discord.js';
import { PACK_WEEKLY_BUDGET, clampQuantity, colorVariantId, findCategory, findItem, findVariant, parseHex, type ShopCategoryId } from '../catalog';
import { ShopService, type PurchaseFailure } from '../services/shop.service';
import { supportsGradient } from '../services/color-role.service';
import {
  buildCatalogContainer,
  buildColorModal,
  buildItemContainer,
  buildResultContainer,
  COLOR_MODAL_ID,
  COLOR_PRIMARY_INPUT,
  COLOR_SECONDARY_INPUT,
  SHOP_PREFIX,
} from '../services/shop-ui.service';
import { rc } from '../../../shared/economy/currency';
import { tcgGateway } from '../../../shared/tcg';

export { SHOP_PREFIX, COLOR_MODAL_ID };

const failureMessage = (reason: PurchaseFailure): string => ({
  closed: "🔧 La boutique ouvre dans quelques minutes, reviens d'ici peu.",
  limit: `🧗 Ça dépasse ta limite de packs de la semaine (${PACK_WEEKLY_BUDGET} ${rc()}). Elle repart à zéro lundi.`,
  soon: "⏳ Cet article n'est pas encore disponible.",
  variant: "❌ Choisis une couleur avant d'acheter.",
  funds: '❌ Solde insuffisant — un autre achat est peut-être passé avant celui-ci.',
  grant: '❌ La livraison a échoué, tu as été remboursé. Préviens un admin si ça se reproduit.',
  owned: "✅ Ce design est déjà à toi, rien n'a été débité : équipe-le dans l'inventaire de l'Activity (🎒).",
})[reason];

type ShopInteraction = ButtonInteraction | StringSelectMenuInteraction | ModalSubmitInteraction;

async function showCatalog(interaction: ShopInteraction, category?: ShopCategoryId, qty = 1): Promise<void> {
  if (interaction.isModalSubmit() && !interaction.isFromMessage()) return;
  const [wallet, owned, packsRetired] = await Promise.all([
    ShopService.getWallet(interaction.user.id),
    ShopService.ownedCardThemes(interaction.user.id),
    tcgGateway.peakHuntersRetired(),
  ]);

  await interaction.update({
    components: [buildCatalogContainer(interaction.user, wallet, category ?? findCategory(undefined).id, clampQuantity(qty), {
        packsRetired,
        ownedCardThemes: owned,
        canLaunchActivity: !interaction.channel?.isThread(),
      })],
    flags: MessageFlags.IsComponentsV2,
  });
}

async function showItem(
  interaction: ShopInteraction,
  itemId: string,
  variantId: string | undefined,
  qty: number,
): Promise<void> {
  const item = findItem(itemId);
  if (!item) return showCatalog(interaction);
  if (interaction.isModalSubmit() && !interaction.isFromMessage()) return;

  const [balance, owned] = await Promise.all([ShopService.getBalance(interaction.user.id), ShopService.ownedCardThemes(interaction.user.id)]);
  const variant = variantId ? findVariant(item, variantId) : undefined;

  await interaction.update({
    components: [buildItemContainer(balance, item, variant, clampQuantity(qty), owned)],
    flags: MessageFlags.IsComponentsV2,
  });
}

async function buy(
  interaction: ButtonInteraction,
  itemId: string,
  variantId: string | undefined,
  qty: number,
): Promise<void> {
  const item = findItem(itemId);
  if (!item) return showCatalog(interaction);

  await interaction.deferUpdate();

  const member = await interaction.guild?.members.fetch(interaction.user.id).catch(() => null);
  if (!member) {
    await interaction.followUp({ content: '❌ Impossible de te retrouver sur le serveur.', flags: MessageFlags.Ephemeral });
    return;
  }

  const quantity = clampQuantity(qty);
  const result = await ShopService.purchase(member, item, variantId, quantity);

  if (result.ok === false) {
    await interaction.followUp({ content: failureMessage(result.reason), flags: MessageFlags.Ephemeral });
    return;
  }

  await interaction.editReply({
    components: [
      buildResultContainer(
        item,
        variantId ? findVariant(item, variantId) : undefined,
        quantity,
        result.wallet,
        interaction.user.id,
        result.expiresAt,
      ),
    ],
    flags: MessageFlags.IsComponentsV2,
  });
}

export async function handleShopButton(interaction: ButtonInteraction): Promise<void> {
  const [, action, itemId, rawVariant, rawQty] = interaction.customId.split(':');
  const variantId = rawVariant === '_' ? undefined : rawVariant;
  const qty = Number(rawQty);

  if (action === 'home') return showCatalog(interaction, findCategory(itemId).id, qty);
  if (action === 'view') return showItem(interaction, itemId, variantId, qty);
  if (action === 'buy') return buy(interaction, itemId, variantId, qty);
  if (action === 'color') return openColorModal(interaction, itemId, variantId, qty);
}

async function openColorModal(
  interaction: ButtonInteraction,
  itemId: string,
  variantId: string | undefined,
  qty: number,
): Promise<void> {
  const item = findItem(itemId);
  if (!item || !interaction.guild) return showCatalog(interaction);

  const current = variantId ? findVariant(item, variantId) : undefined;
  await interaction.showModal(buildColorModal(item.id, current, clampQuantity(qty), supportsGradient(interaction.guild)));
}

export async function handleShopColorModal(interaction: ModalSubmitInteraction): Promise<void> {
  const [, , itemId, , rawQty] = interaction.customId.split(':');

  const primary = parseHex(interaction.fields.getTextInputValue(COLOR_PRIMARY_INPUT));
  const rawSecondary = interaction.guild && supportsGradient(interaction.guild)
    ? interaction.fields.getTextInputValue(COLOR_SECONDARY_INPUT).trim()
    : '';
  const secondary = rawSecondary ? parseHex(rawSecondary) : undefined;

  if (primary === undefined || (rawSecondary && secondary === undefined)) {
    await interaction.reply({
      content: '❌ Couleur invalide — écris un code comme `#FF8800` ou `F80`.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  return showItem(interaction, itemId, colorVariantId(primary, secondary), Number(rawQty));
}

export async function handleShopSelect(interaction: StringSelectMenuInteraction): Promise<void> {
  const [, action, itemId, , rawQty] = interaction.customId.split(':');
  if (action !== 'variant') return;

  return showItem(interaction, itemId, interaction.values[0], Number(rawQty));
}
