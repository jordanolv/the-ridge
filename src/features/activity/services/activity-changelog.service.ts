import type { BotClient } from '../../../bot/client';
import { loadActivitySignals, type ActivitySignals } from '../../../shared/activity/activity-signals.service';
import { loadPatchnotes, type Patchnote } from '../../../shared/patchnotes/patchnotes.service';
import { getBranding } from '../../../shared/config/branding';
import { activityViews } from '../activity-view-catalog';
import { launchableViewIds } from '../activity-views';
import type {
  ActivityUser,
  ChangelogEntry,
  ChangelogSummary,
  DiscoverGuideItem,
  PartyCard,
} from '../activity.types';
import { ActivityPartiesService } from './activity-parties.service';
import { resolveAvailableView } from './view-resolver';

const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`;

function toChangelogEntry(note: Patchnote): ChangelogEntry {
  return {
    version: note.version,
    timestamp: note.timestamp,
    sections: note.sections.map(section => ({
      type: section.type,
      blocks: section.blocks.map(block => ({
        title: block.title,
        items: [...block.items],
      })),
    })),
  };
}

function buildDiscoverGuide(
  signals: ActivitySignals,
  nextParty: PartyCard | null,
  registeredViews: ReadonlySet<string>,
): DiscoverGuideItem[] {
  if (!signals.access.inGuild) return [];

  const guide: DiscoverGuideItem[] = [];
  const totalPacks =
    signals.peakHunters.packs.sentier + signals.peakHunters.packs.falaise + signals.peakHunters.packs.sommet;
  const totalExpeditions =
    signals.peakHunters.expeditions.sentier +
    signals.peakHunters.expeditions.falaise +
    signals.peakHunters.expeditions.sommet;

  if (signals.features.peakHunters) {
    const active =
      signals.peakHunters.owned > 0 || totalPacks > 0 || totalExpeditions > 0 || signals.peakHunters.fragments > 0;
    const targetView = resolveAvailableView(['collection', 'packs'], registeredViews);
    guide.push({
      id: 'peak-hunters',
      title: 'Peak Hunters',
      summary: 'Collectionne 289 sommets du monde entier en passant en vocal et en ouvrant des packs.',
      status: active ? 'active' : 'discover',
      statusDetail: active
        ? `${signals.peakHunters.owned} / ${signals.peakHunters.total} sommets débloqués`
        : 'Aucun sommet débloqué pour le moment',
      discordCommand: signals.commands.peakHunters ? '/peak-hunters' : null,
      targetView,
      actionLabel:
        targetView === 'collection' ? 'Ouvrir la collection' : targetView === 'packs' ? 'Ouvrir les packs' : null,
    });
  }

  if (signals.features.shop || (signals.features.peakHunters && signals.commands.expedition)) {
    const active =
      signals.user.packBudget.spent > 0 ||
      totalExpeditions > 0 ||
      signals.user.hasActiveRental ||
      signals.user.hasCardTheme;
    const targetView = resolveAvailableView(['shop', 'expeditions'], registeredViews);
    const { currencyName, currencySymbol } = getBranding();
    const statusDetail =
      totalExpeditions > 0
        ? `${plural(totalExpeditions, 'expédition')} en stock · ${signals.user.packBudget.remaining} / ${signals.user.packBudget.cap} ${currencySymbol} packs`
        : `Budget packs : ${signals.user.packBudget.remaining} / ${signals.user.packBudget.cap} ${currencySymbol} cette semaine`;
    guide.push({
      id: 'shop-expeditions',
      title: 'Boutique & Expéditions',
      summary: `Dépense tes ${currencyName} en packs ou cosmétiques et lance tes tickets d'expédition.`,
      status: active ? 'active' : 'discover',
      statusDetail,
      discordCommand: signals.commands.shop ? '/shop' : signals.commands.expedition ? '/expedition' : null,
      targetView,
      actionLabel:
        targetView === 'shop' ? 'Ouvrir la boutique' : targetView === 'expeditions' ? 'Voir les expéditions' : null,
    });
  }

  if (signals.features.parties) {
    const joinedNext = Boolean(signals.partyVisible && nextParty?.joined);
    const active = signals.user.partyParticipated > 0 || joinedNext;
    const targetView = resolveAvailableView(['parties'], registeredViews);
    guide.push({
      id: 'parties',
      title: 'Soirées',
      summary: 'Rejoins les soirées jeux du serveur pour jouer ensemble et décrocher des récompenses.',
      status: active ? 'active' : 'discover',
      statusDetail:
        signals.user.partyParticipated > 0
          ? `${plural(signals.user.partyParticipated, 'soirée')} jouée${signals.user.partyParticipated > 1 ? 's' : ''}`
          : joinedNext
            ? 'Inscrit à la prochaine soirée'
            : 'Aucune soirée jouée pour le moment',
      discordCommand: null,
      targetView,
      actionLabel: targetView ? 'Voir les soirées' : null,
    });
  }

  if (signals.features.rocketLeague) {
    const active = signals.rocketLeague.linked || Boolean(signals.rocketLeague.imminentTournament?.joined);
    const targetView = resolveAvailableView(['rocket-league'], registeredViews);
    guide.push({
      id: 'rocket-league',
      title: 'Rocket League',
      summary: 'Relie ton compte Epic pour suivre tes ranks, les tournois Europe et le podium du lundi.',
      status: active ? 'active' : 'discover',
      statusDetail: signals.rocketLeague.linked
        ? `Compte Epic lié (${signals.rocketLeague.epicName ?? 'actif'})`
        : 'Compte Epic non lié',
      discordCommand: signals.commands.rl ? (signals.rocketLeague.linked ? '/rl rank' : '/rl lier') : null,
      targetView,
      actionLabel: targetView ? 'Ouvrir Rocket League' : null,
    });
  }

  if (signals.features.challenges) {
    const active = signals.challenges.userContributedBefore;
    const activeCount = signals.challenges.active.length;
    guide.push({
      id: 'challenges',
      title: 'Challenges Relais',
      summary: 'Relève le défi collectif du jour en postant ta preuve dans le fil pour faire grimper la série.',
      status: active ? 'active' : 'discover',
      statusDetail: active
        ? 'Tu as déjà contribué au relais'
        : activeCount > 0
          ? `${plural(activeCount, 'défi')} en cours sur le serveur`
          : 'Aucun défi publié en ce moment',
      discordCommand: '#challenges',
      targetView: null,
      actionLabel: null,
    });
  }

  if (signals.features.miniGames) {
    const totalPlayed = signals.user.quizAnswered + signals.user.arcadePlayed;
    const active = totalPlayed > 0;
    guide.push({
      id: 'mini-games',
      title: 'Mini-jeux',
      summary: "Tente ta chance chaque jour à l'énigme, au quiz, au bingo, au juste prix ou en duel.",
      status: active ? 'active' : 'discover',
      statusDetail: active
        ? `${plural(totalPlayed, 'partie')} ou quiz joué${totalPlayed > 1 ? 's' : ''}`
        : 'Aucune partie enregistrée pour le moment',
      discordCommand: '/shifumi',
      targetView: null,
      actionLabel: null,
    });
  }

  const profileActive =
    signals.user.hasProfile &&
    (signals.user.weeklyPoints > 0 ||
      signals.user.lastWeekPoints > 0 ||
      signals.user.totalMsg > 0 ||
      signals.user.voiceTime > 0);
  const profileView = resolveAvailableView(['profile', 'stats'], registeredViews);
  guide.push({
    id: 'profile-payroll',
    title: signals.features.payroll ? 'Profil & Paie hebdo' : 'Profil & Activité',
    summary: signals.features.payroll
      ? 'Suis ton niveau, ton activité de la semaine et ta paie hebdomadaire versée chaque lundi.'
      : 'Suis ton niveau, tes classements et ton activité vocale et écrite sur le serveur.',
    status: profileActive ? 'active' : 'discover',
    statusDetail: signals.user.hasProfile
      ? `Niveau ${signals.user.level} · ${signals.user.weeklyPoints} pts cette semaine`
      : 'Profil pas encore activé',
    discordCommand: signals.commands.me ? '/me' : null,
    targetView: profileView,
    actionLabel:
      profileView === 'profile' ? 'Ouvrir mon profil' : profileView === 'stats' ? 'Voir mes stats' : null,
  });

  return guide;
}

export interface BuildChangelogInput {
  patchnotes: readonly Patchnote[];
  signals: ActivitySignals;
  nextParty: PartyCard | null;
  registeredViews: readonly string[];
}

export function buildChangelogSummary({
  patchnotes,
  signals,
  nextParty,
  registeredViews,
}: BuildChangelogInput): ChangelogSummary {
  const entries = patchnotes.map(toChangelogEntry);
  const latest = entries.length > 0 ? entries[entries.length - 1] : null;
  const history = entries.length > 1 ? entries.slice(0, -1).reverse() : [];
  const guide = buildDiscoverGuide(signals, nextParty, new Set(registeredViews));

  return {
    latestVersion: latest?.version ?? null,
    latest,
    history,
    guide,
  };
}

export class ActivityChangelogService {
  static async summary(user: ActivityUser, client?: BotClient): Promise<ChangelogSummary> {
    const [patchnotes, signals, nextParty] = await Promise.all([
      loadPatchnotes().catch(() => []),
      loadActivitySignals(user.id, client),
      ActivityPartiesService.next(user.id),
    ]);

    return buildChangelogSummary({
      patchnotes,
      signals,
      nextParty,
      registeredViews: launchableViewIds(activityViews()),
    });
  }
}
