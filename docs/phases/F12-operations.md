# F12 — Operations: solicitudes y gestión administrativa

**AULENTIS · Plan de implementación v1.0 · Estado:** propuesta técnica; fase no cerrada.  
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F09–F11.  
**Situación comprobada / alcance actual:** Plantillas locales de solicitudes y compras; no hay calendario ni responsabilidades durables.

## 01. Objetivo y alcance
Ofrecer procesos transversales de solicitudes, reservas y compromisos con trazabilidad.

**Incluye / límites:** Solicitudes, actividades, proyectos, reuniones, espacios y documentos; compras detalladas F16.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F09–F11).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** requests, request_types, assignments, tasks, projects, meetings, agreements, reservations, attachments.

**Interfaces candidatas:** /requests, /tasks, /projects, /meetings, /reservations; /requests/{id}/submit|cancel|close. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Estados y transiciones explícitos; vencimiento con zona; reservas concurrentes sin solapamiento; adjuntos protegidos; historial inmutable.

## 04. Work breakdown y aceptación por bloque
Los identificadores F12.01–F12.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F12.01 — Solicitudes y catálogo
- **RF-12.01 / prioridad:** Must.
- **Implementación:** Modelar tipo, campos, prioridad, solicitante, responsable, SLA y referencia a Studio/Flow.
- **Entregable:** Catálogo y API de solicitudes.
- **AT-F12.01:** Tipo desactivado no admite nuevos casos; borrador ajeno no se visualiza.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F12.02 — Bandejas y seguimiento
- **RF-12.02 / prioridad:** Must.
- **Implementación:** Vistas mis solicitudes, asignadas y departamentales; comentarios, anexos, reasignación auditada.
- **Entregable:** UI de bandejas y actividad.
- **AT-F12.02:** Reasignar exige permiso y no pierde historial ni plazos.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F12.03 — Proyectos y acuerdos
- **RF-12.03 / prioridad:** Must.
- **Implementación:** Actividades, responsables, reuniones, acuerdos, dependencias y fechas; seguimiento de compromisos.
- **Entregable:** API y tablero de proyectos.
- **AT-F12.03:** Cierre registra resolución y responsable; no hay ciclos de dependencia no permitidos.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F12.04 — Reservas y calendario
- **RF-12.04 / prioridad:** Must.
- **Implementación:** Reservar espacio/horario con capacidad, disponibilidad y exclusión de intervalos; cancelar y notificar.
- **Entregable:** Calendario y constraints transaccionales.
- **AT-F12.04:** Dos reservas concurrentes del mismo espacio no se confirman; intervalos contiguos válidos.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F12.05 — Documentos y búsqueda
- **RF-12.05 / prioridad:** Must.
- **Implementación:** Vincular adjuntos con cuotas, hash, permisos, escaneo y retención; búsqueda autorizada.
- **Entregable:** Servicio de archivos y UI.
- **AT-F12.05:** Descarga de adjunto ajeno denegada; archivo no validado queda en cuarentena.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F12.06 — Demostración y cierre
- **RF-12.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Ejecutar caso Excel→solicitud→autorización→notificación→reporte con dos tenants sintéticos.
- **Entregable:** E2E, evidencia y métricas de ciclo.
- **AT-F12.06:** AT-X03/04/06/07/11 pasan; flujo completo sin intervención manual de datos.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-12.01 | F12.01 | AT-F12.01: Solicitudes y catálogo | Pendiente |
| RF-12.02 | F12.02 | AT-F12.02: Bandejas y seguimiento | Pendiente |
| RF-12.03 | F12.03 | AT-F12.03: Proyectos y acuerdos | Pendiente |
| RF-12.04 | F12.04 | AT-F12.04: Reservas y calendario | Pendiente |
| RF-12.05 | F12.05 | AT-F12.05: Documentos y búsqueda | Pendiente |
| RF-12.06 | F12.06 | AT-F12.06: Demostración y cierre | Pendiente |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F12.01–F12.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F12.01 | — | — | No acreditado | Por asignar |
| F12.02 | — | — | No acreditado | Por asignar |
| F12.03 | — | — | No acreditado | Por asignar |
| F12.04 | — | — | No acreditado | Por asignar |
| F12.05 | — | — | No acreditado | Por asignar |
| F12.06 | — | — | No acreditado | Por asignar |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
