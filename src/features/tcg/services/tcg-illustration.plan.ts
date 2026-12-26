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

function combinations(plan: TcgIllustrationPlan): TcgIllustrationPlannedItem[][] {
  return optional(plan.memberIds).map(memberId => {
    const items: TcgIllustrationPlannedItem[] = [];
    for (const sceneId of plan.sceneIds)
      for (const outfitId of optional(plan.outfitIds))
        for (const settingId of optional(plan.settingIds))
          for (const rarity of plan.rarities)
            for (const framing of plan.framings)
              for (let variant = 1; variant <= plan.variants; variant++) {
                const item = { memberId, sceneId, outfitId, settingId, rarity, framing, variant };
                items.push({ key: illustrationItemKey(item), ...item });
              }
    return items;
  });
}

/** Le lot pilote prend les premières combinaisons de chaque membre à tour de rôle : un aperçu de tout le monde avant la série complète. */
function roundRobin(groups: TcgIllustrationPlannedItem[][], limit: number): TcgIllustrationPlannedItem[] {
  const picked: TcgIllustrationPlannedItem[] = [];
  for (let index = 0; picked.length < limit; index++) {
    const row = groups.filter(group => index < group.length).map(group => group[index]);
    if (row.length === 0) break;
    picked.push(...row.slice(0, limit - picked.length));
  }
  return picked;
}

export function expandIllustrationPlan(plan: TcgIllustrationPlan, generation: TcgIllustrationGeneration): { items: TcgIllustrationPlannedItem[]; combinations: number } {
  const groups = combinations(plan);
  const total = groups.reduce((sum, group) => sum + group.length, 0);
  const items = plan.kind === 'pilot' ? roundRobin(groups, generation.pilotSize) : groups.flat();
  return { items, combinations: total };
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
