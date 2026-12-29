import { SlashCommandBuilder, ChatInputCommandInteraction, MessageFlags } from 'discord.js';
import { ShopService } from '../services/shop.service';
import { buildCatalogContainer } from '../services/shop-ui.service';
import { SHOP_CATEGORIES } from '../catalog';
import { tcgGateway } from '../../../shared/tcg';

export default {
  data: new SlashCommandBuilder()
    .setName('shop')
    .setDescription('La boutique du serveur'),

  async execute(interaction: ChatInputCommandInteraction): Promise<void> {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const [wallet, owned, packsRetired] = await Promise.all([
      ShopService.getWallet(interaction.user.id),
      ShopService.ownedCardThemes(interaction.user.id),
      tcgGateway.peakHuntersRetired(),
    ]);

    await interaction.editReply({
      components: [buildCatalogContainer(interaction.user, wallet, SHOP_CATEGORIES[0].id, 1, {
          packsRetired,
          ownedCardThemes: owned,
          canLaunchActivity: !interaction.channel?.isThread(),
        })],
      flags: MessageFlags.IsComponentsV2,
    });
  },
};
