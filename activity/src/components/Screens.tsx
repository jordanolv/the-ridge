import { ScreenGrain } from './Backdrop';
import { Logo } from './Logo';
import { SummitLoader } from './SummitLoader';

export function SplashScreen() {
  return (
    <>
      <div className="grid h-full place-items-center pt-below-overlay-0 [@media(max-height:300px)]:pt-0">
        <SummitLoader status="Ouverture du camp de base" />
      </div>
      <ScreenGrain />
    </>
  );
}

export function ErrorScreen({ message, detail, onRetry }: { message: string; detail?: string; onRetry: () => void }) {
  return (
    <>
      <div className="thieves grid h-full place-items-center p-6">
        <div className="glass flex max-w-sm flex-col items-center gap-3 p-8 text-center">
          <Logo size={48} />
          <p className="text-lg font-bold">Impossible d'ouvrir le camp de base</p>
          <p className="text-sm text-white/60">{message}</p>
          {detail && <p className="break-all bg-black/30 px-3 py-2 font-mono text-xs text-white/45">{detail}</p>}
          <button data-button="primary" onClick={onRetry} className="mt-2 px-5 py-2">
            Réessayer
          </button>
        </div>
      </div>
      <ScreenGrain />
    </>
  );
}
