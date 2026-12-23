import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const repoRoot = path.resolve(__dirname, '../..');

function buildCompilerOptions(): ts.CompilerOptions {
  const configPath = path.join(repoRoot, 'tsconfig.json');
  const { config } = ts.readConfigFile(configPath, ts.sys.readFile);
  return ts.parseJsonConfigFileContent(config, ts.sys, repoRoot).options;
}

function findModelFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return findModelFiles(full);
    return entry.name.endsWith('.model.ts') ? [full] : [];
  });
}

function loadAsBuilt(file: string, options: ts.CompilerOptions): void {
  const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: options, fileName: file });
  const mod = new Module(file, module);
  mod.filename = file;
  mod.paths = (Module as unknown as { _nodeModulePaths(dir: string): string[] })._nodeModulePaths(path.dirname(file));
  (mod as unknown as { _compile(code: string, filename: string): void })._compile(outputText, file);
}

test('chaque modèle se charge une fois compilé par tsc (métadonnées de décorateurs)', () => {
  const options = buildCompilerOptions();
  assert.equal(options.emitDecoratorMetadata, true);

  const files = findModelFiles(path.join(repoRoot, 'src'));
  assert.ok(files.length > 0);

  const failures = files.flatMap((file) => {
    try {
      loadAsBuilt(file, options);
      return [];
    } catch (error) {
      return [`${path.relative(repoRoot, file)} : ${(error as Error).message}`];
    }
  });
  assert.deepEqual(failures, []);
});
