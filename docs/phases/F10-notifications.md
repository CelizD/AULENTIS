# F10 — Notificaciones, recordatorios y preferencias

**AULENTIS · Plan de implementación v1.0 · Estado:** F10.03 candidato sandbox; fase no cerrada.
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F09.  
**Situación comprobada / alcance actual:** F10.01 catálogo cerrado, audiencia derivada de F09, preferencias versionadas y formulario propio, con vista previa sin efectos. F10.02 plantillas versionadas, localizadas y editor con preview sintético. F10.03 captura outbox, worker sintético con leases, retries, circuito y DLQ. Sin entregas reales.

## 01. Objetivo y alcance
Enviar avisos autorizados de forma confiable sin divulgar información sensible.

**Incluye / límites:** Correo y centro de notificaciones; SMS/push sujetos a proveedor y consentimiento.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F09).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** notification_templates, preferences, outbox, deliveries, attempts, suppression, reminders.

**Interfaces candidatas:** /notifications, /preferences, /templates, /deliveries; adaptador send y webhook de entrega verificado. F10.01 implementa preferencias y vista previa de audiencia; F10.02 incorpora plantillas y editor; F10.03 API operativa de entregas/replay y worker; las rutas restantes son propuestas. Ver [audiencia v1](../specifications/NOTIFICATION_AUDIENCE_V1.md) [plantillas v1](../specifications/NOTIFICATION_TEMPLATES_V1.md) y [outbox v1](../specifications/NOTIFICATION_OUTBOX_V1.md).

**Reglas e invariantes:** Separar evento de entrega; plantillas versionadas; payload mínimo; deduplicación por destinatario/canal/evento; no incluir datos sensibles en asunto.

## 04. Work breakdown y aceptación por bloque
Los identificadores F10.01–F10.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F10.01 — Eventos y destinatarios
- **RF-10.01 / prioridad:** Must.
- **Implementación:** Definir catálogo de eventos, reglas de audiencia, preferencias y excepciones obligatorias aprobadas.
- **Entregable:** Contrato y matriz evento→destinatario.
- **AT-F10.01:** Destinatario fuera de ámbito no recibe mensaje; preferencias se respetan.
- **Evidencia:** [audiencia v1](../specifications/NOTIFICATION_AUDIENCE_V1.md), migración 029, tests/notification-policy.test.mjs, apps/api/tests/notification-audience.integration.mjs y [progreso F10](../progress/F10_NOTIFICATIONS.md). Integrado PR #48; CI #175/#176 aprobados; aceptación institucional pendiente.

### F10.02 — Plantillas y localización
- **RF-10.02 / prioridad:** Must.
- **Implementación:** Crear renderizado seguro, traducción, vista previa y versiones; escape de contenido.
- **Entregable:** Editor de plantillas y fixtures.
- **AT-F10.02:** Variables desconocidas fallan; HTML no permite scripts ni links arbitrarios.
- **Evidencia:** [plantillas v1](../specifications/NOTIFICATION_TEMPLATES_V1.md), migración 030, tests/notification-templates.test.mjs, apps/api/tests/notification-templates.integration.mjs, [progreso F10](../progress/F10_NOTIFICATIONS.md). Integrado PR #49; CI #180/#181 aprobados; aceptación institucional pendiente.

### F10.03 — Outbox y worker
- **RF-10.03 / prioridad:** Must.
- **Implementación:** Procesar entregas con identificador estable, retries, límites y circuit breaker; DLQ y replay autorizado.
- **Entregable:** Worker y pruebas de fallo.
- **AT-F10.03:** Timeout no pierde evento; retry no duplica entrega lógica.
- **Evidencia:** [outbox v1](../specifications/NOTIFICATION_OUTBOX_V1.md), migración 031, apps/api/tests/notification-outbox.integration.mjs. Candidato sandbox; CI remoto pendiente.

### F10.04 — Programación
- **RF-10.04 / prioridad:** Must.
- **Implementación:** Calcular vencimientos en zona IANA, horarios de silencio y escalamiento; guardar instantes UTC.
- **Entregable:** Scheduler y casos DST.
- **AT-F10.04:** Recordatorio se dispara una vez aunque cambie hora local o worker reinicie.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F10.05 — Bandeja y seguimiento
- **RF-10.05 / prioridad:** Must.
- **Implementación:** Mostrar leídas/no leídas, filtros, historial de entrega y links reautorizados; purga según retención.
- **Entregable:** UI y API con paginación.
- **AT-F10.05:** Enlace a recurso revocado deniega acceso; marcar leído no afecta a otros usuarios.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F10.06 — Integración y aceptación
- **RF-10.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Probar adaptador fake y sandbox autorizado, firma de webhook, fallos y opt-out.
- **Entregable:** Reporte de entrega y runbook.
- **AT-F10.06:** AT-X07: evento trazable hasta entrega/fracaso definitivo; mensajes no exponen datos indebidos.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-10.01 | F10.01 | AT-F10.01: Eventos y destinatarios | Integrado PR #48; CI #175/#176 aprobados |
| RF-10.02 | F10.02 | AT-F10.02: Plantillas y localización | Integrado PR #49; CI #180/#181 aprobados |
| RF-10.03 | F10.03 | AT-F10.03: Outbox y worker | Candidato sandbox; CI pendiente |
| RF-10.04 | F10.04 | AT-F10.04: Programación | Pendiente |
| RF-10.05 | F10.05 | AT-F10.05: Bandeja y seguimiento | Pendiente |
| RF-10.06 | F10.06 | AT-F10.06: Integración y aceptación | Pendiente |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F10.01–F10.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F10.01 | PR #48 / 54f8cd6 | Unitarias, HTTP, PostgreSQL, RLS y guard | Integrado; CI #175/#176 aprobados | Ingeniería |
| F10.02 | PR #49 / 5742d64 | Renderer, HTTP, PostgreSQL, RLS, upgrade, CAS | Integrado; CI #180/#181 aprobados | Ingeniería |
| F10.03 | Rama feat/f10-notification-outbox | HTTP/DB, leases, retry, DLQ, circuit, RLS, upgrade | Candidato; CI pendiente | Ingeniería |
| F10.04 | — | — | No acreditado | Por asignar |
| F10.05 | — | — | No acreditado | Por asignar |
| F10.06 | — | — | No acreditado | Por asignar |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
