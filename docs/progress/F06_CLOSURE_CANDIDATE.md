# Acta técnica — F06 Studio
Alcance: sandbox sintético, API institucional y editor demo; no piloto ni producción. Base validada: main 1f503d19d29d266074eb75d670a179525acede8b. Decisión: candidato de cierre sujeto a CI íntegro del candidato, aprobación del propietario para integrar y CI de main. El PR de cierre registra SHA exacto y resultados; no se afirma certificación externa.

| Bloque | Evidencia | Criterio |
|---|---|---|
| F06.01 | tests/studio.test.mjs; CI 48555476379/48555528769 y main #111 | Contrato y validación |
| F06.02 | tests/studio-editor.test.mjs y tests/browser-ui.mjs; main #111 | Borrador local y preview |
| F06.03 | 013, studio.integration.mjs; CI #104/#105 y main #111 | Versión inmutable |
| F06.04 | 014, studio-records.integration.mjs; PR #17 y main #108/#111 | Registros, relaciones, conflicto |
| F06.05 | 015, studio-permissions.test.mjs y studio-records.integration.mjs; PR #18, CI #109/#110/#111 | ACL y cuotas |
| F06.06 | 016, studio-migration.test.mjs y studio-migrations.integration.mjs | Migración, compensación, AT-X03; pendiente CI de cierre |

AT-X03 de F06: ciclo publicar v1, capturar, modificar borrador, comprobar historia, rechazo de revisión obsoleta, campo privado y aislamiento; prueba HTTP/SQL en integración. Reejecutar en F12/F23 según especificación. No equivale a aprobación AT-X08 manual ni seguridad externa.

## Riesgos y condiciones
- Capacidad sandbox 100 registros por migración, 20 por lote, operación atómica con lock institucional; falta estrategia de volumen alto y benchmarks de latencia. Responsable futuro: ingeniería.
- Rollback compensatorio solo sin escrituras posteriores y si cuotas/referencias lo permiten; si no, crear plan de migración nuevo sin sobrescribir. Responsable: administración institucional/ingeniería.
- No editor gráfico de grants/mapeos ni sincronización del editor demo con API; la operación del administrador usa contratos JSON. Adjuntos reales, carga masiva y retención aún no habilitados. Responsable: producto/ingeniería; F07 reutiliza validación.
- No datos reales ni credenciales; F03.06 revisión externa y F05 AT-X08 manual pendientes; no habilitar producción. Responsable: seguridad/producto.

## Runbook y reversión
Simular con admin MFA; revisar cantidad/bytes y versión; confirmar exactamente el mapping y hash. Si 409, recargar y repetir simulación. No reintentar aplicando a ciegas; consultar recibos y versión actual. Para revertir, simular rollback, confirmar huella y revisar recibo compensatorio; reotorgar permisos mínimos tras validación. Si cambios posteriores, detener y preparar migración explícita. Para revertir despliegue, bloquear rutas de migración y conservar SQL 016 y journals; no aplicar downgrade destructivo ni restaurar permisos automáticamente. Probar recuperación de sandbox antes de operación real.

## Preparación F07
F07.01 ingesta segura: exigir tamaño, MIME y extensión, rechazo de macros y conexiones externas, límites de expansión; después staging/mapeo, validación canónica, confirmación/reconciliación y exportación. No comenzar importaciones reales con este cierre.
