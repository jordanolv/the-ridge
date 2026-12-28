import { SlashCommandBuilder, ChatInputCommandInteraction, PermissionFlagsBits, EmbedBuilder, TextChannel, AutocompleteInteraction, ActionRowBuilder, ButtonBuilder, ButtonStyle, type ColorResolvable, type MessageCreateOptions } from 'discord.js';
import * as fs from 'fs/promises';
import * as path from 'path';
import { getBranding } from '../../../shared/config/branding';
import { BANNER_IDS, bannerUrl, discordFiles, optionalBanner, type BannerId } from '../../../shared/discord/banners';
import type { PanelFile } from '../../../shared/discord/panel-messages';

interface ButtonData {
  label: string;
  url: string;
  emoji?: string;
  style?: 'primary' | 'secondary' | 'success' | 'danger' | 'link';
}

interface EmbedData {
  banniere: string;
  titre: string;
  description: string;
  color?: string;
  image?: string | null;
  imageColor?: string; // couleur pour l'embed image séparé
  separateImage?: boolean; // true = image dans un embed séparé, false = image dans le même embed
  bannerId?: string;
  buttons?: ButtonData[];
}

interface EmbedsConfig {
  embeds: EmbedData[];
}

const isBannerId = (value: string | undefined): value is BannerId => BANNER_IDS.includes(value as BannerId);

export function sectionBanner(embedData: EmbedData, canAttachFiles: boolean): PanelFile | null {
  return canAttachFiles && isBannerId(embedData.bannerId) ? optionalBanner(embedData.bannerId) : null;
}

/** Embed image séparé en tête de section : la bannière du dépôt prime sur l'image par URL. */
export function separateImageMessage(embedData: EmbedData, banner: PanelFile | null): MessageCreateOptions | null {
  const color = (embedData.imageColor ?? (banner ? embedData.color : undefined)) as ColorResolvable | undefined;
  const embed = (image: string) => (color ? new EmbedBuilder().setImage(image).setColor(color) : new EmbedBuilder().setImage(image));
  if (banner) return { embeds: [embed(bannerUrl(banner))], files: discordFiles([banner]) };
  if (embedData.image && embedData.separateImage !== false) return { embeds: [embed(embedData.image)] };
  return null;
}

export default {
  data: new SlashCommandBuilder()
    .setName('send-embeds')
    .setDescription('Envoie tous les embeds configurés dans le JSON')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addStringOption(option =>
      option.setName('json')
        .setDescription('Le fichier JSON à utiliser')
        .setRequired(false)
        .setAutocomplete(true)),

  async autocomplete(interaction: AutocompleteInteraction) {
    try {
      const srcDataDir = path.resolve(process.cwd(), 'src', 'features', 'admin', 'data');
      const distDataDir = path.resolve(process.cwd(), 'dist', 'features', 'admin', 'data');
      
      let dataDir = '';
      
      try {
        await fs.access(srcDataDir);
        dataDir = srcDataDir;
      } catch {
        try {
          await fs.access(distDataDir);
          dataDir = distDataDir;
        } catch {
          await interaction.respond([{ name: 'Infos (défaut)', value: 'infos.json' }]);
          return;
        }
      }

      const files = await fs.readdir(dataDir);
      const jsonFiles = files.filter(file => file.endsWith('.json'));
      
      if (jsonFiles.length === 0) {
        await interaction.respond([{ name: 'Aucun fichier JSON trouvé', value: 'infos.json' }]);
        return;
      }

      const focusedValue = interaction.options.getFocused();
      const filtered = jsonFiles.filter(file => 
        file.toLowerCase().includes(focusedValue.toLowerCase())
      );

      await interaction.respond(
        filtered.slice(0, 25).map(file => ({
          name: file.replace('.json', '').replace(/-/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase()),
          value: file
        }))
      );
    } catch (error) {
      await interaction.respond([{ name: 'Erreur - Utiliser par défaut', value: 'infos.json' }]);
    }
  },

  async execute(interaction: ChatInputCommandInteraction) {
    try {
      if (!interaction.guild) {
        return interaction.reply({
          content: '❌ Cette commande ne peut être utilisée que dans un serveur.',
          flags: [64] 
        });
      }

      const targetChannel = interaction.channel as TextChannel;
      
      if (!targetChannel || !targetChannel.isTextBased()) {
        return interaction.reply({
          content: '❌ Cette commande doit être utilisée dans un channel textuel.',
          flags: [64] 
        });
      }

      // Charger les données JSON
      const selectedJson = interaction.options.getString('json') || 'infos.json';
      const srcPath = path.resolve(process.cwd(), 'src', 'features', 'admin', 'data', selectedJson);
      const distPath = path.resolve(process.cwd(), 'dist', 'features', 'admin', 'data', selectedJson);
      
      let embedsData: EmbedsConfig;

      try {
        const jsonContent = await fs.readFile(srcPath, 'utf-8');
        embedsData = JSON.parse(jsonContent);
      } catch (error) {
        try {
          const jsonContent = await fs.readFile(distPath, 'utf-8');
          embedsData = JSON.parse(jsonContent);
        } catch (distError) {
          return interaction.reply({
            content: `❌ Impossible de charger le fichier: ${selectedJson}`,
            flags: [64] 
          });
        }
      }

      // Validation des données
      if (!embedsData.embeds || !Array.isArray(embedsData.embeds) || embedsData.embeds.length === 0) {
        return interaction.reply({
          content: '❌ Aucun embed trouvé dans le fichier de configuration.',
          flags: [64] 
        });
      }

      // Répondre immédiatement pour éviter le timeout
      await interaction.reply({
        content: `📨 Envoi en cours de ${embedsData.embeds.length} embed(s) dans ${targetChannel}...`,
        flags: [64] 
      });

      const canAttachFiles = Boolean(interaction.appPermissions?.has(PermissionFlagsBits.AttachFiles));
      const { brandName } = getBranding();
      const applyBranding = (value: string) => value.replace(/\{\{BRAND_NAME\}\}/g, brandName);

      // Envoyer chaque embed
      let sentCount = 0;
      for (const embedData of embedsData.embeds) {
        try {
          const shouldSeparateImage = embedData.separateImage !== false;
          const imageMessage = separateImageMessage(embedData, sectionBanner(embedData, canAttachFiles));
          if (imageMessage) {
            await targetChannel.send(imageMessage);
            await new Promise(resolve => setTimeout(resolve, 500));
          }

          // Créer l'embed principal avec le contenu
          const contentEmbed = new EmbedBuilder();

          if (embedData.titre && embedData.titre.trim() !== '') {
            contentEmbed.setTitle(applyBranding(embedData.titre));
          }

          if (embedData.description && embedData.description.trim() !== '') {
            contentEmbed.setDescription(applyBranding(embedData.description));
          }

          if (embedData.image && !shouldSeparateImage) {
            contentEmbed.setImage(embedData.image);
          } else if (process.env.EMBED_SPACER_IMAGE_URL?.trim()) {
            contentEmbed.setImage(process.env.EMBED_SPACER_IMAGE_URL.trim());
          }

          if (embedData.color) {
            contentEmbed.setColor(embedData.color as any);
          }

          // Créer les boutons si spécifiés
          const components = [];
          if (embedData.buttons && embedData.buttons.length > 0) {
            const buttons = embedData.buttons.slice(0, 5).map(buttonData => {
              const button = new ButtonBuilder()
                .setURL(buttonData.url)
                .setStyle(ButtonStyle.Link);

              if (buttonData.emoji) {
                button.setEmoji(buttonData.emoji);
              }

              return button;
            });

            const actionRow = new ActionRowBuilder<ButtonBuilder>()
              .addComponents(...buttons);
            
            components.push(actionRow);
          }

          await targetChannel.send({ 
            embeds: [contentEmbed],
            components: components
          });
          sentCount++;

          await new Promise(resolve => setTimeout(resolve, 1000));

        } catch (embedError) {
          console.error(`Erreur lors de l'envoi de l'embed "${embedData.titre}":`, embedError);
          continue;
        }
      }

      await interaction.followUp({
        content: `✅ ${sentCount}/${embedsData.embeds.length} embed(s) envoyé(s) avec succès dans ${targetChannel} !`,
        flags: [64] 
      });

    } catch (error) {
      console.error('Erreur dans la commande send-embeds:', error);
      
      if (interaction.replied) {
        await interaction.followUp({
          content: '❌ Une erreur est survenue lors de l\'envoi des embeds.',
          flags: [64] 
        });
      } else {
        await interaction.reply({
          content: '❌ Une erreur est survenue lors de l\'envoi des embeds.',
          flags: [64] 
        });
      }
    }
  }
};