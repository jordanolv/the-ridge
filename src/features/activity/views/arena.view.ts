import { defineActivityView } from '../activity-views';

export default defineActivityView({ id: 'arena', label: 'Arène', emoji: '🏟️', order: 5, params: ['discipline', 'tab', 'edition', 'match'] });
