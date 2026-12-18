import { Rocket } from 'lucide-react';
import meta from '../../../src/features/activity/views/rocket-league.view';
import { RocketLeague } from '../pages/RocketLeague';
import { defineView } from './view';

export default defineView(meta, Rocket, ({ session, home, params }) => (
  <RocketLeague session={session} myId={home.user.id} initialSection={params.section} />
));
