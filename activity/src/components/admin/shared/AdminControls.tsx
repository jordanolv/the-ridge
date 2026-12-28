import { AlertCircle, CheckCircle2, Info, Loader2, X } from 'lucide-react';
import { useCallback, useEffect, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';

export type NoticeTone = 'success' | 'error' | 'info';

export interface Notice {
  id: number;
  tone: NoticeTone;
  text: string;
}

export function useNotice() {
  const [notice, setNotice] = useState<Notice | null>(null);

  const notify = useCallback((tone: NoticeTone, text: string) => {
    setNotice({ id: Date.now() + Math.random(), tone, text });
  }, []);

  const clear = useCallback(() => setNotice(null), []);

  useEffect(() => {
    if (!notice || notice.tone === 'error') return;
    const timer = window.setTimeout(() => setNotice(current => (current?.id === notice.id ? null : current)), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  return { notice, notify, clear };
}

const NOTICE_STYLES: Record<NoticeTone, string> = {
  success: 'border-emerald-400/30 bg-emerald-400/12 text-emerald-100',
  error: 'border-rose-400/35 bg-rose-400/15 text-rose-100',
  info: 'border-glow-cyan/30 bg-glow-cyan/12 text-cyan-100',
};

const NOTICE_ICONS: Record<NoticeTone, ReactNode> = {
  success: <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-emerald-300" />,
  error: <AlertCircle size={16} className="mt-0.5 shrink-0 text-rose-300" />,
  info: <Info size={16} className="mt-0.5 shrink-0 text-glow-cyan" />,
};

export function NoticeBanner({ notice, onClose }: { notice: Notice | null; onClose: () => void }) {
  if (!notice) return null;
  return (
    <div role={notice.tone === 'error' ? 'alert' : 'status'} className={`animate-rise flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-sm ${NOTICE_STYLES[notice.tone]}`}>
      {NOTICE_ICONS[notice.tone]}
      <p className="min-w-0 flex-1 break-words">{notice.text}</p>
      <button type="button" onClick={onClose} aria-label="Fermer le message" className="shrink-0 rounded-lg p-0.5 text-white/60 transition hover:bg-white/10 hover:text-white">
        <X size={14} />
      </button>
    </div>
  );
}

export type PillTone = 'ok' | 'warn' | 'off' | 'info';

const PILL_STYLES: Record<PillTone, string> = {
  ok: 'border-emerald-300/30 bg-emerald-300/10 text-emerald-200',
  warn: 'border-amber-300/30 bg-amber-300/10 text-amber-200',
  off: 'border-rose-300/30 bg-rose-300/10 text-rose-200',
  info: 'border-glow-cyan/30 bg-glow-cyan/10 text-cyan-200',
};

export function StatusPill({ tone, children }: { tone: PillTone; children: ReactNode }) {
  return <span data-admin-pill={tone} className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${PILL_STYLES[tone]}`}>{children}</span>;
}

const fieldControl =
  'w-full min-w-0 rounded-xl border border-white/12 bg-night-900/80 px-3 py-2 text-sm text-white placeholder:text-white/35 focus:border-glow-violet/60 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50';

export function Field({ label, hint, error, children, className = '' }: { label: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`flex min-w-0 flex-col gap-1.5 text-xs font-medium text-white/65 ${className}`}>
      <span>{label}</span>
      {children}
      {hint && <span className="text-[11px] font-normal text-white/45">{hint}</span>}
      {error && <span className="text-[11px] font-normal text-rose-300">{error}</span>}
    </label>
  );
}

export function Input({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${fieldControl} ${className}`} />;
}

export function Textarea({ className = '', ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`${fieldControl} resize-y ${className}`} />;
}

export function Select({ className = '', children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={`${fieldControl} ${className}`}>
      {children}
    </select>
  );
}

export function CheckRow({
  checked,
  onChange,
  disabled,
  children,
  className = '',
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={`inline-flex items-start gap-2.5 text-sm text-white/80 ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'} ${className}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={event => onChange(event.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/25 bg-night-900 accent-glow-violet"
      />
      <span className="min-w-0">{children}</span>
    </label>
  );
}

type ButtonVariant = 'primary' | 'success' | 'danger' | 'ghost';

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: 'border-glow-violet/40 bg-glow-violet/20 text-white hover:bg-glow-violet/30',
  success: 'border-emerald-400/35 bg-emerald-400/20 text-emerald-100 hover:bg-emerald-400/30',
  danger: 'border-rose-400/35 bg-rose-400/18 text-rose-100 hover:bg-rose-400/28',
  ghost: 'border-white/12 bg-white/[0.04] text-white/80 hover:bg-white/[0.09] hover:text-white',
};

export function ActionButton({
  variant = 'primary',
  size = 'md',
  busy = false,
  icon,
  children,
  className = '',
  disabled,
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  busy?: boolean;
  icon?: ReactNode;
}) {
  const sizing = size === 'sm' ? 'px-2.5 py-1.5 text-xs gap-1.5 rounded-lg' : 'px-3.5 py-2 text-sm gap-2 rounded-xl';
  return (
    <button
      type={type}
      disabled={disabled || busy}
      data-admin-button={variant}
      {...props}
      className={`inline-flex shrink-0 items-center justify-center border font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${sizing} ${BUTTON_VARIANTS[variant]} ${className}`}
    >
      {busy ? <Loader2 size={size === 'sm' ? 13 : 15} className="animate-spin" /> : icon}
      {children}
    </button>
  );
}
