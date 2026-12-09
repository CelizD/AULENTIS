# F03 — Identidad, sesiones y autorización

**AULENTIS · Plan de implementación v1.0 · Estado:** candidato probado; cierre formal bloqueado.
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F02.  
**Situación comprobada / alcance actual:** API opt-in sintética integrada a main mediante PR #11; CI Keycloak y main aprobados (69/69 pasos); condiciones de cierre abiertas en [issue #12](https://github.com/CelizD/AULENTIS/issues/12). Ver [evidencia](../progress/F03_SECURITY.md).

## 01. Objetivo y alcance
Establecer una frontera de confianza del servidor y revocación efectiva de acceso institucional.

**Incluye / límites:** OIDC, MFA, invitaciones y sesiones. Excluir facturación y datos académicos reales.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F02).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** Identidades proveedor, memberships, roles, permissions, grants, sessions, invitations, audit_events.

**Interfaces candidatas:** /auth/callback, /auth/logout, /me, /memberships, /sessions; OIDC Authorization Code + PKCE; cookies seguras según arquitectura aprobada. Rutas de alcance objetivo; el contrato de las implementadas se encuentra en ../specifications/API_CONTRACTS.md. No implica que todas las candidatas estén implementadas.

**Reglas e invariantes:** Validar firma/issuer/audience/exp/nonce/state; no aceptar roles o tenant de cabeceras sin verificar; privilegios requieren MFA según política; cambios de membresía invalidan acceso.

## 04. Work breakdown y aceptación por bloque
Los identificadores F03.01–F03.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F03.01 — Autenticación e identidad
- **RF-03.01 / prioridad:** Must.
- **Implementación:** Aprobar proveedor OIDC y flujo; configurar entorno de prueba, callbacks allowlist, cookies, CSRF y validación JWT.
- **Entregable:** ADR proveedor, adaptador y pruebas de tokens.
- **AT-F03.01:** Token vencido, firma incorrecta, callback no permitido y CSRF se rechazan.
- **Evidencia:** SHA 03b4b31, CI 48306218684/48306230483; main 458aca0, CI 48306818811; ver [dictamen y límites](../progress/F03_SECURITY.md).

### F03.02 — RBAC/ABAC y contexto
- **RF-03.02 / prioridad:** Must.
- **Implementación:** Catalogar permisos resource.action, scopes por institución/campus/departamento/registro/campo; guards API y consultas autorizadas.
- **Entregable:** Matriz roles y permisos, fixtures A/B y endpoints protegidos.
- **AT-F03.02:** Un rol sin permiso recibe 403; no hay filtración de existencia mediante acceso cruzado.
- **Evidencia:** SHA 03b4b31, CI 48306218684/48306230483; main 458aca0, CI 48306818811; ver [dictamen y límites](../progress/F03_SECURITY.md).

### F03.03 — MFA y revocación
- **RF-03.03 / prioridad:** Must.
- **Implementación:** Exigir MFA privilegiado, rotar sesión, imponer caducidad, revocar al suspender membresía y cerrar sesión global según contrato proveedor.
- **Entregable:** Flujos de seguridad y pruebas de sesión.
- **AT-F03.03:** Membresía suspendida, sesión revocada y MFA ausente impiden mutaciones privilegiadas.
- **Evidencia:** SHA 03b4b31, CI 48306218684/48306230483; main 458aca0, CI 48306818811; ver [dictamen y límites](../progress/F03_SECURITY.md).

### F03.04 — Invitaciones y recuperación
- **RF-03.04 / prioridad:** Must.
- **Implementación:** Invitaciones de un solo uso con expiración y tenant; recuperación sin enumeración; límites y notificación de cambios críticos.
- **Entregable:** Endpoints y UI de recuperación; pruebas de abuso.
- **AT-F03.04:** Token usado, caducado o de otro tenant no se acepta; respuesta genérica evita enumeración.
- **Evidencia:** SHA 03b4b31, CI 48306218684/48306230483; main 458aca0, CI 48306818811; ver [dictamen y límites](../progress/F03_SECURITY.md).

### F03.05 — Auditoría y protección de borde
- **RF-03.05 / prioridad:** Must.
- **Implementación:** Auditar denegaciones, inicio/cierre y cambios de privilegio; redacción, rate limits, CSP, CORS y manejo seguro de errores.
- **Entregable:** Threat model y reglas de protección.
- **AT-F03.05:** Logs no incluyen tokens ni contraseñas; payloads maliciosos y exceso de intentos se rechazan.
- **Evidencia:** SHA 03b4b31, CI 48306218684/48306230483; main 458aca0, CI 48306818811; ver [dictamen y límites](../progress/F03_SECURITY.md).

### F03.06 — Verificación integrada
- **RF-03.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Probar sesión completa web→API→DB con proveedor de prueba real, revocación y aislamiento; documentar break-glass si se aprueba.
- **Entregable:** Reporte de pruebas, evidencias CI y acta F03.
- **AT-F03.06:** AT-X01/02/06/10 pasan; ningún bypass de autenticación se acepta en staging o producción.
- **Evidencia:** SHA 03b4b31, CI 48306218684/48306230483; main 458aca0, CI 48306818811; ver [dictamen y límites](../progress/F03_SECURITY.md).

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-03.01 | F03.01 | AT-F03.01: Autenticación e identidad | PASS en alcance probado; requisitos adicionales pendientes |
| RF-03.02 | F03.02 | AT-F03.02: RBAC/ABAC y contexto | PASS en alcance probado; requisitos adicionales pendientes |
| RF-03.03 | F03.03 | AT-F03.03: MFA y revocación | PASS en alcance probado; requisitos adicionales pendientes |
| RF-03.04 | F03.04 | AT-F03.04: Invitaciones y recuperación | PASS en alcance probado; requisitos adicionales pendientes |
| RF-03.05 | F03.05 | AT-F03.05: Auditoría y protección de borde | PASS en alcance probado; requisitos adicionales pendientes |
| RF-03.06 | F03.06 | AT-F03.06: Verificación integrada | BLOQUEADO: AT transversales completos y aprobación de seguridad pendientes |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F03.01–F03.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F03.01 | PR #11 / 03b4b31 | pnpm test:db; [dictamen](../progress/F03_SECURITY.md) | PASS en alcance probado; requisitos adicionales pendientes | Ingeniería / seguridad |
| F03.02 | PR #11 / 03b4b31 | pnpm test:db; [dictamen](../progress/F03_SECURITY.md) | PASS en alcance probado; requisitos adicionales pendientes | Ingeniería / seguridad |
| F03.03 | PR #11 / 03b4b31 | pnpm test:db; [dictamen](../progress/F03_SECURITY.md) | PASS en alcance probado; requisitos adicionales pendientes | Ingeniería / seguridad |
| F03.04 | PR #11 / 03b4b31 | pnpm test:db; [dictamen](../progress/F03_SECURITY.md) | PASS en alcance probado; requisitos adicionales pendientes | Ingeniería / seguridad |
| F03.05 | PR #11 / 03b4b31 | pnpm test:db; [dictamen](../progress/F03_SECURITY.md) | PASS en alcance probado; requisitos adicionales pendientes | Ingeniería / seguridad |
| F03.06 | PR #11 / 03b4b31 | pnpm test:db; [dictamen](../progress/F03_SECURITY.md) | BLOQUEADO: AT transversales completos y aprobación de seguridad pendientes | Ingeniería / seguridad |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
