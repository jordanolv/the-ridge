import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { TCG_RARITIES, type TcgRarity } from './tcg.types';
import { parseRecycleSelection, previewRecycle, TCG_MAX_RECYCLE_SELECTION, tradeBalance, tradeableSelection, type TcgSelectableCard } from './tcg-selection';

const VALUES = Object.fromEntries(TCG_RARITIES.map((rarity, index) => [rarity, index + 1])) as Record<TcgRarity, number>;

const card = (id: string, rarity: TcgRarity, count: number, reserved = 0): TcgSelectableCard => {
  const free = Math.max(0, count - reserved);
  return { id, rarity, count, tradeable: rarity === 'secret' ? 0 : free, spare: Math.max(0, free - 1) };
};

describe('previewRecycle', () => {
  test('garde un exemplaire de chaque carte, compte les fragments par rareté', () => {
    const preview = previewRecycle([card('a', 'common', 3), card('b', 'rare', 2), card('c', 'epic', 1)], VALUES);
    assert.deepEqual(preview, { cardIds: ['a', 'b'], cards: 3, fragments: 2 * 1 + 1 * 3 });
  });

  test('les cartes réservées par une offre ne sont pas recyclées', () => {
    assert.deepEqual(previewRecycle([card('a', 'common', 2, 1)], VALUES), { cardIds: [], cards: 0, fragments: 0 });
  });

  test('les Secrètes Or se recyclent même si elles ne s’échangent pas', () => {
    assert.deepEqual(previewRecycle([card('s', 'secret', 2)], VALUES).cardIds, ['s']);
  });
});

describe('tradeBalance', () => {
  test('carte pour carte, même rareté : équivalent', () => {
    assert.equal(tradeBalance(['rare', 'common'], ['common', 'rare'], 0, 3), 'equivalent');
  });

  test('tolérance d’une rareté', () => {
    assert.equal(tradeBalance(['rare'], ['holo'], 1, 3), 'equivalent');
    assert.equal(tradeBalance(['rare'], ['epic'], 1, 3), 'unequal');
  });

  test('pas autant de cartes de chaque côté', () => {
    assert.equal(tradeBalance(['rare'], [], 1, 3), 'uneven');
  });

  test('les Secrètes Or sont exclues', () => {
    assert.equal(tradeBalance(['secret'], ['secret'], 0, 3), 'untradeable');
  });

  test('au-delà du maximum de cartes', () => {
    assert.equal(tradeBalance(['common', 'common', 'common', 'common'], ['common', 'common', 'common', 'common'], 0, 3), 'too-many');
  });

  test('rien de choisi', () => {
    assert.equal(tradeBalance([], [], 0, 3), 'empty');
  });
});

test('tradeableSelection ignore les cartes sans exemplaire libre', () => {
  assert.deepEqual(tradeableSelection([card('a', 'common', 1), card('b', 'rare', 1, 1), card('s', 'secret', 2)]), ['a']);
});

describe('parseRecycleSelection', () => {
  const isId = (value: unknown) => typeof value === 'string' && /^[0-9a-f]{24}$/.test(value);
  const id = 'a'.repeat(24);

  test('sans sélection : tous les doubles, comme avant', () => {
    assert.equal(parseRecycleSelection({}, isId), null);
    assert.equal(parseRecycleSelection(undefined, isId), null);
  });

  test('une sélection valide est rendue telle quelle', () => {
    assert.deepEqual(parseRecycleSelection({ cardIds: [id] }, isId), [id]);
  });

  test('sélection vide, mal formée ou trop longue : refusée', () => {
    assert.equal(parseRecycleSelection({ cardIds: [] }, isId), undefined);
    assert.equal(parseRecycleSelection({ cardIds: ['x'] }, isId), undefined);
    assert.equal(parseRecycleSelection({ cardIds: id }, isId), undefined);
    assert.equal(parseRecycleSelection({ cardIds: Array(TCG_MAX_RECYCLE_SELECTION + 1).fill(id) }, isId), undefined);
  });
});
