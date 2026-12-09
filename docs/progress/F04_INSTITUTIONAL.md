# F04 — Core institucional — implementación incremental

Base: main `29b664ad60816401380a301ff1e8ed432683e161`, F03 técnico integrado; F03.06 sigue abierto (#12). No se autoriza producción ni datos reales.

## F04.01 — Servicio de onboarding
- Migración 007 aditiva, sin modificar migraciones existentes. Bootstrap administrativo idempotente crea el rol NOLOGIN aulentis_onboarding; el runtime no puede ejecutar el alta ni leer recibos globales.
- Función transaccional con clave UUID de idempotencia y huella de solicitud: replay idéntico devuelve los mismos IDs; cambios de payload se rechazan. Crea institución, campus, administrador inactivo, invitación de MFA de un uso y preferencias v1; una excepción revierte todas las escrituras.
- Invitación inicial ligada al subject OIDC y tenant, hash SHA256, vigencia 24 horas, consumo atómico, MFA obligatorio. Sin token válido no activa admin; invitaciones convencionales no pueden elevar a admin. La entrega del token y verificación de identidad previa son responsabilidad del operador autorizado.
- Servicio `packages/database/security/onboarding.mjs`, CLI sintética `scripts/provision-institution.mjs` lee JSON por stdin (requestId, slug, name, campus, subject, invitation, locale, timezone, currency), conexión separada ONBOARDING_DATABASE_URL. El operador genera un token criptográfico de 32 bytes codificado base64url; conserva el mismo input para reintentos. Nunca se registra el token ni se habilita endpoint público. UI de alta sintética disponible por `node scripts/onboarding-console.mjs` (127.0.0.1:39035; password de operador aleatorio de al menos 32 caracteres mediante ONBOARDING_CONSOLE_PASSWORD, modo demo y conexión dedicada). Autenticación Basic solo loopback, Host y Origin exactos, no-store, CSP y salida limitada a UUID; no expone secretos. No habilitar en red ni producción.
- Prueba `packages/database/tests/onboarding.integration.mjs`: reintentos concurrentes, conflicto, fallo intermedio real, denegación runtime, MFA/subject, replay y configuración inicial. Prueba HTTP local `tests/onboarding-console.test.mjs`: autenticación, CSRF y no reflexión de secretos. CI `pnpm test:db` requerido; sin Docker local no se acredita integración antes de CI.
- Rollback: deshabilitar conexión de operador, preservar migración, recibos y auditoría; restauración aislada F02, no eliminar institución ni historial.

## Restantes
F04.02 CRUD/organigrama, F04.03 roles/ámbitos y reactivación/relevo, F04.04 versionado de preferencias y branding, F04.05 selector y panel, F04.06 auditoría integrada. No se marca la fase cerrada.
