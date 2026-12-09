# REMOVED — registro de funciones quitadas
> Lo llena `/quitar-funcion`. Sirve para que nadie (ni los jueces) confunda un hueco con un error.

| Fecha | Qué se quitó | Por qué | Qué se borró (código, rutas, i18n, DB, docs) | PR |
|---|---|---|---|---|
| 2026-12-09 | Variables de entorno de topes (`USER_DAILY_TURN_CAP`, `USER_DAILY_PHOTO_CAP`, `GLOBAL_DAILY_TURN_CAP`, `DEMO_SESSION_TURN_CAP`, `DEMO_DAILY_TURN_CAP`) y `intEnv` | Los topes pasan a la tabla `app_settings` (DECISIONS, H2c·3) | `lib/env.ts` (`intEnv`), `.env.example`, ARCHITECTURE §9 y §11, skill `modo-demo`. Las migraciones viejas conservan los nombres en sus comentarios (no se editan). Si alguna estaba definida en Amplify, ya no se lee | H2c·3 |
