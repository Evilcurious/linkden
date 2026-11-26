/**
 * Keeps one source of truth for the autofill engine.
 * Extracts FILLER_SOURCE from src/lib/autofill.ts and emits extension/filler.js.
 * Run: npm run build:extension
 *
 * Runs on postinstall, so it must be a no-op (not a failure) when the source tree
 * isn't present — e.g. the dependency-only stage of the Docker build.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';

const srcUrl = new URL('../src/lib/autofill.ts', import.meta.url);
if (!existsSync(srcUrl)) {
  console.log('build-extension: src/lib/autofill.ts not present — skipping (dependency-only install).');
  process.exit(0);
}

const ts = readFileSync(srcUrl, 'utf8');
const match = ts.match(/export const FILLER_SOURCE = String\.raw`([\s\S]*?)\n`;/);
if (!match) {
  console.error('build-extension: could not find FILLER_SOURCE in src/lib/autofill.ts');
  process.exit(1);
}

mkdirSync(new URL('../extension/', import.meta.url), { recursive: true });
const banner = `/* Jober Autofill engine — GENERATED FILE, DO NOT EDIT.
   Source of truth: src/lib/autofill.ts (FILLER_SOURCE).
   Regenerate with: npm run build:extension */\n`;
const body = `window.__joberFiller = ${match[1].trim()};\n`;
writeFileSync(new URL('../extension/filler.js', import.meta.url), banner + body);
console.log(`extension/filler.js written (${body.length} bytes)`);
