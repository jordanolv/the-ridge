import { defineActivityView } from '../activity-views';

export default defineActivityView({ id: 'stats', label: 'Stats & classements', emoji: '📊', order: 30, params: ['section', 'board'] });
