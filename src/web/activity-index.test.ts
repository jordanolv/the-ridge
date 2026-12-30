import { test } from 'node:test';
import assert from 'node:assert/strict';
import { brandActivityIndex } from './activity-index';

const INDEX = '<head>\n    <title>The Ridge</title>\n  </head>';

test('le nom de marque remplace le titre et part dans une balise meta', () => {
  assert.equal(brandActivityIndex(INDEX, 'Le Col'), '<head>\n    <title>Le Col</title>\n    <meta name="activity-brand" content="Le Col" />\n  </head>');
});

test('le nom de marque est échappé, motifs de remplacement compris', () => {
  const html = brandActivityIndex(INDEX, `<b>"Crêtes" & $' Co</b>`);
  assert.match(html, /<title>&lt;b&gt;&quot;Crêtes&quot; &amp; \$&#39; Co&lt;\/b&gt;<\/title>/);
  assert.match(html, /content="&lt;b&gt;&quot;Crêtes&quot; &amp; \$&#39; Co&lt;\/b&gt;"/);
});
