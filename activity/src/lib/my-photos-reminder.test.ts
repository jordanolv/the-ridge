import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { MemberPhotosView } from '../../../src/features/member-photos/member-photos.types';
import { needsPhotosReminder } from './my-photos-reminder.ts';

const photo = { version: 'v1', width: 1536, height: 2048, uploadedAt: '2026-12-30T09:00:00.000Z' };

const view = (photos: number, overrides: Partial<MemberPhotosView> = {}): MemberPhotosView => ({
  storage: 'ready',
  reviewer: false,
  status: photos === 0 ? 'empty' : photos === 1 ? 'incomplete' : 'pending',
  slots: [0, 1, 2].map(slot => ({ slot, photo: slot < photos ? photo : null })),
  limits: { minPhotos: 2, maxPhotos: 3, maxBytes: 10 * 1024 * 1024, minSide: 600, formats: ['JPEG', 'PNG', 'WebP'] },
  ...overrides,
});

test('pastille photos : seulement quand la réponse dit qu’aucune photo n’est envoyée', () => {
  assert.equal(needsPhotosReminder({ status: 'ready', data: view(0) }), true);
});

test('pastille photos : rien pendant le chargement ni après une erreur', () => {
  assert.equal(needsPhotosReminder({ status: 'loading' }), false);
  assert.equal(needsPhotosReminder({ status: 'error' }), false);
});

test('pastille photos : disparaît dès la première photo, même en attente de validation', () => {
  assert.equal(needsPhotosReminder({ status: 'ready', data: view(1) }), false);
  assert.equal(needsPhotosReminder({ status: 'ready', data: view(2) }), false);
  assert.equal(needsPhotosReminder({ status: 'ready', data: view(2, { status: 'approved' }) }), false);
});

test('pastille photos : pas d’appel tant que le dépôt est fermé', () => {
  assert.equal(needsPhotosReminder({ status: 'ready', data: view(0, { storage: 'unavailable' }) }), false);
});
