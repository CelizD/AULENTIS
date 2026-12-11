# F06 — Studio: constructor low-code de aplicaciones

**AULENTIS · Plan de implementación v1.0 · Estado:** propuesta técnica; fase no cerrada.  
**Base de referencia:** [Master Specification](../MASTER_SPECIFICATION.md), [Roadmap](../ROADMAP.md), [Arquitectura](../ARCHITECTURE.md), [Seguridad](../SECURITY.md).  
**Dependencias:** F02–F05.  
**Situación comprobada / alcance actual:** Constructor básico local y motor de validación; sin persistencia ni versiones reales.

## 01. Objetivo y alcance
Crear aplicaciones internas con esquemas, formularios y registros versionados, evitando programación arbitraria.

**Incluye / límites:** Campos, relaciones, vistas y registros. Las fórmulas generales llegan en F08 y los flujos durables en F09.

## 02. Condiciones de entrada
- Revisión del SHA base, interfaces existentes y estado real de dependencias (F02–F05).
- Decisiones técnicas y de negocio necesarias documentadas; fixtures sintéticos y responsables identificados.
- No inferir requisitos de CESUN ni introducir datos reales. Si existe bloqueo crítico, registrarlo antes de implementar.

## 03. Diseño técnico y contratos
**Modelo o artefactos objetivo:** apps, entities, schema_versions, fields, form_versions, views, records, record_revisions, relations.

**Interfaces candidatas:** /studio/apps, /schemas, /publish, /records, /views; revisión esperada y paginación. Las rutas son propuestas, no endpoints implementados; su contrato debe quedar versionado antes de integrarse.

**Reglas e invariantes:** Schema publicado es inmutable; cada registro referencia versión; cambios incompatibles exigen migración explícita; validación y permisos siempre en servidor.

## 04. Work breakdown y aceptación por bloque
Los identificadores F06.01–F06.06 son estables. Cada bloque requiere cambio real, prueba y referencia a evidencia. Prioridad Must; no introducir Should/Could hasta verificar el mínimo.

### F06.01 — Modelo y tipos
- **RF-06.01 / prioridad:** Must.
- **Implementación:** Definir campos text, integer, decimal, money, date, boolean, enum, relation, attachment y restricciones; limitar profundidad y tamaños.
- **Entregable:** Contrato de schema y catálogo de tipos.
- **AT-F06.01:** Rechazar claves duplicadas, campos reservados, relaciones externas y valores fuera de rango.
- **Evidencia:** contrato `@aulentis/domain/studio`, `node --test tests/studio.test.mjs` (5/5 local), CI 48555476379 / 48555528769 50/50. Ver [registro F06](../progress/F06_STUDIO.md). Estado: candidato.

### F06.02 — Editor y previsualización
- **RF-06.02 / prioridad:** Must.
- **Implementación:** Construir editor de campos, secciones, orden, validaciones, dependencias y visibilidad condicional con operadores allowlist.
- **Entregable:** UI Studio con borrador guardado.
- **AT-F06.02:** Previsualizar no crea registros reales; guardar conserva orden y validaciones.
- **Evidencia:** `node --test tests/studio-editor.test.mjs` 4/4 local; prueba real navegador en CI, guardado y recarga, visibilidad y ausencia de escrituras de registros. Candidato en PR #17.

### F06.03 — Publicación y versiones
- **RF-06.03 / prioridad:** Must.
- **Implementación:** Separar draft/published/retired; snapshot inmutable; comparar cambios compatibles y bloquear incompatibles sin plan.
- **Entregable:** Servicio publish y diff de versiones.
- **AT-F06.03:** Editar borrador no altera formulario publicado; registro antiguo se interpreta con su versión.
- **Evidencia:** CI #104/#105, SHA afa03245, ambos 25/25; migración 013 y pruebas HTTP/SQL. Ver registro F06.

### F06.04 — Registros y relaciones
- **RF-06.04 / prioridad:** Must.
- **Implementación:** CRUD autorizado, soft-delete según política, revisiones, relación tenant-safe, búsqueda y vistas tabla/Kanban/calendario.
- **Entregable:** API y UI de registro con historial.
- **AT-F06.04:** Validación idéntica para API e importador; revisión obsoleta devuelve conflicto sin pérdida.
- **Evidencia:** migración 014, journal de revisiones, API y UI institucional de registros, validación compartida, pruebas studio-records.test.mjs y studio-records.integration.mjs. Integrado a main b9f91f1; CI #108 aprobado.

### F06.05 — Permisos y cuotas
- **RF-06.05 / prioridad:** Must.
- **Implementación:** Aplicar lectura/escritura por app/registro/campo, límites de tamaño y número; ocultar campos en exportación.
- **Entregable:** Policies y pruebas negativas.
- **AT-F06.05:** Usuario no autorizado no accede a valor oculto ni mediante filtros o exportación.
- **Evidencia:** migración 015, grants y proyección en servidor, exportación JSON paginada y cuotas; pruebas studio-permissions.test.mjs y studio-records.integration.mjs. Integrado PR #18, CI #109/#110/#111 aprobado.

### F06.06 — Migración y pruebas
- **RF-06.06 / prioridad:** Must · puerta de cierre.
- **Implementación:** Definir mapeo versionado, simulación, ejecución por lote y rollback; probar ciclo crear→publicar→capturar→editar.
- **Entregable:** E2E y reporte de migración.
- **AT-F06.06:** AT-X03: nuevo schema no modifica historia; conflicto y acceso cruzado se rechazan.
- **Evidencia:** SQL 016, studio-migration.test.mjs, studio-migrations.integration.mjs (AT-X03 HTTP/SQL), [acta candidata](../progress/F06_CLOSURE_CANDIDATE.md). Cierre condicionado a CI y merge.

## 05. Casos de prueba y trazabilidad
| Requisito | Bloque | Caso | Resultado |
|---|---|---|---|
| RF-06.01 | F06.01 | AT-F06.01: Modelo y tipos | 5/5 locales; CI aprobado |
| RF-06.02 | F06.02 | AT-F06.02: Editor y previsualización | 4/4 locales; navegador CI aprobado (102/103) |
| RF-06.03 | F06.03 | AT-F06.03: Publicación y versiones | CI #104/#105 y main #111 aprobado |
| RF-06.04 | F06.04 | AT-F06.04: Registros y relaciones | main #108/#111 aprobado |
| RF-06.05 | F06.05 | AT-F06.05: Permisos y cuotas | CI #109/#110/#111 aprobado |
| RF-06.06 | F06.06 | AT-F06.06: Migración y pruebas | Candidato HTTP/SQL; pendiente CI |

Aplicar casos transversales de [Testing Specification](../specifications/TESTING_SPECIFICATION.md) según el dominio y las puertas comunes de [Release gates](../specifications/RELEASE_GATES.md). Las unitarias del prototipo no acreditan escenarios de integración, concurrencia, aislamiento ni piloto.

## 06. Entrega, migración y reversión
- Implementar en rama corta desde main; PR enlazado a bloques; versionar contratos, migraciones, documentación y pruebas.
- Antes de cualquier cambio de datos, probar upgrade y reversión en entorno aislado; nunca revertir destruyendo datos históricos. Feature flag de servidor si el módulo está incompleto.
- Ejecutar lint, typecheck, build, unitarias e integración/E2E según riesgo; adjuntar CI del SHA exacto, evidencia de pruebas negativas y revisión de dependencias.

## 07. Puerta de salida / acta
- [ ] Bloques F06.01–F06.06 implementados y trazados.
- [ ] Casos AT de esta fase y transversales aplicables ejecutados y aprobados.
- [ ] Contratos, riesgos, auditoría, permisos y documentación revisados.
- [ ] CI verde en SHA de cierre; rollback y soporte documentados.
- [ ] Acta con propietario, ingeniería y seguridad cuando corresponda; pendientes aceptados no pueden incluir riesgos críticos.

## 08. Registro de evidencias
| Bloque | PR / SHA | Pruebas | Estado | Responsable |
|---|---|---|---|---|
| F06.01 | PR #17 | Unitarias + CI main #111 | Integrado sandbox | Ingeniería |
| F06.02 | PR #17 | Editor y navegador | Integrado sandbox | Ingeniería |
| F06.03 | PR #17 | CI #104/#105 | Integrado sandbox | Ingeniería |
| F06.04 | PR #17 | CI main #108 | Integrado sandbox | Ingeniería |
| F06.05 | PR #18 | CI #109/#110/#111 | Integrado sandbox | Ingeniería |
| F06.06 | PR candidato | AT-X03 HTTP/SQL | Pendiente CI | Ingeniería |

No marcar una fase cerrada por la presencia de esta especificación. El código existente debe auditarse contra estos criterios antes de reclasificar cualquier bloque.
