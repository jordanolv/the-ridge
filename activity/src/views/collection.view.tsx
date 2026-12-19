import { Mountain } from 'lucide-react';
import meta from '../../../src/features/activity/views/collection.view';
import { Collection } from '../pages/Collection';
import { defineView } from './view';

export default defineView(meta, Mountain, ({ session, params, navigate }) => <Collection session={session} userId={params.user} onShowMine={() => navigate('collection')} />);
