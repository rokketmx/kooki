---
name: quitar-funcion
description: Procedimiento para quitar por completo una función, ruta, pantalla o dato de kooki sin dejar restos que parezcan errores. Úsalo cada vez que Jaime decida eliminar algo.
---
# /quitar-funcion <nombre>

Objetivo: que nada en el repo, la UI ni la base de datos haga referencia a lo que se quitó.

1. **Inventario (antes de borrar):** Grep por el nombre, sus sinónimos, su ruta, su clave i18n y su variable. Revisa:
   `app/` (páginas y `api/`) · `components/` · `lib/` · `messages/en.json` y `es.json` · `migrations/` · `public/demo/` (seed y guiones) · tests · `docs/` (SPEC, ARCHITECTURE, README) · `.env.example` · `amplify.jsonc` · prompt de sistema y esquemas de `kooki-memoria` · `public/manifest.webmanifest` (atajos y share target).
   Muéstrale el inventario a Jaime en una lista corta.
2. **Borra código:** archivos, imports, rutas, componentes, tipos, claves i18n, entradas del seed y guiones, pruebas, flags y variables.
3. **Base de datos:** nunca se edita una migración vieja. Si hay tablas o columnas: exporta los datos, pide el "sí" de Jaime (el plan Basic no restaura backups) y crea una migración nueva. Si Jaime no confirma, deja la tabla y anótalo en REMOVED.md como pendiente.
4. **IA:** quita el documento u operación de la lista blanca y del esquema de `apply_turn`, y ajusta el prompt de sistema para que el modelo no lo ofrezca.
5. **Docs:** actualiza SPEC.md y ARCHITECTURE.md (sin dejar "eliminado" en el texto: simplemente ya no existe) y agrega una línea a `docs/devlog/REMOVED.md`.
6. **Comprueba:** `npm run typecheck`, `npm test` y `npx knip`, y un Grep final por el nombre que debe dar 0 resultados fuera de REMOVED.md y DECISIONS.md.
7. Commit: `refactor: remove <nombre>` con la lista de lo borrado en el cuerpo.
