import type { GamesHubSettings } from '../../../../../src/features/games-hub/games-hub.types';
import { renderTemplate, sanitizeChannelName } from '../../../../../src/features/games-hub/services/games-hub-channel-name.format';
import { CheckRow, Field, Input } from '../shared/AdminControls';

type NameFields = Pick<GamesHubSettings, 'dynamicNameEnabled' | 'idleName' | 'nameTemplate'>;

const EXAMPLES = [
  { game: 'bingo', progress: '12-sur-100' },
  { game: 'avalanche', progress: '3-sur-10' },
  { game: 'enigme', progress: 'à-12h' },
] as const;

export function ChannelNameSettings({ value, onChange }: { value: NameFields; onChange: (patch: Partial<NameFields>) => void }) {
  const previews = [
    ...EXAMPLES.map(({ game, progress }) => sanitizeChannelName(renderTemplate(value.nameTemplate, game, progress))),
    sanitizeChannelName(value.idleName) || 'nom d’origine',
  ].filter(Boolean);

  return (
    <div className="mt-5 border-t border-white/10 pt-4">
      <CheckRow checked={value.dynamicNameEnabled} onChange={dynamicNameEnabled => onChange({ dynamicNameEnabled })}>
        Nom du salon dynamique : le jeu en cours ou le prochain, avec sa progression (progression au plus toutes les 10 min, changement de jeu immédiat ; le nom d’origine revient si on coupe l’option ou change de salon)
      </CheckRow>

      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <Field label="Format" hint="{jeu} et {progression} sont remplacés ; espaces et « / » deviennent des tirets, tout passe en minuscules.">
          <Input
            value={value.nameTemplate}
            maxLength={100}
            disabled={!value.dynamicNameEnabled}
            onChange={event => onChange({ nameTemplate: event.target.value })}
          />
        </Field>
        <Field label="Nom sans jeu" hint="Quand aucun jeu n’est en cours ni prévu dans la journée. Vide : le nom d’origine du salon.">
          <Input value={value.idleName} placeholder="nom d’origine du salon" maxLength={100} disabled={!value.dynamicNameEnabled} onChange={event => onChange({ idleName: event.target.value })} />
        </Field>
      </div>

      {value.dynamicNameEnabled && (
        <div className="mt-3 flex flex-wrap gap-1.5 text-xs text-white/70">
          {previews.map(name => (
            <span key={name} className="rounded-md bg-white/[0.06] px-2 py-0.5 font-mono">
              #{name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
