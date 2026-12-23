import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cooldownSecondsOf, formatCooldown, isPlayable, parseEntry, pickRemainingNumber, rejectionOf, rejectionText, turnBlocker } from './bingo-rules';

const NOW = new Date('2026-12-23T11:00:00Z');
const later = (seconds: number) => new Date(NOW.getTime() + seconds * 1000);

test('seul un nombre seul est une saisie de jeu : le reste du salon n’est pas touché', () => {
  assert.equal(parseEntry('42'), 42);
  assert.equal(parseEntry('  7 '), 7);
  assert.equal(parseEntry('0'), 0);
  assert.equal(parseEntry('-3'), -3);
  assert.equal(parseEntry('250'), 250);
  for (const chat of ['', ' ', 'salut', '42 !', 'je tente 12', '1e2', '0x10', '4.5', '12a', '1 2']) {
    assert.equal(parseEntry(chat), null, JSON.stringify(chat));
  }
});

test('refus : hors plage, déjà joué, deux d’affilée, temps de recharge', () => {
  const state = { activeGuesses: [12], activeLastGuesserId: 'bob', activeCooldownUntil: new Map([['alice', later(60)]]) };
  assert.equal(rejectionOf(state, 'carol', 0, NOW), 'out-of-range');
  assert.equal(rejectionOf(state, 'carol', 101, NOW), 'out-of-range');
  assert.equal(rejectionOf(state, 'carol', 12, NOW), 'already-played');
  assert.equal(rejectionOf(state, 'bob', 13, NOW), 'not-your-turn');
  assert.equal(rejectionOf(state, 'alice', 13, NOW), 'cooldown');
  assert.equal(rejectionOf(state, 'alice', 13, later(60)), null, 'le temps de recharge se termine pile à l’heure');
  assert.equal(rejectionOf(state, 'carol', 13, NOW), null);
});

test('le bouton est refusé avant même le formulaire si le joueur ne peut pas jouer', () => {
  const state = { activeLastGuesserId: 'bob', activeCooldownUntil: new Map([['alice', later(30)]]) };
  assert.equal(turnBlocker(state, 'bob', NOW), 'not-your-turn');
  assert.equal(turnBlocker(state, 'alice', NOW), 'cooldown');
  assert.equal(turnBlocker(state, 'carol', NOW), null);
});

test('le temps de recharge restant s’affiche en horodatage relatif Discord', () => {
  assert.equal(rejectionText('cooldown', 5, later(90)), `⏳ Prochain coup <t:${Math.floor(later(90).getTime() / 1000)}:R>.`);
  assert.match(rejectionText('already-played', 5, null), /\*\*5\*\* est déjà sorti/);
});

test('réglage du temps de recharge : entier de 0 à 3 600 s, 300 s par défaut', () => {
  assert.equal(cooldownSecondsOf(undefined), 300);
  assert.equal(cooldownSecondsOf(0), 0);
  assert.equal(cooldownSecondsOf(90), 90);
  assert.equal(cooldownSecondsOf(-1), 300);
  assert.equal(cooldownSecondsOf(1.5), 300);
  assert.equal(cooldownSecondsOf(3601), 300);
  assert.equal(formatCooldown(300), '5 min');
  assert.equal(formatCooldown(90), '1 min 30 s');
  assert.equal(formatCooldown(45), '45 s');
});

test('partie jouable : ni gagnée, ni d’un autre jour (heure de Paris)', () => {
  const game = { activeThreadId: 'jeux', activeTarget: 77, activeStartedAt: new Date('2026-12-23T11:00:00Z') };
  assert.equal(isPlayable(game, new Date('2026-12-23T22:59:00Z')), true, '23 h 59 à Paris');
  assert.equal(isPlayable(game, new Date('2026-12-23T23:00:30Z')), false, 'minuit passé à Paris : en attente d’expiration');
  assert.equal(isPlayable({ ...game, activeWinnerId: 'bob' }, NOW), false, 'gagnée, récompenses en cours');
  assert.equal(isPlayable({ activeThreadId: 'jeux', activeTarget: 77 }, NOW), true, 'partie lancée par l’ancien code');
  assert.equal(isPlayable(null, NOW), false);
});

test('tirage aléatoire : uniforme parmi les numéros restants, jamais un numéro déjà joué', () => {
  const played = [1, 2, 3, 50, 100];
  assert.equal(pickRemainingNumber(played, () => 0), 4);
  assert.equal(pickRemainingNumber(played, () => 0.999999), 99);

  const seen = new Map<number, number>();
  for (let i = 0; i < 95; i++) {
    const num = pickRemainingNumber(played, () => (i + 0.5) / 95)!;
    seen.set(num, (seen.get(num) ?? 0) + 1);
  }
  assert.equal(seen.size, 95, 'chaque numéro restant a exactement une case de tirage');
  for (const num of played) assert.equal(seen.has(num), false);
});

test('tirage aléatoire : plus rien à tirer, aucun numéro', () => {
  const all = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.equal(pickRemainingNumber(all), null);
  assert.equal(pickRemainingNumber(all.filter((n) => n !== 64)), 64);
});
