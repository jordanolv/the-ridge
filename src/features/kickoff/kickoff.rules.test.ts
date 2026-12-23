import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAR_BODIES, DEFAULT_CAR, DEFAULT_FORMAT, DEFAULT_REWARDS, editionFormatConfig, effectiveStats, gameLengthLabel, HITBOX_TRAITS, legacyFormatConfig, parseCar, parseLaunchInput, withCarDefaults, withFormatDefaults } from './kickoff.rules';
import { KICKOFF_CAR_BODIES, KICKOFF_HITBOXES, KICKOFF_STATS } from './kickoff.types';

test('chaque gabarit est à somme nulle : un bonus se paie d’un malus', () => {
  for (const hitbox of KICKOFF_HITBOXES) {
    const total = Object.values(HITBOX_TRAITS[hitbox]).reduce((sum, value) => sum + value, 0);
    assert.equal(total, 0, hitbox);
  }
  const stats = { speed: 6, shooting: 6, aerial: 6, defense: 6, demo: 6 };
  for (const body of KICKOFF_CAR_BODIES) {
    const effective = effectiveStats(stats, body);
    assert.equal(KICKOFF_STATS.reduce((sum, stat) => sum + effective[stat], 0), 30, body);
  }
});

test('la Fennec est une carrosserie du gabarit Octane', () => {
  assert.equal(CAR_BODIES.fennec.hitbox, 'octane');
  assert.equal(CAR_BODIES.octane.hitbox, 'octane');
});

test('une voiture enregistrée avant les gabarits retrouve une carrosserie et un décor', () => {
  assert.deepEqual(withCarDefaults({ body: 'fleche', primary: '#38bdf8', accent: '#f8fafc' }), { body: 'dominus', primary: '#38bdf8', accent: '#f8fafc', decal: 'none' });
  assert.equal(withCarDefaults({ body: 'bloc', primary: '#38bdf8', accent: '#f8fafc' }).body, 'fennec');
  assert.equal(withCarDefaults({ body: 'inconnue', primary: '#38bdf8', accent: '#f8fafc' }).body, 'octane');
  assert.deepEqual(withCarDefaults(DEFAULT_CAR), DEFAULT_CAR);
});

test('le formulaire refuse une carrosserie ou un décor inconnus', () => {
  assert.deepEqual(parseCar({ ...DEFAULT_CAR }), DEFAULT_CAR);
  assert.equal(parseCar({ ...DEFAULT_CAR, body: 'fleche' }), null);
  assert.equal(parseCar({ ...DEFAULT_CAR, decal: 'logo-officiel' }), null);
  assert.equal(parseCar({ body: 'octane', primary: DEFAULT_CAR.primary, accent: DEFAULT_CAR.accent })?.decal, 'none');
});

test('une carrosserie inconnue arrivée sans normalisation compte comme une Octane, sans planter', () => {
  const stats = { shooting: 5, aerial: 5, demo: 5, defense: 5, speed: 5 };
  assert.deepEqual(effectiveStats(stats, 'fleche' as never), stats);
});

test('les nouvelles éditions jouent des manches de 2 min 30, celles d’avant gardent leurs 5 min', () => {
  assert.equal(DEFAULT_FORMAT.gameSeconds, 150);
  const { gameSeconds: _, ...saved } = DEFAULT_FORMAT;
  assert.equal(withFormatDefaults(saved).gameSeconds, 150);
  assert.equal(editionFormatConfig(saved as typeof DEFAULT_FORMAT).gameSeconds, 300);
  assert.equal(editionFormatConfig({ ...DEFAULT_FORMAT, gameSeconds: 150 }).gameSeconds, 150);
  assert.equal(legacyFormatConfig({ bracketSize: 16, roundHour: 20 }).gameSeconds, 300);
  assert.equal(gameLengthLabel(150), '2 min 30');
  assert.equal(gameLengthLabel(300), '5 min');
});

test('le lancement refuse une durée de manche hors 2 min 30 et 5 min', () => {
  const now = new Date('2026-12-20T12:00:00.000Z');
  const launch = { startsAt: '2026-12-26T19:00:00.000Z', ...DEFAULT_FORMAT, rewards: DEFAULT_REWARDS };
  const parsed = parseLaunchInput(launch, now);
  assert.ok(parsed.ok && parsed.input.gameSeconds === 150);
  assert.deepEqual(parseLaunchInput({ ...launch, gameSeconds: 200 }, now), { ok: false, field: 'gameSeconds' });
});
