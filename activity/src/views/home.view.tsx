import { House } from 'lucide-react';
import meta from '../../../src/features/activity/views/home.view';
import { Home } from '../pages/Home';
import { defineView } from './view';

export default defineView(meta, House, ({ home, navigate }) => <Home home={home} onNavigate={navigate} />);
