import { Home, RotateCcw, Send, Trophy } from 'lucide-react';
import type { AscensionFinishResult, AscensionRejection } from '../../../../../src/features/ascension/ascension.types';
import type { Climber } from '../../../../../src/features/ascension/game/climber';
import type { AscensionCourse } from '../../../../../src/features/ascension/game/courses';
import { levelFor } from '../../../../../src/features/ascension/game/level';
import { formatRunTime, stepsToMs } from '../../../../../src/features/ascension/game/run-time';
import { metersClimbed } from '../../../../../src/features/ascension/game/world';
import { formatNumber } from '../../../lib/format';
import { MenuButton } from '../screens/ui';

const REJECTIONS: Record<AscensionRejection, string> = {
  'unknown-run': 'Cette ascension a expiré ou a été relancée ailleurs : elle n’est pas classée.',
  'invalid-run': 'L’enregistrement de ta course est illisible ou dépasse 30 minutes.',
  'summit-not-reached': 'Le serveur a rejoué ta course sans atteindre le sommet : elle n’est pas classée.',
  'clock-mismatch': 'Ta course dure plus longtemps que le temps réellement écoulé.',
};

interface ResultPanelProps {
  phase: 'submitting' | 'result' | 'error';
  result: AscensionFinishResult | null;
  course: AscensionCourse;
  climber: Climber;
  rawMs: number;
  onRetry: () => void;
  onResend: () => void;
  onLeaderboard: () => void;
  onMenu: () => void;
}

export function ResultPanel({ phase, result, course, climber, rawMs, onRetry, onResend, onLeaderboard, onMenu }: ResultPanelProps) {
  const summit = course.baseAltitude + metersClimbed(levelFor(course).height);
  const ok = result?.ok ? result : null;
  const { bestCombo, slips } = climber;
  const bonusMs = stepsToMs(climber.bonusSteps);
  const penaltyMs = stepsToMs(climber.penaltySteps);
  return (
    <div data-testid="ascension-result" className="absolute inset-0 z-30 grid place-items-center bg-gradient-to-b from-night-950/10 via-night-950/40 to-night-950/80 p-5 md:justify-items-end md:bg-gradient-to-r md:from-transparent md:via-night-950/20 md:to-night-950/75 md:px-16">
      <div className="glass-blur animate-rise w-full max-w-sm p-6 text-center">
        <p className="text-xs font-bold uppercase tracking-[0.3em] text-glow-cyan">Sommet atteint</p>
        <h2 className="mt-1 text-2xl font-black">{course.name}</h2>
        <p className="text-sm text-white/60">{formatNumber(summit)} m</p>

        {phase === 'submitting' && <p className="mt-6 text-sm font-semibold text-white/70">Le serveur rejoue ton ascension…</p>}
        {phase === 'error' && <p className="mt-6 text-sm font-semibold text-rose-200">Connexion perdue : ton temps n’a pas encore été envoyé. Ta course est gardée, renvoie-la.</p>}
        {phase === 'result' && result && !result.ok && <p className="mt-6 text-sm font-semibold text-rose-200">{REJECTIONS[result.reason]}</p>}
        {ok && (
          <>
            <p data-testid="ascension-final-time" className="mt-5 font-mono text-5xl font-black tabular-nums">
              {formatRunTime(ok.timeMs)}
            </p>
            {(bonusMs > 0 || penaltyMs > 0) && (
              <p data-testid="ascension-bonus-detail" className="mt-1 font-mono text-xs text-white/60">
                chrono {formatRunTime(rawMs)}
                {bonusMs > 0 && <span className="text-amber-200"> − combo {seconds(bonusMs)} s</span>}
                {penaltyMs > 0 && <span className="text-rose-300"> + glissades {seconds(penaltyMs)} s</span>}
              </p>
            )}
            {ok.improved ? (
              <p className="mt-2 inline-block rounded-full bg-amber-300/15 px-3 py-1 text-sm font-black text-amber-200">Nouveau record !</p>
            ) : (
              <p className="mt-2 text-sm text-white/60">Record : {formatRunTime(ok.bestMs)}</p>
            )}
            <div className="mt-5 grid grid-cols-3 gap-2 text-center">
              <Stat label="Rang" value={`${ok.rank}${ok.rank === 1 ? 'er' : 'e'}`} sub={`sur ${ok.players}`} />
              <Stat label="Combo max" value={`×${bestCombo}`} sub={bonusMs > 0 ? `−${seconds(bonusMs)} s` : 'sans palier'} />
              <Stat label="Glissades" value={String(slips)} sub={slips === 0 ? 'sans faute' : `+${seconds(penaltyMs)} s`} />
            </div>
          </>
        )}
        <div className="mt-6 flex flex-col gap-2">
          {phase === 'error' && (
            <MenuButton primary autoFocus testId="ascension-resend" icon={<Send size={18} />} onClick={onResend}>
              Renvoyer
            </MenuButton>
          )}
          <MenuButton primary={phase !== 'error'} autoFocus={phase !== 'error'} icon={<RotateCcw size={18} />} onClick={onRetry}>
            Rejouer
          </MenuButton>
          <MenuButton icon={<Trophy size={18} />} onClick={onLeaderboard}>
            Classement
          </MenuButton>
          <MenuButton icon={<Home size={18} />} onClick={onMenu}>
            Menu
          </MenuButton>
        </div>
      </div>
    </div>
  );
}

const seconds = (ms: number) => (ms / 1000).toFixed(2);

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.04] px-2 py-2">
      <p className="text-[10px] font-bold uppercase tracking-wider text-white/50">{label}</p>
      <p className="text-lg font-black tabular-nums">{value}</p>
      <p className="text-[10px] text-white/45">{sub}</p>
    </div>
  );
}
