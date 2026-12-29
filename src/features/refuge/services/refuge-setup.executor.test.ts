import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakePanelMessages, MemoryRefugeStore } from '../testing/refuge-fakes';
import { channel, FakeSetupGateway, GUILD_ID, guildSnapshot, refugeConfig, readOnlyOverwrites } from '../testing/refuge-setup-fakes';
import { RefugeConfigService } from './refuge-config.service';
import { RefugePanelService } from './refuge-panel.service';
import { refugePanel } from './refuge-panel.view';
import { applyRefugeSetupPlan, RefugeSetupApplyError } from './refuge-setup.executor';
import { planDiscordRefugeSetup, type RefugeSetupInputs, type RefugeSetupPlan } from './refuge-setup.planner';
import { runRefugeSetup, type RefugeSetupRunnerDeps } from './refuge-setup.runner';

function harness() {
  const store = new MemoryRefugeStore();
  const config = new RefugeConfigService(store);
  const messages = new FakePanelMessages();
  const panels = new RefugePanelService({ config, messages, render: settings => refugePanel(settings) });
  const gateway = new FakeSetupGateway();
  return { store, config, messages, panels, gateway, deps: { gateway, config, panels } };
}

function planFor(inputs: Partial<RefugeSetupInputs>): RefugeSetupPlan {
  const result = planDiscordRefugeSetup({ guild: guildSnapshot(), config: refugeConfig(), configuredChannels: {}, options: { renameActivity: false, forceConfig: false }, ...inputs });
  assert.equal(result.ok, true);
  return (result as { ok: true; plan: RefugeSetupPlan }).plan;
}

test('serveur vierge : crée dans l’ordre, enregistre la config et publie le panneau', async () => {
  const h = harness();
  const report = await applyRefugeSetupPlan(planFor({}), h.deps);

  assert.equal(h.gateway.log.length, 4);
  assert.match(h.gateway.log[0], /^create-category:/);
  const categoryId = report.steps[0].channelId;
  assert.equal(h.gateway.log[1], `create-text:🧭・le-refuge:${categoryId}`);
  assert.equal(h.gateway.log[2], `create-text:📡・activité:${categoryId}`);
  const refugeId = report.steps[1].channelId;
  assert.equal(h.gateway.log[3], `overwrites:${refugeId}`);

  const { settings, panel } = await h.config.load(GUILD_ID);
  assert.equal(settings.panelChannelId, refugeId);
  assert.equal(settings.activityChannelId, report.steps[2].channelId);
  assert.equal(report.panel, 'created');
  assert.equal(panel.channelId, refugeId);
  assert.deepEqual(h.messages.log, [`post:${refugeId}`]);
});

test('rejouer la mise en place met le panneau à jour en place, sans doublon', async () => {
  const h = harness();
  const refuge = channel('🧭・le-refuge', 'text', { overwrites: readOnlyOverwrites() });
  const commandes = channel('commandes');
  const guild = guildSnapshot([refuge, commandes]);

  await applyRefugeSetupPlan(planFor({ guild, config: await h.config.load(GUILD_ID) }), h.deps);
  const second = await applyRefugeSetupPlan(planFor({ guild, config: await h.config.load(GUILD_ID) }), h.deps);

  assert.deepEqual(h.gateway.log, []);
  assert.deepEqual(second.configWritten, {});
  assert.equal(second.panel, 'updated');
  assert.equal(h.messages.messages.size, 1);
  assert.ok(!h.messages.log.some(entry => entry.startsWith('delete')));
});

test('fusion : les réglages existants (boutons, salons choisis) ne sont pas écrasés', async () => {
  const h = harness();
  const general = channel('général');
  const rl = channel('rocket-league');
  await h.config.update(GUILD_ID, { contextualButtonsEnabled: false, activityChannelId: general.id });

  const report = await applyRefugeSetupPlan(planFor({ guild: guildSnapshot([general, rl, channel('le-refuge')]), config: await h.config.load(GUILD_ID) }), h.deps);
  const { settings } = await h.config.load(GUILD_ID);
  assert.equal(settings.contextualButtonsEnabled, false);
  assert.equal(settings.activityChannelId, general.id);
  assert.equal(settings.rocketLeagueChannelId, rl.id);
  assert.ok(!('activityChannelId' in report.configWritten));
});

test('échec en cours de route : rapport partiel et rien d’enregistré', async () => {
  const h = harness();
  h.gateway.failOn = 'overwrites';
  await assert.rejects(applyRefugeSetupPlan(planFor({}), h.deps), (error: RefugeSetupApplyError) => {
    assert.ok(error instanceof RefugeSetupApplyError);
    assert.equal(error.report.steps.length, 3);
    assert.equal(error.report.panel, null);
    return true;
  });
  assert.equal(h.store.docs.size, 0);
  assert.equal(h.messages.messages.size, 0);
});

function runnerDeps(h: ReturnType<typeof harness>, overrides: Partial<RefugeSetupRunnerDeps> = {}) {
  const output: string[] = [];
  const deps: RefugeSetupRunnerDeps = {
    guilds: () => [{ id: GUILD_ID, name: 'The Ridge (test)' }],
    envGuildId: null,
    snapshot: async () => guildSnapshot(),
    loadConfig: guildId => h.config.load(guildId),
    configuredChannels: async () => ({}),
    applyDeps: () => h.deps,
    print: text => output.push(text),
    ...overrides,
  };
  return { deps, output };
}

test('runner : simulation par défaut, zéro écriture Discord et MongoDB', async () => {
  const h = harness();
  const { deps, output } = runnerDeps(h);
  const code = await runRefugeSetup({ guildId: null, apply: false, renameActivity: false, forceConfig: false }, deps);

  assert.equal(code, 0);
  assert.deepEqual(h.gateway.log, []);
  assert.equal(h.store.docs.size, 0);
  assert.equal(h.messages.messages.size, 0);
  const text = output.join('\n');
  assert.match(text, /simulation/);
  assert.match(text, /Créer le salon #🧭・le-refuge/);
  assert.match(text, /--apply/);
  assert.match(text, /Aucun salon, aucune catégorie ni aucun message ne sera supprimé/);
});

test('runner : --apply exécute et affiche le récapitulatif', async () => {
  const h = harness();
  const { deps, output } = runnerDeps(h);
  const code = await runRefugeSetup({ guildId: null, apply: true, renameActivity: false, forceConfig: false }, deps);
  assert.equal(code, 0);
  assert.equal(h.gateway.log.length, 4);
  assert.match(output.join('\n'), /Panneau publié/);
});

test('runner : garde-fou multi-guildes, rien n’est lu ni écrit', async () => {
  const h = harness();
  let snapshots = 0;
  const { deps, output } = runnerDeps(h, {
    guilds: () => [
      { id: GUILD_ID, name: 'Dev' },
      { id: '100000000000000009', name: 'Prod' },
    ],
    envGuildId: GUILD_ID,
    snapshot: async () => {
      snapshots++;
      return guildSnapshot();
    },
  });
  const code = await runRefugeSetup({ guildId: null, apply: true, renameActivity: false, forceConfig: false }, deps);
  assert.equal(code, 1);
  assert.equal(snapshots, 0);
  assert.deepEqual(h.gateway.log, []);
  assert.match(output.join('\n'), /Prod \(100000000000000009\)/);
});

test('runner : permissions manquantes → code 1 sans rien modifier', async () => {
  const h = harness();
  const { deps, output } = runnerDeps(h, { snapshot: async () => guildSnapshot([], ['ViewChannel']) });
  const code = await runRefugeSetup({ guildId: null, apply: true, renameActivity: false, forceConfig: false }, deps);
  assert.equal(code, 1);
  assert.deepEqual(h.gateway.log, []);
  assert.match(output.join('\n'), /Permissions manquantes/);
});

test('runner : un échec Discord est rapporté avec le travail déjà fait', async () => {
  const h = harness();
  h.gateway.failOn = 'create-text:📡';
  const { deps, output } = runnerDeps(h);
  const code = await runRefugeSetup({ guildId: null, apply: true, renameActivity: false, forceConfig: false }, deps);
  assert.equal(code, 1);
  const text = output.join('\n');
  assert.match(text, /✓ Créer la catégorie/);
  assert.match(text, /Mise en place interrompue : Missing Permissions/);
});

test('runner : les salons déjà configurés sont transmis à l’instantané pour être relus', async () => {
  const h = harness();
  const archivedThread = '300000000000000001';
  const rlChannel = '300000000000000002';
  await h.config.update(GUILD_ID, { activityChannelId: archivedThread });
  let known: string[] = [];
  const { deps } = runnerDeps(h, {
    configuredChannels: async () => ({ rocketLeagueChannelId: rlChannel }),
    snapshot: async (_guildId, ids) => {
      known = ids;
      return guildSnapshot();
    },
  });
  await runRefugeSetup({ guildId: null, apply: false, renameActivity: false, forceConfig: false }, deps);
  assert.deepEqual(known.sort(), [archivedThread, rlChannel].sort());
});
