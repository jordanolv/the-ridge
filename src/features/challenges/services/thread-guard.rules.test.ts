import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ChallengeRecord } from '../challenge.types';
import { ThreadMessage, hasLink, isOffTopic } from './thread-guard.rules';

const VALIDATOR_ROLE = '123456789012345678';

const challenge = (patch: Partial<ChallengeRecord> = {}) => ({
  status: 'published' as const,
  proofOnlyThread: true,
  proofKinds: ['video', 'image'] as ChallengeRecord['proofKinds'],
  validatorRoleId: VALIDATOR_ROLE,
  ...patch,
});

const message = (patch: Partial<ThreadMessage> = {}): ThreadMessage => ({
  threadId: 't1',
  messageId: 'm1',
  author: { id: 'alice', isAdmin: false, roleIds: [] },
  fromBot: false,
  system: false,
  content: 'bravo à tous !',
  attachments: [],
  ...patch,
});

const video = { url: 'https://cdn/run.mp4', name: 'run.mp4', contentType: 'video/mp4' };
const image = { url: 'https://cdn/radar.png', name: 'radar.png', contentType: 'image/png' };
const pdf = { url: 'https://cdn/regles.pdf', name: 'regles.pdf', contentType: 'application/pdf' };

test('fil réservé aux preuves : un message de membre sans pièce jointe acceptée ni lien est hors sujet', () => {
  assert.equal(isOffTopic(challenge(), message()), true);
  assert.equal(isOffTopic(challenge(), message({ content: '' })), true, 'sticker ou message vide');
  assert.equal(isOffTopic(challenge(), message({ attachments: [pdf] })), true, 'pièce jointe d un type non accepté');
  assert.equal(isOffTopic(challenge({ proofKinds: ['video'] }), message({ attachments: [image] })), true, 'capture sur un défi vidéo seulement');
});

test('fil réservé aux preuves : preuve jointe et liens restent', () => {
  assert.equal(isOffTopic(challenge(), message({ attachments: [video] })), false);
  assert.equal(isOffTopic(challenge(), message({ attachments: [pdf, image] })), false);
  assert.equal(isOffTopic(challenge(), message({ attachments: [{ ...video, contentType: null }] })), false, 'type déduit de l extension');
  for (const content of [
    'https://medal.tv/games/forza/clips/abc',
    'mon run : https://youtu.be/xyz',
    'http://example.org/preuve',
  ]) assert.equal(isOffTopic(challenge(), message({ content })), false, content);
  assert.equal(hasLink('www.youtube.com sans protocole'), false);
});

test('fil réservé aux preuves : bot, message système, admins et rôle validateur jamais supprimés', () => {
  assert.equal(isOffTopic(challenge(), message({ fromBot: true })), false);
  assert.equal(isOffTopic(challenge(), message({ system: true })), false);
  assert.equal(isOffTopic(challenge(), message({ author: { id: 'admin', isAdmin: true, roleIds: [] } })), false);
  assert.equal(isOffTopic(challenge(), message({ author: { id: 'vic', isAdmin: false, roleIds: [VALIDATOR_ROLE] } })), false);
  assert.equal(isOffTopic(challenge({ validatorRoleId: null }), message({ author: { id: 'vic', isAdmin: false, roleIds: [VALIDATOR_ROLE] } })), true);
});

test('fil réservé aux preuves : rien n est supprimé option désactivée ou défi hors publication', () => {
  assert.equal(isOffTopic(challenge({ proofOnlyThread: false }), message()), false);
  for (const status of ['draft', 'publishing', 'closed'] as const) {
    assert.equal(isOffTopic(challenge({ status }), message()), false, status);
  }
});
