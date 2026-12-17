# CLAUDE.md — kooki

> Arquitecto del proyecto. Se carga en cada sesión, así que es corto a propósito: el detalle vive en `docs/` y se abre solo cuando la tarea lo pide (§9).
> Dueño: Jaime (Querétaro, MX). Repo **público** (licencia **AGPL-3.0-only**; Jaime es el único titular). Hackathon AWS *Amplify your Ideas* · categoría `#daily-life-enhancement`.
> v1 · 8 dic 2026 · **Entrega: 13 ene 2027** · congelar código: 10 ene (ver `docs/HACKATHON.md`, solo local).

## 0. Ritual de sesión (ahorra tokens)

1. El hook de inicio ya te inyecta `docs/devlog/STATUS.md` (solo local) y `git status`. **No los vuelvas a leer.**
2. **Plan mode primero.** Plan corto (≤ 15 líneas) → Jaime aprueba → código. Un hito a la vez.
3. Abre solo el documento que la tarea necesita (§9). Busca con Grep antes de leer; lee rangos, no archivos completos.
4. Salidas ruidosas (tests, auditorías, barridos) van a un **subagente** (§10): a ti solo te llega el resumen.
5. Al terminar: `/cierre` (actualiza el devlog). Entre hitos, `/clear`.

## 1. Qué es kooki

PWA que hace de **memoria de trabajo externa** para personas con TDAH y mentes saturadas. Una sola entrada (texto, voz o foto) → la IA la ordena en documentos JSON del usuario → devuelve **una** acción siguiente, recordatorios con contexto y ajustes sin culpa.

> Posicionamiento: *las demás apps convierten lo que dices en una lista de pendientes; kooki lo convierte en una memoria que recuerda por ti, y que puedes ver, corregir y llevarte.*

- **Flujos estrella:** súper y reabasto · seguimientos de trabajo · "¿Ya comiste?" (regularidad, calorías apagadas por defecto) · estacionamiento de ideas · **casa, hijos y escuela** (horarios recurrentes, circulares por foto o WhatsApp, choques, quehaceres con ciclo). ⭐ Persona prioritaria: Lucía (cuida una familia y trabaja).
- **Mecánicas TDAH:** Now Card con barra de tiempo libre · "Hazlo más pequeño" ajustado al tiempo libre real · captura en 1 toque · modo niebla · reinicio sin culpa · **Mi memoria** · **¿Por qué me preguntas esto?** · **Lo que aprendí de ti** (adaptación con evidencia, el usuario acepta) · tarjeta del día por push (extra de H3).
- **Cuentas:** multiusuario con onboarding de 6 tarjetas, registro protegido y panel de admin. Recorridos por pantalla: `docs/USER-FLOWS.md`.
- Spec completa: `docs/SPEC.md`.

## 2. Decisiones tomadas (no las cambies sin preguntar)

| Tema | Decisión | Motivo |
|---|---|---|
| Plataforma | **AWS Amplify Gen 3** (relanzado el 30 nov 2026), plan **Basic $0** | Las reglas exigen el front en el free tier de Amplify |
| Front | Next.js (App Router) + TypeScript estricto + Tailwind, instalable como PWA | Stack de Jaime; Gen 3 soporta Next.js |
| Backend | Backend de Amplify: Postgres + Better Auth + Data API con RLS | Login y datos incluidos en el plan; mismo modelo mental que Supabase |
| Memoria | Documentos **JSONB**, una fila por "archivo" de la spec (`memory_docs`) | Transparente, exportable como JSON y atómica con columna `version` |
| IA | Bedrock por **integración de Amplify** (sin llaves). Modelo: **Amazon Nova 2 Lite** (texto + imagen) | Los modelos de Anthropic piden suscripción de Marketplace que el rol acotado no tiene |
| Voz | Web Speech API en el navegador; sin soporte → teclado | $0 y kooki nunca recibe el audio; según el navegador, se transcribe en el dispositivo o en el servicio de su fabricante |
| Fotos | S3 **privado** por integración. Retención 30 días por lifecycle, ajustable con `scripts/set-photo-retention.sh` | Son datos de salud: mínimo tiempo guardadas |
| Nutrición | Modo `meals` (regularidad) por defecto; `calories` solo si el usuario lo activa | El TDAH se asocia con más riesgo de trastornos alimentarios |
| Explicabilidad | Cada pista proactiva lleva `evidence` (doc, id, campos) y la UI la muestra en "¿Por qué?" | Confianza y transparencia demostrables ante el jurado |
| Cuentas | Multiusuario (Better Auth + RLS). Registro con Turnstile, límites por IP y tope diario por cuenta. **Sin cuentas demo compartidas**: los jueces usan el sandbox | El ship gate exige acceso para jueces y para la IA; las credenciales compartidas se filtran y los jueces se pisarían los datos |
| Onboarding | 6 tarjetas: nombre, 18+, foco, hora de arranque, qué agobia, consentimiento. **No** se pide edad exacta, sexo, peso, diagnóstico ni medicamentos | Minimizar datos; la LFPDPPP pide consentimiento expreso para datos que revelen salud |
| Admin | `app_admins` + funciones que devuelven solo agregados. El admin no lee memoria, eventos ni fotos | Privacidad de datos de salud |
| Aprendizaje | El código aprende de `interaction_events` (solo metadatos) y escribe el doc `learned`; el modelo solo redacta. Los cambios visibles requieren el "Sí" del usuario | Explicable, barato y sin inferencias sobre la persona |
| Push | Web Push (VAPID, librería `web-push`). Lo dispara una regla de **EventBridge** a las 8:17 de Ciudad de México con un token (`scripts/schedule-push.sh`) | Gen 3 no tiene cron, y el de GitHub Actions corre muchas horas tarde |
| Región | `us-east-2` | La cuenta está en una AWS Organization cuya SCP bloquea Amplify Gen 3 en us-east-1; us-east-2 tiene Gen 3 y Bedrock (Nova 2 Lite por el perfil `us.`) |
| Idioma | Código en inglés. UI en inglés (default, para jueces) + español con `next-intl`. El asistente responde en el idioma del usuario | — |
| Flujo git | Solo Jaime + Claude Code. `main` protegida; trabajo en `feat/*`, `fix/*`; PR propio; Conventional Commits | — |
| Herramienta obligatoria | **Agent Toolkit for AWS + skill `aws-amplify`** para todo lo de Amplify. Guarda evidencia en `docs/evidence/AGENT-TOOLKIT.md` | Requisito del hackathon |

## 3. Seguridad (el repo es público)

- **Nunca** leas, imprimas, copies ni escribas `.env*` (excepto `.env.example`), llaves, tokens ni credenciales. Los hooks lo bloquean: no busques rodeos (`cat`, `grep`, `source`, `printenv`).
- Cero secretos en código, commits, logs, seeds, capturas, issues o el artículo. Bedrock y S3 entran por integración: **la app no tiene llaves de AWS**.
- Solo `NEXT_PUBLIC_*` llega al cliente: nada sensible ahí. La publishable key solo da el rol `anon`.
- **RLS en cada tabla nueva, en la misma migración.** Tabla sin política = nadie la lee. Cada política lleva su prueba.
- Todo input se valida con **zod** en el servidor. Límites: texto ≤ 2,000 caracteres; imagen ≤ 1 MB ya comprimida; 1 foto por turno.
- **La salida del modelo es dato no confiable.** Valida `state_updates` contra el esquema y contra la lista blanca de documentos y operaciones antes de escribir. El modelo nunca decide `user_id`, rutas ni SQL.
- Fotos: se recodifican en canvas (eso quita EXIF y GPS); llave S3 = UUID sin datos personales; URL firmada de lectura ≤ 5 min.
- El endpoint de demo no pide login, así que es gasto expuesto. Lleva tope diario global, tope por sesión y `maxTokens` fijo. Al llegar al tope usa respuestas guionizadas.
- **Destructivo = "sí" explícito de Jaime en el chat:** deploy a producción, `--yes`, borrar app, backend o usuarios, `DROP`, `git push --force`. El skill `aws-amplify` ya pide esa confirmación: respétala, no agregues la bandera por tu cuenta.
- El admin nunca lee contenido de usuarios: solo funciones de agregados. Ninguna migración ni seed contiene correos o ids reales.
- `interaction_events` guarda tipo y hora, **nunca** contenido.
- `gitleaks` corre en pre-commit (`/verify`) y en CI.
- **Licencia AGPL-3.0-only:** `package.json` lleva `"license": "AGPL-3.0-only"`. La app muestra en el pie de página un link **"Source code"** al repo (AGPL §13). No agregues dependencias con licencias incompatibles (propietarias, SSPL, BSL, "non-commercial"). No aceptes PRs externos: solo Jaime es autor, para poder relicenciar después.
- **Qué sube a GitHub:** código, README, LICENSE, SECURITY, CLAUDE.md, `.claude/` (agentes, skills, hooks y `settings.json`), `docs/` (SPEC, ARCHITECTURE, USER-FLOWS, evidence) y en `docs/devlog/` solo DECISIONS, CHANGELOG y REMOVED.
- **Solo local (en `.gitignore`):** `docs/SETUP.md`, `docs/HACKATHON.md`, `docs/devlog/STATUS.md`, `docs/devlog/BLOCKED.md`, `docs/drafts/` (borradores del artículo y del video), `.claude/settings.local.json` y el skill `aws-amplify` del toolkit (se instala, no se copia). Nunca uses `git add -f` con ellos.

## 4. Limpieza (que nada parezca error)

- Cero código muerto, comentado o "por si acaso". **Si se quita algo, usa `/quitar-funcion`**: borra código, rutas, componentes, claves i18n, tipos, seeds, tests, docs, variables y flags, y deja registro en `docs/devlog/REMOVED.md`.
- Sin `TODO` sin issue. Sin `console.log` en commits (usa `lib/log.ts`).
- Ningún archivo ajeno al producto: notas sueltas, `*.bak`, exports de prueba, capturas fuera de `docs/assets/`.
- `knip` (archivos, exports y dependencias sin uso) en verde antes de cada PR.
- Migraciones solo hacia adelante. Para quitar una tabla o columna: exportar datos, "sí" explícito de Jaime (**el plan Basic no restaura backups**) y migración nueva.

## 5. Presupuesto del plan Basic (la app tiene que seguir viva hasta el fallo)

| Recurso | Tope mensual | Si se agota | Regla |
|---|---|---|---|
| Cómputo (SSR + **builds**) | 5 vCPU-h y 400 GB-h | Se pausan el cómputo y los builds hasta el mes siguiente | **Static-first**: páginas estáticas o de cliente; servidor solo en `/api/*`. Máximo 2 deploys al día. Desarrollo local con `aws amplifygen3 local run` |
| Backend | 100 BCU-h | Pausa → `aws amplifygen3 backend resume` | Consultas cortas, sin polling |
| Inactividad | 7 días sin uso → **pausa; una visita NO lo despierta** | Ship gate en riesgo | `.github/workflows/keepalive.yml` diario |
| Base de datos | 1 GB por rama | Pausa | Docs compactos; lo de más de 30 días va a `archive_docs` |
| Entrega | 100 GB y 1 M peticiones CDN | El sitio deja de servir | Imágenes comprimidas, caché largo de estáticos |

Fuera del plan (se cobra aparte): Bedrock, S3 y CloudWatch Logs arriba de 5 GB. Revisa con `scripts/check-usage.sh`; uso y costo en totales con `scripts/usage-report.sh` (mínimo una vez al mes: la base borra los conteos a los 30 días). El modo demo funciona aunque el backend esté pausado.

## 6. Pipeline de 1 llamada por turno

`input` → leer los `memory_docs` activos del usuario (≤ 15 KB) → Bedrock Converse con **herramienta forzada** (salida JSON estricta) → validar con zod → escribir con control de versión (si choca, reintenta 1 vez) → responder.
Contrato, esquemas y operaciones permitidas: skill `kooki-memoria`.

## 7. Tono y límites del producto

- Sin culpa: nada de rojo, contadores de atraso ni "fallaste". **Máximo 1 pregunta y 1 acción por respuesta.**
- kooki no es dispositivo médico ni nutriólogo. Por defecto **no muestra calorías**: habla de regularidad y energía ("llevas 5 h sin comer"). En modo `calories` (opt-in) son **estimaciones** y se dicen así. Nunca sugiere saltarse comidas, compensar ni metas de déficit.
- No diagnostica TDAH ni ninguna otra condición.
- Nunca asume el género ni el rol de la persona ("mamá", "esposa"): habla de tú. De los menores solo se guarda el apodo.
- Nunca afirmes en la app, el README ni el artículo que "nadie más" hace algo. Di lo que kooki hace y muéstralo.

## 8. Comandos

```bash
npm run dev            # Next.js local
aws amplifygen3 local run   # backend local (Docker)
npm run typecheck && npm run lint && npm test && npx knip
```
Deploy: solo con `/deploy` (preview → revisión → producción con "sí" de Jaime).

## 9. Mapa de documentos (abre solo lo necesario)

| Necesitas | Abre |
|---|---|
| Qué hace una función, posicionamiento, copy | `docs/SPEC.md` |
| Recorrido por pantalla (personas, onboarding, juez, admin, casos borde) | `docs/USER-FLOWS.md` — toda pantalla nueva sale de aquí; si cambias un flujo, actualízalo |
| Tablas, rutas, integraciones, demo, keep-alive | `docs/ARCHITECTURE.md` |
| Reglas, fechas, entregables del concurso | `docs/HACKATHON.md` (solo local) |
| Por qué se decidió algo | `docs/devlog/DECISIONS.md` |
| Arranque y rutina de Jaime (cuenta, toolkit, secretos) | `docs/SETUP.md` (solo local) |
| Esquemas JSON de memoria | skill `kooki-memoria` |
| Cualquier cosa de Amplify Gen 3 (CLI, `amplify.jsonc`, migraciones, integraciones) | skill `aws-amplify` del Agent Toolkit. **No adivines comandos: consúltalo** |

## 10. Agentes y skills del proyecto

| Momento | Herramienta |
|---|---|
| Antes de cada commit (automático) | skill `/verify` |
| Correr tests y resumir fallas | subagente `tester` |
| Fin de hito o antes de un PR con auth, RLS, IA o S3 | subagente `seguridad` |
| Fin de hito, o tras quitar algo | subagente `limpieza` |
| Pantallas o textos nuevos | subagente `ux-tdah` |
| Antes de cada deploy con cambios visibles (lo exige `/deploy`) | subagente `prueba-tdah`: usa la app en local como persona con TDAH y aprueba o rechaza |
| Antes de entregar y cada semana durante la evaluación | subagente `ship-gate` |
| Quitar una función | skill `/quitar-funcion` |
| Desplegar | skill `/deploy` |
| Datos y respuestas del modo demo | skill `modo-demo` |
| Video, artículo y README | skill `/entregables` |
| Cerrar sesión | skill `/cierre` |

## 11. Hitos

| Hito | Fechas | Entregable | Terminado cuando |
|---|---|---|---|
| H0 | 8–10 dic | Toolkit + skill, repo, `aws amplifygen3 create`, "hola" en la URL de producción, keep-alive y `/api/health` | La URL pública responde y la evidencia del toolkit está guardada |
| H1 | 11–16 dic | Auth + Turnstile + topes, **onboarding** (6 tarjetas), `memory_docs` + RLS + pruebas, seed demo, **Mi memoria**, admin básico, `/privacy` | Flujos A, B y F de USER-FLOWS pasan en e2e; RLS en verde; el demo carga sin backend |
| H2 | 17–23 dic | Orquestador Bedrock, los 4 flujos, pistas con `evidence` + "¿Por qué?", pipeline de fotos con S3, **circulares por foto y texto compartido**, registro de `interaction_events` | Una captura desordenada actualiza varios docs y responde con 1 acción. **Desde el 23, Jaime usa kooki a diario** |
| H3 | 26 dic–5 ene | Mecánicas TDAH, **recurrentes + choques + quehaceres** (F5), **Lo que aprendí de ti** (5 aprendizajes), PWA instalable, share target, i18n. Extra: push diario | Flujo I de Lucía pasa en e2e (iPhone SE). Se instala en Android/iOS y abre captura en 1 toque. Si H3 se atrasa, lo primero que se recorta es el push |
| H4 | 6–9 ene | Endurecimiento: `seguridad`, `limpieza`, cuotas, pruebas en móvil | Cero hallazgos altos; uso del plan < 50 % |
| H5 | 10–13 ene | Congelar código el 10. Video, artículo, README. **Enviar el 13** | `ship-gate` en verde y envío hecho |

## 12. Definición de terminado (cada PR)

typecheck, lint, tests, `knip` y `gitleaks` en verde · e2e del flujo tocado (Lucía, Mariana o Diego) · RLS probada si hubo tabla nueva · sin textos fijos fuera de i18n · `REMOVED.md` actualizado si se quitó algo · devlog al día.
