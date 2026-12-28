import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DEFAULT_STYLE, defaultTheme, type ProfileTheme } from './engine/themes';
import { ProfileCardService } from './profile-card.service';
import { TABS } from './tabs';
import { SAMPLE_SCENARIOS, SAMPLES } from './tabs/samples';

const isCardPng = (png: Buffer) =>
  png.subarray(1, 4).toString() === 'PNG' && png.readUInt32BE(16) === 1500 && png.readUInt32BE(20) === 900;

for (const tab of TABS) {
  test(`l’onglet « ${tab.label} » rend un PNG 1500×900 à partir de ses données d’exemple`, async () => {
    assert.ok(SAMPLES[tab.id], `données d'exemple manquantes pour ${tab.id}`);
    assert.ok(isCardPng(await ProfileCardService.draw(tab, SAMPLES[tab.id], defaultTheme())));
  });
}

function darkPurchasedTheme(): ProfileTheme {
  const background = path.join(tmpdir(), 'profile-card-test-sombre.svg');
  writeFileSync(background, '<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="900"><rect width="1500" height="900" fill="#0b1630"/></svg>');
  return { id: 'test-sombre', label: 'Sombre', background, style: { ...DEFAULT_STYLE, panelColor: '#1e2837', panelOpacity: 0.6, accent: '#e8a33d' } };
}

test('pseudos de 32 caractères, gros chiffres et compte vide se rendent sur chaque onglet, thème acheté foncé compris', async () => {
  const themes = [defaultTheme(), darkPurchasedTheme()];
  for (const [scenario, samples] of Object.entries(SAMPLE_SCENARIOS)) {
    for (const tab of TABS) {
      for (const theme of themes) {
        assert.ok(isCardPng(await ProfileCardService.draw(tab, samples[tab.id], theme)), `${tab.id} · ${scenario} · ${theme.id}`);
      }
    }
  }
});

test('chaque onglet a un identifiant unique et court (il voyage dans le customId des boutons)', () => {
  const ids = TABS.map(tab => tab.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.every(id => !id.includes(':') && id.length <= 16));
});
