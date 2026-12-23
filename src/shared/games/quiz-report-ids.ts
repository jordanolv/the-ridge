import { ButtonBuilder, ButtonStyle } from 'discord.js';

export const QUIZ_REPORT_BUTTON_PREFIX = 'quiz:report';
export const QUIZ_REPORT_MODAL_PREFIX = 'quiz:report-modal';
export const QUIZ_REPORT_REASON_INPUT_ID = 'reason';

export interface QuizReportTarget {
  sessionId: string;
  questionIndex: number;
}

const SESSION_ID = /^[\w-]{1,40}$/;

const build = (prefix: string, target: QuizReportTarget) => `${prefix}:${target.sessionId}:${target.questionIndex}`;

export const quizReportButtonId = (target: QuizReportTarget) => build(QUIZ_REPORT_BUTTON_PREFIX, target);
export const quizReportModalId = (target: QuizReportTarget) => build(QUIZ_REPORT_MODAL_PREFIX, target);

export function parseQuizReportId(customId: string, prefix: string): QuizReportTarget | null {
  if (!customId.startsWith(`${prefix}:`)) return null;
  const [sessionId, index, ...rest] = customId.slice(prefix.length + 1).split(':');
  const questionIndex = Number(index);
  if (rest.length || !sessionId || !SESSION_ID.test(sessionId) || !Number.isInteger(questionIndex) || questionIndex < 0) return null;
  return { sessionId, questionIndex };
}

export function quizReportButton(target: QuizReportTarget, label = 'Signaler'): ButtonBuilder {
  return new ButtonBuilder()
    .setCustomId(quizReportButtonId(target))
    .setLabel(label.slice(0, 80))
    .setEmoji('🚩')
    .setStyle(ButtonStyle.Secondary);
}
