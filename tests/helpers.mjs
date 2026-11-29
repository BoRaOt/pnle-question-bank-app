// Shared helpers for the checks. Plain Node, no packages.
import { readdirSync, statSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../', import.meta.url));

export function walk(dir = ROOT, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === '.git' || name === 'node_modules') continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

export const rel = (p) => relative(ROOT, p).split(sep).join('/');
export const read = (p) => readFileSync(join(ROOT, p), 'utf8');

// The app's own files (not data from the publish tool, not tests or tools).
export function appFiles() {
  return walk()
    .map(rel)
    .filter((p) => p === 'index.html' || p === 'sw.js' || p === 'manifest.webmanifest' || p.startsWith('app/') || p.startsWith('icons/'));
}
