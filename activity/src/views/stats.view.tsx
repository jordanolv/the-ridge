import { BarChart3 } from 'lucide-react';
import meta from '../../../src/features/activity/views/stats.view';
import { Stats } from '../pages/Stats';
import { defineView } from './view';

export default defineView(meta, BarChart3, ({ session, home, params, navigate }) => <Stats session={session} myId={home.user.id} params={params} navigate={navigate} />, {
  shortLabel: 'Stats',
});
