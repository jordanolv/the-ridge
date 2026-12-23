import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STAMINA } from './constants';
import { canGrip, freshStamina, stepStamina } from './stamina';

test("tenir une prise vide la jauge moins vite que grimper", () => {
  const holding = stepStamina(freshStamina(), 'hold', 1);
  const climbing = stepStamina(freshStamina(), 'climb', 1);
  assert.equal(holding.value, STAMINA.max - STAMINA.holdDrainPerSecond);
  assert.equal(climbing.value, STAMINA.max - STAMINA.climbDrainPerSecond);
});

test('le vent double la consommation sur la paroi', () => {
  const calm = stepStamina(freshStamina(), 'climb', 1);
  const windy = stepStamina(freshStamina(), 'climb', 1, true);
  assert.equal(STAMINA.max - windy.value, 2 * (STAMINA.max - calm.value));
});

test("une jauge vide fait lâcher prise et interdit de se raccrocher", () => {
  const empty = stepStamina(freshStamina(), 'climb', 60);
  assert.equal(empty.value, 0);
  assert.equal(empty.exhausted, true);
  assert.equal(canGrip(empty), false);
});

test("l'épuisement ne se lève qu'après une vraie pause au sol", () => {
  const empty = stepStamina(freshStamina(), 'climb', 60);
  const brief = stepStamina(empty, 'rest', 0.1);
  assert.equal(canGrip(brief), false);
  const rested = stepStamina(empty, 'rest', STAMINA.recoverThreshold / STAMINA.regenPerSecond + 0.01);
  assert.equal(canGrip(rested), true);
});

test('la jauge se recharge au sol sans dépasser le maximum', () => {
  const tired = stepStamina(freshStamina(), 'climb', 2);
  assert.equal(stepStamina(tired, 'rest', 10).value, STAMINA.max);
});

test("en l'air la jauge ne bouge pas", () => {
  const tired = stepStamina(freshStamina(), 'climb', 2);
  assert.deepEqual(stepStamina(tired, 'none', 5), tired);
});
