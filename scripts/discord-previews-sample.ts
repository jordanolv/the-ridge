import { writeFileSync } from 'fs';
import { buildSamplePreviews, SAMPLE_PATH } from '../src/web/admin/discord-previews/sample';

buildSamplePreviews().then(view => {
  writeFileSync(SAMPLE_PATH, `${JSON.stringify(view, null, 2)}\n`);
  console.log(`${view.previews.length} aperçus écrits dans ${SAMPLE_PATH}`);
});
