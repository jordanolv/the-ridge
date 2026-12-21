import { Ban, Check, EyeOff, PencilLine } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type {
  QuizCatchUpSummary,
  QuizQuestionModerationView,
  QuizReportActionResult,
  QuizReportGroupView,
  QuizReportsAdminView,
} from '../../../../../src/features/quiz/quiz-reports.types';
import { errorText, type AdminApi } from '../../../lib/admin-sections-api';
import { Card, CardTitle } from '../../ui';
import { ActionButton, CheckRow, Select, StatusPill, type NoticeTone } from '../shared/AdminControls';
import type { ConfirmState } from '../shared/AdminDialogs';

const LETTERS = ['A', 'B', 'C', 'D', 'E'];

const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`;
const plainText = (text: string) => text.replace(/\*\*/g, '');

function catchUpText(summary: QuizCatchUpSummary): string {
  if (!summary.participants) return 'Aucun joueur de la session n’avait choisi cette réponse.';
  const parts = [`${plural(summary.credited, 'joueur')} crédité${summary.credited > 1 ? 's' : ''}`, `${plural(summary.streaksRestored, 'série')} 🔥 restaurée${summary.streaksRestored > 1 ? 's' : ''}`];
  if (summary.alreadyCredited) parts.push(`${summary.alreadyCredited} déjà crédité${summary.alreadyCredited > 1 ? 's' : ''}`);
  return parts.join(' · ');
}

function resultText(result: QuizReportActionResult): string {
  if (result.action === 'disabled') return `Question désactivée, elle ne sera plus tirée.${result.closed ? ` ${plural(result.closed, 'signalement')} clos.` : ''}`;
  if (result.action === 'ignored') return `${plural(result.closed, 'signalement')} ignoré${result.closed > 1 ? 's' : ''}.`;
  return `Bonne réponse corrigée.${result.catchUp ? ` Rattrapage : ${catchUpText(result.catchUp)}.` : ''}`;
}

type Busy = 'correct' | 'disable' | 'ignore' | null;

interface ModerationActions {
  onCorrect: (choice: string, catchUp: boolean) => Promise<void>;
  onDisable: () => void;
  onIgnore?: () => Promise<void>;
  busy: Busy;
  locked: boolean;
}

function ChoiceList({ item }: { item: QuizQuestionModerationView }) {
  return (
    <ul className="mt-2.5 flex flex-col gap-1.5">
      {item.choices.map((choice, index) => {
        const correct = index === item.answer;
        const votes = item.votes?.[index];
        return (
          <li
            key={`${index}-${choice}`}
            className={`flex min-w-0 items-start gap-2.5 rounded-lg border px-2.5 py-2 text-sm ${correct ? 'border-emerald-400/35 bg-emerald-400/10 text-emerald-50' : 'border-white/10 bg-white/[0.03] text-white/80'}`}
          >
            <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-md text-[11px] font-bold ${correct ? 'bg-emerald-400/30 text-emerald-100' : 'bg-white/10 text-white/70'}`}>
              {LETTERS[index]}
            </span>
            <span className="min-w-0 flex-1 break-words">{choice}</span>
            <span className="flex shrink-0 flex-col items-end gap-0.5 text-right text-[11px] leading-tight">
              {correct && <span className="inline-flex items-center gap-1 font-semibold text-emerald-300"><Check size={12} /> Bonne réponse</span>}
              {votes !== undefined && <span className="text-white/50">{plural(votes, 'joueur')}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function CorrectForm({ item, actions, onCancel }: { item: QuizQuestionModerationView; actions: ModerationActions; onCancel: () => void }) {
  const firstOther = item.choices.findIndex((_, index) => index !== item.answer);
  const [choice, setChoice] = useState(Math.max(0, firstOther));
  const hasVoters = (index: number) => (item.votes?.[index] ?? 0) > 0;
  const [catchUp, setCatchUp] = useState(hasVoters(Math.max(0, firstOther)));

  const pick = (index: number) => {
    setChoice(index);
    setCatchUp(hasVoters(index));
  };

  return (
    <div className="mt-3 flex flex-col gap-3 rounded-lg border border-glow-violet/30 bg-glow-violet/[0.06] p-3">
      <label className="flex flex-col gap-1.5 text-xs font-semibold text-white/70">
        Nouvelle bonne réponse
        <Select value={choice} onChange={event => pick(Number(event.target.value))}>
          {item.choices.map((text, index) => (
            <option key={`${index}-${text}`} value={index}>
              {LETTERS[index]} — {text}
              {index === item.answer ? ' (actuelle)' : ''}
            </option>
          ))}
        </Select>
      </label>
      <CheckRow checked={catchUp} onChange={setCatchUp}>
        Rattraper les joueurs concernés (récompense + série 🔥)
        <span className="block text-xs text-white/50">
          {item.votes === null
            ? 'Aucune réponse enregistrée pour cette session : personne à rattraper.'
            : `${plural(item.votes[choice] ?? 0, 'joueur')} avai${(item.votes[choice] ?? 0) > 1 ? 'ent' : 't'} choisi cette option. Les gains déjà versés ne sont jamais retirés.`}
        </span>
      </CheckRow>
      <div className="flex flex-wrap justify-end gap-2">
        <ActionButton variant="ghost" size="sm" disabled={actions.busy !== null} onClick={onCancel}>
          Annuler
        </ActionButton>
        <ActionButton
          variant="success"
          size="sm"
          busy={actions.busy === 'correct'}
          disabled={actions.locked || (choice === item.answer && !catchUp)}
          icon={<Check size={13} />}
          onClick={() => void actions.onCorrect(item.choices[choice]!, catchUp)}
        >
          Valider la correction
        </ActionButton>
      </div>
    </div>
  );
}

function QuestionModeration({ item, actions, children }: { item: QuizQuestionModerationView; actions: ModerationActions; children?: ReactNode }) {
  const [editing, setEditing] = useState(false);
  return (
    <div className="min-w-0 p-3.5">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <strong className="text-sm text-white">{item.theme ?? 'Quiz'}</strong>
        {item.subtheme && <span className="text-xs text-white/50">{item.subtheme}</span>}
        {item.disabled && <StatusPill tone="off">Désactivée</StatusPill>}
        {item.corrected && <StatusPill tone="info">Réponse corrigée</StatusPill>}
        {item.openReports > 0 && <StatusPill tone="warn">{plural(item.openReports, 'signalement')}</StatusPill>}
      </div>
      <p className="mt-1.5 break-words text-sm text-white/90">{plainText(item.question)}</p>
      <ChoiceList item={item} />
      {children}
      {editing ? (
        <CorrectForm item={item} actions={actions} onCancel={() => setEditing(false)} />
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <ActionButton variant="primary" size="sm" disabled={actions.locked} icon={<PencilLine size={13} />} onClick={() => setEditing(true)}>
            Corriger la bonne réponse
          </ActionButton>
          {!item.disabled && (
            <ActionButton variant="danger" size="sm" busy={actions.busy === 'disable'} disabled={actions.locked} icon={<Ban size={13} />} onClick={actions.onDisable}>
              Désactiver
            </ActionButton>
          )}
          {actions.onIgnore && (
            <ActionButton variant="ghost" size="sm" busy={actions.busy === 'ignore'} disabled={actions.locked} icon={<EyeOff size={13} />} onClick={() => void actions.onIgnore?.()}>
              Ignorer
            </ActionButton>
          )}
        </div>
      )}
    </div>
  );
}

function ReportList({ group }: { group: QuizReportGroupView }) {
  return (
    <div className="mt-3 rounded-lg border border-amber-300/20 bg-amber-300/[0.05] p-2.5">
      <p className="text-xs font-semibold text-amber-100/90">
        {plural(group.reportCount, 'signalement')} · quiz du {group.sessions.join(', ')}
      </p>
      <ul className="mt-1.5 flex flex-col gap-1.5">
        {group.reports.map(report => (
          <li key={`${report.reporterId}-${report.createdAt}`} className="min-w-0 break-words text-xs text-white/75">
            <span className="font-semibold text-white/90">{report.reporterName}</span>
            {' — '}
            {report.reason ? `« ${report.reason} »` : <span className="italic text-white/45">sans motif</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function QuizReportsCard({
  api,
  view,
  onChange,
  notify,
  onConfirm,
}: {
  api: AdminApi;
  view: QuizReportsAdminView;
  onChange: (view: QuizReportsAdminView) => void;
  notify: (tone: NoticeTone, text: string) => void;
  onConfirm: (state: ConfirmState) => void;
}) {
  const [busy, setBusy] = useState<{ key: string; action: Exclude<Busy, null> } | null>(null);
  const [lastResult, setLastResult] = useState<string | null>(null);

  const run = async (key: string, action: Exclude<Busy, null>, call: () => Promise<QuizReportActionResult>) => {
    setBusy({ key, action });
    try {
      const result = await call();
      onChange(result.view);
      const text = resultText(result);
      setLastResult(text);
      notify('success', text);
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const actionsFor = (item: QuizQuestionModerationView, key: string, sessionId?: string, withIgnore = false): ModerationActions => ({
    busy: busy?.key === key ? busy.action : null,
    locked: busy !== null,
    onCorrect: (choice, catchUp) => run(key, 'correct', () => api.correctQuizQuestion(item.questionId, { choice, catchUp, sessionId })),
    onDisable: () =>
      onConfirm({
        title: 'Désactiver cette question ?',
        message: 'Elle ne sera plus jamais tirée au quiz et ses signalements ouverts seront clos. Les scores ne changent pas.',
        confirmLabel: 'Désactiver',
        tone: 'danger',
        onConfirm: () => run(key, 'disable', () => api.disableQuizQuestion(item.questionId, sessionId)),
      }),
    onIgnore: withIgnore ? () => run(key, 'ignore', () => api.ignoreQuizReports(item.questionId)) : undefined,
  });

  return (
    <Card delay={60}>
      <CardTitle
        aside={<StatusPill tone={view.openCount ? 'warn' : 'ok'}>{view.openCount ? `${view.openCount} ouvert${view.openCount > 1 ? 's' : ''}` : 'Aucun'}</StatusPill>}
      >
        🚩 Signalements de questions Quiz
      </CardTitle>

      {lastResult && <p className="mb-3 break-words rounded-lg border border-emerald-400/25 bg-emerald-400/[0.08] px-3 py-2 text-xs text-emerald-100">{lastResult}</p>}

      {view.groups.length === 0 ? (
        <p className="text-sm text-white/60">Aucun signalement ouvert. Les joueurs signalent une question avec le bouton 🚩 après leur réponse ou dans « Réponses du quiz ».</p>
      ) : (
        <div className="flex flex-col divide-y divide-white/[0.08] rounded-xl border border-white/10 bg-white/[0.02]">
          {view.groups.map(group => (
            <QuestionModeration key={group.questionId} item={group} actions={actionsFor(group, `report:${group.questionId}`, undefined, true)}>
              <ReportList group={group} />
            </QuestionModeration>
          ))}
        </div>
      )}

      {view.sessions.length > 0 && (
        <details className="group mt-4 rounded-xl border border-white/10 bg-white/[0.02]">
          <summary className="cursor-pointer select-none px-3.5 py-2.5 text-sm font-semibold text-white/80 hover:text-white">
            Corriger une question des derniers quiz, sans signalement
          </summary>
          <div className="flex flex-col gap-3 border-t border-white/10 p-2.5">
            {view.sessions.map(session => (
              <div key={session.sessionId} className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 px-1 pb-1.5">
                  <span className="text-xs font-semibold uppercase tracking-wide text-white/55">Quiz du {session.dateKey}</span>
                  {session.active && <StatusPill tone="info">En cours</StatusPill>}
                </div>
                <div className="flex flex-col divide-y divide-white/[0.08] rounded-xl border border-white/10 bg-night-900/40">
                  {session.questions.map(item => (
                    <QuestionModeration
                      key={`${session.sessionId}-${item.questionId}`}
                      item={item}
                      actions={actionsFor(item, `${session.sessionId}:${item.questionId}`, session.sessionId)}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </details>
      )}
    </Card>
  );
}
