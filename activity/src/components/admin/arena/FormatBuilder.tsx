import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import type { ArenaFormatPreset } from '../../../../../src/features/arena/arena.types';
import { describeFormat, fitFormat, MAX_GROUPS, MAX_PHASES, PHASE_LABELS, SWISS_WINS, TIEBREAK_LABELS, type FormatCheck } from '../../../../../src/features/arena/formats/format.rules';
import { BEST_OFS, PHASE_KINDS, TIEBREAKS, type BestOf, type FormatConfig, type PhaseConfig, type PhaseKind, type Tiebreak } from '../../../../../src/features/arena/formats/format.types';
import { groupSizes, isElimination, plannedStepCount, planFormat } from '../../../../../src/features/arena/formats/phases';
import { ActionButton, CheckRow, Field, Select } from '../shared/AdminControls';

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from + 1) }, (_, index) => from + index);

function defaultPhase(kind: PhaseKind): PhaseConfig {
  switch (kind) {
    case 'groups':
      return { kind, groups: 4, qualifiersPerGroup: 2, legs: 1, bestOf: 3 };
    case 'swiss':
      return { kind, wins: 3, qualifiers: 8, bestOf: 3 };
    case 'league':
      return { kind, legs: 1, qualifiers: 4, bestOf: 3 };
    case 'single-elimination':
      return { kind, bestOf: 3, finalBestOf: 5 };
    case 'double-elimination':
      return { kind, bestOf: 3, grandFinalReset: true };
  }
}

function phaseEntrants(format: FormatConfig, size: number): number[] {
  let entrants = size;
  return format.phases.map(phase => {
    const current = entrants;
    if (phase.kind === 'groups') entrants = phase.groups * phase.qualifiersPerGroup;
    if (phase.kind === 'swiss' || phase.kind === 'league') entrants = phase.qualifiers;
    return current;
  });
}

function NumberSelect<T extends number>({ value, values, label, onChange, testId }: { value: T; values: readonly T[]; label: (value: T) => string; onChange: (value: T) => void; testId?: string }) {
  return (
    <Select value={value} onChange={event => onChange(Number(event.target.value) as T)} data-testid={testId}>
      {values.map(candidate => (
        <option key={candidate} value={candidate}>
          {label(candidate)}
        </option>
      ))}
    </Select>
  );
}

const bestOfLabel = (bestOf: BestOf) => `BO${bestOf}`;
const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`;

function PhaseFields({ phase, entrants, last, onChange }: { phase: PhaseConfig; entrants: number; last: boolean; onChange: (phase: PhaseConfig) => void }) {
  const qualifierChoices = range(2, entrants - 1);
  switch (phase.kind) {
    case 'groups': {
      const groupChoices = range(2, Math.max(2, Math.min(MAX_GROUPS, Math.floor(entrants / 3))));
      const smallest = Math.min(...groupSizes(entrants, phase.groups));
      return (
        <>
          <NumberSelect value={phase.groups} values={groupChoices} label={count => plural(count, 'groupe')} onChange={groups => onChange({ ...phase, groups })} />
          <NumberSelect value={phase.qualifiersPerGroup} values={range(1, Math.max(1, smallest - 1))} label={count => `${plural(count, 'qualifié')} par groupe`} onChange={qualifiersPerGroup => onChange({ ...phase, qualifiersPerGroup })} />
          <NumberSelect value={phase.legs} values={[1, 2] as const} label={legs => (legs === 2 ? 'Aller-retour' : 'Aller simple')} onChange={legs => onChange({ ...phase, legs })} />
        </>
      );
    }
    case 'swiss':
      return (
        <>
          <NumberSelect value={phase.wins} values={SWISS_WINS} label={wins => `${wins} victoires qualifient`} onChange={wins => onChange({ ...phase, wins })} />
          {!last && <NumberSelect value={phase.qualifiers} values={qualifierChoices} label={count => plural(count, 'qualifié')} onChange={qualifiers => onChange({ ...phase, qualifiers })} />}
        </>
      );
    case 'league':
      return (
        <>
          <NumberSelect value={phase.legs} values={[1, 2] as const} label={legs => (legs === 2 ? 'Aller-retour' : 'Aller simple')} onChange={legs => onChange({ ...phase, legs })} />
          {!last && <NumberSelect value={phase.qualifiers} values={qualifierChoices} label={count => plural(count, 'qualifié')} onChange={qualifiers => onChange({ ...phase, qualifiers })} />}
        </>
      );
    case 'single-elimination':
      return <NumberSelect value={phase.finalBestOf} values={BEST_OFS} label={bestOf => `Finale en BO${bestOf}`} onChange={finalBestOf => onChange({ ...phase, finalBestOf })} />;
    case 'double-elimination':
      return (
        <CheckRow checked={phase.grandFinalReset} onChange={grandFinalReset => onChange({ ...phase, grandFinalReset })}>
          Reset de grande finale
        </CheckRow>
      );
  }
}

function TiebreakEditor({ tiebreaks, onChange }: { tiebreaks: Tiebreak[]; onChange: (tiebreaks: Tiebreak[]) => void }) {
  const unused = TIEBREAKS.filter(tiebreak => !tiebreaks.includes(tiebreak));
  const move = (index: number, offset: number) => {
    const next = [...tiebreaks];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    onChange(next);
  };
  return (
    <div className="flex flex-col gap-1.5" data-testid="arena-admin-tiebreaks">
      {tiebreaks.map((tiebreak, index) => (
        <div key={tiebreak} className="flex items-center gap-2 rounded-lg bg-white/[0.04] px-2 py-1 text-xs">
          <span className="w-4 font-bold text-white/45">{index + 1}</span>
          <span className="flex-1">{TIEBREAK_LABELS[tiebreak]}</span>
          <button type="button" aria-label="Monter" disabled={index === 0} onClick={() => move(index, -1)} className="text-white/50 hover:text-white disabled:opacity-25">
            <ArrowUp size={14} />
          </button>
          <button type="button" aria-label="Descendre" disabled={index === tiebreaks.length - 1} onClick={() => move(index, 1)} className="text-white/50 hover:text-white disabled:opacity-25">
            <ArrowDown size={14} />
          </button>
          <button type="button" aria-label="Retirer" onClick={() => onChange(tiebreaks.filter(other => other !== tiebreak))} className="text-white/50 hover:text-rose-300">
            <Trash2 size={14} />
          </button>
        </div>
      ))}
      {unused.length > 0 && (
        <Select value="" onChange={event => event.target.value && onChange([...tiebreaks, event.target.value as Tiebreak])}>
          <option value="">Ajouter un départage…</option>
          {unused.map(tiebreak => (
            <option key={tiebreak} value={tiebreak}>
              {TIEBREAK_LABELS[tiebreak]}
            </option>
          ))}
        </Select>
      )}
      <p className="text-[11px] text-white/45">Victoires d’abord, puis ces critères dans l’ordre, puis la tête de série.</p>
    </div>
  );
}

const sameFormat = (left: FormatConfig, right: FormatConfig) => JSON.stringify(left) === JSON.stringify(right);

export function formatTimeline(format: FormatConfig, size: number, matchesPerDay: number): string {
  const steps = plannedStepCount(planFormat(format, size));
  const days = Math.ceil(steps / Math.max(1, matchesPerDay));
  return `${plural(steps, 'passage')} sur ${plural(days, 'jour')}`;
}

export function FormatBuilder({
  format,
  size,
  matchesPerDay,
  presets,
  check,
  onChange,
}: {
  format: FormatConfig;
  size: number;
  matchesPerDay: number;
  presets: ArenaFormatPreset[];
  check: FormatCheck;
  onChange: (format: FormatConfig) => void;
}) {
  const entrants = phaseEntrants(format, size);
  const preset = presets.find(candidate => sameFormat(fitFormat(candidate.format, size), format));
  const setPhase = (index: number, phase: PhaseConfig) => onChange({ ...format, phases: format.phases.map((other, position) => (position === index ? phase : other)) });
  const setKind = (index: number, kind: PhaseKind) => {
    const next = { ...format, phases: format.phases.map((other, position) => (position === index ? defaultPhase(kind) : other)) };
    onChange(fitFormat(next, size));
  };
  const removePhase = (index: number) => onChange(fitFormat({ ...format, phases: format.phases.filter((_, position) => position !== index) }, size));
  const addPhase = () => {
    const used = new Set(format.phases.map(phase => phase.kind));
    const kind = PHASE_KINDS.find(candidate => isElimination(candidate) && !used.has(candidate) && !format.phases.some(phase => isElimination(phase.kind))) ?? PHASE_KINDS.find(candidate => !used.has(candidate) && !isElimination(candidate))!;
    const phases = isElimination(kind) ? [...format.phases, defaultPhase(kind)] : [defaultPhase(kind), ...format.phases];
    onChange(fitFormat({ ...format, phases }, size));
  };

  return (
    <div className="flex flex-col gap-3" data-testid="arena-admin-format-builder">
      <Field label="Préréglage" hint="Point de départ ajusté à la taille du tournoi, modifiable phase par phase.">
        <Select
          value={preset?.id ?? ''}
          onChange={event => {
            const chosen = presets.find(candidate => candidate.id === event.target.value);
            if (chosen) onChange(fitFormat(chosen.format, size));
          }}
          data-testid="arena-admin-preset"
        >
          <option value="">Personnalisé</option>
          {presets.map(candidate => (
            <option key={candidate.id} value={candidate.id}>
              {candidate.label}
            </option>
          ))}
        </Select>
      </Field>

      <ol className="flex flex-col gap-2">
        {format.phases.map((phase, index) => {
          const last = index === format.phases.length - 1;
          const kinds = PHASE_KINDS.filter(kind => kind === phase.kind || (!format.phases.some(other => other.kind === kind) && (last || !isElimination(kind))));
          return (
            <li key={index} className="rounded-xl border border-white/10 bg-white/[0.03] p-3" data-testid={`arena-admin-phase-${index}`}>
              <div className="mb-2 flex items-center gap-2 text-xs text-white/55">
                <span className="font-bold text-white/70">Phase {index + 1}</span>
                <span>· {plural(entrants[index], 'participant')}</span>
                {format.phases.length > 1 && (
                  <button type="button" aria-label={`Retirer la phase ${index + 1}`} onClick={() => removePhase(index)} className="ml-auto text-white/45 hover:text-rose-300">
                    <Trash2 size={14} />
                  </button>
                )}
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <Select value={phase.kind} onChange={event => setKind(index, event.target.value as PhaseKind)} data-testid={`arena-admin-phase-${index}-kind`}>
                  {kinds.map(kind => (
                    <option key={kind} value={kind}>
                      {PHASE_LABELS[kind]}
                    </option>
                  ))}
                </Select>
                <NumberSelect value={phase.bestOf} values={BEST_OFS} label={bestOfLabel} onChange={bestOf => setPhase(index, { ...phase, bestOf })} testId={`arena-admin-phase-${index}-bo`} />
                <PhaseFields phase={phase} entrants={entrants[index]} last={last} onChange={next => setPhase(index, next)} />
              </div>
            </li>
          );
        })}
      </ol>

      {format.phases.length < MAX_PHASES && (
        <div>
          <ActionButton icon={<Plus size={15} />} onClick={addPhase} data-testid="arena-admin-add-phase">
            Ajouter une phase
          </ActionButton>
        </div>
      )}

      <Field label="Départages" hint="Pour les classements de groupes, de suisse et de ligue.">
        <TiebreakEditor tiebreaks={format.tiebreaks} onChange={tiebreaks => onChange({ ...format, tiebreaks })} />
      </Field>

      <p className={`text-xs ${check.ok ? 'text-white/55' : 'text-rose-300'}`} data-testid="arena-admin-format">
        {check.ok ? `${formatTimeline(check.format, size, matchesPerDay)} : ${describeFormat(check.format, size)}` : check.error}
      </p>
    </div>
  );
}
