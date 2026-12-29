import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DEFAULT_STYLE, defaultTheme, getTheme, listPaidThemes, type ProfileTheme } from './engine/themes';
import { LOOK_2026_TABS } from './looks/2026';
import { resolveLook } from './looks';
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
  return { id: 'test-sombre', label: 'Sombre', background, look: '2027', style: { ...DEFAULT_STYLE, panelColor: '#1e2837', panelOpacity: 0.6, accent: '#e8a33d' } };
}

test('pseudos de 32 caractères, gros chiffres et compte vide se rendent sur chaque onglet, thème acheté foncé compris', async () => {
  const themes = [defaultTheme(), darkPurchasedTheme(), getTheme('2026')];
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

test('le design 2026 est un thème payant qui reprend la DA d’avant la refonte sur chaque onglet', () => {
  const theme = getTheme('2026');
  assert.equal(theme.id, '2026');
  assert.equal(theme.look, '2026');
  assert.ok(listPaidThemes().some(t => t.id === '2026'));
  assert.equal(defaultTheme().look, '2027');
  assert.equal(defaultTheme().label, '2027');
  for (const tab of TABS) {
    assert.ok(LOOK_2026_TABS[tab.id], `onglet ${tab.id} sans mise en page 2026`);
    assert.equal(resolveLook(tab, theme).layout.radius, 12, `${tab.id} : panneaux arrondis comme en 2026`);
    assert.equal(resolveLook(tab, defaultTheme()).layout, tab.layout);
  }
});

test('le design 2026 change le rendu de la carte, le classique reste celui de la DA actuelle', async () => {
  for (const tab of TABS) {
    const [current, legacy] = await Promise.all([
      ProfileCardService.draw(tab, SAMPLES[tab.id], defaultTheme()),
      ProfileCardService.draw(tab, SAMPLES[tab.id], getTheme('2026')),
    ]);
    assert.ok(!current.equals(legacy), `${tab.id} : même image avec les deux designs`);
  }
});

test('un onglet sans mise en page 2026 retombe sur le thème par défaut au lieu d’échouer', () => {
  const orphan = { ...TABS[0], id: 'onglet-futur' };
  const look = resolveLook(orphan, getTheme('2026'));
  assert.equal(look.theme.id, defaultTheme().id);
  assert.equal(look.layout, orphan.layout);
});
