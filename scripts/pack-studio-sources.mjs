// Build the source-file snapshot that Munchly Studio's AI workspace reads.
// Vercel bundles server code, so the studio needs its own copy of the source tree.
// The AI has full access, so the snapshot covers the whole project: frontend, backend,
// Insights and config files.
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const base = process.cwd();
const textExt = /\.(ts|tsx|js|jsx|mjs|cjs|css|html|json|md|svg|txt|ya?ml)$/i;
const skipDirs = new Set(['node_modules', 'dist', '.git', 'screens', '.vercel', 'data', 'coverage', '.studio']);
const maxFileBytes = 160_000;
const maxFiles = 900;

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
    const childRel = relDir ? `${relDir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (entry.name.startsWith('.') || skipDirs.has(entry.name)) continue;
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

walk('');

const sorted = Object.fromEntries(Object.keys(files).sort().map((key) => [key, files[key]]));
const outDir = path.join(base, '.studio');
mkdirSync(outDir, { recursive: true });
writeFileSync(path.join(outDir, 'sources.json'), JSON.stringify(sorted));
console.log(`[studio] packed ${Object.keys(sorted).length} source files`);
