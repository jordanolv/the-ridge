import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { TakumiRankImages } from '../src/features/rocket-league/services/rl-rank.renderer';
import { sampleLeaderboard, samplePodium, sampleRankCard } from '../src/features/rocket-league/testing/rl-rank-samples';

async function main(): Promise<void> {
  const out = process.argv[2] ?? path.join(process.cwd(), 'tmp', 'rl-ranks');
  mkdirSync(out, { recursive: true });
  const images: Record<string, Buffer> = {
    'rl-rank.png': await TakumiRankImages.rankCard(sampleRankCard()),
    'rl-classement.png': await TakumiRankImages.leaderboard(sampleLeaderboard()),
    'rl-podium.png': await TakumiRankImages.podium(samplePodium()),
  };
  for (const [name, png] of Object.entries(images)) writeFileSync(path.join(out, name), png);
  console.log(`Aperçus écrits dans ${out}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
