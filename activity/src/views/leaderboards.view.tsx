import { Trophy } from 'lucide-react';
import meta from '../../../src/features/activity/views/leaderboards.view';
import { Leaderboards } from '../pages/Leaderboards';
import { defineView } from './view';

export default defineView(meta, Trophy, ({ session, home, params }) => <Leaderboards session={session} myId={home.user.id} board={params.board} />);
