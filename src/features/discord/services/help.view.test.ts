import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComponentType } from 'discord.js';
import { helpCard, helpCategories, HELP_CATEGORY_SELECT_ID, type HelpContext } from './help.view';

const context: HelpContext = {
  brandName: 'The Ridge',
  currencyName: 'RidgeCoins',
  rocketLeagueEnabled: true,
  isAdmin: false,
  guildId: 'g1',
  refugeChannelId: 'c1',
};

type Json = { type: number; content?: string; url?: string; custom_id?: string; options?: { value: string; default?: boolean }[]; components?: Json[] };

const flatten = (node: Json): Json[] => [node, ...(node.components ?? []).flatMap(flatten)];
const cardOf = (ctx: HelpContext, selected?: string) => flatten(helpCard(ctx, selected).toJSON() as Json);
const contentOf = (nodes: Json[]) => nodes.filter(node => node.type === ComponentType.TextDisplay).map(node => node.content).join('\n');

test('aide : renvoie au Refuge et à l’Activity, rangée par usage', () => {
  const nodes = cardOf(context);
  const content = contentOf(nodes);
  assert.match(content, /Tout passe par le Refuge/);
  assert.match(content, /<#c1>/);
  for (const command of ['/me', '/daily', '/bet', '/impostor', '/group-notifs']) {
    if (command === '/bet') assert.doesNotMatch(content, /`\/bet`/, 'un membre ne peut pas créer de pari');
    else assert.match(content, new RegExp(`\`${command}\``));
  }
  assert.doesNotMatch(content, /Administration/);
  const link = nodes.find(node => node.type === ComponentType.Button && node.url);
  assert.equal(link?.url, 'https://discord.com/channels/g1/c1');
  assert.ok(nodes.some(node => node.custom_id === 'activity:open:home'));
  assert.ok(nodes.some(node => node.custom_id === HELP_CATEGORY_SELECT_ID));
});

test('aide : sans salon du Refuge, pas de lien mort', () => {
  const nodes = cardOf({ ...context, refugeChannelId: null });
  assert.equal(nodes.filter(node => node.type === ComponentType.Button && node.url).length, 0);
  assert.match(contentOf(nodes), /dans le Refuge/);
});

test('aide : la section admin ne s’affiche qu’aux admins, /play et /bet y sont', () => {
  const admin = contentOf(cardOf({ ...context, isAdmin: true }));
  assert.match(admin, /⚙️ Administration/);
  assert.match(admin, /`\/play`/);
  assert.match(admin, /`\/bet`/);
  assert.equal(helpCategories(context).some(category => category.adminOnly), false);
});

test('aide : le menu détaille une catégorie et la garde sélectionnée', () => {
  const nodes = cardOf(context, 'challenges');
  const content = contentOf(nodes);
  assert.match(content, /\*\*\/morpion\*\* · /);
  assert.match(content, /adversaire:@user/);
  const menu = nodes.find(node => node.custom_id === HELP_CATEGORY_SELECT_ID);
  assert.equal(menu?.options?.find(option => option.default)?.value, 'challenges');
  assert.match(contentOf(cardOf(context, 'admin')), /Défis entre membres/, 'une catégorie admin demandée par un membre retombe sur la vue d’ensemble');
});

test('aide : Rocket League coupé, /rl disparaît', () => {
  assert.doesNotMatch(contentOf(cardOf({ ...context, rocketLeagueEnabled: false })), /`\/rl`/);
});
