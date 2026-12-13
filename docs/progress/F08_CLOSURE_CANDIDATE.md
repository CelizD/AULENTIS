# Acta técnica candidata — F08 Motor de fórmulas

**Decisión:** candidato técnico sandbox, cierre institucional bloqueado. No autoriza datos reales, piloto ni producción. [Issue #37](https://github.com/CelizD/AULENTIS/issues/37) / [paridad v1](../specifications/FORMULA_PARITY_V1.md).

| RF / AT | Evidencia |
|---|---|
| F08.01 Lenguaje y tipos | PR #28 integrado, CI #135/#136/#137 |
| F08.02 Dinero y precisión | PR #30 integrado, CI #138/#139/#140 |
| F08.03 Dependencias | PR #32 integrado, CI #141/#142/#143 |
| F08.04 Evaluación y errores | PR #34 integrado, CI #144/#145/#146 |
| F08.05 Publicación y recálculo | PR #36, CI #147/#148 aprobados, integrado a main 58ac940; CI #151 aprobado |
| F08.06 Paridad / AT-X05 | PR #38 / issue #37, corpus/ref/runner/CI y pruebas de integración; CI #149/#150 originales, CI #152/#153 revisados y #154 main aprobados; integrado a main ac40e2d |

Verificación del candidato: 108/108 unitarias, 5/5 escenarios de integración PostgreSQL 16 (Studio F06.03/F06.04, exportación F07.06, F08.05 y F08.06), migración 023 desde 022 y reaplicación no-op. Lockfile congelado, format, typecheck, lint, build aprobados. Comparación independiente de XLSX sintético con Calc (no Microsoft Excel): 34 coincidentes, 9 diferencias explicadas sin aprobar institucionalmente, 0 inesperadas (43 salidas); pago docente ficticio 20/20; salvaguardas 5/5. Verificación opcional de recaptura exitosa. CI completo Docker/Keycloak y navegador del head original del PR #38 aprobado (#149/#150); CI del SHA actualizado y main aprobados (#152/#153/#154), no ejecutado localmente.

## Puertas aplicables

| Gate | Evidencia y pendiente |
|---|---|
| G01 | RF/BR/AT trazados; reglas reales de dominio y ejemplos autorizados pendientes |
| G02 | Contratos v1, sin DDL ni dependencia nueva en F08.06; PR #38 y SHA ac40e2d confirmados; revisión institucional pendiente |
| G03 | Calidad local verde; CI final de PR/main aprobado (#152/#153/#154) |
| G04 | Integración con MFA/aislamiento, presupuesto y rechazo de moneda mixta; revisión independiente y CI final pendientes |
| G05 | Resultados exactos y snapshots históricos, migración de base verificada; aceptación de datos y conciliación institucional pendientes |
| G06 | Comandos, reporte CI y procedimiento de reversión; carga, retención, DR y soporte productivo pendientes |
| G07 | F08.06 sin cambios UI; revisión manual de flujo/accesibilidad de F08.05 y F05 pendiente |
| G08 | Esta acta es candidata: CI main del SHA final aprobado; aceptación y firmas pendientes |

## Checklist de aceptación

- [x] Pruebas sintéticas exactas, reporte reproducible, diferencias nuevas bloquean CI.
- [x] Prueba persistente del flujo publicación/worker, idempotencia, historia e invalidación selectiva.
- [ ] Ejemplos anonimizados y autorizados, con importes esperados y fórmulas de Excel realmente verificados por dominio.
- [ ] Reglas de redondeo, nulos, monedas, porcentajes, errores y pago docente revisadas y formalmente aprobadas; las nueve diferencias explicadas se aceptan o se resuelven mediante cambios versionados.
- [ ] RF/AT, AT-X05 institucional y transversales aplicables acreditados en SHA final; CI main completo aprobado.
- [ ] Acta firmada por producto, ingeniería, dominio y seguridad según corresponda; riesgos, soporte y rollback revisados.

Ingeniería mantiene corpus, evidencia y revisión de cambios. Producto/dominio obtiene autorización, fixtures anonimizados y aprobación de reglas. Seguridad revisa permisos, aislamiento y operación antes de cualquier liberación. No sustituir pruebas institucionales por fixtures inventados.

## Operación y reversión

El bloque de aceptación añade herramientas de desarrollo y evidencia de CI, sin ruta, esquema ni cambio en cálculo de producción. Ante regresión, no publicar/activar ni actualizar la referencia para forzar verde: revisar salida inesperada, corregir y repetir CI; revertir el PR de pruebas si es necesario, sin borrar resultados históricos ni alterar DDL. En F08.05 detener el worker sandbox conforme a su contrato, preservar publicaciones y resultados append-only. Reglas de producción, carga, backup/retención, revisiones, piloto y recuperación real permanecen pendientes.
