import {
  ActionRowBuilder,
  Events,
  MessageFlags,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type Interaction,
  type ModalSubmitInteraction,
} from 'discord.js';
import {
  parseQuizReportId,
  QUIZ_REPORT_BUTTON_PREFIX,
  QUIZ_REPORT_MODAL_PREFIX,
  QUIZ_REPORT_REASON_INPUT_ID,
  quizReportModalId,
  type QuizReportTarget,
} from '../../../shared/games/quiz-report-ids';
import { LogService } from '../../../shared/logs/logs.service';
import { QUIZ_REPORT_REASON_MAX } from '../quiz-reports.types';
import { QuizSessionRepository } from '../repositories/quiz-session.repository';
import { snapshotOf, type ReportedQuestion } from '../services/quiz-reports.service';
import { QUIZ_REPORTS_LOG, quizReports } from '../services/quiz-reports.runtime';

const ALREADY_REPORTED = 'Tu as déjà signalé cette question, merci ! L’équipe va y jeter un œil. 🙏';
const UNAVAILABLE = 'Cette question n’est plus disponible au signalement.';

async function reportedQuestion(target: QuizReportTarget): Promise<ReportedQuestion | null> {
  const session = await QuizSessionRepository.find(target.sessionId);
  const question = session?.questions[target.questionIndex];
  if (!session || !question) return null;
  return {
    sessionId: session.sessionId,
    dateKey: session.dateKey,
    questionId: question.id,
    snapshot: snapshotOf(question),
  };
}

const guildOf = (interaction: ButtonInteraction | ModalSubmitInteraction) => interaction.guildId ?? process.env.GUILD_ID ?? null;

async function openReportModal(interaction: ButtonInteraction, target: QuizReportTarget): Promise<void> {
  const guildId = guildOf(interaction);
  const question = await reportedQuestion(target);
  if (!guildId || !question) {
    await interaction.reply({ content: UNAVAILABLE, flags: MessageFlags.Ephemeral });
    return;
  }
  if (await quizReports(interaction.client).alreadyReported(guildId, question.sessionId, question.questionId, interaction.user.id)) {
    await interaction.reply({ content: ALREADY_REPORTED, flags: MessageFlags.Ephemeral });
    return;
  }
  const reason = new TextInputBuilder()
    .setCustomId(QUIZ_REPORT_REASON_INPUT_ID)
    .setLabel('Pourquoi cette question pose problème ?')
    .setPlaceholder('ex. réponse dépassée, ambiguë…')
    .setStyle(TextInputStyle.Paragraph)
    .setRequired(false)
    .setMaxLength(QUIZ_REPORT_REASON_MAX);
  await interaction.showModal(
    new ModalBuilder()
      .setCustomId(quizReportModalId(target))
      .setTitle('🚩 Signaler la question')
      .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(reason)),
  );
}

async function submitReport(interaction: ModalSubmitInteraction, target: QuizReportTarget): Promise<void> {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const guildId = guildOf(interaction);
  const question = await reportedQuestion(target);
  if (!guildId || !question) {
    await interaction.editReply({ content: UNAVAILABLE });
    return;
  }
  const reason = interaction.fields.getTextInputValue(QUIZ_REPORT_REASON_INPUT_ID);
  const outcome = await quizReports(interaction.client).report(guildId, question, interaction.user.id, reason);
  await interaction.editReply({
    content: outcome === 'created' ? '🚩 Merci ! Ton signalement a bien été transmis à l’équipe.' : ALREADY_REPORTED,
  });
}

export default {
  name: Events.InteractionCreate,
  once: false,

  async execute(_client: unknown, interaction: Interaction) {
    const target = interaction.isButton()
      ? parseQuizReportId(interaction.customId, QUIZ_REPORT_BUTTON_PREFIX)
      : interaction.isModalSubmit()
        ? parseQuizReportId(interaction.customId, QUIZ_REPORT_MODAL_PREFIX)
        : null;
    if (!target) return;
    try {
      if (interaction.isButton()) await openReportModal(interaction, target);
      else if (interaction.isModalSubmit()) await submitReport(interaction, target);
    } catch (error) {
      await LogService.error(`Signalement de question du quiz en échec : ${(error as Error).message}`, QUIZ_REPORTS_LOG).catch(() => {});
      if (!interaction.isRepliable()) return;
      const failure = 'Impossible d’enregistrer ton signalement pour le moment, réessaie dans un instant.';
      if (interaction.deferred) await interaction.editReply({ content: failure }).catch(() => {});
      else if (!interaction.replied) await interaction.reply({ content: failure, flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  },
};
