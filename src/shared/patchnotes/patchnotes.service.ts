import * as fs from 'fs/promises';
import * as path from 'path';

export type PatchSectionType = 'new' | 'update' | 'fix';

export interface PatchBlock {
  title: string;
  items: string[];
}

export interface PatchSection {
  type: PatchSectionType;
  blocks: PatchBlock[];
}

export interface Patchnote {
  version: string;
  timestamp: number;
  sections: PatchSection[];
}

export function patchnotesPaths(rootDir = process.cwd()): [string, string] {
  return [
    path.resolve(rootDir, 'src', 'features', 'admin', 'data', 'patchnotes.json'),
    path.resolve(rootDir, 'dist', 'features', 'admin', 'data', 'patchnotes.json'),
  ];
}

export async function loadPatchnotes(rootDir = process.cwd()): Promise<Patchnote[]> {
  const [srcPath, distPath] = patchnotesPaths(rootDir);
  try {
    return JSON.parse(await fs.readFile(srcPath, 'utf-8')) as Patchnote[];
  } catch {
    return JSON.parse(await fs.readFile(distPath, 'utf-8')) as Patchnote[];
  }
}
