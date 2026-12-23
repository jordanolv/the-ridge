import type { BotClient } from '../../../bot/client';
import {
  loadActivitySignals,
  type ActivitySignals,
  type SignalTierName,
} from '../../../shared/activity/activity-signals.service';
import { loadPatchnotes } from '../../../shared/patchnotes/patchnotes.service';
import { getBranding } from '../../../shared/config/branding';
import { PARIS_TZ } from '../../../shared/time/day-split';
import { activityViews } from '../activity-view-catalog';
import { launchableViewIds } from '../activity-views';
import { isActivityAdmin } from './activity-admin-access.runtime';
import type {
  ActivityUser,
  ExpeditionTierName,
  HomeActionCard,
  HomeEmptyState,
  HomeEmptyTip,
  HomeSummary,
  PartyCard,
  RarityProgress,
} from '../activity.types';
import { ActivityPartiesService } from './activity-parties.service';
import { rarityInfo } from './rarities';
import { resolveAvailableView } from './view-resolver';
import { tcgGateway } from '../../../shared/tcg';

const MAX_ACTIONS = 4;

const TIER_LABELS: Record<SignalTierName, string> = {
  sentier: 'Sentier',
  falaise: 'Falaise',
  sommet: 'Sommet',
};

const TIERS: ExpeditionTierName[] = ['sentier', 'falaise', 'sommet'];

const parisTimeFormat = new Intl.DateTimeFormat('fr-FR', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: PARIS_TZ,
});

const parisShortDateFormat = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: PARIS_TZ,
});

const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`;

function tierBreakdown(counts: Record<ExpeditionTierName, number>): string {
  return TIERS.filter(tier => counts[tier] > 0)
    .map(tier => `${counts[tier]} ${TIER_LABELS[tier]}`)
    .join(' · ');
}

function sumTiers(counts: Record<ExpeditionTierName, number>): number {
  return TIERS.reduce((total, tier) => total + counts[tier], 0);
}

function buildRarityProgress(signals: ActivitySignals): RarityProgress[] {
  return signals.peakHunters.byRarity.map(entry => ({
    ...rarityInfo(entry.id),
    owned: entry.owned,
    total: entry.total,
  }));
}

function buildActions(
  signals: ActivitySignals,
  visibleParty: PartyCard | null,
  registeredViews: ReadonlySet<string>,
): HomeActionCard[] {
  const candidates: HomeActionCard[] = [];

  if (signals.user.dailyAvailable) {
    candidates.push({
      id: 'daily',
      kind: 'daily',
      category: 'reward',
      priority: 10,
      title: 'Récompense du jour disponible',
      subtitle: `Récupère tes ${getBranding().currencyName}, ton XP et peut-être des expéditions.`,
      badge: 'Récompense',
      targetView: null,
      actionLabel: 'Réclamer mon daily',
      discordCommand: '/daily',
    });
  }

  const totalPacks = sumTiers(signals.peakHunters.packs);
  if (totalPacks > 0 && signals.features.peakHunters) {
    const targetView = resolveAvailableView(['packs'], registeredViews);
    candidates.push({
      id: 'packs',
      kind: 'packs',
      category: 'reward',
      priority: 20,
      title: `${plural(totalPacks, 'pack')} prêt${totalPacks > 1 ? 's' : ''} à ouvrir`,
      subtitle: tierBreakdown(signals.peakHunters.packs),
      badge: 'Peak Hunters',
      targetView,
      actionLabel: targetView ? 'Ouvrir mes packs' : undefined,
      discordCommand: targetView ? undefined : '/peak-hunters',
    });
  }

  const totalExpeditions = sumTiers(signals.peakHunters.expeditions);
  if (totalExpeditions > 0 && signals.features.peakHunters && signals.commands.expedition) {
    const targetView = resolveAvailableView(['expeditions'], registeredViews);
    candidates.push({
      id: 'expeditions',
      kind: 'expeditions',
      category: 'reward',
      priority: 30,
      title: `${plural(totalExpeditions, 'expédition')} disponible${totalExpeditions > 1 ? 's' : ''}`,
      subtitle: tierBreakdown(signals.peakHunters.expeditions),
      badge: 'Expéditions',
      targetView,
      actionLabel: targetView ? 'Lancer une expédition' : undefined,
      discordCommand: targetView ? undefined : '/expedition',
    });
  }

  const relayChallenge = signals.features.challenges
    ? signals.challenges.active.find(challenge => challenge.needsProofToday)
    : undefined;
  if (relayChallenge) {
    const targetText = `${relayChallenge.currentTarget}${relayChallenge.unit ? ` ${relayChallenge.unit}` : ''}`;
    const rewardText = relayChallenge.rewardAmount > 0 ? ` · +${relayChallenge.rewardAmount} ${getBranding().currencySymbol}` : '';
    candidates.push({
      id: `challenge:${relayChallenge.id}`,
      kind: 'challenge',
      category: 'event',
      priority: 40,
      title: relayChallenge.title,
      subtitle: `Preuve attendue aujourd'hui : palier ${targetText} (série ${relayChallenge.streak})${rewardText}`,
      badge: 'Challenge Relais',
      targetView: null,
      discordCommand: '#challenges',
    });
  }

  if (signals.enigme.actionable) {
    const endsText = signals.enigme.endsAt
      ? `Ouverte jusqu'à ${parisTimeFormat.format(signals.enigme.endsAt)} · réponses et chronos secrets jusqu'à la révélation.`
      : "Énigme active aujourd'hui · réponses et chronos secrets jusqu'à la révélation.";
    candidates.push({
      id: 'enigme',
      kind: 'enigme',
      category: 'event',
      priority: 50,
      title: 'Énigme du jour en cours',
      subtitle: endsText,
      badge: 'Énigme',
      targetView: null,
      discordCommand: 'Salon jeux',
    });
  }

  if (signals.quiz.actionable) {
    const themeText =
      signals.quiz.themeCount > 1
        ? `${signals.quiz.themeCount} thèmes au choix`
        : 'Question spéciale du jour';
    const endsText = signals.quiz.endsAt ? ` · récap à ${parisTimeFormat.format(signals.quiz.endsAt)}` : '';
    candidates.push({
      id: 'quiz',
      kind: 'quiz',
      category: 'event',
      priority: 55,
      title: 'Question du jour ouverte',
      subtitle: `${themeText}${endsText}`,
      badge: 'Quiz',
      targetView: null,
      discordCommand: 'Salon jeux',
    });
  }

  if (signals.rocketLeague.enabled && signals.rocketLeague.imminentTournament) {
    const tournament = signals.rocketLeague.imminentTournament;
    const targetView = resolveAvailableView(['rocket-league'], registeredViews);
    candidates.push({
      id: `rl-tournament:${tournament.id}`,
      kind: 'rl-tournament',
      category: 'event',
      priority: 60,
      title: `Tournoi Rocket League · ${tournament.mode}`,
      subtitle: `Coup d'envoi à ${parisTimeFormat.format(tournament.startsAt)} · ${tournament.joined ? 'Tu es inscrit' : 'Inscriptions ouvertes'}`,
      badge: tournament.joined ? 'Inscrit' : 'Imminent',
      targetView,
      actionLabel: targetView ? 'Voir Rocket League' : undefined,
      discordCommand: targetView ? undefined : '/rl rank',
    });
  }

  if (visibleParty) {
    const targetView = resolveAvailableView(['parties'], registeredViews);
    const when =
      visibleParty.status === 'started' ? 'En cours' : parisShortDateFormat.format(visibleParty.startsAt);
    const membership = visibleParty.joined ? 'Inscrit' : 'Non inscrit';
    candidates.push({
      id: `party:${visibleParty.id}`,
      kind: 'party',
      category: 'party',
      priority: 70,
      title: visibleParty.name,
      subtitle: `${when} · ${visibleParty.game} · ${membership}`,
      badge: visibleParty.status === 'started' ? 'En cours' : visibleParty.joined ? 'Inscrit' : 'Prochaine soirée',
      targetView,
      actionLabel: targetView ? 'Voir les soirées' : undefined,
    });
  }

  if (signals.rocketLeague.enabled && !signals.rocketLeague.linked && signals.commands.rl) {
    const targetView = resolveAvailableView(['rocket-league'], registeredViews);
    candidates.push({
      id: 'rl-link',
      kind: 'rl-link',
      category: 'setup',
      priority: 90,
      title: 'Relie ton compte Rocket League',
      subtitle: 'Utilise /rl lier avec ton pseudo Epic pour suivre tes ranks et le podium du lundi.',
      badge: 'Rocket League',
      targetView,
      actionLabel: targetView ? 'Ouvrir Rocket League' : undefined,
      discordCommand: '/rl lier',
    });
  }

  return candidates.sort((a, b) => a.priority - b.priority).slice(0, MAX_ACTIONS);
}

function isNewMember(signals: ActivitySignals): boolean {
  if (!signals.user.hasProfile) return true;
  const totalPacks = sumTiers(signals.peakHunters.packs);
  const totalExpeditions = sumTiers(signals.peakHunters.expeditions);
  return (
    signals.peakHunters.owned === 0 &&
    totalPacks === 0 &&
    totalExpeditions === 0 &&
    signals.user.partyParticipated === 0 &&
    !signals.rocketLeague.linked &&
    signals.user.totalDailies === 0 &&
    signals.user.weeklyPoints === 0 &&
    signals.user.arcadePlayed === 0 &&
    signals.user.quizAnswered === 0
  );
}

function buildEmptyState(
  signals: ActivitySignals,
  actions: HomeActionCard[],
  registeredViews: ReadonlySet<string>,
): HomeEmptyState | null {
  const { brandName, currencyName, currencySymbol } = getBranding();

  if (!signals.access.inGuild) {
    return {
      variant: 'new-member',
      title: 'Accès limité au serveur',
      description: `Rejoins le serveur Discord ${brandName} pour débloquer ton profil et les activités.`,
      tips: [],
    };
  }

  const urgentActions = actions.filter(action => action.category !== 'setup');

  if (isNewMember(signals)) {
    const tips: HomeEmptyTip[] = [];

    const earnDetail = signals.features.payroll
      ? 'Participe en vocal, écris des messages et joue aux mini-jeux pour toucher ta paie chaque lundi.'
      : `Participe en vocal, écris des messages et joue aux mini-jeux pour accumuler des ${currencyName}.`;
    const statsView = resolveAvailableView(['stats'], registeredViews);
    tips.push({
      id: 'earn-rc',
      title: `Gagner des ${currencyName}`,
      detail: earnDetail,
      targetView: statsView,
      actionLabel: statsView ? 'Voir mes stats' : undefined,
      discordCommand: signals.commands.daily ? '/daily' : undefined,
    });

    if (signals.features.peakHunters || signals.features.shop) {
      const packView = resolveAvailableView(['shop', 'packs', 'collection'], registeredViews);
      tips.push({
        id: 'first-pack',
        title: 'Obtenir ton premier pack',
        detail: 'Passe en vocal, réclame ton /daily ou passe en boutique pour ouvrir tes premières montagnes.',
        targetView: packView,
        actionLabel:
          packView === 'shop'
            ? 'Ouvrir la boutique'
            : packView === 'packs'
              ? 'Voir les packs'
              : packView === 'collection'
                ? 'Explorer la collection'
                : undefined,
        discordCommand: signals.features.shop ? '/shop' : '/peak-hunters',
      });
    }

    if (signals.features.parties) {
      const partiesView = resolveAvailableView(['parties'], registeredViews);
      tips.push({
        id: 'join-party',
        title: 'Rejoindre une soirée',
        detail: 'Retrouve les prochaines soirées jeux du serveur et inscris-toi en un clic.',
        targetView: partiesView,
        actionLabel: partiesView ? 'Voir les soirées' : undefined,
      });
    } else {
      const discoverView = resolveAvailableView(['discover'], registeredViews);
      if (discoverView) {
        tips.push({
          id: 'explore-discover',
          title: 'Découvrir les parcours du serveur',
          detail: `Parcours le guide interactif et les dernières nouveautés de ${brandName}.`,
          targetView: discoverView,
          actionLabel: 'Ouvrir Nouveautés',
        });
      }
    }

    return {
      variant: 'new-member',
      title: 'Bienvenue au camp de base',
      description: signals.user.hasProfile
        ? `Ton profil est prêt : voici par où commencer sur ${brandName}.`
        : 'Écris un message sur le serveur ou passe en vocal pour activer ton profil, puis explore tes premiers parcours.',
      tips: tips.slice(0, 3),
    };
  }

  if (urgentActions.length > 0) return null;

  const tips: HomeEmptyTip[] = [];

  if (signals.features.shop && signals.user.packBudget.remaining > 0) {
    const shopView = resolveAvailableView(['shop'], registeredViews);
    tips.push({
      id: 'pack-budget',
      title: 'Budget packs de la semaine',
      detail: `Il te reste ${signals.user.packBudget.remaining} / ${signals.user.packBudget.cap} ${currencySymbol} de budget packs cette semaine.`,
      targetView: shopView,
      actionLabel: shopView ? 'Ouvrir la boutique' : undefined,
      discordCommand: shopView ? undefined : '/shop',
    });
  }

  if (signals.features.peakHunters) {
    const collectionView = resolveAvailableView(['collection'], registeredViews);
    tips.push({
      id: 'collection-progress',
      title: 'Avancer ta collection',
      detail: `${signals.peakHunters.owned} / ${signals.peakHunters.total} sommets débloqués · ${signals.peakHunters.fragments} / ${signals.peakHunters.fragmentsPerExpedition} fragments.`,
      targetView: collectionView,
      actionLabel: collectionView ? 'Voir la collection' : undefined,
    });
  }

  const discoverView = resolveAvailableView(['discover'], registeredViews);
  if (discoverView) {
    tips.push({
      id: 'discover-whats-new',
      title: 'Nouveautés & Découverte',
      detail: 'Consulte les derniers patchnotes et les fonctions encore à explorer sur le serveur.',
      targetView: discoverView,
      actionLabel: 'Voir les nouveautés',
    });
  }

  return {
    variant: 'caught-up',
    title: 'Tu es à jour !',
    description: 'Aucune récompense ni événement urgent en attente pour le moment.',
    tips: tips.slice(0, 3),
  };
}

export interface BuildHomeInput {
  user: ActivityUser;
  signals: ActivitySignals;
  nextParty: PartyCard | null;
  latestVersion: string | null;
  registeredViews: readonly string[];
  isAdmin?: boolean;
  tcgEnabled?: boolean;
}

export function buildHomeSummary({
  user,
  signals,
  nextParty,
  latestVersion,
  registeredViews,
  isAdmin = false,
  tcgEnabled = false,
}: BuildHomeInput): HomeSummary {
  const viewSet = new Set(registeredViews);
  const visibleParty = signals.partyVisible ? nextParty : null;
  const actions = buildActions(signals, visibleParty, viewSet);
  const emptyState = buildEmptyState(signals, actions, viewSet);

  return {
    user,
    isAdmin,
    tcgEnabled,
    profile: signals.user.hasProfile
      ? {
          level: signals.user.level,
          xp: {
            current: Math.round(signals.user.xp.current),
            required: Math.round(signals.user.xp.required),
          },
          money: Math.round(signals.user.money),
          streak: signals.user.streak,
          weeklyPoints: signals.user.weeklyPoints,
          lastWeekPoints: signals.user.lastWeekPoints,
          packBudget: signals.user.packBudget,
        }
      : null,
    peakHunters: {
      owned: signals.peakHunters.owned,
      total: signals.peakHunters.total,
      byRarity: buildRarityProgress(signals),
      packs: signals.peakHunters.packs,
      expeditions: signals.peakHunters.expeditions,
      fragments: signals.peakHunters.fragments,
      fragmentsPerExpedition: signals.peakHunters.fragmentsPerExpedition,
    },
    nextParty: visibleParty,
    actions,
    emptyState,
    latestVersion,
    availableViews: [...viewSet],
  };
}

export class ActivityHomeService {
  static async summary(user: ActivityUser, client?: BotClient): Promise<HomeSummary> {
    const [signals, nextParty, patchnotes, isAdmin, tcgEnabled] = await Promise.all([
      loadActivitySignals(user.id, client),
      ActivityPartiesService.next(user.id),
      loadPatchnotes().catch(() => []),
      client ? isActivityAdmin(client, user.id).catch(() => false) : false,
      tcgGateway.peakHuntersRetired().catch(() => false),
    ]);
    const latestVersion = patchnotes.length > 0 ? patchnotes[patchnotes.length - 1].version : null;

    return buildHomeSummary({
      user,
      signals,
      nextParty,
      latestVersion,
      registeredViews: launchableViewIds(activityViews()),
      isAdmin,
      tcgEnabled,
    });
  }
}
