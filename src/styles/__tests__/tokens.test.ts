// @ts-expect-error -- @types/node is not installed in tsconfig; vitest runs in Node
import fs from 'node:fs';
// @ts-expect-error -- @types/node is not installed in tsconfig; vitest runs in Node
import path from 'node:path';
// @ts-expect-error -- @types/node is not installed in tsconfig; vitest runs in Node
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const TOKENS_PATH = path.join(ROOT_DIR, 'src/styles/tokens.css');
const STUDIO_CSS_PATH = path.join(ROOT_DIR, 'src/styles/studio.css');
const SOUND_CATALOG_PATH = path.join(ROOT_DIR, 'src/data/soundCatalog.ts');
const COMPONENTS_DIR = path.join(ROOT_DIR, 'src/components');

const HEX_LITERAL_RE = /#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})(?![0-9a-fA-F_-])/g;
const RGB_LITERAL_RE = /\brgba?\s*\(/gi;
const HSL_LITERAL_RE = /\bhsla?\s*\(/gi;
const VAR_USE_RE = /var\(\s*(--[a-zA-Z0-9_-]+)/g;
const VAR_DECL_RE = /(--[a-zA-Z0-9_-]+)\s*:/g;

const DYNAMIC_RUNTIME_VARS = new Set(['--frame-color', '--pad-accent', '--snapshot-color']);

function collectTsxFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsxFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.tsx')) {
      files.push(fullPath);
    }
  }
  return files;
}

function findColorLiterals(content: string): string[] {
  const hexMatches = content.match(HEX_LITERAL_RE) ?? [];
  const rgbMatches = content.match(RGB_LITERAL_RE) ?? [];
  const hslMatches = content.match(HSL_LITERAL_RE) ?? [];
  return [...hexMatches, ...rgbMatches, ...hslMatches];
}

function extractDeclaredTokens(tokensCss: string): Set<string> {
  const declared = new Set<string>();
  for (const match of tokensCss.matchAll(VAR_DECL_RE)) {
    declared.add(match[1]);
  }
  return declared;
}

function extractUsedTokens(content: string): string[] {
  const used: string[] = [];
  for (const match of content.matchAll(VAR_USE_RE)) {
    used.push(match[1]);
  }
  return used;
}

describe('CSS design tokens', () => {
  const tokensCss = fs.readFileSync(TOKENS_PATH, 'utf8');
  const studioCss = fs.readFileSync(STUDIO_CSS_PATH, 'utf8');
  const soundCatalog = fs.readFileSync(SOUND_CATALOG_PATH, 'utf8');
  const componentFiles = collectTsxFiles(COMPONENTS_DIR);

  it('studio.css contains zero #hex, rgb(, rgba(, hsl(, or hsla( literals', () => {
    expect(findColorLiterals(studioCss)).toEqual([]);
  });

  it('soundCatalog.ts contains zero #hex, rgb(, rgba(, hsl(, or hsla( literals', () => {
    expect(findColorLiterals(soundCatalog)).toEqual([]);
  });

  it('all .tsx files under src/components/ contain zero #hex, rgb(, rgba(, hsl(, or hsla( literals', () => {
    expect(componentFiles.length).toBeGreaterThan(0);
    const violations = componentFiles
      .map((filePath) => ({
        file: path.relative(ROOT_DIR, filePath),
        matches: findColorLiterals(fs.readFileSync(filePath, 'utf8')),
      }))
      .filter((entry) => entry.matches.length > 0);

    expect(violations).toEqual([]);
  });

  it('every var(--foo) used in studio.css, soundCatalog.ts, and components is declared in tokens.css', () => {
    const declared = extractDeclaredTokens(tokensCss);
    const filesToCheck = [STUDIO_CSS_PATH, SOUND_CATALOG_PATH, ...componentFiles];
    const missing: Array<{ file: string; token: string }> = [];

    for (const filePath of filesToCheck) {
      const content = fs.readFileSync(filePath, 'utf8');
      for (const token of extractUsedTokens(content)) {
        if (!DYNAMIC_RUNTIME_VARS.has(token) && !declared.has(token)) {
          missing.push({
            file: path.relative(ROOT_DIR, filePath),
            token,
          });
        }
      }
    }

    expect(missing).toEqual([]);
  });
});
