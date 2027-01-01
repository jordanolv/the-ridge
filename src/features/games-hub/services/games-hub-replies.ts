import { ActionRowBuilder, type ButtonBuilder, ContainerBuilder, SeparatorSpacingSize } from 'discord.js';
import { quizReportButton } from '../../../shared/games/quiz-report-ids';
import { HUB_GAME_LABELS, type ActiveHubGame, type HubQuizState, type HubResult, type RevealedQuiz } from '../games-hub.types';

export const WINNERS_SHOWN = 8;
const EXPLANATION_MAX = 280;
const MEDALS = ['🥇', '🥈', '🥉'];
const ACCENT_COLOR = 0xf4a261;
const PODIUM_WINDOW_MS = 60 * 60 * 1000;

const unix = (date: Date) => Math.floor(date.getTime() / 1000);
export const medal = (rank: number) => MEDALS[rank - 1] ?? `#${rank}`;
const truncate = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

export function revealedQuiz(quiz: HubQuizState, now: Date): RevealedQuiz | null {
  const last = quiz.lastRevealed;
  if (!last || last.revealedAt.getTime() > now.getTime() || last.questions.length === 0) return null;
  return last;
}

export function settledResults(results: readonly HubResult[], active: readonly ActiveHubGame[], now: Date): HubResult[] {
  return results.filter(result => {
    if (result.at.getTime() > now.getTime()) return false;
    const running = active.find(game => game.game === result.game);
    return !running || (running.startedAt !== null && result.at.getTime() < running.startedAt.getTime());
  });
}

function belongsToPodium(podium: HubResult[], result: HubResult): boolean {
  return result.game === 'enigme'
    && podium[0].game === 'enigme'
    && podium.every(entry => entry.rank !== result.rank && Math.abs(entry.at.getTime() - result.at.getTime()) < PODIUM_WINDOW_MS);
}

export function groupPodiums(results: HubResult[]): HubResult[][] {
  const groups: HubResult[][] = [];
  for (const result of results) {
    const last = groups.at(-1);
    if (last && belongsToPodium(last, result)) last.push(result);
    else groups.push([result]);
  }
  return groups.map(group => [...group].sort((a, b) => a.rank - b.rank));
}

function winnerLine(group: HubResult[]): string {
  const places = group.map(r => `${medal(r.rank)} <@${r.userId}>`).join(' · ');
  const latest = Math.max(...group.map(r => r.at.getTime()));
  return `${HUB_GAME_LABELS[group[0].game]} · ${places} · <t:${unix(new Date(latest))}:R>`;
}

function card(title: string, sections: string[]): ContainerBuilder {
  const container = new ContainerBuilder().setAccentColor(ACCENT_COLOR).addTextDisplayComponents(text => text.setContent(title));
  for (const section of sections.filter(Boolean)) {
    container
      .addSeparatorComponents(separator => separator.setDivider(true).setSpacing(SeparatorSpacingSize.Small))
      .addTextDisplayComponents(text => text.setContent(section));
  }
  return container;
}

export function winnersReply(input: { results: HubResult[]; active: ActiveHubGame[]; quiz: HubQuizState; now: Date }): ContainerBuilder {
  const lines = groupPodiums(settledResults(input.results, input.active, input.now)).slice(0, WINNERS_SHOWN).map(winnerLine);
  const midday = lines.length
    ? ['### 🍽️ Jeux du midi', ...lines].join('\n')
    : '### 🍽️ Jeux du midi\n-# Aucun gagnant récent pour l’instant.';

  const quiz = revealedQuiz(input.quiz, input.now);
  const quizWinners = quiz
    ? quiz.questions.filter(q => quiz.firstCorrect[q.id]).map(q => `${q.theme ?? 'Quiz'} · ⚡ <@${quiz.firstCorrect[q.id]}>`)
    : [];
  const quizSection = quiz
    ? [`### ❓ Dernier quiz révélé · <t:${unix(quiz.revealedAt)}:d>`, ...(quizWinners.length ? quizWinners : ['-# Personne n’a trouvé la bonne réponse.'])].join('\n')
    : '';

  const running = input.active.map(game => HUB_GAME_LABELS[game.game]);
  if (input.quiz.running) running.push('❓ Quiz du jour');
  const pending = running.length ? `⏳ En cours : ${running.join(', ')} — résultats après la révélation.` : '';

  return card('## 🏆 Gagnants récents', [midday, quizSection, pending]);
}

export function quizAnswersReply(input: { quiz: HubQuizState; now: Date }): ContainerBuilder {
  const quiz = revealedQuiz(input.quiz, input.now);
  const running = input.quiz.running ? `⏳ Le quiz du jour est en cours : ses réponses arrivent à ${input.quiz.revealHour}h.` : '';
  if (!quiz) {
    return card('## ❓ Réponses du quiz', ['Aucun quiz révélé pour l’instant.', running]);
  }
  const questions = quiz.questions.map(q => {
    const lines = [`**${q.theme ?? 'Quiz'}${q.subtheme ? ` — ${q.subtheme}` : ''}**`, q.question, `✅ **${q.choices[q.answer] ?? '?'}**`];
    if (q.explanation) lines.push(`> 💡 ${truncate(q.explanation, EXPLANATION_MAX)}`);
    return lines.join('\n');
  });
  const reply = card(`## ❓ Réponses du quiz\n-# Quiz révélé <t:${unix(quiz.revealedAt)}:R>`, [...questions, running]);
  const sessionId = quiz.sessionId;
  if (sessionId) {
    reply.addActionRowComponents(
      new ActionRowBuilder<ButtonBuilder>().addComponents(
        quiz.questions.slice(0, 5).map((q, questionIndex) =>
          quizReportButton({ sessionId, questionIndex }, quiz.questions.length > 1 ? `Signaler · ${q.theme ?? `Question ${questionIndex + 1}`}` : 'Signaler'),
        ),
      ),
    );
  }
  return reply;
}

export function faqSections(quiz: { postHour: number; revealHour: number }): string[] {
  return [
    '**🧩 Énigme**\nCharade, suite logique, anagramme… Réponds en secret avec le bouton, 3 essais. Les 3 premiers montent sur le podium, un indice tombe dans l’après-midi.',
    '**🎯 Bingo**\nÉcris un nombre entre 1 et 100 dans le salon ou passe par le bouton du tableau. Jamais deux essais d’affilée, et un temps de recharge après chaque coup valide : une saisie refusée ne coûte rien. Les numéros bonus rapportent des packs, le nombre mystère rafle le gros lot.',
    '**💰 Juste Prix**\nÉcris **un** nombre, tu peux le changer jusqu’à la révélation. Le plus proche gagne, le nombre exact fait sauter la banque.',
    '**🏔️ L’Avalanche**\nPrends ta position sur la montagne pendant les inscriptions, puis l’avalanche emporte les grimpeurs un par un. Le dernier debout gagne tout.',
    `**❓ Quiz du jour** · ${quiz.postHour}h\nChoisis ton thème et réponds à ta question. Bonnes réponses et récap à ${quiz.revealHour}h, enchaîne les bonnes réponses pour des expéditions bonus.`,
    '🔔 Pour être pingé au lancement d’un jeu, utilise le bouton « 🔔 Notifications » du panneau.',
    '-# Un jeu du midi par jour, horaires dans le programme du panneau. Le salon est vidé chaque nuit à minuit, le panneau reste.',
  ];
}

export function faqReply(quiz: { postHour: number; revealHour: number }): ContainerBuilder {
  return card('## 📖 FAQ / Règles des jeux', faqSections(quiz));
}
