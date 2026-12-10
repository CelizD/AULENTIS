# F04 — Core institucional — implementación incremental

Base: main `29b664ad60816401380a301ff1e8ed432683e161`, F03 técnico integrado; F03.06 sigue abierto (#12). No se autoriza producción ni datos reales.

## F04.01 — Servicio de onboarding
- Migración 007 aditiva, sin modificar migraciones existentes. Bootstrap administrativo idempotente crea el rol NOLOGIN aulentis_onboarding; el runtime no puede ejecutar el alta ni leer recibos globales.
- Función transaccional con clave UUID de idempotencia y huella de solicitud: replay idéntico devuelve los mismos IDs; cambios de payload se rechazan. Crea institución, campus, administrador inactivo, invitación de MFA de un uso y preferencias v1; una excepción revierte todas las escrituras.
- Invitación inicial ligada al subject OIDC y tenant, hash SHA256, vigencia 24 horas, consumo atómico, MFA obligatorio. Sin token válido no activa admin; invitaciones convencionales no pueden elevar a admin. La entrega del token y verificación de identidad previa son responsabilidad del operador autorizado.
- Servicio `packages/database/security/onboarding.mjs`, CLI sintética `scripts/provision-institution.mjs` lee JSON por stdin (requestId, slug, name, campus, subject, invitation, locale, timezone, currency), conexión separada ONBOARDING_DATABASE_URL. El operador genera un token criptográfico de 32 bytes codificado base64url; conserva el mismo input para reintentos. Nunca se registra el token ni se habilita endpoint público. UI de alta sintética disponible por `node scripts/onboarding-console.mjs` (127.0.0.1:39035; password de operador aleatorio de al menos 32 caracteres mediante ONBOARDING_CONSOLE_PASSWORD, modo demo y conexión dedicada). Autenticación Basic solo loopback, Host y Origin exactos, no-store, CSP y salida limitada a UUID; no expone secretos. No habilitar en red ni producción.
- Prueba `packages/database/tests/onboarding.integration.mjs`: reintentos concurrentes, conflicto, fallo intermedio real, denegación runtime, MFA/subject, replay y configuración inicial. Prueba HTTP local `tests/onboarding-console.test.mjs`: autenticación, CSRF y no reflexión de secretos. CI `pnpm test:db` requerido; sin Docker local no se acredita integración antes de CI.
- Rollback: deshabilitar conexión de operador, preservar migración, recibos y auditoría; restauración aislada F02, no eliminar institución ni historial.

## F04.02 — Campus y organigrama
- Base F04.01 SHA 34cbc7658872a7a30311558a6824c23ee6ed19f6, PR #14, CI push 48314394334 y PR 48314410989 (46/46).
- Migración 008 aditiva: edificios, puestos, jerarquía de departamentos, vínculos compuestos a campus, RLS FORCED, revisión, auditoría append-only. Restricciones/trigger impiden ciclos, cambios de identidad, padres inactivos y bajas con dependencias (incluidas aplicaciones y grants existentes). Se conservan IDs y filas; no se concede DELETE. La escritura se serializa por tenant con advisory lock; futuros escritores de grants/aplicaciones deberán adquirir la misma llave y validar actividad.
- API de administración F04.02 requiere admin; mutaciones con MFA; sin tenant aportado por cliente. Lectura JSON y árbol HTML escapado bajo sesión. Sin caché; límite explícito 1000 filas por tipo (paginación de administración futura). La UI de edición completa corresponde a F04.05; se puede crear, editar, desactivar y reactivar desde API. No se habilita producción.
- AT-F04.02 en apps/api/tests/organization.integration.mjs, incluido en test:db: HTTP y PostgreSQL, 2 tenants, pruebas negativas, revisión concurrente y auditoría de ciclo baja/reactivación.
- Rollback: retirar rutas nuevas, mantener DDL e historial; no borrar filas. Regresión F02/F03/F04.01 obligatoria.

## F04.03 — Membresías, roles y ámbitos
- Base F04.02 SHA 97e0e5a4b13f119e90b4a9b3d9c06c2b3a638b1f, CI push 48354346781 y PR 48354362964 (46/46).
- Migración 009 aditiva: revisión de membresías, unicidad de grants incluso NULL, triggers último admin y ámbitos activos, eventos append-only con actor/objetivo/ámbito. RLS y claves compuestas preservadas. El runtime confiable ejecuta operaciones autorizadas; no es un rol para clientes directos.
- Admin con MFA puede gestionar roles, suspender/reactivar y otorgar/retirar campus/departamento por revisión. No auto-modificación; último administrador protegido en aplicación y DB; promoción solo de miembro activo previamente identificado, no invitación admin ordinaria. Invitación inicial de operador no se puede reactivar por esta API. Invitaciones ordinarias requieren emisor aún activo y admin al consumir.
- Bloqueo por tenant compartido con organigrama, tomado antes de locks de membresía/sesión. Cambios revocan todas las sesiones del miembro en ese tenant y generan aviso; cambio de rol/estado elimina grants anteriores y registra retiradas. Reactivación exige nuevos grants explícitos; no hay herencia por subdepartamentos. Sin acceso de registro/campo (F06).
- Pantalla HTML /auth/memberships con escape, formularios y MFA; API JSON de detalles y gestión; GET departamento aplica scope exacto. Matriz: admin MFA gestión/detalles; admin sin MFA y auditor solo lectura básica conforme F03; diseñador/revisor/solicitante/auditor acceso campus/departamento por grants activos; cualquier otro permiso denegado. No se habilita producción.
- Pruebas AT-F04.03 en apps/api/tests/memberships.integration.mjs y regresión F02/F03/F04.01–02. Conserva historial; rollback mediante retirar rutas, preservar DDL y auditoría; no restaurar permisos antiguos ni sesiones revocadas.

## F04.04 — Preferencias institucionales
- Base F04.03 a171f168755547cb7516e2e0a299285ffadec319; CI push 48370362401 (segundo intento) y PR 48370373452, 46/46.
- Migración 010 aditiva: instantáneas append-only por tenant, versión secuencial, actor y fecha UTC. Configuración inicial del onboarding preservada; para tenants heredados sin fila, defaults sintéticos versión 0 no persistida hasta guardar. No se actualizan instantes históricos ni se convierten importes existentes.
- Marca blanca básica: nombre, colores hexadecimales, nomenclatura campus/departamento, sin HTML, SVG aportado por usuario, URLs remotas ni cargas de archivos. Vista protegida bilingüe (es-MX/en-US), muestra colores y nombre. F05 aplica tokens a la UI global; carga de logos y dominios personalizados fuera de este bloque.
- Calendario institucional mínimo: inicio de semana ISO (1–7) y hasta 50 fechas civiles inhábiles únicas, no instantes; períodos académicos y recurrencias F13/F14.
- Lectura actual para miembros activos, historial admin/auditor, escritura admin con MFA y revisión esperada, bloqueo por tenant, Origin exacto y RLS. Sin tenant en payload; histórico incluye actor, instante y todas las preferencias. No se modifica ni borra una versión. Rollback funcional: guardar una nueva versión con valores anteriores.
- AT-F04.04: apps/api/tests/settings.integration.mjs, test:db; SHA 868f8f97598198cd226eb8e8af4b79e990d00378, CI push 48399990519 y PR 48400006677 (46/46).

## F04.05 — Selector y panel institucional
- Migración 011: campus seleccionado por sesión con FK compuesta; RLS existente, no es un grant. Revalidación por solicitud y limpieza si el campus deja de ser visible. Los ámbitos departamentales permiten ver la etiqueta de su campus, no acceder al endpoint campus ni ampliar ámbito.
- Panel protegido /auth/context, selector de campus activos autorizados, enlaces por rol/MFA. Cambio institucional por UUID conocido y OIDC fresco del mismo subject; se retira la sesión anterior, se vuelve a comprobar membresía activa en destino, sesión nueva sin campus. No se ofrece directorio global de instituciones ni se acepta un tenant como autorización; si falla destino tras retirar origen, requiere nuevo login.
- Sin caché de consultas ni almacenamiento cliente; no-store, formularios HTML de edición vinculados a hash de sesión para evitar envío desde pestaña previa al cambio institucional. API JSON conserva su contrato (sesión y recursos autorizados); campus seleccionado es contexto de presentación, gestión administrativa es institucional.
- Organigrama con formularios de alta/edición/baja/reactivación por revisión; campos y referencias validados por servicio existente. Administración de miembros y preferencias enlazada; solo admin MFA muta. Auditoría de selección/retiro; rollback preserva DDL e historial.
- AT-F04.05: apps/api/tests/context.integration.mjs (HTTP y PostgreSQL, reautenticación simulada en este caso; regresión Keycloak real independiente), test:db. CI pendiente.

## Restantes
 F04.06 auditoría integrada. No se marca la fase cerrada.
