// Build the source-file snapshot that Munchly Studio's Freebuff workspace reads.
// Vercel bundles server code, so the studio needs its own copy of the source tree.
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const base = process.cwd();
const roots = ['src', 'server', 'shared', 'api', 'public', 'insights/src'];
const topFiles = ['index.html', 'package.json', 'tsconfig.json', 'vite.config.ts', 'vercel.json', 'app.yaml'];
const textExt = /\.(ts|tsx|js|jsx|mjs|cjs|css|html|json|md|svg|txt|ya?ml)$/i;
const skipDirs = new Set(['node_modules', 'dist', '.git', 'screens', '.vercel', 'data', 'coverage']);
const maxFileBytes = 160_000;
const maxFiles = 700;

const files = {};

function walk(relDir) {
  if (Object.keys(files).length >= maxFiles) return;
  let entries;
  try {
    entries = readdirSync(path.join(base, relDir), { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (Object.keys(files).length >= maxFiles) return;
    const childRel = `${relDir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (skipDirs.has(entry.name)) continue;
      walk(childRel);
    } else if (entry.isFile()) {
      if (!textExt.test(entry.name)) continue;
      if (entry.name.startsWith('.env') || entry.name.includes('package-lock')) continue;
      const full = path.join(base, childRel);
      if (statSync(full).size > maxFileBytes) continue;
      files[childRel] = readFileSync(full, 'utf8');
    }
  }
}

for (const top of topFiles) {
  const full = path.join(base, top);
  if (existsSync(full) && statSync(full).isFile()) files[top] = readFileSync(full, 'utf8');
}
for (const root of roots) {
  if (existsSync(path.join(base, root))) walk(root);
}

const sorted = Object.fromEntries(Object.keys(files).sort().map((key) => [key, files[key]]));
const outDir = path.join(base, '.studio');
mkdirSync(outDir, { recursive: true });
writeFileSync(path.join(outDir, 'sources.json'), JSON.stringify(sorted));
console.log(`[studio] packed ${Object.keys(sorted).length} source files`);
