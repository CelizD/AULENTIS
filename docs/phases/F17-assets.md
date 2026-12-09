# F17 — Assets: infraestructura, inventario y mantenimiento

**AULENTIS · Plan de implementación v1.0 · Estado:** propuesta técnica; fase no cerrada.  
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F04, F12.  
**Situación comprobada / alcance actual:** Plantilla local de incidencias de mantenimiento; no inventario ni órdenes durables.

## 01. Objetivo y alcance
Gestionar recursos físicos y órdenes de mantenimiento, con opción de integrar QSS si se autoriza.

**Incluye / límites:** Activos, ubicaciones, salones, QR, movimientos, mantenimiento y refacciones básicas.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F04, F12).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** assets, asset_types, locations, room_capabilities, assignments, movements, work_orders, preventive_plans, parts.

**Interfaces candidatas:** /assets, /locations, /rooms, /movements, /work-orders, /maintenance-plans; QR opaco con acceso controlado. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Identificador único por institución; historial de ubicación inmutable; órdenes con estados válidos; QR no revela datos internos sin permiso.

## 04. Work breakdown y aceptación por bloque
Los identificadores F17.01–F17.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F17.01 — Catálogo e infraestructura
- **RF-17.01 / prioridad:** Must.
- **Implementación:** Modelar edificio, aula, capacidad, características, tipo de equipo, serie y estado; vincular disponibilidad a F14.
- **Entregable:** DDL, API e inventario UI.
- **AT-F17.01:** Código duplicado por tenant rechazado; capacidad inválida bloqueada; dato de aula sincronizado con planeación.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F17.02 — QR y acceso
- **RF-17.02 / prioridad:** Must.
- **Implementación:** Generar identificador opaco y revocable; ruta de reporte público mínimo solo si se aprueba; no exponer inventario.
- **Entregable:** Etiquetas y servicio de resolución QR.
- **AT-F17.02:** QR revocado no revela detalle; usuario no autorizado no consulta datos privados.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F17.03 — Asignaciones y movimientos
- **RF-17.03 / prioridad:** Must.
- **Implementación:** Registrar custodio/ubicación, traslado, préstamo, devolución y baja; movimientos históricos y revisión concurrente.
- **Entregable:** Libro de movimientos y UI.
- **AT-F17.03:** Activo no está en dos ubicaciones simultáneamente; baja preserva historial.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F17.04 — Órdenes de trabajo
- **RF-17.04 / prioridad:** Must.
- **Implementación:** Flujo reportada→asignada→en_proceso→resuelta→cerrada; responsables, evidencias, tiempos y reapertura.
- **Entregable:** API y bandeja técnica.
- **AT-F17.04:** Transición inválida bloqueada; cierre exige evidencia y autorización configurada.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F17.05 — Mantenimiento preventivo
- **RF-17.05 / prioridad:** Must.
- **Implementación:** Planificar frecuencias y vencimientos, checklists, repuestos y notificaciones; idempotencia en generación de órdenes.
- **Entregable:** Scheduler, plan y reportes.
- **AT-F17.05:** Mismo vencimiento no genera dos órdenes; atraso visible y trazable.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F17.06 — Integración QSS y cierre
- **RF-17.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Comparar alcance y decidir construir/adaptar mediante ADR; sandbox solo con permiso; validar reportes y aislamiento.
- **Entregable:** ADR, contrato candidato y suite integrada.
- **AT-F17.06:** AT-X01/06/14: historial y reservas consistentes; no se transfiere información a QSS sin acuerdo.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-17.01 | F17.01 | AT-F17.01: Catálogo e infraestructura | Pendiente |
| RF-17.02 | F17.02 | AT-F17.02: QR y acceso | Pendiente |
| RF-17.03 | F17.03 | AT-F17.03: Asignaciones y movimientos | Pendiente |
| RF-17.04 | F17.04 | AT-F17.04: Órdenes de trabajo | Pendiente |
| RF-17.05 | F17.05 | AT-F17.05: Mantenimiento preventivo | Pendiente |
| RF-17.06 | F17.06 | AT-F17.06: Integración QSS y cierre | Pendiente |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F17.01–F17.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F17.01 | — | — | No acreditado | Por asignar |
| F17.02 | — | — | No acreditado | Por asignar |
| F17.03 | — | — | No acreditado | Por asignar |
| F17.04 | — | — | No acreditado | Por asignar |
| F17.05 | — | — | No acreditado | Por asignar |
| F17.06 | — | — | No acreditado | Por asignar |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
