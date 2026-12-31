import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  LabelBuilder,
  ModalBuilder,
  SectionBuilder,
  SeparatorBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  TextDisplayBuilder,
  TextInputBuilder,
  TextInputStyle,
  ThumbnailBuilder,
  User,
} from 'discord.js';
import {
  COLOR_PRESETS,
  MAX_QUANTITY,
  PACK_WEEKLY_BUDGET,
  SHOP_CATEGORIES,
  colorVariantId,
  formatHex,
  itemsOf,
  packTierOf,
  permanentId,
  quantityLabel,
  type ShopCategoryId,
  type ShopItem,
  type ShopVariant,
  type ShopWallet,
} from '../catalog';
import { packOpenId } from '../../peak-hunters/services/pack.service';
import type { ExpeditionTier } from '../../peak-hunters/types/peak-hunters.types';
import { activityLaunchButtonId } from '../../../shared/activity/launch-button';
import { rc } from '../../../shared/economy/currency';

export const SHOP_PREFIX = 'shop';
const ACCENT = 0x2ecc71;

function viewId(itemId: string, variantId: string | undefined, qty: number): string {
  return `${SHOP_PREFIX}:view:${itemId}:${variantId ?? '_'}:${qty}`;
}

export const COLOR_MODAL_ID = `${SHOP_PREFIX}:color`;
export const COLOR_PRIMARY_INPUT = 'primary';
export const COLOR_SECONDARY_INPUT = 'secondary';

function homeId(category: ShopCategoryId, qty = 1): string {
  return `${SHOP_PREFIX}:home:${category}:_:${qty}`;
}

/** Un consommable s'achète en un clic depuis le catalogue ; une location passe par l'écran de l'article. */
function catalogButtonId(item: ShopItem, qty: number): string {
  return item.durationDays || permanentId(item) ? viewId(item.id, undefined, 1) : buyId(item.id, undefined, qty);
}

function buyId(itemId: string, variantId: string | undefined, qty: number): string {
  return `${SHOP_PREFIX}:buy:${itemId}:${variantId ?? '_'}:${qty}`;
}

function priceLine(item: ShopItem): string {
  if (item.ascensionSkin && item.soon) return 'Bientôt · à vie';
  return `**${item.price}** ${rc()}${item.durationDays ? ` · ${item.durationDays} jours` : ''}${permanentId(item) ? ' · à vie' : ''}`;
}

function relative(date: Date): string {
  return `<t:${Math.floor(date.getTime() / 1000)}:R>`;
}

function buildQuantityRow(label: string, qty: number, idFor: (qty: number) => string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(idFor(qty - 1))
      .setLabel('−')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(qty <= 1),
    new ButtonBuilder()
      .setCustomId(`${SHOP_PREFIX}:noop`)
      .setLabel(label)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true),
    new ButtonBuilder()
      .setCustomId(idFor(qty + 1))
      .setLabel('+')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(qty >= MAX_QUANTITY),
  );
}

const shownItems = (category: ShopCategoryId, packsRetired: boolean) => itemsOf(category).filter(item => !(packsRetired && packTierOf(item)));

function buildCategoryRow(active: ShopCategoryId, qty: number, packsRetired: boolean): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    SHOP_CATEGORIES.filter(category => shownItems(category.id, packsRetired).length > 0).map(category =>
      new ButtonBuilder()
        .setCustomId(homeId(category.id, category.id === active ? qty : 1))
        .setLabel(category.label)
        .setEmoji(category.emoji)
        .setStyle(category.id === active ? ButtonStyle.Primary : ButtonStyle.Secondary)
        .setDisabled(category.id === active),
    ),
  );
}

const isOwned = (item: ShopItem, owned: readonly string[]) => owned.includes(permanentId(item) ?? '');

const ALREADY_OWNED_HINT = 'Déjà à toi : équipe-le ou retire-le quand tu veux dans l\'inventaire de l\'Activity (🎒).';

function canBuyFromCatalog(item: ShopItem, qty: number, wallet: ShopWallet, owned: readonly string[] = []): boolean {
  if (item.soon || isOwned(item, owned)) return false;
  if (item.durationDays || permanentId(item)) return true;
  const total = item.price * qty;
  return wallet.balance >= total && (!packTierOf(item) || wallet.packBudgetLeft >= total);
}

function packBudgetLine(left: number): string {
  const spent = PACK_WEEKLY_BUDGET - left;
  return left > 0
    ? `-# 🧗 Limite de la semaine : **${spent} / ${PACK_WEEKLY_BUDGET}** ${rc()} dépensés en packs`
    : `-# 🧗 Limite de la semaine atteinte (${PACK_WEEKLY_BUDGET} ${rc()} en packs) — elle repart à zéro lundi`;
}

function catalogButtonLabel(item: ShopItem, qty: number, owned: readonly string[]): string {
  if (item.soon) return 'Bientôt';
  if (isOwned(item, owned)) return 'Possédé';
  if (item.durationDays || permanentId(item) || qty === 1) return `${item.price}`;
  return `×${qty} — ${item.price * qty}`;
}

export interface CatalogOptions {
  packsRetired?: boolean;
  tcgOpen?: boolean;
  ownedCardThemes?: readonly string[];
  ownedSkinIds?: readonly string[];
  canLaunchActivity?: boolean;
}

const TCG_BOOSTERS_TEXT = '🃏 **Boosters du Ridge TCG** — ils remplacent les packs Peak Hunters\n-# Achat et ouverture dans l’onglet 🃏 Ridge TCG de l’Activity.';

function addTcgBoosters(container: ContainerBuilder, canLaunchActivity: boolean): void {
  const text = new TextDisplayBuilder().setContent(TCG_BOOSTERS_TEXT);
  container.addSeparatorComponents(new SeparatorBuilder());
  if (!canLaunchActivity) {
    container.addTextDisplayComponents(text);
    return;
  }
  container.addSectionComponents(
    new SectionBuilder()
      .addTextDisplayComponents(text)
      .setButtonAccessory(
        new ButtonBuilder().setCustomId(activityLaunchButtonId('tcg', { section: 'boosters' })).setLabel('Voir les boosters').setEmoji('🃏').setStyle(ButtonStyle.Primary),
      ),
  );
}

export function buildCatalogContainer(
  user: User,
  wallet: ShopWallet,
  wanted: ShopCategoryId,
  qty: number,
  { packsRetired = false, tcgOpen = false, ownedCardThemes = [], ownedSkinIds = [], canLaunchActivity = false }: CatalogOptions = {},
): ContainerBuilder {
  const category =
    shownItems(wanted, packsRetired).length > 0 ? wanted : (SHOP_CATEGORIES.find(candidate => shownItems(candidate.id, packsRetired).length > 0)?.id ?? wanted);
  const header = [
    '## 🛒 Boutique',
    `-# **${user.displayName}** · solde **${wallet.balance}** ${rc()}`,
  ].join('\n');

  const container = new ContainerBuilder()
    .setAccentColor(ACCENT)
    .addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(header))
        .setThumbnailAccessory(new ThumbnailBuilder().setURL(user.displayAvatarURL({ size: 64 }))),
    );

  if (packsRetired && tcgOpen) addTcgBoosters(container, canLaunchActivity);

  const items = shownItems(category, packsRetired);
  for (const item of items) {
    const owned = item.ascensionSkin ? ownedSkinIds : ownedCardThemes;
    const button = new ButtonBuilder()
      .setCustomId(catalogButtonId(item, qty))
      .setLabel(catalogButtonLabel(item, qty, owned))
      .setStyle(item.soon || isOwned(item, owned) ? ButtonStyle.Secondary : ButtonStyle.Primary)
      .setDisabled(!canBuyFromCatalog(item, qty, wallet, owned));
    if (!item.soon && !isOwned(item, owned)) button.setEmoji(rc());

    container.addSeparatorComponents(new SeparatorBuilder());
    container.addSectionComponents(
      new SectionBuilder()
        .addTextDisplayComponents(
          new TextDisplayBuilder().setContent(
            `${item.emoji} **${item.label}** — ${priceLine(item)}\n-# ${item.description}`,
          ),
        )
        .setButtonAccessory(button),
    );
  }

  if (items.some(item => !item.durationDays && !permanentId(item))) {
    const quantityHint = items.some(item => packTierOf(item))
      ? `${packBudgetLine(wallet.packBudgetLeft)}\n-# Quantité à acheter`
      : '-# Quantité à acheter';
    container
      .addSeparatorComponents(new SeparatorBuilder())
      .addTextDisplayComponents(new TextDisplayBuilder().setContent(quantityHint))
      .addActionRowComponents(buildQuantityRow(`×${qty}`, qty, q => homeId(category, q)));
  }

  return container
    .addSeparatorComponents(new SeparatorBuilder().setDivider(true))
    .addActionRowComponents(buildCategoryRow(category, qty, packsRetired));
}

function colorLine(variant: ShopVariant): string {
  const hex = variant.secondaryColor === undefined
    ? formatHex(variant.color)
    : `${formatHex(variant.color)} → ${formatHex(variant.secondaryColor)}`;
  return hex === variant.label ? `Couleur : **${hex}**` : `Couleur : **${variant.label}** · \`${hex}\``;
}

export function buildItemContainer(
  balance: number,
  item: ShopItem,
  variant: ShopVariant | undefined,
  qty: number,
  ownedIds: readonly string[] = [],
): ContainerBuilder {
  const quantity = permanentId(item) ? 1 : qty;
  const total = item.price * quantity;
  const needsVariant = Boolean(item.variants || item.colorPicker) && !variant;
  const affordable = balance >= total;
  const owned = isOwned(item, ownedIds);

  const lines = [
    `## ${item.emoji} ${item.label}`,
    `-# ${item.description}`,
    '',
    ...(item.colorPicker && variant ? [colorLine(variant)] : []),
    permanentId(item) ? 'Achat unique, **à vie**' : `Quantité : **${quantityLabel(item, quantity)}**`,
    item.soon ? 'Bientôt disponible' : `Total : **${total}** ${rc()}  ·  solde **${balance}** ${rc()}`,
  ];

  if (owned) lines.push('', `-# ✅ ${item.ascensionSkin ? 'Déjà à toi. Équipe ce skin dans Ascension → Personnage.' : ALREADY_OWNED_HINT}`);
  else if (needsVariant) lines.push('', item.colorPicker ? '-# Choisis une couleur toute prête, ou tape la tienne.' : '-# Choisis une couleur ci-dessous.');
  else if (!affordable) lines.push('', `-# ❌ Il te manque **${total - balance}** ${rc()}.`);

  const container = new ContainerBuilder()
    .setAccentColor(variant?.color ?? ACCENT)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join('\n')));

  if (item.colorPicker) addColorPicker(container, item, variant, qty);
  else if (item.variants) addVariantSelect(container, item, item.variants, variant, qty);

  if (!permanentId(item)) {
    container.addActionRowComponents(buildQuantityRow(quantityLabel(item, quantity), quantity, q => viewId(item.id, variant?.id, q)));
  }

  return container.addActionRowComponents(
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(buyId(item.id, variant?.id, quantity))
        .setLabel(item.soon ? 'Bientôt' : owned ? 'Déjà à toi' : `Acheter — ${total}`)
        .setEmoji(owned ? '✅' : rc())
        .setStyle(ButtonStyle.Success)
        .setDisabled(Boolean(item.soon) || owned || needsVariant || !affordable),
      new ButtonBuilder()
        .setCustomId(homeId(item.category))
        .setLabel('Retour')
        .setEmoji('↩️')
        .setStyle(ButtonStyle.Secondary),
    ),
  );
}

function variantSelect(
  item: ShopItem,
  qty: number,
  placeholder: string,
  options: StringSelectMenuOptionBuilder[],
): ActionRowBuilder<StringSelectMenuBuilder> {
  return new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`${SHOP_PREFIX}:variant:${item.id}:_:${qty}`)
      .setPlaceholder(placeholder)
      .addOptions(options),
  );
}

function addVariantSelect(
  container: ContainerBuilder,
  item: ShopItem,
  variants: ShopVariant[],
  selected: ShopVariant | undefined,
  qty: number,
): void {
  container.addActionRowComponents(
    variantSelect(
      item,
      qty,
      selected ? selected.label : 'Choisir une couleur',
      variants.map(v =>
        new StringSelectMenuOptionBuilder()
          .setValue(v.id)
          .setLabel(v.label)
          .setEmoji(v.emoji)
          .setDefault(v.id === selected?.id),
      ),
    ),
  );
}

function addColorPicker(
  container: ContainerBuilder,
  item: ShopItem,
  selected: ShopVariant | undefined,
  qty: number,
): void {
  container.addActionRowComponents(
    variantSelect(
      item,
      qty,
      selected ? selected.label : 'Une couleur toute prête',
      COLOR_PRESETS.map(p => {
        const id = colorVariantId(p.color);
        return new StringSelectMenuOptionBuilder()
          .setValue(id)
          .setLabel(p.label)
          .setDescription(formatHex(p.color))
          .setEmoji(p.emoji)
          .setDefault(id === selected?.id);
      }),
    ),
  );
  container.addActionRowComponents(
    new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder()
        .setCustomId(`${COLOR_MODAL_ID}:${item.id}:${selected?.id ?? '_'}:${qty}`)
        .setLabel('Ma propre couleur')
        .setEmoji('🎨')
        .setStyle(ButtonStyle.Primary),
    ),
  );
}

export function buildColorModal(
  itemId: string,
  current: ShopVariant | undefined,
  qty: number,
  allowGradient: boolean,
): ModalBuilder {
  const primary = new TextInputBuilder()
    .setCustomId(COLOR_PRIMARY_INPUT)
    .setStyle(TextInputStyle.Short)
    .setPlaceholder('#FF8800')
    .setMinLength(3)
    .setMaxLength(7)
    .setRequired(true);
  if (current) primary.setValue(formatHex(current.color));

  const modal = new ModalBuilder()
    .setCustomId(`${COLOR_MODAL_ID}:${itemId}:_:${qty}`)
    .setTitle('🎨 Ta couleur')
    .addLabelComponents(
      new LabelBuilder()
        .setLabel('Couleur')
        .setDescription('Code hexadécimal — cherche « color picker » sur Google pour trouver le tien.')
        .setTextInputComponent(primary),
    );

  if (allowGradient) {
    const secondary = new TextInputBuilder()
      .setCustomId(COLOR_SECONDARY_INPUT)
      .setStyle(TextInputStyle.Short)
      .setPlaceholder('Laisse vide pour une couleur unie')
      .setMaxLength(7)
      .setRequired(false);
    if (current?.secondaryColor !== undefined) secondary.setValue(formatHex(current.secondaryColor));

    modal.addLabelComponents(
      new LabelBuilder()
        .setLabel('Seconde couleur (dégradé)')
        .setDescription('Facultatif : ton pseudo passera de la première à la seconde.')
        .setTextInputComponent(secondary),
    );
  }

  return modal;
}

export function buildResultContainer(
  item: ShopItem,
  variant: ShopVariant | undefined,
  qty: number,
  wallet: ShopWallet,
  userId: string,
  expiresAt?: Date,
): ContainerBuilder {
  const label = variant ? `${item.label} — ${variant.label}` : item.label;
  const packTier = packTierOf(item);
  const lines = [
    `## ✅ ${label}`,
    expiresAt
      ? `-# Actif jusqu'au ${relative(expiresAt)}`
      : permanentId(item)
        ? '-# À toi pour toujours, sans expiration.'
        : `-# ${quantityLabel(item, qty)} ajouté à ton inventaire.`,
    '',
    `Il te reste **${wallet.balance}** ${rc()}`,
  ];
  if (packTier) {
    lines.push('', '-# Tes packs t\'attendent dans `/me onglet:Inventaire`, tu peux les ouvrir quand tu veux.', packBudgetLine(wallet.packBudgetLeft));
  }
  if (item.ascensionSkin) lines.push('', '-# Équipe ton skin dans l’Activity → Ascension → Personnage.');
  if (item.id === 'profile-theme' || item.cardTheme) {
    lines.push('', '-# Pas encore équipé : choisis-le dans l\'inventaire de l\'Activity (🎒) pour habiller `/me` et `/rl`.');
  }

  const buttons = new ActionRowBuilder<ButtonBuilder>();
  if (packTier) {
    buttons.addComponents(
      new ButtonBuilder()
        .setCustomId(packOpenId(packTier as ExpeditionTier, userId))
        .setLabel(qty > 1 ? `Ouvrir un pack (${qty} en stock)` : 'Ouvrir le pack')
        .setEmoji('🎁')
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(buyId(item.id, undefined, 1))
        .setLabel(`Encore un — ${item.price}`)
        .setEmoji(rc())
        .setStyle(ButtonStyle.Primary)
        .setDisabled(!canBuyFromCatalog(item, 1, wallet)),
    );
  }
  buttons.addComponents(
    new ButtonBuilder()
      .setCustomId(homeId(item.category))
      .setLabel('Retour à la boutique')
      .setEmoji('🛒')
      .setStyle(ButtonStyle.Secondary),
  );

  return new ContainerBuilder()
    .setAccentColor(variant?.color ?? ACCENT)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join('\n')))
    .addActionRowComponents(buttons);
}
