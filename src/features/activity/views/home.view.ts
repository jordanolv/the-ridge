import { defineActivityView } from '../activity-views';

export const HOME_DISCOVER_SECTION = 'discover';

export default defineActivityView({
  id: 'home',
  label: 'Accueil',
  emoji: '🏠',
  order: 0,
  params: ['section', 'user'],
  aliases: {
    profile: {},
    discover: { section: HOME_DISCOVER_SECTION },
  },
});
