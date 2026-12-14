# REMOVED — registro de funciones quitadas
> Lo llena `/quitar-funcion`. Sirve para que nadie (ni los jueces) confunda un hueco con un error.

| Fecha | Qué se quitó | Por qué | Qué se borró (código, rutas, i18n, DB, docs) | PR |
|---|---|---|---|---|
| 2026-12-09 | Variables de entorno de topes (`USER_DAILY_TURN_CAP`, `USER_DAILY_PHOTO_CAP`, `GLOBAL_DAILY_TURN_CAP`, `DEMO_SESSION_TURN_CAP`, `DEMO_DAILY_TURN_CAP`) y `intEnv` | Los topes pasan a la tabla `app_settings` (DECISIONS, H2c·3) | `lib/env.ts` (`intEnv`), `.env.example`, ARCHITECTURE §9 y §11, skill `modo-demo`. Las migraciones viejas conservan los nombres en sus comentarios (no se editan). Si alguna estaba definida en Amplify, ya no se lee | H2c·3 |
| 2026-12-13 | Paso "Send daily push" del workflow `keepalive.yml` | Llamaba a `/api/push/daily`, que todavía no existe (push es H3f): al crear `CRON_TOKEN` para la purga diaria, el job habría fallado cada día con 404 | El paso del workflow y su línea en el comentario de cabecera. Volvió con la ruta en H3e+f (13 dic) | H3d |
| 2026-12-13 | Variable `NEXT_PUBLIC_APP_URL` | Ningún código la usaba | Su línea en `.env.example` y en la tabla de variables de `docs/ARCHITECTURE.md` | #27 |
| 2026-12-14 | Paso "Send the daily card" del workflow `keepalive.yml` | GitHub corre sus cron de 15 a 17 h tarde: el push habría llegado de noche. Ahora lo manda EventBridge (`scripts/schedule-push.sh`) | El paso del workflow y su línea en el comentario de cabecera. `/api/push/daily` sigue | #33 |
