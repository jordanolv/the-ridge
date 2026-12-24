import { defineActivityView } from '../activity-views';

export default defineActivityView({
  id: 'rocket-league',
  label: 'Rocket League',
  emoji: '🚀',
  order: 60,
  params: ['section', 'tab', 'edition', 'match'],
});
