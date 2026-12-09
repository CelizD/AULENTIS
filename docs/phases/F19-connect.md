# F19 — Connect: integraciones institucionales y webhooks

**AULENTIS · Plan de implementación v1.0 · Estado:** propuesta técnica; fase no cerrada.  
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F03, F09, F13–F18.  
**Situación comprobada / alcance actual:** Sin APIs externas verificadas ni credenciales CESUN.

## 01. Objetivo y alcance
Intercambiar información con sistemas autorizados de manera trazable y recuperable.

**Incluye / límites:** Conectores por contrato; Microsoft 365, Google Workspace, Moodle, sistemas escolares/contables o QSS solo si se autorizan.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F03, F09, F13–F18).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** connector_definitions, installations, secret_refs, external_ids, sync_jobs, sync_checkpoints, inbound_events, outbound_webhooks.

**Interfaces candidatas:** /connect/connectors, /installations, /sync, /webhooks, /reconcile; adaptadores versionados y tokens mínimos. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Secretos fuera de DB operativa/logs; allowlist de destinos y scopes; verificar firma y replay; idempotencia; no sincronizar campos sin mapeo aprobado.

## 04. Work breakdown y aceptación por bloque
Los identificadores F19.01–F19.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F19.01 — Inventario y contratos
- **RF-19.01 / prioridad:** Must.
- **Implementación:** Identificar sistemas, propietarios, permisos, API y cuotas; documentar fuente maestra, dirección, frecuencia y mapeo.
- **Entregable:** Contratos por integración y ADR de autorización.
- **AT-F19.01:** Sin API/permiso no hay conexión real; cada campo tiene dueño y propósito.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F19.02 — Adaptadores y credenciales
- **RF-19.02 / prioridad:** Must.
- **Implementación:** Crear interfaz de connector, sandbox/fake, secret manager y rotación; timeout, retry y circuit breaker.
- **Entregable:** Paquete integraciones y configuración segura.
- **AT-F19.02:** Credencial revocada falla de forma segura; logs no exponen token ni payload sensible.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F19.03 — Sincronización e identidades
- **RF-19.03 / prioridad:** Must.
- **Implementación:** Mapear IDs externos a internos por tenant, checkpoints, upsert y política de conflicto; reconciliar diferencias.
- **Entregable:** Worker y reporte de sincronización.
- **AT-F19.03:** Evento repetido no duplica registro; no se aplica actualización de otro tenant.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F19.04 — Webhooks seguros
- **RF-19.04 / prioridad:** Must.
- **Implementación:** Verificar firma/fecha, secreto vigente, límites, replay protection y destino; evitar SSRF con allowlist.
- **Entregable:** Endpoints y cola de eventos.
- **AT-F19.04:** Firma incorrecta, URL no permitida o replay se rechaza sin efecto.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F19.05 — Operación y recuperación
- **RF-19.05 / prioridad:** Must.
- **Implementación:** Monitorizar lag, errores, DLQ; pausa, reanudación, desconexión, revocación y replay auditado.
- **Entregable:** Runbook y panel de salud.
- **AT-F19.05:** Fallo de proveedor no pierde checkpoints; desconectar elimina acceso futuro sin borrar históricos.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F19.06 — Pruebas contractuales
- **RF-19.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Fixtures, sandbox autorizado, fallos de red, duplicados, cambios de contrato y conciliación; no depender de producción.
- **Entregable:** Suite y acta por conector.
- **AT-F19.06:** AT-X15: autenticación, autorización, idempotencia y recuperación verificados; integración sin contrato queda deshabilitada.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-19.01 | F19.01 | AT-F19.01: Inventario y contratos | Pendiente |
| RF-19.02 | F19.02 | AT-F19.02: Adaptadores y credenciales | Pendiente |
| RF-19.03 | F19.03 | AT-F19.03: Sincronización e identidades | Pendiente |
| RF-19.04 | F19.04 | AT-F19.04: Webhooks seguros | Pendiente |
| RF-19.05 | F19.05 | AT-F19.05: Operación y recuperación | Pendiente |
| RF-19.06 | F19.06 | AT-F19.06: Pruebas contractuales | Pendiente |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F19.01–F19.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F19.01 | — | — | No acreditado | Por asignar |
| F19.02 | — | — | No acreditado | Por asignar |
| F19.03 | — | — | No acreditado | Por asignar |
| F19.04 | — | — | No acreditado | Por asignar |
| F19.05 | — | — | No acreditado | Por asignar |
| F19.06 | — | — | No acreditado | Por asignar |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
