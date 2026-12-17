---
name: deploy
description: Despliegue seguro de kooki en Amplify Gen 3 cuidando el presupuesto de cómputo del plan Basic. Úsalo para cualquier deploy a preview o a producción.
---
# /deploy [preview|production]

Cada build consume del tope mensual de 5 vCPU-h (compartido con el SSR). Si se agota, se bloquean los builds y el SSR hasta el mes siguiente.

1. **¿Vale la pena?** Agrupa cambios. Máximo 2 deploys al día. Durante la evaluación (desde el 13 ene), solo correcciones.
2. `/verify` en verde y rama actualizada.
   - **Prueba de uso:** si el deploy cambia algo que la persona ve, el subagente `prueba-tdah` recorre en local cada flujo tocado y debe responder **APROBADO** antes de subir. Con NO APROBADO, se corrige primero. Con NO PROBADO, se arregla el entorno y se vuelve a correr. Cambios sin UI (docs, backend sin pantalla) se saltan este paso y lo dicen.
3. **Presupuesto:** `aws amplifygen3 app get --app kooki` → si el cómputo usado pasa del 60 %, avisa a Jaime antes de seguir.
4. **Usa el skill `aws-amplify` del Agent Toolkit** para el comando exacto de deploy (por defecto va a `preview`). Anota el uso en `docs/evidence/AGENT-TOOLKIT.md`.
5. **Revisa preview:** `/api/health` da 200, la home carga, el demo corre los 4 flujos y `aws amplifygen3 logs get --env preview --deployment-id <id>` no muestra errores.
6. **Producción:** pide el "sí" explícito de Jaime y dile el veredicto de `prueba-tdah`. Promueve o despliega con el comando que indique el skill; no agregues `--yes` por tu cuenta.
7. **Si algo sale mal en producción:** rollback con el skill (solo mueve un puntero). Las migraciones no se revierten: corrige hacia adelante.
8. Actualiza `docs/devlog/STATUS.md` *(solo local)*: URL, fecha del último deploy y uso del plan.
