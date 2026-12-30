import { toZonedTime } from 'date-fns-tz';
import { PARIS_TZ } from '../../../shared/time/day-split';
import type { GamesHubSettings, HubActivity, HubLiveGame, HubUpcomingGame } from '../games-hub.types';
import { renderTemplate, sanitizeChannelName } from './games-hub-channel-name.format';

const plural = (count: number, word: string) => `${count}-${word}${count > 1 ? 's' : ''}`;

function liveProgress(live: HubLiveGame): string {
  switch (live.game) {
    case 'bingo':
      return `${live.played}-sur-${live.total}`;
    case 'avalanche':
      return live.phase === 'registration' ? plural(live.players, 'inscrit') : `${live.survivors}-sur-${live.players}`;
    case 'justePrix':
      return plural(live.players, 'joueur');
    case 'enigme':
      return plural(live.solvers, 'gagnant');
  }
}

function parisHour(date: Date): string {
  const paris = toZonedTime(date, PARIS_TZ);
  const minutes = paris.getMinutes();
  return `${paris.getHours()}h${minutes ? String(minutes).padStart(2, '0') : ''}`;
}

export type HubHeadline = { kind: 'live'; live: HubLiveGame } | { kind: 'upcoming'; upcoming: HubUpcomingGame } | { kind: 'idle' };

export function pickHeadline(activity: HubActivity, now: Date): HubHeadline {
  const live = activity.live[0];
  if (live) return { kind: 'live', live };
  const upcoming = activity.upcoming
    .filter(game => game.at.getTime() > now.getTime())
    .sort((a, b) => a.at.getTime() - b.at.getTime())[0];
  return upcoming ? { kind: 'upcoming', upcoming } : { kind: 'idle' };
}

export function headlineKey(headline: HubHeadline): string {
  if (headline.kind === 'idle') return 'idle';
  if (headline.kind === 'upcoming') return `upcoming:${headline.upcoming.game}`;
  const phase = headline.live.game === 'avalanche' ? `:${headline.live.phase}` : '';
  return `live:${headline.live.game}${phase}`;
}

export interface HubChannelName {
  key: string;
  name: string;
}

type NameSettings = Pick<GamesHubSettings, 'idleName' | 'nameTemplate'>;

export function idleChannelName(settings: Pick<GamesHubSettings, 'idleName'>, originalName: string): string {
  return sanitizeChannelName(settings.idleName) || originalName;
}

export function hubChannelName(activity: HubActivity, settings: NameSettings, originalName: string, now: Date): HubChannelName {
  const headline = pickHeadline(activity, now);
  const idle = idleChannelName(settings, originalName);
  if (headline.kind === 'idle') return { key: 'idle', name: idle };
  const [game, progress] =
    headline.kind === 'live'
      ? [headline.live.game, liveProgress(headline.live)]
      : [headline.upcoming.game, `à-${parisHour(headline.upcoming.at)}`];
  return { key: headlineKey(headline), name: sanitizeChannelName(renderTemplate(settings.nameTemplate, game, progress)) || idle };
}
