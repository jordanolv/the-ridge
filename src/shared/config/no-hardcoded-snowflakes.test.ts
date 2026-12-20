import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const ROOT = path.resolve(__dirname, '../../..');
const SCAN_ROOTS = ['src', path.join('activity', 'src')];
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.json', '.html']);
const EXCLUDED_DIRS = new Set(['testing', 'node_modules', 'dist']);
const EXCLUDED_FILE = /(\.(test|spec)\.(ts|tsx|js|mjs)|(^|[-.])samples?\.(ts|tsx|js|json))$/;
const SNOWFLAKE_PATTERN = /\b\d{17,20}\b/g;

function walk(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!EXCLUDED_DIRS.has(entry.name)) walk(full, out);
      continue;
    }
    if (!SOURCE_EXTENSIONS.has(path.extname(entry.name))) continue;
    if (EXCLUDED_FILE.test(entry.name)) continue;
    out.push(full);
  }
  return out;
}

test('aucun identifiant Discord (snowflake 17-20 chiffres) codé en dur dans src/ ou activity/src/', () => {
  const violations: string[] = [];

  for (const scanRoot of SCAN_ROOTS) {
    for (const file of walk(path.join(ROOT, scanRoot))) {
      const relative = path.relative(ROOT, file);
      const lines = fs.readFileSync(file, 'utf-8').split('\n');
      lines.forEach((line, index) => {
        const matches = line.match(SNOWFLAKE_PATTERN);
        if (matches) {
          violations.push(`${relative}:${index + 1} (${matches.join(', ')})`);
        }
      });
    }
  }

  assert.deepEqual(violations, [], `Snowflakes Discord codés en dur détectés :\n${violations.join('\n')}`);
});
