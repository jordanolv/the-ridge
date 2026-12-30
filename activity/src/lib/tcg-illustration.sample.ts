import {
  roundUsd,
  TCG_ILLUSTRATION_CONSENT_TEXT,
  TCG_ILLUSTRATION_CONSENT_VERSION,
  TCG_ILLUSTRATION_ITEM_STATUSES,
  type TcgIllustrationFileView,
  type TcgIllustrationItemStatus,
  type TcgIllustrationItemView,
  type TcgIllustrationLotView,
  type TcgIllustrationPlan,
  type TcgIllustrationStudioView,
  type TcgIllustrationSubjectView,
} from '../../../src/features/tcg/tcg-illustration.types';
import { buildIllustrationPrompt, estimateIllustrationItems, expandIllustrationPlan } from '../../../src/features/tcg/services/tcg-illustration.plan';
import { defaultIllustrationCatalog, defaultIllustrationGeneration, illustrationPlanFields, illustrationStudioFields } from '../../../src/features/tcg/services/tcg-illustration.rules';
import { AdminActionError, type AdminMethod } from './admin-sections-api';

const svg = (hue: number, label: string, ratio: [number, number] = [4, 5]) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ratio[0] * 100} ${ratio[1] * 100}"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue},60%,72%)"/><stop offset="1" stop-color="hsl(${hue + 40},45%,28%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><path d="M0 ${ratio[1] * 100} L${ratio[0] * 30} ${ratio[1] * 45} L${ratio[0] * 55} ${ratio[1] * 62} L${ratio[0] * 78} ${ratio[1] * 30} L${ratio[0] * 100} ${ratio[1] * 70} V${ratio[1] * 100} Z" fill="rgba(15,23,42,.85)"/><text x="16" y="36" font-family="sans-serif" font-size="22" font-weight="700" fill="white">${label}</text></svg>`,
  )}`;

let sequence = 0;
const nextId = () => (++sequence).toString(16).padStart(24, '0');
const now = () => new Date().toISOString();

const file = (hue: number, label: string, ratio?: [number, number]): TcgIllustrationFileView => ({
  id: nextId(),
  url: svg(hue, label, ratio),
  contentType: 'image/svg+xml',
  byteSize: 1024,
  width: 800,
  height: 1000,
  createdAt: now(),
});

const state: Omit<TcgIllustrationStudioView, 'lots'> & { lots: TcgIllustrationLotView[] } = {
  catalog: defaultIllustrationCatalog(),
  generation: defaultIllustrationGeneration(),
  styleReferences: [],
  subjects: [
    {
      memberId: '100000000000000042',
      displayName: 'Membre fictif',
      consent: { version: TCG_ILLUSTRATION_CONSENT_VERSION, confirmedBy: 'aperçu', confirmedAt: now() },
      photos: [file(200, 'Photo fictive')],
    },
  ],
  provider: { name: 'simulated', ready: true, billable: false },
  consent: { version: TCG_ILLUSTRATION_CONSENT_VERSION, text: TCG_ILLUSTRATION_CONSENT_TEXT },
  lots: [],
};

const fail = (message: string, status = 400): never => {
  throw new AdminActionError(message, status);
};

function counts(items: TcgIllustrationItemView[]) {
  const result = Object.fromEntries(TCG_ILLUSTRATION_ITEM_STATUSES.map(status => [status, 0])) as Record<TcgIllustrationItemStatus, number>;
  for (const item of items) result[item.status]++;
  return result;
}

function refreshLot(view: TcgIllustrationLotView) {
  view.lot.counts = counts(view.items);
  view.lot.spentUsd = roundUsd(view.items.reduce((sum, item) => sum + item.costUsd, 0));
  if (view.lot.status !== 'cancelled') view.lot.status = view.lot.counts.ready ? 'review' : view.lot.counts.queued ? 'running' : 'done';
}

const findItem = (id: string) => {
  for (const view of state.lots) {
    const item = view.items.find(candidate => candidate.id === id);
    if (item) return { view, item };
  }
  return fail('Illustration introuvable', 404);
};

function planned(rawPlan: unknown) {
  const fields = illustrationPlanFields(rawPlan);
  if (fields.ok === false) return fail(fields.error);
  const plan: TcgIllustrationPlan = fields.value;
  const expanded = expandIllustrationPlan(plan, state.generation);
  if ('error' in expanded) return fail(expanded.error);
  const { items, combinations } = expanded;
  const references = items.map(item => ({ referenceImages: (item.memberId ? 1 : 0) + state.styleReferences.length }));
  return { plan, items, estimate: estimateIllustrationItems(references, combinations, state.generation, false) };
}

const studioView = (): TcgIllustrationStudioView => ({ ...structuredClone(state), lots: state.lots.map(view => structuredClone(view.lot)) });

/** Aperçu hors Discord : tout reste en mémoire, aucune requête, les images sont des dégradés générés. */
export async function previewIllustrationCall(method: AdminMethod, path: string, body?: unknown): Promise<unknown> {
  const route = `${method} ${path.replace('/tcg/illustrations', '') || '/'}`;
  const input = (body ?? {}) as Record<string, any>;
  let match: RegExpMatchArray | null;

  if (route === 'GET /') return studioView();
  if (route === 'PUT /catalog') {
    const fields = illustrationStudioFields(body, state);
    if (fields.ok === false) return fail(fields.error);
    Object.assign(state, fields.value);
    return studioView();
  }
  if (route === 'POST /style-references') {
    const reference = file(30, 'Style');
    state.styleReferences.push(reference);
    return reference;
  }
  if ((match = route.match(/^DELETE \/style-references\/(\w+)$/))) {
    state.styleReferences = state.styleReferences.filter(reference => reference.id !== match![1]);
    return { removed: true };
  }
  if (route === 'POST /subjects') {
    if (input.consent !== true) return fail('Le consentement du membre doit être confirmé');
    const subject: TcgIllustrationSubjectView = {
      memberId: String(input.memberId),
      displayName: String(input.displayName),
      consent: { version: TCG_ILLUSTRATION_CONSENT_VERSION, confirmedBy: 'aperçu', confirmedAt: now() },
      photos: state.subjects.find(candidate => candidate.memberId === input.memberId)?.photos ?? [],
    };
    state.subjects = [...state.subjects.filter(candidate => candidate.memberId !== subject.memberId), subject];
    return subject;
  }
  if ((match = route.match(/^POST \/subjects\/(\d+)\/photos$/))) {
    const subject = state.subjects.find(candidate => candidate.memberId === match![1]) ?? fail('Confirme d’abord le consentement du membre', 404);
    const photo = file(subject.photos.length * 50 + 180, 'Photo fictive');
    subject.photos.push(photo);
    return photo;
  }
  if ((match = route.match(/^DELETE \/subjects\/(\d+)\/photos\/(\w+)$/))) {
    const subject = state.subjects.find(candidate => candidate.memberId === match![1]);
    if (subject) subject.photos = subject.photos.filter(photo => photo.id !== match![2]);
    return { removed: true };
  }
  if ((match = route.match(/^DELETE \/subjects\/(\d+)$/))) {
    const subject = state.subjects.find(candidate => candidate.memberId === match![1]);
    state.subjects = state.subjects.filter(candidate => candidate.memberId !== match![1]);
    const items = state.lots.flatMap(view => view.items).filter(item => item.memberId === match![1]);
    const cardsToReview = items.flatMap(item => (item.status === 'assigned' && item.assignedCardId ? [{ cardId: item.assignedCardId, label: `Carte d’aperçu ${item.assignedCardId}` }] : []));
    const candidatesDeleted = items.filter(item => item.candidate && item.status !== 'assigned').length;
    for (const item of items) if (item.status !== 'assigned') Object.assign(item, { status: 'cancelled', candidate: null, error: 'Photos du membre supprimées' });
    state.lots.forEach(refreshLot);
    return { photosDeleted: subject?.photos.length ?? 0, candidatesDeleted, cardsToReview };
  }
  if (route === 'POST /estimate') return planned(input.plan).estimate;
  if (route === 'POST /lots') {
    const { plan, items, estimate } = planned(input.plan);
    if (input.confirm !== true) return fail('Confirmation de la dépense requise');
    const lotId = nextId();
    const view: TcgIllustrationLotView = {
      lot: { id: lotId, kind: plan.kind, status: 'review', createdBy: 'aperçu', createdAt: now(), estimate, spentUsd: 0, counts: counts([]) },
      remoteCancel: null,
      items: items.map((item, index) => ({
        id: nextId(),
        lotId,
        memberId: item.memberId,
        memberName: state.subjects.find(subject => subject.memberId === item.memberId)?.displayName ?? null,
        sceneId: item.sceneId,
        outfitId: item.outfitId,
        settingId: item.settingId,
        rarity: item.rarity,
        framing: item.framing,
        variant: item.variant,
        attempt: 1,
        status: 'ready',
        prompt: buildIllustrationPrompt({
          catalog: state.catalog,
          scene: state.catalog.scenes.find(scene => scene.id === item.sceneId) ?? state.catalog.scenes[0],
          outfit: state.catalog.outfits.find(outfit => outfit.id === item.outfitId) ?? null,
          setting: state.catalog.settings.find(setting => setting.id === item.settingId) ?? null,
          rarity: item.rarity,
          framing: item.framing,
          member: item.memberId ? { photoCount: 1 } : null,
          styleReferenceCount: state.styleReferences.length,
          variant: item.variant,
        }),
        candidate: file(index * 37, 'Simulation', item.framing === 'fullArt' ? [2, 3] : [5, 4]),
        error: null,
        costUsd: 0,
        assignedCardId: null,
        updatedAt: now(),
      })),
    };
    refreshLot(view);
    state.lots.unshift(view);
    return structuredClone(view);
  }
  if ((match = route.match(/^GET \/lots\/(\w+)$/))) return structuredClone(state.lots.find(view => view.lot.id === match![1]) ?? fail('Lot introuvable', 404));
  if ((match = route.match(/^POST \/lots\/(\w+)\/cancel$/))) {
    const view = state.lots.find(candidate => candidate.lot.id === match![1]) ?? fail('Lot introuvable', 404);
    view.lot.status = 'cancelled';
    return structuredClone(view);
  }
  if ((match = route.match(/^POST \/items\/(\w+)\/review$/))) {
    const { view, item } = findItem(match[1]);
    item.status = input.decision === 'approve' ? 'approved' : 'rejected';
    refreshLot(view);
    return structuredClone(item);
  }
  if ((match = route.match(/^GET \/items\/(\w+)\/estimate$/))) {
    findItem(match[1]);
    return estimateIllustrationItems([{ referenceImages: 1 + state.styleReferences.length }], 1, state.generation, false);
  }
  if ((match = route.match(/^POST \/items\/(\w+)\/regenerate$/))) {
    const { view, item } = findItem(match[1]);
    Object.assign(item, { attempt: item.attempt + 1, status: 'ready', candidate: file(item.attempt * 61, `Essai ${item.attempt + 1}`, item.framing === 'fullArt' ? [2, 3] : [5, 4]) });
    refreshLot(view);
    return structuredClone(item);
  }
  if ((match = route.match(/^POST \/items\/(\w+)\/assign$/))) {
    const { view, item } = findItem(match[1]);
    Object.assign(item, { status: 'assigned', assignedCardId: String(input.cardId) });
    refreshLot(view);
    return { item: structuredClone(item), cardId: String(input.cardId), assetId: item.candidate!.id, imageUrl: item.candidate!.url };
  }
  return fail(`Aperçu : ${route} non simulé`, 404);
}
