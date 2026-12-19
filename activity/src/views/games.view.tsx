import { Gamepad2 } from 'lucide-react';
import meta from '../../../src/features/activity/views/games.view';
import { Games, isGamesSection } from '../pages/Games';
import { defineView } from './view';

export default defineView(meta, Gamepad2, ({ session, params }) => <Games session={session} section={isGamesSection(params.section) ? params.section : undefined} />);
