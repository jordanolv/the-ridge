import { useCallback, useEffect, useState } from 'react';
import { ArenaSection } from '../components/arena/ArenaSection';
import { arenaModuleView } from '../components/arena/modules';
import { PageHeader, Segmented } from '../components/ui';
import { ARENA_VIEW_ID, arenaDisciplines } from '../lib/arena-disciplines';
import { useInstanceFeatures } from '../lib/branding';
import type { Session } from '../lib/session';
import type { Navigate } from '../views/view';

export function Arena({ session, params, navigate }: { session: Session; params: Record<string, string>; navigate: Navigate }) {
  const disciplines = arenaDisciplines(useInstanceFeatures());
  const discipline = disciplines.find(candidate => candidate.id === params.discipline)?.id ?? disciplines[0]?.id;
  const [focus, setFocus] = useState<Record<string, string> | undefined>(params);
  const clearFocus = useCallback(() => setFocus(undefined), []);

  useEffect(() => setFocus(params), [params]);

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <PageHeader
        title="Arène"
        subtitle="Tournois simulés : crée ton joueur, il joue pour toi. Les résultats restent masqués tant que tu ne les révèles pas."
        aside={
          disciplines.length > 1 && (
            <Segmented<string>
              value={discipline}
              onChange={next => navigate(ARENA_VIEW_ID, { discipline: next })}
              options={disciplines.map(({ id, label }) => ({ id, label }))}
            />
          )
        }
      />
      {discipline && (
        <ArenaSection key={discipline} session={session} discipline={discipline} module={arenaModuleView(discipline)} focus={focus} onFocusUsed={clearFocus} />
      )}
    </div>
  );
}
