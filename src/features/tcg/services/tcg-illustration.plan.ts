import { TCG_RARITY_LABELS, type TcgRarity } from '../tcg.types';
import {
  roundUsd,
  TCG_ILLUSTRATION_ASPECT_RATIOS,
  type TcgIllustrationCatalog,
  type TcgIllustrationEntry,
  type TcgIllustrationEstimate,
  type TcgIllustrationFraming,
  type TcgIllustrationGeneration,
  type TcgIllustrationPlan,
  type TcgIllustrationPricing,
} from '../tcg-illustration.types';

export interface TcgIllustrationPlannedItem {
  key: string;
  memberId: string | null;
  sceneId: string;
  outfitId: string | null;
  settingId: string | null;
  rarity: TcgRarity;
  framing: TcgIllustrationFraming;
  variant: number;
}

const optional = (ids: string[]): (string | null)[] => (ids.length ? ids : [null]);

export const illustrationItemKey = (item: Omit<TcgIllustrationPlannedItem, 'key'>) =>
  [item.memberId ?? '-', item.sceneId, item.outfitId ?? '-', item.settingId ?? '-', item.rarity, item.framing, item.variant].join('|');

function planDimensions(plan: TcgIllustrationPlan) {
  const variants = Array.from({ length: plan.variants }, (_, index) => index + 1);
  return {
    members: optional(plan.memberIds),
    axes: [plan.sceneIds, optional(plan.outfitIds), optional(plan.settingIds), plan.rarities, plan.framings, variants] as const,
  };
}

function combinationAt(memberId: string | null, axes: ReturnType<typeof planDimensions>['axes'], index: number): TcgIllustrationPlannedItem {
  const picked: unknown[] = [];
  for (let axis = axes.length - 1; axis >= 0; axis--) {
    picked[axis] = axes[axis][index % axes[axis].length];
    index = Math.floor(index / axes[axis].length);
  }
  const [sceneId, outfitId, settingId, rarity, framing, variant] = picked as [string, string | null, string | null, TcgRarity, TcgIllustrationFraming, number];
  const item = { memberId, sceneId, outfitId, settingId, rarity, framing, variant };
  return { key: illustrationItemKey(item), ...item };
}

/**
 * Les combinaisons sont comptées sans être construites : seules les images demandées sont générées. Le lot pilote prend
 * les premières combinaisons de chaque membre à tour de rôle, pour un aperçu de tout le monde avant la série complète.
 */
export function expandIllustrationPlan(
  plan: TcgIllustrationPlan,
  generation: TcgIllustrationGeneration,
): { items: TcgIllustrationPlannedItem[]; combinations: number } | { error: string; combinations: number } {
  const { members, axes } = planDimensions(plan);
  const perMember = axes.reduce((product, axis) => product * axis.length, 1);
  const combinations = members.length * perMember;
  const requested = plan.kind === 'pilot' ? Math.min(generation.pilotSize, combinations) : combinations;
  if (requested > generation.maxImagesPerLot)
    return { error: `${requested} images demandées : ${generation.maxImagesPerLot} au maximum par lot (réglage « Images par lot »)`, combinations };
  const items = Array.from({ length: requested }, (_, position) =>
    plan.kind === 'pilot'
      ? combinationAt(members[position % members.length], axes, Math.floor(position / members.length))
      : combinationAt(members[Math.floor(position / perMember)], axes, position % perMember),
  );
  return { items, combinations };
}

export interface TcgIllustrationCostInput {
  referenceImages: number;
}

export function illustrationImageCost(generation: TcgIllustrationGeneration, { referenceImages }: TcgIllustrationCostInput) {
  const { pricing, imageSize } = generation;
  const inputTokens = pricing.promptTokens + referenceImages * pricing.referenceImageTokens;
  const outputImageTokens = pricing.imageOutputTokens[imageSize];
  const usd =
    (inputTokens * pricing.inputPerMillion + pricing.thinkingTokens * pricing.textOutputPerMillion + outputImageTokens * pricing.imageOutputPerMillion) / 1_000_000;
  return { inputTokens, outputImageTokens, thinkingTokens: pricing.thinkingTokens, usd };
}

export function estimateIllustrationItems(
  items: readonly { referenceImages: number }[],
  combinationCount: number,
  generation: TcgIllustrationGeneration,
  billable: boolean,
): TcgIllustrationEstimate {
  const costs = items.map(item => illustrationImageCost(generation, item));
  const sum = (pick: (cost: (typeof costs)[number]) => number) => costs.reduce((total, cost) => total + pick(cost), 0);
  const totalUsd = roundUsd(sum(cost => cost.usd));
  return {
    model: generation.model,
    imageSize: generation.imageSize,
    imageCount: items.length,
    combinations: combinationCount,
    perImageUsd: items.length ? roundUsd(totalUsd / items.length) : 0,
    totalUsd,
    inputTokens: sum(cost => cost.inputTokens),
    outputImageTokens: sum(cost => cost.outputImageTokens),
    thinkingTokens: sum(cost => cost.thinkingTokens),
    pricing: generation.pricing,
    billable,
  };
}

/** Coût réel d'une réponse, d'après `usageMetadata` : les images au tarif image, le texte et la réflexion au tarif texte. */
export function illustrationActualCost(pricing: TcgIllustrationPricing, usage: { promptTokens: number; imageTokens: number; textTokens: number } | null): number {
  if (!usage) return 0;
  return roundUsd((usage.promptTokens * pricing.inputPerMillion + usage.textTokens * pricing.textOutputPerMillion + usage.imageTokens * pricing.imageOutputPerMillion) / 1_000_000);
}

export interface TcgIllustrationPromptInput {
  catalog: TcgIllustrationCatalog;
  scene: TcgIllustrationEntry;
  outfit: TcgIllustrationEntry | null;
  setting: TcgIllustrationEntry | null;
  rarity: TcgRarity;
  framing: TcgIllustrationFraming;
  member: { photoCount: number } | null;
  styleReferenceCount: number;
  variant: number;
}

const FRAMING_RULES: Record<TcgIllustrationFraming, string> = {
  classic:
    'Horizontal composition for the art window of a standard card: main subject centred in the upper two thirds, readable at small size, the scene extends to every edge of the image.',
  fullArt:
    'Vertical full-art composition that covers the whole card: keep the face and key elements in the upper half, keep the bottom quarter calm (snow, rock or sky) because the card texts are overlaid there by the game, the scene extends to every edge of the image.',
};

const OUTPUT_RULES =
  'Output only the painting itself, full-bleed. Strictly no card frame, no border, no rounded corners, no text, no letters, no numbers, no title, no caption, no logo, no watermark, no signature, no user interface, no rarity symbol, no holographic, foil, glitter or shine overlay, no vignette: frames, texts and effects are added later by the game.';

export function buildIllustrationPrompt(input: TcgIllustrationPromptInput): string {
  const { catalog, member } = input;
  const rarityMood = catalog.rarities.find(direction => direction.rarity === input.rarity)?.prompt;
  const lines = [
    'Create one original illustration for a collectible trading card of The Ridge, a Discord community of friends who love the mountains.',
    `Expansion theme: ${catalog.theme}`,
    `Art style: ${catalog.stylePrompt} Painterly mountain artwork with a hand-painted look and visible brush strokes, consistent with the rest of the expansion.`,
    `Scene: ${input.scene.prompt}.`,
    input.outfit ? `Outfit: ${input.outfit.prompt}.` : null,
    input.setting ? `Setting: ${input.setting.prompt}.` : null,
    `Rarity mood (${TCG_RARITY_LABELS[input.rarity]}): ${rarityMood || 'match the scene'}.`,
    member
      ? `Main character: the person shown in the first ${member.photoCount} reference photo${member.photoCount > 1 ? 's' : ''}. Preserve their likeness faithfully: face shape, facial features, skin tone, eye colour, hairstyle, facial hair and glasses exactly as in the photos. Do not beautify, de-age, change their body type or identity; only the outfit and pose follow the scene. Paint them in the same painterly style as the rest of the image.`
      : 'No identifiable real person: hikers, if any, are small, seen from afar or from behind.',
    input.styleReferenceCount
      ? `The last ${input.styleReferenceCount} reference image${input.styleReferenceCount > 1 ? 's are' : ' is a'} style reference${input.styleReferenceCount > 1 ? 's' : ''} only: borrow palette, brushwork and lighting, never their characters, objects or layout.`
      : null,
    `Framing (aspect ratio ${TCG_ILLUSTRATION_ASPECT_RATIOS[input.framing]}): ${FRAMING_RULES[input.framing]}`,
    input.variant > 1 ? `Variation ${input.variant}: choose a different pose and camera angle than the obvious one.` : null,
    OUTPUT_RULES,
  ];
  return lines.filter(Boolean).join('\n');
}
