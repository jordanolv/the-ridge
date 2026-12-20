import { LogOut, UserPlus } from 'lucide-react';
import { useState } from 'react';
import type { PartyCard } from '../../../../src/features/activity/activity.types';
import type { PartyActionFailure } from '../../../../src/features/activity/profile.types';
import { changeParticipation, type PartyAction } from '../../lib/member-api';
import type { Session } from '../../lib/session';

const FAILURES: Record<PartyActionFailure, string> = {
  'not-found': 'Cette soirée n’existe plus.',
  forbidden: 'Tu n’as pas accès au salon de cette soirée.',
  ended: 'Cette soirée est terminée.',
  full: 'Plus de place, désolé !',
  'already-joined': 'Tu es déjà inscrit.',
  'not-joined': 'Tu n’étais pas inscrit.',
};

export function ParticipationButton({ party, session, onChange }: { party: PartyCard; session: Session; onChange: (party: PartyCard) => void }) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const full = party.participants.length >= party.maxSlots;
  const action: PartyAction = party.joined ? 'leave' : 'join';

  const run = async () => {
    setPending(true);
    setError(null);
    try {
      const result = await changeParticipation(session, party.id, action);
      if (result.ok) onChange(result.party);
      else setError(FAILURES[result.reason]);
    } catch {
      setError('Impossible de joindre le serveur. Réessaie.');
    } finally {
      setPending(false);
    }
  };

  if (party.status === 'ended') return null;
  if (!party.joined && full) {
    return <p className="rounded-xl border border-white/10 py-2.5 text-center text-sm font-semibold text-white/45">Complet</p>;
  }

  return (
    <div className="flex flex-col gap-1.5">
      <button
        onClick={run}
        disabled={pending}
        className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition disabled:opacity-60 ${
          party.joined ? 'border border-white/15 text-white/75 hover:border-rose-300/40 hover:bg-rose-400/10 hover:text-rose-100' : 'bg-gradient-to-r from-glow-pink to-glow-violet text-night-950 hover:brightness-110'
        }`}
      >
        {party.joined ? <LogOut size={16} /> : <UserPlus size={16} />}
        {party.joined ? 'Me désinscrire' : 'Je participe'}
      </button>
      {error && (
        <p role="alert" className="text-center text-xs text-rose-200">
          {error}
        </p>
      )}
    </div>
  );
}
