import { Swords } from 'lucide-react';
import meta from '../../../src/features/activity/views/arena.view';
import { Arena } from '../pages/Arena';
import { defineView } from './view';

export default defineView(meta, Swords, ({ session, params, navigate }) => <Arena session={session} params={params} navigate={navigate} />, { wide: true });
