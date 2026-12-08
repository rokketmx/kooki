#!/usr/bin/env node
// SessionStart: injects STATUS.md and git state so Claude doesn't spend tool calls reading them.
import { readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join } from 'node:path';

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const statusPath = join(root, 'docs/devlog/STATUS.md');
const run = (cmd) => {
  try {
    return execSync(cmd, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
};

const out = [];
if (existsSync(statusPath)) {
  const lines = readFileSync(statusPath, 'utf8').split('\n').slice(0, 50);
  out.push('=== docs/devlog/STATUS.md (ya leído, no lo abras de nuevo) ===', ...lines);
}
const branch = run('git rev-parse --abbrev-ref HEAD');
if (branch) {
  const changes = run('git status --short').split('\n').filter(Boolean);
  out.push('', `=== git: rama ${branch} · ${changes.length} archivo(s) con cambios ===`, ...changes.slice(0, 15));
  if (changes.length > 15) out.push(`… y ${changes.length - 15} más`);
}
process.stdout.write(out.join('\n') + '\n');
