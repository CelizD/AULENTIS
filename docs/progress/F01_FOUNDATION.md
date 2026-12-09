# F01 — Acta de cierre técnico interno
Base: fc8a67d (main); rama feat/f01-foundation. Alcance exclusivamente sintético.
## Decisiones de implementación
- ADR-001/002: monorepo pnpm y Node 22; web conserva la demo, API HTTP mínima y worker inactivo, sin base de datos ni cola en esta fase. Alternativa descartada: una sola aplicación con dependencias mezcladas. Reversión: revertir PR completo, conservar localStorage y su clave.
- ADR-011: esquemas Zod versionados en contracts; HTTP health solamente, no endpoints de negocio. No datos, credenciales, sesiones ni autorizaciones reales.
- ADR-018: demo sin backend; modo distinto de demo se rechaza. API no expone ni lee registros; los procesos son independientes.
- Decisiones técnicas aplicadas bajo solicitud F01; propietario aprobó F00/F01 internamente; seguridad productiva y dueños institucionales pendientes.
## Mapa de entregas
| AT | Evidencia prevista |
|---|---|
| AT-F01.01 | pnpm install --frozen-lockfile; scripts/check-workspaces.mjs; pnpm build |
| AT-F01.02 | .node-version, pnpm-lock.yaml, pnpm lint/typecheck/format:check |
| AT-F01.03 | tests/foundation.test.mjs; contratos inválidos |
| AT-F01.04 | tests/foundation.test.mjs; docker compose config/up/down en CI |
| AT-F01.05 | CI, pnpm audit, artefacto de licencias, prueba negativa del runner |
| AT-F01.06 | scripts/smoke-local.sh, scripts/smoke.mjs, logs allowlist y rollback |
## Runbook
Node exacto de .node-version, activar corepack, pnpm install --frozen-lockfile. Iniciar pnpm dev, pnpm api y pnpm worker en terminales separadas; interfaz localhost:3000, salud localhost:3001/health/live y /health/ready. Detener con Ctrl+C. Alternativamente docker compose up --build --wait y docker compose down. No hay dependencia persistente requerida real; la prueba de readiness inyecta fallo y valida 503 sin detalles. No exponer públicamente.
Ante fallo: revisar únicamente logs técnicos; requestId correlaciona respuesta y entrada. No copiar datos de navegador, cabeceras ni secretos. No hay persistencia de servidor ni trabajos activos. Para rollback revertir el PR en Git; restaurar la versión anterior por su SHA y reconstruir. La clave aulentis-demo-v1 no cambió; no borrar almacenamiento salvo solicitud expresa. No ejecutar SQL borrador.
## Pendientes y límites
No certifica F00, seguridad de producción, aislamiento de tenants, PostgreSQL, cola, métricas, ni piloto. La política de ramas depende de revisión/repositorio; no se alteran permisos externos. Aceptación explícita del propietario registrada; CI de main condiciona efectividad del cierre técnico; licencias y seguridad productivas permanecen como puertas futuras.

## Contratos
`packages/contracts/openapi.yaml` documenta health 1.0; los tipos Zod de `index.mjs` son los validadores ejecutables de UUID, UTC ISO, dinero entero seguro con moneda reconocida por ICU de Node fijado, paginación, evento v1 e idempotencia. No hay garantía de moneda/decimales específica de negocio hasta F08/F16. Las claves idempotentes se validan, pero no se almacenan ni ejecutan mutaciones aún.

## Evidencia local ejecutada (8 dic 2026)
Node 22.22.0, pnpm 10.28.2, lockfile v9. Instalación congelada, 11/11 pruebas, lint, límites de workspaces, typecheck estricto, formato, build y smoke web/API/worker: aprobados. El control negativo devuelve código 1 para un test intencionalmente roto. La prueba XLSX usa el bundle de navegador explícito, evitando importar componentes de servidor de ExcelJS; conserva los datos de prueba y el comportamiento de carga.
- Auditoría inicial: 2 altas y 2 moderadas. Corregidas las altas de Zod y unzipper (4.6.6 y 0.12.4), y uuid (11.1.1); ExcelJS conserva versión y se verifica roundtrip XLSX. Auditoría final `pnpm audit --audit-level high`: exit 0, 0 altas/críticas, 1 moderada (glob, transitiva de archiver-utils en ExcelJS). No se usa archivado por CLI; reevaluar y eliminar la dependencia obsoleta en F07; no constituye certificación de producción.
- Inventario `pnpm -r licenses list --json`: 0 licencias Unknown; revisar obligaciones de distribución de LGPL-3.0-or-later (libvips), MPL-2.0 (axe-core) y elección MIT en licencia dual JSZip antes de release. Las demás familias observadas incluyen MIT, Apache-2.0, BSD, ISC y licencias permisivas de datos. Revisión técnica, no aprobación legal.
- Docker no está instalado en el entorno local; Compose se verifica en CI. Compose validado remotamente; ver evidencia siguiente.

## Evidencia remota y aprobación
PR #9, SHA técnico 9429433d4db8906e3358f0a12e836f4605f144a0. [CI push](https://github.com/CelizD/AULENTIS/actions/runs/48244603199) y [CI PR](https://github.com/CelizD/AULENTIS/actions/runs/48244624140): ambos éxito (22 pasos), incluyendo Compose config, build/up, smoke y down. Los 6 AT están acreditados en alcance sintético. Aprobación del propietario: 8 dic 2026; cierre técnico efectivo al CI verde de main. No implica producción, F02 ni revisión independiente certificada.
