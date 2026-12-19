import { Globe2 } from 'lucide-react';
import type { QuizCard as Quiz } from '../../../../src/features/activity/games.types';
import { plural, timeUntil } from '../../lib/format';
import type { Session } from '../../lib/session';
import { Badge, Card } from '../ui';
import { DiscordLinkButton } from './DiscordLinkButton';

export function QuizCard({ quiz, session, delay }: { quiz: Quiz; session: Session; delay: number }) {
  const mine = quiz.me.answered
    ? `Ta réponse est enregistrée${quiz.me.theme ? ` (${quiz.me.theme})` : ''} : verdict au récap.`
    : quiz.me.theme
      ? `Thème « ${quiz.me.theme} » choisi : ta question t’attend dans Discord.`
      : 'Choisis un thème dans Discord : le premier clic est verrouillé, une question par jour.';

  return (
    <Card delay={delay} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-white/60">
          <Globe2 size={16} className="shrink-0" />
          Question du jour
        </h2>
        {quiz.live && quiz.endsAt && <Badge className="whitespace-nowrap text-sky-100">Récap {timeUntil(quiz.endsAt)}</Badge>}
      </div>
      {quiz.live ? (
        <>
          <ul className="flex flex-wrap gap-2 text-sm">
            {quiz.themes.map(theme => (
              <li key={theme.name} className={`rounded-full px-3 py-1 ${theme.name === quiz.me.theme ? 'bg-glow-cyan/20 text-cyan-50' : 'bg-white/[0.05]'}`}>
                {theme.name} <span className="text-white/50">· {theme.players}</span>
              </li>
            ))}
          </ul>
          <p className="text-sm text-white/70">{mine}</p>
          <p className="text-xs text-white/45">{plural(quiz.answers, 'réponse')} enregistrée{quiz.answers > 1 ? 's' : ''}. La question et sa réponse restent dans Discord.</p>
        </>
      ) : (
        <p className="text-sm text-white/55">Pas de question en cours : la prochaine tombe dans le fil du quiz.</p>
      )}
      <DiscordLinkButton session={session} link={quiz.thread} className="w-full sm:w-auto sm:self-start" />
    </Card>
  );
}
