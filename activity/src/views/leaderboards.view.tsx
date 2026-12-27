import { Trophy } from 'lucide-react';
import meta from '../../../src/features/activity/views/leaderboards.view';
import { Stats } from '../pages/Stats';
import { STATS_LEADERBOARDS_SECTION } from '../lib/view-redirects';
import { defineView } from './view';

export default defineView(
  meta,
  Trophy,
  ({ session, home, params, navigate }) => <Stats session={session} myId={home.user.id} params={{ section: STATS_LEADERBOARDS_SECTION, ...params }} navigate={navigate} />,
  { menu: false },
);
