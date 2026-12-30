import { Rocket } from 'lucide-react';
import meta from '../../../src/features/activity/views/rocket-league.view';
import { RocketLeague } from '../pages/RocketLeague';
import { defineView } from './view';

export default defineView(meta, Rocket, ({ session, home, params, navigate }) => (
  <RocketLeague session={session} myId={home.user.id} params={params} navigate={navigate} />
));
