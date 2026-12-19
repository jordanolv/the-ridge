import { Compass } from 'lucide-react';
import meta from '../../../src/features/activity/views/discover.view';
import { Discover } from '../pages/Discover';
import { defineView } from './view';

export default defineView(meta, Compass, ({ session, navigate }) => <Discover session={session} onNavigate={navigate} />);
