# F03 — Identidad y seguridad — dictamen de cierre (bloqueado)
Base: PR #10 F02, SHA c42b2afe02847d8a499c7929dfd658ea14c85aef (CI push 48246592568 y PR 48246609569 23/23). F02 integrado a main (4e55db6f208af44da3b6628a91ec3ea39a22b5d7; CI 48304049356 aprobado). F03 PR #11 integrado a main (458aca0b343a811c2f4a878492c34f770c549b17).

## Evidencia local
PostgreSQL 16.16 aislado: AT-F02.01–05 regresión 5/5; AT-F03.01–05 integración HTTP/JWT/DB 5/5. Pruebas negativas: firma, exp, issuer, aud, nonce, state, CSRF; tenant/campus cruzado, RBAC, MFA ausente, revocación, expiración, carrera de invitación, límites, auditoría. El emisor sintético firma JWT RSA; no sustituye un IdP real. CI exige Keycloak real adicional (flujo de código y PKCE, callback, cookie y DB, rechazo de privilegio sin MFA, logout local). Resultados remotos verificados el 9 dic 2026: [push 48249328539](https://github.com/CelizD/AULENTIS/actions/runs/48249328539) y [PR 48249338664](https://github.com/CelizD/AULENTIS/actions/runs/48249338664), ambos 23/23 pasos correctos, SHA f3a2086b3aedeec6eef3b4aa1fe062b72ed2519e. Keycloak real: contraseña sola deniega privilegios, TOTP permite la operación privilegiada, logout administrativo recibido por backchannel y sesión invalidada, reset por SMTP aislado de cuenta sin MFA y acceso con contraseña nueva. Rutas: apps/api/tests/security.integration.mjs y apps/api/tests/keycloak.integration.mjs; comando CI pnpm test:db.

## ADR-004
Keycloak 26.4.7 como candidato para prueba aislada (realm fixture, sin datos reales). OIDC Authorization Code + S256 PKCE, state/nonce aleatorios de un solo uso, issuer/client/redirect exactos, RS256 por JWKS remoto. ACR 2 debe estar enlazado en el proveedor a MFA verificado; el backend deniega privilegios si falta el claim. El realm de prueba valida ese contrato con TOTP real; proveedor/SSO institucional y recuperación por pérdida del factor pendientes de aprobación y prueba.

## Threat model y límites
- Spoofing: cookie opaca de 256 bits, hash persistido, TTL 30 min, sesión rotada, claims de identidad exclusivamente del IdP. Cookie tenant es pista de búsqueda y no permiso; membresía activa verificada en cada transacción. Sesiones cifradas en tránsito bajo HTTPS; HTTP solo fixture loopback.
- Tampering / CSRF: POST Origin exacto, state ligado a cookie y PKCE, nonce; token logout firmado. Revocación por sid o subject firmado (logout global de la cuenta) vía SECURITY DEFINER acotada, sin retorno de filas. Login/logout y denegaciones autorizadas se auditan; metadata HTTP sin cuerpo/cabeceras. Privilegios y exposición DB limitados a runtime confiable; credenciales DB comprometidas no quedan cubiertas por RLS.
- Disclosure: 404 para campus ajeno/ausente, 403 rol insuficiente, 401 sesión inválida; no roles ni tenant de headers, scopes por campus/departamento, registro/campo denegado hasta F06. Auditoría append-only sin payload libre.
- DoS: cuerpo 4 KiB, tasa por IP compartida en PostgreSQL (migración 006), máximo intentos/capacidad, timeouts. Proxy confiable, limpieza de sesiones y custodia de claves quedan para despliegue; no confiar en forwarded headers.
- Elevación: invitaciones de rol no administrador, ligadas a subject/tenant, hash, caducidad y consumo atómico; suspensión de no-admin libera acceso inmediatamente. No hay promoción de rol vía HTTP; alta admin requiere procedimiento autorizado.
- Recuperación: respuesta genérica y pantalla de acceso derivan al proveedor. No se simula envío de correo ni se implementa contraseña local. SMTP sandbox, reset de cuenta sin MFA, reautenticación con nueva contraseña, OTP real y revocación iniciada desde Keycloak acreditados en CI. Notificación de cambios críticos y códigos de recuperación acreditados en fixture; recuperación institucional pendiente.
- F03.06 no se cierra hasta acreditación completa de AT-X01/02/06/10 y aprobación de seguridad (web de negocio, carga/archivos, workflows aún pendientes en fases posteriores). Sin break-glass aprobado; no acceso excepcional.

## Operación / rollback
Migración 005 aditiva; conserva las cuatro migraciones y su hash. No desactivar RLS, ni borrar historial. Desactivar AULENTIS_SECURITY_TEST, mantener API health y restaurar backup aislado si se requiere. Prohibido habilitar seguridad sintética fuera de loopback. Para futura producción, TLS, configuración del provider, flujo MFA, correo, pruebas de revocación, almacenamiento distribuido de intentos y rate limit, revisión de grants y secretos.

## Dictamen de cierre — 9 dic 2026
**BLOQUEADO para cierre formal.** El propietario autorizó integración técnica si el CI completo pasa, sin aceptar riesgos ni aprobar controles no acreditados. No se despliega; integración técnica no es cierre formal.

| Gate | Evidencia | Dictamen |
|---|---|---|
| G01/G02 | PR #11 integrado, dependencia PR #10 integrada y main verde; ADR institucional pendiente | Parcial |
| G03 | CI del SHA técnico y main: 69/69 pasos | Aprobado en alcance técnico |
| G04 | AT-F03.01–05 ejecutados; AT-X01/02/06/10 completos pendientes | Parcial |
| G05 | PostgreSQL, RLS, migraciones y restauración en fixture | Aprobado en alcance probado |
| G06/G07 | Navegación real del acceso sintético; sin staging institucional ni sesión integrada en web de negocio | Pendiente |
| G08 | CI de main aprobado; sin aceptación formal de seguridad | Bloqueado |

### Acciones requeridas
- Ingeniería: F02 integrado y main validado; completar permisos a registro/campo con F06, flujos concurrentes con F09 y seguridad de carga con F07; acreditar AT-X01, AT-X02, AT-X06 y AT-X10 completos.
- Ingeniería y seguridad: recuperación de pérdida del factor, replay de logout, rate limits distribuidos y prueba web→API→DB de acceso acreditados en alcance sintético; notificación SMTP acreditada en CI final; custodia de secretos, límites de red y DAST autorizado pendientes.
- Producto/seguridad: aprobar el ADR institucional, el alcance de staging y los riesgos residuales; no usar datos reales ni habilitar break-glass sin aprobación.
- Cierre: nueva revisión de evidencias, merge de SHA aprobado, CI de main y acta aceptada por responsables. No se registra firma de seguridad inexistente.

## Refuerzo de cierre técnico (9 dic 2026)
- Migración 006 aditiva: recibos de logout por hash de emisor/cliente/JTI (6 minutos frente a ventana de JWT de 5 minutos); consumo y revocación atómicos; reintentos no revocan sesiones nuevas. Si hay sid, se limita a esa sesión; si no, se revoca por subject del IdP único configurado. Controles de acceso solo por funciones acotadas; sin SELECT runtime sobre las tablas de control.
- Rate limit de 60 solicitudes por minuto compartido entre instancias con ventana por clave hash/origen; no se guardan IPs en claro. La base de datos inaccesible impide acceso. El proceso local aún retiene los intentos OIDC: afinidad/almacenamiento distribuido de state y limitación de tráfico antes de DB son requisitos operativos futuros.
- Avisos internos persistidos transaccionalmente en security_notices (aceptación de invitación/suspensión); RLS, endpoint autenticado limitado a subject y tenant. Keycloak configura listener email para cambios de credenciales; prueba SMTP aislada requerida en CI final.
- Realm de prueba: OTP o código de respaldo de un uso; reset de contraseña no elimina OTP. [CI 48305259927](https://github.com/CelizD/AULENTIS/actions/runs/48305259927), SHA 7a1e3acd297874a45df184cbd114bdb2eb802286: cinco pruebas SQL/HTTP aprobadas y Keycloak real: OTP, backchannel, alta de códigos tras OTP, uso/replay rechazado/siguiente código, reset de contraseña. Ese CI completo falló en navegador y **no se usa para aprobar merge**. Corrección de Referrer-Policy aplicada: SHA b4d24ad413488d02b0e7cc65e733b543874eecc7, CI 48305748916/48305762981: pnpm test:db PASS, incluye navegador Chrome real con formulario, sesión HttpOnly, avisos y logout. CI completo de ese SHA pendiente al redactar; se requiere nuevo CI para el commit de cierre.
- AT-X10 en la frontera expuesta: CSRF, CSP, CORS sin permisos, ruta SQLi no válida, entrada XSS no reflejada y endpoint de archivos inexistente denegado; no equivale a prueba de escaneo/archivos del módulo posterior.
- AT-X06: carrera de invitaciones, recibo de revocación y mutaciones de seguridad; concurre la regresión F02 de revisiones/rollback. No equivale a aprobación concurrente de workflow empresarial.
- No hay datos reales, despliegue ni aprobación externa. Todas las rutas de seguridad se mantienen opt-in loopback; la UI de negocio sigue en modo demo.

## Acta de integración técnica verificada — 9 dic 2026
- PR [#11](https://github.com/CelizD/AULENTIS/pull/11) fusionado a main: `458aca0b343a811c2f4a878492c34f770c549b17`; SHA técnico `03b4b31d8e2d2f9c6bd8d931172d8f1e2e9940e9`.
- CI GitHub Actions verificado: [push 48306218684](https://github.com/CelizD/AULENTIS/actions/runs/48306218684), [PR 48306230483](https://github.com/CelizD/AULENTIS/actions/runs/48306230483) y [main 48306818811](https://github.com/CelizD/AULENTIS/actions/runs/48306818811), 23/23 pasos cada uno (69/69 total). Incluye Keycloak real, navegador, PostgreSQL, notificación SMTP aislada y regresiones.
- **F03.06 sigue BLOQUEADO** según AT-F03.06 y G08. Seguimiento individual: [issue #12](https://github.com/CelizD/AULENTIS/issues/12). No sustituir los AT completos por pruebas de endpoints inexistentes o fixtures parciales.

| AT | Evidencia acreditada en F03 | Evidencia aún exigida |
|---|---|---|
| AT-X01 | RLS, API y tenants sintéticos | caché/export y E2E de módulos F04/F06 y consumidores |
| AT-X02 | OIDC, MFA, revocación, scopes institucional/campus/departamento | registro/campo, matriz completa y web de negocio F04/F06 |
| AT-X06 | invitaciones concurrentes, replay y transacciones de seguridad | aprobadores concurrentes, autoaprobación y DB/outbox en F09 |
| AT-X10 | CSRF, XSS, SQLi, CORS, límites y tokens en frontera expuesta | carga maliciosa, URL no autorizada y DAST autorizado F07/F23 |

Responsables por rol: ingeniería (implementación y CI), propietario (alcance), seguridad (validación y aprobación); firmas externas no acreditadas. No hay autorización de producción, staging institucional ni datos reales. No se reduce el alcance de las pruebas ni se acepta riesgo crítico.
