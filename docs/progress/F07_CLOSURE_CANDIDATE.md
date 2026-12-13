# Acta técnica candidata — F07 Data Excel

Alcance: sandbox sintético. PR #20–#24 y #26 integrados; head F07.06 47d5df111fa704da0c1b886624b4e9e7864a318a, main c9fc5fae192508bd7329ca521f7316f400b14a75. El propietario autorizó explícitamente integrar F07.06 después de CI y continuar F08.01. CI #132/#133 completos aprobados; [CI main #134](https://github.com/CelizD/AULENTIS/actions/runs/49144095730) completo y exitoso. Candidato a cierre formal, no autorización para piloto/producción. No afirmar aprobación de responsables externos ni de datos reales.

| RF / AT | Evidencia integrada |
|---|---|
| F07.01 Ingesta segura | SQL 017, PR #20, CI #115/#116/#117 |
| F07.02 Análisis/mapeo | SQL 018, PR #21, CI #118/#119/#120 |
| F07.03 Staging/validación | SQL 019, PR #22, CI #121/#122/#123 |
| F07.04 Confirmación transaccional | SQL 020, PR #23, CI #127/#128 |
| F07.05 Reconciliación/reversión | SQL 021, PR #24, CI #129/#130/#131 |
| F07.06 Exportación / AT-X04 | SQL 022, PR #26, CI #132/#133/#134 |

62/62 unitarias y 6/6 integraciones F07 locales PostgreSQL 16.16 antes de merge. Migración 022 desde 021 y reejecución sin cambios. CI remoto completo incluye test:db, pruebas de navegador, negativas, build, auditoría dependencias altas, Compose y smoke. AT-X04: ingesta XLSX/CSV segura, rechazo de contenido activo, mapeo explícito, staging sin escritura, confirmación idempotente, conciliación y rollback atómico, exportación CSV/XLSX con permisos y auditoría, prueba HTTP/SQL. Retestar para F12/F23 según especificación. No acredita aceptación institucional ni todas las rutas manuales de accesibilidad.

## Operación y reversión
Admin MFA carga archivo, verifica recibo/mapeo/errores antes de stage/commit; no forzar confirmación si deriva o error. Consultar report y revisiones; rollback compensatorio solo lote intacto, no parcial ni borrado de historia. Exportador opt-in sintético por tenant requiere worker activo; consultar estado, TTL 15 min y SHA-256, renovar mediante solicitud nueva tras expiración y revalidar permisos. Fallo/deriva no devuelve bytes. Ante incidente, detener worker y rutas nuevas, conservar DDL/journals y restaurar mediante compensación o backup aislado; no downgrade destructivo. Prueba de upgrade ejecutada; recuperación de despliegue integrado con datos reales no realizada.

## Riesgos y responsables
- Ingeniería: confirmación importación síncrona y atómica ≤100 filas; export ≤100 filas/40 campos, 2 MiB, 10 activos/1000 históricos por tenant, 20 descargas; worker solo sintético explícito. Estrategia durable de importación grande, operación multitenant y pruebas de carga pendientes.
- Seguridad/ingeniería: antivirus, cifrado/retención/backup, cuarentena y purga autónomas, gestión de cuota histórica, observabilidad y actualización de glob moderado pendientes. No habilitar datos reales; revisión independiente pendiente.
- Producto/dominio: ejemplos sintéticos, no requisitos finales CESUN ni autorización institucional; falta aceptación, accesibilidad manual y revisión formal. F03.06/F05 pendientes transversales.
- Decisión: apto para continuar desarrollo F08 en sandbox por autorización explícita; cierre integral F07 no acreditado sin acta aceptada por los responsables; CI de main verificado. F08.01 no usa datos ni abre funcionalidades productivas.
