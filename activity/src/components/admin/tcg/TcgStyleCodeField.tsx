import { CircleAlert, CircleCheck } from 'lucide-react';
import type { KeyboardEvent } from 'react';
import { TCG_STYLE_MAX_LENGTH, type TcgStyleCheck } from '../../../../../src/features/tcg/tcg-style';
import type { TcgCardMode } from '../../../../../src/features/tcg/tcg.types';
import { TCG_STYLE_PARTS } from '../../tcg/tcg-style-presets';

const INDENT = '  ';

function indentOnTab(event: KeyboardEvent<HTMLTextAreaElement>, onChange: (value: string) => void) {
  if (event.key !== 'Tab' || event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) return;
  event.preventDefault();
  const area = event.currentTarget;
  const { selectionStart, selectionEnd, value } = area;
  onChange(value.slice(0, selectionStart) + INDENT + value.slice(selectionEnd));
  requestAnimationFrame(() => area.setSelectionRange(selectionStart + INDENT.length, selectionStart + INDENT.length));
}

export function TcgStyleCodeField({
  value,
  check,
  mode,
  disabled,
  onChange,
}: {
  value: string;
  check: TcgStyleCheck;
  mode: TcgCardMode;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const appendPart = (part: string) => onChange(`${value.trimEnd()}\n\n[data-tcg="${part}"] {\n${INDENT}\n}\n`);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <textarea
        value={value}
        onChange={event => onChange(event.target.value)}
        onKeyDown={event => indentOnTab(event, onChange)}
        disabled={disabled}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        wrap="off"
        maxLength={TCG_STYLE_MAX_LENGTH}
        aria-label="CSS de l’overlay"
        aria-invalid={!check.ok}
        className={`h-[22rem] w-full resize-y overflow-auto whitespace-pre rounded-xl border bg-night-950/80 p-3 font-mono text-[12.5px] leading-relaxed text-white/90 outline-none transition focus:border-glow-cyan/60 lg:h-[30rem] ${
          check.ok ? 'border-white/10' : 'border-rose-400/60'
        }`}
      />
      <div className={`flex items-start gap-1.5 text-xs ${check.ok ? 'text-emerald-300/90' : 'text-rose-300'}`} role="status" aria-live="polite">
        {check.ok ? <CircleCheck size={14} className="mt-px shrink-0" /> : <CircleAlert size={14} className="mt-px shrink-0" />}
        <span>{check.ok ? `CSS valide · ${value.length} / ${TCG_STYLE_MAX_LENGTH} caractères` : `${check.error} — l’aperçu garde la dernière version valide.`}</span>
      </div>
      <details className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-white/70">
        <summary className="cursor-pointer text-sm font-semibold text-white/85">Sélecteurs et règles</summary>
        <p className="mt-2">
          Chaque sélecteur vise l’intérieur de la carte. Touche une partie pour ajouter son bloc à la fin du CSS. Interdits : règles <code>@</code>, <code>url()</code> et
          toute ressource externe, antislash, <code>&amp;</code>, sélecteur qui commence par <code>+</code> ou <code>~</code>.
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {TCG_STYLE_PARTS.filter(part => !part.only || part.only === mode).map(({ part, label }) => (
            <button
              key={part}
              type="button"
              title={label}
              disabled={disabled}
              onClick={() => appendPart(part)}
              className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 font-mono text-[11px] text-white/80 transition hover:border-glow-cyan/50 hover:text-white"
            >
              [data-tcg="{part}"]
            </button>
          ))}
        </div>
      </details>
    </div>
  );
}
