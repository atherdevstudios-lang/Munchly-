import type { Express, Request, Response } from 'express';
import path from 'node:path';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { getSessionUser } from './auth.js';
import { aiConfigured, generateSiteUI, type AiCatalog } from './ai.js';
import { loadCatalog, readPublished } from './site.js';
import { sanitizeSiteUI, type SiteUI } from '../shared/site.js';

// Munchly Studio "Freebuff" workspace.
// It lets a signed-in editor chat with the AI agent, view project files, run safe
// read-only terminal commands, change the live look/copy, and stage source edits.
// Source edits go live only when the editor commits them to GitHub and Vercel deploys.

const REPO = 'atherdevstudios-lang/Munchly-';
const BRANCH = 'main';

const PROJECT_ROOTS = ['src', 'server', 'shared', 'api', 'public'];
const TOP_FILES = ['index.html', 'package.json', 'tsconfig.json', 'vite.config.ts', 'vercel.json', 'app.yaml'];
const TEXT_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|css|html|json|md|svg|txt|ya?ml)$/i;
const WRITE_ROOTS = ['src/', 'server/', 'shared/'];
const MAX_FILE_BYTES = 160_000;
const MAX_FILES = 700;
const MAX_EDIT_BYTES = 120_000;
const MAX_COMMIT_EDITS = 12;
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', 'screens', '.vercel', 'data', 'coverage']);

export interface ProjectFile {
  path: string;
  size: number;
}

let filesCache: { at: number; files: ProjectFile[] } | null = null;
let packCache: Record<string, string> | null | undefined;

function projectBase(): string {
  return process.cwd();
}

// Vercel bundles only the server code, so the studio reads a source snapshot that
// the build writes to .studio/sources.json and Vercel includes with the function.
function readPack(): Record<string, string> | null {
  if (packCache !== undefined) return packCache;
  const packPath = path.join(projectBase(), '.studio', 'sources.json');
  if (!existsSync(packPath)) {
    packCache = null;
    return null;
  }
  try {
    const parsed = JSON.parse(readFileSync(packPath, 'utf8')) as unknown;
    packCache = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, string>) : null;
  } catch {
    packCache = null;
  }
  return packCache;
}

function deployedPack(): Record<string, string> | null {
  return process.env.VERCEL ? readPack() : null;
}

function walkFiles(relDir: string, out: ProjectFile[]) {
  if (out.length >= MAX_FILES) return;
  let entries;
  try {
    entries = readdirSync(path.join(projectBase(), relDir), { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (out.length >= MAX_FILES) return;
    const childRel = `${relDir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walkFiles(childRel, out);
    } else if (entry.isFile()) {
      if (!TEXT_EXT.test(entry.name)) continue;
      if (entry.name.startsWith('.env') || entry.name.includes('package-lock')) continue;
      let size = 0;
      try {
        size = statSync(path.join(projectBase(), childRel)).size;
      } catch {
        continue;
      }
      if (size > MAX_FILE_BYTES) continue;
      out.push({ path: childRel, size });
    }
  }
}

export function listProjectFiles(): ProjectFile[] {
  const now = Date.now();
  if (filesCache && now - filesCache.at < 20_000) return filesCache.files;
  const out: ProjectFile[] = [];
  const pack = deployedPack();
  if (pack) {
    for (const [filePath, content] of Object.entries(pack)) {
      if (typeof content !== 'string') continue;
      out.push({ path: filePath, size: Buffer.byteLength(content, 'utf8') });
    }
    out.sort((a, b) => a.path.localeCompare(b.path));
    filesCache = { at: now, files: out };
    return out;
  }
  for (const top of TOP_FILES) {
    try {
      const full = path.join(projectBase(), top);
      if (existsSync(full) && statSync(full).isFile()) out.push({ path: top, size: statSync(full).size });
    } catch {
      // Ignore unreadable files.
    }
  }
  for (const root of PROJECT_ROOTS) {
    if (existsSync(path.join(projectBase(), root))) walkFiles(root, out);
  }
  if (existsSync(path.join(projectBase(), 'insights/src'))) walkFiles('insights/src', out);
  out.sort((a, b) => a.path.localeCompare(b.path));
  filesCache = { at: now, files: out };
  return out;
}

function cleanRelPath(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  let rel = input.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
  if (!rel || rel.length > 240 || rel.includes('\0')) return null;
  if (rel.split('/').some((part) => part === '..' || part === '')) return null;
  const parts = rel.split('/');
  if (parts.some((part) => part.startsWith('.') || part === 'node_modules' || part === 'dist')) return null;
  rel = parts.join('/');
  return rel;
}

function findFile(rel: string): ProjectFile | null {
  return listProjectFiles().find((file) => file.path === rel) ?? null;
}

function readProjectText(rel: string): string | null {
  const pack = deployedPack();
  if (pack) return Object.prototype.hasOwnProperty.call(pack, rel) && typeof pack[rel] === 'string' ? pack[rel] : null;
  const file = findFile(rel);
  if (!file) return null;
  try {
    return readFileSync(path.join(projectBase(), rel), 'utf8');
  } catch {
    return null;
  }
}

function canWritePath(rel: string): boolean {
  if (!TEXT_EXT.test(rel)) return false;
  if (!WRITE_ROOTS.some((root) => rel.startsWith(root))) return false;
  if (rel.split('/').some((part) => part.startsWith('.'))) return false;
  const existing = findFile(rel);
  // Existing files must still be text files inside the allowed roots. New files are allowed too.
  return existing ? true : rel.split('/').length >= 2;
}

/* --------------------------------- Terminal --------------------------------- */

function tokenize(line: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  for (const char of line) {
    if (quote) {
      if (char === quote) quote = null;
      else current += char;
      continue;
    }
    if (char === '"' || char === "'") {
      quote = char;
    } else if (/\s/.test(char)) {
      if (current) {
        tokens.push(current);
        current = '';
      }
    } else {
      current += char;
    }
  }
  if (current) tokens.push(current);
  return tokens;
}

function isDirectoryRel(rel: string): boolean {
  if (!rel) return true;
  const pack = deployedPack();
  if (pack) return Object.keys(pack).some((key) => key.startsWith(`${rel}/`));
  try {
    return statSync(path.join(projectBase(), rel)).isDirectory();
  } catch {
    return false;
  }
}

function existsRel(rel: string): boolean {
  if (!rel) return true;
  const pack = deployedPack();
  if (pack) return Object.prototype.hasOwnProperty.call(pack, rel) || isDirectoryRel(rel);
  try {
    statSync(path.join(projectBase(), rel));
    return true;
  } catch {
    return false;
  }
}

function listDirRel(rel: string): string[] | null {
  const pack = deployedPack();
  if (pack) {
    const prefix = rel ? `${rel}/` : '';
    const dirs = new Set<string>();
    const names: string[] = [];
    for (const key of Object.keys(pack)) {
      if (!key.startsWith(prefix)) continue;
      const rest = key.slice(prefix.length);
      if (rest.includes('/')) dirs.add(`${rest.split('/')[0]}/`);
      else names.push(rest);
    }
    return [...Array.from(dirs).sort(), ...names.sort()];
  }
  try {
    return readdirSync(path.join(projectBase(), rel), { withFileTypes: true })
      .filter((entry) => !entry.name.startsWith('.') && !SKIP_DIRS.has(entry.name) && !entry.name.includes('package-lock'))
      .map((entry) => `${entry.name}${entry.isDirectory() ? '/' : ''}`)
      .sort();
  } catch {
    return null;
  }
}

function normalizeCwd(cwdInput: unknown): string {
  const rel = cleanRelPath(typeof cwdInput === 'string' ? cwdInput : '');
  if (!rel) return '';
  const top = rel.split('/')[0];
  if (!PROJECT_ROOTS.includes(top)) return '';
  return isDirectoryRel(rel) ? rel : '';
}

function resolveTarget(cwd: string, arg: string | undefined): { rel: string; full: string } | null {
  const baseParts = cwd ? cwd.split('/') : [];
  const raw = (arg ?? '').trim();
  let parts = raw.startsWith('/') ? [] : [...baseParts];
  for (const piece of raw.split('/')) {
    if (!piece || piece === '.') continue;
    if (piece === '..') {
      if (parts.length === 0) return null;
      parts.pop();
    } else {
      parts.push(piece);
    }
  }
  const rel = parts.join('/');
  if (parts.some((part) => part.startsWith('.') || SKIP_DIRS.has(part))) return null;
  if (rel && !PROJECT_ROOTS.includes(parts[0]) && !TOP_FILES.includes(rel)) return null;
  const full = rel ? path.join(projectBase(), rel) : projectBase();
  if (full !== projectBase() && !full.startsWith(projectBase() + path.sep)) return null;
  return { rel, full };
}

function formatTree(cwd: string, depth: number): string[] {
  const lines: string[] = [cwd ? `${cwd.split('/').pop()}/` : 'munchly/'];
  const walk = (rel: string, indent: string, level: number) => {
    if (level > 2) return;
    const files = listProjectFiles();
    const dirs = new Set<string>();
    const names: string[] = [];
    for (const file of files) {
      if (!file.path.startsWith(rel ? `${rel}/` : '')) continue;
      const rest = rel ? file.path.slice(rel.length + 1) : file.path;
      if (!rest || rest.includes('/')) {
        const dir = rest.split('/')[0];
        if (dir && !dir.includes('.')) dirs.add(dir);
      } else {
        names.push(rest);
      }
    }
    const entries = [
      ...Array.from(dirs)
        .sort()
        .map((dir) => ({ name: `${dir}/`, dir: true })),
      ...names.sort().map((name) => ({ name, dir: false })),
    ];
    for (const entry of entries) {
      lines.push(`${indent}${entry.dir ? '|- ' : '|_ '}${entry.name}`);
      if (entry.dir) walk(rel ? `${rel}/${entry.name.slice(0, -1)}` : entry.name.slice(0, -1), `${indent}   `, level + 1);
    }
  };
  walk(cwd, '', 0);
  return lines;
}

export function runTerminal(
  commandInput: string,
  cwdInput?: string,
): { output: string; cwd: string; error?: boolean } {
  const raw = commandInput.trim();
  const cwd = normalizeCwd(cwdInput);
  if (!raw) return { output: '', cwd };
  const tokens = tokenize(raw);
  const cmd = (tokens[0] || '').toLowerCase();
  const args = tokens.slice(1);
  const isError = { output: '', cwd, error: true as const };
  const fail = (text: string) => ({ ...isError, output: text });

  switch (cmd) {
    case 'help':
      return {
        cwd,
        output: [
          'Freebuff terminal - safe project commands:',
          '  ls [folder]            list files and folders',
          '  cd <folder>            change folder (cd .. goes up)',
          '  pwd                    show current folder',
          '  cat <file>             show a file',
          '  head/tail [-n N] file  show the start or end of a file',
          '  grep [-i] [-n] text [path]  search in files',
          '  find [folder] [name]   find files by name',
          '  tree [folder]          show the folder tree',
          '  wc [-l] <file>         count lines in a file',
          '  echo <text>            print text',
          '  date, whoami           small info commands',
          '  clear                  clear the screen',
          '',
          'Build and run commands run on Vercel after you commit and deploy.',
        ].join('\n'),
      };
    case 'pwd':
      return { output: `/${cwd}`, cwd };
    case 'whoami':
      return { output: 'freebuff', cwd };
    case 'date':
      return { output: new Date().toUTCString(), cwd };
    case 'echo':
      return { output: args.join(' '), cwd };
    case 'clear':
      return { output: '', cwd };
    case 'ls': {
      const target = resolveTarget(cwd, args[0]);
      if (!target || !existsRel(target.rel)) return fail(`ls: cannot open ${args[0] || '.'}`);
      if (!isDirectoryRel(target.rel)) return { output: target.rel, cwd };
      const entries = listDirRel(target.rel);
      if (entries === null) return fail(`ls: cannot open ${args[0] || '.'}`);
      return { output: entries.length ? entries.join('  ') : '(empty)', cwd };
    }
    case 'cd': {
      const target = resolveTarget(cwd, args[0] || '');
      if (!target) return fail(`cd: no such folder: ${args[0] || ''}`);
      if (!isDirectoryRel(target.rel)) return fail(`cd: not a folder: ${args[0] || ''}`);
      return { output: '', cwd: target.rel };
    }
    case 'cat':
    case 'head':
    case 'tail':
    case 'wc': {
      let fileArg = args[0];
      let count: number | null = null;
      if ((cmd === 'head' || cmd === 'tail') && (args[0] === '-n' || args[0]?.startsWith('-'))) {
        count = args[0] === '-n' ? Number(args[1]) : Number(args[0].slice(1));
        fileArg = args[1] === '-n' ? args[2] : args[1];
      }
      let linesOnly = false;
      if (cmd === 'wc' && args[0]?.startsWith('-')) {
        linesOnly = args[0].includes('l');
        fileArg = args[1];
      }
      if (!fileArg) return fail(`${cmd}: missing file name`);
      const target = resolveTarget(cwd, fileArg);
      const content = target ? readProjectText(target.rel) : null;
      if (!target || content === null) return fail(`${cmd}: no such file: ${fileArg}`);
      if (cmd === 'cat') {
        return { output: content.length > 20_000 ? `${content.slice(0, 20_000)}\n... (file is long)` : content, cwd };
      }
      const lines = content.split('\n');
      if (cmd === 'wc') {
        return {
          output: linesOnly ? `${lines.length} ${target.rel}` : `${lines.length} ${content.length} ${target.rel}`,
          cwd,
        };
      }
      const n = Number.isFinite(count) && count && count > 0 ? Math.min(200, Math.floor(count)) : 10;
      const slice = cmd === 'head' ? lines.slice(0, n) : lines.slice(-n);
      return { output: slice.join('\n'), cwd };
    }
    case 'grep': {
      let ignoreCase = false;
      let showLine = false;
      const rest: string[] = [];
      for (const arg of args) {
        if (arg === '-i') ignoreCase = true;
        else if (arg === '-n') showLine = true;
        else if (arg.startsWith('-') && rest.length === 0) continue;
        else rest.push(arg);
      }
      const needle = rest[0];
      if (!needle) return fail('grep: missing search text');
      const target = rest[1] ? resolveTarget(cwd, rest[1]) : null;
      const pool = target && findFile(target.rel) ? [target.rel] : listProjectFiles().map((file) => file.path);
      const hay = ignoreCase ? needle.toLowerCase() : needle;
      const results: string[] = [];
      for (const rel of pool) {
        const content = readProjectText(rel);
        if (content === null) continue;
        const lines = content.split('\n');
        for (let i = 0; i < lines.length; i += 1) {
          const line = ignoreCase ? lines[i].toLowerCase() : lines[i];
          if (!line.includes(hay)) continue;
          results.push(`${rel}${showLine ? `:${i + 1}` : ''}: ${lines[i].trim().slice(0, 160)}`);
          if (results.length >= 60) break;
        }
        if (results.length >= 60) break;
      }
      return { output: results.length ? results.join('\n') : '(no matches)', cwd };
    }
    case 'find': {
      const target = resolveTarget(cwd, args[0]);
      const prefix = target ? target.rel : '';
      const needle = (args[1] || '').toLowerCase();
      const matches = listProjectFiles()
        .filter((file) => (prefix ? file.path === prefix || file.path.startsWith(`${prefix}/`) : true))
        .filter((file) => (needle ? file.path.toLowerCase().includes(needle) : true))
        .map((file) => `/${file.path}`);
      return { output: matches.length ? matches.join('\n') : '(no files)', cwd };
    }
    case 'tree':
    case 'ls-tree': {
      const target = resolveTarget(cwd, args[0]);
      if (!target) return fail('tree: folder not found');
      if (!isDirectoryRel(target.rel)) return fail(`tree: not a folder: ${args[0] || '.'}`);
      return { output: formatTree(target.rel, 0).join('\n'), cwd };
    }
    case 'npm':
    case 'pnpm':
    case 'yarn':
    case 'npx':
    case 'vite':
    case 'tsc':
    case 'node':
      return {
        cwd,
        output:
          'Build and run commands are not available in this sandbox. Commit and deploy to run them on Vercel. Try: ls, cd, cat, grep, find, tree.',
      };
    case 'git':
      return {
        cwd,
        output:
          'Use "Commit & deploy" in the Code tab to push staged changes to main. Vercel then builds and deploys the site.',
      };
    default:
      return fail(`command not found: ${cmd}. Type help for the command list.`);
  }
}

/* ----------------------------------- Agent ----------------------------------- */

interface AgentMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface AgentAction {
  tool: string;
  label: string;
  ok: boolean;
}

interface AgentResult {
  reply: string;
  ui: SiteUI | null;
  edits: Array<{ path: string; content: string }>;
  actions: AgentAction[];
}

type GeminiPart = {
  text?: string;
  functionCall?: { name?: string; args?: Record<string, unknown> };
  thoughtSignature?: string;
  [key: string]: unknown;
};

const TOOL_DECLARATIONS = [
  {
    name: 'list_files',
    description: 'List project files. Optional prefix filters by folder or file path.',
    parameters: { type: 'OBJECT', properties: { prefix: { type: 'STRING' } } },
  },
  {
    name: 'read_file',
    description: 'Read a project file by its path, for example src/pages/Home.tsx.',
    parameters: { type: 'OBJECT', properties: { path: { type: 'STRING' } }, required: ['path'] },
  },
  {
    name: 'search_files',
    description: 'Search text in project files. Returns matching file, line and text.',
    parameters: { type: 'OBJECT', properties: { query: { type: 'STRING' } }, required: ['query'] },
  },
  {
    name: 'run_command',
    description:
      'Run a safe read-only terminal command in the project: ls, cd, pwd, cat, head, tail, wc, grep, find, tree, echo, date, help.',
    parameters: { type: 'OBJECT', properties: { command: { type: 'STRING' } }, required: ['command'] },
  },
  {
    name: 'change_design',
    description:
      'Change the look and visible content of the site: colours, fonts, text, button labels, and restaurant or dish names, prices, descriptions and pictures. It updates the live preview. The user publishes it.',
    parameters: { type: 'OBJECT', properties: { request: { type: 'STRING' } }, required: ['request'] },
  },
  {
    name: 'edit_file',
    description:
      'Stage a source code change by sending the full new content of an existing text file, or of a new file under src/, server/ or shared/. The user commits and deploys staged edits from the Code tab.',
    parameters: {
      type: 'OBJECT',
      properties: {
        path: { type: 'STRING' },
        content: { type: 'STRING' },
        reason: { type: 'STRING' },
      },
      required: ['path', 'content'],
    },
  },
];

function fileListForPrompt(): string {
  const files = listProjectFiles();
  const lines = files.map((file) => file.path);
  if (lines.length > 420) return `${lines.slice(0, 420).join('\n')}\n... (${lines.length - 420} more files)`;
  return lines.join('\n');
}

function buildAgentSystemPrompt(current: SiteUI, catalog: AiCatalog): string {
  const restaurantIds = catalog.restaurants.map((item) => item.id).join(', ');
  return `You are "Freebuff", the coding agent inside Munchly Studio for the Munchly food delivery website. You have the same core tools as Freebuff: chat, read files, edit code, run a terminal, and change the site design.

Project:
- React + Vite frontend in src/ (pages in src/pages, components in src/components, styles in src/styles).
- Express API in server/ and api/ (Vercel serverless). Shared helpers in shared/.
- The site look and visible copy live in a SiteUI config in the database. The user can publish it to the live site on Vercel.

Tools:
- Always use your tools when the user asks about the code or wants a change. Do not ask the user for internal ids, file paths or slot keys. You can find them yourself with the tools.
- Use list_files, read_file, search_files and run_command to inspect the project before you answer questions about the code.
- Use change_design when the user wants a look or copy change, or to edit restaurant and dish names, prices, descriptions and pictures. Pass the user's request in plain words as the request field. It updates the preview at once.
- Use edit_file only for real source code changes. edit_file stages the full new file content. The user then commits and deploys it from the Code tab. Tell the user what you staged.
- Never claim you ran a build or deployed code. Builds run on Vercel after the user commits. Do not say you changed files unless you staged them with edit_file.

Style:
- Use simple English. Short sentences. No jargon.
- You may only stage source files under src/, server/ or shared/.
- Do not ask for secrets or tokens. Do not print tokens.
- When a question needs no change, answer it directly and briefly.
- Keep answers short, clear and practical.

Current SiteUI:
${JSON.stringify(current)}

Restaurant ids: ${restaurantIds}
Dish ids: ${catalog.dishes.map((item) => item.id).join(', ')}

Project files:
${fileListForPrompt()}`;
}

function searchProject(queryInput: string, cwdInput?: string): string {
  const query = queryInput.trim();
  if (!query) return '(empty search)';
  const exact = runTerminal(`grep -i -n ${JSON.stringify(query)}`, cwdInput).output;
  if (exact !== '(no matches)') return exact;
  // If the full phrase has no match, try each meaningful word on its own.
  const words = query
    .split(/[^a-zA-Z0-9_.-]+/)
    .filter((word) => word.length >= 3 && !['and', 'the', 'for', 'not'].includes(word.toLowerCase()));
  if (words.length <= 1) return exact;
  const lines = new Set<string>();
  for (const word of words.slice(0, 5)) {
    const part = runTerminal(`grep -i -n ${JSON.stringify(word)}`, cwdInput).output;
    if (part === '(no matches)') continue;
    for (const line of part.split('\n')) lines.add(line);
    if (lines.size >= 40) break;
  }
  return lines.size ? Array.from(lines).slice(0, 40).join('\n') : exact;
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}\n... (cut off)` : text;
}

async function runAgentTool(
  name: string,
  args: Record<string, unknown>,
  ctx: {
    cwd: string;
    workingUi: SiteUI;
    catalog: AiCatalog;
    edits: Map<string, string>;
    actions: AgentAction[];
  },
): Promise<Record<string, unknown>> {
  const okAction = (label: string, ok = true) => ctx.actions.push({ tool: name, label, ok });

  if (name === 'list_files') {
    const prefix = typeof args.prefix === 'string' ? args.prefix.trim() : '';
    const files = listProjectFiles().filter((file) => (prefix ? file.path.startsWith(prefix) : true));
    okAction(prefix ? `Listed files in ${prefix}` : 'Listed project files');
    return { files: files.slice(0, 300).map((file) => file.path), total: files.length };
  }

  if (name === 'read_file') {
    const rel = cleanRelPath(args.path);
    const content = rel ? readProjectText(rel) : null;
    if (!rel || content === null) {
      okAction(`Could not read ${String(args.path ?? 'file')}`, false);
      return { error: 'File not found. Use list_files to see valid paths.' };
    }
    okAction(`Read ${rel}`);
    return { path: rel, content: truncate(content, 28_000) };
  }

  if (name === 'search_files') {
    const query = typeof args.query === 'string' ? args.query : '';
    const output = searchProject(query, ctx.cwd);
    okAction(`Searched for "${query.slice(0, 40)}"`);
    return { output: truncate(output, 8000) };
  }

  if (name === 'run_command') {
    const command = typeof args.command === 'string' ? args.command.slice(0, 400) : '';
    const result = runTerminal(command, ctx.cwd);
    ctx.cwd = result.cwd;
    okAction(`Ran ${command.slice(0, 60) || 'command'}`, !result.error);
    return { output: truncate(result.output || '(no output)', 12_000), cwd: result.cwd };
  }

  if (name === 'change_design') {
    const request = typeof args.request === 'string' ? args.request.trim().slice(0, 1200) : '';
    if (!request) {
      okAction('Design change had no request', false);
      return { error: 'Describe the design change in the request field.' };
    }
    try {
      const result = await generateSiteUI(request, ctx.workingUi, ctx.catalog);
      ctx.workingUi = result.ui;
      okAction('Updated the site design in the preview');
      return { message: result.message, applied: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The design change failed.';
      okAction('Design change failed', false);
      return { error: message };
    }
  }

  if (name === 'edit_file') {
    const rel = cleanRelPath(args.path);
    const content = typeof args.content === 'string' ? args.content : '';
    if (!rel || !canWritePath(rel)) {
      okAction(`Could not edit ${String(args.path ?? 'file')}`, false);
      return { error: 'You can only edit text files under src/, server/ or shared/.' };
    }
    if (!content.trim()) {
      okAction(`Skipped empty edit for ${rel}`, false);
      return { error: 'The new file content is empty.' };
    }
    if (content.length > MAX_EDIT_BYTES) {
      okAction(`Edit for ${rel} is too large`, false);
      return { error: 'The file content is too large. Keep it under 120000 characters.' };
    }
    ctx.edits.set(rel, content);
    okAction(`Staged code change: ${rel}`);
    return { staged: true, path: rel, bytes: content.length, note: 'The user must commit and deploy it from the Code tab.' };
  }

  okAction(`Unknown tool: ${name}`, false);
  return { error: `Unknown tool: ${name}` };
}

async function callGeminiAgent(
  key: string,
  system: string,
  contents: Array<{ role: string; parts: GeminiPart[] }>,
): Promise<{ parts: GeminiPart[]; raw: unknown }> {
  const model = (process.env.AI_MODEL || 'gemini-2.5-flash').trim();
  let res: globalThis.Response;
  try {
    res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: system }] },
          contents,
          tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
          toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
          generationConfig: { temperature: 0.5, maxOutputTokens: 2048 },
        }),
        signal: AbortSignal.timeout(22_000),
      },
    );
  } catch {
    throw new Error('The Freebuff agent did not answer in time. Please try again.');
  }
  const text = await res.text();
  if (!res.ok) {
    let upstream = `AI request failed (${res.status}).`;
    try {
      const parsed = JSON.parse(text) as { error?: { message?: string } };
      if (parsed.error?.message) upstream = parsed.error.message;
    } catch {
      // Keep the generic message.
    }
    throw new Error(`The Freebuff agent could not answer: ${upstream}`.slice(0, 240));
  }
  const data = JSON.parse(text) as {
    candidates?: Array<{ content?: { parts?: GeminiPart[] }; finishReason?: string }>;
  };
  const parts = data.candidates?.[0]?.content?.parts ?? [];
  return { parts, raw: data };
}

interface OpenAiToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

interface OpenAiMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content?: string | null;
  tool_calls?: OpenAiToolCall[];
  tool_call_id?: string;
}

async function callOpenRouterAgent(
  key: string,
  model: string,
  chat: OpenAiMessage[],
): Promise<{ content: string; toolCalls: OpenAiToolCall[] }> {
  const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      'X-Title': 'Munchly Studio Freebuff',
    },
    body: JSON.stringify({
      model,
      messages: chat,
      tools: TOOL_DECLARATIONS.map((tool) => ({ type: 'function', function: tool })),
      tool_choice: 'auto',
      temperature: 0.5,
      max_tokens: 2048,
    }),
    signal: AbortSignal.timeout(22_000),
  });
  const text = await res.text();
  if (!res.ok) {
    let upstream = `AI request failed (${res.status}).`;
    try {
      const parsed = JSON.parse(text) as { error?: { message?: string } };
      if (parsed.error?.message) upstream = parsed.error.message;
    } catch {
      // Keep the generic message.
    }
    const error = new Error(upstream.slice(0, 220));
    (error as Error & { status?: number }).status = res.status;
    throw error;
  }
  const data = JSON.parse(text) as {
    choices?: Array<{ message?: { content?: string | null; tool_calls?: OpenAiToolCall[] } }>;
  };
  const message = data.choices?.[0]?.message;
  return {
    content: typeof message?.content === 'string' ? message.content.trim() : '',
    toolCalls: Array.isArray(message?.tool_calls) ? message.tool_calls : [],
  };
}

function buildAgentResult(replyText: string, uiChanged: boolean, ctx: {
  workingUi: SiteUI;
  edits: Map<string, string>;
  actions: AgentAction[];
}): AgentResult {
  let reply = replyText;
  if (!reply) {
    const staged = ctx.edits.size;
    if (staged > 0) reply = `I staged ${staged} code change${staged === 1 ? '' : 's'}. Open the Code tab to commit and deploy.`;
    else if (uiChanged) reply = 'I updated the design in the preview. Publish it when you like it.';
    else reply = 'Done.';
  }
  return {
    reply: reply.slice(0, 6000),
    ui: uiChanged ? ctx.workingUi : null,
    edits: Array.from(ctx.edits.entries()).map(([filePath, content]) => ({ path: filePath, content })),
    actions: ctx.actions,
  };
}

async function runAgent(messages: AgentMessage[], uiInput: SiteUI): Promise<AgentResult> {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) throw new Error('Freebuff is not set up yet. Add GEMINI_API_KEY to the server environment.');
  const published = (await readPublished()).ui;
  const catalog = await loadCatalog();
  const workingUi = sanitizeSiteUI(uiInput, published, catalog);
  const system = buildAgentSystemPrompt(workingUi, catalog);
  const ctx = {
    cwd: '',
    workingUi,
    catalog,
    edits: new Map<string, string>(),
    actions: [] as AgentAction[],
  };
  let replyText = '';
  let uiChanged = false;

  if (!key.startsWith('AIza')) {
    // OpenRouter (OpenAI-compatible) agent loop with the same tools.
    const preferred = (process.env.AI_MODEL || '').trim();
    const models = Array.from(
      new Set([preferred, 'google/gemini-2.5-flash-lite', 'google/gemini-3.5-flash'].filter(Boolean)),
    );
    let model = models[0];
    const chat: OpenAiMessage[] = [
      { role: 'system', content: system },
      ...messages.map((message) => ({ role: message.role, content: message.content })),
    ];
    for (let round = 0; round < 5; round += 1) {
      let step: { content: string; toolCalls: OpenAiToolCall[] } | null = null;
      let lastError = '';
      for (const candidate of [model, ...models]) {
        try {
          step = await callOpenRouterAgent(key, candidate, chat);
          model = candidate;
          break;
        } catch (error) {
          const status = (error as Error & { status?: number }).status;
          lastError = error instanceof Error ? error.message : 'The Freebuff agent failed.';
          if (status === 401 || status === 402 || status === 403) {
            throw new Error('The AI key was rejected. Check GEMINI_API_KEY on the server.');
          }
          if (status === 404) continue; // Try the next model.
          throw new Error(`The Freebuff agent could not answer: ${lastError}`.slice(0, 240));
        }
      }
      if (!step) throw new Error(`The Freebuff agent could not answer: ${lastError || 'request failed'}`.slice(0, 240));
      if (step.content) replyText = step.content;
      if (step.toolCalls.length === 0) break;

      chat.push({ role: 'assistant', content: step.content || null, tool_calls: step.toolCalls });
      for (const call of step.toolCalls) {
        const name = call.function?.name || '';
        let args: Record<string, unknown> = {};
        try {
          const parsedArgs = JSON.parse(call.function?.arguments || '{}') as unknown;
          if (parsedArgs && typeof parsedArgs === 'object' && !Array.isArray(parsedArgs)) {
            args = parsedArgs as Record<string, unknown>;
          }
        } catch {
          args = {};
        }
        let result: Record<string, unknown>;
        try {
          const previousUi = ctx.workingUi;
          result = await runAgentTool(name, args, ctx);
          if (ctx.workingUi !== previousUi) uiChanged = true;
        } catch (error) {
          result = { error: error instanceof Error ? error.message : 'Tool failed.' };
        }
        chat.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result).slice(0, 20_000) });
      }
      if (round === 4 && !replyText) {
        replyText = 'I reached the step limit. Tell me to continue, or ask for a smaller change.';
      }
    }
    return buildAgentResult(replyText, uiChanged, ctx);
  }

  const contents: Array<{ role: string; parts: GeminiPart[] }> = messages.map((message) => ({
    role: message.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: message.content }],
  }));

  for (let round = 0; round < 5; round += 1) {
    const { parts } = await callGeminiAgent(key, system, contents);
    const calls = parts.filter((part) => part.functionCall?.name);
    const text = parts
      .filter((part) => typeof part.text === 'string')
      .map((part) => part.text || '')
      .join('')
      .trim();
    if (text) replyText = text;
    if (calls.length === 0) break;

    contents.push({ role: 'model', parts });
    const responseParts: GeminiPart[] = [];
    for (const part of calls) {
      const call = part.functionCall!;
      const args = (call.args ?? {}) as Record<string, unknown>;
      let result: Record<string, unknown>;
      try {
        const previousUi = ctx.workingUi;
        result = await runAgentTool(call.name || '', args, ctx);
        if (ctx.workingUi !== previousUi) uiChanged = true;
      } catch (error) {
        result = { error: error instanceof Error ? error.message : 'Tool failed.' };
      }
      responseParts.push({
        functionResponse: {
          name: call.name || '',
          response: { result },
        },
      });
    }
    // Keep the tool loop going so the model can answer with the new information.
    contents.push({ role: 'user', parts: responseParts });
    if (round === 4 && !replyText) {
      replyText = 'I reached the step limit. Tell me to continue, or ask for a smaller change.';
    }
  }

  return buildAgentResult(replyText, uiChanged, ctx);
}

/* ----------------------------------- GitHub ---------------------------------- */

async function githubFetch(pathName: string, init: RequestInit, token: string): Promise<{ ok: boolean; status: number; data: unknown }> {
  const res = await fetch(`https://api.github.com${pathName}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'Munchly-Studio',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(20_000),
  });
  let data: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  return { ok: res.ok, status: res.status, data };
}

function githubError(data: unknown, fallback: string): string {
  if (data && typeof data === 'object' && 'message' in data) {
    const message = (data as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message.trim().slice(0, 180);
  }
  return fallback;
}

async function commitFilesToGitHub(edits: Array<{ path: string; content: string }>, message: string, token: string) {
  const ref = await githubFetch(`/repos/${REPO}/git/ref/heads/${BRANCH}`, { method: 'GET' }, token);
  if (!ref.ok) throw new Error(`GitHub: ${githubError(ref.data, 'Could not read the main branch.')}`);
  const headSha = (ref.data as { object?: { sha?: string } })?.object?.sha;
  if (!headSha) throw new Error('GitHub: main branch has no head commit.');

  const headCommit = await githubFetch(`/repos/${REPO}/git/commits/${headSha}`, { method: 'GET' }, token);
  if (!headCommit.ok) throw new Error(`GitHub: ${githubError(headCommit.data, 'Could not read the last commit.')}`);
  const baseTree = (headCommit.data as { tree?: { sha?: string } })?.tree?.sha;
  if (!baseTree) throw new Error('GitHub: last commit has no tree.');

  const tree: Array<{ path: string; mode: string; type: string; sha: string }> = [];
  for (const edit of edits) {
    const blob = await githubFetch(`/repos/${REPO}/git/blobs`, {
      method: 'POST',
      body: JSON.stringify({ content: edit.content, encoding: 'utf-8' }),
    }, token);
    if (!blob.ok) throw new Error(`GitHub: ${githubError(blob.data, `Could not save ${edit.path}.`)}`);
    const sha = (blob.data as { sha?: string })?.sha;
    if (!sha) throw new Error(`GitHub: no blob for ${edit.path}.`);
    tree.push({ path: edit.path, mode: '100644', type: 'blob', sha });
  }

  const treeRes = await githubFetch(`/repos/${REPO}/git/trees`, {
    method: 'POST',
    body: JSON.stringify({ base_tree: baseTree, tree }),
  }, token);
  if (!treeRes.ok) throw new Error(`GitHub: ${githubError(treeRes.data, 'Could not build the git tree.')}`);
  const treeSha = (treeRes.data as { sha?: string })?.sha;
  if (!treeSha) throw new Error('GitHub: no tree sha.');

  const commitRes = await githubFetch(`/repos/${REPO}/git/commits`, {
    method: 'POST',
    body: JSON.stringify({
      message,
      tree: treeSha,
      parents: [headSha],
      author: { name: 'Munchly', email: 'munchly@users.noreply.github.com' },
      committer: { name: 'Munchly', email: 'munchly@users.noreply.github.com' },
    }),
  }, token);
  if (!commitRes.ok) throw new Error(`GitHub: ${githubError(commitRes.data, 'Could not create the commit.')}`);
  const newSha = (commitRes.data as { sha?: string })?.sha;
  if (!newSha) throw new Error('GitHub: no commit sha.');

  const update = await githubFetch(`/repos/${REPO}/git/refs/heads/${BRANCH}`, {
    method: 'PATCH',
    body: JSON.stringify({ sha: newSha, force: false }),
  }, token);
  if (!update.ok) throw new Error(`GitHub: ${githubError(update.data, 'Could not update main. Try again.')}`);

  filesCache = null;
  return { sha: newSha, url: `https://github.com/${REPO}/commit/${newSha}` };
}

/* ----------------------------------- Routes ---------------------------------- */

const SIGN_IN = 'Please sign in to use Freebuff.';

export function registerStudioRoutes(app: Express) {
  app.get('/api/studio/files', async (req, res) => {
    const user = await getSessionUser(req);
    if (!user) return res.status(401).json({ error: SIGN_IN });
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ ok: true, files: listProjectFiles() });
  });

  app.get('/api/studio/file', async (req, res) => {
    const user = await getSessionUser(req);
    if (!user) return res.status(401).json({ error: SIGN_IN });
    const rel = cleanRelPath(req.query.path);
    const content = rel ? readProjectText(rel) : null;
    if (!rel || content === null) return res.status(404).json({ error: 'File not found.' });
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ ok: true, path: rel, content });
  });

  app.post('/api/studio/terminal', async (req, res) => {
    const user = await getSessionUser(req);
    if (!user) return res.status(401).json({ error: SIGN_IN });
    const command = typeof req.body?.command === 'string' ? req.body.command.trim().slice(0, 400) : '';
    if (!command) return res.status(400).json({ error: 'Type a command first.' });
    const result = runTerminal(command, req.body?.cwd);
    return res.json({ ok: true, ...result });
  });

  app.post('/api/studio/agent', async (req: Request, res: Response) => {
    const user = await getSessionUser(req);
    if (!user) return res.status(401).json({ error: SIGN_IN });
    if (!aiConfigured()) {
      return res.status(503).json({ error: 'Freebuff is not set up yet. Add GEMINI_API_KEY to the server environment.' });
    }
    const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const messages: AgentMessage[] = [];
    for (const item of rawMessages.slice(-16)) {
      if (!item || typeof item !== 'object') continue;
      const role = (item as { role?: unknown }).role;
      const content = (item as { content?: unknown }).content;
      if ((role === 'user' || role === 'assistant') && typeof content === 'string' && content.trim()) {
        messages.push({ role, content: content.trim().slice(0, 4000) });
      }
    }
    if (messages.length === 0 || messages[messages.length - 1].role !== 'user') {
      return res.status(400).json({ error: 'Type a message for Freebuff first.' });
    }
    const uiInput = (req.body?.ui && typeof req.body.ui === 'object' ? req.body.ui : {}) as SiteUI;
    try {
      const result = await runAgent(messages, uiInput);
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ ok: true, ...result });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Freebuff failed. Please try again.';
      return res.status(502).json({ error: message.slice(0, 260) });
    }
  });

  app.post('/api/studio/commit', async (req, res) => {
    const user = await getSessionUser(req);
    if (!user) return res.status(401).json({ error: SIGN_IN });
    const token = (process.env.GITHUB_TOKEN || '').trim();
    if (!token) {
      return res.status(503).json({
        error:
          'Code deploy is not set up. Add GITHUB_TOKEN in Vercel → Settings → Environment Variables, then redeploy.',
      });
    }
    const rawEdits = Array.isArray(req.body?.edits) ? req.body.edits : [];
    const edits: Array<{ path: string; content: string }> = [];
    for (const item of rawEdits.slice(0, MAX_COMMIT_EDITS + 1)) {
      if (!item || typeof item !== 'object') continue;
      const rel = cleanRelPath((item as { path?: unknown }).path);
      const content = (item as { content?: unknown }).content;
      if (!rel || !canWritePath(rel) || typeof content !== 'string') {
        return res.status(400).json({ error: 'Only text files under src/, server/ or shared/ can be committed.' });
      }
      if (content.length > MAX_EDIT_BYTES) {
        return res.status(400).json({ error: `${rel} is too large to commit (max 120000 characters).` });
      }
      edits.push({ path: rel, content });
    }
    if (edits.length === 0) return res.status(400).json({ error: 'There are no staged code changes.' });
    if (edits.length > MAX_COMMIT_EDITS) {
      return res.status(400).json({ error: `Commit at most ${MAX_COMMIT_EDITS} files at once.` });
    }
    const rawMessage = typeof req.body?.message === 'string' ? req.body.message.trim().replace(/\s+/g, ' ') : '';
    const base = rawMessage ? rawMessage.slice(0, 80) : 'Update site code from Munchly Studio';
    const message = `${base}\n\nEdited in Munchly Studio with Freebuff.`;
    try {
      const result = await commitFilesToGitHub(edits, message, token);
      return res.json({
        ok: true,
        sha: result.sha,
        url: result.url,
        message: `Committed ${edits.length} file${edits.length === 1 ? '' : 's'} to main. Vercel is deploying now.`,
      });
    } catch (error) {
      const text = error instanceof Error ? error.message : 'Could not commit the changes.';
      return res.status(502).json({ error: text.slice(0, 260) });
    }
  });
}
