import { CircleUser } from 'lucide-react';
import meta from '../../../src/features/activity/views/profile.view';
import { Profile } from '../pages/Profile';
import { defineView } from './view';

export default defineView(meta, CircleUser, ({ session, navigate }) => <Profile session={session} onNavigate={navigate} />);
