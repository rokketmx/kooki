---
name: verify
description: Verificación previa a cada commit de kooki (typecheck, lint, tests, knip, gitleaks y reglas de limpieza). Claude Code la corre antes de cada commit.
---
# /verify — antes de cada commit

Ejecuta en orden y **detente en la primera falla**. Reporta solo lo que falló.

1. **Nada sensible en staging:**
   `git diff --cached --name-only` → si aparece `.env` (salvo `.env.example`), `*.pem`, `*.key`, `amplify_outputs*`, `.amplify*` o un doc solo local (`docs/SETUP.md`, `docs/HACKATHON.md`, `docs/devlog/STATUS.md`, `docs/devlog/BLOCKED.md`, `.claude/skills/aws-amplify/`): aborta y quítalo con `git restore --staged <archivo>`.
2. **Secretos:** `gitleaks git --pre-commit --staged --redact --no-banner`
3. **Tipos y estilo:** `npm run typecheck` · `npm run lint`
4. **Pruebas:** `npm test` (si fallan más de 3, delega al subagente `tester`)
5. **Limpieza:** `npx knip --reporter compact` y en los archivos en staging: sin `console.log`, `debugger`, `TODO` sin issue ni código comentado.
6. **Registro:** si el commit quita una función, `docs/devlog/REMOVED.md` tiene su línea.

Antes de que exista `package.json` (H0 temprano), corre solo los pasos 1, 2 y 6.

Salida: `verify OK` o `verify FALLA en <paso>: <motivo en 1 línea>`.
Commits en Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`).
