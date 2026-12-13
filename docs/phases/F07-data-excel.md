# F07 — Data: importaciones y exportaciones Excel

**AULENTIS · Plan de implementación v1.0 · Estado:** candidato técnico sandbox; fase no cerrada.
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F06.  
**Situación comprobada / alcance actual:** F07.01–06 integrados en main; CI #132/#133/#134 aprobados, cola durable de exportación, descargas auditadas y prueba Excel→Studio. No producción; [acta candidata](../progress/F07_CLOSURE_CANDIDATE.md).

## 01. Objetivo y alcance
Migrar hojas de cálculo a datos validados, trazables y reconciliados sin ejecutar contenido activo.

**Incluye / límites:** XLSX/CSV y exportaciones; no ejecutar VBA, DDE, fórmulas, conexiones remotas ni archivos con macros.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F06).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** import_jobs, import_files, sheet_mappings, staged_rows, import_errors, batches, record_links, exports.

**Interfaces candidatas:** POST /imports, /mapping, /preview, /commit, /cancel; GET /imports/{id}/errors; /exports. Estado uploaded→mapped→validated→committing→committed/failed/cancelled. Las rutas concretas versionadas y límites se detallan en el [registro F07](../progress/F07_DATA.md) y los [contratos API](../specifications/API_CONTRACTS.md).

**Reglas e invariantes:** Previsualizar no escribe registros; commit idempotente con revisión de schema; fila y lote trazables; límites antes/después de descompresión; neutralizar fórmulas en CSV.

## 04. Work breakdown y aceptación por bloque
Los identificadores F07.01–F07.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F07.01 — Ingesta segura
- **RF-07.01 / prioridad:** Must.
- **Implementación:** Validar extensión y firma, MIME, tamaño, ZIP expandido, hojas/filas/celdas, contraseña y macros; cuarentena y hash SHA-256.
- **Entregable:** Adaptador streaming con cuotas configurables.
- **AT-F07.01:** Archivo excedido, cifrado, macro o estructura maliciosa se rechaza sin persistir registros.
- **Evidencia:** SQL 017, API de inspección, tests/import-ingest.test.mjs y apps/api/tests/import-ingest.integration.mjs; [registro F07.01](../progress/F07_DATA.md). PR #20 integrado a main, CI #115/#116/#117 aprobado para sandbox.

### F07.02 — Análisis y mapeo
- **RF-07.02 / prioridad:** Must.
- **Implementación:** Detectar hojas, encabezados duplicados, fechas Excel 1900/1904, separadores, números, celdas complejas y fórmulas no admitidas; mapeo explícito.
- **Entregable:** UI de selección de hoja, mapa versionado y diagnóstico.
- **AT-F07.02:** Fixture multihoja con fecha y decimal ambiguos pide decisión; no convierte silenciosamente.
- **Evidencia:** SQL 018, UI /auth/imports, tests/import-mapping.test.mjs y apps/api/tests/import-mapping.integration.mjs; [registro F07](../progress/F07_DATA.md). PR #21 integrado a main, CI #118/#119/#120 aprobado sandbox.

### F07.03 — Staging y validación
- **RF-07.03 / prioridad:** Must.
- **Implementación:** Normalizar mediante schema_version, claves naturales aprobadas y estrategia duplicados (rechazar/actualizar explícito); mostrar errores por celda.
- **Entregable:** Staging por lote y reporte descargable.
- **AT-F07.03:** Fila inválida informa hoja/fila/columna/código; previsualizar no altera destino.
- **Evidencia:** SQL 019, UI /auth/imports, tests/import-staging.test.mjs y apps/api/tests/import-staging.integration.mjs; [registro F07](../progress/F07_DATA.md). PR #22 integrado a main, CI #121/#122/#123 aprobado sandbox.

### F07.04 — Confirmación transaccional
- **RF-07.04 / prioridad:** Must.
- **Implementación:** Verificar versión, permisos y hash; usar idempotency key, modo atómico por defecto y política de parcialidad aprobada.
- **Entregable:** Worker y API commit/cancel, control de concurrencia.
- **AT-F07.04:** Repetir solicitud no duplica; versión obsoleta o fallo transaccional impide escrituras parciales no autorizadas.
- **Evidencia:** SQL 020, API commit/cancel/result, tests/import-confirm.test.mjs y apps/api/tests/import-confirm.integration.mjs; PR #23 integrado a main (0162003), CI #127/#128 aprobado sandbox. Ejecutor síncrono atómico con límite 100; worker durable pendiente.

### F07.05 — Reconciliación y reversión
- **RF-07.05 / prioridad:** Must.
- **Implementación:** Relacionar origen-destino, conteos, importes exactos, errores, ajustes y procedencia; revertir solo sin cambios posteriores o mediante compensación.
- **Entregable:** Reporte de lote, historial y acción rollback autorizada.
- **AT-F07.05:** Conteos e importes fuente/destino coinciden; reversión insegura se bloquea.
- **Evidencia:** SQL 021, API report/rollback/import-batches y UI /auth/imports; tests/import-reconciliation.test.mjs y apps/api/tests/import-reconciliation.integration.mjs. PR #24 integrado a main 5763ad4, CI #129/#130/#131 aprobado sandbox. Los lotes anteriores carecen del resumen independiente de origen y se etiquetan explícitamente.

### F07.06 — Exportaciones y pruebas
- **RF-07.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** CSV/XLSX con filtros autorizados, límites, formatos locales explícitos, escapado de fórmulas y descargas auditadas.
- **Entregable:** Export worker, fixtures válidos/invalidos y E2E Excel→Studio.
- **AT-F07.06:** AT-X04: reintento idempotente, exportación sin datos ajenos ni fórmulas ejecutables.
- **Evidencia:** [Issue #25](https://github.com/CelizD/AULENTIS/issues/25), SQL 022, API /api/v1/exports, UI /auth/exports, worker opt-in; tests/secure-exports.test.mjs y apps/api/tests/secure-exports.integration.mjs (AT-X04). PR #26 integrado a main c9fc5fa, CI #132/#133/#134 aprobados sandbox. Cierre formal sujeto al acta.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-07.01 | F07.01 | AT-F07.01: Ingesta segura | Aprobado sandbox (PR #20) |
| RF-07.02 | F07.02 | AT-F07.02: Análisis y mapeo | Aprobado sandbox (PR #21) |
| RF-07.03 | F07.03 | AT-F07.03: Staging y validación | Aprobado sandbox (PR #22) |
| RF-07.04 | F07.04 | AT-F07.04: Confirmación transaccional | Aprobado sandbox (PR #23) |
| RF-07.05 | F07.05 | AT-F07.05: Reconciliación y reversión | Aprobado sandbox (PR #24) |
| RF-07.06 | F07.06 | AT-F07.06: Exportaciones y pruebas | Aprobado sandbox (PR #26) |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F07.01–F07.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F07.01 | PR #20 / 9258c34 | CI #115/#116/#117 | Aprobado sandbox | Ingeniería |
| F07.02 | PR #21 / 935bf27 | CI #118/#119/#120 | Aprobado sandbox | Ingeniería |
| F07.03 | PR #22 / bfb2eb7 | CI #121/#122/#123 | Aprobado sandbox | Ingeniería |
| F07.04 | PR #23 / 0162003 | CI #127/#128 | Aprobado sandbox | Ingeniería |
| F07.05 | PR #24 / 5763ad4 | CI #129/#130/#131 | Aprobado sandbox | Ingeniería |
| F07.06 | PR #26 / c9fc5fa | CI #132/#133/#134, HTTP/SQL Excel→Studio→exportación | Aprobado sandbox | Ingeniería |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
