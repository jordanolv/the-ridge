import type { ResultGame } from '../../../../../../arcade/results/models/game-result.model';
import { card } from '../components/card';
import { MUTED, SHRINK_TO_FIT, SOFT, titledPanel, type Child } from '../components/panel';
import { meter } from '../components/progress-bar';
import { RADIUS_2026 } from '../geometry';
import { defineTabLook } from '../look';
import { box, text, type CardNode } from '../../../engine/elements';
import { formatDate, formatNumber } from '../../../engine/format';
import type { Rect } from '../../../engine/geometry';
import type { ThemeStyle } from '../../../engine/themes';
import { DUELS, PANELS, percent, SERVER_GAMES, type GamesData, type Score } from '../../../tabs/games.tab';

const LAYOUT = { id: 'jeux', panels: [...PANELS.duels, ...PANELS.servers, PANELS.quiz, PANELS.record], radius: RADIUS_2026 };

function headline(value: string, label: string): CardNode {
  return box(
    { alignItems: 'baseline', gap: 10 },
    text({ fontSize: 46, fontWeight: 900, color: 'white', ...SHRINK_TO_FIT }, value),
    text({ fontSize: 18, color: MUTED }, label),
  );
}

function detail(label: string, value: string): CardNode {
  return box(
    { justifyContent: 'space-between', fontSize: 17 },
    text({ color: MUTED }, label),
    text({ color: SOFT, fontWeight: 700 }, value),
  );
}

function duelPanel(r: Rect, theme: ThemeStyle, title: string, s: Score): CardNode {
  const played = s.wins + s.losses;
  return titledPanel(
    r,
    theme,
    title,
    headline(formatNumber(s.wins), s.wins > 1 ? 'victoires' : 'victoire'),
    box(
      { flexDirection: 'column', gap: 8, marginTop: 'auto' },
      box({ alignItems: 'center', gap: 12 }, meter(played > 0 ? s.wins / played : 0, theme.accent), text({ fontSize: 17, fontWeight: 700, color: SOFT }, `${percent(s.wins, played)} %`)),
      detail('Défaites', formatNumber(s.losses)),
    ),
  );
}

function serverGamePanel(r: Rect, theme: ThemeStyle, game: (typeof SERVER_GAMES)[number], s: GamesData['servers'][ResultGame]): Child {
  return titledPanel(
    r,
    theme,
    game.title,
    headline(formatNumber(s.wins), game.wins),
    box(
      { flexDirection: 'column', gap: 6, marginTop: 'auto' },
      detail(game.attempts[0].toUpperCase() + game.attempts.slice(1), formatNumber(s.attempts)),
      detail('Dernière victoire', s.lastWin ? formatDate(s.lastWin) : '—'),
    ),
  );
}

export const gamesLook2026 = defineTabLook<GamesData>({
  layout: LAYOUT,

  build(data, theme) {
    const { style } = theme;
    const { quiz } = data;
    const duelWins = DUELS.reduce((total, d) => total + data.duels[d.key].wins, 0);
    const serverWins = SERVER_GAMES.reduce((total, g) => total + data.servers[g.key].wins, 0);
    const favourite = [...DUELS.map(d => ({ title: d.title, wins: data.duels[d.key].wins })), ...SERVER_GAMES.map(g => ({ title: g.title, wins: data.servers[g.key].wins }))]
      .sort((a, b) => b.wins - a.wins)[0];
    const bestDuel = DUELS.map(d => ({ title: d.title, ...data.duels[d.key] }))
      .filter(d => d.wins + d.losses > 0)
      .sort((a, b) => b.wins / (b.wins + b.losses) - a.wins / (a.wins + a.losses))[0];

    return card(
      theme,
      LAYOUT,
      ...DUELS.map((duel, i) => duelPanel(PANELS.duels[i], style, duel.title, data.duels[duel.key])),
      ...SERVER_GAMES.map((game, i) => serverGamePanel(PANELS.servers[i], style, game, data.servers[game.key])),

      titledPanel(
        PANELS.quiz,
        style,
        '🧠 Quiz',
        box(
          { flexDirection: 'column', justifyContent: 'space-around', flexGrow: 1 },
          headline(formatNumber(quiz.correct), quiz.correct > 1 ? 'bonnes réponses' : 'bonne réponse'),
          box({ alignItems: 'center', gap: 12 }, meter(quiz.answered > 0 ? quiz.correct / quiz.answered : 0, style.accent, 14), text({ fontSize: 18, fontWeight: 700, color: SOFT }, `${percent(quiz.correct, quiz.answered)} % de réussite`)),
          detail('Questions répondues', formatNumber(quiz.answered)),
          detail('Bonnes réponses cette semaine', formatNumber(quiz.weekly)),
          detail('Série en cours', formatNumber(quiz.streak)),
          detail('Meilleure série', formatNumber(quiz.bestStreak)),
        ),
      ),

      titledPanel(
        PANELS.record,
        style,
        '🏅 Palmarès',
        box(
          { flexDirection: 'column', justifyContent: 'space-around', flexGrow: 1 },
          headline(formatNumber(duelWins + serverWins), duelWins + serverWins > 1 ? 'victoires' : 'victoire'),
          detail('⚔️ En duel', formatNumber(duelWins)),
          detail('🎯 Aux jeux du serveur', formatNumber(serverWins)),
          detail('Jeu fétiche', favourite.wins > 0 ? favourite.title : '—'),
          detail('Meilleur taux en duel', bestDuel ? `${bestDuel.title} · ${percent(bestDuel.wins, bestDuel.wins + bestDuel.losses)} %` : '—'),
        ),
      ),
    );
  },
});
