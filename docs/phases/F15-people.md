# F15 — People: recursos humanos y permisos laborales

**AULENTIS · Plan de implementación v1.0 · Estado:** propuesta técnica; fase no cerrada.  
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F03, F09, F12.  
**Situación comprobada / alcance actual:** Plantilla local de permisos; sin expedientes, saldos ni integración nómina.

## 01. Objetivo y alcance
Administrar datos del personal y solicitudes con privacidad, reglas versionadas y segregación de acceso.

**Incluye / límites:** Expedientes mínimos, contratos, vacaciones, permisos e incidencias; no ejecutar nómina ni inferir política laboral.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F03, F09, F12).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** employees, employment_contracts, positions, leave_policies, leave_balances, leave_requests, incidents, training, document_expirations.

**Interfaces candidatas:** /people/employees, /contracts, /leave, /incidents, /training; /leave/{id}/approve; reportes por permiso. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Datos sensibles segregados; reglas laborales y retención aprobadas; ajustes de saldo auditados; no borrar históricos; empleado consulta su propio alcance.

## 04. Work breakdown y aceptación por bloque
Los identificadores F15.01–F15.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F15.01 — Expediente y ciclo de vida
- **RF-15.01 / prioridad:** Must.
- **Implementación:** Definir identificadores, puesto, departamento, alta/baja, contratos y versiones; separar datos sensibles de directorio.
- **Entregable:** Esquema y UI RH.
- **AT-F15.01:** Usuario general ve solo directorio permitido; baja conserva historia y revoca acceso según F03.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F15.02 — Políticas y saldos
- **RF-15.02 / prioridad:** Must.
- **Implementación:** Versionar reglas de vacaciones y permisos, unidad día/hora, vigencia, acumulación y excepciones; no inventar derechos institucionales.
- **Entregable:** Motor de saldo, libro de movimientos y pruebas.
- **AT-F15.02:** Misma política/fecha produce saldo reproducible; ajuste exige motivo y autorización.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F15.03 — Solicitudes y aprobación
- **RF-15.03 / prioridad:** Must.
- **Implementación:** Flujo de solicitud, revisión, aprobación/rechazo/cancelación; reserva de saldo, concurrencia y eventos.
- **Entregable:** API y bandeja RH.
- **AT-F15.03:** Dos solicitudes simultáneas no exceden saldo autorizado; rechazo libera reserva.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F15.04 — Incidencias y documentación
- **RF-15.04 / prioridad:** Must.
- **Implementación:** Registrar asistencia/incidencias, vencimientos y capacitación; adjuntos con clasificación, permisos y recordatorios.
- **Entregable:** Pantallas y notificaciones.
- **AT-F15.04:** Documento sensible no aparece en exportación genérica; vencimiento trazable.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F15.05 — Preparación de nómina
- **RF-15.05 / prioridad:** Must.
- **Implementación:** Preparar exportaciones con horas e incidencias aprobadas, periodo y totales; reconciliar con proveedor autorizado posteriormente.
- **Entregable:** Contrato de export y reporte de conciliación.
- **AT-F15.05:** Borradores o incidencias no aprobadas no ingresan al lote final; no se realiza pago.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F15.06 — Privacidad y aceptación
- **RF-15.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Pruebas de usuario propio, jefe, RH, auditor y otro tenant; retención, historial y excepciones.
- **Entregable:** Suite integrada y acta.
- **AT-F15.06:** AT-X01/02/06/11: permisos y saldos correctos; reglas laborales revisadas por responsable.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-15.01 | F15.01 | AT-F15.01: Expediente y ciclo de vida | Pendiente |
| RF-15.02 | F15.02 | AT-F15.02: Políticas y saldos | Pendiente |
| RF-15.03 | F15.03 | AT-F15.03: Solicitudes y aprobación | Pendiente |
| RF-15.04 | F15.04 | AT-F15.04: Incidencias y documentación | Pendiente |
| RF-15.05 | F15.05 | AT-F15.05: Preparación de nómina | Pendiente |
| RF-15.06 | F15.06 | AT-F15.06: Privacidad y aceptación | Pendiente |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F15.01–F15.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F15.01 | — | — | No acreditado | Por asignar |
| F15.02 | — | — | No acreditado | Por asignar |
| F15.03 | — | — | No acreditado | Por asignar |
| F15.04 | — | — | No acreditado | Por asignar |
| F15.05 | — | — | No acreditado | Por asignar |
| F15.06 | — | — | No acreditado | Por asignar |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
