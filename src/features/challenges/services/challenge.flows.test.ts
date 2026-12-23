import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromZonedTime } from 'date-fns-tz';
import { ChallengeRecord, MessageView, ProofRecord } from '../challenge.types';
import { createChallengeServices } from './challenge.services';
import { newDraft, toMutable } from './challenge-record';
import { renderRecap } from './challenge-views';
import { parseConfig } from './challenge-config';
import { withLegacyDefaults } from '../repositories/challenge.repository';
import { FakeDiscord, FakeWallet, MemoryChallenges, MemoryProofs, pause } from '../testing/challenge-fakes';
import { ThreadMessage } from './thread-guard.rules';
import { NOTICE_TTL_MS } from './challenge-thread-guard.service';

const paris = (local: string) => fromZonedTime(`${local}:00`, 'Europe/Paris');
const ADMIN = { id: 'admin', isAdmin: true, roleIds: [] as string[] };
const ADMIN_2 = { id: 'admin2', isAdmin: true, roleIds: [] as string[] };
const VALIDATOR_ROLE = '123456789012345678';
const member = (id: string, roleIds: string[] = []) => ({ id, isAdmin: false, roleIds });

function world(existingChannels: Record<string, string> = {}) {
  const env = {
    challenges: new MemoryChallenges(),
    proofs: new MemoryProofs(),
    discord: new FakeDiscord(existingChannels),
    wallet: new FakeWallet(),
    logs: [] as string[],
    clock: paris('2026-12-14T10:00'),
    snowflake: 1300000000000000000n,
  };
  const boot = () => createChallengeServices({
    challenges: env.challenges,
    proofs: env.proofs,
    discord: env.discord,
    wallet: env.wallet,
    log: async (level, title, message) => { env.logs.push(`${level} ${title} ${message}`); },
    now: () => env.clock,
  });
  let services = boot();

  return {
    env,
    get s() { return services; },
    restart() { services = boot(); },
    at(local: string) { env.clock = paris(local); },
    async create(input: Record<string, unknown> = {}) {
      const res = await services.admin.create({ title: 'Relais vitesse', rules: 'Radar ou compteur visible.', ...input });
      assert.equal(res.ok, true);
      return (res as { value: ChallengeRecord }).value;
    },
    async published(input: Record<string, unknown> = {}) {
      const draft = await this.create(input);
      const res = await services.admin.publish(draft.id);
      assert.equal(res.ok, true, JSON.stringify(res));
      return (await env.challenges.get(draft.id))!;
    },
    async post(challenge: ChallengeRecord, userId: string, local: string, file = { name: 'run.mp4', contentType: 'video/mp4' }) {
      env.clock = paris(local);
      env.snowflake += 1n;
      return services.review.submit({
        threadId: challenge.discord.threadId!,
        messageId: String(env.snowflake),
        authorId: userId,
        postedAt: env.clock,
        attachments: [{ url: `https://cdn/${file.name}`, ...file }],
      });
    },
    say(challenge: ChallengeRecord, userId: string, local: string, patch: Partial<ThreadMessage> = {}) {
      env.clock = paris(local);
      env.snowflake += 1n;
      return services.threadGuard.inspect({
        threadId: challenge.discord.threadId!,
        messageId: String(env.snowflake),
        author: member(userId),
        fromBot: false,
        system: false,
        content: 'on se retrouve ce soir ?',
        attachments: [],
        ...patch,
      });
    },
    review(proof: ProofRecord, action: 'validate' | 'refuse', actor = ADMIN) {
      return services.review.review({ proofId: proof.id, action, actor });
    },
    async state(id: string) { return (await env.challenges.get(id))!; },
    async proof(id: string) { return (await env.proofs.get(id))!; },
    card(proof: ProofRecord) {
      const p = env.proofs.rows.get(proof.id)!;
      return env.discord.messages.get(p.cardMessageId!);
    },
  };
}

test('création, aperçu et publication : #challenges créé, un fil, publication rejouable sans doublon', async () => {
  const w = world();
  const preview = w.s.admin.preview({ title: 'Relais vitesse', rules: 'Radar visible.' });
  assert.equal(preview.ok, true);
  const views = (preview as { value: { header: MessageView; recap: MessageView; proofCard: MessageView } }).value;
  assert.match(views.header.blocks.join('\n'), /Cible : \*\*80 km\/h\*\*/);
  assert.match(views.recap.blocks.join('\n'), /Prochaine cible : \*\*81 km\/h\*\*/);
  assert.deepEqual(views.proofCard.buttons.map(b => b.label), ['Valider', 'Refuser']);
  assert.equal(w.env.discord.messages.size, 0, 'l aperçu ne publie rien');

  const draft = await w.create();
  const [a, b] = await Promise.all([w.s.admin.publish(draft.id), w.s.admin.publish(draft.id)]);
  assert.equal([a, b].filter(r => r.ok).length, 1, 'un seul des deux clics publie');
  const again = await w.s.admin.publish(draft.id);
  assert.equal(again.ok, true);

  const challenge = await w.state(draft.id);
  assert.equal(challenge.status, 'published');
  assert.equal(w.env.discord.channels.get(challenge.discord.channelId!), 'challenges');
  assert.equal(w.env.discord.in(challenge.discord.channelId!).length, 1, 'un seul message d entête');
  assert.ok(challenge.discord.threadId);
  const header = w.env.discord.messages.get(challenge.discord.headerMessageId!);
  assert.match(w.env.discord.text(header), /Série : \*\*0 palier\*\*/);
  assert.match(w.env.discord.text(header), /Record : aucun palier/);
});

test('un salon #challenges existant est réutilisé', async () => {
  const w = world({ chan42: '🏆┃challenges', chan43: 'général' });
  const challenge = await w.published();
  assert.equal(challenge.discord.channelId, 'chan42');
  assert.equal([...w.env.discord.channels.values()].filter(n => n.endsWith('challenges')).length, 1);
});

test('publication interrompue par Discord : brouillon + erreur, puis reprise sans doubler l entête', async () => {
  const w = world();
  const draft = await w.create();
  w.env.discord.down = true;
  const failed = await w.s.admin.publish(draft.id);
  assert.equal(failed.ok, false);
  let challenge = await w.state(draft.id);
  assert.equal(challenge.status, 'draft');
  assert.match(challenge.discord.lastError!, /indisponible/);

  w.env.discord.down = false;
  const ok = await w.s.admin.publish(draft.id);
  assert.equal(ok.ok, true);
  challenge = await w.state(draft.id);
  assert.equal(challenge.status, 'published');
  assert.equal(challenge.discord.lastError, null);
  assert.equal(w.env.discord.in(challenge.discord.channelId!).length, 1);
});

test('publication coincée par un redémarrage : le cron la reprend une fois le bail expiré', async () => {
  const w = world();
  const draft = await w.create();
  const leased = await w.env.challenges.replace(draft.id, draft.revision, {
    ...toMutable(draft), status: 'publishing', publishLeaseUntil: new Date(w.env.clock.getTime() + 60_000),
  });
  assert.ok(leased);
  w.restart();
  await w.s.daily.tick();
  assert.equal((await w.state(draft.id)).status, 'publishing', 'bail encore valable');
  w.at('2026-12-14T10:02');
  await w.s.daily.tick();
  assert.equal((await w.state(draft.id)).status, 'published');
});

test('dépôts : vidéo et capture acceptées, le reste ignoré, un message rejoué ne crée qu une preuve', async () => {
  const w = world();
  const challenge = await w.published({ proofKinds: ['video'] });
  const proof = await w.post(challenge, 'alice', '2026-12-14T12:00');
  assert.equal(proof?.status, 'pending');
  assert.equal(await w.post(challenge, 'bob', '2026-12-14T12:01', { name: 'shot.png', contentType: 'image/png' }), null);
  assert.equal(await w.post(challenge, 'bob', '2026-12-14T12:02', { name: 'notes.pdf', contentType: 'application/pdf' }), null);

  const replay = await w.s.review.submit({
    threadId: challenge.discord.threadId!, messageId: proof!.messageId, authorId: 'alice',
    postedAt: proof!.postedAt, attachments: [{ url: 'x', name: 'run.mp4', contentType: 'video/mp4' }],
  });
  assert.equal(replay?.id, proof!.id);
  assert.equal(w.env.proofs.rows.size, 1);

  const card = w.card(proof!);
  assert.equal(card?.replyTo, proof!.messageId);
  assert.match(w.env.discord.text(card), /palier visé : \*\*80 km\/h\*\*/);
  assert.deepEqual(card?.view.buttons.map(b => b.id), [`challenge:proof:validate:${proof!.id}`, `challenge:proof:refuse:${proof!.id}`]);
});

test('permissions : seuls les admins examinent, et jamais leur propre preuve', async () => {
  const w = world();
  const challenge = await w.published();
  const proof = (await w.post(challenge, 'admin', '2026-12-14T12:00'))!;

  const bob = await w.review(proof, 'validate', member('bob', [VALIDATOR_ROLE]));
  assert.deepEqual(bob, { ok: false, message: 'Seuls les admins et le rôle validateur de ce défi peuvent valider ou refuser une preuve.' });
  const self = await w.review(proof, 'validate', ADMIN);
  assert.equal(self.ok, false);
  assert.match(self.message, /propre preuve/);
  assert.equal((await w.proof(proof.id)).status, 'pending');

  const other = await w.review(proof, 'validate', ADMIN_2);
  assert.equal(other.ok, true);
});

test('file d attente : la première preuve doit être refusée avant la suivante, puis le jour se ferme', async () => {
  const w = world();
  const challenge = await w.published();
  const first = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;
  const second = (await w.post(challenge, 'bob', '2026-12-14T12:05'))!;
  const third = (await w.post(challenge, 'carl', '2026-12-14T12:10'))!;

  const skip = await w.review(second, 'validate');
  assert.equal(skip.ok, false);
  assert.match(skip.message, /Examine d'abord la preuve de <@alice>/);

  assert.equal((await w.review(first, 'refuse')).ok, true);
  const validated = await w.review(second, 'validate');
  assert.equal(validated.ok, true);
  assert.match(validated.message, /80 km\/h/);

  assert.equal((await w.proof(first.id)).status, 'refused');
  assert.equal((await w.proof(second.id)).status, 'validated');
  assert.equal((await w.proof(third.id)).status, 'superseded');
  assert.match(w.env.discord.text(w.card(third)), /déjà validé/);
  assert.deepEqual(w.card(third)?.view.buttons, []);

  const late = (await w.post(challenge, 'dan', '2026-12-14T18:00'))!;
  assert.equal(late.status, 'superseded', 'le palier suivant n ouvre que le lendemain');
  const tomorrow = (await w.post(challenge, 'dan', '2026-12-15T08:00'))!;
  assert.equal(tomorrow.status, 'pending');
  assert.match(w.env.discord.text(w.card(tomorrow)), /palier visé : \*\*81 km\/h\*\*/);
});

test('double clic et deux admins simultanés : un seul palier, une seule contribution', async () => {
  const w = world();
  const challenge = await w.published();
  const proof = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;
  const results = await Promise.all([
    w.review(proof, 'validate', ADMIN),
    w.review(proof, 'validate', ADMIN),
    w.review(proof, 'validate', ADMIN_2),
    w.review(proof, 'refuse', ADMIN_2),
  ]);
  assert.equal(results.filter(r => r.ok).length, 1, JSON.stringify(results));
  const state = await w.state(challenge.id);
  assert.equal(state.contributions.length, 1);
  assert.equal(state.state.streak, 1);
});

test('arrivées simultanées : toutes enregistrées, examinées dans l ordre de publication', async () => {
  const w = world();
  const challenge = await w.published();
  w.at('2026-12-14T12:00');
  const at = w.env.clock;
  const [x, y, z] = await Promise.all(['3', '1', '2'].map(suffix => w.s.review.submit({
    threadId: challenge.discord.threadId!, messageId: `130000000000000000${suffix}`, authorId: `user${suffix}`,
    postedAt: at, attachments: [{ url: 'u', name: 'a.mov', contentType: 'video/quicktime' }],
  })));
  assert.ok(x && y && z);
  const details = await w.s.admin.details(challenge.id);
  assert.deepEqual(details!.queue.map(p => p.userId), ['user1', 'user2', 'user3']);
});

test('preuve comptée à sa date de dépôt en heure de Paris et délai J1 → J4 par joueur', async () => {
  const w = world();
  const challenge = await w.published();
  const lastMinute = (await w.post(challenge, 'alice', '2026-12-14T23:59'))!;
  w.at('2026-12-15T09:00');
  assert.equal((await w.review(lastMinute, 'validate')).ok, true);
  let state = await w.state(challenge.id);
  assert.equal(state.state.lastValidatedDay, '2026-12-14');

  const sameMorning = (await w.post(challenge, 'bob', '2026-12-15T09:30'))!;
  assert.equal((await w.review(sameMorning, 'validate')).ok, true);
  state = await w.state(challenge.id);
  assert.deepEqual([state.state.streak, state.state.currentTarget], [2, 82]);

  const tooSoon = (await w.post(challenge, 'alice', '2026-12-16T10:00'))!;
  assert.equal(tooSoon.status, 'ineligible');
  assert.equal(tooSoon.eligibleFrom, '2026-12-17');
  assert.match(w.env.discord.text(w.card(tooSoon)), /de nouveau à partir du jeudi 17 décembre/);
  const onTime = (await w.post(challenge, 'alice', '2026-12-17T10:00'))!;
  assert.equal(onTime.status, 'pending');
});

test('une preuve en attente rendue inéligible par une validation antérieure est close à la revue', async () => {
  const w = world();
  const challenge = await w.published();
  const monday = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;
  const tuesday = (await w.post(challenge, 'alice', '2026-12-15T12:00'))!;
  assert.equal(tuesday.status, 'pending');
  assert.equal((await w.review(monday, 'validate')).ok, true);
  assert.equal((await w.proof(tuesday.id)).status, 'ineligible');
  const res = await w.review(tuesday, 'validate');
  assert.equal(res.ok, false);
  assert.match(res.message, /pas encore éligible/);
});

test('remise à zéro après deux jours sans palier : cible initiale, record conservé, entête à jour', async () => {
  const w = world();
  const challenge = await w.published();
  for (const [user, day] of [['a', '14'], ['b', '15'], ['c', '16']]) {
    const proof = (await w.post(challenge, user, `2026-12-${day}T12:00`))!;
    assert.equal((await w.review(proof, 'validate')).ok, true);
  }
  w.at('2026-12-18T23:59');
  await w.s.daily.tick();
  assert.equal((await w.state(challenge.id)).state.streak, 3, 'le 17 seul est manqué');

  w.at('2026-12-19T00:01');
  await w.s.daily.tick();
  const state = await w.state(challenge.id);
  assert.deepEqual(
    { streak: state.state.streak, target: state.state.currentTarget, record: state.state.recordTarget, recordStreak: state.state.recordStreak },
    { streak: 0, target: 80, record: 82, recordStreak: 3 },
  );
  const header = w.env.discord.text(w.env.discord.messages.get(state.discord.headerMessageId!));
  assert.match(header, /Cible : \*\*80 km\/h\*\*/);
  assert.match(header, /Record : \*\*82 km\/h\*\* · série de 3/);
  assert.ok(w.env.logs.some(l => l.includes('Série remise à zéro')));
});

test('une preuve en attente sur un jour manqué retient la remise à zéro et peut sauver la série', async () => {
  const w = world();
  const challenge = await w.published();
  const first = (await w.post(challenge, 'a', '2026-12-14T12:00'))!;
  await w.review(first, 'validate');
  const pending = (await w.post(challenge, 'b', '2026-12-16T22:00'))!;

  w.at('2026-12-17T00:05');
  await w.s.daily.tick();
  assert.equal((await w.state(challenge.id)).state.streak, 1, 'rien n est remis à zéro tant que la preuve attend');

  assert.equal((await w.review(pending, 'validate')).ok, true);
  const state = await w.state(challenge.id);
  assert.deepEqual([state.state.streak, state.state.currentTarget], [2, 82]);
});

test('récap quotidien : une fois par jour à l heure dite, primes versées une seule fois, même après redémarrage', async () => {
  const w = world();
  const challenge = await w.published({ recapTime: '21:00', rewardAmount: 25 });
  const alice = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;
  await w.review(alice, 'validate');
  const thread = challenge.discord.threadId!;
  const recaps = () => w.env.discord.in(thread).filter(m => m.view.blocks[0].includes('récap'));

  w.at('2026-12-14T20:59');
  await w.s.daily.tick();
  assert.equal(recaps().length, 0);
  assert.equal(w.env.wallet.total('alice'), 0, 'la prime part avec le récap');

  w.at('2026-12-14T21:00');
  await Promise.all([w.s.daily.tick(), w.s.daily.tick()]);
  w.restart();
  await w.s.daily.tick();
  w.at('2026-12-14T23:00');
  await w.s.daily.tick();

  assert.equal(recaps().length, 1);
  assert.deepEqual(w.env.wallet.credits.map(c => [c.userId, c.amount]), [['alice', 25]]);
  assert.match(w.env.wallet.credits[0].reason, /palier 80 km\/h/);
  const text = w.env.discord.text(recaps()[0]);
  assert.match(text, /Palier du jour : \*\*80 km\/h\*\* par <@alice>/);
  assert.match(text, /Prochaine cible : \*\*81 km\/h\*\*/);
  assert.match(text, /Série : \*\*1 palier\*\*/);
  assert.match(text, /Record : \*\*80 km\/h\*\*/);
  assert.match(text, /<@alice> — 1 palier · 25 💰/);

  const bob = (await w.post(challenge, 'bob', '2026-12-15T10:00'))!;
  await w.review(bob, 'validate');
  w.at('2026-12-15T21:00');
  await w.s.daily.tick();
  assert.equal(recaps().length, 2);
  assert.deepEqual(w.env.wallet.credits.map(c => c.userId), ['alice', 'bob']);
  assert.match(w.env.discord.text(recaps()[1]), /<@alice> — 1 palier[\s\S]*<@bob> — 1 palier/);
});

test('pas de récap le jour d une publication faite après l heure du récap', async () => {
  const w = world();
  w.at('2026-12-14T22:00');
  const challenge = await w.published({ recapTime: '21:00' });
  await w.s.daily.tick();
  assert.equal(w.env.discord.in(challenge.discord.threadId!).length, 0);
});

test('Discord en panne : l état reste juste, cartes et récap sont rattrapés au passage suivant', async () => {
  const w = world();
  const challenge = await w.published();
  const proof = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;

  w.env.discord.down = true;
  const res = await w.review(proof, 'validate');
  assert.equal(res.ok, true, 'la validation ne dépend pas de Discord');
  assert.equal((await w.proof(proof.id)).status, 'validated');
  assert.equal((await w.proof(proof.id)).cardSynced, false);

  w.at('2026-12-14T21:00');
  await w.s.daily.tick();
  let state = await w.state(challenge.id);
  assert.equal(state.recap.status, 'failed');
  assert.equal(w.env.wallet.total('alice'), 25, 'la prime ne dépend pas de Discord');

  w.env.discord.down = false;
  w.at('2026-12-14T21:01');
  await w.s.daily.tick();
  state = await w.state(challenge.id);
  assert.equal(state.recap.status, 'posted');
  assert.equal((await w.proof(proof.id)).cardSynced, true);
  assert.match(w.env.discord.text(w.card(proof)), /validé par <@admin>/);
  assert.match(w.env.discord.text(w.env.discord.messages.get(state.discord.headerMessageId!)), /Série : \*\*1 palier\*\*/);
  assert.equal(w.env.wallet.total('alice'), 25);
});

test('versement en échec : retenté au récap suivant, payé une seule fois', async () => {
  const w = world();
  const challenge = await w.published();
  const proof = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;
  await w.review(proof, 'validate');

  w.env.wallet.failing.add('alice');
  w.at('2026-12-14T21:00');
  await w.s.daily.tick();
  let state = await w.state(challenge.id);
  assert.equal(state.contributions[0].reward.status, 'failed');
  assert.equal(state.recap.status, 'posted', 'le récap part quand même');
  const details = await w.s.admin.details(challenge.id);
  assert.equal(details!.rewardsFailed.length, 1);

  w.env.wallet.failing.clear();
  w.at('2026-12-14T22:00');
  await w.s.daily.tick();
  assert.equal(w.env.wallet.total('alice'), 0, 'pas de nouveau récap le même jour');
  w.at('2026-12-15T21:00');
  await w.s.daily.tick();
  await w.s.daily.tick();
  state = await w.state(challenge.id);
  assert.equal(state.contributions[0].reward.status, 'paid');
  assert.equal(w.env.wallet.total('alice'), 25);
});

test('crash pendant un versement : jamais retenté seul, l admin tranche depuis le dashboard', async () => {
  const w = world();
  const challenge = await w.published();
  const proof = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;
  await w.review(proof, 'validate');

  let release!: () => void;
  w.env.wallet.hang = new Promise(resolve => { release = resolve; });
  w.at('2026-12-14T21:00');
  void w.s.daily.tick();
  for (let i = 0; i < 50 && (await w.state(challenge.id)).contributions[0].reward.status !== 'paying'; i++) await pause();
  assert.equal((await w.state(challenge.id)).contributions[0].reward.status, 'paying');

  w.restart();
  w.env.wallet.hang = null;
  w.at('2026-12-15T21:00');
  await w.s.daily.tick();
  assert.equal(w.env.wallet.credits.length, 0, 'une prime revendiquée n est pas reversée automatiquement');
  const details = await w.s.admin.details(challenge.id);
  assert.equal(details!.rewardsToCheck.length, 1);

  const retry = await w.s.admin.resolveReward(challenge.id, proof.id, false);
  assert.equal(retry.ok, true);
  assert.equal((await w.s.admin.resolveReward(challenge.id, proof.id, true)).ok, false, 'plus en attente de vérification');
  w.at('2026-12-16T21:00');
  await w.s.daily.tick();
  assert.equal(w.env.wallet.total('alice'), 25);
  release();
});

test('crash entre le palier enregistré et la preuve : le cron finalise sans doubler le palier', async () => {
  const w = world();
  const challenge = await w.published();
  const proof = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;
  const other = (await w.post(challenge, 'bob', '2026-12-14T12:30'))!;
  w.env.proofs.failTransitionTo = 'validated';
  await assert.rejects(w.review(proof, 'validate'));
  assert.equal((await w.proof(proof.id)).status, 'validating');
  assert.equal((await w.state(challenge.id)).contributions.length, 1);

  w.restart();
  w.at('2026-12-14T12:45');
  await w.s.daily.tick();
  assert.equal((await w.proof(proof.id)).status, 'validated');
  assert.equal((await w.proof(other.id)).status, 'superseded');
  assert.equal((await w.state(challenge.id)).contributions.length, 1);
  assert.match(w.env.discord.text(w.card(proof)), /validé/);
});

test('verrou abandonné sans palier enregistré : la preuve revient en attente après deux minutes', async () => {
  const w = world();
  const challenge = await w.published();
  const proof = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;
  await w.env.proofs.transition(proof.id, ['pending'], { status: 'validating', lockedAt: w.env.clock, reviewerId: 'admin' });

  await w.s.daily.tick();
  assert.equal((await w.proof(proof.id)).status, 'validating');
  w.at('2026-12-14T12:03');
  await w.s.daily.tick();
  assert.equal((await w.proof(proof.id)).status, 'pending');
  assert.equal((await w.review(proof, 'validate', ADMIN_2)).ok, true);
});

test('modification après publication : réglages d état figés, prime changée pour les paliers suivants seulement', async () => {
  const w = world();
  const challenge = await w.published({ rewardAmount: 25 });
  const locked = await w.s.admin.update(challenge.id, { firstTarget: 100 });
  assert.equal(locked.ok, false);
  const first = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;
  await w.review(first, 'validate');

  const updated = await w.s.admin.update(challenge.id, { rewardAmount: 40, title: 'Relais vitesse — saison 2' });
  assert.equal(updated.ok, true);
  const second = (await w.post(challenge, 'bob', '2026-12-15T12:00'))!;
  await w.review(second, 'validate');
  const state = await w.state(challenge.id);
  assert.deepEqual(state.contributions.map(c => c.reward.amount), [25, 40]);
  await w.s.daily.tick();
  assert.match(w.env.discord.text(w.env.discord.messages.get(state.discord.headerMessageId!)), /saison 2/);
  assert.equal((await w.s.admin.update(challenge.id, { rewardAmount: 500 })).ok, false, 'prime plafonnée à 50');

  w.at('2026-12-15T21:00');
  await w.s.daily.tick();
  await w.s.daily.tick();
  assert.deepEqual(w.env.wallet.credits.map(c => [c.userId, c.amount]), [['alice', 25], ['bob', 40]],
    'prime due avant la modification versée à son montant, une seule fois');
});

test('fin du défi : preuves en attente closes, plus de revue, primes dues versées', async () => {
  const w = world();
  const challenge = await w.published();
  const first = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;
  await w.review(first, 'validate');
  const pending = (await w.post(challenge, 'bob', '2026-12-15T12:00'))!;

  const closed = await w.s.admin.close(challenge.id);
  assert.equal(closed.ok, true);
  assert.equal((await w.proof(pending.id)).status, 'superseded');
  assert.equal((await w.review(pending, 'validate')).ok, false);
  assert.equal(await w.post(challenge, 'carl', '2026-12-15T13:00'), null, 'plus de dépôt');
  assert.equal(w.env.wallet.total('alice'), 25);
  const header = w.env.discord.text(w.env.discord.messages.get((await w.state(challenge.id)).discord.headerMessageId!));
  assert.match(header, /Défi terminé/);
  assert.equal((await w.s.admin.remove(challenge.id)).ok, false, 'un défi publié ne se supprime pas');
});

test('fin du défi pendant une panne Discord : cartes et entête rattrapés par le cron', async () => {
  const w = world();
  const challenge = await w.published();
  const pending = (await w.post(challenge, 'bob', '2026-12-14T12:00'))!;

  w.env.discord.down = true;
  assert.equal((await w.s.admin.close(challenge.id)).ok, true);
  const headerId = (await w.state(challenge.id)).discord.headerMessageId!;
  assert.doesNotMatch(w.env.discord.text(w.env.discord.messages.get(headerId)), /Défi terminé/);
  assert.match(w.env.discord.text(w.card(pending)), /En attente/);

  w.env.discord.down = false;
  await w.s.daily.tick();
  assert.match(w.env.discord.text(w.env.discord.messages.get(headerId)), /Défi terminé/);
  assert.match(w.env.discord.text(w.card(pending)), /Le défi est terminé/);
  assert.equal((await w.env.challenges.listTracked()).length, 0, 'plus suivi une fois à jour');
});

test('fin du défi interrompue avant de clore les preuves : le cron termine le travail', async () => {
  const w = world();
  const challenge = await w.published();
  const first = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;
  const second = (await w.post(challenge, 'bob', '2026-12-14T12:05'))!;

  w.env.proofs.failTransitionTo = 'superseded';
  await assert.rejects(w.s.admin.close(challenge.id));
  assert.equal((await w.state(challenge.id)).status, 'closed');
  assert.equal((await w.proof(second.id)).status, 'pending');

  w.restart();
  await w.s.daily.tick();
  assert.equal((await w.proof(first.id)).status, 'superseded');
  assert.equal((await w.proof(second.id)).status, 'superseded');
  assert.match(w.env.discord.text(w.env.discord.messages.get((await w.state(challenge.id)).discord.headerMessageId!)), /Défi terminé/);
  assert.equal((await w.env.challenges.listTracked()).length, 0);
});

test('preuve déposée pendant la fin du défi : close aussitôt, jamais laissée en attente', async () => {
  const w = world();
  const challenge = await w.published();
  let release!: () => void;
  w.env.proofs.insertGate = new Promise(resolve => { release = resolve; });
  const submitting = w.post(challenge, 'alice', '2026-12-14T12:00');
  for (let i = 0; i < 10; i++) await pause();

  assert.equal((await w.s.admin.close(challenge.id)).ok, true);
  assert.equal((await w.env.challenges.listTracked()).length, 0);
  w.env.proofs.insertGate = null;
  release();
  const proof = (await submitting)!;

  assert.equal(proof.status, 'superseded');
  assert.match(w.env.discord.text(w.card(proof)), /Le défi est terminé/);
  await w.s.daily.tick();
  await w.s.daily.tick();
  assert.equal((await w.env.challenges.listTracked()).length, 0, 'de nouveau à jour après un passage');
});

test('édition de carte obsolète arrivée en dernier : la carte est refaite au passage suivant', async () => {
  const w = world();
  const challenge = await w.published();
  const proof = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;

  let release!: () => void;
  w.env.discord.holdNextEdit = new Promise(resolve => { release = resolve; });
  await w.env.proofs.patchCard(proof.id, { cardSynced: false });
  const staleSync = w.s.review.syncCards(challenge.id);
  for (let i = 0; i < 10; i++) await pause();

  assert.equal((await w.review(proof, 'validate')).ok, true);
  assert.match(w.env.discord.text(w.card(proof)), /validé/);
  release();
  await staleSync;
  assert.match(w.env.discord.text(w.card(proof)), /En attente/, 'l édition obsolète a écrasé la carte');
  assert.equal((await w.proof(proof.id)).cardSynced, false);

  await w.s.daily.tick();
  assert.match(w.env.discord.text(w.card(proof)), /validé par <@admin>/);
  assert.equal((await w.proof(proof.id)).cardSynced, true);
});

test('resynchroniser un défi clos reprend la clôture des preuves interrompue', async () => {
  const w = world();
  const challenge = await w.published();
  const proof = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;
  w.env.proofs.failTransitionTo = 'superseded';
  await assert.rejects(w.s.admin.close(challenge.id));

  w.env.proofs.failTransitionTo = 'superseded';
  await w.s.admin.resync(challenge.id).catch(() => {});
  await w.s.daily.tick();
  await w.s.daily.tick();
  assert.equal((await w.proof(proof.id)).status, 'superseded');
  assert.equal((await w.env.challenges.listTracked()).length, 0);
});

test('versement lent mais actif : impossible de le déclarer à reverser, aucune double prime', async () => {
  const w = world();
  const challenge = await w.published();
  const proof = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;
  await w.review(proof, 'validate');

  let release!: () => void;
  w.env.wallet.hang = new Promise(resolve => { release = resolve; });
  w.at('2026-12-14T21:00');
  const paying = w.s.daily.tick();
  for (let i = 0; i < 50 && (await w.state(challenge.id)).contributions[0].reward.status !== 'paying'; i++) await pause();

  w.at('2026-12-14T21:30');
  assert.equal((await w.s.admin.details(challenge.id))!.rewardsToCheck.length, 0, 'encore en cours dans ce processus');
  assert.equal((await w.s.admin.resolveReward(challenge.id, proof.id, false)).ok, false);

  w.env.wallet.hang = null;
  release();
  await paying;
  w.at('2026-12-15T21:00');
  await w.s.daily.tick();
  assert.equal(w.env.wallet.total('alice'), 25);
  assert.equal((await w.state(challenge.id)).contributions[0].reward.status, 'paid');
});

test('édition obsolète arrivée après la fin du défi : le défi revient dans le suivi et la carte est refaite', async () => {
  const w = world();
  const challenge = await w.published();
  const proof = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;

  let release!: () => void;
  w.env.discord.holdNextEdit = new Promise(resolve => { release = resolve; });
  await w.env.proofs.patchCard(proof.id, { cardSynced: false });
  const staleSync = w.s.review.syncCards(challenge.id);
  for (let i = 0; i < 10; i++) await pause();

  assert.equal((await w.s.admin.close(challenge.id)).ok, true);
  release();
  await staleSync;
  assert.match(w.env.discord.text(w.card(proof)), /En attente/);
  assert.equal((await w.env.challenges.listTracked()).length, 1, 'de nouveau suivi');

  await w.s.daily.tick();
  assert.match(w.env.discord.text(w.card(proof)), /Le défi est terminé/);
  assert.equal((await w.env.challenges.listTracked()).length, 0);
});

test('cron engagé avant la fin du défi : son entête ne fait pas sortir un défi aux preuves encore ouvertes', async () => {
  const w = world();
  const challenge = await w.published();
  const proof = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;
  await w.env.proofs.transition(proof.id, ['pending'], { status: 'validating', lockedAt: w.env.clock, reviewerId: 'admin' });

  assert.equal((await w.s.admin.close(challenge.id)).ok, true);
  await w.s.publication.syncHeader(challenge.id);
  assert.equal((await w.env.challenges.listTracked()).length, 1, 'toujours suivi tant que la preuve est verrouillée');

  w.at('2026-12-14T12:03');
  await w.s.daily.tick();
  assert.equal((await w.proof(proof.id)).status, 'superseded');
  assert.equal((await w.env.challenges.listTracked()).length, 0);
});

test('validation qui découvre la fin du défi : preuve close et défi re-suivi', async () => {
  const w = world();
  const challenge = await w.published();
  const proof = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;
  const original = w.env.challenges.replace.bind(w.env.challenges);
  let closedOnce = false;
  w.env.challenges.replace = async (id, revision, next) => {
    if (!closedOnce && next.contributions.length > 0) {
      closedOnce = true;
      const current = (await w.env.challenges.get(id))!;
      await original(id, current.revision, { ...toMutable(current), status: 'closed', closedAt: w.env.clock });
      await w.s.daily.syncClosed(id);
    }
    return original(id, revision, next);
  };

  const res = await w.review(proof, 'validate');
  w.env.challenges.replace = original;
  assert.equal(res.ok, false);
  assert.equal((await w.proof(proof.id)).status, 'superseded');
  assert.equal((await w.state(challenge.id)).contributions.length, 0);
  await w.s.daily.tick();
  assert.match(w.env.discord.text(w.card(proof)), /Le défi est terminé/);
  assert.equal((await w.env.challenges.listTracked()).length, 0);
});

function holdValidationWrite(w: ReturnType<typeof world>) {
  const original = w.env.challenges.replace.bind(w.env.challenges);
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let held = false;
  w.env.challenges.replace = async (id, revision, next) => {
    if (!held && next.contributions.length > 0) { held = true; await gate; }
    return original(id, revision, next);
  };
  return { release, restore: () => { w.env.challenges.replace = original; } };
}

test('validation lente dans ce processus : son verrou n est pas repris, elle aboutit seule', async () => {
  const w = world();
  const challenge = await w.published();
  const proof = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;
  const hold = holdValidationWrite(w);
  const validating = w.review(proof, 'validate');
  for (let i = 0; i < 20; i++) await pause();

  w.at('2026-12-14T12:03');
  await w.s.daily.tick();
  assert.equal((await w.proof(proof.id)).status, 'validating', 'verrou encore actif');
  assert.equal((await w.review(proof, 'refuse', ADMIN_2)).ok, false);

  hold.release();
  assert.equal((await validating).ok, true);
  hold.restore();
  assert.equal((await w.proof(proof.id)).status, 'validated');
  assert.equal((await w.state(challenge.id)).contributions.length, 1);
});

test('validation lente d un autre processus : verrou repris, son écriture tardive est annulée', async () => {
  const w = world();
  const challenge = await w.published();
  const proof = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;
  const hold = holdValidationWrite(w);
  const oldProcess = w.review(proof, 'validate');
  for (let i = 0; i < 20; i++) await pause();

  w.restart();
  w.at('2026-12-14T12:03');
  await w.s.daily.tick();
  assert.equal((await w.proof(proof.id)).status, 'pending');
  assert.equal((await w.review(proof, 'refuse', ADMIN_2)).ok, true);

  hold.release();
  const late = await oldProcess;
  hold.restore();
  assert.equal(late.ok, false);
  assert.equal((await w.proof(proof.id)).status, 'refused');
  const state = await w.state(challenge.id);
  assert.deepEqual([state.contributions.length, state.state.streak], [0, 0]);
  await w.s.admin.close(challenge.id);
  assert.equal(w.env.wallet.credits.length, 0);
});

test('deux reprises du même verrou périmé : la seconde, retardée, ne retire pas un verrou plus récent', async () => {
  const w = world();
  const challenge = await w.published();
  const proof = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;
  await w.env.proofs.transition(proof.id, ['pending'], { status: 'validating', lockedAt: w.env.clock, reviewerId: 'admin', lockToken: 'ancien' });
  w.at('2026-12-14T12:03');

  let releaseFirst!: () => void;
  w.env.proofs.holdTransitionTo = { status: 'pending', gate: new Promise(resolve => { releaseFirst = resolve; }) };
  const firstReconcile = w.s.daily.tick();
  for (let i = 0; i < 30 && !(await w.state(challenge.id)).voidedLocks.includes('ancien'); i++) await pause();
  w.restart();
  await w.s.daily.tick();
  assert.equal((await w.proof(proof.id)).status, 'pending');

  const hold = holdValidationWrite(w);
  const validating = w.review(proof, 'validate', ADMIN_2);
  for (let i = 0; i < 20; i++) await pause();
  releaseFirst();
  await firstReconcile;
  assert.equal((await w.proof(proof.id)).status, 'validating', 'le nouveau verrou tient toujours');
  assert.equal((await w.review(proof, 'refuse')).ok, false);

  hold.release();
  assert.equal((await validating).ok, true);
  hold.restore();
  assert.equal((await w.proof(proof.id)).status, 'validated');
  assert.equal((await w.state(challenge.id)).contributions.length, 1);
});

const FINAL = { firstTarget: 80, increment: 3, finalTarget: 85, rewardAmount: 25, recapTime: '21:00' };

function recapsOf(w: ReturnType<typeof world>, challenge: ChallengeRecord) {
  return w.env.discord.in(challenge.discord.threadId!).filter(m => m.view.blocks[0].includes('récap'));
}

test('cible finale : bornes refusées, aperçu du plafonnement et du récap final', async () => {
  const w = world();
  const below = await w.s.admin.create({ title: 'R', firstTarget: 80, finalTarget: 79 });
  assert.equal(below.ok, false);
  assert.match((below as { error: string }).error, /au moins égale à la première cible/);

  const capped = w.s.admin.preview({ title: 'R', firstTarget: 80, increment: 3, finalTarget: 90 });
  const views = (capped as { value: { plan: string; header: MessageView; finalRecap: MessageView | null } }).value;
  assert.match(views.plan, /Cible finale : 90 km\/h, atteinte en 5 paliers · dernier pas plafonné à \+1 km\/h/);
  assert.match(views.header.blocks.join('\n'), /Cible finale : 90 km\/h/);
  assert.match(views.finalRecap!.blocks.join('\n'), /récap final[\s\S]*Cible finale \*\*90 km\/h\*\* atteinte[\s\S]*Série finale : \*\*5 paliers\*\*/);

  const unlimited = w.s.admin.preview({ title: 'R', finalTarget: '' });
  const open = (unlimited as { value: { plan: string; finalRecap: MessageView | null } }).value;
  assert.match(open.plan, /Sans cible finale/);
  assert.equal(open.finalRecap, null);
});

test('cible finale atteinte : plus aucun palier, récap final, prime finale versée une fois, défi clos', async () => {
  const w = world();
  const challenge = await w.published(FINAL);
  for (const [user, day] of [['alice', '14'], ['bob', '15']]) {
    await w.review((await w.post(challenge, user, `2026-12-${day}T12:00`))!, 'validate');
    w.at(`2026-12-${day}T21:00`);
    await w.s.daily.tick();
  }
  assert.equal((await w.state(challenge.id)).state.currentTarget, 85, 'dernier pas plafonné : 83 → 85');

  const carol = (await w.post(challenge, 'carol', '2026-12-16T12:00'))!;
  const dave = (await w.post(challenge, 'dave', '2026-12-16T13:00'))!;
  const done = await w.review(carol, 'validate');
  assert.equal(done.ok, true);
  assert.match(done.message, /Palier \*\*85 km\/h\*\* validé ✅ — cible finale atteinte/);

  const completed = await w.state(challenge.id);
  assert.equal(completed.state.completedDay, '2026-12-16');
  assert.equal(completed.state.recordTarget, 85);
  assert.equal(completed.status, 'published', 'ouvert jusqu au récap final');
  const closedDave = await w.proof(dave.id);
  assert.equal(closedDave.status, 'superseded');
  assert.equal(closedDave.reason, 'completed');
  assert.match(w.env.discord.text(w.card(dave)), /relais est terminé/);
  assert.match((await w.review(dave, 'validate')).message, /relais est terminé/);
  const erin = (await w.post(challenge, 'erin', '2026-12-16T15:00'))!;
  assert.equal(erin.status, 'superseded');
  assert.equal(erin.reason, 'completed');

  w.at('2026-12-16T21:00');
  await Promise.all([w.s.daily.tick(), w.s.daily.tick()]);
  w.restart();
  await w.s.daily.tick();
  for (const later of ['2026-12-17T21:00', '2026-12-19T21:00']) {
    w.at(later);
    await w.s.daily.tick();
  }

  const recaps = recapsOf(w, challenge);
  assert.equal(recaps.length, 3, 'deux récaps quotidiens puis le récap final, plus rien ensuite');
  const finalText = w.env.discord.text(recaps[2]);
  assert.match(finalText, /récap final/);
  assert.match(finalText, /Cible finale \*\*85 km\/h\*\* atteinte par <@carol>/);
  assert.match(finalText, /Série finale : \*\*3 paliers\*\*/);
  assert.match(finalText, /Record : \*\*85 km\/h\*\*/);
  assert.doesNotMatch(finalText, /Prochaine cible/);
  assert.match(finalText, /<@carol> — 1 palier · 25 💰/);
  assert.deepEqual(w.env.wallet.credits.map(c => [c.userId, c.amount]), [['alice', 25], ['bob', 25], ['carol', 25]]);

  const closed = await w.state(challenge.id);
  assert.equal(closed.status, 'closed');
  assert.equal(closed.recap.final, true);
  assert.equal(closed.state.streak, 3, 'série et record conservés');
  assert.equal(closed.discord.headerSyncedRevision, closed.revision);
  const header = w.env.discord.text(w.env.discord.messages.get(closed.discord.headerMessageId!));
  assert.match(header, /Relais terminé · cible finale atteinte/);
  assert.match(header, /Cible finale atteinte : \*\*85 km\/h\*\*/);
  assert.equal(await w.post(closed, 'zoe', '2026-12-20T10:00'), null, 'plus de dépôt après la fin');
});

test('cible finale validée après le récap du jour : le récap du lendemain est le final, sans remise à zéro', async () => {
  const w = world();
  const challenge = await w.published({ ...FINAL, finalTarget: 80 });
  const alice = (await w.post(challenge, 'alice', '2026-12-14T20:00'))!;
  w.at('2026-12-14T21:00');
  await w.s.daily.tick();
  w.at('2026-12-14T22:00');
  await w.review(alice, 'validate');
  assert.equal((await w.state(challenge.id)).state.completedDay, '2026-12-14', 'cible finale = première cible');

  for (const local of ['2026-12-15T21:00', '2026-12-17T08:00', '2026-12-17T21:00']) {
    w.at(local);
    await w.s.daily.tick();
  }
  const recaps = recapsOf(w, challenge);
  assert.equal(recaps.length, 2);
  assert.doesNotMatch(w.env.discord.text(recaps[0]), /récap final/);
  assert.match(w.env.discord.text(recaps[1]), /récap final/);
  const closed = await w.state(challenge.id);
  assert.equal(closed.status, 'closed');
  assert.equal(closed.state.lastResetDay, null);
  assert.equal(closed.state.streak, 1);
  assert.deepEqual(w.env.wallet.credits.map(c => c.userId), ['alice']);
});

test('reprise du récap final : Discord en panne puis coupure avant l écriture, rejoué sans doublon ni double prime', async () => {
  const w = world();
  const challenge = await w.published({ ...FINAL, finalTarget: 80 });
  await w.review((await w.post(challenge, 'alice', '2026-12-14T12:00'))!, 'validate');

  w.env.discord.down = true;
  w.at('2026-12-14T21:00');
  await w.s.daily.tick();
  let state = await w.state(challenge.id);
  assert.equal(state.status, 'published');
  assert.equal(state.recap.status, 'failed');

  w.env.discord.down = false;
  w.env.challenges.crashOnReplace = next => next.status === 'closed';
  w.at('2026-12-14T21:01');
  await w.s.daily.tick();
  state = await w.state(challenge.id);
  assert.equal(state.status, 'published', 'coupure entre le message et l écriture');
  assert.equal(state.recap.status, 'posting');

  w.restart();
  for (const local of ['2026-12-14T21:02', '2026-12-14T21:05', '2026-12-15T21:00']) {
    w.at(local);
    await w.s.daily.tick();
  }
  state = await w.state(challenge.id);
  assert.equal(state.status, 'closed');
  assert.equal(state.recap.final, true);
  assert.equal(recapsOf(w, challenge).length, 1, 'le nonce Discord évite un second récap final');
  assert.deepEqual(w.env.wallet.credits.map(c => [c.userId, c.amount]), [['alice', 25]]);
});

test('prime finale en échec : le défi se clôt, la prime est versée une seule fois ensuite', async () => {
  const w = world();
  const challenge = await w.published({ ...FINAL, finalTarget: 80 });
  await w.review((await w.post(challenge, 'alice', '2026-12-14T12:00'))!, 'validate');
  w.env.wallet.failing.add('alice');
  w.at('2026-12-14T21:00');
  await w.s.daily.tick();
  let state = await w.state(challenge.id);
  assert.equal(state.status, 'closed');
  assert.equal(state.contributions[0].reward.status, 'failed');

  w.env.wallet.failing.delete('alice');
  w.restart();
  for (const local of ['2026-12-14T21:01', '2026-12-14T21:02', '2026-12-15T21:00']) {
    w.at(local);
    await w.s.daily.tick();
  }
  state = await w.state(challenge.id);
  assert.equal(state.contributions[0].reward.status, 'paid');
  assert.deepEqual(w.env.wallet.credits.map(c => [c.userId, c.amount]), [['alice', 25]]);
  assert.equal(recapsOf(w, challenge).length, 1);
});

test('ancienne configuration sans cible finale : relais sans plafond, réglages modifiables sans faux conflit', async () => {
  const w = world();
  const challenge = await w.published({ firstTarget: 80, increment: 1 });
  const row = w.env.challenges.rows.get(challenge.id)! as Partial<ChallengeRecord> & ChallengeRecord;
  delete row.finalTarget;
  delete (row.state as Partial<ChallengeRecord['state']>).completedDay;
  delete (row.state as Partial<ChallengeRecord['state']>).resetUndo;
  delete (row.state as Partial<ChallengeRecord['state']>).missedDaysFrom;
  delete (row.recap as Partial<ChallengeRecord['recap']>).final;
  delete (row.discord as Partial<ChallengeRecord['discord']>).headerInvalidations;

  const normalized = withLegacyDefaults(structuredClone(row));
  assert.equal(normalized.finalTarget, null);
  assert.equal(normalized.state.completedDay, null);
  assert.equal(normalized.state.resetUndo, null);
  assert.equal(normalized.state.missedDaysFrom, null);
  assert.equal(normalized.recap.final, false);
  assert.equal(normalized.discord.headerInvalidations, 0);

  for (const [user, day] of [['alice', '14'], ['bob', '15'], ['carol', '16']]) {
    const res = await w.review((await w.post(challenge, user, `2026-12-${day}T12:00`))!, 'validate');
    assert.equal(res.ok, true);
    assert.doesNotMatch(res.message, /cible finale/);
  }
  w.at('2026-12-16T21:00');
  await w.s.daily.tick();
  const state = await w.state(challenge.id);
  assert.equal(state.status, 'published');
  assert.equal(state.state.currentTarget, 83);
  assert.ok(!state.state.completedDay);
  assert.match(w.env.discord.text(recapsOf(w, challenge)[0]), /Prochaine cible : \*\*83 km\/h\*\*/);
  const header = w.env.discord.text(w.env.discord.messages.get(state.discord.headerMessageId!));
  assert.match(header, /Sans cible finale/);

  const kept = await w.s.admin.update(challenge.id, { title: 'Relais renommé', rewardAmount: 30 });
  assert.equal(kept.ok, true, JSON.stringify(kept));
  const emptied = await w.s.admin.update(challenge.id, { finalTarget: '' });
  assert.equal(emptied.ok, true, 'champ vide = toujours sans plafond, pas un changement');
  const capped = await w.s.admin.update(challenge.id, { finalTarget: 100 });
  assert.equal(capped.ok, true, 'cible finale ajoutée après publication');
  assert.equal((await w.state(challenge.id)).finalTarget, 100);
});

test('récap ordinaire coupé avant l écriture puis palier final validé : la reprise publie un vrai récap final', async () => {
  const w = world();
  const challenge = await w.published({ ...FINAL, finalTarget: 80 });
  const alice = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;

  w.env.challenges.crashOnReplace = next => next.recap.status === 'posted';
  w.at('2026-12-14T21:00');
  await w.s.daily.tick();
  assert.equal((await w.state(challenge.id)).recap.status, 'posting');

  w.at('2026-12-14T21:01');
  await w.review(alice, 'validate');
  w.restart();
  w.at('2026-12-14T21:03');
  await w.s.daily.tick();

  const recaps = recapsOf(w, challenge);
  assert.equal(recaps.length, 2);
  assert.doesNotMatch(w.env.discord.text(recaps[0]), /récap final/);
  assert.match(w.env.discord.text(recaps[1]), /récap final[\s\S]*atteinte par <@alice>/);
  const closed = await w.state(challenge.id);
  assert.equal(closed.status, 'closed');
  assert.equal(closed.recap.messageId, recaps[1].id);
  assert.deepEqual(w.env.wallet.credits.map(c => c.userId), ['alice']);
});

test('édition obsolète arrivée pendant l entête de clôture : l invalidation survit à la confirmation de l entête', async () => {
  const w = world();
  const challenge = await w.published();
  const proof = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;
  const cardId = w.env.proofs.rows.get(proof.id)!.cardMessageId!;

  let releaseCard!: () => void;
  w.env.discord.holdEditOf.set(cardId, new Promise(resolve => { releaseCard = resolve; }));
  await w.env.proofs.patchCard(proof.id, { cardSynced: false });
  const staleSync = w.s.review.syncCards(challenge.id);
  for (let i = 0; i < 10; i++) await pause();

  let releaseHeader!: () => void;
  w.env.discord.holdEditOf.set(challenge.discord.headerMessageId!, new Promise(resolve => { releaseHeader = resolve; }));
  const closing = w.s.admin.close(challenge.id);
  for (let i = 0; i < 50 && w.env.discord.holdEditOf.has(challenge.discord.headerMessageId!); i++) await pause();
  assert.equal(w.env.discord.holdEditOf.has(challenge.discord.headerMessageId!), false, 'entête de clôture en vol');

  releaseCard();
  await staleSync;
  assert.match(w.env.discord.text(w.card(proof)), /En attente/);
  releaseHeader();
  await closing;
  assert.equal((await w.env.challenges.listTracked()).length, 1, 'toujours suivi malgré la confirmation de l entête');

  await w.s.daily.tick();
  await w.s.daily.tick();
  assert.equal((await w.proof(proof.id)).status, 'superseded');
  assert.match(w.env.discord.text(w.card(proof)), /Le défi est terminé/);
  assert.equal((await w.env.challenges.listTracked()).length, 0);
});

test('preuve de 23:59 enregistrée après la remise à zéro de minuit : la remise à zéro s annule, la preuve reste examinable', async () => {
  const w = world();
  const challenge = await w.published();
  await w.review((await w.post(challenge, 'alice', '2026-12-14T12:00'))!, 'validate');

  let release!: () => void;
  w.env.proofs.insertGate = new Promise(resolve => { release = resolve; });
  const posting = w.post(challenge, 'bob', '2026-12-16T23:59');
  for (let i = 0; i < 10; i++) await pause();
  w.at('2026-12-17T00:01');
  await w.s.daily.tick();
  assert.equal((await w.state(challenge.id)).state.streak, 0, 'remise à zéro faite sans voir la preuve en vol');

  w.env.proofs.insertGate = null;
  release();
  const bob = (await posting)!;
  assert.equal((await w.proof(bob.id)).status, 'pending');
  let state = await w.state(challenge.id);
  assert.deepEqual([state.state.streak, state.state.currentTarget, state.state.lastResetDay], [1, 81, null]);
  assert.match(w.env.discord.text(w.card(bob)), /palier visé : \*\*81 km\/h\*\*/);

  w.at('2026-12-17T00:02');
  await w.s.daily.tick();
  assert.equal((await w.state(challenge.id)).state.streak, 1, 'la preuve en attente retient la remise à zéro');
  const res = await w.review(bob, 'validate');
  assert.equal(res.ok, true);
  assert.match(res.message, /Palier \*\*81 km\/h\*\*/);
  state = await w.state(challenge.id);
  assert.deepEqual([state.state.streak, state.state.currentTarget, state.state.resetUndo], [2, 82, null]);
});

test('preuve en retard enregistrée mais coupure avant l annulation : le cron annule, puis remet à zéro si elle est refusée', async () => {
  const w = world();
  const challenge = await w.published();
  await w.review((await w.post(challenge, 'alice', '2026-12-14T12:00'))!, 'validate');
  w.at('2026-12-17T00:01');
  await w.s.daily.tick();
  assert.equal((await w.state(challenge.id)).state.streak, 0);

  const { proof: bob } = await w.env.proofs.insert({
    challengeId: challenge.id, threadId: challenge.discord.threadId!, messageId: '1299999999999999999', userId: 'bob',
    postedAt: paris('2026-12-16T23:59'), day: '2026-12-16', attachments: [], status: 'pending', reason: null,
    eligibleFrom: null, target: null, reviewerId: null, reviewedAt: null, lockedAt: null, lockToken: null,
    cardMessageId: null, cardSynced: false,
  });
  w.restart();
  w.at('2026-12-17T00:02');
  await w.s.daily.tick();
  assert.equal((await w.proof(bob.id)).status, 'pending');
  assert.equal((await w.state(challenge.id)).state.streak, 1);

  assert.equal((await w.review(bob, 'refuse')).ok, true);
  w.at('2026-12-17T00:03');
  await w.s.daily.tick();
  const state = await w.state(challenge.id);
  assert.deepEqual([state.state.streak, state.state.currentTarget, state.state.lastResetDay, state.state.recordTarget], [0, 80, '2026-12-17', 80]);
});

test('rôle validateur : examine les preuves des autres, jamais la sienne sans autovalidation', async () => {
  const w = world();
  const challenge = await w.published({ validatorRoleId: VALIDATOR_ROLE });
  const header = w.env.discord.text(w.env.discord.messages.get(challenge.discord.headerMessageId!));
  assert.match(header, new RegExp(`admins et <@&${VALIDATOR_ROLE}>`));

  const alice = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;
  assert.match((await w.review(alice, 'validate', member('bob'))).message, /rôle validateur/, 'sans le rôle');
  assert.match((await w.review(alice, 'validate', member('bob', ['999999999999999999']))).message, /rôle validateur/, 'un autre rôle');
  const refused = await w.review(alice, 'refuse', member('vic', [VALIDATOR_ROLE]));
  assert.equal(refused.ok, true);
  assert.equal((await w.proof(alice.id)).reviewerId, 'vic');

  const own = (await w.post(challenge, 'vic', '2026-12-14T13:00'))!;
  const self = await w.review(own, 'validate', member('vic', [VALIDATOR_ROLE]));
  assert.equal(self.ok, false);
  assert.match(self.message, /propre preuve/);
  const byOther = await w.review(own, 'validate', member('val', [VALIDATOR_ROLE]));
  assert.equal(byOther.ok, true);
  assert.equal((await w.state(challenge.id)).contributions[0].reviewerId, 'val');
});

test('autovalidation autorisée : l auteur valide sa propre preuve, une seule prime', async () => {
  const w = world();
  const challenge = await w.published({ allowSelfValidation: true, validatorRoleId: VALIDATOR_ROLE, rewardAmount: 25 });
  const header = w.env.discord.text(w.env.discord.messages.get(challenge.discord.headerMessageId!));
  assert.match(header, /autovalidation permise/);

  const own = (await w.post(challenge, 'admin', '2026-12-14T12:00'))!;
  const [a, b] = await Promise.all([w.review(own, 'validate', ADMIN), w.review(own, 'validate', ADMIN)]);
  assert.equal([a, b].filter(r => r.ok).length, 1);
  const vic = (await w.post(challenge, 'vic', '2026-12-15T12:00'))!;
  assert.equal((await w.review(vic, 'validate', member('vic', [VALIDATOR_ROLE]))).ok, true, 'validateur seul aussi');
  assert.match((await w.review((await w.post(challenge, 'zoe', '2026-12-16T12:00'))!, 'validate', member('zoe'))).message,
    /rôle validateur/, 'l autovalidation ne donne aucun droit sans le rôle');

  w.at('2026-12-16T21:00');
  await w.s.daily.tick();
  assert.deepEqual(w.env.wallet.credits.map(c => [c.userId, c.amount]), [['admin', 25], ['vic', 25]]);
});

test('réglages de validation : autovalidation et rôle validateur modifiables après publication', async () => {
  const w = world();
  assert.equal((await w.s.admin.create({ title: 'R', validatorRoleId: 'pas-un-role' })).ok, false);
  const challenge = await w.published();
  assert.equal(challenge.allowSelfValidation, false);
  assert.equal(challenge.validatorRoleId, null);

  const own = (await w.post(challenge, 'admin', '2026-12-14T12:00'))!;
  assert.equal((await w.review(own, 'validate')).ok, false, 'autovalidation interdite par défaut');
  const allowed = await w.s.admin.update(challenge.id, { allowSelfValidation: true });
  assert.equal(allowed.ok, true, JSON.stringify(allowed));
  assert.equal((await w.review(own, 'validate')).ok, true, 'lue au clic : permise dès l enregistrement');
  assert.match(w.env.discord.text(w.env.discord.messages.get(challenge.discord.headerMessageId!)), /autovalidation permise/);

  const alice = (await w.post(challenge, 'alice', '2026-12-15T12:00'))!;
  assert.equal((await w.review(alice, 'validate', member('vic', [VALIDATOR_ROLE]))).ok, false);
  const withRole = await w.s.admin.update(challenge.id, { validatorRoleId: VALIDATOR_ROLE });
  assert.equal(withRole.ok, true, JSON.stringify(withRole));
  assert.equal((await w.review(alice, 'validate', member('vic', [VALIDATOR_ROLE]))).ok, true);
  assert.equal((await w.s.admin.update(challenge.id, { validatorRoleId: '' })).ok, true);
  assert.equal((await w.state(challenge.id)).validatorRoleId, null);

  const row = w.env.challenges.rows.get(challenge.id)! as Partial<ChallengeRecord> & ChallengeRecord;
  delete row.allowSelfValidation;
  delete row.validatorRoleId;
  const normalized = withLegacyDefaults(structuredClone(row));
  assert.deepEqual([normalized.allowSelfValidation, normalized.validatorRoleId], [false, null]);
  assert.equal((await w.s.admin.update(challenge.id, { title: 'Renommé' })).ok, true, 'ancien défi : pas de faux conflit');
});

const MILESTONES = [{ target: 82, reward: { money: 50 } }, { target: 84, reward: { money: 100 } }];
const milestoneCredits = (w: ReturnType<typeof world>) => w.env.wallet.credits.filter(c => /palier de récompense/.test(c.reason));

test('palier de récompense : versé au récap suivant à ceux qui ont un palier validé au moment où il est atteint', async () => {
  const w = world();
  const challenge = await w.published({ milestones: MILESTONES });
  const header = w.env.discord.text(w.env.discord.messages.get(challenge.discord.headerMessageId!));
  assert.match(header, /🎁 Paliers de récompense : 82 km\/h → \*\*50\*\*.* · 84 km\/h → \*\*100\*\*/);

  for (const [user, day] of [['alice', '14'], ['bob', '15']]) {
    assert.equal((await w.review((await w.post(challenge, user, `2026-12-${day}T12:00`))!, 'validate')).ok, true);
  }
  const carol = (await w.post(challenge, 'carol', '2026-12-16T12:00'))!;
  const clicks = await Promise.all([w.review(carol, 'validate'), w.review(carol, 'validate', ADMIN_2)]);
  const ok = clicks.filter(r => r.ok);
  assert.equal(ok.length, 1, 'double clic : un seul palier');
  assert.match(ok[0].message, /palier de récompense 82 km\/h atteint/);

  let state = await w.state(challenge.id);
  assert.equal(state.milestoneAwards.length, 1, 'une seule attribution');
  assert.deepEqual(state.milestoneAwards[0].payouts.map(p => p.userId), ['alice', 'bob', 'carol']);
  assert.equal(milestoneCredits(w).length, 0, 'rien avant le récap');
  assert.ok(w.env.logs.some(l => /Palier de récompense atteint/.test(l)));

  w.at('2026-12-16T21:00');
  await w.s.daily.tick();
  w.restart();
  await w.s.daily.tick();
  assert.deepEqual(milestoneCredits(w).map(c => [c.userId, c.amount]), [['alice', 50], ['bob', 50], ['carol', 50]]);
  assert.match(milestoneCredits(w)[0].reason, /Challenge « Relais vitesse » — palier de récompense 82 km\/h/);
  const [recap] = recapsOf(w, challenge);
  assert.match(w.env.discord.text(recap), /🎉 \*\*82 km\/h\*\* atteint le mercredi 16 décembre : \*\*50\*\* .* pour 3 contributeurs — <@alice>, <@bob>, <@carol>/);
  assert.match(w.env.discord.text(recap), /Encore à atteindre : \*\*84 km\/h\*\* → 100/);
  assert.match(w.env.discord.text(recap), /<@alice> — 1 palier · 75/, 'primes et palier de récompense cumulés');

  assert.equal((await w.review((await w.post(challenge, 'dave', '2026-12-17T12:00'))!, 'validate')).ok, true);
  w.at('2026-12-17T21:00');
  await w.s.daily.tick();
  assert.equal(w.env.wallet.total('dave'), 25, 'arrivé après : pas de palier de récompense');
  assert.equal(milestoneCredits(w).length, 3);
  const second = recapsOf(w, challenge)[1];
  assert.doesNotMatch(w.env.discord.text(second), /🎉/, 'annoncé une seule fois');
  assert.match(w.env.discord.text(second), /Encore à atteindre : \*\*84 km\/h\*\*/);

  state = await w.state(challenge.id);
  assert.ok(state.milestoneAwards[0].payouts.every(p => p.reward.status === 'paid'));
  const members = (await w.s.admin.details(challenge.id))!.members;
  assert.deepEqual(members.find(m => m.userId === 'bob'), { userId: 'bob', tiers: 1, earned: 75 });
});

test('palier de récompense atteint une fois = acquis : versé malgré la remise à zéro, jamais une seconde fois', async () => {
  const w = world();
  const challenge = await w.published({ milestones: [{ target: 81, reward: { money: 50 } }] });
  assert.equal((await w.review((await w.post(challenge, 'alice', '2026-12-14T12:00'))!, 'validate')).ok, true);
  assert.equal((await w.review((await w.post(challenge, 'bob', '2026-12-15T12:00'))!, 'validate')).ok, true);

  w.at('2026-12-18T21:00');
  await w.s.daily.tick();
  let state = await w.state(challenge.id);
  assert.equal(state.state.streak, 0, 'série remise à zéro');
  assert.deepEqual(milestoneCredits(w).map(c => c.userId), ['alice', 'bob']);
  assert.match(w.env.discord.text(recapsOf(w, challenge)[0]), /🎉 \*\*81 km\/h\*\* atteint/);

  assert.equal((await w.review((await w.post(challenge, 'carol', '2026-12-18T22:00'))!, 'validate')).ok, true);
  const again = await w.review((await w.post(challenge, 'dave', '2026-12-19T12:00'))!, 'validate');
  assert.equal(again.ok, true);
  assert.match(again.message, /81 km\/h/);
  assert.doesNotMatch(again.message, /palier de récompense/);
  w.at('2026-12-19T21:00');
  await w.s.daily.tick();
  state = await w.state(challenge.id);
  assert.equal(state.milestoneAwards.length, 1);
  assert.equal(milestoneCredits(w).length, 2);
  assert.match(w.env.discord.text(recapsOf(w, challenge)[1]), /Tous les paliers de récompense sont atteints/);
});

test('palier de récompense atteint après le récap du jour : annoncé et versé au récap du lendemain', async () => {
  const w = world();
  const challenge = await w.published({ milestones: [{ target: 81, reward: { money: 50 } }] });
  assert.equal((await w.review((await w.post(challenge, 'alice', '2026-12-14T12:00'))!, 'validate')).ok, true);
  w.at('2026-12-15T21:00');
  await w.s.daily.tick();
  assert.equal((await w.review((await w.post(challenge, 'bob', '2026-12-15T22:00'))!, 'validate')).ok, true);
  await w.s.daily.tick();
  assert.equal(milestoneCredits(w).length, 0, 'le récap du jour est déjà passé');
  assert.equal((await w.state(challenge.id)).milestoneAwards[0].recapDay, null);
  assert.equal((await w.review((await w.post(challenge, 'carol', '2026-12-16T12:00'))!, 'validate')).ok, true);

  w.at('2026-12-16T21:00');
  await w.s.daily.tick();
  assert.deepEqual(milestoneCredits(w).map(c => c.userId), ['alice', 'bob'], 'bénéficiaires figés à l atteinte, pas au versement');
  assert.equal((await w.state(challenge.id)).milestoneAwards[0].recapDay, '2026-12-16');
  assert.match(w.env.discord.text(recapsOf(w, challenge)[1]), /🎉 \*\*81 km\/h\*\* atteint le mardi 15 décembre/);
});

test('palier de récompense en échec ou interrompu : retenté une fois, tranché par l admin avec son identifiant', async () => {
  const w = world();
  const challenge = await w.published({ rewardAmount: 0, milestones: [{ target: 81, reward: { money: 50 } }] });
  assert.equal((await w.review((await w.post(challenge, 'alice', '2026-12-14T12:00'))!, 'validate')).ok, true);
  assert.equal((await w.review((await w.post(challenge, 'bob', '2026-12-15T12:00'))!, 'validate')).ok, true);

  w.env.wallet.failing.add('bob');
  let release!: () => void;
  const hang = new Promise<void>(resolve => { release = resolve; });
  const credit = w.env.wallet.credit.bind(w.env.wallet);
  w.env.wallet.credit = async (userId, amount, reason) => {
    if (userId === 'alice') await hang;
    return credit(userId, amount, reason);
  };
  w.at('2026-12-15T21:00');
  void w.s.daily.tick();
  const payout = async (user: string) => (await w.state(challenge.id)).milestoneAwards[0].payouts.find(p => p.userId === user)!;
  for (let i = 0; i < 50 && (await payout('alice')).reward.status !== 'paying'; i++) await pause();
  assert.equal((await payout('alice')).reward.status, 'paying');

  w.restart();
  w.env.wallet.credit = credit;
  w.at('2026-12-16T21:00');
  await w.s.daily.tick();
  assert.equal(w.env.wallet.total('alice'), 0, 'un versement revendiqué n est jamais repris seul');
  assert.equal((await payout('bob')).reward.status, 'failed');
  const details = (await w.s.admin.details(challenge.id))!;
  assert.deepEqual(details.rewardsToCheck.map(p => [p.id, p.source]), [['milestone:81:alice', 'milestone']]);
  assert.deepEqual(details.rewardsFailed.map(p => p.id), ['milestone:81:bob']);

  assert.equal((await w.s.admin.resolveReward(challenge.id, 'milestone:81:alice', false)).ok, true);
  assert.equal((await w.s.admin.resolveReward(challenge.id, 'milestone:81:alice', true)).ok, false);
  w.env.wallet.failing.clear();
  w.at('2026-12-17T21:00');
  await w.s.daily.tick();
  await w.s.daily.tick();
  assert.equal(w.env.wallet.total('alice'), 50);
  assert.equal(w.env.wallet.total('bob'), 50);
  release();
});

test('paliers de récompense modifiables tant qu ils ne sont pas atteints, plafonnés côté serveur, montrés dans l aperçu', async () => {
  const w = world();
  const tooMany = await w.s.admin.create({ title: 'R', milestones: [81, 82, 83, 84, 85, 86].map(t => ({ target: t, reward: { money: 10 } })) });
  assert.equal(tooMany.ok, false);
  const tooRich = await w.s.admin.create({ title: 'R', milestones: [{ target: 85, reward: { money: 500 } }] });
  assert.equal(tooRich.ok, false);

  const preview = w.s.admin.preview({ title: 'R', milestones: MILESTONES });
  assert.equal(preview.ok, true);
  const views = (preview as { value: { header: MessageView; recap: MessageView; milestoneRecap: MessageView | null } }).value;
  assert.match(views.header.blocks.join('\n'), /🎁 Paliers de récompense/);
  assert.match(views.recap.blocks.join('\n'), /Encore à atteindre : \*\*82 km\/h\*\* → 50 .* · \*\*84 km\/h\*\* → 100/);
  assert.match(views.milestoneRecap!.blocks.join('\n'), /🎉 \*\*82 km\/h\*\* atteint/);
  const capped = w.s.admin.preview({ title: 'R', finalTarget: 90, milestones: MILESTONES });
  const finalRecap = (capped as { value: { finalRecap: MessageView } }).value.finalRecap.blocks.join('\n');
  assert.match(finalRecap, /Tous les paliers de récompense sont atteints/);
  assert.doesNotMatch(finalRecap, /🎉/, 'déjà annoncés aux récaps précédents');
  const plain = w.s.admin.preview({ title: 'R' });
  assert.equal((plain as { value: { milestoneRecap: MessageView | null } }).value.milestoneRecap, null);

  const challenge = await w.published({ milestones: MILESTONES });
  const raised = [{ target: 82, reward: { money: 60 } }, MILESTONES[1]];
  const changed = await w.s.admin.update(challenge.id, { milestones: raised });
  assert.equal(changed.ok, true, 'pas encore atteint : modifiable');
  for (const [user, day] of [['alice', '14'], ['bob', '15'], ['carol', '16']]) {
    assert.equal((await w.review((await w.post(challenge, user, `2026-12-${day}T12:00`))!, 'validate')).ok, true);
  }
  const reached = (await w.state(challenge.id)).milestoneAwards;
  assert.deepEqual(reached.map(a => [a.target, a.payouts.map(p => p.reward.amount)]), [[82, [60, 60, 60]]]);

  const removed = await w.s.admin.update(challenge.id, { milestones: [MILESTONES[1]] });
  assert.equal(removed.ok, false);
  assert.match((removed as { error: string }).error, /82 km\/h déjà atteint : ni retiré ni modifié/);
  const below = await w.s.admin.update(challenge.id, { milestones: [...raised, { target: 81, reward: { money: 10 } }] });
  assert.match((below as { error: string }).error, /au-dessus du record/);
  const tooMuch = await w.s.admin.update(challenge.id, { milestones: [...raised, { target: 90, reward: { money: 100 } }] });
  assert.match((tooMuch as { error: string }).error, /250 au total/, 'plafond sur l ensemble, paliers atteints compris');
  const added = await w.s.admin.update(challenge.id, { milestones: [...raised, { target: 90, reward: { money: 90 } }] });
  assert.equal(added.ok, true, JSON.stringify(added));
  const resent = await w.s.admin.update(challenge.id, {
    title: 'Renommé', milestones: [...raised, { target: 90, reward: { money: 90 } }]
      .map(m => ({ target: String(m.target), reward: { money: String(m.reward.money) } })),
  });
  assert.equal(resent.ok, true, 'renvoyer les mêmes paliers depuis le formulaire n est pas un changement');
  assert.deepEqual((await w.state(challenge.id)).milestoneAwards, reached, 'paliers atteints et leurs versements intacts');
});

test('ancien défi sans paliers de récompense : lu sans paliers, rien ne change', async () => {
  const w = world();
  const challenge = await w.published();
  const row = w.env.challenges.rows.get(challenge.id)! as Partial<ChallengeRecord> & ChallengeRecord;
  delete row.milestones;
  delete row.milestoneAwards;
  const normalized = withLegacyDefaults(structuredClone(row));
  assert.deepEqual([normalized.milestones, normalized.milestoneAwards], [[], []]);
  w.env.challenges.rows.set(challenge.id, normalized);

  for (const [user, day] of [['alice', '14'], ['bob', '15']]) {
    assert.equal((await w.review((await w.post(challenge, user, `2026-12-${day}T12:00`))!, 'validate')).ok, true);
  }
  w.at('2026-12-15T21:00');
  await w.s.daily.tick();
  const state = await w.state(challenge.id);
  assert.deepEqual(state.milestoneAwards, []);
  assert.doesNotMatch(w.env.discord.text(recapsOf(w, challenge)[0]), /🎁/);
  assert.doesNotMatch(w.env.discord.text(w.env.discord.messages.get(state.discord.headerMessageId!)), /🎁/);
  assert.equal((await w.s.admin.update(challenge.id, { title: 'Renommé' })).ok, true, 'pas de faux conflit');
});

test('palier de récompense atteint avec la cible finale : versement en échec retenté après la clôture du défi', async () => {
  const w = world();
  const challenge = await w.published({ finalTarget: 81, rewardAmount: 0, milestones: [{ target: 81, reward: { money: 50 } }] });
  assert.equal((await w.review((await w.post(challenge, 'alice', '2026-12-14T12:00'))!, 'validate')).ok, true);
  const last = await w.review((await w.post(challenge, 'bob', '2026-12-15T12:00'))!, 'validate');
  assert.match(last.message, /palier de récompense 81 km\/h atteint — cible finale atteinte/);

  w.env.wallet.failing.add('bob');
  w.at('2026-12-15T21:00');
  await w.s.daily.tick();
  assert.equal((await w.state(challenge.id)).status, 'closed');
  assert.match(w.env.discord.text(recapsOf(w, challenge)[0]), /récap final[\s\S]*🎉 \*\*81 km\/h\*\* atteint/);
  assert.equal(w.env.wallet.total('alice'), 50);
  assert.equal(w.env.wallet.total('bob'), 0);

  w.env.wallet.failing.clear();
  w.at('2026-12-16T21:00');
  await w.s.daily.tick();
  await w.s.daily.tick();
  assert.equal(w.env.wallet.total('bob'), 50);
});

test('deux passages de versement simultanés (cron et clôture) : chaque prime et palier de récompense versé une fois', async () => {
  const w = world();
  const challenge = await w.published({ milestones: [{ target: 81, reward: { money: 50 } }] });
  assert.equal((await w.review((await w.post(challenge, 'alice', '2026-12-14T12:00'))!, 'validate')).ok, true);
  assert.equal((await w.review((await w.post(challenge, 'bob', '2026-12-15T12:00'))!, 'validate')).ok, true);

  await Promise.all([w.s.daily.payRewards(challenge.id), w.s.daily.payRewards(challenge.id)]);
  assert.equal(w.env.wallet.total('alice'), 75);
  assert.equal(w.env.wallet.total('bob'), 75);
  assert.equal(w.env.wallet.credits.length, 4);
});

test('récap qui annonce beaucoup de paliers et de bénéficiaires : mentions plafonnées, message sous la limite Discord', () => {
  const parsed = parseConfig({
    title: 'R'.repeat(80), unit: 'km/h', firstTarget: 100, increment: 50,
    milestones: [110, 120, 130, 140, 150].map(target => ({ target, reward: { money: 50 } })),
  });
  assert.equal(parsed.ok, true);
  const config = (parsed as { config: ReturnType<typeof newDraft> }).config;
  const users = Array.from({ length: 30 }, (_, i) => String(1300000000000000000n + BigInt(i)));
  const contributions = users.map((userId, i) => ({
    proofId: `p${i}`, userId, day: '2026-12-14', target: 150, reviewerId: 'admin', validatedAt: new Date(),
    reward: { amount: 50, status: 'paid' as const, claimedAt: null, paidAt: null, error: null },
  }));
  const record: ChallengeRecord = {
    ...newDraft(config), id: 'c', kind: 'daily-relay', revision: 0, status: 'published', createdAt: new Date(),
    discord: { channelId: null, headerMessageId: null, threadId: null, headerSyncedRevision: 0, headerInvalidations: 0, lastError: null },
    contributions,
    milestoneAwards: config.milestones.map(m => ({
      target: m.target, day: '2026-12-14', proofId: 'p29', reachedAt: new Date(), recapDay: null,
      payouts: users.map(userId => ({ userId, reward: { amount: 50, status: 'paid' as const, claimedAt: null, paidAt: null, error: null } })),
    })),
  };
  const view = renderRecap(record, '2026-12-14');
  const block = view.blocks.find(b => b.startsWith('### 🎁'))!;
  assert.equal(block.match(/<@\d+>/g)!.length, 20, '20 mentions pour tout le bloc, pas par palier');
  assert.equal(block.match(/🎉/g)!.length, 5, 'chaque palier reste annoncé');
  assert.match(block, /et 10 autres/);
  assert.match(block, /— 30 membres/);
  const text = view.blocks.join('\n');
  const customEmojiExtra = 40 * (text.match(/💰/g) ?? []).length;
  assert.ok(text.length + customEmojiExtra < 4000, `${text.length + customEmojiExtra} caractères`);
});

test('palier atteint par la preuve finale pendant le récap : annoncé par le récap final, marqué annoncé à la clôture', async () => {
  const w = world();
  const challenge = await w.published({ finalTarget: 81, milestones: [{ target: 81, reward: { money: 50 } }] });
  assert.equal((await w.review((await w.post(challenge, 'alice', '2026-12-14T12:00'))!, 'validate')).ok, true);
  const last = (await w.post(challenge, 'bob', '2026-12-15T20:59'))!;

  let release!: () => void;
  w.env.wallet.hang = new Promise(resolve => { release = resolve; });
  w.at('2026-12-15T21:00');
  const tick = w.s.daily.tick();
  for (let i = 0; i < 50 && (await w.state(challenge.id)).recap.status !== 'posting'; i++) await pause();
  assert.equal((await w.state(challenge.id)).recap.status, 'posting', 'récap revendiqué, versements en cours');
  assert.equal((await w.review(last, 'validate')).ok, true);
  w.env.wallet.hang = null;
  release();
  await tick;

  const state = await w.state(challenge.id);
  assert.equal(state.status, 'closed');
  assert.match(w.env.discord.text(recapsOf(w, challenge)[0]), /récap final[\s\S]*🎉 \*\*81 km\/h\*\* atteint/);
  assert.equal(state.milestoneAwards[0].recapDay, '2026-12-15');
});

test('récap refusé par Discord toute la journée : le palier reste à annoncer et part au récap suivant', async () => {
  const w = world();
  const challenge = await w.published({ milestones: [{ target: 81, reward: { money: 50 } }] });
  assert.equal((await w.review((await w.post(challenge, 'alice', '2026-12-14T12:00'))!, 'validate')).ok, true);
  assert.equal((await w.review((await w.post(challenge, 'bob', '2026-12-15T12:00'))!, 'validate')).ok, true);

  w.env.discord.down = true;
  for (const time of ['21:00', '22:00', '23:59']) {
    w.at(`2026-12-15T${time}`);
    await w.s.daily.tick();
  }
  let state = await w.state(challenge.id);
  assert.equal(state.recap.status, 'failed');
  assert.equal(state.milestoneAwards[0].recapDay, null, 'jamais affiché : pas annoncé');
  assert.equal(recapsOf(w, challenge).length, 0);

  w.env.discord.down = false;
  w.at('2026-12-16T21:00');
  await w.s.daily.tick();
  state = await w.state(challenge.id);
  assert.match(w.env.discord.text(recapsOf(w, challenge)[0]), /🎉 \*\*81 km\/h\*\* atteint le mardi 15 décembre/);
  assert.equal(state.milestoneAwards[0].recapDay, '2026-12-16');
});

test('crash entre le palier de récompense enregistré et la preuve : la reprise le journalise une fois', async () => {
  const w = world();
  const challenge = await w.published({ milestones: [{ target: 81, reward: { money: 50 } }] });
  assert.equal((await w.review((await w.post(challenge, 'alice', '2026-12-14T12:00'))!, 'validate')).ok, true);
  const proof = (await w.post(challenge, 'bob', '2026-12-15T12:00'))!;
  w.env.proofs.failTransitionTo = 'validated';
  await assert.rejects(w.review(proof, 'validate'));
  assert.equal((await w.state(challenge.id)).milestoneAwards.length, 1);

  w.restart();
  w.at('2026-12-15T12:10');
  await w.s.daily.tick();
  await w.s.daily.tick();
  assert.equal((await w.proof(proof.id)).status, 'validated');
  assert.equal(w.env.logs.filter(l => /Palier de récompense atteint/.test(l)).length, 1);
});

const VIDEO = { url: 'https://cdn/run.mp4', name: 'run.mp4', contentType: 'video/mp4' };
const permissionWarnings = (w: ReturnType<typeof world>) => w.env.logs.filter(l => l.includes('Fil réservé aux preuves inactif'));

test('en-tête du défi : sous-titre « Relais », sans « quotidien »', async () => {
  const w = world();
  const challenge = await w.published();
  const [title] = w.env.discord.messages.get(challenge.discord.headerMessageId!)!.view.blocks;
  assert.equal(title, '## 🏁 Relais vitesse\n-# Relais');
});

test('fil réservé aux preuves : activé par défaut, message sans preuve supprimé, avis temporaire limité par membre', async () => {
  const w = world();
  const challenge = await w.published();
  assert.equal(challenge.proofOnlyThread, true);
  assert.match(w.env.discord.text(w.env.discord.messages.get(challenge.discord.headerMessageId!)), /🧹 Fil réservé aux preuves/);

  assert.equal(await w.say(challenge, 'alice', '2026-12-14T12:00'), 'removed');
  assert.equal(w.env.discord.deleted.length, 1);
  assert.equal(w.env.discord.notices.length, 1);
  const [notice] = w.env.discord.notices;
  assert.equal(notice.channelId, challenge.discord.threadId);
  assert.equal(notice.ttlMs, NOTICE_TTL_MS);
  assert.match(notice.text, /<@alice> Ce fil est réservé aux preuves \(vidéo, capture ou lien\)\. Discute dans <#chan-general>/);

  assert.equal(await w.say(challenge, 'alice', '2026-12-14T12:00'), 'removed');
  assert.equal(w.env.discord.deleted.length, 2);
  assert.equal(w.env.discord.notices.length, 1, 'pas de second avis pour le même membre dans la minute');
  assert.equal(await w.say(challenge, 'bob', '2026-12-14T12:00'), 'removed');
  assert.equal(w.env.discord.notices.length, 2, 'un autre membre a son avis');
  w.env.discord.discussion = null;
  assert.equal(await w.say(challenge, 'alice', '2026-12-14T12:02'), 'removed');
  assert.equal(w.env.discord.notices.length, 3, 'nouvel avis une fois la minute passée');
  assert.match(w.env.discord.notices[2].text, /Discute dans #général/);
});

test('fil réservé aux preuves : liens et preuves jointes restent, la preuve est enregistrée comme avant', async () => {
  const w = world();
  const challenge = await w.published();
  for (const content of ['https://medal.tv/games/forza/clips/abc', 'https://youtu.be/xyz', 'regardez https://example.org/run']) {
    assert.equal(await w.say(challenge, 'alice', '2026-12-14T12:00', { content }), 'kept', content);
  }
  assert.equal(await w.say(challenge, 'alice', '2026-12-14T12:00', { content: '', attachments: [VIDEO] }), 'kept');
  assert.equal(w.env.discord.deleted.length, 0);
  assert.equal(w.env.discord.notices.length, 0);
  assert.equal(w.env.proofs.rows.size, 0, 'un lien n est pas enregistré comme preuve');

  const proof = (await w.post(challenge, 'alice', '2026-12-14T12:01'))!;
  assert.equal(proof.status, 'pending');
  assert.equal((await w.review(proof, 'validate')).ok, true);
  assert.equal((await w.state(challenge.id)).contributions.length, 1);
});

test('fil réservé aux preuves : admins, rôle validateur, bots et messages système ne sont jamais supprimés', async () => {
  const w = world();
  const challenge = await w.published({ validatorRoleId: VALIDATOR_ROLE });
  assert.equal(await w.say(challenge, 'admin', '2026-12-14T12:00', { author: ADMIN }), 'kept');
  assert.equal(await w.say(challenge, 'vic', '2026-12-14T12:00', { author: member('vic', [VALIDATOR_ROLE]) }), 'kept');
  assert.equal(await w.say(challenge, 'bot', '2026-12-14T12:00', { fromBot: true }), 'kept');
  assert.equal(await w.say(challenge, 'alice', '2026-12-14T12:00', { system: true }), 'kept');
  assert.equal(w.env.discord.deleteAttempts, 0);
});

test('fil réservé aux preuves : modifiable après publication sans toucher au relais ; ancien défi lu désactivé', async () => {
  const w = world();
  const challenge = await w.published();
  const proof = (await w.post(challenge, 'alice', '2026-12-14T12:00'))!;
  assert.equal((await w.review(proof, 'validate')).ok, true);
  const before = await w.state(challenge.id);

  const off = await w.s.admin.update(challenge.id, { proofOnlyThread: false });
  assert.equal(off.ok, true, JSON.stringify(off));
  const after = await w.state(challenge.id);
  assert.equal(after.proofOnlyThread, false);
  assert.deepEqual([after.state, after.contributions], [before.state, before.contributions]);
  assert.doesNotMatch(w.env.discord.text(w.env.discord.messages.get(challenge.discord.headerMessageId!)), /🧹/);
  assert.equal(await w.say(challenge, 'bob', '2026-12-14T13:00'), 'kept');
  assert.equal(w.env.discord.deleted.length, 0);

  assert.equal((await w.s.admin.update(challenge.id, { proofOnlyThread: true })).ok, true);
  assert.equal(await w.say(challenge, 'bob', '2026-12-14T13:01'), 'removed');

  const row = w.env.challenges.rows.get(challenge.id)! as Partial<ChallengeRecord> & ChallengeRecord;
  delete row.proofOnlyThread;
  assert.equal(withLegacyDefaults(structuredClone(row)).proofOnlyThread, false);
  assert.equal((await w.create({ proofOnlyThread: false })).proofOnlyThread, false);
});

test('fil réservé aux preuves : sans « Gérer les messages », rien n est supprimé, alerte à la publication, au dashboard et au plus une par heure', async () => {
  const w = world();
  w.env.discord.manageMessages = false;
  w.at('2026-12-14T12:00');
  const challenge = await w.published();
  assert.equal(permissionWarnings(w).length, 1, 'alerte dès la publication');
  assert.deepEqual((await w.s.admin.details(challenge.id))!.moderation, { active: true, missingPermission: true });

  for (const local of ['2026-12-14T12:00', '2026-12-14T12:01', '2026-12-14T12:30']) {
    assert.equal(await w.say(challenge, 'alice', local), 'kept');
  }
  assert.equal(w.env.discord.deleteAttempts, 0, 'aucun appel voué au 403');
  assert.equal(w.env.discord.notices.length, 0);
  assert.equal(permissionWarnings(w).length, 1, 'pas d alerte en boucle');
  assert.equal(await w.say(challenge, 'alice', '2026-12-14T13:01'), 'kept');
  assert.equal(permissionWarnings(w).length, 2, 'rappel après une heure');

  w.env.discord.manageMessages = true;
  assert.deepEqual((await w.s.admin.details(challenge.id))!.moderation, { active: true, missingPermission: false });
  assert.equal(await w.say(challenge, 'alice', '2026-12-14T13:02'), 'removed');
  w.env.discord.manageMessages = null;
  assert.deepEqual((await w.s.admin.details(challenge.id))!.moderation, { active: true, missingPermission: null });

  const free = await w.published({ title: 'Relais libre', proofOnlyThread: false });
  assert.deepEqual((await w.s.admin.details(free.id))!.moderation, { active: false, missingPermission: false });
});

test('fil réservé aux preuves : message déjà supprimé (10008) ignoré, sans avis ni erreur', async () => {
  const w = world();
  const challenge = await w.published();
  w.env.discord.goneMessages.add(String(w.env.snowflake + 1n));
  assert.equal(await w.say(challenge, 'alice', '2026-12-14T12:00'), 'removed');
  assert.equal(w.env.discord.notices.length, 0);
  assert.equal(permissionWarnings(w).length, 0);
});

test('paliers de récompense : 200 💰 sur un palier refusé par le serveur avec un message clair', async () => {
  const w = world();
  const tooMuch = { milestones: [{ target: 85, reward: { money: 200 } }] };
  const expected = /Palier de récompense 1, récompense : entier entre 1 et 100/;

  const created = await w.s.admin.create({ title: 'Relais vitesse', ...tooMuch });
  assert.equal(created.ok, false);
  assert.deepEqual([(created as { status: number }).status, expected.test((created as { error: string }).error)], [400, true]);
  const preview = w.s.admin.preview({ title: 'Relais vitesse', milestones: [{ target: '85', reward: { money: '200' } }] });
  assert.equal(preview.ok, false);
  assert.match((preview as { error: string }).error, expected);

  const draft = await w.create();
  const updated = await w.s.admin.update(draft.id, tooMuch);
  assert.equal(updated.ok, false);
  assert.match((updated as { error: string }).error, expected);
  assert.deepEqual((await w.state(draft.id)).milestones, []);
});

const headerText = (w: ReturnType<typeof world>, challenge: ChallengeRecord) =>
  w.env.discord.text(w.env.discord.messages.get(challenge.discord.headerMessageId!));

async function validateDays(w: ReturnType<typeof world>, challenge: ChallengeRecord, entries: [string, string][]) {
  for (const [user, local] of entries) {
    const res = await w.review((await w.post(challenge, user, local))!, 'validate');
    assert.equal(res.ok, true, res.message);
  }
}

test('remise à zéro abaissée après publication : rien de rétroactif, le cron suit la nouvelle échéance', async () => {
  const w = world();
  const challenge = await w.published({ resetAfterMissedDays: 6 });
  await validateDays(w, challenge, [['alice', '2026-12-14T12:00']]);

  w.at('2026-12-17T10:00');
  const preview = await w.s.admin.previewUpdate(challenge.id, { resetAfterMissedDays: 2 });
  assert.equal(preview.ok, true);
  assert.match((preview as { value: { changes: string[] } }).value.changes.join('\n'),
    /après 6 jours → 2 jours sans palier · la série tient si un palier est validé au plus tard samedi 19 décembre/);
  assert.equal((await w.state(challenge.id)).resetAfterMissedDays, 6, 'l aperçu n écrit rien');

  assert.equal((await w.s.admin.update(challenge.id, { resetAfterMissedDays: 2 })).ok, true);
  assert.match(headerText(w, challenge), /2 jours d'affilée sans palier/, 'entête rééditée avec le nouveau réglage');
  assert.ok(w.env.logs.some(l => l.includes('Défi modifié') && l.includes('samedi 19 décembre')));

  await w.s.daily.tick();
  assert.equal((await w.state(challenge.id)).state.streak, 1, 'les jours manqués avant la modification ne comptent pas');
  w.at('2026-12-19T23:30');
  await w.s.daily.tick();
  assert.equal((await w.state(challenge.id)).state.streak, 1);
  w.at('2026-12-20T00:30');
  await w.s.daily.tick();
  const after = await w.state(challenge.id);
  assert.equal(after.state.streak, 0, 'nouvelle échéance passée : remise à zéro, un jour avant l ancienne');
  assert.equal(after.state.recordTarget, 80);
});

test('délai par joueur modifié après publication : appliqué aux preuves examinées ensuite', async () => {
  const w = world();
  const challenge = await w.published({ playerCooldownDays: 3 });
  await validateDays(w, challenge, [['alice', '2026-12-14T12:00']]);
  const early = (await w.post(challenge, 'alice', '2026-12-15T12:00'))!;
  assert.equal(early.status, 'ineligible');

  assert.equal((await w.s.admin.update(challenge.id, { playerCooldownDays: 1 })).ok, true);
  assert.match(headerText(w, challenge), /éligible à J\+1/);
  await validateDays(w, challenge, [['alice', '2026-12-15T13:00']]);
  assert.equal((await w.proof(early.id)).status, 'ineligible', 'une preuve déjà close ne rouvre pas');

  const waiting = (await w.post(challenge, 'alice', '2026-12-16T12:00'))!;
  assert.equal(waiting.status, 'pending');
  assert.equal((await w.s.admin.update(challenge.id, { playerCooldownDays: 5 })).ok, true);
  await w.s.daily.tick();
  const closed = await w.proof(waiting.id);
  assert.deepEqual([closed.status, closed.eligibleFrom], ['ineligible', '2026-12-20'], 'preuve en attente examinée avec le nouveau délai');
});

test('cible finale ajoutée après publication : le relais se termine dessus, puis elle ne bouge plus', async () => {
  const w = world();
  const challenge = await w.published();
  await validateDays(w, challenge, [['alice', '2026-12-14T12:00'], ['bob', '2026-12-15T12:00']]);

  const tooLow = await w.s.admin.update(challenge.id, { finalTarget: 82 });
  assert.match((tooLow as { error: string }).error, /au-dessus de la cible en cours \(82 km\/h\)/);
  assert.equal((await w.s.admin.update(challenge.id, { finalTarget: 83 })).ok, true);
  assert.match(headerText(w, challenge), /Cible finale : 83 km\/h/);

  await validateDays(w, challenge, [['carol', '2026-12-16T12:00'], ['dave', '2026-12-17T12:00']]);
  const done = await w.state(challenge.id);
  assert.deepEqual([done.state.completedDay, done.state.recordTarget], ['2026-12-17', 83]);

  const moved = await w.s.admin.update(challenge.id, { finalTarget: 90 });
  assert.match((moved as { error: string }).error, /relais est terminé/);
  assert.equal((await w.s.admin.update(challenge.id, { finalTarget: '' })).ok, false);
  assert.equal((await w.s.admin.update(challenge.id, { title: 'Relais terminé' })).ok, true);
});

test('modification pendant une validation : relue sur la dernière version avant l écriture conditionnelle', async () => {
  const w = world();
  const challenge = await w.published();
  await validateDays(w, challenge, [['alice', '2026-12-14T12:00'], ['bob', '2026-12-15T12:00'], ['carol', '2026-12-16T12:00']]);
  const late = (await w.post(challenge, 'dave', '2026-12-17T12:00'))!;

  const store = w.env.challenges;
  const read = store.get.bind(store);
  let first = true;
  store.get = async (id: string) => {
    const snapshot = await read(id);
    if (first) {
      first = false;
      assert.equal((await w.review(late, 'validate')).ok, true);
    }
    return snapshot;
  };
  const res = await w.s.admin.update(challenge.id, { milestones: [{ target: 83, reward: { money: 20 } }] });
  store.get = read;

  assert.equal(res.ok, false, 'accepté sur la version lue, refusé sur la dernière');
  assert.match((res as { error: string }).error, /a changé entre-temps : .*au-dessus du record \(83 km\/h\)/);
  const state = await w.state(challenge.id);
  assert.deepEqual(state.milestones, []);
  assert.equal(state.state.recordTarget, 83);
});

test('preuve en retard d un joueur encore en délai : close, la remise à zéro n est pas annulée', async () => {
  const w = world();
  const challenge = await w.published();
  await w.review((await w.post(challenge, 'alice', '2026-12-14T12:00'))!, 'validate');
  w.at('2026-12-17T00:01');
  await w.s.daily.tick();

  const { proof: late } = await w.env.proofs.insert({
    challengeId: challenge.id, threadId: challenge.discord.threadId!, messageId: '1299999999999999998', userId: 'alice',
    postedAt: paris('2026-12-16T23:59'), day: '2026-12-16', attachments: [], status: 'pending', reason: null,
    eligibleFrom: null, target: null, reviewerId: null, reviewedAt: null, lockedAt: null, lockToken: null,
    cardMessageId: null, cardSynced: false,
  });
  w.at('2026-12-17T00:02');
  await w.s.daily.tick();
  assert.equal((await w.proof(late.id)).status, 'ineligible', 'alice validée le 14 : éligible le 17 seulement');
  const state = await w.state(challenge.id);
  assert.deepEqual([state.state.streak, state.state.lastResetDay], [0, '2026-12-17']);
  assert.ok(!w.env.logs.some(l => l.includes('Remise à zéro annulée')));
});
