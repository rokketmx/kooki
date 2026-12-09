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

### Changed
- Revisión del producto: Mi memoria, ¿Por qué?, nutrición sin calorías por defecto, desglose con contexto, push diario (extra) y nuevo pitch.
- Cuentas y admin, onboarding de 6 tarjetas, aprendizaje adaptativo ("Lo que aprendí de ti") y `docs/USER-FLOWS.md`.
- Persona prioritaria Lucía y flujo F5: casa, hijos y escuela.
- Licencia cambiada de MIT a AGPL-3.0-only.
- ARCHITECTURE: ids de usuario `text`, bloqueo con `banUser` (sin `account_flags`), `user_quota` pasa a H2.

### Fixed
- Tope de registros por IP: usa la dirección del visitante (entrada `len − 4` de X-Forwarded-For) y no la salida de Amplify que todos comparten.
