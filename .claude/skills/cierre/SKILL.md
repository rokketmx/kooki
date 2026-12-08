---
name: cierre
description: Cierra una sesión de trabajo de kooki actualizando el devlog (STATUS, CHANGELOG, DECISIONS, BLOCKED). Úsalo al terminar cada sesión o hito.
---
# /cierre

Escribe con lo que ya sabes de esta sesión. No releas archivos de código para esto.

1. **STATUS.md** *(solo local)* (≤ 50 líneas, reescríbelo completo): hito actual, URL, último deploy, uso del plan si lo mediste, `Siguiente paso` (máx. 3 líneas, la primera ejecutable al abrir la siguiente sesión), `Hecho` (solo el hito actual), `En curso`.
2. **CHANGELOG.md:** agrega en `[Unreleased]` lo que cambió para el usuario o el repo (Added, Changed, Removed, Fixed). Una línea por cambio.
3. **DECISIONS.md:** solo si se decidió algo que cambie la arquitectura, el alcance o un riesgo. Formato: fecha · decisión · motivo · descartado.
4. **BLOCKED.md** *(solo local)*: agrega lo que espera a Jaime o a un tercero y quita lo resuelto.
5. Si el hito terminó: sugiere a Jaime correr `seguridad` y `limpieza`, hacer commit (`docs: devlog`) y luego `/clear`.

Salida: 3 líneas como máximo con lo que actualizaste.
