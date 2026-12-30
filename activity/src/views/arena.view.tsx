import { Swords } from 'lucide-react';
import meta from '../../../src/features/activity/views/arena.view';
import { lazyPage } from '../components/LazyPage';
import { defineView } from './view';

const Arena = lazyPage(() => import('../pages/Arena').then(page => page.Arena));

export default defineView(meta, Swords, ({ session, params, navigate }) => <Arena session={session} params={params} navigate={navigate} />, { wide: true });
