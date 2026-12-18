export const LOG_FEATURE = 'rocket-league';
export const RL_TOURNAMENT_BUTTON_PREFIX = 'rl:tournament';
export const TEST_TOURNAMENT_ID_PREFIX = 'test-';
export const TEST_TITLE_PREFIX = '[TEST]';
export const TEST_LOOKAHEAD_S = 7 * 24 * 3600;
export const TEST_FALLBACK_LEAD_S = 3600;
export const SECOND_CHANCE_DELAY_S = 15 * 60;

export const PRIME_BASE_URL = 'https://prime.rocketplanet.gg';
export const PRIME_TIMEOUT_MS = 30_000;
export const SCHEDULE_REGION = 'EU';

export const HOUR_S = 3600;
export const DAY_S = 24 * HOUR_S;

export const SCHEDULE_SYNC_TIMES = ['09:30', '15:30', '21:30'];
export const SCHEDULE_SYNC_WINDOW_S = 30 * 60;
export const ANNOUNCE_LEAD_S = 30 * 60;
export const ANNOUNCEMENT_DELETIONS_PER_TICK = 10;
export const ANNOUNCEMENT_DELETION_CLAIM_S = 5 * 60;
export const FALLBACK_OFFSET_S = 7 * DAY_S;
export const FALLBACK_HORIZON_S = DAY_S;
export const TOURNAMENT_RETENTION_S = 21 * DAY_S;

export const CREDITS_CURRENCY_ID = 13;
export const SHOP_TYPES = ['Featured', 'Bundle', 'ESports'];
export const RL_SHOP_BUTTON_PREFIX = 'rl:shop';
export const SHOP_SNAPSHOT_RETENTION_S = 14 * DAY_S;
export const SHOP_ITEMS_PER_IMAGE = 16;
export const SHOP_MAX_IMAGES = 6;
export const SHOP_MAX_SECTIONS = 25;
export const SHOP_RENDER_CACHE_S = 10 * 60;
export const PRODUCTS_PER_REQUEST = 10;
export const DEFAULT_SHOP_POST_TIME = '21:00';
export const SHOP_RETRY_DELAY_S = 15 * 60;

export const DEFAULT_MODES = ['Soccar', 'Hoops', 'Snow Day', 'Rumble', 'Dropshot', 'Heatseeker', 'Pentathlon'];
export const TEAM_SIZES = [1, 2, 3, 4];

export const RL_RANKS_TIME = '10:00';
export const RL_RANKS_TICK_CRON = '15 */10 * * * *';
export const SKILLS_CACHE_S = 10 * 60;
export const STATS_CACHE_S = 30 * 60;
export const SKILLS_PER_REQUEST = 100;
export const PRIME_CALL_SPACING_MS = 400;
export const BASELINE_MAX_AGE_S = 8 * DAY_S;
export const PODIUM_SIZE = 3;
export const PODIUM_MAX_ATTEMPTS = 6;
export const PODIUM_RESUME_WINDOW_S = 7 * DAY_S;
export const REWARD_PENDING_STALE_S = 15 * 60;
export const LEADERBOARD_SIZE = 5;
export const DEFAULT_PODIUM_MIN_WINS = 5;
export const PODIUM_REWARD_MAX = 50;
export const PODIUM_WEEKLY_BUDGET = 150;
export const DEFAULT_PODIUM_REWARDS = { wins: [15, 10, 5], mmr: [30, 20, 10], mvp: [30, 20, 10] };
