import type { KickoffGameReplay, KickoffProfile } from '../../../../../../src/features/arena/modules/rocket-league/rocket-league.types';
import type { ArenaModuleView } from '../module';
import { CarSprite } from './CarSprite';
import { PilotBuilder } from './PilotBuilder';
import { pilotOf } from './pilot';
import { ReplayPlayer } from './ReplayPlayer';

export const rocketLeagueView: ArenaModuleView<KickoffProfile, KickoffGameReplay> = {
  id: 'rocket-league',
  color: profile => profile.car.primary,
  Avatar: ({ profile, size, mirrored }) => <CarSprite car={profile.car} size={size} className={mirrored ? '-scale-x-100' : ''} />,
  ProfileEditor: PilotBuilder,
  Replay: ({ players, ...props }) => <ReplayPlayer {...props} players={{ a: pilotOf(players.a), b: pilotOf(players.b) }} />,
};
