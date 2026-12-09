# AULENTIS — Registro ADR v1.0

Baseline interno aprobado por propietario; las tecnologías futuras permanecen condicionadas a viabilidad y autorización de su fase. No desplegar servicios ni adquirir licencias por esta propuesta.

| ADR | Decisión propuesta | Alternativa/validación | Estado |
|---|---|---|---|
| 001 | Monolito modular con apps web/API/worker | mantener Next fullstack temporal; comparar mantenimiento | Aprobado como baseline; validación de fase requerida |
| 002 | pnpm monorepo, Node 22, TypeScript estricto | npm actual; lockfile y CI reproducible | Aprobado como baseline; validación de fase requerida |
| 003 | PostgreSQL y RLS | DB separada por tenant para enterprise; evaluar coste/aislamiento | Aprobado como baseline; validación de fase requerida |
| 004 | Keycloak/OIDC, MFA y revocación | proveedor gestionado o SSO institucional; prueba real | Aprobado como baseline; validación de fase requerida |
| 005 | Dinero en unidades menores, Decimal exacto | política de redondeo por dominio y golden fixtures | Aprobado como baseline; validación de fase requerida |
| 006 | Studio schema versionado + JSONB | tablas físicas por app; evaluar validación/índices | Aprobado como baseline; validación de fase requerida |
| 007 | Workflow durable + outbox/Redis/BullMQ | motor gestionado; comparar recuperación e idempotencia | Aprobado como baseline; validación de fase requerida |
| 008 | ExcelJS y parser seguro, staging | evaluar bibliotecas, límites ZIP y licencias | Aprobado como baseline; validación de fase requerida |
| 009 | OR-Tools candidato y validador independiente | solver alternativo; benchmark e inviabilidad | Aprobado como baseline; validación de fase requerida |
| 010 | Objetos S3-compatible y acceso controlado | almacenamiento gestionado; costos, residencia y restore | Aprobado como baseline; validación de fase requerida |
| 011 | API OpenAPI y contratos Zod/TS | revisar interoperabilidad y compatibilidad | Aprobado como baseline; validación de fase requerida |
| 012 | UI Tailwind/shadcn u opción equivalente | CSS existente demo; validar a11y y bundle | Aprobado como baseline; validación de fase requerida |
| 013 | IA mediante tool gateway y adaptadores | sin IA hasta permisos y evaluaciones aprobados | Aprobado como baseline; validación de fase requerida |
| 014 | Entitlements versionados y billing sandbox | comercialización manual primero | Aprobado como baseline; validación de fase requerida |
| 015 | Integración QSS opcional | módulo propio según costo y autorización | Aprobado como baseline; validación de fase requerida |
| 016 | Marca blanca y multi-campus | instancia dedicada según contrato | Aprobado como baseline; validación de fase requerida |
| 017 | Seguridad y privacidad por diseño | revisión legal, clasificación y retención | Aprobado como baseline; validación de fase requerida |
| 018 | Prototipo local aislado de datos reales | migrar a servidor antes de piloto; no confundir con arquitectura final | Aprobado interno; demo local sin datos reales |

## Ejecución F01
ADR-001, 002, 011 y 018: aplicados a fundación sintética en rama F01 bajo solicitud de implementación; aprobación interna F00 registrada. Ver [acta técnica](../progress/F01_FOUNDATION.md). No se activaron otros ADR. Responsable de decisiones técnicas: ingeniería; alcance y coste: propietario. Las alternativas/validaciones de cada fila son obligatorias antes de compromiso con proveedor. Ver acta F00.

## F03
ADR-004 candidato técnico: Keycloak/OIDC con PKCE y validación JOSE, realm de prueba. MFA ACR 2 verificado con TOTP real; backchannel, recuperación SMTP aislada y códigos de respaldo de un uso aprobados en prueba. ADR institucional pendiente de aceptación; no se habilita producción. Evidencia y pendientes: [F03](../progress/F03_SECURITY.md).
