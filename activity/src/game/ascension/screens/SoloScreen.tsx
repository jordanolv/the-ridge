import { ArrowUpRight, Mountain } from 'lucide-react';
import type { AscensionCourseSummary } from '../../../../../src/features/ascension/ascension.types';
import { formatRunTime } from '../../../../../src/features/ascension/game/run-time';
import { formatNumber } from '../../../lib/format';
import { DIFFICULTY_COLOR, DIFFICULTY_LABEL, ScreenFrame } from './ui';

const ZONE_STRIP = 'linear-gradient(to top, #2f5d3a 0%, #2f5d3a 24%, #7d8091 24%, #7d8091 56%, #a7c6e0 56%, #a7c6e0 88%, #f4f7ff 88%)';

interface SoloScreenProps {
  courses: AscensionCourseSummary[] | null;
  failed: boolean;
  onRetry: () => void;
  onPick: (courseId: string) => void;
  onBack: () => void;
}

export function SoloScreen({ courses, failed, onRetry, onPick, onBack }: SoloScreenProps) {
  return (
    <ScreenFrame title="Choisis ta montagne" onBack={onBack} testId="ascension-solo">
      {!courses && !failed && <p className="text-white/60">Chargement des voies…</p>}
      {!courses && failed && (
        <p className="text-white/70">
          Impossible de joindre le camp de base.{' '}
          <button onClick={onRetry} className="font-bold text-glow-cyan underline">
            Réessayer
          </button>
        </p>
      )}
      <div className="grid gap-3 md:grid-cols-3">
        {courses?.map((course, i) => (
          <button
            key={course.id}
            data-testid={`course-${course.id}`}
            onClick={() => onPick(course.id)}
            className="glass-blur animate-rise group flex gap-3 p-4 text-left transition hover:-translate-y-0.5 hover:border-white/30"
            style={{ animationDelay: `${i * 70}ms` }}
          >
            <span className="w-2.5 shrink-0 rounded-full" style={{ background: ZONE_STRIP }} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className={`text-xs font-black uppercase tracking-widest ${DIFFICULTY_COLOR[course.difficulty]}`}>{DIFFICULTY_LABEL[course.difficulty]}</span>
              <span className="mt-0.5 text-xl font-black">{course.name}</span>
              <span className="mt-1 text-xs text-white/65">{course.tagline}</span>
              <span className="mt-3 flex items-center gap-1 text-sm font-bold tabular-nums text-white/85">
                <Mountain size={14} />
                {formatNumber(course.baseAltitude)} → {formatNumber(course.summitAltitude)} m
              </span>
              <span className="mt-2 text-xs text-white/60">
                {course.bestMs === null ? (
                  'Pas encore gravie'
                ) : (
                  <>
                    Record <b className="font-mono text-white">{formatRunTime(course.bestMs)}</b> · {course.rank}
                    {course.rank === 1 ? 'er' : 'e'} sur {course.players}
                  </>
                )}
              </span>
              <span className="mt-3 inline-flex items-center gap-1 self-start rounded-lg bg-gradient-to-r from-glow-cyan to-glow-violet px-3 py-1.5 text-xs font-black uppercase tracking-wider text-night-950 transition group-hover:brightness-110">
                Grimper <ArrowUpRight size={14} />
              </span>
            </span>
          </button>
        ))}
      </div>
    </ScreenFrame>
  );
}
