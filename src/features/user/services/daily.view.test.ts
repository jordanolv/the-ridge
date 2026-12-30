import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComponentType } from 'discord.js';
import type { DailyClaimOutcome, DailyStatusSnapshot } from './daily.service';
import { bannerFile } from '../../../shared/discord/banners';
import { DAILY_ACCENT, DAILY_CARD_BUTTONS, dailyRefusalCard, dailyRefusalMessage, dailyRewardCard, nextStreakMilestone } from './daily.view';

const status: DailyStatusSnapshot = { hasAccount: true, canClaim: false, nextAvailableAt: 1_766_185_200_000, lastClaimedAt: null, totalDailies: 4, streak: 5 };

const outcome = (overrides: Partial<DailyClaimOutcome> = {}): DailyClaimOutcome => ({
  ok: true,
  money: 7,
  xp: 60,
  expeditions: { count: 0, tiers: [], summary: '' },
  mountain: null,
  story: null,
  balance: 120,
  status,
  streakHighlight: null,
  ...overrides,
});

type Json = { type: number; content?: string; accent_color?: number; components?: Json[]; items?: { media: { url: string } }[]; custom_id?: string };

const texts = (card: Json): string[] =>
  (card.components ?? []).flatMap(component => (component.type === ComponentType.TextDisplay ? [component.content ?? ''] : texts(component)));
const buttons = (card: Json): string[] =>
  (card.components ?? []).flatMap(component => (component.type === ComponentType.Button ? [component.custom_id ?? ''] : buttons(component)));

test('refus du daily : compte absent, ou temps restant avant le prochain', () => {
  assert.match(dailyRefusalMessage({ ok: false, reason: 'no-account', status }), /n’existe pas encore/);
  assert.match(dailyRefusalMessage({ ok: false, reason: 'already-claimed', status }), /<t:1766185200:R>/);
  const card = dailyRefusalCard({ ok: false, reason: 'already-claimed', status }).toJSON() as Json;
  assert.equal(card.accent_color, DAILY_ACCENT);
  assert.match(texts(card).join('\n'), /Série de 5 jours · prochain daily <t:1766185200:R>/);
});

test('carte du daily : bannière en tête, jointe au message', () => {
  const banner = bannerFile('daily');
  const { container, files } = dailyRewardCard(outcome(), { banner });
  const [first] = (container.toJSON() as Json).components ?? [];
  assert.equal(first.type, ComponentType.MediaGallery);
  assert.equal(first.items?.[0].media.url, `attachment://${banner.name}`);
  assert.deepEqual(files, [banner]);
  assert.match(banner.name, /^daily-[0-9a-f]{10}\.jpg$/);
});

test('carte du daily : sans bannière lisible, la carte part quand même', () => {
  const { container, files } = dailyRewardCard(outcome(), { banner: null });
  assert.notEqual(((container.toJSON() as Json).components ?? [])[0].type, ComponentType.MediaGallery);
  assert.deepEqual(files, []);
});

test('carte du daily : gains, série, prochain créneau et boutons vers l’Activity', () => {
  const card = dailyRewardCard(outcome(), { nextMilestone: 7, buttons: DAILY_CARD_BUTTONS }).container.toJSON() as Json;
  const content = texts(card).join('\n');
  assert.equal(card.accent_color, DAILY_ACCENT);
  assert.match(content, /Daily récupéré/);
  assert.match(content, /\+7 .*\+60 XP.*🔥 5/s);
  assert.match(content, /prochain daily <t:1766185200:R>/);
  assert.match(content, /Encore 2 jours pour le palier \*\*7 jours\*\*/);
  assert.deepEqual(buttons(card), ['activity:open:home', 'activity:open:inventory', 'activity:open:shop']);
});

test('carte du daily : expéditions, montagne en image et palier déjà annoncé', () => {
  const card = dailyRewardCard(
    outcome({
      expeditions: { count: 2, tiers: [], summary: '🥾🥾' },
      mountain: {
        mountainId: 'Everest',
        rarity: 'legendary',
        mountainLabel: 'Everest',
        rarityEmoji: '🟡',
        rarityLabel: 'Légendaire',
        image: 'https://res.cloudinary.com/everest.jpg',
        isDuplicate: true,
        fragmentsGained: 3,
        expeditionsAwarded: 0,
        expeditionsSummary: '',
      },
      streakHighlight: { milestone: 5, status: 'published' },
    }),
    { nextMilestone: 7, banner: null },
  ).container.toJSON() as Json;
  const content = texts(card).join('\n');
  assert.match(content, /\+2 expéditions 🥾🥾/);
  assert.match(content, /\+3 fragments 🧩/);
  assert.match(content, /Palier de \*\*5 jours\*\* atteint/);
  assert.doesNotMatch(content, /Encore/);
  const gallery = card.components?.find(component => component.type === ComponentType.MediaGallery);
  assert.equal(card.components?.filter(component => component.type === ComponentType.MediaGallery).length, 1);
  assert.equal(gallery?.items?.[0].media.url, 'https://res.cloudinary.com/everest.jpg');
});

test('carte du daily : seulement les boutons demandés, aucune ligne vide sans bouton', () => {
  assert.deepEqual(buttons(dailyRewardCard(outcome(), { buttons: ['home', 'inventory'] }).container.toJSON() as Json), ['activity:open:home', 'activity:open:inventory']);
  const bare = dailyRewardCard(outcome(), { banner: null }).container.toJSON() as Json;
  assert.deepEqual(buttons(bare), []);
  assert.equal(bare.components?.some(component => component.type === ComponentType.ActionRow), false);
});

test('prochain palier : le plus proche au-dessus de la série, aucun sans annonce', () => {
  assert.equal(nextStreakMilestone([30, 7, 14], 7), 14);
  assert.equal(nextStreakMilestone([7, 14], 20), null);
  assert.equal(nextStreakMilestone([], 1), null);
  assert.doesNotMatch(texts(dailyRewardCard(outcome()).container.toJSON() as Json).join('\n'), /palier/);
});
