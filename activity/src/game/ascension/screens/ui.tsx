import type { ReactNode } from 'react';
import { gameAudio } from '../audio';

interface MenuButtonProps {
  children: ReactNode;
  onClick: () => void;
  icon?: ReactNode;
  primary?: boolean;
  autoFocus?: boolean;
  testId?: string;
  disabled?: boolean;
}

export function MenuButton({ children, onClick, icon, primary = false, autoFocus, testId, disabled }: MenuButtonProps) {
  return (
    <button
      autoFocus={autoFocus}
      data-testid={testId}
      disabled={disabled}
      onClick={() => {
        gameAudio.unlock();
        gameAudio.play('click');
        onClick();
      }}
      className={`group flex w-full items-center gap-3 rounded-xl px-5 py-3 text-left text-base font-black uppercase tracking-[0.12em] outline-none transition focus-visible:ring-2 focus-visible:ring-glow-cyan disabled:opacity-40 ${
        primary
          ? 'bg-gradient-to-r from-glow-cyan to-glow-violet text-night-950 shadow-[0_6px_28px_rgba(103,232,249,0.35)] hover:brightness-110'
          : 'border border-white/15 bg-night-950/55 text-white backdrop-blur hover:border-white/35 hover:bg-white/10'
      }`}
    >
      {icon && <span className="opacity-80 transition group-hover:scale-110">{icon}</span>}
      {children}
    </button>
  );
}

export function ScreenFrame({ title, onBack, children, testId }: { title: string; onBack: () => void; children: ReactNode; testId: string }) {
  return (
    <div data-testid={testId} className="pt-below-overlay-4 absolute inset-0 flex flex-col overflow-y-auto px-4 pb-6 md:px-10">
      <header className="animate-rise mx-auto flex w-full max-w-4xl items-center gap-3">
        <button
          onClick={() => {
            gameAudio.play('click');
            onBack();
          }}
          className="rounded-full border border-white/15 bg-night-950/55 px-3 py-1.5 text-sm font-bold text-white/85 backdrop-blur transition hover:bg-white/10"
        >
          ← Menu
        </button>
        <h2 className="text-2xl font-black uppercase tracking-[0.14em] drop-shadow-[0_2px_10px_rgba(0,0,0,0.6)] md:text-3xl">{title}</h2>
      </header>
      <div className="animate-rise mx-auto mt-5 w-full max-w-4xl">{children}</div>
    </div>
  );
}

export const DIFFICULTY_LABEL = { facile: 'Facile', moyen: 'Moyen', difficile: 'Difficile' } as const;
export const DIFFICULTY_COLOR = { facile: 'text-emerald-300', moyen: 'text-amber-300', difficile: 'text-rose-300' } as const;
