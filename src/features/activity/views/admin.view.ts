import { defineActivityView } from '../activity-views';

export default defineActivityView({ id: 'admin', label: 'Admin', emoji: '⚙️', order: 1000, params: ['section', 'page'], audience: 'admins' });
