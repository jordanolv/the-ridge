import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  MediaGalleryBuilder,
  MediaGalleryItemBuilder,
  MessageFlags,
  SeparatorBuilder,
  TextDisplayBuilder,
} from 'discord.js';
import {
  EXPEDITION_CATEGORIES,
  EXPEDITION_CATEGORY_META,
  EXPEDITION_RARITIES,
  type ExpeditionCategory,
  type ExpeditionCategoryRules,
  type ExpeditionRules,
  type ExpeditionRun,
  type MountainRarity,
} from '../expedition.types';
import { rc } from '../../../shared/economy/currency';

export const EXPEDITION_LAUNCH_PREFIX = 'expedition:launch:';

export const expeditionLaunchId = (category: ExpeditionCategory) => `${EXPEDITION_LAUNCH_PREFIX}${category}`;

export interface ExpeditionRarityLabel {
  label: string;
  emoji: string;
}

export interface ExpeditionMountainView {
  label: string;
  altitude: string;
  countries: string;
  image: string;
  rarity: ExpeditionRarityLabel;
  color: number;
}

export type ExpeditionComponent = ContainerBuilder | ActionRowBuilder<ButtonBuilder>;

const PROGRESS_SEGMENTS = 12;
const BLURRED_IMAGE = 'e_blur:1600,c_fill,w_800,h_450,q_auto,f_jpg/';

const seconds = (date: Date | number) => Math.floor(Number(date) / 1000);

export function formatDuration(minutes: number): string {
  if (minutes < 1) return 'moins d’une minute';
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${String(rest).padStart(2, '0')}`;
}

export function progressBar(ratio: number): string {
  const clamped = Math.min(1, Math.max(0, ratio));
  const filled = Math.round(clamped * PROGRESS_SEGMENTS);
  return `${'▰'.repeat(filled)}${'▱'.repeat(PROGRESS_SEGMENTS - filled)} ${Math.floor(clamped * 100)} %`;
}

/** La destination reste une surprise jusqu'au retour : l'aperçu privé ne montre qu'une silhouette floutée. */
export function blurredMountainImage(url: string): string {
  return url.includes('/image/upload/') ? url.replace('/image/upload/', `/image/upload/${BLURRED_IMAGE}`) : url;
}

function oddsLine(rules: ExpeditionCategoryRules, rarityLabel: (rarity: MountainRarity) => ExpeditionRarityLabel): string {
  const total = EXPEDITION_RARITIES.reduce((sum, rarity) => sum + rules.rarityWeights[rarity], 0);
  return EXPEDITION_RARITIES.filter(rarity => rules.rarityWeights[rarity] > 0)
    .map(rarity => `${rarityLabel(rarity).emoji} ${rarityLabel(rarity).label} ${Math.round((rules.rarityWeights[rarity] / total) * 100)} %`)
    .join(' · ');
}

const fragmentsRange = ({ min, max }: ExpeditionCategoryRules['fragments']) => (min === max ? `${min}` : `${min} à ${max}`);

/** `balance` : solde du membre quand le départ est payant (bot de test) ; absent, aucun tarif n'est affiché. */
export function expeditionPicker(rules: ExpeditionRules, rarityLabel: (rarity: MountainRarity) => ExpeditionRarityLabel, balance: number | null = null): ExpeditionComponent[] {
  const charged = balance !== null;
  const lines = EXPEDITION_CATEGORIES.map(category => {
    const meta = EXPEDITION_CATEGORY_META[category];
    const rule = rules[category];
    const price = charged ? ` · **${rule.proposedPrice}** ${rc()}` : '';
    return [
      `${meta.emoji} **${meta.label}** · ${formatDuration(rule.durationMinutes)}${price}`,
      `-# ${oddsLine(rule, rarityLabel)}`,
      `-# 🧩 ${fragmentsRange(rule.fragments)} fragments TCG · 🎴 ${rule.boosterChancePercent} % de chance de booster`,
    ].join('\n');
  });
  const container = new ContainerBuilder()
    .setAccentColor(EXPEDITION_CATEGORY_META.falaise.color)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        '## 🏔️ Expédition\nChoisis ta destination. Une montagne t’attend au bout : tu la découvres au retour, annoncée dans le salon d’activité avec tes gains.',
      ),
    )
    .addSeparatorComponents(new SeparatorBuilder())
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join('\n\n')));
  if (charged) container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# Le tarif est débité au départ. Ton solde : **${balance}** ${rc()}.`));
  const buttons = EXPEDITION_CATEGORIES.map(category =>
    new ButtonBuilder()
      .setCustomId(expeditionLaunchId(category))
      .setStyle(ButtonStyle.Secondary)
      .setEmoji(EXPEDITION_CATEGORY_META[category].emoji)
      .setLabel(
        `${EXPEDITION_CATEGORY_META[category].label} · ${formatDuration(rules[category].durationMinutes)}${charged ? ` · ${rules[category].proposedPrice} 💰` : ''}`,
      ),
  );
  return [container, new ActionRowBuilder<ButtonBuilder>().addComponents(buttons)];
}

export interface ExpeditionProgressInput {
  run: ExpeditionRun;
  mountain: ExpeditionMountainView;
  now: number;
  disappearsAt: number;
  justStarted?: boolean;
}

export function expeditionProgress({ run, mountain, now, disappearsAt, justStarted = false }: ExpeditionProgressInput): ExpeditionComponent[] {
  const meta = EXPEDITION_CATEGORY_META[run.category];
  const total = run.endsAt.getTime() - run.startedAt.getTime();
  const left = run.endsAt.getTime() - now;
  const title = justStarted ? `## ${meta.emoji} C’est parti pour l’expédition ${meta.label} !` : `## ${meta.emoji} Expédition ${meta.label} en cours`;
  const payment =
    run.status === 'paying' ? '\n-# Débit du départ en cours de vérification.' : justStarted && run.price > 0 ? `\n-# ${run.price} ${rc()} débités pour ce départ.` : '';
  const timing =
    left > 0
      ? `⏳ Temps restant : **${formatDuration(Math.ceil(left / 60_000))}** · retour <t:${seconds(run.endsAt)}:R>`
      : '⏳ Retour imminent : ton annonce arrive dans le salon d’activité.';
  const container = new ContainerBuilder()
    .setAccentColor(meta.color)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(`${title}\nDestination secrète : une montagne ${mountain.rarity.emoji} ${mountain.rarity.label}.`));
  if (mountain.image) {
    container.addMediaGalleryComponents(
      new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(blurredMountainImage(mountain.image)).setDescription('Destination secrète')),
    );
  }
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      [`\`${progressBar(total > 0 ? 1 - left / total : 1)}\``, `${timing}${payment}`, `-# Ce message s’efface <t:${seconds(disappearsAt)}:R>.`].join('\n'),
    ),
  );
  return [container];
}

export function expeditionFundsNotice(category: ExpeditionCategory, price: number, balance: number): ExpeditionComponent[] {
  const meta = EXPEDITION_CATEGORY_META[category];
  return [
    new ContainerBuilder()
      .setAccentColor(meta.color)
      .addTextDisplayComponents(
        new TextDisplayBuilder().setContent(
          `## ${meta.emoji} Solde insuffisant\nL’expédition ${meta.label} coûte **${price}** ${rc()}, tu en as **${balance}**. Rien n’a été débité.`,
        ),
      ),
  ];
}

export const expeditionDepartureNonce = (runId: string) => `d${runId.slice(0, 24)}`;

export function expeditionDeparture(run: ExpeditionRun): ContainerBuilder {
  const meta = EXPEDITION_CATEGORY_META[run.category];
  const durationMinutes = Math.max(0, Math.round((run.endsAt.getTime() - run.startedAt.getTime()) / 60_000));
  return new ContainerBuilder()
    .setAccentColor(meta.color)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `## ${meta.emoji} Départ en expédition ${meta.label}`,
          `<@${run.userId}> part en expédition pour **${formatDuration(durationMinutes)}**.`,
          `-# ⏳ Retour <t:${seconds(run.endsAt)}:R>`,
        ].join('\n'),
      ),
    );
}

export function expeditionDeparturePayload(run: ExpeditionRun) {
  return {
    components: [expeditionDeparture(run)],
    flags: MessageFlags.IsComponentsV2 as const,
    allowedMentions: { parse: [] },
    nonce: expeditionDepartureNonce(run.runId),
    enforceNonce: true,
  };
}

export interface ExpeditionReturnInput {
  run: ExpeditionRun;
  mountain: ExpeditionMountainView;
  tcgOpen: boolean;
}

export function expeditionGains(run: ExpeditionRun, tcgOpen: boolean): string {
  const gains = [`🧩 **${run.draw.fragments}** fragment${run.draw.fragments > 1 ? 's' : ''} TCG`];
  if (run.draw.booster) gains.push('🎴 **1 booster au choix**');
  const note = tcgOpen ? '' : '\n-# Mis de côté jusqu’à l’ouverture de Ridge TCG.';
  return `**Gains** : ${gains.join(' · ')}${note}`;
}

export function expeditionReturn({ run, mountain, tcgOpen }: ExpeditionReturnInput): ContainerBuilder {
  const meta = EXPEDITION_CATEGORY_META[run.category];
  const discovery = run.arrivedNew === false ? '-# Déjà dans sa collection.' : '🆕 Nouvelle montagne dans sa collection !';
  return new ContainerBuilder()
    .setAccentColor(mountain.color)
    .addTextDisplayComponents(
      new TextDisplayBuilder().setContent(
        [
          `<@${run.userId}> est rentré·e de son expédition ${meta.emoji} ${meta.label} !`,
          `## ${mountain.label}`,
          `${mountain.rarity.emoji} ${mountain.rarity.label} · ${mountain.altitude}${mountain.countries ? ` · ${mountain.countries}` : ''}`,
          discovery,
        ].join('\n'),
      ),
    )
    .addMediaGalleryComponents(new MediaGalleryBuilder().addItems(new MediaGalleryItemBuilder().setURL(mountain.image).setDescription(mountain.label)))
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(expeditionGains(run, tcgOpen)));
}

/** Seul le membre rentré est mentionné, et il l'est vraiment : la notification fait office de « réclamer ». */
export function expeditionReturnPayload(run: ExpeditionRun, mountain: ExpeditionMountainView, tcgOpen: boolean) {
  return {
    components: [expeditionReturn({ run, mountain, tcgOpen })],
    flags: MessageFlags.IsComponentsV2 as const,
    allowedMentions: { parse: [], users: [run.userId] },
    nonce: run.runId,
    enforceNonce: true,
  };
}
