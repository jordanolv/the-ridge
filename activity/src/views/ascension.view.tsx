import { MountainSnow } from 'lucide-react';
import meta from '../../../src/features/activity/views/ascension.view';
import { Ascension } from '../pages/Ascension';
import { defineView } from './view';

export default defineView(meta, MountainSnow, ({ session, home }) => <Ascension session={session} me={home.user} />);
