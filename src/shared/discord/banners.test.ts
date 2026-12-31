import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ComponentType, ContainerBuilder } from 'discord.js';
import { BANNER_IDS, bannerFile, bannerFileName, optionalBanner, referencedBannerFiles, withBanner, withoutBanners } from './banners';

function jpegSize(data: Buffer): { width: number; height: number } {
  let offset = 2;
  while (offset < data.length) {
    const marker = data[offset + 1];
    const length = data.readUInt16BE(offset + 2);
    if (marker >= 0xc0 && marker <= 0xc2) return { height: data.readUInt16BE(offset + 5), width: data.readUInt16BE(offset + 7) };
    offset += 2 + length;
  }
  throw new Error('JPEG sans en-tête de trame');
}

test('les onze bannières sont des JPEG 1200×360 légers, nommés d’après leur contenu', () => {
  assert.deepEqual(BANNER_IDS, ['refuge', 'patchnotes', 'jeux', 'champions', 'arene', 'bienvenue', 'reglement', 'roles', 'gaming', 'daily', 'leaderboard']);
  for (const id of BANNER_IDS) {
    const file = bannerFile(id);
    assert.ok(file.data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])), id);
    assert.deepEqual(jpegSize(file.data), { width: 1200, height: 360 }, id);
    assert.ok(file.data.length < 500_000, `${id} : ${file.data.length} octets`);
    assert.equal(file.name, bannerFileName(id, file.data));
    assert.match(file.name, new RegExp(`^${id}-[0-9a-f]{10}\\.jpg$`));
  }
});

test('changer l’image change le nom de la pièce jointe', () => {
  assert.notEqual(bannerFileName('jeux', Buffer.from('a')), bannerFileName('jeux', Buffer.from('b')));
});

test('une bannière illisible est signalée une fois et le message part sans elle', () => {
  const errors: unknown[] = [];
  assert.equal(optionalBanner('inconnue' as never, error => errors.push(error)), null);
  assert.equal(optionalBanner('inconnue' as never, error => errors.push(error)), null);
  assert.equal(errors.length, 1);
  assert.equal(optionalBanner('jeux', assert.fail)?.name, bannerFile('jeux').name);
});

test('les fichiers cités par un message sont retrouvés, et retirés avec leur galerie quand le salon refuse les fichiers', () => {
  const file = bannerFile('arene');
  const message = [withBanner(new ContainerBuilder(), 'arene', file).addTextDisplayComponents(text => text.setContent('## Palmarès'))];

  assert.deepEqual(referencedBannerFiles(message), [file]);
  assert.deepEqual(referencedBannerFiles([new ContainerBuilder().addTextDisplayComponents(text => text.setContent('x'))]), []);

  const [stripped] = withoutBanners(message);
  assert.deepEqual(
    stripped.toJSON().components.map(component => component.type),
    [ComponentType.TextDisplay],
  );
  assert.deepEqual(referencedBannerFiles(withoutBanners(message)), []);
});
