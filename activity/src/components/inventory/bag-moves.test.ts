import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { InventorySummary, InventoryTheme } from '../../../../src/features/activity/inventory.types';
import { canDragFrom, planDrop, type DropPlan, type EquippedTheme } from './bag-moves.ts';
import { arrangeBag, bagItems, layoutOf, type BagCell, type LockerItem } from './locker.ts';

const theme = (id: string, extra: Partial<InventoryTheme> = {}): InventoryTheme => ({
  id,
  label: id,
  isDefault: false,
  owned: true,
  equipped: false,
  expiresAt: null,
  forever: true,
  style: { panelColor: '#000000', panelOpacity: 0.5, accent: '#ffffff' },
  ...extra,
});

const CLASSIQUE = theme('classique', { isDefault: true, forever: false });
const pack = (tier: 'sentier' | 'falaise' | 'sommet', count = 1): LockerItem => ({ key: `pack:${tier}`, kind: 'pack', tier, count });
const themeItem = (id: string): LockerItem => ({ key: `theme:${id}`, kind: 'theme', theme: theme(id) });
const keys = (cells: readonly BagCell[]) => layoutOf(cells);
const equippedWith = (current: InventoryTheme | null): EquippedTheme => ({ theme: current, defaultThemeId: 'classique' });

function summary(activeId: string, owned: InventoryTheme[]): InventorySummary {
  return {
    balance: 0,
    peakHunters: { packs: { sentier: 2, falaise: 0, sommet: 1 }, expeditions: { sentier: 0, falaise: 1, sommet: 0 }, fragments: 0, fragmentsPerExpedition: 20 },
    themes: { activeId, hasOwnedPaidThemes: true, items: [CLASSIQUE, ...owned].map(t => ({ ...t, equipped: t.id === activeId })) },
    colorRole: {
      active: false,
      canEdit: false,
      blockedReason: 'no-rental',
      supportsGradient: false,
      primaryHex: null,
      secondaryHex: null,
      label: null,
      expiresAt: null,
      presets: [],
    },
    bagLayout: [],
  };
}

function expectCells(plan: DropPlan): BagCell[] {
  assert.ok(plan.kind === 'arrange' || plan.kind === 'equip', `plan inattendu : ${plan.kind}`);
  return plan.cells;
}

test('le design équipé quitte le sac : il est dans sa case', () => {
  const items = bagItems(summary('2026', [theme('2026'), theme('aurore')]));
  assert.deepEqual(items.map(item => item.key), ['pack:sentier', 'pack:sommet', 'ticket:falaise', 'theme:aurore']);
});

test('chaque objet reprend sa case enregistrée, les nouveaux prennent la première libre, jamais deux fois', () => {
  const items = [pack('sentier'), pack('sommet'), themeItem('aurore')];
  const cells = arrangeBag(items, [null, 'theme:aurore', 'pack:everest', 'pack:sentier', 'theme:aurore']);
  assert.deepEqual(keys(cells), ['pack:sommet', 'theme:aurore', null, 'pack:sentier']);
  assert.equal(cells.length, 20);
  assert.equal(cells.filter(Boolean).length, items.length);
});

test('une case lointaine agrandit le sac d’une rangée pour garder de la place', () => {
  const cells = arrangeBag([pack('sentier')], [...Array(19).fill(null), 'pack:sentier']);
  assert.equal(cells.length, 40);
  assert.equal(cells[19]?.key, 'pack:sentier');
});

test('déplacer dans le sac : case vide = déplacement, case occupée = échange', () => {
  const cells = arrangeBag([pack('sentier'), pack('sommet')], ['pack:sentier', 'pack:sommet']);
  const equipped = equippedWith(CLASSIQUE);
  assert.deepEqual(keys(expectCells(planDrop(cells, equipped, { zone: 'bag', index: 0 }, { zone: 'bag', index: 5 }))), [
    null,
    'pack:sommet',
    null,
    null,
    null,
    'pack:sentier',
  ]);
  assert.deepEqual(keys(expectCells(planDrop(cells, equipped, { zone: 'bag', index: 0 }, { zone: 'bag', index: 1 }))), ['pack:sommet', 'pack:sentier']);
  assert.deepEqual(planDrop(cells, equipped, { zone: 'bag', index: 1 }, { zone: 'bag', index: 1 }), { kind: 'none' });
  assert.deepEqual(planDrop(cells, equipped, { zone: 'bag', index: 3 }, { zone: 'bag', index: 0 }), { kind: 'none' });
});

test('déposer un design sur sa case l’équipe et renvoie l’ancien à la place libérée', () => {
  const cells = arrangeBag([pack('sentier'), themeItem('aurore')], ['pack:sentier', null, 'theme:aurore']);
  const plan = planDrop(cells, equippedWith(theme('2026', { equipped: true })), { zone: 'bag', index: 2 }, { zone: 'equipped-theme' });
  assert.equal(plan.kind, 'equip');
  assert.equal(plan.kind === 'equip' && plan.themeId, 'aurore');
  assert.deepEqual(keys(expectCells(plan)), ['pack:sentier', null, 'theme:2026']);
  const returned = expectCells(plan)[2];
  assert.equal(returned?.kind === 'theme' && returned.theme.equipped, false);

  const fromDefault = planDrop(cells, equippedWith(CLASSIQUE), { zone: 'bag', index: 2 }, { zone: 'equipped-theme' });
  assert.deepEqual(keys(expectCells(fromDefault)), ['pack:sentier']);
});

test('un pack ou un ticket ne s’équipe pas', () => {
  const cells = arrangeBag([pack('sentier')], []);
  const plan = planDrop(cells, equippedWith(CLASSIQUE), { zone: 'bag', index: 0 }, { zone: 'equipped-theme' });
  assert.equal(plan.kind, 'refuse');
});

test('retirer le design équipé vers le sac : case libre = thème standard remis, autre design = échange, pack = refus', () => {
  const cells = arrangeBag([pack('sentier'), themeItem('aurore')], ['pack:sentier', 'theme:aurore']);
  const equipped = equippedWith(theme('2026', { equipped: true }));

  const toEmpty = planDrop(cells, equipped, { zone: 'equipped-theme' }, { zone: 'bag', index: 4 });
  assert.equal(toEmpty.kind === 'equip' && toEmpty.themeId, 'classique');
  assert.deepEqual(keys(expectCells(toEmpty)), ['pack:sentier', 'theme:aurore', null, null, 'theme:2026']);

  const onTheme = planDrop(cells, equipped, { zone: 'equipped-theme' }, { zone: 'bag', index: 1 });
  assert.equal(onTheme.kind === 'equip' && onTheme.themeId, 'aurore');
  assert.deepEqual(keys(expectCells(onTheme)), ['pack:sentier', 'theme:2026']);

  assert.equal(planDrop(cells, equipped, { zone: 'equipped-theme' }, { zone: 'bag', index: 0 }).kind, 'refuse');
});

test('le thème standard ne se retire pas', () => {
  const cells = arrangeBag([], []);
  const equipped = equippedWith(CLASSIQUE);
  assert.equal(canDragFrom(cells, equipped, { zone: 'equipped-theme' }), false);
  assert.deepEqual(planDrop(cells, equipped, { zone: 'equipped-theme' }, { zone: 'bag', index: 0 }), { kind: 'none' });
});

test('aucun déplacement ne perd ni ne duplique d’objet', () => {
  const items = [pack('sentier'), pack('falaise'), pack('sommet'), themeItem('aurore'), themeItem('crepuscule')];
  const equipped = equippedWith(theme('2026', { equipped: true }));
  let cells = arrangeBag(items, []);
  for (let from = 0; from < 8; from++) {
    for (let to = 0; to < 8; to++) {
      const plan = planDrop(cells, equipped, { zone: 'bag', index: from }, { zone: 'bag', index: to });
      if (plan.kind !== 'arrange') continue;
      cells = arrangeBag(items, layoutOf(plan.cells));
      const present = layoutOf(cells).filter(Boolean).sort();
      assert.deepEqual(present, items.map(item => item.key).sort());
    }
  }
});
