import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatTimestamp, parseInline, parseMarkdown, type MarkdownContext } from './discord-markdown.ts';

const context: MarkdownContext = {
  now: new Date('2026-12-28T11:00:00Z'),
  mentions: { users: { '1': 'Lyra' }, channels: { '2': '🕹️・jeux' }, roles: {} },
};

test('titres, sous-texte, citations et listes comme dans Discord', () => {
  const blocks = parseMarkdown('# Titre\n## Sous-titre\n-# discret\n> cité\n- un\n- deux\n\ntexte', context);
  assert.deepEqual(
    blocks.map(block => block.kind),
    ['heading', 'heading', 'subtext', 'quote', 'list', 'blank', 'paragraph'],
  );
  const list = blocks[4];
  assert.ok(list.kind === 'list' && list.items.length === 2);
});

test('gras, italique, barré, code, mentions et émojis personnalisés', () => {
  const inline = parseInline('**Champion : <@1>** · *bravo* ~~hier~~ `12:00` <#2> <:ridgecoin:123> <@9>', context);
  assert.deepEqual(
    inline.filter(token => token.kind !== 'text').map(token => token.kind),
    ['bold', 'italic', 'strike', 'code', 'mention', 'emoji', 'mention'],
  );
  const bold = inline[0];
  assert.ok(bold.kind === 'bold');
  assert.deepEqual(bold.children[1], { kind: 'mention', text: '@Lyra' });
  assert.deepEqual(inline.filter(token => token.kind === 'mention').map(token => (token as { text: string }).text), ['#🕹️・jeux', '@membre']);
});

test('les horodatages Discord sont rendus à l’heure de Paris, relatifs à l’instant de l’aperçu', () => {
  const inAnHour = Math.floor(context.now.getTime() / 1000) + 3600;
  assert.equal(formatTimestamp(inAnHour, 'R', context), 'dans 1 heure');
  assert.equal(formatTimestamp(inAnHour - 3 * 86_400 - 3600, 'R', context), 'il y a 3 jours');
  assert.equal(formatTimestamp(inAnHour, 't', context), '13:00');
  assert.equal(formatTimestamp(inAnHour, 'D', context), '28 décembre 2026');
});

test('les caractères markdown échappés par backslash restent du texte brut', () => {
  const inline = parseInline('**Sherpa\\_Max**', context);
  assert.deepEqual(inline, [{ kind: 'bold', children: [{ kind: 'text', text: 'Sherpa' }, { kind: 'text', text: '_' }, { kind: 'text', text: 'Max' }] }]);
});
