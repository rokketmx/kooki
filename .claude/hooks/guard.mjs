#!/usr/bin/env node
// PreToolUse guard for kooki (public repo).
// Blocks access to secrets and destructive commands; asks Jaime before risky ones.
// Exit 2 + stderr = block (Claude sees the reason). JSON "ask" = confirmation prompt.

import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
const tool = input.tool_name ?? '';
const args = input.tool_input ?? {};

const deny = (reason) => {
  process.stderr.write(`BLOQUEADO por .claude/hooks/guard.mjs: ${reason}\n`);
  process.exit(2);
};
const ask = (reason) => {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'ask',
      permissionDecisionReason: reason,
    },
  }));
  process.exit(0);
};

const SECRET_FILE = [
  /^\.env(\..+)?$/i,
  /\.(pem|key|p12|pfx|jks|keystore)$/i,
  /^id_(rsa|ed25519|ecdsa)/i,
  /^\.npmrc$/i,
  /^credentials(\.json)?$/i,
  /^service-account.*\.json$/i,
];
const ALLOWED_FILE = [/^\.env\.example$/i];

const isSecretPath = (p) => {
  if (!p) return false;
  const norm = String(p).replace(/\\/g, '/');
  if (/(^|\/)\.(aws|ssh|gnupg)(\/|$)/.test(norm)) return true;
  const name = basename(norm);
  if (ALLOWED_FILE.some((r) => r.test(name))) return false;
  return SECRET_FILE.some((r) => r.test(name));
};

const SECRET_CONTENT = [
  [/AKIA[0-9A-Z]{16}/, 'llave de acceso de AWS'],
  [/-----BEGIN (RSA |EC |OPENSSH |)PRIVATE KEY-----/, 'llave privada'],
  [/aws_secret_access_key\s*[=:]/i, 'secreto de AWS'],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/, 'token de GitHub'],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}/, 'token de Slack'],
];

// ---------- File tools ----------
if (['Read', 'Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Grep', 'Glob'].includes(tool)) {
  const paths = [args.file_path, args.path, args.notebook_path].filter(Boolean);
  if (paths.some(isSecretPath)) {
    deny('ese archivo puede contener secretos. Si necesitas un valor, pídeselo a Jaime o usa .env.example (solo nombres).');
  }
  const envGlob = /\.env(?!\.example)/i;
  if (tool === 'Glob' && envGlob.test(String(args.pattern ?? ''))) {
    deny('no se listan archivos .env.');
  }
  if (tool === 'Grep' && envGlob.test(String(args.glob ?? ''))) {
    deny('no se busca dentro de archivos .env.');
  }
  const content = [args.content, args.new_string, ...(args.edits ?? []).map((e) => e.new_string)]
    .filter((c) => typeof c === 'string')
    .join('\n');
  for (const [re, label] of SECRET_CONTENT) {
    if (re.test(content)) deny(`el texto parece contener un ${label}. Los secretos nunca van al repo.`);
  }
  process.exit(0);
}

// ---------- Bash ----------
if (tool === 'Bash') {
  const cmd = String(args.command ?? '');
  const c = cmd.replace(/\s+/g, ' ');

  // Secrets
  if (/\.env(?!\.example)(\.|\s|$|["'/])/i.test(c)) {
    deny('el comando toca un archivo .env. Jaime maneja los secretos; tú usa .env.example.');
  }
  if (/(^|[;&|]\s*)(printenv|env)(\s*($|[|;&>]))/.test(c) || /\bexport -p\b/.test(c)) {
    deny('no se imprimen variables de entorno (pueden contener secretos).');
  }
  if (/aws configure (export-credentials|get)|aws sts get-session-token|aws amplifygen3 var download|generate-vapid-keys|openssl rand/.test(c)) {
    deny('ese comando expone o genera credenciales o secretos. Lo corre Jaime, no Claude.');
  }
  if (/~\/\.(aws|ssh)|\$HOME\/\.(aws|ssh)|\/\.aws\/|\/\.ssh\//.test(c)) {
    deny('no se leen credenciales locales (~/.aws, ~/.ssh).');
  }

  // Destructive git / filesystem
  if (/git push\b.*(--force\b|--force-with-lease|\s-f\b)/.test(c)) {
    deny('git push --force no está permitido.');
  }
  if (/git (reset --hard|clean -[a-z]*f)/.test(c)) {
    ask('Comando que descarta cambios sin respaldo (git reset --hard / git clean). ¿Confirmas?');
  }
  const rmMatch = c.match(/\brm\s+(-[a-zA-Z]*r[a-zA-Z]*f|-[a-zA-Z]*f[a-zA-Z]*r)\s+(.+)/);
  if (rmMatch) {
    const SAFE = /^(\.\/)?(node_modules|\.next|out|dist|build|coverage|\.turbo|playwright-report|test-results|\.amplify-local)\/?$/;
    const targets = rmMatch[2].split(/[;&|]/)[0].trim().split(/\s+/);
    if (!targets.every((t) => SAFE.test(t))) {
      deny('rm -rf solo se permite en carpetas generadas (node_modules, .next, out, dist, coverage…).');
    }
  }

  // Supply chain
  if (/(curl|wget)[^|]*\|\s*(sudo\s+)?(ba|z)?sh\b/.test(c)) {
    ask('Ejecutar un script descargado de internet. ¿Lo revisaste y confías en la fuente?');
  }

  // AWS / Amplify: production and deletes need Jaime's explicit yes
  if (/aws amplifygen3\b.*\b(delete|remove)\b/.test(c)) {
    ask('Borrado en Amplify (app, backend, env, rama, integración o usuarios). Es irreversible en el plan Basic. ¿Confirmas?');
  }
  if (/aws amplifygen3\b.*(--env\s+production|\bpromote\b|\brollback\b)/.test(c)) {
    ask('Cambio en PRODUCCIÓN de kooki (la URL que ven los jueces). ¿Confirmas?');
  }
  if (/aws amplifygen3\b.*--yes\b/.test(c)) {
    ask('El comando lleva --yes (salta la confirmación del skill aws-amplify). ¿Confirmas?');
  }
  if (/\b(drop\s+(table|schema|column|database)|truncate\s+|delete\s+from\s+\w+\s*;?\s*$)/i.test(c)) {
    ask('SQL destructivo. El plan Basic no restaura backups. ¿Exportaste los datos y confirmas?');
  }
  if (/aws s3(api)?\b.*\b(rm|rb|delete-bucket|delete-object|put-bucket-lifecycle-configuration|put-bucket-policy|put-public-access-block)\b/.test(c)) {
    ask('Cambio o borrado en S3 (fotos de usuarios o políticas del bucket). ¿Confirmas?');
  }
  if (/gh repo (delete|edit\b.*--visibility)/.test(c)) {
    ask('Cambio de visibilidad o borrado del repo. ¿Confirmas?');
  }
  if (/git push\b.*\b(origin\s+)?main\b/.test(c)) {
    ask('Push directo a main (rama protegida). Lo normal es un PR. ¿Confirmas?');
  }
}

process.exit(0);
