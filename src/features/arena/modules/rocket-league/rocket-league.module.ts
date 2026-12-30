import { isRocketLeagueEnabled } from '../../../../shared/config/features';
import type { ArenaDiscipline } from '../../discipline';
import { FORMAT_PRESETS } from '../../formats/format.rules';
import { makeBots } from './bots';
import { ENGINE_VERSION, playSeries } from './engine/match-engine';
import { DEFAULT_SETTINGS, gameLengthLabel, parseProfileInput, parseSettings, readProfile, readSettings } from './rocket-league.rules';
import { KICKOFF_GAME_SECONDS, type KickoffGameReplay, type KickoffProfile, type KickoffSettings } from './rocket-league.types';

export const ROCKET_LEAGUE_ID = 'rocket-league';

export const rocketLeague: ArenaDiscipline<KickoffProfile, KickoffSettings, KickoffGameReplay> = {
  id: ROCKET_LEAGUE_ID,
  aliases: ['kickoff'],
  version: ENGINE_VERSION,
  view: {
    id: ROCKET_LEAGUE_ID,
    activity: { view: 'rocket-league', params: { section: 'kickoff' } },
    name: 'Rocket League',
    emoji: '🚗',
    tagline: 'Duels 1v1 simulés : crée ton pilote, il joue pour toi.',
    participant: { one: 'pilote', many: 'pilotes' },
    profileTab: 'Mon pilote',
    gameLabel: 'Manche',
    statRows: [
      { key: 'goals', label: 'Buts' },
      { key: 'shots', label: 'Tirs cadrés' },
      { key: 'saves', label: 'Arrêts' },
      { key: 'demos', label: 'Démos' },
      { key: 'kickoffsWon', label: 'Kickoffs gagnés' },
      { key: 'score', label: 'Score' },
    ],
  },
  accentColor: 0xf97316,
  channelSlug: 'kickoff',
  receiptPrefix: 'kickoff',
  texts: {
    pitch: 'Crée ton pilote en 1 minute — 5 stats, une voiture, tes couleurs — et laisse-le jouer pour toi.',
    createProfile: 'Créer mon pilote',
    open: 'Ouvrir l’Arène',
    awardsFooter: 'Hall of Fame, meilleurs buteurs et rois des démos dans l’Activity.',
  },
  leaderboards: [
    { key: 'goals', title: 'Meilleur buteur', emoji: '⚽', unit: 'but' },
    { key: 'demos', title: 'Roi des démos', emoji: '💥', unit: 'démo' },
    { key: 'saves', title: 'Muraille', emoji: '🧱', unit: 'arrêt' },
  ],
  defaults: { size: 16, format: FORMAT_PRESETS.find(preset => preset.id === 'swiss-double')!.format, settings: DEFAULT_SETTINGS },
  settingFields: [{ key: 'gameSeconds', label: 'Durée des manches', options: KICKOFF_GAME_SECONDS.map(seconds => ({ value: seconds, label: gameLengthLabel(seconds) })) }],
  enabled: isRocketLeagueEnabled,
  parseSettings,
  readSettings,
  describeSettings: settings => [`Manches de ${gameLengthLabel(settings.gameSeconds)}, prolongation en plus`],
  settingsError: 'Durée des manches invalide (2 min 30 ou 5 min).',
  parseProfile: parseProfileInput,
  readProfile,
  makeBots,
  *simulateMatch(seed, [a, b], { bestOf, version, settings }) {
    const pilot = (entrant: typeof a) => ({ name: entrant.name, stats: entrant.profile.stats, car: entrant.profile.car });
    return yield* playSeries(seed, bestOf, pilot(a), pilot(b), version, settings.gameSeconds);
  },
};
