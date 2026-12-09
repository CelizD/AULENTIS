# AULENTIS — Registro ADR v1.0

Todas son decisiones candidatas salvo hechos de implementación observados. F00 aprueba o rechaza y documenta justificación, impacto, alternativa, responsable y prueba. No desplegar servicios ni adquirir licencias por esta propuesta.

| ADR | Decisión propuesta | Alternativa/validación | Estado |
|---|---|---|---|
| 001 | Monolito modular con apps web/API/worker | mantener Next fullstack temporal; comparar mantenimiento | Propuesto |
| 002 | pnpm monorepo, Node 22, TypeScript estricto | npm actual; lockfile y CI reproducible | Propuesto |
| 003 | PostgreSQL y RLS | DB separada por tenant para enterprise; evaluar coste/aislamiento | Propuesto |
| 004 | Keycloak/OIDC, MFA y revocación | proveedor gestionado o SSO institucional; prueba real | Propuesto |
| 005 | Dinero en unidades menores, Decimal exacto | política de redondeo por dominio y golden fixtures | Propuesto |
| 006 | Studio schema versionado + JSONB | tablas físicas por app; evaluar validación/índices | Propuesto |
| 007 | Workflow durable + outbox/Redis/BullMQ | motor gestionado; comparar recuperación e idempotencia | Propuesto |
| 008 | ExcelJS y parser seguro, staging | evaluar bibliotecas, límites ZIP y licencias | Propuesto |
| 009 | OR-Tools candidato y validador independiente | solver alternativo; benchmark e inviabilidad | Propuesto |
| 010 | Objetos S3-compatible y acceso controlado | almacenamiento gestionado; costos, residencia y restore | Propuesto |
| 011 | API OpenAPI y contratos Zod/TS | revisar interoperabilidad y compatibilidad | Propuesto |
| 012 | UI Tailwind/shadcn u opción equivalente | CSS existente demo; validar a11y y bundle | Propuesto |
| 013 | IA mediante tool gateway y adaptadores | sin IA hasta permisos y evaluaciones aprobados | Propuesto |
| 014 | Entitlements versionados y billing sandbox | comercialización manual primero | Propuesto |
| 015 | Integración QSS opcional | módulo propio según costo y autorización | Propuesto |
| 016 | Marca blanca y multi-campus | instancia dedicada según contrato | Propuesto |
| 017 | Seguridad y privacidad por diseño | revisión legal, clasificación y retención | Propuesto |
| 018 | Prototipo local aislado de datos reales | migrar a servidor antes de piloto; no confundir con arquitectura final | Hecho actual: demo local; transición propuesta |

## Ejecución F01
ADR-001, 002, 011 y 018: aplicados a fundación sintética en rama F01 bajo solicitud de implementación; aprobación formal F00 pendiente. Ver [acta técnica](../progress/F01_FOUNDATION.md). No se activaron otros ADR.
