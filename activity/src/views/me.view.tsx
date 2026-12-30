import { CircleUserRound } from 'lucide-react';
import meta from '../../../src/features/activity/views/me.view';
import { MyProfile } from '../pages/MyProfile';
import { defineView } from './view';

export default defineView(meta, CircleUserRound, ({ session, home, params, navigate }) => <MyProfile session={session} home={home} params={params} navigate={navigate} />, { menu: false });
