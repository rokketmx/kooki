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
| 2026-12-08 | H1a · Registro protegido | El auth administrado no tiene captcha → `disableSignUp` + `createServerAdmin().createUser` desde una ruta con Turnstile; comprobado que `/auth/sign-up/email` responde `EMAIL_PASSWORD_SIGN_UP_DISABLED` | — |
| 2026-12-08 | H1a · Esquema | `local migration create`; el id de usuario es `text` (no `uuid`); grant + RLS + una política por operación con `(select auth.uid())`; `local db lint --level error` sin hallazgos | — |
| 2026-12-08 | H1a · Prueba de RLS | Probar como usuarios por la Data API (A, B y anon), no por SQL: `amplify_admin` se salta RLS. Limpieza con `deleteUser` | — |
| 2026-12-08 | H1a · Sesión en el servidor | `sessionStore: 'cookie'` en el cliente del navegador para que `createServerAuth` lea la sesión en `/api/*`; URL y publishable key inlineadas en `next.config.ts` | — |
| 2026-12-08 | H1a · Migración de cuenta | `app delete` (con confirmación explícita) en la cuenta vieja; en la nueva, un deny de SCP diagnosticado región por región con `app list --region`; `create` + `deploy` en us-east-2 y lectura de `AMPLIFY_BACKEND_URL` con `deployment get --query` para probar el backend desplegado | — |
| 2026-12-09 | H1a · IP del visitante | `deploy` a preview (subida del árbol de trabajo, 29 s) y `logs get -d <id> --filter` para leer un log estructurado de runtime del deployment y medir los saltos de X-Forwarded-For | — |
| 2026-12-09 | H1b · Sesión en `/api/*` | `createServerAuth` con la misma URL del backend que el cliente del navegador (el nombre de la cookie sale de ella), `setCookies` para escribir la sesión extendida en la respuesta, y `createClient(..., { webTokenProvider })` para que la ruta lea y escriba como el usuario, con RLS | — |
| 2026-12-09 | H1b · Deploy con migración | `deploy` a preview desde main: el propio `deploy` aplicó `20261209145958_create_consents` antes del build (1 aplicada, 2 omitidas) y comprobó `/health` y la URL; `app get` para medir BCU-h antes de desplegar | — |
| 2026-12-09 | H1c · Mi memoria | Lectura de la memoria en el navegador por la Data API (RLS) y escritura validada en rutas `/api/*` como el usuario; `deleteUser` del admin del servidor para borrar la cuenta (cascada por FK `on delete cascade`, si no: 409 `USER_HAS_DEPENDENT_ROWS`) | — |
| 2026-12-09 | H1e · Admin | `local migration create` + `local db lint --schema public` (aviso `unindexed_foreign_keys` resuelto con una migración nueva, sin editar la aplicada); función `security definer` con `search_path = ''` y `revoke … from public, anon` para contar sobre filas privadas; `banUser`/`unbanUser`/`listUsers` del admin del servidor | — |
| 2026-12-09 | H2a · Bedrock | `integration connect bedrock --arn <perfil us.amazon.nova-2-lite-v1:0>` para preview y production: rol acotado a ese modelo, sin llaves; `integration get` confirma `BEDROCK_MODEL_ID` y `BEDROCK_REGION` (llegan al siguiente deploy) | — |
| 2026-12-09 | H2b · Fotos en S3 | Con el skill `aws-amplify` (la integración solo registra un bucket existente y pide revisar cifrado y TLS antes): bucket privado creado con el MCP de AWS (bloqueo público, SSE-S3, política `aws:SecureTransport`, lifecycle de 30 días, sin versionado), luego `integration connect s3 --name kooki-photos --id <bucket>` para preview y production; `integration get` confirma `BUCKET_NAME` y `BUCKET_REGION` (llegan al siguiente deploy) | — |
| 2026-12-13 | H3b · Migración y deploy de H1c–H3b | `local migration create` + `local migration apply` + `local db lint --schema public --level error` para `create_interaction_events` (insert solo del servidor, sin grant a `authenticated`); `app get` (BCU-h 0.62) y `var list --all -e preview` (solo nombres) antes del deploy; `npm run build` local; `deploy -e preview` desde la rama, que aplica las 8 migraciones aditivas pendientes antes del build | — |
| 2026-12-13 | H3c · Deploy de "Hazlo más pequeño", modo niebla y reinicio | `app get` (BCU-h 0.70) y `npm run build` local antes de subir; `deploy --app kooki -e preview` desde la rama (0 migraciones nuevas, 11 ya aplicadas; `/health` y la URL en 200); `logs get --deployment-id` para revisar el runtime tras el smoke de `/api/demo/breakdown` con Bedrock | — |
| 2026-12-13 | H3d · Grants de las tablas del servidor | Con el skill `aws-amplify` (`backend-migrations-create`, `backend-auth-grants-rls`: Gen 3 no da grants por defecto a `anon` ni a `authenticated`): `local status` y `local db query` + `db query --env preview --app kooki` sobre `information_schema.role_table_grants`, solo metadatos. Ninguna tabla del servidor tiene grants en local ni en preview, así que no hizo falta la migración `revoke all` planeada | — |
| 2026-12-14 | H3d · Deploy de "Lo que aprendí de ti" y purga diaria | `env list` para tomar la URL de preview (producción aún sin URL) y `var list --all` para confirmar `CRON_TOKEN` como secreto (SENSITIVE) en preview y production, solo nombres; `app get` (BCU-h 0.94) y `npm run build` local; `deploy --app kooki -e preview` desde `main` (0 migraciones nuevas, 11 aplicadas; `/health` y la URL en 200); `logs get --deployment-id` sin errores y con `cron.purged` tras correr `keepalive.yml` a mano | — |
