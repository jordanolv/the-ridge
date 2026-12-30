import { Client } from 'discord.js';
import { UserCronManager } from '../../features/user/cron';
import { PeakHuntersCronManager } from '../../features/peak-hunters/cron';
import { WeeklyCronManager } from './weekly-cron-manager';
import { QuizCronManager } from '../../features/quiz/cron';
import { GamesMidnightCron } from './games-midnight.cron';
import { ShopCronManager } from '../../features/shop/cron';
import { ChallengesCronManager } from '../../features/challenges/cron';
import { RocketLeagueCronManager } from '../../features/rocket-league/cron';
import { ActivityCronManager } from '../../features/activity/cron';
import { HighlightsCronManager } from '../../features/highlights/cron';
import { ChristmasGiftCronManager } from '../../features/christmas-gift/cron';
import { ArenaCronManager } from '../../features/arena/cron';
import { TcgCronManager } from '../../features/tcg/cron';
import { ExpeditionCronManager } from '../../features/expedition/cron';
import { GamesHubCronManager } from '../../features/games-hub/cron';
import { RefugeCronManager } from '../../features/refuge/cron';
import { MemberPhotosCronManager } from '../../features/member-photos/cron';
import { BaseCronManager, IStartStoppable } from './base-cron-manager';
import { BotClient } from '../../bot/client';
import { isRocketLeagueEnabled } from '../config/features';

export class CronManager extends BaseCronManager {
    private userCronManager: UserCronManager;
    private mountainCronManager: PeakHuntersCronManager;
    private weeklyCronManager: WeeklyCronManager;
    private quizCronManager: QuizCronManager;
    private shopCronManager: ShopCronManager;
    private challengesCronManager: ChallengesCronManager;
    private rocketLeagueCronManager?: RocketLeagueCronManager;

    constructor(client: BotClient) {
        super(client, 'global');

        this.userCronManager = new UserCronManager(client);
        this.mountainCronManager = new PeakHuntersCronManager(client);
        this.weeklyCronManager = new WeeklyCronManager(client);
        this.quizCronManager = new QuizCronManager(client);
        this.shopCronManager = new ShopCronManager(client);
        this.challengesCronManager = new ChallengesCronManager(client);

        this.addCron(this.userCronManager);
        this.addCron(this.mountainCronManager);
        this.addCron(this.weeklyCronManager);
        this.addCron(this.quizCronManager);
        this.addCron(new GamesMidnightCron(client));
        this.addCron(this.shopCronManager);
        this.addCron(this.challengesCronManager);
        if (isRocketLeagueEnabled()) {
            this.rocketLeagueCronManager = new RocketLeagueCronManager(client);
            this.addCron(this.rocketLeagueCronManager);
        }
        this.addCron(new ArenaCronManager(client));
        this.addCron(new ActivityCronManager(client));
        this.addCron(new HighlightsCronManager(client));
        this.addCron(new ChristmasGiftCronManager(client));
        this.addCron(new TcgCronManager(client));
        this.addCron(new ExpeditionCronManager(client));
        this.addCron(new GamesHubCronManager(client));
        this.addCron(new RefugeCronManager(client));
        this.addCron(new MemberPhotosCronManager(client));
    }

    public getUserCronManager(): UserCronManager {
        return this.userCronManager;
    }
} 