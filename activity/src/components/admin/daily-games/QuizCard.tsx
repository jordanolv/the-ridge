import { Eye, HelpCircle, Power, RefreshCw, Rocket } from 'lucide-react';
import { useState } from 'react';
import type { AdminQuizView } from '../../../../../src/web/admin/admin-parity.types';
import { errorText, type AdminApi } from '../../../lib/admin-sections-api';
import { Card, CardTitle } from '../../ui';
import { ActionButton, StatusPill, type NoticeTone } from '../shared/AdminControls';
import type { ConfirmState } from '../shared/AdminDialogs';

export function QuizCard({
  api,
  quiz,
  enabled,
  onReload,
  notify,
  onConfirm,
}: {
  api: AdminApi;
  quiz: AdminQuizView;
  enabled: boolean;
  onReload: () => Promise<void>;
  notify: (tone: NoticeTone, text: string) => void;
  onConfirm: (state: ConfirmState) => void;
}) {
  const [busy, setBusy] = useState<'toggle' | 'repost' | 'reveal' | null>(null);

  const toggle = async () => {
    setBusy('toggle');
    try {
      await api.saveFeatureConfig('quiz', { enabled: !enabled });
      await onReload();
      notify('success', !enabled ? 'Quiz du jour activé.' : 'Quiz du jour désactivé.');
    } catch (error) {
      notify('error', errorText(error));
    } finally {
      setBusy(null);
    }
  };

  const requestRepost = () => {
    onConfirm({
      title: quiz.active ? 'Relancer la question du jour ?' : 'Lancer la question du jour maintenant ?',
      message: quiz.active
        ? 'Le message actuel sera supprimé et les réponses en cours seront annulées.'
        : 'Une nouvelle question du jour sera publiée immédiatement.',
      confirmLabel: quiz.active ? 'Relancer' : 'Lancer maintenant',
      tone: quiz.active ? 'danger' : 'success',
      onConfirm: async () => {
        setBusy('repost');
        try {
          await api.repostQuiz();
          await onReload();
          notify('success', 'Nouvelle question lancée.');
        } catch (error) {
          notify('error', errorText(error));
        } finally {
          setBusy(null);
        }
      },
    });
  };

  const requestReveal = () => {
    onConfirm({
      title: 'Révéler le récap maintenant ?',
      message: 'Les réponses seront closes et le récapitulatif du quiz sera publié immédiatement.',
      confirmLabel: 'Révéler maintenant',
      tone: 'primary',
      onConfirm: async () => {
        setBusy('reveal');
        try {
          await api.revealQuiz();
          await onReload();
          notify('success', 'Récap publié.');
        } catch (error) {
          notify('error', errorText(error));
        } finally {
          setBusy(null);
        }
      },
    });
  };

  return (
    <Card delay={40}>
      <CardTitle
        icon={<HelpCircle size={16} />}
        aside={
          <div className="flex flex-wrap items-center gap-2">
            <StatusPill tone={enabled ? 'ok' : 'off'}>{enabled ? 'Activé' : 'Désactivé'}</StatusPill>
            <ActionButton variant="ghost" size="sm" busy={busy === 'toggle'} disabled={busy !== null} icon={<Power size={13} />} onClick={() => void toggle()}>
              {enabled ? 'Désactiver' : 'Activer'}
            </ActionButton>
          </div>
        }
      >
        Question du jour (Quiz)
      </CardTitle>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-white/65">
          {quiz.active
            ? `${quiz.participants} participant(s) · ${quiz.answered} réponse(s) · récap à 22h`
            : 'Aucune question active — la prochaine part à 13h.'}
        </p>
        <div className="flex flex-wrap gap-2">
          {quiz.active && (
            <ActionButton variant="ghost" size="sm" busy={busy === 'reveal'} disabled={busy !== null} icon={<Eye size={14} />} onClick={requestReveal}>
              Révéler maintenant
            </ActionButton>
          )}
          <ActionButton
            variant={quiz.active ? 'danger' : 'success'}
            size="sm"
            busy={busy === 'repost'}
            disabled={busy !== null}
            icon={quiz.active ? <RefreshCw size={14} /> : <Rocket size={14} />}
            onClick={requestRepost}
          >
            {quiz.active ? 'Relancer' : 'Lancer maintenant'}
          </ActionButton>
        </div>
      </div>

      {quiz.questions.length > 0 && (
        <div className="mt-4 flex flex-col divide-y divide-white/[0.08] rounded-xl border border-white/10 bg-white/[0.02]">
          {quiz.questions.map((item) => (
            <div key={item.id} className="p-3.5">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <strong className="text-sm text-white">{item.theme}</strong>
                {item.subtheme && <span className="text-xs text-white/50">{item.subtheme}</span>}
                {item.image && <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-white/65">Image incluse</span>}
              </div>
              <p className="mt-1 text-sm text-white/85">{item.question}</p>
              <p className="mt-1.5 text-xs font-medium text-emerald-300">Réponse : {item.choices[item.answer] ?? '—'}</p>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/55">
                <span>{item.picks} choix</span>
                <span>{item.answered} réponses</span>
                <span>{item.correct} bonnes</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
