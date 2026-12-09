# F03 — Iteración de identidad y seguridad (candidato, no cierre)
Base: PR #10 F02, SHA c42b2afe02847d8a499c7929dfd658ea14c85aef (CI push 48246592568 y PR 48246609569 23/23). F02 todavía no está integrado a main. PR F03 apilado para preservar dependencia y revisión; ambas fases necesitan cierre en main.

## Evidencia local
PostgreSQL 16.16 aislado: AT-F02.01–05 regresión 5/5; AT-F03.01–05 integración HTTP/JWT/DB 5/5. Pruebas negativas: firma, exp, issuer, aud, nonce, state, CSRF; tenant/campus cruzado, RBAC, MFA ausente, revocación, expiración, carrera de invitación, límites, auditoría. El emisor sintético firma JWT RSA; no sustituye un IdP real. CI exige Keycloak real adicional (flujo de código y PKCE, callback, cookie y DB, rechazo de privilegio sin MFA, logout local). No se acreditan resultados CI antes de completarse.

## ADR-004
Keycloak 26.4.7 como candidato para prueba aislada (realm fixture, sin datos reales). OIDC Authorization Code + S256 PKCE, state/nonce aleatorios de un solo uso, issuer/client/redirect exactos, RS256 por JWKS remoto. ACR 2 debe estar enlazado en el proveedor a MFA verificado; el backend deniega privilegios si falta el claim. La prueba sintética valida ese contrato, no configura el flujo OTP real. Proveedor/SSO institucional y recuperación de cuenta real pendientes de aprobación y prueba.

## Threat model y límites
- Spoofing: cookie opaca de 256 bits, hash persistido, TTL 30 min, sesión rotada, claims de identidad exclusivamente del IdP. Cookie tenant es pista de búsqueda y no permiso; membresía activa verificada en cada transacción. Sesiones cifradas en tránsito bajo HTTPS; HTTP solo fixture loopback.
- Tampering / CSRF: POST Origin exacto, state ligado a cookie y PKCE, nonce; token logout firmado. Revocación por sid vía SECURITY DEFINER acotada, sin retorno de filas. Login/logout y denegaciones autorizadas se auditan; metadata HTTP sin cuerpo/cabeceras. Privilegios y exposición DB limitados a runtime confiable; credenciales DB comprometidas no quedan cubiertas por RLS.
- Disclosure: 404 para campus ajeno/ausente, 403 rol insuficiente, 401 sesión inválida; no roles ni tenant de headers, scopes por campus/departamento, registro/campo denegado hasta F06. Auditoría append-only sin payload libre.
- DoS: cuerpo 4 KiB, tasa por IP en proceso, máximo intentos/capacidad, timeouts. Proxy confiable, límites distribuidos, limpieza de sesiones y custodia de claves quedan para despliegue; no confiar en forwarded headers.
- Elevación: invitaciones de rol no administrador, ligadas a subject/tenant, hash, caducidad y consumo atómico; suspensión de no-admin libera acceso inmediatamente. No hay promoción de rol vía HTTP; alta admin requiere procedimiento autorizado.
- Recuperación: respuesta genérica y pantalla de acceso derivan al proveedor. No se simula envío de correo ni se implementa contraseña local. Probar SMTP sandbox, reset real, notificación de cambios críticos, OTP real, revocación iniciada desde Keycloak y reautenticación completa antes de cerrar F03. La prueba logout firmado sintético acredita el receptor, no entrega real desde IdP.
- F03.06 no se cierra hasta acreditación completa de AT-X01/02/06/10 y aprobación de seguridad (web de negocio, carga/archivos, workflows aún pendientes en fases posteriores). Sin break-glass aprobado; no acceso excepcional.

## Operación / rollback
Migración 005 aditiva; conserva las cuatro migraciones y su hash. No desactivar RLS, ni borrar historial. Desactivar AULENTIS_SECURITY_TEST, mantener API health y restaurar backup aislado si se requiere. Prohibido habilitar seguridad sintética fuera de loopback. Para futura producción, TLS, configuración del provider, flujo MFA, correo, pruebas de revocación, almacenamiento distribuido de intentos y rate limit, revisión de grants y secretos.
