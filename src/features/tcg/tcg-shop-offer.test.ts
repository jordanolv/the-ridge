import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { tcgShopOffer } from './tcg-shop-offer';

const open = { enabled: true, shopOpen: true, balance: 1000, weeklyLimit: null, boughtThisWeek: 0, maxQuantity: 10 };

describe('tcgShopOffer', () => {
  test('boutique ouverte, solde large : jusqu’à la quantité maximale', () => {
    assert.deepEqual(tcgShopOffer(open, 25), { maxQuantity: 10, blocker: null, missing: 0 });
  });

  test('boutique fermée : refus explicite, même avec du solde', () => {
    assert.deepEqual(tcgShopOffer({ ...open, shopOpen: false }, 25), { maxQuantity: 0, blocker: 'closed', missing: 0 });
  });

  test('TCG coupé : le refus « pas encore ouvert » prime sur la fermeture', () => {
    assert.equal(tcgShopOffer({ ...open, enabled: false, shopOpen: false }, 25).blocker, 'disabled');
  });

  test('limite de la semaine atteinte', () => {
    assert.deepEqual(tcgShopOffer({ ...open, weeklyLimit: 3, boughtThisWeek: 3 }, 25), { maxQuantity: 0, blocker: 'limit', missing: 0 });
  });

  test('la limite restante borne la quantité', () => {
    assert.equal(tcgShopOffer({ ...open, weeklyLimit: 3, boughtThisWeek: 1 }, 25).maxQuantity, 2);
  });

  test('solde insuffisant pour un seul booster : montant manquant', () => {
    assert.deepEqual(tcgShopOffer({ ...open, balance: 10 }, 25), { maxQuantity: 0, blocker: 'funds', missing: 15 });
  });

  test('le solde borne la quantité au lieu de griser le bouton', () => {
    assert.deepEqual(tcgShopOffer({ ...open, balance: 60 }, 25), { maxQuantity: 2, blocker: null, missing: 0 });
  });

  test('limite et solde à zéro : la limite est annoncée d’abord', () => {
    assert.equal(tcgShopOffer({ ...open, balance: 0, weeklyLimit: 1, boughtThisWeek: 1 }, 25).blocker, 'limit');
  });

  test('booster gratuit : seule la quantité maximale compte', () => {
    assert.deepEqual(tcgShopOffer({ ...open, balance: 0 }, 0), { maxQuantity: 10, blocker: null, missing: 0 });
  });
});
