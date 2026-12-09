# CHANGELOG — kooki
> Formato Keep a Changelog. Lo actualiza `/cierre`.

## [Unreleased]
### Added
- Kit del arquitecto: CLAUDE.md, docs, agentes, skills, hooks, CI y keep-alive.
- App Next.js 16.5 en Amplify Gen 3 (preview) con home estática y link "Source code" en el pie.
- `GET /api/health`: `select 1` a Postgres por `@aws-amplifygen3/db-js` (200/503).
- `amplify.jsonc` fullstack (1 BCU), `lib/log.ts`, vitest y knip.
- H1a: registro protegido (`POST /api/auth/sign-up` con Turnstile y tope por IP; registro del backend cerrado), inicio y cierre de sesión.
- H1a: migraciones `memory_docs` (RLS) y `signup_attempts`; suite de RLS (`npm run test:rls`) y e2e con Playwright (`npm run test:e2e`, flujo A2b de Lucía).
- H1a: i18n en/es static-first con next-intl (`app/[locale]`), headers de seguridad básicos.
- H1b: onboarding de 6 tarjetas (`/app/onboarding`); B2 (18+) y B6 (consentimiento) obligatorias; `/app` saluda por nombre y reintenta si falla la red.
- H1b: `POST /api/onboarding` (JSON same-origin, ≤ 2 KB, zod estricto); escribe `profile_rules` como el usuario con versión (`lib/memory/write.ts`).
- H1b: tabla `consents` (solo lectura para el dueño; la escribe el servidor con `now()`); se vuelve a pedir si cambia `PRIVACY_VERSION`.
- H1b: `lib/auth/server.ts` (`createServerAuth` + Data API con el JWT del usuario, sin `service_role`).
- H1b: aviso `/privacy` en/es (`2026-12-v1`, borrador en revisión legal, contacto hola@axxis4.dev) y link en el pie.
- H1b: pruebas de schema, escritura y ruta; RLS de `consents`; e2e A2b + B de Lucía.
- H1c: Mi memoria (`/app/memory`): ver cada doc, corregir textos, borrar con segundo toque, ver JSON y exportar (`GET /api/export`, docs + consentimiento).
- H1c: Ajustes (`/app/settings`): cambiar las respuestas del onboarding y borrar la cuenta escribiendo BORRAR/DELETE (`DELETE /api/account`, cascada).
- H1c: `PATCH|DELETE /api/memory/:doc/:id` y `PATCH /api/memory/profile_rules`; esquemas zod estrictos de los 9 docs (`DOC_SCHEMAS`) y campos editables (`EDITABLE`).
- H1c: `lib/http/json-request.ts` (same-origin JSON, tope en bytes, sesión, respuesta de escritura); e2e F de Lucía; prueba RLS del camino de escritura.
- H1d: demo de Alex en `/demo` sin backend (IndexedDB, seed es/en con fechas relativas, re-siembra diaria, "Empezar de nuevo"); "Probar la demo" en la landing; e2e A2a con el backend cortado.
- H1e: panel `/admin` (solo conteos por `admin_metrics()`, buscar por correo, bloquear, desbloquear y borrar con auditoría previa en `admin_audit`); migraciones `app_admins` y `admin_audit`; RLS, unitarias y e2e H.
- H2a: `POST /api/turn`: captura de texto → Bedrock (Nova 2 Lite, herramienta `apply_turn` forzada) → memoria → respuesta; si el modelo falla, la captura se estaciona en `parking_lot`.
- H2a: caja de captura y Now Card en `/app` (1 acción, 1 pregunta) con "¿Por qué me preguntas esto?" armado desde la evidencia, en/es.
- H2a: pistas proactivas en código (`restock`, `followup_due`, `meal_gap`, `idea_review`, `chore_due`) con `evidence`; `lib/time`, `lib/cycles`, `lib/schedule`.
- H2a: `lib/memory/apply.ts`: salida del modelo validada por operación (lista blanca, ≤ 8 updates, ≤ 2 archive, solo apodos en `family`).
- H2a: migración `user_quota` (RLS sin grants) y tope diario por cuenta (`USER_DAILY_TURN_CAP`, fecha UTC); integración Bedrock `kooki-ai`.
- H2a: pruebas unitarias del orquestador y de Bedrock simulado, RLS de `user_quota` y e2e C (captura con el modelo caído).

### Changed
- Revisión del producto: Mi memoria, ¿Por qué?, nutrición sin calorías por defecto, desglose con contexto, push diario (extra) y nuevo pitch.
- Cuentas y admin, onboarding de 6 tarjetas, aprendizaje adaptativo ("Lo que aprendí de ti") y `docs/USER-FLOWS.md`.
- Persona prioritaria Lucía y flujo F5: casa, hijos y escuela.
- Licencia cambiada de MIT a AGPL-3.0-only.
- ARCHITECTURE: ids de usuario `text`, bloqueo con `banUser` (sin `account_flags`), `user_quota` pasa a H2.
- Esquema `profile_rules`: `focus` con las 6 opciones de B3; los consentimientos salen del documento y van a `consents`.
- `writeDoc` acepta cualquier doc y reporta `missing`/`invalid`; `/api/onboarding` usa los helpers compartidos.
- Landing: "Probar la demo" es el botón principal; "Iniciar sesión" pasa a enlace.
- Playwright corre con 2 workers (el auth local responde 502 con más inicios de sesión en paralelo).

### Fixed
- Tope de registros por IP: usa la dirección del visitante (entrada `len − 4` de X-Forwarded-For) y no la salida de Amplify que todos comparten.
- Cierre de H1: `POST /api/auth/sign-up` exige JSON same-origin con tope de tamaño; los logs de errores guardan solo nombre y código; el consentimiento no se vuelve a sellar si la versión no cambió.
