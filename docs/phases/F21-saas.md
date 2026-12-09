# F21 — SaaS: planes, suscripciones y licenciamiento

**AULENTIS · Plan de implementación v1.0 · Estado:** propuesta técnica; fase no cerrada.  
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F04, F19.  
**Situación comprobada / alcance actual:** Modelo comercial conceptual; sin planes persistentes, precios aprobados o facturación.

## 01. Objetivo y alcance
Gestionar derechos de uso y ciclo comercial sin perder datos ni confundir cobro con autorización.

**Incluye / límites:** Planes, cuotas, suscripción, suspensión, exportación y soporte; cobros reales solo tras contrato y sandbox.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F04, F19).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** plan_versions, capabilities, entitlements, subscriptions, usage_counters, billing_events, invoices_refs, support_grants.

**Interfaces candidatas:** /platform/plans, /subscriptions, /entitlements, /usage, /billing/webhooks; separar operador SaaS de administrador institucional. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Derechos verificados en servidor; precios/versiones explícitos; no borrar datos por impago; acceso soporte excepcional, temporal y auditado; webhook firmado e idempotente.

## 04. Work breakdown y aceptación por bloque
Los identificadores F21.01–F21.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F21.01 — Planes y capacidades
- **RF-21.01 / prioridad:** Must.
- **Implementación:** Definir Essential/Professional/Enterprise como candidatos; catálogo versionado de módulos, límites y permisos.
- **Entregable:** Plan/entitlement engine y fixtures.
- **AT-F21.01:** Cambiar plan no altera versión contratada retroactivamente; módulo no contratado se bloquea en API.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F21.02 — Suscripción y onboarding
- **RF-21.02 / prioridad:** Must.
- **Implementación:** Estados trial/pending/active/grace/suspended/cancelled; activación idempotente y aprovisionamiento de institución.
- **Entregable:** Servicio y panel plataforma.
- **AT-F21.02:** Dos eventos simultáneos no crean suscripciones activas incompatibles.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F21.03 — Cuotas y derechos
- **RF-21.03 / prioridad:** Must.
- **Implementación:** Aplicar límites por campus, usuarios, registros, importaciones e IA con contadores consistentes y mensajes claros.
- **Entregable:** Guards y pruebas de concurrencia.
- **AT-F21.03:** Recurso que excede cuota se rechaza transaccionalmente; no se usa solo restricción de UI.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F21.04 — Facturación e integración
- **RF-21.04 / prioridad:** Must.
- **Implementación:** Aprobar proveedor, monedas, impuestos y contrato; adaptador sandbox, webhooks firmados y conciliación.
- **Entregable:** Integración de prueba y reporte financiero.
- **AT-F21.04:** Evento repetido no cobra/activa dos veces; estado incierto se reconcilia antes de acción irreversible.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F21.05 — Suspensión, salida y soporte
- **RF-21.05 / prioridad:** Must.
- **Implementación:** Definir gracia, solo lectura, exportación, cancelación, retención y grants excepcionales de soporte.
- **Entregable:** Runbook, API de export y auditoría.
- **AT-F21.05:** Suspender no destruye datos; grant expira y registra motivo/actor.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F21.06 — Pruebas comerciales
- **RF-21.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Simular renovación, cambio plan, cancelación, impago, reactivación y cuota concurrente; revisión comercial/legal.
- **Entregable:** Suite y acta.
- **AT-F21.06:** AT-X17: derechos y estado consistentes; cobros y contrato reales siguen deshabilitados sin autorización.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-21.01 | F21.01 | AT-F21.01: Planes y capacidades | Pendiente |
| RF-21.02 | F21.02 | AT-F21.02: Suscripción y onboarding | Pendiente |
| RF-21.03 | F21.03 | AT-F21.03: Cuotas y derechos | Pendiente |
| RF-21.04 | F21.04 | AT-F21.04: Facturación e integración | Pendiente |
| RF-21.05 | F21.05 | AT-F21.05: Suspensión, salida y soporte | Pendiente |
| RF-21.06 | F21.06 | AT-F21.06: Pruebas comerciales | Pendiente |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F21.01–F21.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F21.01 | — | — | No acreditado | Por asignar |
| F21.02 | — | — | No acreditado | Por asignar |
| F21.03 | — | — | No acreditado | Por asignar |
| F21.04 | — | — | No acreditado | Por asignar |
| F21.05 | — | — | No acreditado | Por asignar |
| F21.06 | — | — | No acreditado | Por asignar |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
