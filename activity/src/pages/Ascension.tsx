import { lazy, Suspense } from 'react';
import type { ActivityUser } from '../../../src/features/activity/activity.types';
import { GameBoundary } from '../game/ascension/GameBoundary';
import type { GuardLeave } from '../lib/leave-guard';
import type { Session } from '../lib/session';

const AscensionApp = lazy(() => import('../game/ascension/AscensionApp'));

function Loading() {
  return (
    <div className="fixed inset-0 grid place-items-center bg-night-950">
      <p className="animate-pulse text-sm font-bold uppercase tracking-[0.3em] text-white/60">Ascension</p>
    </div>
  );
}

interface AscensionProps {
  session: Session;
  me: ActivityUser;
  params: Record<string, string>;
  guardLeave: GuardLeave;
  onShop: () => void;
  onQuit: () => void;
}

export function Ascension({ session, me, params, guardLeave, onShop, onQuit }: AscensionProps) {
  return (
    <GameBoundary onExit={onQuit}>
      <Suspense fallback={<Loading />}>
        <AscensionApp session={session} me={me} params={params} guardLeave={guardLeave} onShop={onShop} onQuit={onQuit} />
      </Suspense>
    </GameBoundary>
  );
}
