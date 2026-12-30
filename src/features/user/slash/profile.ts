import { SlashCommandBuilder } from '@discordjs/builders';
import {
  ActionRowBuilder,
  ChatInputCommandInteraction,
  MessageFlags,
  ModalBuilder,
  ModalSubmitInteraction,
  TextInputBuilder,
  TextInputStyle,
} from 'discord.js';
import { BIO_MAX_LENGTH, normalizeBio } from '../../../shared/user/profile-bio';
import { UserService } from '../services/user.service';
import { formatDate } from '../../../shared/utils/date-format';
import { getGuildId } from '../../../shared/guild';
import { emojis } from '../../../utils/emojis';


const MODAL_ID = 'profile-config-modal';
const BIO_INPUT_ID = 'profile-bio';
const BIRTHDAY_INPUT_ID = 'profile-birthday';

function buildDateString(date?: Date | null): string {
  if (!date) return '';
  return formatDate(date).replace('Non défini', '');
}

function validateBirthday(input: string): { date?: Date; error?: string } {
  const trimmed = input.trim();
  if (!trimmed) {
    return { date: undefined };
  }

  const dateRegex = /^(\d{2})\/(\d{2})\/(\d{4})$/;
  const match = trimmed.match(dateRegex);

  if (!match) {
    return { error: `${emojis.error} Format de date invalide. Utilisez JJ/MM/AAAA (ex: 01/01/1990).` };
  }

  const day = Number(match[1]);
  const month = Number(match[2]) - 1;
  const year = Number(match[3]);
  const birthDate = new Date(year, month, day);

  const invalidDate =
    birthDate.getDate() !== day ||
    birthDate.getMonth() !== month ||
    birthDate.getFullYear() !== year;

  if (invalidDate || birthDate > new Date()) {
    return { error: `${emojis.error} Date invalide. Veuillez indiquer une date existante qui n'est pas dans le futur.` };
  }

  return { date: birthDate };
}

export default {
  data: new SlashCommandBuilder()
    .setName('profil')
    .setDescription('Configurer votre profil (bio et anniversaire).'),

  async execute(interaction: ChatInputCommandInteraction) {
    const user = await UserService.getUserByDiscordId(interaction.user.id);

    if (!user) {
      await interaction.reply({
        content: '❌ Utilisateur introuvable dans la base. Réessayez plus tard.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const modal = new ModalBuilder()
      .setCustomId(MODAL_ID)
      .setTitle('Configurer votre profil');

    const bioInput = new TextInputBuilder()
      .setCustomId(BIO_INPUT_ID)
      .setLabel('Bio')
      .setStyle(TextInputStyle.Paragraph)
      .setRequired(false)
      .setMaxLength(BIO_MAX_LENGTH);

    if (user.bio) {
      bioInput.setValue(user.bio);
    }

    const existingBirthDate = user.infos?.birthDate;
    const birthValue = buildDateString(existingBirthDate);

    const birthdayInput = new TextInputBuilder()
      .setCustomId(BIRTHDAY_INPUT_ID)
      .setStyle(TextInputStyle.Short)
      .setRequired(false)
      .setMaxLength(10);

    if (existingBirthDate) {
      birthdayInput
        .setLabel('Anniversaire (défini — non modifiable)')
        .setPlaceholder('Non modifiable')
        .setValue(birthValue);
    } else {
      birthdayInput
        .setLabel('Anniversaire (JJ/MM/AAAA)')
        .setPlaceholder('Ex: 15/08/1995');
    }

    modal.addComponents(
      new ActionRowBuilder<TextInputBuilder>().addComponents(bioInput),
      new ActionRowBuilder<TextInputBuilder>().addComponents(birthdayInput),
    );

    await interaction.showModal(modal);
  },

  async handleModal(interaction: ModalSubmitInteraction) {
    await interaction.deferReply({ ephemeral: true });

    const bioRaw = interaction.fields.getTextInputValue(BIO_INPUT_ID)?.trim() ?? '';
    const birthdayRaw = interaction.fields.getTextInputValue(BIRTHDAY_INPUT_ID)?.trim() ?? '';

    const { date: birthDate, error } = validateBirthday(birthdayRaw);
    if (error) {
      await interaction.editReply({ content: error });
      return;
    }

    const user = await UserService.getUserByDiscordId(interaction.user.id);

    if (!user) {
      await interaction.editReply({ content: '❌ Utilisateur introuvable dans la base. Réessayez plus tard.' });
      return;
    }

    if (user.infos?.birthDate && birthDate) {
      const existing = new Date(user.infos.birthDate);
      const isSameDate =
        existing.getFullYear() === birthDate.getFullYear() &&
        existing.getMonth() === birthDate.getMonth() &&
        existing.getDate() === birthDate.getDate();
      if (!isSameDate) {
        await interaction.editReply({ content: '❌ Ton anniversaire est déjà enregistré et ne peut plus être modifié.' });
        return;
      }
    }

    const bio = normalizeBio(bioRaw);
    user.bio = bio.ok && bio.bio ? bio.bio : undefined;
    user.infos = user.infos || { registeredAt: new Date(), updatedAt: new Date() };
    user.infos.birthDate = user.infos.birthDate ?? birthDate ?? undefined;
    user.infos.updatedAt = new Date();

    await user.save();

    const birthDisplay = birthDate ? formatDate(birthDate) : 'Non défini';
    const bioDisplay = user.bio ?? 'Aucune bio définie.';

    await interaction.editReply({
      content: `✅ Profil mis à jour !\n• **Bio:** ${bioDisplay}\n• **Anniversaire:** ${birthDisplay}`,
    });
  },
};
