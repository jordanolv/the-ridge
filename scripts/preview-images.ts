import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { TakumiRankImages } from '../src/features/rocket-league/services/rl-rank.renderer';
import { TakumiShopRenderer } from '../src/features/rocket-league/services/rl-shop.renderer';
import {
  emptyLeaderboard, emptyPodium, emptyRankCard, longLeaderboard, longPodium, longRankCard, sampleLeaderboard, samplePodium, sampleRankCard,
} from '../src/features/rocket-league/testing/rl-rank-samples';
import { longShop, SAMPLE_SHOP_NOW_S, sparseShop, standardShop, type ShopScenario } from '../src/features/rocket-league/testing/rl-shop-samples';
import { MountainService } from '../src/features/peak-hunters/services/mountain.service';
import { balanceBannerBackground, balanceBannerRenderer } from '../src/features/refuge/services/balance-banner.renderer';
import { fetchImage } from '../src/features/user/services/profile-card/engine/remote-image';
import { DEFAULT_STYLE, listThemes, type ProfileTheme } from '../src/features/user/services/profile-card/engine/themes';
import { DEFAULT_CARD_LOOK } from '../src/shared/visual-identity/card-look';
import { ProfileCardService } from '../src/features/user/services/profile-card/profile-card.service';
import { TABS } from '../src/features/user/services/profile-card/tabs';
import type { PeakHuntersData } from '../src/features/user/services/profile-card/tabs/peak-hunters.tab';
import { SAMPLE_SCENARIOS, type SampleScenario } from '../src/features/user/services/profile-card/tabs/samples';

const USAGE = `Rend les images des commandes Discord avec des données fictives, sans bot ni base.

  npm run preview:images -- [options]

  --only me,rang,classement,podium,boutique,solde   familles à rendre (défaut : toutes)
  --scenario standard,long,vide                jeux de données (défaut : les trois)
  --theme classique,2026,sombre                thèmes (id de assets/cards/) ; « sombre » simule un design acheté,
                                               « 2026 » rend aussi les images Rocket League dans l'ancienne DA
  --photos                                     vraies photos Cloudinary pour l'onglet Peak Hunters (réseau)
  --repeat <n>                                 rend chaque image n fois et affiche le temps médian
  --out <dossier>                              défaut : tmp/previews`;

const SCENARIOS = Object.keys(SAMPLE_SCENARIOS) as SampleScenario[];
const FAMILIES = ['me', 'rang', 'classement', 'podium', 'boutique', 'solde'] as const;

function option(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? undefined : process.argv[index + 1];
}

const list = <T extends string>(name: string, all: readonly T[]): T[] => {
  const raw = option(name);
  if (!raw) return [...all];
  const values = raw.split(',').map(v => v.trim()) as T[];
  const unknown = values.filter(v => !all.includes(v));
  if (unknown.length > 0) throw new Error(`--${name} : ${unknown.join(', ')} inconnu (${all.join(', ')})`);
  return values;
};

/** Un design de carte acheté : photo sombre et panneaux foncés, pour vérifier que le texte reste lisible. */
function darkTheme(out: string): ProfileTheme {
  const background = path.join(out, 'theme-sombre.svg');
  writeFileSync(background, `<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="900">
    <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1630"/><stop offset="1" stop-color="#3b2a4f"/></linearGradient></defs>
    <rect width="1500" height="900" fill="url(#sky)"/>
    <path d="M0 900 L260 420 L420 620 L700 240 L980 640 L1160 460 L1500 900 Z" fill="#151c2c"/>
    <path d="M700 240 L780 360 L730 340 L690 390 L640 330 Z" fill="#e8edf5" opacity="0.8"/>
  </svg>`);
  return { id: 'sombre', label: 'Sombre (aperçu)', background, look: '2027', style: { ...DEFAULT_STYLE, panelColor: '#1e2837', panelOpacity: 0.62, blur: 14, accent: '#e8a33d' } };
}

async function withRealPhotos(sample: PeakHuntersData): Promise<PeakHuntersData> {
  MountainService.loadMountains();
  const photoOf = async (label: string) => {
    const mountain = MountainService.getAll().find(m => label.toLowerCase().startsWith(m.mountainLabel.toLowerCase()));
    return mountain ? fetchImage(mountain.image.replace('/upload/', '/upload/c_fill,w_320,h_200,q_auto/')) : null;
  };
  const enrich = (thumbnails: PeakHuntersData['showcase']) => Promise.all(thumbnails.map(async t => ({ ...t, photo: await photoOf(t.label) })));
  return { ...sample, showcase: await enrich(sample.showcase), missing: await enrich(sample.missing) };
}

const RANK_SCENARIOS = {
  rang: { standard: sampleRankCard, long: longRankCard, vide: emptyRankCard },
  classement: { standard: sampleLeaderboard, long: longLeaderboard, vide: emptyLeaderboard },
  podium: { standard: samplePodium, long: longPodium, vide: emptyPodium },
};

const SHOP_SCENARIOS: Record<SampleScenario, () => ShopScenario> = { standard: standardShop, long: longShop, vide: sparseShop };

const BALANCE_SCENARIOS: Record<SampleScenario, number[]> = { standard: [7, 2_450, 99_999], long: [1_234_567, 999_999_999_999], vide: [0] };

/** Sans cache, pour que --repeat mesure le vrai dessin. */
const uncachedBalanceBanner = balanceBannerRenderer(balanceBannerBackground, 0);

const extension = (image: Buffer) => (image[0] === 0xff && image[1] === 0xd8 ? 'jpg' : 'png');

async function main() {
  if (process.argv.includes('--help')) return console.log(USAGE);
  const out = path.resolve(option('out') ?? path.join('tmp', 'previews'));
  const families = list('only', FAMILIES);
  const scenarios = list('scenario', SCENARIOS);
  mkdirSync(out, { recursive: true });
  const themes = list('theme', [...listThemes().map(t => t.id), 'sombre']).map(id => listThemes().find(t => t.id === id) ?? darkTheme(out));

  const repeat = Math.max(1, Number(option('repeat') ?? 1));
  const timed = async (name: string, render: () => Promise<Buffer | Buffer[]>) => {
    const durations: number[] = [];
    let result: Buffer | Buffer[] = [];
    for (let i = 0; i < repeat; i++) {
      const started = performance.now();
      result = await render();
      durations.push(performance.now() - started);
    }
    const ms = Math.round(durations.sort((a, b) => a - b)[Math.floor(durations.length / 2)]);
    const images = Array.isArray(result) ? result : [result];
    images.forEach((image, i) => writeFileSync(path.join(out, `${images.length > 1 ? `${name}-${i + 1}` : name}.${extension(image)}`), image));
    const kb = Math.round(images.reduce((total, png) => total + png.length, 0) / 1024);
    console.log(`${name.padEnd(36)} ${String(ms).padStart(5)} ms ${String(kb).padStart(6)} Ko`);
  };

  for (const scenario of scenarios) {
    if (families.includes('me')) {
      for (const theme of themes) {
        for (const tab of TABS) {
          const sample = SAMPLE_SCENARIOS[scenario][tab.id];
          const data = tab.id === 'peak-hunters' && process.argv.includes('--photos') ? await withRealPhotos(sample as PeakHuntersData) : sample;
          await timed(`me-${tab.id}-${scenario}-${theme.id}`, () => ProfileCardService.draw(tab, data, theme));
        }
      }
    }
    if (families.includes('solde')) {
      for (const money of BALANCE_SCENARIOS[scenario]) await timed(`refuge-solde-${money}`, () => uncachedBalanceBanner(money));
    }
    for (const look of new Set(themes.map(theme => theme.look))) {
      const suffix = look === DEFAULT_CARD_LOOK ? '' : `-${look}`;
      if (families.includes('rang')) await timed(`rl-rang-${scenario}${suffix}`, () => TakumiRankImages.rankCard(RANK_SCENARIOS.rang[scenario](), look));
      if (families.includes('classement')) await timed(`rl-classement-${scenario}${suffix}`, () => TakumiRankImages.leaderboard(RANK_SCENARIOS.classement[scenario](), look));
      if (families.includes('podium')) await timed(`rl-podium-${scenario}${suffix}`, () => TakumiRankImages.podium(RANK_SCENARIOS.podium[scenario](), look));
      if (families.includes('boutique')) {
        const { snapshot, pictures } = SHOP_SCENARIOS[scenario]();
        const renderer = new TakumiShopRenderer({ imagesFor: async lines => lines.map((_, i) => pictures[i] ?? null) });
        await timed(`rl-boutique-${scenario}${suffix}`, () => renderer.render(snapshot, 0, SAMPLE_SHOP_NOW_S, look));
      }
    }
  }
  console.log(`\nAperçus écrits dans ${out}`);
}

main().then(
  () => process.exit(0),
  err => {
    console.error(err);
    process.exit(1);
  },
);
