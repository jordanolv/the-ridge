import {
  defaultFullArt,
  TCG_DEFAULT_FOCUS_Y,
  defaultTcgBoosterSlots,
  isFreeChoiceBooster,
  isTcgPlayable,
  tcgPoolRarities,
  TCG_IMAGE_MAX_BYTES,
  tcgSetCounts,
  TCG_DEFAULT_DUPLICATE_FRAGMENTS,
  type TcgBoosterView,
  type TcgAssetUploadView,
  type TcgCardView,
  type TcgConfigView,
  type TcgImageType,
  type TcgOverlayInput,
  type TcgOverlaySlot,
  type TcgPlayableContent,
  type TcgSetView,
  type TcgWorkshopView,
} from '../../../src/features/tcg/tcg.types';
import { tcgStyleFields } from '../../../src/features/tcg/services/tcg-catalog.rules';
import type { TcgStyleView } from '../../../src/features/tcg/tcg-style';
import type { AdminMethod } from './admin-sections-api';
import { SAMPLE_TCG_TRADE_LOG } from './tcg-trade-sample';
import { SAMPLE_TCG_CARDS, SAMPLE_TCG_SET, SAMPLE_TCG_TRANSITION, SAMPLE_TCG_TRANSITION_RESULT } from './tcg-sample';

const sets: TcgSetView[] = [structuredClone(SAMPLE_TCG_SET)];
const cards: TcgCardView[] = structuredClone(SAMPLE_TCG_CARDS);
const uploads = new Map<string, string>();
let enabled = false;
let globalOverlays: TcgOverlaySlot[] = [];
let sequence = 100;

const STYLES_KEY = 'the-ridge:tcg-preview-styles';

function storedStyles(): TcgStyleView[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STYLES_KEY) ?? '[]');
    return Array.isArray(parsed) ? (parsed as TcgStyleView[]) : [];
  } catch {
    return [];
  }
}

let styles: TcgStyleView[] = storedStyles();

function saveStyle(input: unknown): void {
  const fields = tcgStyleFields(input);
  if (fields.ok === false) throw new Error(fields.error);
  const { css, ...slot } = fields.value;
  if (slot.scope === 'set' && !sets.some(set => set.id === slot.ownerId)) throw new Error('Série introuvable');
  if (slot.scope === 'card' && !cards.some(card => card.id === slot.ownerId)) throw new Error('Carte introuvable');
  styles = styles.filter(style => style.scope !== slot.scope || style.ownerId !== slot.ownerId || style.rarity !== slot.rarity || style.mode !== slot.mode);
  if (css !== null) styles.push({ ...slot, css, updatedAt: stamp() });
  try {
    localStorage.setItem(STYLES_KEY, JSON.stringify(styles));
  } catch {
    return;
  }
}

const nextId = () => (sequence++).toString(16).padStart(24, '0');
const stamp = () => new Date().toISOString();
const withCount = (set: TcgSetView): TcgSetView => ({ ...set, ...tcgSetCounts(cards.filter(card => card.setId === set.id)) });

function cardFrom(input: Record<string, unknown>, base: Partial<TcgCardView>): TcgCardView {
  const merged = { ...base, ...input } as TcgCardView;
  const title = String(merged.title ?? '').trim();
  if (!title) throw new Error('Titre obligatoire');
  const rarity = merged.rarity ?? 'common';
  const imageAssetId = merged.imageAssetId || null;
  return {
    ...merged,
    title,
    rarity,
    fullArt: typeof merged.fullArt === 'boolean' ? merged.fullArt : defaultFullArt(rarity),
    number: Number(merged.number) || 1,
    categoryLabel: String(merged.categoryLabel ?? '').toUpperCase() || 'PORTRAIT',
    imageAssetId,
    imageUrl: imageAssetId ? uploads.get(imageAssetId) ?? base.imageUrl ?? null : base.imageUrl ?? null,
    imageFocusY: Number.isFinite(Number(merged.imageFocusY)) ? Number(merged.imageFocusY) : TCG_DEFAULT_FOCUS_Y,
    customOverlayAssetId: merged.customOverlayAssetId || null,
    customOverlayHidesText: !!merged.customOverlayHidesText,
    updatedAt: stamp(),
  };
}

export function previewAssetUrl(assetId: string): string | undefined {
  return uploads.get(assetId);
}

export async function previewTcgUpload(file: Blob, overlay: boolean): Promise<TcgAssetUploadView> {
  if (file.size > TCG_IMAGE_MAX_BYTES) throw new Error('Image trop lourde (2 Mo maximum)');
  const allowed = overlay ? ['image/png', 'image/webp'] : ['image/png', 'image/jpeg', 'image/webp'];
  if (!allowed.includes(file.type)) throw new Error(overlay ? 'Overlay : PNG ou WebP transparent uniquement' : 'Format refusé : PNG, JPEG ou WebP uniquement');
  const id = nextId();
  const url = URL.createObjectURL(file);
  uploads.set(id, url);
  return { id, url, contentType: file.type as TcgImageType, byteSize: file.size };
}

export function previewTcgCall(method: AdminMethod, path: string, body?: unknown): unknown {
  if (!path.startsWith('/tcg')) return undefined;
  const payload = (body ?? {}) as Record<string, unknown>;
  const setMatch = path.match(/^\/tcg\/sets\/([^/]+)(\/cards)?$/);
  const cardMatch = path.match(/^\/tcg\/cards\/([^/]+)$/);

  if (method === 'GET' && path === '/tcg') {
    return {
      config: { enabled, transitionDoneAt: enabled ? stamp() : null, boosterPrice: 25, cardsPerBooster: 5, ...gains, overlays: globalOverlays },
      sets: sets.map(withCount),
      styles,
    };
  }
  if (method === 'POST' && path === '/tcg/sets') {
    const code = String(payload.code ?? '').toUpperCase();
    if (!/^[A-Z][A-Z0-9]{1,4}$/.test(code)) throw new Error('Code : 2 à 5 caractères, lettres majuscules ou chiffres');
    if (sets.some(set => set.code === code)) throw new Error(`Le code ${code} est déjà pris`);
    const set: TcgSetView = { ...SAMPLE_TCG_SET, ...(payload as Partial<TcgSetView>), id: nextId(), code, status: (payload.status as TcgSetView['status']) ?? 'draft', cardCount: 0, printedTotal: 0, createdAt: stamp(), updatedAt: stamp() };
    sets.push(set);
    return withCount(set);
  }
  if (setMatch && method === 'PUT' && !setMatch[2]) {
    const set = sets.find(candidate => candidate.id === setMatch[1]);
    if (!set) throw new Error('Série introuvable');
    Object.assign(set, payload, { updatedAt: stamp() });
    return withCount(set);
  }
  if (setMatch && setMatch[2] && method === 'GET') {
    const set = sets.find(candidate => candidate.id === setMatch[1]);
    if (!set) throw new Error('Série introuvable');
    return { set: withCount(set), cards: cards.filter(card => card.setId === set.id).sort((a, b) => a.number - b.number) };
  }
  if (setMatch && setMatch[2] && method === 'POST') {
    const created = cardFrom(payload, { id: nextId(), setId: setMatch[1], subtitle: null, quote: null, accentColor: null, artistCredit: null, flavorText: '', createdAt: stamp() });
    if (cards.some(card => card.setId === created.setId && card.number === created.number)) throw new Error(`Le numéro ${created.number} existe déjà dans cette série`);
    cards.push(created);
    return created;
  }
  if (cardMatch && method === 'PUT') {
    const index = cards.findIndex(card => card.id === cardMatch[1]);
    if (index < 0) throw new Error('Carte introuvable');
    cards[index] = cardFrom(payload, cards[index]);
    return cards[index];
  }
  if (cardMatch && method === 'DELETE') {
    const index = cards.findIndex(card => card.id === cardMatch[1]);
    if (index >= 0) cards.splice(index, 1);
    styles = styles.filter(style => style.scope !== 'card' || style.ownerId !== cardMatch[1]);
    return { ok: true };
  }
  if (method === 'PUT' && path === '/tcg/overlays') {
    const { scope, rarity, mode, assetId, hideText } = payload as unknown as TcgOverlayInput;
    const owner = scope === 'global' ? null : sets.find(set => set.id === scope);
    if (scope !== 'global' && !owner) throw new Error('Série introuvable');
    const current = owner ? owner.overlays : globalOverlays;
    const next = current.filter(slot => slot.rarity !== rarity || slot.mode !== mode);
    if (assetId) next.push({ rarity, mode, assetId, hideText: !!hideText });
    if (owner) owner.overlays = next;
    else globalOverlays = next;
    return previewTcgCall('GET', '/tcg');
  }
  if (method === 'PUT' && path === '/tcg/styles') {
    saveStyle(payload);
    return previewTcgCall('GET', '/tcg');
  }
  if (method === 'GET' && path === '/tcg/transition') {
    const content = playableContent();
    return { ...SAMPLE_TCG_TRANSITION, enabled, prerequisites: { ...content, ready: isTcgPlayable(content) } };
  }
  if (method === 'POST' && path === '/tcg/transition') {
    const content = playableContent();
    if (content.playableCards === 0) throw new Error('Il faut au moins une série active avec une carte avant d’activer le TCG');
    if (!isTcgPlayable(content)) throw new Error('Il faut au moins un booster standard en vente avant d’activer le TCG : sans lui, les boosters au choix ne s’ouvrent pas');
    enabled = true;
    return SAMPLE_TCG_TRANSITION_RESULT;
  }
  return previewBoosterCall(method, path, payload);
}

let gains: Omit<TcgConfigView, 'enabled' | 'transitionDoneAt' | 'boosterPrice' | 'cardsPerBooster' | 'overlays'> = {
  shopWeeklyLimit: null,
  weeklyFreeBoosters: 1,
  voiceFragmentsPerHour: 4,
  fragmentsPerBooster: 20,
  gameBoosterChance: 10,
  duplicateFragments: { ...TCG_DEFAULT_DUPLICATE_FRAGMENTS },
  weeklyTradeLimit: 0,
  tradeRarityTolerance: 0,
  tradeMinServerDays: 14,
  tradeMinAccountDays: 30,
};
const boosters: TcgBoosterView[] = [];

function playableContent(): TcgPlayableContent {
  const playable = sets.filter(set => set.status === 'active').map(set => cards.filter(card => card.setId === set.id).length).filter(Boolean);
  return {
    activeSets: playable.length,
    playableCards: playable.reduce((total, count) => total + count, 0),
    freeChoiceBoosters: boosters.map(boosterView).filter(booster => isFreeChoiceBooster(booster) && booster.poolSize > 0).length,
  };
}

function boosterView(booster: TcgBoosterView): TcgBoosterView {
  const published = new Set(sets.filter(set => set.status !== 'draft' && booster.setIds.includes(set.id)).map(set => set.id));
  const pool = cards.filter(card => published.has(card.setId));
  return { ...booster, poolSize: pool.length, poolRarities: tcgPoolRarities(pool) };
}

function previewBoosterCall(method: AdminMethod, path: string, payload: Record<string, unknown>): unknown {
  const boosterMatch = path.match(/^\/tcg\/boosters\/([^/]+)$/);
  if (method === 'GET' && path === '/tcg/boosters') return boosters.map(boosterView);
  if (method === 'GET' && path === '/tcg/trades') return SAMPLE_TCG_TRADE_LOG;
  if (method === 'PUT' && path === '/tcg/config') {
    const patch = payload as Partial<typeof gains>;
    gains = { ...gains, ...patch, duplicateFragments: { ...gains.duplicateFragments, ...patch.duplicateFragments } };
    return (previewTcgCall('GET', '/tcg') as TcgWorkshopView).config;
  }
  if (method === 'POST' && path === '/tcg/boosters') {
    const booster: TcgBoosterView = {
      id: nextId(),
      name: String(payload.name ?? 'Booster'),
      description: String(payload.description ?? ''),
      icon: String(payload.icon ?? ''),
      accentColor: String(payload.accentColor ?? '#F5C451'),
      kind: (payload.kind as TcgBoosterView['kind']) ?? 'standard',
      status: (payload.status as TcgBoosterView['status']) ?? 'draft',
      featured: Boolean(payload.featured),
      setIds: (payload.setIds as string[]) ?? [],
      price: (payload.price as number | null) ?? null,
      sortOrder: Number(payload.sortOrder ?? 0),
      slots: (payload.slots as TcgBoosterView['slots']) ?? defaultTcgBoosterSlots(),
      poolSize: 0,
      poolRarities: [],
      createdAt: stamp(),
      updatedAt: stamp(),
    };
    boosters.push(booster);
    return boosterView(booster);
  }
  if (boosterMatch && method === 'PUT') {
    const booster = boosters.find(candidate => candidate.id === boosterMatch[1]);
    if (!booster) throw new Error('Booster introuvable');
    Object.assign(booster, payload, { updatedAt: stamp() });
    return boosterView(booster);
  }
  if (boosterMatch && method === 'DELETE') {
    const index = boosters.findIndex(candidate => candidate.id === boosterMatch[1] && candidate.status === 'draft');
    if (index < 0) throw new Error('Seul un brouillon se supprime');
    boosters.splice(index, 1);
    return { removed: true };
  }
  return undefined;
}
