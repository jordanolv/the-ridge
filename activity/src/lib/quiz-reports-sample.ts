import type {
  QuizQuestionModerationView,
  QuizReportActionResult,
  QuizReportGroupView,
  QuizReportsAdminView,
} from '../../../src/features/quiz/quiz-reports.types';
import type { AdminMethod } from './admin-sections-api';

const question = (values: Partial<QuizQuestionModerationView> & Pick<QuizQuestionModerationView, 'questionId' | 'question' | 'choices'>): QuizQuestionModerationView => ({
  theme: null,
  subtheme: null,
  answer: 0,
  votes: null,
  disabled: false,
  corrected: false,
  openReports: 0,
  ...values,
});

const capitalQuestion = question({
  questionId: 'bank:geo-capitale-australie',
  theme: '🌍 Géographie',
  subtheme: 'Capitales du monde',
  question: 'Quelle est la capitale de l’Australie ?',
  choices: ['Sydney', 'Canberra', 'Melbourne', 'Perth'],
  answer: 0,
  votes: [3, 7, 1, 0],
  openReports: 3,
});

const reported: QuizReportGroupView = {
  ...capitalQuestion,
  reportCount: 3,
  reports: [
    { reporterId: '1', reporterName: 'Ada', reason: 'La capitale est Canberra, pas Sydney.', dateKey: '2026-12-21', createdAt: '2026-12-21T12:31:00.000Z' },
    { reporterId: '2', reporterName: 'Bastien le grimpeur au pseudo très long', reason: 'Réponse fausse, vérifiable sur Wikipédia : Canberra est la capitale fédérale depuis 1913.', dateKey: '2026-12-21', createdAt: '2026-12-21T12:20:00.000Z' },
    { reporterId: '3', reporterName: 'Cléo', reason: null, dateKey: '2026-12-21', createdAt: '2026-12-21T12:12:00.000Z' },
  ],
  sessions: ['2026-12-21'],
};

const ambiguous: QuizReportGroupView = {
  ...question({
    questionId: 'altitude:Mont_Blanc',
    theme: '🏔️ Montagne',
    subtheme: 'Altitude',
    question: 'Quelle est l’altitude du sommet **Mont Blanc** (🇫🇷 France · 🇮🇹 Italie) ?',
    choices: ['4 806 m', '4 634 m', '4 545 m', '4 478 m'],
    votes: null,
    openReports: 1,
  }),
  reportCount: 1,
  reports: [{ reporterId: '4', reporterName: 'Dorian', reason: 'L’altitude change selon les relevés.', dateKey: '2026-12-18', createdAt: '2026-12-18T14:02:00.000Z' }],
  sessions: ['2026-12-18'],
};

function initialState(): QuizReportsAdminView {
  return {
    openCount: 4,
    groups: [reported, ambiguous],
    sessions: [
      {
        sessionId: '2026-12-21-a1b2c3',
        dateKey: '2026-12-21',
        active: true,
        questions: [
          question({ questionId: 'photo:Cervin', theme: '🏔️ Montagne', subtheme: 'Photo mystère', question: 'Quelle est cette montagne ?', choices: ['Cervin', 'Eiger', 'Mont Rose', 'Dent Blanche'], votes: [6, 2, 1, 0] }),
          capitalQuestion,
          question({ questionId: 'bank:cinema-oscar', theme: '🎬 Cinéma & Séries', subtheme: 'Oscars', question: 'Quel film a remporté l’Oscar du meilleur film en 1998 ?', choices: ['Titanic', 'Will Hunting', 'Pour le pire et pour le meilleur', 'L.A. Confidential'], votes: [4, 0, 1, 0] }),
        ],
      },
    ],
  };
}

let state = initialState();

function act(questionId: string, action: QuizReportActionResult['action'], change: (q: QuizQuestionModerationView) => QuizQuestionModerationView): QuizReportActionResult {
  const closed = state.groups.find(group => group.questionId === questionId)?.reportCount ?? 0;
  state = {
    openCount: state.openCount - closed,
    groups: state.groups.filter(group => group.questionId !== questionId),
    sessions: state.sessions.map(session => ({
      ...session,
      questions: session.questions.map(q => (q.questionId === questionId ? { ...change(q), openReports: 0 } : q)),
    })),
  };
  return {
    action,
    closed,
    catchUp: action === 'corrected' ? { participants: 7, credited: 7, streaksRestored: 5, alreadyCredited: 0, failed: 0 } : null,
    view: structuredClone(state),
  };
}

export function previewQuizReportsCall(method: AdminMethod, path: string, body: Record<string, unknown>): unknown | undefined {
  if (method === 'GET' && path === '/quiz-reports') return structuredClone(state);
  const match = /^\/quiz-reports\/([^/]+)\/(correct|disable|ignore)$/.exec(path);
  if (method !== 'POST' || !match) return undefined;
  const questionId = decodeURIComponent(match[1]!);
  if (match[2] === 'correct') {
    return act(questionId, 'corrected', q => ({ ...q, answer: Math.max(0, q.choices.indexOf(String(body.choice))), corrected: true }));
  }
  if (match[2] === 'disable') return act(questionId, 'disabled', q => ({ ...q, disabled: true }));
  return act(questionId, 'ignored', q => q);
}
