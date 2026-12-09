# F16 — Finance: presupuestos, compras y pagos docentes

**AULENTIS · Plan de implementación v1.0 · Estado:** propuesta técnica; fase no cerrada.  
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F08, F09, F13, F15.  
**Situación comprobada / alcance actual:** Plantillas de compras y horas; cálculo básico entero de centavos. Sin libro presupuestario ni conciliación persistente.

## 01. Objetivo y alcance
Automatizar la preparación de decisiones y registros financieros sin reemplazar la contabilidad ni autorizar desembolsos autónomos.

**Incluye / límites:** Presupuesto, solicitudes, órdenes, recepción, comprobación y cálculo docente; no nómina fiscal, banca ni pago real.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F08, F09, F13, F15).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** budgets, budget_versions, budget_lines, commitments, movements, suppliers, quotes, purchase_orders, receipts, teacher_rate_versions, payment_batches.

**Interfaces candidatas:** /finance/budgets, /commitments, /purchases, /receipts, /teacher-payments/preview|approve|export; idempotencia y control de revisión. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Dinero exacto en unidades menores y moneda; compromiso/consumo/reverso rastreables; sin sobrepresupuesto salvo excepción autorizada; separar solicitante y aprobador; no editar movimientos aprobados.

## 04. Work breakdown y aceptación por bloque
Los identificadores F16.01–F16.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F16.01 — Libro presupuestario
- **RF-16.01 / prioridad:** Must.
- **Implementación:** Modelar ejercicio, área, partida, monto aprobado, comprometido, ejercido y disponible; movimientos append-only y reversos.
- **Entregable:** DDL, motor budget y pruebas de conservación.
- **AT-F16.01:** Disponible=aprobado−comprometido−ejercido según política; reverso referencia original; no se mezclan monedas.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F16.02 — Compras y proveedores
- **RF-16.02 / prioridad:** Must.
- **Implementación:** Catálogo autorizado, solicitud, cotizaciones, comparación, autorización y orden con snapshots de precio y condiciones.
- **Entregable:** API y UI de compras.
- **AT-F16.02:** Orden no se emite sin autorización requerida; cambios de precio no alteran orden histórica.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F16.03 — Compromiso y recepción
- **RF-16.03 / prioridad:** Must.
- **Implementación:** Reservar presupuesto transaccionalmente, convertir compromiso al recibir/ejercer, manejar recepción parcial, cancelación y diferencia.
- **Entregable:** Servicio transaccional y pruebas de carrera.
- **AT-F16.03:** Dos compras simultáneas no exceden presupuesto; recepción parcial conserva saldo correcto.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F16.04 — Pago a docentes
- **RF-16.04 / prioridad:** Must.
- **Implementación:** Versionar tarifas y unidades, horas válidas, incidencias, ajustes y redondeo aprobado; generar lote preview/review/approved/exported.
- **Entregable:** Motor de cálculo y trazabilidad por concepto.
- **AT-F16.04:** Importe reproduce horas×tarifa con reglas vigentes; corrección genera ajuste, no mutación histórica.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F16.05 — Autorizaciones y conciliación
- **RF-16.05 / prioridad:** Must.
- **Implementación:** Aplicar límites, segregación, excepciones y evidencia; exportar lote y conciliar con contabilidad externa sin ejecutar transferencias.
- **Entregable:** Matriz financiera y reporte conciliado.
- **AT-F16.05:** Autoaprobación prohibida según política; cada diferencia tiene causa o bloqueo.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

### F16.06 — Pruebas financieras
- **RF-16.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Casos centavos, moneda, redondeo, concurrentes, reversos, duplicados, periodo cerrado y autorización negativa.
- **Entregable:** Golden tests, conciliación y acta de finanzas.
- **AT-F16.06:** AT-X05/06/13: totales exactos y trazables; sin gasto no autorizado ni pago automático.
- **Evidencia:** pendiente; registrar commit, ruta de prueba, comando y resultado. Estado: no acreditado.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-16.01 | F16.01 | AT-F16.01: Libro presupuestario | Pendiente |
| RF-16.02 | F16.02 | AT-F16.02: Compras y proveedores | Pendiente |
| RF-16.03 | F16.03 | AT-F16.03: Compromiso y recepción | Pendiente |
| RF-16.04 | F16.04 | AT-F16.04: Pago a docentes | Pendiente |
| RF-16.05 | F16.05 | AT-F16.05: Autorizaciones y conciliación | Pendiente |
| RF-16.06 | F16.06 | AT-F16.06: Pruebas financieras | Pendiente |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F16.01–F16.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F16.01 | — | — | No acreditado | Por asignar |
| F16.02 | — | — | No acreditado | Por asignar |
| F16.03 | — | — | No acreditado | Por asignar |
| F16.04 | — | — | No acreditado | Por asignar |
| F16.05 | — | — | No acreditado | Por asignar |
| F16.06 | — | — | No acreditado | Por asignar |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
