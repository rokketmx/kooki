# Evidencia: Agent Toolkit for AWS + skill aws-amplify

> Requisito del concurso. Agrega una línea cada vez que el skill intervenga en el build. Las capturas van en `docs/assets/` (sin IDs de cuenta, ARNs completos, correos ni llaves visibles).

## Instalación
- Fecha: 2026-12-08
- Comando: `aws agent-toolkit add-skill --skill-name aws-amplify` (o `aws configure agent-toolkit`)
- Versión del AWS CLI (`aws --version`): 2.43.5 (la 2.37.10 no tenía `amplifygen3`: el skill indica actualizar la CLI cuando responde `invalid choice`)
- Ruta del skill instalado: `~/.claude/skills/aws-amplify/` (`SKILL.md` + `references/`)
- ¿Cubre Gen 3 (`amplifygen3`, `amplify.jsonc`)? (sí/no): sí (Gen 3 por defecto, Gen 2 aparte)

## Uso durante el build
| Fecha | Tarea | Qué aportó el skill | Captura |
|---|---|---|---|
| 2026-12-08 | H0 · CLI sin `amplifygen3` | Diagnóstico: `invalid choice` = CLI más vieja que el comando → actualizar a la última versión | — |
| 2026-12-08 | H0 · Arranque | Secuencia `app list` → `local init --type fullstack` → `create` → `deploy` (preview por defecto, producción solo con "sí") | — |
| 2026-12-08 | H0 · Next.js | El adaptador `npx @aws-amplifygen3/adapter-nextjs` es el build (Next ≥ 16.2, salida `.amplify`); `--no-cache-components` para que las páginas sigan estáticas | — |
| 2026-12-08 | H0 · `/api/health` | Postgres desde el servidor con `@aws-amplifygen3/db-js` (`pgConfig()` + `pg`): relay con token de AWS, sin `DATABASE_URL` | — |
| 2026-12-08 | H0 · Presupuesto | `backend.database.maxBackendCapacityUnits: 1` en `amplify.jsonc`; `app get` muestra BCU-h y `Last used` | — |
| 2026-12-08 | H0 · Keep-alive | Regla de pausa: "ninguna rama usada en 7 días" pausa todo el backend; `backend resume` lo trae de vuelta | — |
