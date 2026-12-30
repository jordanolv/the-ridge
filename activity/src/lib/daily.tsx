import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { DailyClaimFailure, DailyReward, DailyStatus } from '../../../src/features/activity/inventory.types';
import { claimDaily, fetchDailyStatus } from './daily-api';
import type { Session } from './session';

export const DAILY_FAILURE_MESSAGES: Record<DailyClaimFailure, string> = {
  'already-claimed': "Tu as déjà réclamé ton daily aujourd'hui. Reviens après minuit !",
  'no-account': 'Ton compte sera créé dès ton premier message ou passage en vocal sur le serveur.',
  'not-member': 'Tu dois être membre du serveur pour réclamer la récompense quotidienne.',
};

export type DailyNotice =
  | { kind: 'reward'; reward: DailyReward; streak: number }
  | { kind: 'waiting' }
  | { kind: 'error'; message: string };

interface DailyContextValue {
  status: DailyStatus | null;
  claimedThisSession: number;
  available: boolean;
  claiming: boolean;
  inlineClaimShown: boolean;
  notice: DailyNotice | null;
  claim: () => void;
  showInlineClaim: () => () => void;
  open: () => void;
  dismiss: () => void;
}

const DailyContext = createContext<DailyContextValue | null>(null);

const MAX_TIMEOUT_MS = 2 ** 31 - 1;
const STATUS_RETRY_MS = 30_000;

function useReached(target: number | null): boolean {
  const [reached, setReached] = useState(() => target !== null && Date.now() >= target);
  useEffect(() => {
    if (target === null) {
      setReached(false);
      return;
    }
    const delay = target - Date.now();
    setReached(delay <= 0);
    if (delay <= 0) return;
    const timer = window.setTimeout(() => setReached(true), Math.min(delay, MAX_TIMEOUT_MS));
    return () => window.clearTimeout(timer);
  }, [target]);
  return reached;
}

export function DailyProvider({ session, onClaimed, children }: { session: Session; onClaimed: () => void; children: ReactNode }) {
  const [status, setStatus] = useState<DailyStatus | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [notice, setNotice] = useState<DailyNotice | null>(null);
  const [claimedThisSession, setClaimedThisSession] = useState(0);
  const [inlineClaims, setInlineClaims] = useState(0);
  const inFlight = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let retry: number | undefined;
    const load = () =>
      fetchDailyStatus(session).then(
        next => !cancelled && setStatus(next),
        () => {
          if (!cancelled) retry = window.setTimeout(load, STATUS_RETRY_MS);
        },
      );
    void load();
    return () => {
      cancelled = true;
      window.clearTimeout(retry);
    };
  }, [session]);

  const unlockedByClock = useReached(status && !status.canClaim ? status.nextAvailableAt : null);
  const available = Boolean(status?.hasAccount && (status.canClaim || unlockedByClock));

  const claim = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setClaiming(true);
    setNotice(null);
    try {
      const result = await claimDaily(session);
      setStatus(result.daily);
      if (result.ok) {
        setNotice({ kind: 'reward', reward: result.reward, streak: result.daily.streak });
        setClaimedThisSession(count => count + 1);
        onClaimed();
      } else {
        setNotice({ kind: 'error', message: DAILY_FAILURE_MESSAGES[result.reason] });
      }
    } catch {
      setNotice({ kind: 'error', message: 'Impossible de réclamer le daily pour le moment. Réessaie dans un instant.' });
    } finally {
      inFlight.current = false;
      setClaiming(false);
    }
  }, [session, onClaimed]);

  const open = useCallback(() => {
    if (!status) return;
    if (!status.hasAccount || available) void claim();
    else setNotice(current => (current?.kind === 'waiting' ? null : { kind: 'waiting' }));
  }, [status, available, claim]);

  const dismiss = useCallback(() => setNotice(null), []);
  const showInlineClaim = useCallback(() => {
    setInlineClaims(count => count + 1);
    return () => setInlineClaims(count => count - 1);
  }, []);
  const inlineClaimShown = inlineClaims > 0;

  const value = useMemo<DailyContextValue>(
    () => ({ status, claimedThisSession, available, claiming, inlineClaimShown, notice, claim: () => void claim(), open, dismiss, showInlineClaim }),
    [status, claimedThisSession, available, claiming, inlineClaimShown, notice, claim, open, dismiss, showInlineClaim],
  );

  return <DailyContext.Provider value={value}>{children}</DailyContext.Provider>;
}

export function useDaily(): DailyContextValue {
  const value = useContext(DailyContext);
  if (!value) throw new Error('useDaily doit être utilisé sous DailyProvider');
  return value;
}
