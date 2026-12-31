import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComponentType, MessageFlags } from 'discord.js';
import { bannerFile } from '../../../shared/discord/banners';
import leaderboardCommand from '../slash/leaderboard';
import {
  clampPage,
  formatLeaderboardDelta,
  formatLeaderboardValue,
  formatNumber,
  formatVoiceTime,
  LEADERBOARD_ACCENT,
  LEADERBOARD_CATEGORY_SELECT_ID,
  LEADERBOARD_TYPES,
  leaderboardActivityButtonId,
  leaderboardPageButtonId,
  parseLeaderboardButtonId,
  parseLeaderboardSelectValue,
  renderLeaderboardCard,
  resolvePageDisplayNames,
  totalPagesOf,
  type LeaderboardEntry,
  type LeaderboardType,
} from './leaderboard.view';

interface JsonComponent {
  type: number;
  content?: string;
  custom_id?: string;
  label?: string;
  disabled?: boolean;
  divider?: boolean;
  options?: { label: string; value: string; default?: boolean }[];
  items?: { media: { url: string }; description?: string }[];
  components?: JsonComponent[];
}

function makeEntries(count: number, step = 100): LeaderboardEntry[] {
  return Array.from({ length: count }, (_, idx) => ({
    userId: `u${idx + 1}`,
    displayName: `Membre${idx + 1}`,
    value: (count - idx) * step,
  }));
}

function inspect(card: ReturnType<typeof renderLeaderboardCard>) {
  const json = card.container.toJSON() as unknown as { accent_color?: number; components: JsonComponent[] };
  const components = json.components;
  const texts = components.filter(c => c.type === ComponentType.TextDisplay).map(c => c.content ?? '');
  const galleries = components.filter(c => c.type === ComponentType.MediaGallery);
  const rows = components.filter(c => c.type === ComponentType.ActionRow);
  const selects = rows.flatMap(r => r.components ?? []).filter(c => c.type === ComponentType.StringSelect);
  const buttons = rows.flatMap(r => r.components ?? []).filter(c => c.type === ComponentType.Button);
  return { json, components, texts, galleries, rows, selects, buttons };
}

test('formatage des nombres et valeurs de chaque catégorie', () => {
  assert.match(formatNumber(7935), /^7\s935$/);
  assert.match(formatLeaderboardValue('messages', 7935), /^7\s935 msg$/);
  assert.equal(formatVoiceTime(0), '0 min');
  assert.equal(formatVoiceTime(45), '< 1 min');
  assert.equal(formatVoiceTime(1800), '30 min');
  assert.equal(formatVoiceTime(7200), '2 h');
  assert.equal(formatVoiceTime(3600 * 124 + 300), '124 h 05');
  assert.match(formatVoiceTime(3600 * 1020 + 1800), /^1\s020 h 30$/);
  assert.equal(formatLeaderboardValue('streak', 1), '1 jour');
  assert.match(formatLeaderboardValue('streak', 1200), /^1\s200 jours$/);
  assert.equal(formatLeaderboardValue('mountains', 14, 50), '14/50');
  assert.equal(formatLeaderboardValue('mountains', 1), '1 montagne');
  assert.equal(formatLeaderboardDelta('mountains', 3), '3 montagnes');
  assert.equal(formatLeaderboardValue('parties', 1), '1 soirée');
  assert.equal(formatLeaderboardValue('parties', 12), '12 soirées');
  assert.equal(formatLeaderboardValue('arcade', 1), '1 victoire');
  assert.match(formatLeaderboardValue('arcade', 1024), /^1\s024 victoires$/);
});

test('calcul et bornage de la pagination', () => {
  assert.equal(totalPagesOf(0), 1);
  assert.equal(totalPagesOf(1), 1);
  assert.equal(totalPagesOf(10), 1);
  assert.equal(totalPagesOf(11), 2);
  assert.equal(totalPagesOf(24), 3);

  assert.equal(clampPage(0, 3), 1);
  assert.equal(clampPage(-5, 3), 1);
  assert.equal(clampPage(Number.NaN, 3), 1);
  assert.equal(clampPage(2.8, 3), 2);
  assert.equal(clampPage(99, 3), 3);
});

test('parsing des customId (pagination + rétrocompatibilité anciens boutons + menu)', () => {
  assert.deepEqual(parseLeaderboardButtonId(leaderboardPageButtonId('next', 'vocal', 2)), { type: 'vocal', page: 2 });
  assert.deepEqual(parseLeaderboardButtonId(leaderboardPageButtonId('prev', 'mountains', 1)), { type: 'mountains', page: 1 });
  assert.deepEqual(parseLeaderboardButtonId('leaderboard_messages'), { type: 'messages', page: 1 });
  assert.deepEqual(parseLeaderboardButtonId('leaderboard_arcade'), { type: 'arcade', page: 1 });
  assert.equal(parseLeaderboardButtonId('leaderboard_inconnu'), null);
  assert.equal(parseLeaderboardButtonId('leaderboard:next:messages:0'), null);
  assert.equal(parseLeaderboardButtonId('autre:bouton'), null);

  assert.equal(parseLeaderboardSelectValue('streak'), 'streak');
  assert.equal(parseLeaderboardSelectValue('inconnu'), null);
  assert.equal(parseLeaderboardSelectValue(undefined), null);
});

test('page 1 sépare podium Top 3 et rangs 4-10, porte la bannière en tête, le menu et les boutons aux bornes', () => {
  const banner = bannerFile('leaderboard');
  const entries = makeEntries(24, 150);
  entries[0].value = 7935;
  entries[3].displayName = 'jordan_olv';

  const card = renderLeaderboardCard(
    { type: 'messages', entries, requesterId: 'u4' },
    { page: 1, banner, showActivityButton: true },
  );
  assert.equal(card.page, 1);
  assert.equal(card.totalPages, 3);
  assert.deepEqual(card.files, [banner]);

  const { json, components, texts, galleries, selects, buttons } = inspect(card);
  assert.equal(json.accent_color, LEADERBOARD_ACCENT);
  assert.equal(components[0].type, ComponentType.MediaGallery);
  assert.equal(galleries.length, 1);
  assert.equal(galleries[0].items?.[0].media.url, `attachment://${banner.name}`);

  assert.equal(texts.length, 4);
  const [header, podium, rest, footer] = texts;
  assert.match(header, /## 💬 Messages/);
  assert.match(header, /Top 10 sur 24 membres classés/);

  assert.equal(podium.split('\n').length, 3);
  assert.match(podium, /🥇 \*\*Membre1\*\* — \*\*7\s935 msg\*\*/);
  assert.match(podium, /🥉 \*\*Membre3\*\*/);

  const podiumIndex = components.findIndex(c => c.content === podium);
  const restIndex = components.findIndex(c => c.content === rest);
  assert.equal(components[podiumIndex + 1].type, ComponentType.Separator);
  assert.equal(restIndex, podiumIndex + 2);

  assert.equal(rest.split('\n').length, 7);
  assert.match(rest, /`#4` \*\*__jordan\\_olv__\*\* \*\(toi\)\* — \*\*3\s150 msg\*\*/);
  assert.match(rest, /`#10` \*\*Membre10\*\*/);

  assert.match(footer, /Ton rang : \*\*#4\*\*/);
  assert.match(footer, /à 150 msg du #3/);
  assert.match(footer, /Page 1\/3$/);

  assert.equal(selects.length, 1);
  assert.equal(selects[0].custom_id, LEADERBOARD_CATEGORY_SELECT_ID);
  assert.deepEqual(selects[0].options?.map(o => o.value), [...LEADERBOARD_TYPES]);
  assert.equal(selects[0].options?.find(o => o.value === 'messages')?.default, true);
  assert.equal(selects[0].options?.filter(o => o.default).length, 1);

  assert.deepEqual(buttons.map(b => [b.custom_id, b.disabled ?? false]), [
    ['leaderboard:prev:messages:1', true],
    ['leaderboard:next:messages:2', false],
    ['activity:open:leaderboards?board=messages', false],
  ]);
});

test('pages 2 et 3 affichent 10 membres (#11-20 puis #21-24) avec bornes correctes et clamp', () => {
  const entries = makeEntries(24, 100);
  const page2 = renderLeaderboardCard({ type: 'vocal', entries, requesterId: 'u12' }, { page: 2, banner: null, showActivityButton: false });
  assert.equal(page2.page, 2);
  assert.equal(page2.totalPages, 3);
  assert.deepEqual(page2.files, []);

  const view2 = inspect(page2);
  assert.equal(view2.galleries.length, 0);
  assert.equal(view2.texts.length, 3);
  assert.match(view2.texts[0], /Rangs #11 à #20 sur 24 membres classés/);
  const lines2 = view2.texts[1].split('\n');
  assert.equal(lines2.length, 10);
  assert.match(lines2[0], /^`#11`/);
  assert.match(lines2[1], /^`#12` \*\*__Membre12__\*\* \*\(toi\)\*/);
  assert.match(lines2[9], /^`#20`/);
  assert.match(view2.texts[2], /Page 2\/3$/);
  assert.deepEqual(view2.buttons.map(b => [b.custom_id, b.disabled ?? false]), [
    ['leaderboard:prev:vocal:1', false],
    ['leaderboard:next:vocal:3', false],
  ]);

  const clamped = renderLeaderboardCard({ type: 'vocal', entries, requesterId: 'u1' }, { page: 99, banner: null, showActivityButton: true });
  assert.equal(clamped.page, 3);
  const view3 = inspect(clamped);
  assert.equal(view3.texts[1].split('\n').length, 4);
  assert.match(view3.texts[1], /`#21`[\s\S]*`#24`/);
  assert.match(view3.texts[2], /Ton rang : \*\*#1\*\*.*\+1 min sur #2.*Page 3\/3$/);
  assert.deepEqual(view3.buttons.map(b => [b.custom_id, b.disabled ?? false]), [
    ['leaderboard:prev:vocal:2', false],
    ['leaderboard:next:vocal:3', true],
    ['activity:open:leaderboards?board=voice', false],
  ]);
});

test('classement d une seule page, petit podium (<=3) et classement vide masquent la pagination', () => {
  const single = inspect(renderLeaderboardCard({ type: 'streak', entries: makeEntries(3), requesterId: 'u99' }, { page: 1, banner: null, showActivityButton: false }));
  assert.equal(single.texts.length, 3, 'podium seul sans bloc 4-10 vide');
  assert.match(single.texts[2], /Tu n’apparais pas encore dans ce classement · Page 1\/1/);
  assert.equal(single.buttons.length, 0);
  assert.equal(single.rows.length, 1, 'uniquement le select');

  const withActivity = inspect(renderLeaderboardCard({ type: 'arcade', entries: makeEntries(5), requesterId: 'u2' }, { page: 1, banner: null, showActivityButton: true }));
  assert.deepEqual(withActivity.buttons.map(b => b.custom_id), ['activity:open:leaderboards']);

  const empty = inspect(renderLeaderboardCard({ type: 'parties', entries: [], requesterId: 'u1' }, { page: 1, banner: null, showActivityButton: false }));
  assert.match(empty.texts[1], /Aucune donnée disponible/);
  assert.match(empty.texts[2], /Page 1\/1$/);
  assert.equal(empty.buttons.length, 0);
});

test('changement de catégorie : mapping des boutons Activity et rendu Expédition avec raretés', () => {
  const expected: Record<LeaderboardType, string> = {
    messages: 'activity:open:leaderboards?board=messages',
    vocal: 'activity:open:leaderboards?board=voice',
    streak: 'activity:open:leaderboards?board=streak',
    mountains: 'activity:open:leaderboards?board=mountains',
    parties: 'activity:open:leaderboards',
    arcade: 'activity:open:leaderboards',
  };
  for (const type of LEADERBOARD_TYPES) {
    assert.equal(leaderboardActivityButtonId(type), expected[type], type);
  }

  const card = renderLeaderboardCard(
    {
      type: 'mountains',
      totalMountains: 50,
      requesterId: 'u2',
      entries: [
        { userId: 'u1', displayName: 'Lyra', value: 18, detail: '🟡×2 🟣×5' },
        { userId: 'u2', displayName: 'Jordan', value: 14, detail: '🟣×3 🔵×6' },
      ],
    },
    { page: 1, banner: null, showActivityButton: true },
  );
  const view = inspect(card);
  assert.match(view.texts[1], /🥇 \*\*Lyra\*\* — \*\*18\/50\*\* · 🟡×2 🟣×5/);
  assert.match(view.texts[1], /🥈 \*\*__Jordan__\*\* \*\(toi\)\* — \*\*14\/50\*\* · 🟣×3 🔵×6/);
  assert.match(view.texts[2], /Ton rang : \*\*#2\*\* · \*\*14\/50\*\* \(à 4 montagnes du #1\) · Page 1\/1/);
});

test('écho public : aligné (podium + séparateur + 4-10 + nombres formatés), sans bannière ni contrôles', () => {
  const entries = makeEntries(15, 250);
  const card = renderLeaderboardCard(
    { type: 'messages', entries, requesterId: 'u4' },
    { page: 1, navigation: false, audience: 'public' },
  );
  assert.deepEqual(card.files, []);

  const view = inspect(card);
  assert.equal(view.galleries.length, 0);
  assert.equal(view.rows.length, 0);
  assert.equal(view.selects.length, 0);
  assert.equal(view.buttons.length, 0);
  assert.equal(view.texts.length, 4);
  assert.match(view.texts[1], /🥇 \*\*Membre1\*\* — \*\*3\s750 msg\*\*/);
  assert.match(view.texts[2], /`#4` \*\*__Membre4__\*\* — \*\*3\s000 msg\*\*/);
  assert.doesNotMatch(view.texts[2], /\(toi\)/);
  assert.match(view.texts[3], /<@u4> est \*\*#4\*\* · \*\*3\s000 msg\*\*/);
  assert.doesNotMatch(view.texts[3], /Page /);
});

test('ownership des interactions : un autre membre est refusé en éphémère sur bouton et select', async () => {
  const replies: { content: string; flags: number }[] = [];
  let deferred = false;
  const fakeBase = {
    user: { id: 'intrus' },
    message: { id: 'msg-1', interactionMetadata: { user: { id: 'auteur' } }, flags: { has: () => false } },
    reply: async (options: { content: string; flags: number }) => { replies.push(options); },
    deferUpdate: async () => { deferred = true; },
  };

  await leaderboardCommand.handleButtonInteraction({ ...fakeBase, customId: 'leaderboard:next:messages:2' } as never, {} as never);
  await leaderboardCommand.handleButtonInteraction({ ...fakeBase, customId: 'leaderboard_vocal' } as never, {} as never);
  await leaderboardCommand.handleSelectInteraction({ ...fakeBase, customId: LEADERBOARD_CATEGORY_SELECT_ID, values: ['streak'] } as never, {} as never);

  assert.equal(deferred, false);
  assert.equal(replies.length, 3);
  for (const reply of replies) {
    assert.equal(reply.flags, MessageFlags.Ephemeral);
    assert.match(reply.content, /ne t’appartient pas/);
  }
});

test('échappement des pseudos : pas de contournement sur <@, mentions neutralisées, liens masqués et retours à la ligne échappés', () => {
  const card = renderLeaderboardCard(
    {
      type: 'messages',
      requesterId: 'u4',
      entries: [
        { userId: 'u1', displayName: '<@x> — **99 999 msg**', value: 500 },
        { userId: 'u2', displayName: '[clique](https://evil.example) @everyone', value: 400 },
        { userId: 'u3', displayName: 'Ligne1\nLigne2\r\n<@123456789012345678>', value: 300 },
        { userId: 'u4', displayName: '<@u4>', value: 200, isMentionFallback: true },
      ],
    },
    { page: 1, banner: null, showActivityButton: false },
  );
  const view = inspect(card);
  const [podium, rest] = [view.texts[1], view.texts[2]];

  assert.match(podium, /🥇 \*\*<\u200b@x> — \\\*\\\*99 999 msg\\\*\\\*\*\* — \*\*500 msg\*\*/);
  assert.match(podium, /🥈 \*\*\\\[clique]\(https:\/\/evil\.example\) @\u200beveryone\*\*/);
  assert.doesNotMatch(podium, /(?<!\\)\[clique\]\(https:\/\/evil\.example\)/);
  assert.equal(podium.split('\n').length, 3, 'les retours à la ligne dans un pseudo ne créent pas de fausse ligne');
  assert.match(podium, /🥉 \*\*Ligne1 Ligne2 <\u200b@123456789012345678>\*\*/);
  assert.match(rest, /^`#4` <@u4> \*\(toi\)\* — \*\*200 msg\*\*$/);
});

test('rendu pré-paginé (page 2+, totalEntries, requesterStanding) et cas limites vocal < 1 min / page à 1 membre', () => {
  const singleLastPage = renderLeaderboardCard(
    {
      type: 'vocal',
      requesterId: 'u1',
      totalEntries: 11,
      page: 2,
      requesterStanding: { rank: 1, value: 3630, neighborValue: 3600 },
      entries: [{ userId: 'u11', displayName: 'Dernier', value: 600 }],
    },
    { page: 2, banner: null, showActivityButton: false },
  );
  const view = inspect(singleLastPage);
  assert.match(view.texts[0], /Rang #11 sur 11 membres classés/);
  assert.match(view.texts[1], /^`#11` \*\*Dernier\*\* — 10 min$/);
  assert.match(view.texts[2], /Ton rang : \*\*#1\*\* · \*\*1 h\*\* \(< 1 min d’avance sur #2\) · Page 2\/2$/);

  const unranked = renderLeaderboardCard(
    {
      type: 'messages',
      requesterId: 'u99',
      totalEntries: 25,
      page: 2,
      requesterStanding: null,
      entries: makeEntries(10),
    },
    { page: 2, banner: null, showActivityButton: false },
  );
  const unrankedView = inspect(unranked);
  assert.match(unrankedView.texts[0], /Rangs #11 à #20 sur 25 membres classés/);
  assert.match(unrankedView.texts[2], /Tu n’apparais pas encore dans ce classement · Page 2\/3$/);
});

test('resolvePageDisplayNames : résout Discord, sinon fallbackName, sinon mention de repli marquée', async () => {
  const client = {
    users: {
      fetch: async (id: string) => {
        if (id === 'u1') return { displayName: 'Lyra', username: 'lyra_u' };
        if (id === 'u2') return { displayName: '', username: 'max_user' };
        throw new Error('Unknown User');
      },
    },
  };

  const resolved = await resolvePageDisplayNames(client as never, [
    { userId: 'u1', fallbackName: 'AncienNom', value: 10 },
    { userId: 'u2', fallbackName: 'Fallback2', value: 8 },
    { userId: 'u3', fallbackName: 'NomEnBase', value: 6 },
    { userId: 'u4', value: 4 },
  ]);

  assert.deepEqual(resolved, [
    { userId: 'u1', value: 10, detail: undefined, displayName: 'Lyra' },
    { userId: 'u2', value: 8, detail: undefined, displayName: 'max_user' },
    { userId: 'u3', value: 6, detail: undefined, displayName: 'NomEnBase' },
    { userId: 'u4', value: 4, detail: undefined, displayName: '<@u4>', isMentionFallback: true },
  ]);
});
